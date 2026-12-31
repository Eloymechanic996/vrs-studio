"use client";

import { useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import type {
  EventType,
  Lap,
  LapEvent,
  LapSector,
  Setup,
  TrackState,
} from "@/lib/supabase/types";
import type { LapKind } from "@/lib/lap-kind";
import { setupValues, type SetupValues } from "@/lib/setup-fields";
import type { PitStopData, PressureUnit, TyreSet } from "@/lib/pit-stops";

/**
 * Cola local de vueltas y eventos. Todo lo que se marca en pista se guarda aquí
 * primero y se envía después, así que quedarse sin cobertura no pierde datos.
 * Cada operación lleva un id generado aquí, de modo que reenviarla no duplica.
 */
interface BaseOp {
  id: string;
  sessionId: string;
  createdAt: string;
  error?: string;
  synced?: boolean;
  syncedAt?: number;
}

export interface LapOp extends BaseOp {
  kind: "lap";
  lapTimeMs: number;
  totalTimeMs: number;
  trackState: TrackState;
  notes: string | null;
  sectors: number[] | null;
  /** De salida, de entrada… Las colas de antes no lo traen (= normal). */
  lapKind?: LapKind;
}

export interface EventOp extends BaseOp {
  kind: "event";
  eventType: EventType;
  lapNumber: number | null;
  elapsedMs: number;
  notes: string | null;
}

/**
 * Ficha de parada. Cada guardado es una operación nueva (con su propio id) y
 * pisa la ficha entera en el servidor: si se corrige antes de enviarse, gana la última.
 */
export interface PitOp extends BaseOp, PitStopData {
  kind: "pit";
}

/**
 * Alta o cambio de un juego de ruedas (nombre, objetivo, si es el de salida).
 * Va por la cola para poder crearlo en boxes sin cobertura: sale antes que la
 * ficha que lo monta, porque la cola se envía en orden.
 */
export interface TyreSetOp extends BaseOp {
  kind: "tyreSet";
  tyreSetId: string;
  name: string;
  targetPressure: number | null;
  targetUnit: PressureUnit | null;
  isStart: boolean;
}

/** El setup entero de la sesión: cada guardado pisa el anterior. */
export interface SetupOp extends BaseOp {
  kind: "setup";
  values: SetupValues;
}

export type OutboxOp = LapOp | EventOp | PitOp | TyreSetOp | SetupOp;

const STORAGE_KEY = "vrs:outbox:v1";
const SYNCED_TTL_MS = 2 * 60 * 1000;
const EMPTY: OutboxOp[] = [];

let ops: OutboxOp[] | null = null;
/** false si el último guardado falló (almacenamiento lleno o bloqueado): manda la memoria. */
let storageOk = true;
let flushing: Promise<void> | null = null;
/** Operación que está saliendo ahora mismo hacia el servidor. */
let sendingId: string | null = null;
const listeners = new Set<() => void>();
const afterSyncListeners = new Set<() => void>();

/** Lee la cola del almacenamiento; si no hay, se queda con la copia en memoria. */
function load(): OutboxOp[] {
  if (!storageOk) return ops ?? [];
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return ops ?? [];
  }
}

/** Copia estable para React: solo cambia cuando la cola cambia. */
function read(): OutboxOp[] {
  if (ops !== null) return ops;
  if (typeof window === "undefined") return EMPTY;
  ops = load();
  return ops;
}

function write(next: OutboxOp[]) {
  ops = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    storageOk = true;
  } catch {
    // Sin almacenamiento disponible la cola sigue viva en memoria.
    storageOk = false;
  }
  listeners.forEach((l) => l());
}

/**
 * Cada cambio parte de lo que hay guardado ahora mismo, no de la copia en
 * memoria: si otra pestaña ha añadido vueltas mientras tanto, no se pisan.
 */
function mutate(change: (current: OutboxOp[]) => OutboxOp[]) {
  if (typeof window === "undefined") return;
  write(change(load()));
}

if (typeof window !== "undefined") {
  // Otra pestaña ha cambiado la cola: se descarta la copia y se vuelve a leer.
  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY && e.key !== null) return;
    ops = null;
    listeners.forEach((l) => l());
  });
}

function patch(id: string, change: Partial<OutboxOp>) {
  mutate((list) =>
    list.map((op) => (op.id === id ? ({ ...op, ...change } as OutboxOp) : op)),
  );
}

export function enqueue(op: OutboxOp) {
  enqueueMany([op]);
}

/** Añade varias operaciones de una sola vez y en orden (p. ej. una lista de vueltas pegada). */
export function enqueueMany(ops: OutboxOp[]) {
  if (ops.length === 0) return;
  mutate((list) => [...list, ...ops]);
  void flushOutbox();
}

/** Guarda una ficha de parada. Los intentos fallidos anteriores de la misma parada sobran. */
export function enqueuePit(op: PitOp) {
  mutate((list) => [
    ...list.filter(
      (o) => !(o.kind === "pit" && o.eventId === op.eventId && o.error),
    ),
    op,
  ]);
  void flushOutbox();
}

/**
 * Guarda un juego de ruedas. Lo pendiente del mismo juego queda sustituido EN SU
 * SITIO: si pasara al final, la ficha de boxes que lo usa llegaría antes que el
 * juego, la base la rechazaría y se podría perder al descartar.
 */
export function enqueueTyreSet(op: TyreSetOp) {
  mutate((list) => {
    const pending = (o: OutboxOp) =>
      o.kind === "tyreSet" && o.tyreSetId === op.tyreSetId && !o.synced && o.id !== sendingId;
    const at = list.findIndex(pending);
    if (at === -1) return [...list, op];
    return list.flatMap((o, i) => (i === at ? [op] : pending(o) ? [] : [o]));
  });
  void flushOutbox();
}

/** Guarda el setup de una sesión: sólo hace falta enviar el último. */
export function enqueueSetup(op: SetupOp) {
  mutate((list) => [
    ...list.filter(
      (o) => !(o.kind === "setup" && o.sessionId === op.sessionId && o.id !== sendingId),
    ),
    op,
  ]);
  void flushOutbox();
}

/** Quita de la cola lo pendiente de un juego (al borrarlo). */
export function dropTyreSetOps(tyreSetId: string) {
  mutate((list) => list.filter((o) => !(o.kind === "tyreSet" && o.tyreSetId === tyreSetId)));
}

/**
 * Fichas que ya no pueden enviarse porque su Pit In se ha borrado (aquí o en
 * otro dispositivo): sin esto se quedarían para siempre en "Enviando".
 */
export function dropPitOps(isOrphan: (eventId: string) => boolean) {
  const stale = (o: OutboxOp) =>
    o.kind === "pit" && !o.synced && isOrphan(o.eventId);
  if (read().some(stale)) mutate((list) => list.filter((o) => !stale(o)));
}

export function removeOp(id: string) {
  // Quitar un Pit In sin enviar se lleva también su ficha de parada.
  mutate((list) =>
    list.filter(
      (op) => op.id !== id && !(op.kind === "pit" && op.eventId === id),
    ),
  );
}

/**
 * Anula una operación recién hecha (p. ej. "Deshacer" una vuelta). Si aún no ha
 * salido, basta con sacarla de la cola. Si ya está en el servidor o se está
 * enviando justo ahora, se espera a que llegue y se borra allí con `deleteRemote`.
 * Devuelve false si no se pudo borrar en el servidor (sin cobertura).
 */
export async function withdrawOp(
  id: string,
  deleteRemote: () => Promise<boolean>,
): Promise<boolean> {
  const op = load().find((o) => o.id === id);
  const local = op !== undefined && !op.synced && sendingId !== id;
  removeOp(id);
  if (local) return true;
  if (flushing) await flushing.catch(() => {});
  return deleteRemote();
}

/**
 * Lo que el servidor ha rechazado para siempre (p. ej. vueltas de una sesión
 * borrada en otro dispositivo): ya no se puede enviar y se descarta.
 */
export function discardFailed() {
  mutate((list) => list.filter((op) => op.synced || !op.error));
}

export function retryOp(id: string) {
  patch(id, { error: undefined });
  void flushOutbox();
}

/** Retira lo ya confirmado y visible en los datos del servidor. */
export function pruneSynced(serverIds: Set<string>) {
  const now = Date.now();
  const stale = (op: OutboxOp) =>
    Boolean(
      op.synced &&
      (serverIds.has(op.id) || now - (op.syncedAt ?? 0) > SYNCED_TTL_MS),
    );
  if (read().some(stale)) mutate((list) => list.filter((op) => !stale(op)));
}

export function onOutboxSynced(listener: () => void) {
  afterSyncListeners.add(listener);
  return () => {
    afterSyncListeners.delete(listener);
  };
}

function isTransient(error: { code?: string; message?: string }): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  if (!error.code) return true;
  return error.code.startsWith("PGRST3");
}

async function sendOp(op: OutboxOp) {
  const supabase = createClient();
  if (op.kind === "lap") {
    const { error } = await supabase.rpc("record_lap", {
      p_id: op.id,
      p_session_id: op.sessionId,
      p_lap_time_ms: op.lapTimeMs,
      p_total_time_ms: op.totalTimeMs,
      p_track_state: op.trackState,
      p_notes: op.notes ?? undefined,
      p_sectors: op.sectors ?? undefined,
      p_lap_kind: op.lapKind ?? "normal",
    });
    return error;
  }
  if (op.kind === "pit") {
    const { error } = await supabase.from("pit_stops").upsert(
      {
        event_id: op.eventId,
        session_id: op.sessionId,
        driver_comments: op.driverComments,
        tyres: op.tyres,
        pressure_unit: op.pressureUnit,
        damage: op.damage,
        damage_notes: op.damageNotes,
        fuel_added_l: op.fuelAddedL,
        tyres_changed: op.tyresChanged,
        // Fichas guardadas antes de existir los juegos no lo llevan.
        tyre_set_id: op.tyresChanged ? (op.tyreSetId ?? null) : null,
        rejoins: op.rejoins ?? null,
      },
      { onConflict: "event_id" },
    );
    return error;
  }
  if (op.kind === "tyreSet") {
    const { error } = await supabase.from("tyre_sets").upsert(
      {
        id: op.tyreSetId,
        session_id: op.sessionId,
        name: op.name,
        target_pressure: op.targetPressure,
        target_pressure_unit: op.targetPressure === null ? null : op.targetUnit,
        is_start: op.isStart,
      },
      { onConflict: "id" },
    );
    return error;
  }
  if (op.kind === "setup") {
    const { error } = await supabase
      .from("setups")
      .upsert({ session_id: op.sessionId, ...op.values }, { onConflict: "session_id" });
    return error;
  }
  const { error } = await supabase.from("events").upsert(
    {
      id: op.id,
      session_id: op.sessionId,
      event_type: op.eventType,
      lap_number: op.lapNumber,
      elapsed_ms: op.elapsedMs,
      notes: op.notes,
    },
    { onConflict: "id", ignoreDuplicates: true },
  );
  return error;
}

async function runFlush() {
  let sent = false;
  // Se vuelve a leer la cola tras cada envío: lo que se añada mientras tanto
  // (otra vuelta marcada) sale en este mismo envío, sin esperar al siguiente.
  const tried = new Set<string>();
  for (;;) {
    const op = read().find((o) => !o.synced && !o.error && !tried.has(o.id));
    if (!op) break;
    tried.add(op.id);
    let error: { code?: string; message?: string } | null = null;
    sendingId = op.id;
    try {
      error = await sendOp(op);
    } catch (e) {
      error = { message: e instanceof Error ? e.message : "Sin conexión" };
    } finally {
      sendingId = null;
    }
    if (error) {
      if (isTransient(error)) break;
      patch(op.id, { error: error.message ?? "No se pudo guardar" });
      continue;
    }
    patch(op.id, { synced: true, syncedAt: Date.now() });
    sent = true;
  }
  if (sent) afterSyncListeners.forEach((l) => l());
}

export function flushOutbox(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (!flushing) {
    // Se marca como "enviando" antes de empezar: si durante el arranque se añade
    // otra operación, no se lanza un segundo envío en paralelo.
    flushing = Promise.resolve()
      .then(runFlush)
      .finally(() => {
        flushing = null;
      });
  }
  return flushing;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useOutbox(): OutboxOp[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

// ---------------------------------------------------------------------------
// Mezcla de lo pendiente con lo que ya hay en el servidor
// ---------------------------------------------------------------------------

export function mergeLaps(
  server: Lap[],
  serverSectors: LapSector[],
  queue: OutboxOp[],
  sessionId: string,
): {
  laps: Lap[];
  sectors: LapSector[];
  pendingIds: Set<string>;
  failed: Map<string, string>;
} {
  const known = new Set(server.map((l) => l.id));
  const pending = queue.filter(
    (op): op is LapOp =>
      op.kind === "lap" && op.sessionId === sessionId && !known.has(op.id),
  );
  let nextNumber = (server[server.length - 1]?.lap_number ?? 0) + 1;

  const laps: Lap[] = [...server];
  const sectors: LapSector[] = [...serverSectors];
  const failed = new Map<string, string>();
  for (const op of pending) {
    laps.push({
      id: op.id,
      session_id: op.sessionId,
      lap_number: nextNumber++,
      lap_time_ms: op.lapTimeMs,
      total_time_ms: op.totalTimeMs,
      track_state: op.trackState,
      notes: op.notes,
      created_at: op.createdAt,
      lap_kind: op.lapKind ?? "normal",
    });
    (op.sectors ?? []).forEach((time_ms, i) => {
      sectors.push({
        id: `${op.id}-${i}`,
        lap_id: op.id,
        sector_number: i + 1,
        time_ms,
        created_at: op.createdAt,
      });
    });
    if (op.error) failed.set(op.id, op.error);
  }
  return {
    laps,
    sectors,
    pendingIds: new Set(pending.map((p) => p.id)),
    failed,
  };
}

export function mergeEvents(
  server: LapEvent[],
  queue: OutboxOp[],
  sessionId: string,
): { events: LapEvent[]; pendingIds: Set<string> } {
  const known = new Set(server.map((e) => e.id));
  const pending = queue.filter(
    (op): op is EventOp =>
      op.kind === "event" && op.sessionId === sessionId && !known.has(op.id),
  );
  const events: LapEvent[] = [
    ...server,
    ...pending.map((op) => ({
      id: op.id,
      session_id: op.sessionId,
      event_type: op.eventType,
      lap_number: op.lapNumber,
      elapsed_ms: op.elapsedMs,
      notes: op.notes,
      created_at: op.createdAt,
    })),
  ];
  // Lo ya enviado (aunque la página aún no lo haya recargado) está en el
  // servidor: no cuenta como pendiente, y borrarlo tiene que borrarlo allí.
  return {
    events,
    pendingIds: new Set(pending.filter((p) => !p.synced).map((p) => p.id)),
  };
}

/**
 * Fichas de parada por evento: lo último guardado en este dispositivo manda
 * sobre lo del servidor (puede que aún no se haya enviado).
 */
export function mergePitStops(
  server: PitStopData[],
  queue: OutboxOp[],
  sessionId: string,
): {
  stops: Map<string, PitStopData>;
  pendingIds: Set<string>;
  /** Parada → operación que falló (para reintentar) y el motivo. */
  failed: Map<string, { opId: string; error: string }>;
} {
  const stops = new Map(server.map((p) => [p.eventId, p]));
  const pendingIds = new Set<string>();
  const failed = new Map<string, { opId: string; error: string }>();
  for (const op of queue) {
    if (op.kind !== "pit" || op.sessionId !== sessionId) continue;
    const {
      eventId,
      driverComments,
      tyres,
      pressureUnit,
      damage,
      damageNotes,
      fuelAddedL,
      tyresChanged,
      tyreSetId,
      rejoins,
    } = op;
    stops.set(eventId, {
      eventId,
      driverComments,
      tyres,
      pressureUnit,
      damage,
      damageNotes,
      fuelAddedL,
      tyresChanged,
      tyreSetId: tyreSetId ?? null,
      rejoins: rejoins ?? null,
    });
    if (!op.synced) pendingIds.add(eventId);
    if (op.error) failed.set(eventId, { opId: op.id, error: op.error });
    else failed.delete(eventId);
  }
  return { stops, pendingIds, failed };
}

/** Setup de la sesión: lo último escrito en este dispositivo manda sobre lo del servidor. */
export function mergeSetup(
  server: Setup | null,
  queue: OutboxOp[],
  sessionId: string,
): { values: SetupValues; op: SetupOp | null } {
  const op =
    queue.filter((o): o is SetupOp => o.kind === "setup" && o.sessionId === sessionId).at(-1) ?? null;
  return { values: op?.values ?? setupValues(server), op };
}

/** Juegos de ruedas: lo guardado en este dispositivo manda sobre lo del servidor. */
export function mergeTyreSets(
  server: TyreSet[],
  queue: OutboxOp[],
  sessionId: string,
): { sets: TyreSet[]; pendingIds: Set<string> } {
  const byId = new Map(server.map((t) => [t.id, t]));
  const pendingIds = new Set<string>();
  for (const op of queue) {
    if (op.kind !== "tyreSet" || op.sessionId !== sessionId || op.error) continue;
    const set: TyreSet = {
      id: op.tyreSetId,
      name: op.name,
      target:
        op.targetPressure !== null && op.targetUnit ? { value: op.targetPressure, unit: op.targetUnit } : null,
      isStart: op.isStart,
      createdAt: byId.get(op.tyreSetId)?.createdAt ?? op.createdAt,
    };
    // Solo hay un juego de salida: el último marcado.
    if (set.isStart) for (const [id, t] of byId) if (t.isStart) byId.set(id, { ...t, isStart: false });
    byId.set(set.id, set);
    if (!op.synced) pendingIds.add(set.id);
  }
  const sets = [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return { sets, pendingIds };
}

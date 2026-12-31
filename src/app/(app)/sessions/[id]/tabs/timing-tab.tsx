"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter } from "next/navigation";
import {
  CircleParking,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  PenLine,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Timer,
  Undo2,
} from "lucide-react";
import { deleteLap } from "@/app/(app)/actions";
import { LapChart } from "@/components/lap-chart";
import { useSettings } from "@/components/settings-provider";
import { useToast } from "@/components/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import type { Stopwatch } from "@/hooks/use-stopwatch";
import { TRACK_STATE_LABELS, TRACK_STATES } from "@/lib/labels";
import { enqueue, enqueueMany, withdrawOp, type OutboxOp } from "@/lib/outbox";
import {
  bestSectorTimes,
  computeLapStats,
  sectorLapIds,
  splitLaps,
  theoreticalBestLap,
} from "@/lib/stats";
import {
  applyManualLap,
  markInLap,
  markLap,
  markSector,
  reset,
  start,
  stayInBox,
  pause,
  totalElapsed,
  lapElapsed,
  undoLapMark,
  type MarkResult,
  type StopwatchState,
} from "@/lib/stopwatch";
import type {
  EventType,
  Lap,
  LapEvent,
  LapSector,
  Session,
  TrackState,
} from "@/lib/supabase/types";
import { formatLapTime, MAX_LAP_MS, newId } from "@/lib/utils";
import { EditLapDialog } from "./edit-lap-dialog";
import { LapTable } from "./lap-table";
import { Segmented } from "@/components/ui/segmented";
import { ManualEntry } from "./manual-entry";
import { StopwatchDisplay } from "./stopwatch-display";
import {
  CLOCK_STYLES,
  setClockStyle,
  setStartLights,
  useClockStyle,
  useStartLights,
  type ClockStyle,
} from "@/lib/clock-style";
import { StartLights } from "./start-lights";
import { PitStopDialog } from "./pit-stop-dialog";
import { HoldToUnlock } from "./hold-to-unlock";
import { pitTyreContext, previousWithPressures, type PitStopData, type TyreSet } from "@/lib/pit-stops";
import { LAP_KIND_LABELS, type LapKind } from "@/lib/lap-kind";

const QUICK_EVENTS: {
  type: EventType;
  label: string;
  next: TrackState;
  icon: typeof CircleParking;
}[] = [
  { type: "Pit In", label: "Pit In", next: "Pit Lane", icon: CircleParking },
  { type: "Pit Out", label: "Pit Out", next: "Green Flag", icon: Undo2 },
  {
    type: "Safety Car Sale",
    label: "Sale SC",
    next: "Safety Car",
    icon: ShieldAlert,
  },
  {
    type: "Safety Car Entra",
    label: "Entra SC",
    next: "Green Flag",
    icon: ShieldCheck,
  },
];

// Fuera del componente: quickEvent solo se ejecuta al pulsar, nunca al renderizar.
const timestamp = () => Date.now();

/** Dos pulsaciones del mismo evento rápido en menos de esto son un doble toque. */
const QUICK_EVENT_DEBOUNCE_MS = 2000;

// Cronómetro o tiempos a mano: se recuerda en este dispositivo.
type Mode = "stopwatch" | "manual";
const MODE_KEY = "vrs:timing-mode";
const MODE_EVENT = "vrs:timing-mode";
function readMode(): Mode {
  try {
    return localStorage.getItem(MODE_KEY) === "manual" ? "manual" : "stopwatch";
  } catch {
    return "stopwatch";
  }
}
function subscribeMode(listener: () => void) {
  window.addEventListener(MODE_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(MODE_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}
function saveMode(mode: Mode) {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // Sin almacenamiento (modo privado): el cambio dura hasta recargar.
  }
  window.dispatchEvent(new Event(MODE_EVENT));
}

export function TimingTab({
  session,
  laps: allLaps,
  sectors,
  pendingIds,
  failed,
  stopwatch,
  active,
  pitStops,
  tyreSets,
  events,
  removeLap,
}: {
  session: Session;
  laps: Lap[];
  sectors: LapSector[];
  pendingIds: Set<string>;
  failed: Map<string, string>;
  stopwatch: Stopwatch;
  active: boolean;
  pitStops: Map<string, PitStopData>;
  tyreSets: TyreSet[];
  events: LapEvent[];
  /** Borrar con Deshacer (lo lleva la sesión, para que el resumen y Stints cuadren). */
  removeLap: (id: string, message: string) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const { settings } = useSettings();
  const { state, current, commit } = stopwatch;

  const sectorsCount = session.sectors_count ?? 0;
  const useSectors = sectorsCount > 0;

  const [trackState, setTrackStateRaw] = useState<TrackState>("Green Flag");
  // El estado de pista se recuerda por sesión: al recargar en boxes no vuelve a Bandera verde.
  const trackStateKey = `vrs:track-state:${session.id}`;
  useEffect(() => {
    try {
      const saved = localStorage.getItem(trackStateKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el navegador
      if (saved && (TRACK_STATES as readonly string[]).includes(saved)) setTrackStateRaw(saved as TrackState);
    } catch {
      // Sin almacenamiento empieza en Bandera verde, como siempre.
    }
  }, [trackStateKey]);
  function setTrackState(next: TrackState) {
    setTrackStateRaw(next);
    try {
      localStorage.setItem(trackStateKey, next);
    } catch {
      // Recordarlo es solo una comodidad.
    }
  }
  const [note, setNote] = useState("");
  const storedMode = useSyncExternalStore(
    subscribeMode,
    readMode,
    () => "stopwatch" as Mode,
  );
  // Si no se puede guardar en el navegador, el modo elegido vive en memoria.
  const [modeOverride, setModeOverride] = useState<Mode | null>(null);
  const mode = modeOverride ?? storedMode;
  function changeMode(next: Mode) {
    setModeOverride(next);
    saveMode(next);
  }
  const [editingLap, setEditingLap] = useState<Lap | null>(null);
  /**
   * Móvil en horizontal: el cronómetro ocupa toda la pantalla (vista compacta).
   * "Vista completa" la quita hasta que se vuelve a poner el móvil en vertical.
   */
  const [compactOff, setCompactOff] = useState(false);
  /**
   * Candado de la vista compacta: solo queda Vuelta para que un roce (lluvia,
   * guantes, el bolsillo) no pause ni marque eventos. Se quita manteniendo pulsado.
   */
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    const portrait = window.matchMedia("(orientation: portrait)");
    const onChange = () => {
      if (portrait.matches) {
        setCompactOff(false);
        // En vertical no se ve el candado: no puede quedar nada bloqueado.
        setLocked(false);
      }
    };
    portrait.addEventListener("change", onChange);
    return () => portrait.removeEventListener("change", onChange);
  }, []);
  const startLights = useStartLights();
  const [lightsOpen, setLightsOpen] = useState(false);
  /** Parada recién marcada: su ficha se abre sola al pulsar Pit In. */
  const [pitStop, setPitStop] = useState<{
    eventId: string;
    lapNumber: number;
    /** Tiempo total al entrar: la ficha cuenta desde aquí cuánto lleva parado. */
    atMs: number;
  } | null>(null);

  // Las vueltas llegan ya sin las que se están borrando (con Deshacer): ver session-workspace.
  const laps = allLaps;
  const lastLap = laps[laps.length - 1];

  function saveLap(
    lapMs: number,
    totalMs: number,
    lapSectors: number[] | null,
    lapKind: LapKind = "normal",
  ): string {
    const id = newId();
    enqueue({
      kind: "lap",
      id,
      sessionId: session.id,
      createdAt: new Date().toISOString(),
      lapTimeMs: lapMs,
      totalTimeMs: totalMs,
      trackState,
      notes: note.trim() || null,
      sectors: lapSectors,
      lapKind,
    });
    setNote("");
    return id;
  }

  /** "Deshacer" del aviso de vuelta: anula un toque de más sin parar el cronómetro. */
  function undoLap(lapId: string, lapTotalMs: number, before: StopwatchState, lapNote: string) {
    const next = undoLapMark(current(), before, lapTotalMs);
    if (!next) {
      toast({
        message: "Ya has marcado algo después. Borra esa vuelta desde la tabla.",
        tone: "error",
      });
      return;
    }
    commit(next);
    if (lapNote) setNote((n) => n || lapNote);
    void withdrawOp(lapId, async () => {
      const result = await deleteLap(session.id, lapId).catch(() => null);
      return result?.ok === true;
    }).then((ok) => {
      if (!ok) {
        toast({
          message:
            "Sin conexión: la vuelta se ha quitado del cronómetro, pero bórrala de la tabla al recuperar cobertura.",
          tone: "error",
        });
      }
      router.refresh();
    });
  }

  function buzz() {
    if (settings.vibrate) navigator.vibrate?.(35);
  }

  function mark() {
    const now = Date.now();
    const minLapMs = settings.minLapSeconds * 1000;
    const before = current();
    const result: MarkResult = useSectors
      ? markSector(current(), now, sectorsCount, minLapMs / sectorsCount)
      : markLap(current(), now, minLapMs);

    if (result.kind === "ignored") {
      toast({
        message: "Pulsación ignorada: tiempo inferior al mínimo configurado.",
      });
      return;
    }
    if (result.kind === "lap" && result.lap.lapMs > MAX_LAP_MS) {
      toast({
        message:
          "La vuelta en curso pasa de una hora: parece que el cronómetro se quedó en marcha. Ponlo a cero y vuelve a empezar.",
        tone: "error",
        duration: 6000,
      });
      return;
    }
    commit(result.state);
    buzz();
    if (result.kind === "lap") {
      const lapNote = note.trim();
      const { lapMs, totalMs } = result.lap;
      const id = saveLap(lapMs, totalMs, result.lap.sectors, result.lap.kind);
      const kindNote = result.lap.kind === "normal" ? "" : ` · ${LAP_KIND_LABELS[result.lap.kind].toLowerCase()}`;
      toast({
        message: `Vuelta ${(lastLap?.lap_number ?? 0) + 1} · ${formatLapTime(lapMs)}${kindNote}`,
        tone: "success",
        duration: 5000,
        action: { label: "Deshacer", onClick: () => undoLap(id, totalMs, before, lapNote) },
      });
    }
  }

  // El atajo de teclado siempre debe usar la versión más reciente de mark.
  const markRef = useRef(mark);
  useEffect(() => {
    markRef.current = mark;
  });

  // Con el diálogo de editar abierto, Espacio no debe marcar vueltas por detrás.
  const editingRef = useRef(false);
  useEffect(() => {
    // En modo manual, Espacio se escribe en los campos y no marca vueltas.
    // Con el semáforo en pantalla, Espacio tampoco marca vueltas.
    // Con la ficha de boxes abierta, tampoco.
    editingRef.current =
      editingLap !== null ||
      mode === "manual" ||
      lightsOpen ||
      pitStop !== null;
  }, [editingLap, mode, lightsOpen, pitStop]);

  useEffect(() => {
    if (!active) return;
    function onKey(e: KeyboardEvent) {
      if (e.code !== "Space" || e.repeat || editingRef.current) return;
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      // Un desplegable con el foco (p. ej. tras elegir el estado de pista) no
      // debe tragarse el Espacio: se le quita el foco y se marca igualmente.
      if (target instanceof HTMLSelectElement) target.blur();
      e.preventDefault();
      if (current().runningSince !== null) markRef.current();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, current]);

  function toggleRun() {
    const now = timestamp();
    const s = current();
    if (
      s.runningSince !== null &&
      trackState === "Pit Lane" &&
      !confirm(
        "Estás en boxes: si pausas, el tiempo de la parada no se cuenta. Lo normal es dejarlo correr y pulsar Pit Out al salir. ¿Pausar de todos modos?",
      )
    ) {
      return;
    }
    // Parado en boxes (no volvió a salir): arrancar es salir de boxes, con su
    // Pit Out, y la vuelta que empieza es de salida. Si solo estaba pausado
    // (con tiempo en la vuelta), Reanudar sigue siendo reanudar.
    if (
      s.runningSince === null &&
      trackState === "Pit Lane" &&
      lapElapsed(s, now) === 0
    ) {
      quickEvent("Pit Out", "Green Flag");
      return;
    }
    // Primer arranque de la sesión con el semáforo activado: primero las luces.
    if (s.runningSince === null && s.accumulated === 0 && startLights) {
      setLightsOpen(true);
      return;
    }
    commit(s.runningSince === null ? start(s, now) : pause(s, now));
  }

  /** Se apagan las luces: el cronómetro arranca justo en ese instante. */
  function lightsOut(at: number) {
    const s = current();
    if (s.runningSince === null) commit(start(s, at));
    buzz();
    window.setTimeout(() => setLightsOpen(false), 900);
  }

  function resetTimer() {
    const s = current();
    const now = Date.now();
    if (
      (s.runningSince !== null || lapElapsed(s, now) > 0) &&
      !confirm(
        "¿Parar y poner a cero la vuelta en curso? Las vueltas ya registradas no se borran.",
      )
    ) {
      return;
    }
    commit(reset(s, lastLap?.total_time_ms ?? 0, now, MAX_LAP_MS));
  }

  /** Vueltas escritas a mano (una o una lista pegada), ya validadas. */
  function addManualLaps(
    lapTimes: number[],
    lapTrackState: TrackState,
    lapNote: string | null,
  ) {
    const now = Date.now();
    let s = current();
    let lastTotal = lastLap?.total_time_ms ?? 0;
    const ops: OutboxOp[] = [];
    for (const ms of lapTimes) {
      const { state: next, totalMs } = applyManualLap(s, ms, lastTotal, now);
      s = next;
      lastTotal = totalMs;
      ops.push({
        kind: "lap",
        id: newId(),
        sessionId: session.id,
        createdAt: new Date().toISOString(),
        lapTimeMs: ms,
        totalTimeMs: totalMs,
        trackState: lapTrackState,
        notes: lapNote,
        sectors: null,
      });
    }
    commit(s);
    enqueueMany(ops);
    buzz();
    if (ops.length > 1) {
      toast({
        message: `${ops.length} vueltas añadidas`,
        tone: "success",
        duration: 2500,
      });
    }
  }

  // Último evento rápido, para ignorar dobles toques del mismo botón.
  const lastQuick = useRef<{ type: EventType; at: number } | null>(null);

  function quickEvent(type: EventType, nextState: TrackState) {
    const now = timestamp();
    if (type === "Pit In" && trackState === "Pit Lane") {
      toast({ message: "Ya estás en boxes. Pulsa Pit Out al salir." });
      return;
    }
    const prev = lastQuick.current;
    if (prev && prev.type === type && now - prev.at < QUICK_EVENT_DEBOUNCE_MS) {
      return;
    }
    lastQuick.current = { type, at: now };
    let s = current();
    if (type === "Pit Out" && s.runningSince === null) {
      s = start(s, now);
      commit(s);
    }
    // Box: la vuelta en curso se cierra como vuelta de entrada y la siguiente
    // será de salida. Va antes que el evento, que se queda con su número.
    if (type === "Pit In") {
      const box = markInLap(s, now, settings.minLapSeconds * 1000);
      if (box.lap && box.lap.lapMs <= MAX_LAP_MS) {
        saveLap(box.lap.lapMs, box.lap.totalMs, null, box.lap.kind);
        s = box.state;
      } else {
        s = { ...s, outLap: true };
      }
      commit(s);
    }
    const eventId = newId();
    const lapNumber = (lastLap?.lap_number ?? 0) + 1;
    const elapsedMs = Math.round(totalElapsed(s, now));
    enqueue({
      kind: "event",
      id: eventId,
      sessionId: session.id,
      createdAt: new Date().toISOString(),
      eventType: type,
      lapNumber,
      elapsedMs,
      // La nota es de la próxima vuelta: el evento no se la queda.
      notes: null,
    });
    setTrackState(nextState);
    buzz();
    // La ficha de boxes que se abre ya confirma el Pit In: sin aviso encima.
    if (type === "Pit In") setPitStop({ eventId, lapNumber, atMs: elapsedMs });
    else
      toast({ message: `${type} registrado`, tone: "success", duration: 1800 });
  }

  /** La ficha dice que no vuelve a salir: el crono se para y la vuelta queda a cero. */
  function stayInPits() {
    // Cuenta hasta lo último marcado (el Pit In), no hasta que se guardó la ficha.
    const total = totalElapsed(current(), timestamp());
    commit(
      stayInBox(
        Math.max(
          pitStop?.atMs ?? 0,
          lastLap?.total_time_ms ?? 0,
          ...events.map((e) => e.elapsed_ms).filter((ms) => ms <= total),
        ),
      ),
    );
    toast({
      message: "Se queda en boxes: crono parado. Pulsa Iniciar o Pit Out cuando vuelva a salir.",
      duration: 4000,
    });
  }

  function onDelete(lap: Lap) {
    if (pendingIds.has(lap.id)) {
      // Si justo está saliendo hacia el servidor, se espera y se borra también allí.
      void withdrawOp(lap.id, async () => {
        const result = await deleteLap(session.id, lap.id).catch(() => null);
        return result?.ok === true;
      }).then((ok) => {
        if (!ok) toast({ message: "Sin conexión: no se pudo borrar la vuelta.", tone: "error" });
        router.refresh();
      });
      return;
    }
    removeLap(lap.id, `Vuelta ${lap.lap_number} borrada`);
  }

  const stats = computeLapStats(laps);
  const clockStyle = useClockStyle();
  const recentLaps = useMemo(
    () => laps.slice(-10).map((l) => l.lap_time_ms),
    [laps],
  );
  const visibleSectors = useMemo(
    () => {
      const ids = new Set(laps.map((l) => l.id));
      return sectors.filter((s) => ids.has(s.lap_id));
    },
    [sectors, laps],
  );
  const paceIds = useMemo(() => sectorLapIds(laps), [laps]);
  const split = useMemo(() => splitLaps(laps), [laps]);
  const bestSectors = useSectors
    ? bestSectorTimes(visibleSectors.filter((s) => paceIds.has(s.lap_id)), sectorsCount)
    : [];
  const theoBest = useSectors ? theoreticalBestLap(bestSectors) : null;

  const sectorsByLap = useMemo(() => {
    const map = new Map<string, LapSector[]>();
    for (const s of visibleSectors) {
      const list = map.get(s.lap_id) ?? [];
      list.push(s);
      map.set(s.lap_id, list);
    }
    for (const list of map.values())
      list.sort((a, b) => a.sector_number - b.sector_number);
    return map;
  }, [visibleSectors]);

  const running = state.runningSince !== null;
  const hasStarted = running || state.accumulated > state.lapMark;
  const canMark = useSectors
    ? running || state.accumulated > state.sectorMark
    : hasStarted;
  const nextSector = state.pendingSectors.length + 1;
  const markLabel = useSectors
    ? `Sector ${nextSector}/${sectorsCount}${nextSector === sectorsCount ? " (vuelta)" : ""}`
    : "Vuelta";

  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      <div className="min-w-0 flex-1 space-y-4">
        <Segmented<Mode>
          label="Cómo registrar los tiempos"
          size="lg"
          value={mode}
          onChange={changeMode}
          options={[
            { value: "stopwatch", label: "Cronómetro", icon: Timer },
            { value: "manual", label: "Manual", icon: PenLine },
          ]}
        />

        {mode === "manual" ? (
          <ManualEntry
            minLapSeconds={settings.minLapSeconds}
            nextLapNumber={(lastLap?.lap_number ?? 0) + 1}
            stopwatchRunning={running}
            onAdd={addManualLaps}
          />
        ) : (
          <Card
            data-compact={compactOff ? "off" : "on"}
            className="compact:fixed compact:inset-0 compact:z-[45] compact:overflow-y-auto compact:overscroll-contain compact:rounded-none compact:border-0 compact:bg-background compact:shadow-none compact:backdrop-blur-none"
          >
            <CardHeader className="flex flex-row items-center justify-between gap-3 border-b-0 pb-2 compact:hidden">
              <CardTitle className="text-xs uppercase tracking-widest text-muted">
                Cronómetro
              </CardTitle>
              {compactOff ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="hidden land-phone:inline-flex"
                  onClick={() => setCompactOff(false)}
                >
                  <Maximize2 className="h-4 w-4" /> Vista compacta
                </Button>
              ) : null}
              <label className="flex items-center gap-2 text-xs text-muted">
                <span className="hidden sm:inline">Estilo</span>
                <Select
                  aria-label="Estilo del cronómetro"
                  value={clockStyle}
                  onChange={(e) => {
                    setClockStyle(e.target.value as ClockStyle);
                    // Suelta el foco para que el siguiente Espacio marque la vuelta.
                    e.currentTarget.blur();
                  }}
                  className="h-9 w-auto py-1 pr-8 text-xs pointer-coarse:h-10"
                >
                  {CLOCK_STYLES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </label>
            </CardHeader>
            <CardContent className="flex flex-col items-center gap-5 pt-2 compact:grid compact:min-h-full compact:grid-cols-2 compact:items-center compact:gap-4 compact:py-3 compact:pl-[max(0.75rem,env(safe-area-inset-left))] compact:pr-[max(0.75rem,env(safe-area-inset-right))]">
              <div className="flex w-full flex-col items-center gap-5 compact:gap-2">
                <StopwatchDisplay
                  state={state}
                  useSectors={useSectors}
                  style={clockStyle}
                  bestMs={stats.bestMs}
                  lastLapMs={lastLap?.lap_time_ms ?? null}
                  lapNumber={(lastLap?.lap_number ?? 0) + 1}
                  recentLaps={recentLaps}
                  sessionName={session.name}
                  driver={session.driver}
                />

                {running && state.outLap ? (
                  <Badge variant="warning" data-testid="out-lap">
                    Vuelta de salida · no cuenta para el ritmo
                  </Badge>
                ) : null}

                {useSectors && state.pendingSectors.length > 0 ? (
                  <div className="flex flex-wrap justify-center gap-1.5">
                    {state.pendingSectors.map((s, i) => (
                      <Badge key={i} variant="info">
                        S{i + 1}: {formatLapTime(s)}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="flex w-full flex-col items-center gap-5 compact:h-full compact:gap-2">
                {/* Solo en la vista compacta: estado de pista y salir a la vista completa. */}
                <div className="hidden w-full gap-2 compact:flex">
                  {locked ? (
                    <HoldToUnlock onUnlock={() => setLocked(false)} />
                  ) : (
                    <>
                  <Select
                    aria-label="Estado de pista"
                    value={trackState}
                    onChange={(e) => {
                      setTrackState(e.target.value as TrackState);
                      e.currentTarget.blur();
                    }}
                    className="h-10 min-w-0 flex-1 py-1 text-sm"
                  >
                    {TRACK_STATES.map((s) => (
                      <option key={s} value={s}>
                        {TRACK_STATE_LABELS[s]}
                      </option>
                    ))}
                  </Select>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-10 shrink-0"
                    onClick={() => setCompactOff(true)}
                  >
                    <Minimize2 className="h-4 w-4" /> Vista completa
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-10 w-10 shrink-0 px-0"
                    aria-label="Bloquear la pantalla (solo queda Vuelta)"
                    title="Bloquear: solo queda Vuelta"
                    onClick={() => setLocked(true)}
                  >
                    <Lock className="h-4 w-4" />
                  </Button>
                    </>
                  )}
                </div>

                <div className="flex w-full max-w-md flex-wrap gap-2 compact:max-w-none compact:flex-1 compact:flex-nowrap">
                  <Button
                    onClick={toggleRun}
                    disabled={locked}
                    size="xl"
                    variant={running ? "danger" : "success"}
                    className="flex-1 min-w-[140px] compact:h-auto compact:min-h-20 compact:min-w-0 compact:px-3"
                  >
                    {running ? (
                      <>
                        <Pause className="h-5 w-5" /> Pausar
                      </>
                    ) : (
                      <>
                        <Play className="h-5 w-5" />{" "}
                        {state.accumulated > 0 ? "Reanudar" : "Iniciar"}
                      </>
                    )}
                  </Button>
                  <Button
                    onClick={mark}
                    size="xl"
                    disabled={!canMark}
                    className="flex-1 min-w-[140px] compact:h-auto compact:min-h-20 compact:min-w-0 compact:px-3"
                  >
                    <Plus className="h-5 w-5" /> {markLabel}
                  </Button>
                  <Button
                    onClick={resetTimer}
                    disabled={locked}
                    size="xl"
                    variant="outline"
                    aria-label="Poner a cero"
                    className="compact:h-auto compact:px-4"
                  >
                    <RotateCcw className="h-5 w-5" />
                  </Button>
                </div>

                <div className="grid w-full max-w-md grid-cols-4 gap-2 compact:max-w-none">
                  {QUICK_EVENTS.map((q) => {
                    const Icon = q.icon;
                    return (
                      <Button
                        key={q.type}
                        variant="secondary"
                        size="sm"
                        className="h-12 flex-col gap-0.5 px-1"
                        disabled={locked}
                        onClick={() => quickEvent(q.type, q.next)}
                      >
                        <Icon className="h-4 w-4" />
                        {q.label}
                      </Button>
                    );
                  })}
                </div>

                <div className="grid w-full max-w-md gap-3 sm:grid-cols-2 compact:hidden">
                  <Field label="Estado de pista">
                    <Select
                      value={trackState}
                      onChange={(e) => {
                        setTrackState(e.target.value as TrackState);
                        // Suelta el foco para que el siguiente Espacio marque la vuelta.
                        e.currentTarget.blur();
                      }}
                    >
                      {TRACK_STATES.map((s) => (
                        <option key={s} value={s}>
                          {TRACK_STATE_LABELS[s]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Nota de la próxima vuelta">
                    <Input
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      onKeyDown={(e) => {
                        // Enter o Escape terminan la nota y devuelven el Espacio al cronómetro.
                        if (e.key === "Enter" || e.key === "Escape")
                          e.currentTarget.blur();
                      }}
                      placeholder="Opcional · Enter para terminar"
                      maxLength={500}
                    />
                  </Field>
                </div>

                <label className="flex w-full max-w-md cursor-pointer items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 text-sm compact:hidden">
                  <span>
                    <span className="font-medium">Semáforo de salida</span>
                    <span className="block text-xs text-muted">
                      5 luces rojas al pulsar Iniciar; el tiempo cuenta al
                      apagarse.
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={startLights}
                    onChange={(e) => {
                      setStartLights(e.target.checked);
                      e.currentTarget.blur();
                    }}
                    className="h-5 w-5 shrink-0 accent-[var(--color-accent)]"
                  />
                </label>

                <p className="hidden text-xs text-muted sm:block compact:hidden">
                  Atajo: pulsa{" "}
                  <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-xs">
                    Espacio
                  </kbd>{" "}
                  para registrar {useSectors ? "sector" : "vuelta"}.
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {useSectors && theoBest !== null ? (
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-2 py-4">
              <div>
                <p className="text-xs uppercase tracking-wider text-muted">
                  Vuelta teórica (suma de mejores sectores)
                </p>
                <p className="tabular text-2xl font-bold text-accent">
                  {formatLapTime(theoBest)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                {bestSectors.map((s, i) => (
                  <Badge key={i} variant={s !== null ? "info" : "muted"}>
                    S{i + 1}: {s !== null ? formatLapTime(s) : "—"}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : null}

        {laps.length >= 2 ? (
          <Card>
            <CardHeader>
              <CardTitle>Evolución de tiempos</CardTitle>
            </CardHeader>
            <CardContent>
              <LapChart laps={laps} />
            </CardContent>
          </Card>
        ) : null}
      </div>

      <div className="lg:w-[520px]">
        <Card>
          <CardHeader>
            <CardTitle>Vueltas ({laps.length})</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {laps.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-muted">
                Aún no hay vueltas registradas.
              </p>
            ) : (
              <>
              {split.length > 0 ? (
                <Notice tone="info" className="m-3">
                  {split.length === 1
                    ? `Las vueltas ${split[0][0].lap_number} y ${split[0][1].lap_number} juntas suman una`
                    : `Hay ${split.length} vueltas partidas en dos (${split.map(([a, b]) => `${a.lap_number} y ${b.lap_number}`).join(", ")})`}
                  : parece un toque de más. No cuentan para la mejor vuelta ni para la media.
                </Notice>
              ) : null}
              <div className="relative lg:max-h-[520px] lg:overflow-y-auto">
                <LapTable
                  laps={laps}
                  bestLapId={stats.bestId}
                  bestMs={stats.bestMs}
                  sectorsByLap={sectorsByLap}
                  bestSectors={bestSectors}
                  useSectors={useSectors}
                  sectorsCount={sectorsCount}
                  pendingIds={pendingIds}
                  failed={failed}
                  onEdit={setEditingLap}
                  onDelete={onDelete}
                />
              </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {pitStop ? (
        <PitStopDialog
          sessionId={session.id}
          eventId={pitStop.eventId}
          lapNumber={pitStop.lapNumber}
          initial={pitStops.get(pitStop.eventId) ?? null}
          tyreSets={tyreSets}
          {...pitTyreContext(events, pitStops, tyreSets, pitStop.eventId)}
          previous={previousWithPressures(events, pitStops, pitStop.eventId, pitStop.atMs)}
          onClose={() => setPitStop(null)}
          onPitOut={
            trackState === "Pit Lane"
              ? () => quickEvent("Pit Out", "Green Flag")
              : undefined
          }
          onStay={stayInPits}
          clock={{
            state,
            pitInAtMs: pitStop.atMs,
            onToggle: toggleRun,
            onMark: mark,
            canMark,
            markLabel: useSectors ? `S${nextSector}` : "Vuelta",
          }}
        />
      ) : null}

      {/* Después de la ficha de boxes: si se arranca desde ella, el semáforo sale encima. */}
      {lightsOpen ? (
        <StartLights onGo={lightsOut} onCancel={() => setLightsOpen(false)} />
      ) : null}

      {editingLap ? (
        <EditLapDialog
          lap={editingLap}
          sessionId={session.id}
          sectorsCount={sectorsCount}
          sectors={sectorsByLap.get(editingLap.id) ?? []}
          onClose={() => setEditingLap(null)}
          onDelete={() => {
            onDelete(editingLap);
            setEditingLap(null);
          }}
        />
      ) : null}
    </div>
  );
}

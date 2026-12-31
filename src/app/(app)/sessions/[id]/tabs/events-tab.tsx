"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, Plus, RefreshCw, Trash2, Wrench } from "lucide-react";
import { deleteEvent } from "@/app/(app)/actions";
import { useToast } from "@/components/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import type { Stopwatch } from "@/hooks/use-stopwatch";
import { useUndoableDelete } from "@/hooks/use-undoable-delete";
import { EVENT_TYPE_LABELS, EVENT_TYPES } from "@/lib/labels";
import { dropPitOps, enqueue, removeOp, retryOp } from "@/lib/outbox";
import { totalElapsed } from "@/lib/stopwatch";
import type { EventType, Lap, LapEvent, Session } from "@/lib/supabase/types";
import { cn, formatLapTime, newId, parseElapsedTime } from "@/lib/utils";
import {
  hasContent,
  pitSummary,
  pitTyreContext,
  previousWithPressures,
  type PitStopData,
  type TyreSet,
} from "@/lib/pit-stops";
import { PitStopDialog } from "./pit-stop-dialog";

function eventVariant(t: EventType) {
  if (t.startsWith("Safety")) return "info" as const;
  if (t === "Incidencia") return "accent" as const;
  if (t === "Bandera") return "warning" as const;
  if (t === "Pit In" || t === "Pit Out") return "muted" as const;
  return "default" as const;
}

export function EventsTab({
  session,
  events: allEvents,
  pendingIds,
  laps,
  stopwatch,
  pitStops,
  tyreSets,
  pendingPitIds,
  failedPits,
}: {
  session: Session;
  events: LapEvent[];
  pendingIds: Set<string>;
  laps: Lap[];
  stopwatch: Stopwatch;
  pitStops: Map<string, PitStopData>;
  tyreSets: TyreSet[];
  pendingPitIds: Set<string>;
  failedPits: Map<string, { opId: string; error: string }>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [type, setType] = useState<EventType>("Incidencia");
  const [elapsed, setElapsed] = useState("");
  const [lapNumber, setLapNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pitFor, setPitFor] = useState<LapEvent | null>(null);

  const { hidden, remove } = useUndoableDelete(async (eventId) => {
    // Su ficha de boxes sin enviar ya no tiene dónde ir.
    dropPitOps((id) => id === eventId);
    const result = await deleteEvent(session.id, eventId).catch(() => null);
    if (!result?.ok) {
      toast({
        message: result?.error ?? "Sin conexión: no se pudo borrar el evento.",
        tone: "error",
      });
    }
    router.refresh();
  });

  const events = useMemo(
    () => allEvents.filter((e) => !hidden.has(e.id)).sort((a, b) => a.elapsed_ms - b.elapsed_ms),
    [allEvents, hidden],
  );

  function add() {
    const ms = elapsed.trim()
      ? parseElapsedTime(elapsed)
      : Math.round(totalElapsed(stopwatch.current(), Date.now()));
    if (ms === null) {
      setError("Tiempo no válido. Usa mm:ss, h:mm:ss o déjalo vacío para usar el cronómetro.");
      return;
    }
    const lap = lapNumber.trim() ? Number(lapNumber) : null;
    if (lap !== null && (!Number.isInteger(lap) || lap < 0)) {
      setError("El número de vuelta no es válido.");
      return;
    }
    setError(null);
    const event = {
      id: newId(),
      session_id: session.id,
      created_at: new Date().toISOString(),
      event_type: type,
      lap_number: lap ?? (laps[laps.length - 1]?.lap_number ?? 0) + 1,
      elapsed_ms: ms,
      notes: notes.trim() || null,
    };
    enqueue({
      kind: "event",
      id: event.id,
      sessionId: session.id,
      createdAt: event.created_at,
      eventType: type,
      lapNumber: event.lap_number,
      elapsedMs: ms,
      notes: event.notes,
    });
    // Un Pit In apuntado a mano también abre su ficha de parada.
    if (type === "Pit In") setPitFor(event);
    setElapsed("");
    setLapNumber("");
    setNotes("");
  }

  function onDelete(event: LapEvent) {
    if (pendingIds.has(event.id)) removeOp(event.id);
    else remove(event.id, "Evento borrado");
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.5fr]">
      <Card>
        <CardHeader>
          <CardTitle>Nuevo evento</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          <Field label="Tipo">
            <Select value={type} onChange={(e) => setType(e.target.value as EventType)}>
              {EVENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {EVENT_TYPE_LABELS[t]}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Vuelta #">
              <Input
                inputMode="numeric"
                value={lapNumber}
                onChange={(e) => setLapNumber(e.target.value)}
                placeholder="actual"
              />
            </Field>
            <Field label="Tiempo (mm:ss.SSS)">
              <Input
                value={elapsed}
                onChange={(e) => setElapsed(e.target.value)}
                placeholder="cronómetro"
              />
            </Field>
          </div>
          <Field label="Notas">
            <Input value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Button onClick={add}>
            <Plus className="h-4 w-4" />
            Registrar evento
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Eventos ({events.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {events.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-muted">Sin eventos registrados.</p>
          ) : (
            <div className="relative lg:max-h-[480px] lg:overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface lg:sticky lg:top-0">
                  <tr className="text-left text-xs uppercase tracking-wider text-muted">
                    <th className="px-2 py-2 font-medium sm:px-3">Tipo</th>
                    <th className="px-2 py-2 font-medium sm:px-3">V#</th>
                    <th className="px-2 py-2 font-medium sm:px-3">Tiempo</th>
                    <th className="hidden px-3 py-2 font-medium sm:table-cell">Notas</th>
                    <th className="px-1 py-2 sm:px-3">
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((ev) => (
                    <tr key={ev.id} className="border-t border-border/60 hover:bg-surface/60">
                      <td className="px-2 py-2 sm:px-3">
                        <Badge variant={eventVariant(ev.event_type)}>
                          {pendingIds.has(ev.id) ? <Clock className="h-3 w-3" /> : null}
                          {EVENT_TYPE_LABELS[ev.event_type]}
                        </Badge>
                        {/* En móvil la nota va aquí, debajo del tipo: no cabe una columna más. */}
                        {ev.notes ? (
                          <p className="mt-1 break-words text-xs text-muted sm:hidden">
                            {ev.notes}
                          </p>
                        ) : null}
                        {ev.event_type === "Pit In" ? (
                          <PitSummaryLine
                            stop={pitStops.get(ev.id)}
                            setName={tyreSets.find((t) => t.id === pitStops.get(ev.id)?.tyreSetId)?.name ?? null}
                            pending={pendingPitIds.has(ev.id)}
                            failed={failedPits.get(ev.id)}
                          />
                        ) : null}
                      </td>
                      <td className="px-2 py-2 tabular text-muted sm:px-3">
                        {ev.lap_number ?? "-"}
                      </td>
                      <td className="px-2 py-2 tabular text-muted sm:px-3">
                        {formatLapTime(ev.elapsed_ms)}
                      </td>
                      <td className="hidden px-3 py-2 text-xs text-muted sm:table-cell">
                        {ev.notes || "-"}
                      </td>
                      <td className="whitespace-nowrap px-1 py-1 text-right sm:px-3">
                        {ev.event_type === "Pit In" ? (
                          <button
                            type="button"
                            onClick={() => setPitFor(ev)}
                            className={cn(
                              "inline-grid h-7 w-7 place-items-center rounded hover:bg-accent/10 hover:text-accent pointer-coarse:h-10 pointer-coarse:w-10",
                              pitStops.has(ev.id) ? "text-accent" : "text-muted",
                            )}
                            aria-label={`Ficha de la parada (vuelta ${ev.lap_number ?? "-"})`}
                            title="Ficha de la parada"
                          >
                            <Wrench className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => onDelete(ev)}
                          className="inline-grid h-7 w-7 place-items-center rounded text-muted hover:bg-danger/10 hover:text-danger pointer-coarse:h-10 pointer-coarse:w-10"
                          aria-label="Borrar evento"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {pitFor ? (
        <PitStopDialog
          sessionId={session.id}
          eventId={pitFor.id}
          lapNumber={pitFor.lap_number}
          initial={pitStops.get(pitFor.id) ?? null}
          tyreSets={tyreSets}
          {...pitTyreContext(events, pitStops, tyreSets, pitFor.id)}
          previous={previousWithPressures(events, pitStops, pitFor.id, pitFor.elapsed_ms)}
          onClose={() => setPitFor(null)}
        />
      ) : null}
    </div>
  );
}

function PitSummaryLine({
  stop,
  setName,
  pending,
  failed,
}: {
  stop: PitStopData | undefined;
  setName: string | null;
  pending: boolean;
  failed: { opId: string; error: string } | undefined;
}) {
  if (failed) {
    return (
      <p
        className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-danger"
        title={failed.error}
      >
        No se pudo guardar la ficha.
        <button
          type="button"
          onClick={() => retryOp(failed.opId)}
          className="inline-flex min-h-8 items-center gap-1 font-medium underline pointer-coarse:min-h-10"
        >
          <RefreshCw className="h-3 w-3" /> Reintentar
        </button>
      </p>
    );
  }
  if (!stop || !hasContent(stop)) {
    return <p className="mt-1 text-xs text-muted/70">Sin ficha de parada</p>;
  }
  return (
    <p className="mt-1 max-w-xs break-words text-xs text-muted">
      {pending ? (
        <Clock className="mr-1 inline h-3 w-3 align-[-2px]" aria-label="Pendiente de enviar" />
      ) : null}
      {pitSummary(stop, setName)}
    </p>
  );
}

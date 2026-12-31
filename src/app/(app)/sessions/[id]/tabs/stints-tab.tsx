"use client";

import { CircleDot, Layers } from "lucide-react";
import { StatCell } from "@/components/stat-cell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  computeStints,
  consistencyLabel,
  MIN_LAPS_FOR_CONSISTENCY,
  totalPitTimeMs,
  type Stint,
} from "@/lib/stats";
import type { Lap, LapEvent } from "@/lib/supabase/types";
import { formatLapTime } from "@/lib/utils";
import { fuelUse, mountTimeline, pitTotals, stayedInPits, type PitStopData, type TyreSet } from "@/lib/pit-stops";
import { PitStopsCard, stopsInOrder } from "./pit-stops-card";
import { targetText, TyreSetsCard } from "./tyre-sets";

export function StintsTab({
  sessionId,
  laps,
  events,
  pitStops,
  tyreSets,
  pendingSetIds,
}: {
  sessionId: string;
  laps: Lap[];
  events: LapEvent[];
  pitStops: Map<string, PitStopData>;
  tyreSets: TyreSet[];
  pendingSetIds: Set<string>;
}) {
  // Si se quedó en boxes, esa parada no tiene tiempo: volvió a salir más tarde.
  const stayed = stayedInPits(pitStops.values());
  const stints = computeStints(laps, events, stayed);
  // Qué juego llevaba cada stint y en qué stints se ha montado cada juego.
  const timeline = mountTimeline(events, pitStops, tyreSets);
  const setOf = (st: Stint) => tyreSets.find((t) => t.id === timeline.get(st.openedBy)) ?? null;
  const usage = new Map<string, number[]>();
  for (const st of stints) {
    const t = setOf(st);
    if (t) usage.set(t.id, [...(usage.get(t.id) ?? []), st.index]);
  }
  const setNames = new Map(tyreSets.map((t) => [t.id, t.name]));
  const setsCard = (
    <TyreSetsCard sessionId={sessionId} sets={tyreSets} pendingIds={pendingSetIds} usage={usage} />
  );
  const totalPit = totalPitTimeMs(events, stayed);
  const stops = stopsInOrder(events, pitStops);
  const totals = pitTotals(stops.map((s) => s.data));
  // Todas las paradas cuentan para las vueltas entre una y otra, tengan ficha o no.
  const fuel = fuelUse(
    events
      .filter((e) => e.event_type === "Pit In")
      .sort((a, b) => a.elapsed_ms - b.elapsed_ms)
      .map((e) => ({ lap: e.lap_number, fuelAddedL: pitStops.get(e.id)?.fuelAddedL ?? null })),
  );

  if (stints.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted">
            Sin vueltas suficientes para detectar stints.
          </CardContent>
        </Card>
        {setsCard}
        <PitStopsCard stops={stops} stintCount={stints.length} setNames={setNames} />
      </div>
    );
  }

  const fastest = stints.reduce((a, b) =>
    (a.bestMs ?? Infinity) <= (b.bestMs ?? Infinity) ? a : b,
  );

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader className="border-b-0 pb-2">
          <CardTitle className="text-xs uppercase tracking-widest text-muted">
            Resumen de stints
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4 pt-0 sm:grid-cols-4">
          <StatCell label="Stints" value={String(stints.length)} size="base" />
          <StatCell
            label="Tiempo en boxes"
            value={totalPit > 0 ? formatLapTime(totalPit) : "—"}
            size="base"
          />
          <StatCell
            label="Vueltas totales"
            value={String(stints.reduce((a, s) => a + s.laps.length, 0))}
            size="base"
          />
          <StatCell
            label="Mejor stint"
            value={
              fastest.bestMs !== null ? `#${fastest.index} · ${formatLapTime(fastest.bestMs)}` : "—"
            }
            size="base"
          />
          {stops.length > 0 ? (
            <>
              <StatCell
                label="Gasolina añadida"
                value={totals.fuelL > 0 ? `${totals.fuelL.toLocaleString("es-ES")} L` : "—"}
                size="base"
              />
              <StatCell label="Cambios de ruedas" value={String(totals.tyreChanges)} size="base" />
              <StatCell label="Paradas con daños" value={String(totals.damaged)} size="base" />
              <StatCell label="Fichas de boxes" value={String(stops.length)} size="base" />
              {fuel ? (
                <StatCell
                  label="Consumo"
                  value={`${fuel.perLap.toLocaleString("es-ES")} L/vuelta`}
                  hint={
                    fuel.lastFill !== null && fuel.lapsPerFill !== null
                      ? `${fuel.lastFill.toLocaleString("es-ES")} L dan para ~${fuel.lapsPerFill} vueltas`
                      : `${fuel.litres.toLocaleString("es-ES")} L en ${fuel.laps} vueltas`
                  }
                  size="base"
                />
              ) : null}
            </>
          ) : null}
        </CardContent>
      </Card>

      {setsCard}

      <PitStopsCard stops={stops} stintCount={stints.length} setNames={setNames} />

      <div className="grid gap-3 md:grid-cols-2">
        {stints.map((s) => (
          <StintCard key={s.index} stint={s} tyreSet={setOf(s)} />
        ))}
      </div>
    </div>
  );
}

function StintCard({ stint, tyreSet }: { stint: Stint; tyreSet: TyreSet | null }) {
  const cv =
    stint.paceLaps >= MIN_LAPS_FOR_CONSISTENCY &&
    stint.averageMs !== null &&
    stint.stddevMs !== null &&
    stint.averageMs > 0
      ? stint.stddevMs / stint.averageMs
      : null;
  const cons = consistencyLabel(cv);
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-accent" />
            Stint #{stint.index}
          </CardTitle>
          {stint.pitInMs !== null ? (
            <Badge variant="muted">Parada previa: {formatLapTime(stint.pitInMs)}</Badge>
          ) : stint.openedBy !== null ? (
            <Badge variant="muted">Otra salida</Badge>
          ) : (
            <Badge variant="info">Inicial</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-3 text-sm">
        <p className="col-span-2 flex items-center gap-1.5 text-xs text-muted">
          <CircleDot className="h-3.5 w-3.5" />
          {tyreSet ? (
            <>
              <span className="font-medium text-foreground">{tyreSet.name}</span>· objetivo{" "}
              {targetText(tyreSet.target)}
            </>
          ) : (
            "Sin juego de ruedas asignado"
          )}
        </p>
        <StatCell label="Vueltas" value={String(stint.laps.length)} size="base" />
        <StatCell
          label="Mejor"
          value={stint.bestMs !== null ? formatLapTime(stint.bestMs) : "—"}
          accent
          size="base"
        />
        <StatCell
          label="Media"
          value={stint.averageMs !== null ? formatLapTime(stint.averageMs) : "—"}
          size="base"
        />
        <StatCell
          label="Desv. típica"
          value={stint.stddevMs !== null ? `±${(stint.stddevMs / 1000).toFixed(3)} s` : "—"}
          size="base"
        />
        <div className="col-span-2 flex flex-wrap items-center gap-2">
          <span className="text-xs uppercase text-muted">Consistencia</span>
          <Badge variant={cons.tone}>{cons.label}</Badge>
          {stint.decayMsPerLap !== null ? (
            <Badge
              variant={
                stint.decayMsPerLap > 50
                  ? "warning"
                  : stint.decayMsPerLap < -50
                    ? "success"
                    : "muted"
              }
            >
              Decay {stint.decayMsPerLap > 0 ? "+" : ""}
              {(stint.decayMsPerLap / 1000).toFixed(3)} s/vuelta
            </Badge>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

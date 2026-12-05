"use client";

import { Layers } from "lucide-react";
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
import { fuelUse, pitTotals, type PitStopData } from "@/lib/pit-stops";
import { PitStopsCard, stopsInOrder } from "./pit-stops-card";

export function StintsTab({
  laps,
  events,
  pitStops,
}: {
  laps: Lap[];
  events: LapEvent[];
  pitStops: Map<string, PitStopData>;
}) {
  const stints = computeStints(laps, events);
  const totalPit = totalPitTimeMs(events);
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
        <PitStopsCard stops={stops} stintCount={stints.length} />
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

      <PitStopsCard stops={stops} stintCount={stints.length} />

      <div className="grid gap-3 md:grid-cols-2">
        {stints.map((s) => (
          <StintCard key={s.index} stint={s} />
        ))}
      </div>
    </div>
  );
}

function StintCard({ stint }: { stint: Stint }) {
  const cv =
    stint.laps.length >= MIN_LAPS_FOR_CONSISTENCY &&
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
          ) : (
            <Badge variant="info">Inicial</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-3 text-sm">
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

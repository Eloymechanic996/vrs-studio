import { Fuel, Wrench } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  balanceReading,
  delta,
  formatSigned,
  hasContent,
  tempOrder,
  TEMP_LABELS,
  wheelAvg,
  wheelReading,
  WHEEL_LABELS,
  WHEEL_SHORT,
  WHEELS,
  type PitStopData,
  type Wheel,
} from "@/lib/pit-stops";
import type { LapEvent } from "@/lib/supabase/types";
import { cn, formatLapTime } from "@/lib/utils";
import { Readings } from "./pit-readings";

interface Stop {
  event: LapEvent;
  data: PitStopData;
  /** Número de Pit In en la sesión (1, 2…): la parada n va antes del stint n + 1. */
  number: number;
}

/** Paradas con ficha, en orden, para compararlas una tras otra. */
export function stopsInOrder(events: LapEvent[], pitStops: Map<string, PitStopData>): Stop[] {
  return events
    .filter((e) => e.event_type === "Pit In")
    .sort((a, b) => a.elapsed_ms - b.elapsed_ms)
    .flatMap((event, i) => {
      const data = pitStops.get(event.id);
      return data && hasContent(data) ? [{ event, data, number: i + 1 }] : [];
    });
}

export function PitStopsCard({
  stops,
  stintCount,
  setNames = new Map(),
}: {
  stops: Stop[];
  stintCount: number;
  /** Juego de ruedas → nombre, para decir cuál se monta. */
  setNames?: Map<string, string>;
}) {
  if (stops.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wrench className="h-4 w-4 text-accent" />
          Paradas en boxes ({stops.length})
        </CardTitle>
        <p className="text-xs text-muted">
          Cada rueda con su media y lo que ha cambiado desde la parada anterior. Las tres
          temperaturas van como en el coche: el exterior, hacia fuera. Rojo = más caliente dentro de
          esa parada; azul = más fría.
        </p>
      </CardHeader>
      <CardContent className="grid gap-3 md:grid-cols-2">
        {stops.map((s, i) => (
          <StopView
            key={s.event.id}
            stop={s}
            previous={stops[i - 1]?.data ?? null}
            stintCount={stintCount}
            setName={s.data.tyreSetId ? (setNames.get(s.data.tyreSetId) ?? null) : null}
          />
        ))}
      </CardContent>
    </Card>
  );
}

function StopView({
  stop,
  previous,
  stintCount,
  setName,
}: {
  stop: Stop;
  previous: PitStopData | null;
  stintCount: number;
  setName: string | null;
}) {
  const { data, event } = stop;
  const temps = WHEELS.flatMap((w) =>
    tempOrder(w).flatMap((f) => (data.tyres[w]?.[f] !== undefined ? [data.tyres[w]![f]!] : [])),
  );
  const lo = Math.min(...temps);
  const hi = Math.max(...temps);
  const heat = (t: number) => {
    if (temps.length < 2 || hi - lo < 3) return "text-foreground";
    const x = (t - lo) / (hi - lo);
    return x >= 0.67 ? "text-danger" : x <= 0.33 ? "text-info" : "text-foreground";
  };
  const warnings = [
    ...WHEELS.flatMap((w) =>
      wheelReading(data.tyres[w])
        .filter((r) => r.tone === "warning")
        .map((r) => ({ ...r, text: `${WHEEL_SHORT[w]}: ${r.text}` })),
    ),
    ...balanceReading(data.tyres),
  ];
  const hasTyres = Object.keys(data.tyres).length > 0;

  return (
    <div className="min-w-0 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-semibold">Parada {stop.number}</span>
        <span className="text-xs text-muted">
          vuelta {event.lap_number ?? "—"} · {formatLapTime(event.elapsed_ms)}
          {stop.number < stintCount
            ? ` · antes del stint #${stop.number + 1}`
            : " · sin salida de boxes"}
        </span>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {data.fuelAddedL !== null && data.fuelAddedL > 0 ? (
          <Badge variant="info">
            <Fuel className="h-3 w-3" />+{data.fuelAddedL.toLocaleString("es-ES")} L
          </Badge>
        ) : null}
        {data.tyresChanged ? (
          <Badge variant="success">{setName ? `Monta ${setName}` : "Cambio de ruedas"}</Badge>
        ) : null}
        {data.rejoins === false ? (
          <Badge variant="muted">Se queda en boxes</Badge>
        ) : null}
        {data.damage ? (
          <Badge variant="danger">
            {data.damageNotes ? `Daños: ${data.damageNotes}` : "Daños"}
          </Badge>
        ) : null}
      </div>
      {data.driverComments ? (
        <p className="mt-2 break-words text-sm italic text-muted">“{data.driverComments}”</p>
      ) : null}

      {hasTyres ? (
        // Como el coche visto desde arriba: delante arriba, izquierda a la izquierda.
        <div className="mt-3 grid grid-cols-2 gap-1.5" aria-label="Neumáticos">
          {WHEELS.map((w) => (
            <WheelCell key={w} wheel={w} data={data} previous={previous} heat={heat} />
          ))}
        </div>
      ) : null}
      {data.tyresChanged && previous ? (
        <p className="mt-1 text-[11px] text-muted">
          Se cambiaron las ruedas: la comparación con la parada anterior es orientativa.
        </p>
      ) : null}
      <Readings items={warnings} className="mt-2" />
    </div>
  );
}

function WheelCell({
  wheel,
  data,
  previous,
  heat,
}: {
  wheel: Wheel;
  data: PitStopData;
  previous: PitStopData | null;
  heat: (t: number) => string;
}) {
  const d = data.tyres[wheel];
  const avg = wheelAvg(d);
  const dAvg = delta(avg, wheelAvg(previous?.tyres[wheel]));
  const samePressureUnit = previous?.pressureUnit === data.pressureUnit;
  const dP = samePressureUnit ? delta(d?.p, previous?.tyres[wheel]?.p) : null;
  return (
    <div className="min-w-0 rounded-md bg-surface/60 px-2 py-1.5" title={WHEEL_LABELS[wheel]}>
      <div className="flex items-baseline justify-between gap-1">
        <span className="text-[11px] font-semibold text-accent">{WHEEL_SHORT[wheel]}</span>
        {avg !== null ? (
          <span className="tabular text-xs">
            {Math.round(avg)} °C
            {dAvg !== null ? (
              <span
                className={cn(
                  "ml-1",
                  dAvg > 0 ? "text-danger" : dAvg < 0 ? "text-info" : "text-muted",
                )}
              >
                {formatSigned(Math.round(dAvg))}
              </span>
            ) : null}
          </span>
        ) : null}
      </div>
      {d ? (
        <div className="mt-0.5 flex justify-between gap-1 tabular text-xs">
          {tempOrder(wheel).map((f) => (
            <span key={f} className={d[f] !== undefined ? heat(d[f]!) : "text-muted/50"}>
              <span className="sr-only">{TEMP_LABELS[f]} </span>
              {d[f] !== undefined ? Math.round(d[f]!) : "·"}
            </span>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted/50">—</p>
      )}
      {d?.p !== undefined ? (
        <p className="tabular text-[11px] text-muted">
          {d.p.toLocaleString("es-ES")} {data.pressureUnit}
          {dP !== null && dP !== 0 ? <span className="ml-1">({formatSigned(dP, 2)})</span> : null}
        </p>
      ) : null}
    </div>
  );
}

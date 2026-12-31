import Link from "next/link";
import { format } from "date-fns";
import { ArrowLeft, GitCompare } from "lucide-react";
import { isMissingTable, must } from "@/lib/supabase/load";
import { createClient } from "@/lib/supabase/server";
import { MultiLapChart } from "@/components/lap-chart";
import { StatCell } from "@/components/stat-cell";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { computeLapStats, consistencyLabel, formatDelta } from "@/lib/stats";
import type { Lap, Session } from "@/lib/supabase/types";
import { cn, formatLapTime, parseDateOnly } from "@/lib/utils";
import {
  commonUnit,
  fromRow,
  fuelUse,
  pitAverages,
  pitTotals,
  WHEEL_LABELS,
  WHEEL_SHORT,
  WHEELS,
  type FuelUse,
  type PitStopData,
} from "@/lib/pit-stops";
import { CompareSelector } from "./compare-selector";

type SessionWithLaps = { session: Session; laps: Lap[]; stops: PitStopData[]; fuel: FuelUse | null };

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<{ a?: string | string[]; b?: string | string[] }>;
}) {
  const params = await searchParams;
  // Solo identificadores válidos; un parámetro repetido llega como lista.
  const pick = (v: string | string[] | undefined) => {
    const s = Array.isArray(v) ? v[0] : v;
    return s && /^[0-9a-f-]{36}$/i.test(s) ? s : undefined;
  };
  const a = pick(params.a);
  const b = pick(params.b);
  const supabase = await createClient();

  const sessions = must(
    await supabase
      .from("sessions")
      .select("id, name, date, circuit, driver, modality, session_type")
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(200),
  );

  const [sessionA, sessionB] = await Promise.all([
    a ? loadSessionWithLaps(supabase, a) : Promise.resolve(null),
    b ? loadSessionWithLaps(supabase, b) : Promise.resolve(null),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Link
          href="/sessions"
          aria-label="Volver"
          className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "shrink-0")}
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="flex items-center gap-2">
          <GitCompare className="h-5 w-5 text-accent" />
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Comparar sesiones</h1>
        </div>
      </div>

      <CompareSelector sessions={sessions ?? []} selectedA={a ?? null} selectedB={b ?? null} />

      {sessionA && sessionB ? (
        <ComparisonResult a={sessionA} b={sessionB} />
      ) : (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted">
            Elige dos sesiones para ver la comparativa.
          </CardContent>
        </Card>
      )}
    </div>
  );
}

async function loadSessionWithLaps(
  supabase: Awaited<ReturnType<typeof createClient>>,
  id: string,
): Promise<SessionWithLaps | null> {
  const session = must(await supabase.from("sessions").select("*").eq("id", id).maybeSingle());
  if (!session) return null;
  const [lapRows, pitRows, pitInRows] = await Promise.all([
    supabase.from("laps").select("*").eq("session_id", id).order("lap_number", { ascending: true }),
    supabase.from("pit_stops").select("*").eq("session_id", id),
    supabase
      .from("events")
      .select("id, lap_number, elapsed_ms")
      .eq("session_id", id)
      .eq("event_type", "Pit In")
      .order("elapsed_ms", { ascending: true }),
  ]);
  const laps = must(lapRows);
  const pitIns = must(pitInRows);
  const pits = isMissingTable(pitRows.error) ? [] : must(pitRows);
  const byEvent = new Map((pits ?? []).map((r) => [r.event_id, fromRow(r)]));
  const ordered = (pitIns ?? []).map((e) => byEvent.get(e.id)).filter((d) => d !== undefined);
  const fuel = fuelUse(
    (pitIns ?? []).map((e) => ({ lap: e.lap_number, fuelAddedL: byEvent.get(e.id)?.fuelAddedL ?? null })),
  );
  return { session, laps: laps ?? [], stops: ordered, fuel };
}

function diffClass(diff: number | null) {
  if (diff === null || diff === 0) return "text-muted";
  return diff < 0 ? "text-success font-semibold" : "text-warning";
}

function ComparisonResult({ a, b }: { a: SessionWithLaps; b: SessionWithLaps }) {
  const statsA = computeLapStats(a.laps);
  const statsB = computeLapStats(b.laps);
  const lapsA = new Map(a.laps.map((l) => [l.lap_number, l]));
  const lapsB = new Map(b.laps.map((l) => [l.lap_number, l]));
  const numbers = [...new Set([...lapsA.keys(), ...lapsB.keys()])].sort((x, y) => x - y);

  return (
    <div className="grid gap-4 [&>*]:min-w-0">
      <div className="grid gap-3 md:grid-cols-2">
        <SessionCard label="A" session={a.session} stats={statsA} />
        <SessionCard label="B" session={b.session} stats={statsB} />
      </div>

      <StatsDiff statsA={statsA} statsB={statsB} />

      {a.stops.length > 0 || b.stops.length > 0 ? <PitCompare a={a} b={b} /> : null}

      {a.laps.length >= 2 || b.laps.length >= 2 ? (
        <Card>
          <CardHeader>
            <CardTitle>Evolución de tiempos</CardTitle>
          </CardHeader>
          <CardContent>
            <MultiLapChart
              series={[
                { label: `A · ${a.session.name}`, color: "var(--accent)", laps: a.laps },
                { label: `B · ${b.session.name}`, color: "var(--info)", laps: b.laps },
              ]}
            />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Vuelta a vuelta</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="relative lg:max-h-[520px] lg:overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface lg:sticky lg:top-0">
                <tr className="text-left text-xs uppercase tracking-wider text-muted">
                  <th className="px-2 py-2 font-medium sm:px-3">Vuelta</th>
                  <th className="px-2 py-2 font-medium sm:px-3">A</th>
                  <th className="px-2 py-2 font-medium sm:px-3">B</th>
                  <th className="px-2 py-2 font-medium sm:px-3">B − A</th>
                </tr>
              </thead>
              <tbody>
                {numbers.map((n) => {
                  const lapA = lapsA.get(n);
                  const lapB = lapsB.get(n);
                  const diff = lapA && lapB ? lapB.lap_time_ms - lapA.lap_time_ms : null;
                  return (
                    <tr key={n} className="border-t border-border/60 hover:bg-surface/60">
                      <td className="px-2 py-2 tabular text-muted sm:px-3">{String(n).padStart(2, "0")}</td>
                      <td className="px-2 py-2 tabular sm:px-3">
                        {lapA ? formatLapTime(lapA.lap_time_ms) : "—"}
                      </td>
                      <td className="px-2 py-2 tabular sm:px-3">
                        {lapB ? formatLapTime(lapB.lap_time_ms) : "—"}
                      </td>
                      <td className={cn("px-2 py-2 tabular text-xs sm:px-3", diffClass(diff))}>
                        {diff === null ? "—" : formatDelta(diff)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function SessionCard({
  label,
  session,
  stats,
}: {
  label: string;
  session: Session;
  stats: ReturnType<typeof computeLapStats>;
}) {
  const consistency = consistencyLabel(stats.cv);
  return (
    <Card className="min-w-0">
      <CardHeader>
        <div className="flex min-w-0 items-center gap-2">
          <Badge variant="accent">{label}</Badge>
          <CardTitle className="truncate">{session.name}</CardTitle>
        </div>
        <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-muted">
          <span>{format(parseDateOnly(session.date), "dd/MM/yyyy")}</span>
          {session.circuit ? <span>· {session.circuit}</span> : null}
          {session.driver ? <span>· {session.driver}</span> : null}
        </div>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-3 text-sm">
        <StatCell
          label="Mejor"
          value={stats.bestMs !== null ? formatLapTime(stats.bestMs) : "—"}
          accent
          size="base"
        />
        <StatCell
          label="Media (limpias)"
          value={stats.averageMs !== null ? formatLapTime(stats.averageMs) : "—"}
          size="base"
        />
        <StatCell
          label="Desv. típica"
          value={stats.stddevMs !== null ? `±${(stats.stddevMs / 1000).toFixed(3)} s` : "—"}
          size="base"
        />
        <StatCell
          label="Vueltas / limpias"
          value={`${stats.count} / ${stats.cleanCount}`}
          size="base"
        />
        <div className="col-span-2 flex items-center gap-2 pt-1">
          <span className="text-xs uppercase text-muted">Consistencia</span>
          <Badge variant={consistency.tone}>{consistency.label}</Badge>
        </div>
      </CardContent>
    </Card>
  );
}

function StatsDiff({
  statsA,
  statsB,
}: {
  statsA: ReturnType<typeof computeLapStats>;
  statsB: ReturnType<typeof computeLapStats>;
}) {
  const bestDiff =
    statsA.bestMs !== null && statsB.bestMs !== null ? statsB.bestMs - statsA.bestMs : null;
  const meanDiff =
    statsA.averageMs !== null && statsB.averageMs !== null
      ? statsB.averageMs - statsA.averageMs
      : null;
  const cvDiff = statsA.cv !== null && statsB.cv !== null ? statsB.cv - statsA.cv : null;

  const cell = (label: string, value: string, diff: number | null) => (
    <div>
      <p className="text-xs uppercase tracking-wider text-muted">{label}</p>
      <p
        className={cn(
          "tabular text-lg font-semibold",
          diff === null || diff === 0
            ? "text-foreground"
            : diff < 0
              ? "text-success"
              : "text-warning",
        )}
      >
        {value}
      </p>
    </div>
  );

  return (
    <Card>
      <CardHeader className="border-b-0 pb-2">
        <CardTitle className="text-xs uppercase tracking-widest text-muted">
          Diferencia B − A
        </CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-4 pt-0 sm:grid-cols-3">
        {cell("Mejor vuelta", formatDelta(bestDiff), bestDiff)}
        {cell(
          "Media (limpias)",
          formatDelta(meanDiff === null ? null : Math.round(meanDiff)),
          meanDiff,
        )}
        {cell(
          "Consistencia (CV)",
          cvDiff === null ? "—" : `${(cvDiff * 100).toFixed(2)} %`,
          cvDiff,
        )}
      </CardContent>
    </Card>
  );
}

const fmtNum = (n: number | null, digits: number) =>
  n === null ? "—" : n.toLocaleString("es-ES", { maximumFractionDigits: digits });

/** Fichas de boxes de las dos sesiones, lado a lado: medias por rueda y gasolina. */
function PitCompare({ a, b }: { a: SessionWithLaps; b: SessionWithLaps }) {
  const unit = commonUnit([...a.stops, ...b.stops]);
  const avgA = pitAverages(a.stops, unit);
  const avgB = pitAverages(b.stops, unit);
  const totA = pitTotals(a.stops);
  const totB = pitTotals(b.stops);
  const sign = (d: number, digits: number) =>
    d === 0 ? "±0" : `${d > 0 ? "+" : "−"}${Math.abs(d).toLocaleString("es-ES", { maximumFractionDigits: digits })}`;
  const diff = (x: number | null, y: number | null, digits: number) =>
    x === null || y === null ? "—" : sign(Math.round((y - x) * 10 ** digits) / 10 ** digits, digits);
  const fuelText = (f: FuelUse | null) => (f ? `${fmtNum(f.perLap, 2)} L/vuelta` : "—");

  return (
    <Card>
      <CardHeader>
        <CardTitle>Boxes</CardTitle>
        <p className="text-xs text-muted">
          Media de todas las fichas de cada sesión · temperatura media de la rueda en °C · presión en {unit}
        </p>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-muted">
                <th className="px-2 py-2 font-medium">Rueda</th>
                <th className="px-2 py-2 font-medium">A °C / {unit}</th>
                <th className="px-2 py-2 font-medium">B °C / {unit}</th>
                <th className="px-2 py-2 font-medium">B − A</th>
              </tr>
            </thead>
            <tbody>
              {WHEELS.map((w) => {
                const x = avgA.wheels[w];
                const y = avgB.wheels[w];
                return (
                  <tr key={w} className="border-t border-border/60">
                    <td className="px-2 py-2" title={WHEEL_LABELS[w]}>
                      <span className="rounded bg-accent/15 px-1.5 py-0.5 text-xs font-semibold text-accent">
                        {WHEEL_SHORT[w]}
                      </span>
                    </td>
                    <td className="px-2 py-2 tabular">
                      {fmtNum(x.temp, 1)} / {fmtNum(x.p, 2)}
                    </td>
                    <td className="px-2 py-2 tabular">
                      {fmtNum(y.temp, 1)} / {fmtNum(y.p, 2)}
                    </td>
                    <td className="px-2 py-2 tabular text-xs text-muted">
                      {diff(x.temp, y.temp, 1)} °C / {diff(x.p, y.p, 2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCell label="Fichas" value={`${a.stops.length} · ${b.stops.length}`} hint="A · B" size="base" />
          <StatCell
            label="Gasolina"
            value={`${fmtNum(totA.fuelL, 1)} · ${fmtNum(totB.fuelL, 1)} L`}
            hint="A · B"
            size="base"
          />
          <StatCell label="Consumo A" value={fuelText(a.fuel)} size="base" />
          <StatCell label="Consumo B" value={fuelText(b.fuel)} size="base" />
        </div>
      </CardContent>
    </Card>
  );
}

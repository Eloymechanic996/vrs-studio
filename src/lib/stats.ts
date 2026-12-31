import { isFlyingLap } from "@/lib/lap-kind";
import type { EventType, Lap, LapEvent, LapSector, TrackState } from "@/lib/supabase/types";

export interface LapStats {
  count: number;
  cleanCount: number;
  bestMs: number | null;
  bestId: string | null;
  averageMs: number | null;
  stddevMs: number | null;
  /** Coeficiente de variación: desviación / media. Menor = más consistente. */
  cv: number | null;
}

/** Una vuelta por debajo de este % de la mediana se considera un error de marcado. */
const MIN_VALID_RATIO = 0.7;
/** Vueltas más lentas que este % de la mejor no representan el ritmo (salida, tráfico...). */
const CLEAN_MAX_RATIO = 1.07;

function isGreen(lap: Pick<Lap, "track_state">): boolean {
  return (lap.track_state as TrackState) === "Green Flag";
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function fastest<T extends Pick<Lap, "lap_time_ms">>(laps: T[]): T | null {
  let best: T | null = null;
  for (const l of laps) {
    if (!best || l.lap_time_ms < best.lap_time_ms) best = l;
  }
  return best;
}

type PaceLap = Pick<Lap, "id" | "track_state" | "lap_kind" | "lap_time_ms">;

/** Más rápida que este % de lo normal ya puede ser media vuelta. */
const SPLIT_MAX_RATIO = 0.93;
/** Las dos mitades juntas suman una vuelta normal, con este margen. */
const SPLIT_SUM: [number, number] = [0.9, 1.15];

/**
 * Vueltas partidas por un toque de más: dos seguidas que juntas suman una vuelta
 * normal (45 s y 15 s donde las demás son de 60). La de 45 no es una vuelta, y
 * salía como la mejor.
 */
export function splitLaps<T extends PaceLap>(laps: T[]): [T, T][] {
  const flying = laps.filter((l) => isGreen(l) && isFlyingLap(l));
  if (flying.length < 3) return [];
  const usual = median(flying.map((l) => l.lap_time_ms));
  const out: [T, T][] = [];
  for (let i = 0; i < laps.length - 1; i++) {
    const [a, b] = [laps[i], laps[i + 1]];
    if (Math.min(a.lap_time_ms, b.lap_time_ms) > usual * SPLIT_MAX_RATIO) continue;
    const pieces = [a, b].filter(isFlyingLap);
    const rest = flying.filter((l) => l !== a && l !== b).map((l) => l.lap_time_ms);
    if (pieces.length === 0 || rest.length === 0) continue;
    const normal = median(rest);
    if (pieces.some((l) => l.lap_time_ms > normal * SPLIT_MAX_RATIO)) continue;
    const sum = a.lap_time_ms + b.lap_time_ms;
    if (sum < normal * SPLIT_SUM[0] || sum > normal * SPLIT_SUM[1]) continue;
    out.push([a, b]);
    i++; // La segunda mitad ya está emparejada.
  }
  return out;
}

/** Vueltas lanzadas, en verde y enteras: las que valen para medir el ritmo. */
function paceLaps<T extends PaceLap>(laps: T[]): T[] {
  const split = new Set(splitLaps(laps).flat().map((l) => l.id));
  // Las vueltas de salida y de entrada no son ritmo: fuera de mejor vuelta y media.
  const green = laps.filter((l) => isGreen(l) && isFlyingLap(l) && !split.has(l.id));
  if (green.length === 0) return [];
  const med = median(green.map((l) => l.lap_time_ms));
  return green.filter((l) => l.lap_time_ms >= med * MIN_VALID_RATIO);
}

function classify(laps: Lap[]): { clean: Lap[]; best: Lap | null } {
  const valid = paceLaps(laps);
  const best = fastest(valid);
  if (!best) return { clean: [], best: fastest(laps) };

  const limit = best.lap_time_ms * CLEAN_MAX_RATIO;
  return { clean: valid.filter((l) => l.lap_time_ms <= limit), best };
}

/** Vueltas cuyos sectores valen para la vuelta teórica: lanzadas, en verde y enteras. Si no hay ninguna, todas. */
export function sectorLapIds(laps: PaceLap[]): Set<string> {
  const ok = paceLaps(laps);
  return new Set((ok.length > 0 ? ok : laps).map((l) => l.id));
}

/** Identificadores de las vueltas que representan el ritmo real. */
export function cleanLapIds(laps: Lap[]): Set<string> {
  return new Set(classify(laps).clean.map((l) => l.id));
}

function meanAndDeviation(times: number[]): { mean: number; stddev: number } {
  const mean = times.reduce((a, t) => a + t, 0) / times.length;
  const variance = times.reduce((a, t) => a + (t - mean) ** 2, 0) / times.length;
  return { mean, stddev: Math.sqrt(variance) };
}

export function computeLapStats(laps: Lap[]): LapStats {
  const { clean, best } = classify(laps);
  const base: LapStats = {
    count: laps.length,
    cleanCount: clean.length,
    bestMs: best?.lap_time_ms ?? null,
    bestId: best?.id ?? null,
    averageMs: null,
    stddevMs: null,
    cv: null,
  };
  if (clean.length === 0) return base;

  const { mean, stddev } = meanAndDeviation(clean.map((l) => l.lap_time_ms));
  // Con una o dos vueltas no hay consistencia que medir (salía "Excelente").
  const cv = clean.length >= MIN_LAPS_FOR_CONSISTENCY && mean > 0 ? stddev / mean : null;
  return { ...base, averageMs: mean, stddevMs: stddev, cv };
}

/** Diferencia con una vuelta de referencia, en milisegundos con signo. */
export function lapDelta(lapMs: number, referenceMs: number | null): number | null {
  if (referenceMs === null) return null;
  return lapMs - referenceMs;
}

export function formatDelta(deltaMs: number | null): string {
  if (deltaMs === null) return "—";
  if (deltaMs === 0) return "0.000";
  const sign = deltaMs > 0 ? "+" : "-";
  const abs = Math.abs(deltaMs);
  const seconds = Math.floor(abs / 1000);
  const millis = Math.floor(abs % 1000);
  return `${sign}${seconds}.${String(millis).padStart(3, "0")}`;
}

/** Etiqueta de consistencia según el coeficiente de variación (umbrales de karting). */
/** Vueltas limpias necesarias para hablar de consistencia. */
export const MIN_LAPS_FOR_CONSISTENCY = 3;

export function consistencyLabel(cv: number | null): {
  label: string;
  tone: "success" | "info" | "warning" | "danger" | "muted";
} {
  if (cv === null) return { label: "—", tone: "muted" };
  if (cv < 0.005) return { label: "Excelente", tone: "success" };
  if (cv < 0.01) return { label: "Muy buena", tone: "success" };
  if (cv < 0.02) return { label: "Buena", tone: "info" };
  if (cv < 0.03) return { label: "Aceptable", tone: "warning" };
  return { label: "Irregular", tone: "danger" };
}

export function bestSectorTimes(
  sectors: LapSector[],
  sectorsCount: number,
): (number | null)[] {
  const best: (number | null)[] = Array.from({ length: sectorsCount }, () => null);
  for (const s of sectors) {
    const idx = s.sector_number - 1;
    if (idx < 0 || idx >= sectorsCount) continue;
    const current = best[idx];
    if (current === null || s.time_ms < current) best[idx] = s.time_ms;
  }
  return best;
}

export function theoreticalBestLap(bestSectors: (number | null)[]): number | null {
  if (bestSectors.length === 0) return null;
  let sum = 0;
  for (const t of bestSectors) {
    if (t === null) return null;
    sum += t;
  }
  return sum;
}

// ---------------------------------------------------------------------------
// Stints
// ---------------------------------------------------------------------------

export interface Stint {
  index: number;
  laps: Lap[];
  bestMs: number | null;
  averageMs: number | null;
  stddevMs: number | null;
  /** Pendiente de la recta de tiempos en vueltas limpias. Positivo = pierde ritmo. */
  decayMsPerLap: number | null;
  /** Vueltas con las que se han hecho la media y la desviación (sin salida ni entrada). */
  paceLaps: number;
  /** Duración de la parada que abre este stint. null en el primero o si no se midió. */
  pitInMs: number | null;
  /** Pit In de la parada que abre este stint. null en el primero. */
  openedBy: string | null;
}

/** Un Pit Out a menos de esto del Pit In no es una parada: el coche se quedó en boxes y el crono, parado. */
const MIN_STOP_MS = 1000;
const NOBODY: ReadonlySet<string> = new Set();

/**
 * Lo que duró una parada. Si el coche se quedó en boxes (`stayed`, los Pit In en
 * los que se dijo «No, se queda») no hay parada que medir: salía lo que se tardó
 * en rellenar la ficha.
 */
function stopMs(
  pair: { inId: string; inMs: number; outMs: number | null },
  stayed: ReadonlySet<string>,
): number | null {
  if (pair.outMs === null || stayed.has(pair.inId)) return null;
  const ms = pair.outMs - pair.inMs;
  return ms < MIN_STOP_MS ? null : ms;
}

/**
 * Empareja Pit In y Pit Out en orden de tiempo. Un Pit In repetido con la
 * parada ya abierta (doble toque) se ignora, y un Pit Out sin Pit In también.
 */
function pitPairs(events: LapEvent[]): { inId: string; inMs: number; outMs: number | null }[] {
  const isPit = (type: EventType) => type === "Pit In" || type === "Pit Out";
  const pit = events
    .filter((e) => isPit(e.event_type as EventType))
    .sort((a, b) => a.elapsed_ms - b.elapsed_ms);

  const pairs: { inId: string; inMs: number; outMs: number | null }[] = [];
  let open: LapEvent | null = null;
  for (const e of pit) {
    if (e.event_type === "Pit In") {
      if (open === null) open = e;
    } else if (open !== null) {
      pairs.push({ inId: open.id, inMs: open.elapsed_ms, outMs: e.elapsed_ms });
      open = null;
    }
  }
  if (open !== null) pairs.push({ inId: open.id, inMs: open.elapsed_ms, outMs: null });
  return pairs;
}

function linearSlope(points: { x: number; y: number }[]): number | null {
  if (points.length < 3) return null;
  const n = points.length;
  let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
  for (const { x, y } of points) {
    sumX += x;
    sumY += y;
    sumXY += x * y;
    sumXX += x * x;
  }
  const denom = n * sumXX - sumX * sumX;
  return denom === 0 ? null : (n * sumXY - sumX * sumY) / denom;
}

/**
 * Divide las vueltas en stints separados por paradas. La vuelta que termina
 * durante la parada pertenece al stint que acaba. Las métricas usan vueltas
 * limpias y, si un stint no tiene ninguna, todas las suyas.
 */
export function computeStints(
  laps: Lap[],
  events: LapEvent[],
  stayed: ReadonlySet<string> = NOBODY,
): Stint[] {
  if (laps.length === 0) return [];

  const ranges: { start: number; end: number; pitInMs: number | null; openedBy: string | null }[] = [];
  let cursor = 0;
  let previousPit: number | null = null;
  let previousId: string | null = null;
  let open = true;
  for (const pair of pitPairs(events)) {
    const { inId, outMs } = pair;
    if (!open) break;
    ranges.push({
      start: cursor,
      end: outMs ?? Number.POSITIVE_INFINITY,
      pitInMs: previousPit,
      openedBy: previousId,
    });
    if (outMs === null) {
      open = false;
    } else {
      previousPit = stopMs(pair, stayed);
      previousId = inId;
      cursor = outMs;
    }
  }
  if (open) {
    ranges.push({ start: cursor, end: Number.POSITIVE_INFINITY, pitInMs: previousPit, openedBy: previousId });
  }

  const clean = cleanLapIds(laps);
  const split = new Set(splitLaps(laps).flat().map((l) => l.id));
  const stints: Stint[] = [];
  for (const range of ranges) {
    const stintLaps = laps.filter(
      (l) => l.total_time_ms > range.start && l.total_time_ms <= range.end,
    );
    if (stintLaps.length === 0) continue;

    const cleanInStint = stintLaps.filter((l) => clean.has(l.id));
    // Sin vueltas limpias (lluvia, otras gomas) cuentan las lanzadas, y sólo si no
    // hay ninguna, todas: la de salida y la de entrada no son ritmo.
    const flying = stintLaps.filter((l) => isFlyingLap(l) && !split.has(l.id));
    const pace = cleanInStint.length > 0 ? cleanInStint : flying;
    const reference = pace.length > 0 ? pace : stintLaps;
    const times = reference.map((l) => l.lap_time_ms);
    const { mean, stddev } = meanAndDeviation(times);
    const decay = linearSlope(
      stintLaps.flatMap((l, x) => (clean.has(l.id) ? [{ x, y: l.lap_time_ms }] : [])),
    );

    stints.push({
      index: stints.length + 1,
      laps: stintLaps,
      paceLaps: pace.length,
      bestMs: Math.min(...times),
      averageMs: mean,
      stddevMs: stddev,
      decayMsPerLap: decay,
      pitInMs: range.pitInMs,
      openedBy: range.openedBy,
    });
  }
  return stints;
}

/** Suma de las paradas medidas (Pit In seguido de Pit Out, sin las que se quedó en boxes). */
export function totalPitTimeMs(events: LapEvent[], stayed: ReadonlySet<string> = NOBODY): number {
  return pitPairs(events).reduce((total, pair) => total + (stopMs(pair, stayed) ?? 0), 0);
}

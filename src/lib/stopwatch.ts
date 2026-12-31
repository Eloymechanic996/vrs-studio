import type { LapKind } from "@/lib/lap-kind";

/**
 * Lógica pura del cronómetro. No depende de React ni del navegador para poder
 * guardarse, recuperarse tras recargar y probarse con tests.
 *
 * `accumulated` es el tiempo total hasta el último arranque; `lapMark` y
 * `sectorMark` indican en qué tiempo total empezó la vuelta y el sector en curso.
 */
export interface StopwatchState {
  runningSince: number | null;
  accumulated: number;
  lapMark: number;
  sectorMark: number;
  pendingSectors: number[];
  /**
   * La vuelta en curso es de salida: se arrancó desde parado (Iniciar, tras
   * poner a cero o al salir de boxes) o viene después de una vuelta de entrada.
   */
  outLap?: boolean;
}

export function createStopwatch(baseTotalMs = 0): StopwatchState {
  return {
    runningSince: null,
    accumulated: baseTotalMs,
    lapMark: baseTotalMs,
    sectorMark: baseTotalMs,
    pendingSectors: [],
  };
}

export function totalElapsed(s: StopwatchState, now: number): number {
  return (
    s.accumulated +
    (s.runningSince === null ? 0 : Math.max(0, now - s.runningSince))
  );
}

export function lapElapsed(s: StopwatchState, now: number): number {
  return totalElapsed(s, now) - s.lapMark;
}

export function sectorElapsed(s: StopwatchState, now: number): number {
  return totalElapsed(s, now) - s.sectorMark;
}

export function start(s: StopwatchState, now: number): StopwatchState {
  if (s.runningSince !== null) return s;
  // Arrancar con la vuelta a cero (Iniciar, tras poner a cero o tras quedarse
  // en boxes) es salir a pista: esa vuelta es de salida. Reanudar a media vuelta, no.
  const fresh = s.accumulated === s.lapMark && s.pendingSectors.length === 0;
  return { ...s, runningSince: now, outLap: Boolean(s.outLap) || fresh };
}

export function pause(s: StopwatchState, now: number): StopwatchState {
  if (s.runningSince === null) return s;
  return { ...s, accumulated: totalElapsed(s, now), runningSince: null };
}

/**
 * Para y pone a cero la vuelta en curso, sin retroceder el tiempo acumulado de
 * la sesión: así los Pit In y demás eventos ya marcados siguen quedando antes
 * que lo que se marque después. Una vuelta en curso de más de `maxLapMs`
 * (cronómetro olvidado en marcha) solo avanza el total hasta ese máximo.
 */
export function reset(
  s: StopwatchState,
  lastTotalMs: number,
  now: number,
  maxLapMs = Number.POSITIVE_INFINITY,
): StopwatchState {
  const inProgress = Math.min(Math.max(0, lapElapsed(s, now)), maxLapMs);
  return createStopwatch(
    Math.round(Math.max(lastTotalMs, s.lapMark + inProgress)),
  );
}

/**
 * El coche se queda en boxes: el crono se para donde entró, no donde se guardó la
 * ficha. Un milisegundo después de lo último marcado, para que quede detrás.
 */
export function stayInBox(lastMarkedMs: number): StopwatchState {
  return createStopwatch(Math.round(lastMarkedMs) + 1);
}

export interface CompletedLap {
  lapMs: number;
  totalMs: number;
  sectors: number[] | null;
  kind: LapKind;
}

export type MarkResult =
  | { kind: "ignored"; state: StopwatchState }
  | { kind: "sector"; state: StopwatchState }
  | { kind: "lap"; state: StopwatchState; lap: CompletedLap };

export function markLap(
  s: StopwatchState,
  now: number,
  minLapMs: number,
): MarkResult {
  const lapMs = Math.round(lapElapsed(s, now));
  if (lapMs <= 0 || lapMs < minLapMs) return { kind: "ignored", state: s };
  const total = totalElapsed(s, now);
  return {
    kind: "lap",
    state: { ...s, lapMark: total, sectorMark: total, pendingSectors: [], outLap: false },
    lap: { lapMs, totalMs: Math.round(total), sectors: null, kind: s.outLap ? "out" : "normal" },
  };
}

/**
 * Box (Pit In): la vuelta en curso se cierra como vuelta de entrada (o de salida
 * y entrada si no llegó a pasar lanzado) y la siguiente será de salida. Si la
 * vuelta en curso es demasiado corta para ser una vuelta, no se apunta nada.
 */
export function markInLap(
  s: StopwatchState,
  now: number,
  minLapMs: number,
): { state: StopwatchState; lap: CompletedLap | null } {
  const lapMs = Math.round(lapElapsed(s, now));
  if (lapMs <= 0 || lapMs < minLapMs) return { state: { ...s, outLap: true }, lap: null };
  const total = totalElapsed(s, now);
  return {
    state: { ...s, lapMark: total, sectorMark: total, pendingSectors: [], outLap: true },
    lap: { lapMs, totalMs: Math.round(total), sectors: null, kind: s.outLap ? "inout" : "in" },
  };
}

export function markSector(
  s: StopwatchState,
  now: number,
  sectorsCount: number,
  minSectorMs: number,
): MarkResult {
  const sectorMs = Math.round(sectorElapsed(s, now));
  if (sectorMs <= 0 || sectorMs < minSectorMs)
    return { kind: "ignored", state: s };
  const total = totalElapsed(s, now);
  const sectors = [...s.pendingSectors, sectorMs];

  if (sectors.length < sectorsCount) {
    return {
      kind: "sector",
      state: { ...s, sectorMark: total, pendingSectors: sectors },
    };
  }

  return {
    kind: "lap",
    state: { ...s, lapMark: total, sectorMark: total, pendingSectors: [], outLap: false },
    lap: {
      lapMs: sectors.reduce((a, b) => a + b, 0),
      totalMs: Math.round(total),
      sectors,
      kind: s.outLap ? "out" : "normal",
    },
  };
}

/**
 * Deshace la última vuelta marcada (un toque de más): la vuelta en curso vuelve a
 * empezar donde empezaba la anulada, sin parar ni tocar el tiempo total.
 * `before` es el estado justo antes de marcar y `lapTotalMs` el total de la vuelta
 * anulada. Si después ya se marcó otra vuelta o un sector, o se puso a cero, no
 * se puede deshacer así (null) y hay que borrarla desde la tabla.
 */
export function undoLapMark(
  s: StopwatchState,
  before: StopwatchState,
  lapTotalMs: number,
): StopwatchState | null {
  const untouched =
    Math.round(s.lapMark) === lapTotalMs &&
    Math.round(s.sectorMark) === lapTotalMs &&
    s.pendingSectors.length === 0;
  if (!untouched) return null;
  return {
    ...s,
    lapMark: before.lapMark,
    sectorMark: before.sectorMark,
    pendingSectors: before.pendingSectors,
    outLap: before.outLap,
  };
}

/**
 * Calcula el acumulado de una vuelta escrita a mano. Con el cronómetro parado
 * avanza la sesión; en marcha es una vuelta olvidada y no toca el tiempo en curso.
 */
export function applyManualLap(
  s: StopwatchState,
  lapMs: number,
  lastTotalMs: number,
  now: number,
): { state: StopwatchState; totalMs: number } {
  if (s.runningSince !== null) {
    // Vuelta olvidada: ya forma parte de la vuelta en curso, así que esta
    // empieza a contar desde donde acabó la olvidada para no medirla dos veces.
    if (lapMs < lapElapsed(s, now)) {
      const mark = s.lapMark + lapMs;
      const sectorsKept = s.sectorMark >= mark;
      return {
        state: {
          ...s,
          lapMark: mark,
          sectorMark: sectorsKept ? s.sectorMark : mark,
          pendingSectors: sectorsKept ? s.pendingSectors : [],
        },
        totalMs: Math.round(mark),
      };
    }
    return {
      state: s,
      totalMs: Math.max(Math.round(totalElapsed(s, now)), lastTotalMs + lapMs),
    };
  }
  const totalMs = Math.max(s.accumulated, lastTotalMs) + lapMs;
  return { state: createStopwatch(totalMs), totalMs };
}

export function isStopwatchState(value: unknown): value is StopwatchState {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    (v.runningSince === null || typeof v.runningSince === "number") &&
    typeof v.accumulated === "number" &&
    typeof v.lapMark === "number" &&
    typeof v.sectorMark === "number" &&
    Array.isArray(v.pendingSectors)
  );
}

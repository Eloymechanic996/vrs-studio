import type { PitStop, TyreSetRow } from "@/lib/supabase/types";

/** Ficha de una parada en boxes, tal y como la usa la app. */
export const WHEELS = ["fl", "fr", "rl", "rr"] as const;
export type Wheel = (typeof WHEELS)[number];
export const WHEEL_FIELDS = ["in", "mid", "out", "p"] as const;
export type WheelField = (typeof WHEEL_FIELDS)[number];
export type WheelData = Partial<Record<WheelField, number>>;
export type Tyres = Partial<Record<Wheel, WheelData>>;
export type PressureUnit = "bar" | "psi";

/** Nomenclatura de pista, en inglés: FL = Front Left, FR = Front Right, RL = Rear Left, RR = Rear Right. */
export const WHEEL_LABELS: Record<Wheel, string> = {
  fl: "Front Left",
  fr: "Front Right",
  rl: "Rear Left",
  rr: "Rear Right",
};
export const WHEEL_SHORT: Record<Wheel, string> = { fl: "FL", fr: "FR", rl: "RL", rr: "RR" };
export const TEMP_LABELS: Record<Exclude<WheelField, "p">, string> = {
  in: "Interior",
  mid: "Medio",
  out: "Exterior",
};

/** Lo exterior queda fuera del coche: en las ruedas izquierdas va primero, en las derechas al final. */
export function tempOrder(wheel: Wheel): Exclude<WheelField, "p">[] {
  return wheel === "fl" || wheel === "rl" ? ["out", "mid", "in"] : ["in", "mid", "out"];
}

export const DAMAGE_PARTS = [
  "Alerón delantero",
  "Alerón trasero",
  "Pontones",
  "Suelo",
  "Suspensión",
  "Dirección",
  "Frenos",
  "Motor",
  "Chasis",
  "Escape",
] as const;

export const TEMP_RANGE = { min: -30, max: 300 };
export const PRESSURE_RANGE: Record<PressureUnit, { min: number; max: number }> = {
  bar: { min: 0, max: 10 },
  psi: { min: 0, max: 100 },
};
export const FUEL_MAX_L = 500;
export const COMMENTS_MAX = 1000;
export const DAMAGE_NOTES_MAX = 500;

export interface PitStopData {
  eventId: string;
  driverComments: string | null;
  tyres: Tyres;
  pressureUnit: PressureUnit;
  damage: boolean;
  damageNotes: string | null;
  fuelAddedL: number | null;
  tyresChanged: boolean;
  /** Juego de ruedas que se monta en esta parada (solo con cambio de ruedas). */
  tyreSetId: string | null;
  /** ¿Vuelve a salir tras la parada? null = no se dijo (antes de existir). */
  rejoins?: boolean | null;
}

/** Número escrito en el móvil: admite coma decimal ("1,25") y espacios. Vacío → null. */
export function parseDecimal(text: string): number | null | "invalid" {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  if (!/^-?\d+(\.\d+)?$/.test(t) && !/^-?\.\d+$/.test(t)) return "invalid";
  const n = Number(t);
  return Number.isFinite(n) ? n : "invalid";
}

/** Limpia lo que viene de la base de datos (o de un dato viejo) a la forma esperada. */
export function normalizeTyres(raw: unknown): Tyres {
  const out: Tyres = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const w of WHEELS) {
    const src = (raw as Record<string, unknown>)[w];
    if (!src || typeof src !== "object") continue;
    const data: WheelData = {};
    for (const f of WHEEL_FIELDS) {
      const v = (src as Record<string, unknown>)[f];
      if (typeof v === "number" && Number.isFinite(v)) data[f] = v;
    }
    if (Object.keys(data).length > 0) out[w] = data;
  }
  return out;
}

export function fromRow(row: PitStop): PitStopData {
  return {
    eventId: row.event_id,
    driverComments: row.driver_comments,
    tyres: normalizeTyres(row.tyres),
    pressureUnit: row.pressure_unit === "psi" ? "psi" : "bar",
    damage: row.damage,
    damageNotes: row.damage_notes,
    fuelAddedL: row.fuel_added_l === null ? null : Number(row.fuel_added_l),
    tyresChanged: row.tyres_changed,
    tyreSetId: row.tyre_set_id ?? null,
    rejoins: row.rejoins ?? null,
  };
}

/** ¿Tiene algo apuntado? Una ficha vacía no cuenta como rellenada. */
export function hasContent(p: PitStopData): boolean {
  return Boolean(
    p.driverComments ||
    Object.keys(p.tyres).length > 0 ||
    p.damage ||
    p.fuelAddedL !== null ||
    p.tyresChanged ||
    p.rejoins === false,
  );
}

const fmt = (n: number) => n.toLocaleString("es-ES", { maximumFractionDigits: 2 });

/** Resumen en una línea para la lista de eventos. */
export function pitSummary(p: PitStopData, setName?: string | null): string {
  const parts: string[] = [];
  if (p.fuelAddedL !== null && p.fuelAddedL > 0) parts.push(`+${fmt(p.fuelAddedL)} L`);
  if (p.tyresChanged) parts.push(setName ? `Monta ${setName}` : "Cambio de ruedas");
  if (p.damage) parts.push(p.damageNotes ? `Daños: ${p.damageNotes}` : "Daños");
  if (p.rejoins === false) parts.push("Se queda en boxes");
  const pressures = WHEELS.map((w) => p.tyres[w]?.p).filter((v): v is number => v !== undefined);
  if (pressures.length > 0)
    parts.push(`Presiones ${pressures.map(fmt).join("/")} ${p.pressureUnit}`);
  else if (Object.keys(p.tyres).length > 0) parts.push("Temperaturas");
  if (p.driverComments) parts.push(`"${p.driverComments}"`);
  return parts.join(" · ");
}

/** Valor para un campo de texto: los números con coma, como se escriben en España. */
export function numberToField(n: number | undefined | null): string {
  return n === undefined || n === null ? "" : String(n).replace(".", ",");
}

// ---------------------------------------------------------------------------
// Lectura de neumáticos. Reglas orientativas de pista: con caída negativa el
// interior trabaja algo más caliente que el exterior; el centro dice si la
// presión está alta (centro caliente) o baja (centro frío).
// ---------------------------------------------------------------------------

export type Tone = "success" | "warning" | "info";
export interface Reading {
  tone: Tone;
  text: string;
}

/** Interior más caliente que el exterior hasta esto: caída normal. */
export const CAMBER_MAX_DIFF = 12;
/** Exterior más caliente que el interior a partir de esto: falta caída. */
export const CAMBER_MIN_DIFF = -3;
/** Centro frente a la media de los bordes. */
export const PRESSURE_DIFF = 4;

const deg = (n: number) => `${fmt(Math.abs(Math.round(n * 10) / 10))} °C`;

/** Qué dicen las temperaturas de una rueda. Vacío si no hay datos suficientes. */
export function wheelReading(d: WheelData | undefined): Reading[] {
  if (!d) return [];
  const out: Reading[] = [];
  if (d.in !== undefined && d.out !== undefined) {
    const diff = d.in - d.out;
    if (diff > CAMBER_MAX_DIFF) {
      out.push({ tone: "warning", text: `Interior ${deg(diff)} más caliente: demasiada caída` });
    } else if (diff < CAMBER_MIN_DIFF) {
      out.push({ tone: "warning", text: `Exterior ${deg(diff)} más caliente: le falta caída` });
    } else {
      out.push({ tone: "success", text: "Caída correcta" });
    }
  }
  if (d.mid !== undefined && d.in !== undefined && d.out !== undefined) {
    const m = d.mid - (d.in + d.out) / 2;
    if (m > PRESSURE_DIFF)
      out.push({ tone: "warning", text: `Centro ${deg(m)} más caliente: presión alta` });
    else if (m < -PRESSURE_DIFF)
      out.push({ tone: "warning", text: `Centro ${deg(m)} más frío: presión baja` });
    else out.push({ tone: "success", text: "Presión equilibrada" });
  }
  return out;
}

/** Media de las temperaturas apuntadas de una rueda (null si no hay ninguna). */
export function wheelAvg(d: WheelData | undefined): number | null {
  const t = [d?.in, d?.mid, d?.out].filter((v): v is number => v !== undefined);
  return t.length ? t.reduce((a, b) => a + b, 0) / t.length : null;
}

const avgOf = (list: (number | null)[]) => {
  const v = list.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

/** Reparto de temperatura delante/detrás e izquierda/derecha. */
export function balanceReading(t: Tyres): Reading[] {
  const out: Reading[] = [];
  const front = avgOf([wheelAvg(t.fl), wheelAvg(t.fr)]);
  const rear = avgOf([wheelAvg(t.rl), wheelAvg(t.rr)]);
  if (front !== null && rear !== null && Math.abs(front - rear) >= 8) {
    out.push({
      tone: "info",
      text:
        front > rear
          ? `Delante ${deg(front - rear)} más caliente que detrás (tendencia a subvirar)`
          : `Detrás ${deg(rear - front)} más caliente que delante (tendencia a sobrevirar)`,
    });
  }
  const left = avgOf([wheelAvg(t.fl), wheelAvg(t.rl)]);
  const right = avgOf([wheelAvg(t.fr), wheelAvg(t.rr)]);
  if (left !== null && right !== null && Math.abs(left - right) >= 8) {
    out.push({
      tone: "info",
      text: `Lado ${left > right ? "izquierdo" : "derecho"} ${deg(left - right)} más caliente (normal si el circuito gira más hacia el ${left > right ? "derecho" : "izquierdo"})`,
    });
  }
  return out;
}

/** Los Pit In en los que se dijo «No, se queda»: ahí no hay tiempo de parada. */
export function stayedInPits(stops: Iterable<PitStopData>): Set<string> {
  return new Set([...stops].filter((p) => p.rejoins === false).map((p) => p.eventId));
}

/** Totales de la sesión para el resumen de Stints. */
export function pitTotals(stops: PitStopData[]) {
  return {
    fuelL: Math.round(stops.reduce((a, p) => a + (p.fuelAddedL ?? 0), 0) * 10) / 10,
    tyreChanges: stops.filter((p) => p.tyresChanged).length,
    damaged: stops.filter((p) => p.damage).length,
  };
}

/** Diferencia con la parada anterior ("+3 °C", "−0,05"). null si falta alguno de los dos datos. */
export function delta(
  now: number | null | undefined,
  before: number | null | undefined,
): number | null {
  if (now === null || now === undefined || before === null || before === undefined) return null;
  return Math.round((now - before) * 100) / 100;
}

export function formatSigned(n: number, digits = 1): string {
  const r = n.toLocaleString("es-ES", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
  return n > 0 ? `+${r}` : n < 0 ? r.replace("-", "−") : "±0";
}

// ---------------------------------------------------------------------------
// Presión objetivo en caliente (M-185)
// ---------------------------------------------------------------------------

export const BAR_TO_PSI = 14.5038;
/** Margen dentro del cual la presión está "en objetivo". */
export const TARGET_TOLERANCE: Record<PressureUnit, number> = { bar: 0.02, psi: 0.3 };

export interface PressureTarget {
  value: number;
  unit: PressureUnit;
}

/** Objetivo guardado, o null si no hay (o el dato no sirve). */
export function parseTarget(
  value: number | string | null | undefined,
  unit: string | null | undefined,
): PressureTarget | null {
  const v = value === null || value === undefined ? NaN : Number(value);
  if (!Number.isFinite(v) || v <= 0) return null;
  if (unit !== "bar" && unit !== "psi") return null;
  return { value: v, unit };
}

// ---------------------------------------------------------------------------
// Juegos de ruedas («stints» en la app): cada uno con su presión objetivo
// ---------------------------------------------------------------------------

export const TYRE_SET_NAME_MAX = 40;

export interface TyreSet {
  id: string;
  name: string;
  target: PressureTarget | null;
  /** Es el que se monta al empezar la sesión. */
  isStart: boolean;
  createdAt: string;
}

export function tyreSetFromRow(row: TyreSetRow): TyreSet {
  return {
    id: row.id,
    name: row.name,
    target: parseTarget(row.target_pressure, row.target_pressure_unit),
    isStart: row.is_start,
    createdAt: row.created_at,
  };
}

/**
 * Juego montado en cada tramo de la sesión. Clave null = desde la salida; clave
 * = id del Pit In = lo que lleva el coche al salir de esa parada. Si en una
 * parada no se cambian las ruedas (o no se dice cuál), sigue el mismo juego.
 */
export function mountTimeline(
  events: { id: string; event_type: string; elapsed_ms: number }[],
  stops: Map<string, PitStopData>,
  sets: TyreSet[],
): Map<string | null, string | null> {
  const known = new Set(sets.map((s) => s.id));
  let current = sets.find((s) => s.isStart)?.id ?? null;
  const out = new Map<string | null, string | null>([[null, current]]);
  const pitIns = events
    .filter((e) => e.event_type === "Pit In")
    .sort((a, b) => a.elapsed_ms - b.elapsed_ms);
  for (const e of pitIns) {
    const stop = stops.get(e.id);
    if (stop?.tyresChanged && stop.tyreSetId && known.has(stop.tyreSetId)) current = stop.tyreSetId;
    out.set(e.id, current);
  }
  return out;
}

/** El juego que llevaba el coche al entrar en esta parada (el que se mide en caliente). */
export function mountedBefore(
  events: { id: string; event_type: string; elapsed_ms: number }[],
  stops: Map<string, PitStopData>,
  sets: TyreSet[],
  eventId: string,
): TyreSet | null {
  const timeline = mountTimeline(events, stops, sets);
  const self = events.find((e) => e.id === eventId);
  let id = timeline.get(null) ?? null;
  if (self) {
    const before = events
      .filter((e) => e.event_type === "Pit In" && e.id !== eventId && e.elapsed_ms <= self.elapsed_ms)
      .sort((a, b) => a.elapsed_ms - b.elapsed_ms)
      .at(-1);
    if (before) id = timeline.get(before.id) ?? null;
  }
  return sets.find((s) => s.id === id) ?? null;
}

export function convertPressure(value: number, from: PressureUnit, to: PressureUnit): number {
  if (from === to) return value;
  return from === "bar" ? value * BAR_TO_PSI : value / BAR_TO_PSI;
}

/**
 * Presión medida en caliente frente al objetivo. Lo que sobra o falta en
 * caliente es, más o menos, lo que hay que quitar o poner en frío.
 */
export function targetReading(
  p: number | undefined,
  unit: PressureUnit,
  target: PressureTarget | null,
): Reading | null {
  if (p === undefined || !target) return null;
  const goal = convertPressure(target.value, target.unit, unit);
  const diff = Math.round((p - goal) * 100) / 100;
  const amount = `${fmt(Math.abs(diff))} ${unit}`;
  if (Math.abs(diff) <= TARGET_TOLERANCE[unit]) return { tone: "success", text: "En objetivo" };
  return diff > 0
    ? { tone: "warning", text: `${amount} por encima: baja unos ${amount} en frío` }
    : { tone: "warning", text: `${amount} por debajo: sube unos ${amount} en frío` };
}

// ---------------------------------------------------------------------------
// Copiar de la parada anterior (M-186)
// ---------------------------------------------------------------------------

/** La última parada anterior a esta que tenga alguna presión apuntada. */
export function previousWithPressures(
  events: { id: string; event_type: string; elapsed_ms: number }[],
  stops: Map<string, PitStopData>,
  eventId: string,
  atMs: number,
): PitStopData | null {
  let best: PitStopData | null = null;
  let bestMs = -Infinity;
  for (const e of events) {
    if (e.event_type !== "Pit In" || e.id === eventId || e.elapsed_ms > atMs) continue;
    const d = stops.get(e.id);
    if (!d || !WHEELS.some((w) => d.tyres[w]?.p !== undefined)) continue;
    if (e.elapsed_ms >= bestMs) {
      best = d;
      bestMs = e.elapsed_ms;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Consumo de gasolina (M-184)
// ---------------------------------------------------------------------------

export interface FuelUse {
  /** Litros por vuelta, de media. */
  perLap: number;
  /** Vueltas y litros con los que se ha calculado. */
  laps: number;
  litres: number;
  /** Última carga y cuántas vueltas da, a ese consumo. */
  lastFill: number | null;
  lapsPerFill: number | null;
}

/**
 * Lo que se echa en cada parada es lo que se gastó desde la última en que se echó
 * (o desde la salida): así sale el consumo sin saber el tamaño del depósito.
 * `stops` en orden, con la vuelta en curso de cada Pit In.
 */
export function fuelUse(stops: { lap: number | null; fuelAddedL: number | null }[]): FuelUse | null {
  let prevLap = 1;
  let laps = 0;
  let litres = 0;
  let lastFill: number | null = null;
  for (const s of stops) {
    if (s.lap === null) continue;
    const between = s.lap - prevLap;
    // Una parada sin gasolina (sólo ruedas) no cierra el tramo: lo que se eche en
    // la siguiente es también lo gastado en las vueltas de antes de ésta.
    if (s.fuelAddedL === null || s.fuelAddedL <= 0) continue;
    lastFill = s.fuelAddedL;
    if (between > 0) {
      laps += between;
      litres += s.fuelAddedL;
    }
    prevLap = s.lap;
  }
  if (laps === 0) return null;
  const perLap = Math.round((litres / laps) * 100) / 100;
  return {
    perLap,
    laps,
    litres: Math.round(litres * 10) / 10,
    lastFill,
    lapsPerFill: lastFill !== null && perLap > 0 ? Math.floor(lastFill / perLap) : null,
  };
}

// ---------------------------------------------------------------------------
// Comparar fichas entre sesiones (M-188)
// ---------------------------------------------------------------------------

export interface PitAverages {
  /** Fichas con algún dato de ruedas. */
  count: number;
  wheels: Record<Wheel, { temp: number | null; p: number | null }>;
}

/** Media por rueda (temperatura y presión, en `unit`) de todas las paradas de una sesión. */
export function pitAverages(stops: PitStopData[], unit: PressureUnit): PitAverages {
  const wheels = {} as PitAverages["wheels"];
  for (const w of WHEELS) {
    const temps = stops.map((s) => wheelAvg(s.tyres[w])).filter((v): v is number => v !== null);
    const ps = stops
      .map((s) => (s.tyres[w]?.p === undefined ? null : convertPressure(s.tyres[w]!.p!, s.pressureUnit, unit)))
      .filter((v): v is number => v !== null);
    wheels[w] = {
      temp: temps.length ? Math.round((temps.reduce((a, b) => a + b, 0) / temps.length) * 10) / 10 : null,
      p: ps.length ? Math.round((ps.reduce((a, b) => a + b, 0) / ps.length) * 100) / 100 : null,
    };
  }
  return { count: stops.filter((s) => Object.keys(s.tyres).length > 0).length, wheels };
}

/** La unidad que más se ha usado (bar si empatan o no hay fichas). */
export function commonUnit(stops: PitStopData[]): PressureUnit {
  const psi = stops.filter((s) => s.pressureUnit === "psi").length;
  return psi > stops.length - psi ? "psi" : "bar";
}

/** Lo que la ficha de una parada necesita saber de los juegos de ruedas. */
export function pitTyreContext(
  events: { id: string; event_type: string; elapsed_ms: number }[],
  stops: Map<string, PitStopData>,
  sets: TyreSet[],
  eventId: string,
): { mounted: TyreSet | null; firstStint: boolean } {
  const self = events.find((e) => e.id === eventId);
  const firstStint = !events.some(
    (e) => e.event_type === "Pit In" && e.id !== eventId && self !== undefined && e.elapsed_ms <= self.elapsed_ms,
  );
  return { mounted: mountedBefore(events, stops, sets, eventId), firstStint };
}

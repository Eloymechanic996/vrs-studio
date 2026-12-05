import type { PitStop } from "@/lib/supabase/types";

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
  };
}

/** ¿Tiene algo apuntado? Una ficha vacía no cuenta como rellenada. */
export function hasContent(p: PitStopData): boolean {
  return Boolean(
    p.driverComments ||
    Object.keys(p.tyres).length > 0 ||
    p.damage ||
    p.fuelAddedL !== null ||
    p.tyresChanged,
  );
}

const fmt = (n: number) => n.toLocaleString("es-ES", { maximumFractionDigits: 2 });

/** Resumen en una línea para la lista de eventos. */
export function pitSummary(p: PitStopData): string {
  const parts: string[] = [];
  if (p.fuelAddedL !== null && p.fuelAddedL > 0) parts.push(`+${fmt(p.fuelAddedL)} L`);
  if (p.tyresChanged) parts.push("Ruedas nuevas");
  if (p.damage) parts.push(p.damageNotes ? `Daños: ${p.damageNotes}` : "Daños");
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

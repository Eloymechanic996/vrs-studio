import type { PitStop } from "@/lib/supabase/types";

/** Ficha de una parada en boxes, tal y como la usa la app. */
export const WHEELS = ["fl", "fr", "rl", "rr"] as const;
export type Wheel = (typeof WHEELS)[number];
export const WHEEL_FIELDS = ["in", "mid", "out", "p"] as const;
export type WheelField = (typeof WHEEL_FIELDS)[number];
export type WheelData = Partial<Record<WheelField, number>>;
export type Tyres = Partial<Record<Wheel, WheelData>>;
export type PressureUnit = "bar" | "psi";

export const WHEEL_LABELS: Record<Wheel, string> = {
  fl: "Delantera izquierda",
  fr: "Delantera derecha",
  rl: "Trasera izquierda",
  rr: "Trasera derecha",
};
export const WHEEL_SHORT: Record<Wheel, string> = { fl: "DI", fr: "DD", rl: "TI", rr: "TD" };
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

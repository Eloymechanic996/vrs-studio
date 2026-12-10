import type { CircuitRow } from "@/lib/supabase/types";

/**
 * Biblioteca de circuitos: los de cada usuario y los generales (user_id null),
 * que ven todos. Aquí van las etiquetas, el formato y la validación común.
 */

export const TRACK_KINDS = ["kart", "circuit", "rally", "offroad", "oval", "other"] as const;
export const SURFACES = ["asphalt", "dirt", "gravel", "mixed", "other"] as const;
export const DIRECTIONS = ["clockwise", "counterclockwise"] as const;
export const PIT_ENTRIES = ["before_line", "after_line"] as const;

export type TrackKind = (typeof TRACK_KINDS)[number];
export type Surface = (typeof SURFACES)[number];
export type Direction = (typeof DIRECTIONS)[number];
export type PitEntry = (typeof PIT_ENTRIES)[number];

export const TRACK_KIND_LABELS: Record<TrackKind, string> = {
  kart: "Circuito de karting",
  circuit: "Circuito de velocidad",
  rally: "Tramo de rally",
  offroad: "Off-road / tierra",
  oval: "Óvalo",
  other: "Otro",
};

export const SURFACE_LABELS: Record<Surface, string> = {
  asphalt: "Asfalto",
  dirt: "Tierra",
  gravel: "Grava",
  mixed: "Mixto",
  other: "Otra",
};

export const DIRECTION_LABELS: Record<Direction, string> = {
  clockwise: "Horario (a derechas)",
  counterclockwise: "Antihorario (a izquierdas)",
};

export const PIT_ENTRY_LABELS: Record<PitEntry, string> = {
  before_line: "Antes de meta",
  after_line: "Después de meta",
};

export type Circuit = CircuitRow;

/** Lo que llega de un circuito compartido (sin dueño, id ni box habitual). */
export type SharedCircuit = Omit<
  CircuitRow,
  "id" | "user_id" | "share_token" | "usual_pit_box" | "created_at" | "updated_at"
>;

export const isGeneral = (c: Pick<CircuitRow, "user_id">) => c.user_id === null;

/** 3250 → «3.250» (en es-ES, Intl no agrupa los números de 4 cifras). */
export function groupThousands(n: number): string {
  const [int, dec] = String(n).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return dec ? `${grouped},${dec}` : grouped;
}

/** 3250 → «3.250 m» */
export function formatMeters(m: number | null | undefined): string | null {
  if (m === null || m === undefined) return null;
  return `${groupThousands(m)} m`;
}

/** Nombre completo: «Circuit de Calafat · Trazado completo» */
export function circuitTitle(c: Pick<CircuitRow, "name" | "layout_name">): string {
  return c.layout_name ? `${c.name} · ${c.layout_name}` : c.name;
}

/** Resumen corto para listas: «3.250 m · Horario · 16 curvas» */
export function circuitSummary(c: Partial<CircuitRow>): string {
  const parts: string[] = [];
  const len = formatMeters(c.length_m);
  if (len) parts.push(len);
  if (c.direction && (DIRECTIONS as readonly string[]).includes(c.direction))
    parts.push(c.direction === "clockwise" ? "Horario" : "Antihorario");
  const hasCorners = c.corners_right != null || c.corners_left != null;
  if (hasCorners) parts.push(`${(c.corners_right ?? 0) + (c.corners_left ?? 0)} curvas`);
  if (c.is_variant) parts.push("Variante");
  return parts.join(" · ");
}

export function placeText(c: Partial<CircuitRow>): string {
  return [c.location, c.region, c.country].filter(Boolean).join(", ");
}

/** Campos que se copian al duplicar o importar un circuito. */
export const COPY_FIELDS = [
  "name",
  "layout_name",
  "is_variant",
  "location",
  "region",
  "country",
  "track_kind",
  "surface",
  "direction",
  "length_m",
  "width_m",
  "corners_right",
  "corners_left",
  "longest_straight_m",
  "elevation_m",
  "pit_entry",
  "pit_speed_kmh",
  "sectors_count",
  "lap_record_ms",
  "lap_record_holder",
  "noise_limit_db",
  "website",
  "notes",
] as const;

type CopyField = (typeof COPY_FIELDS)[number];

/** Copia limpia de los datos de un circuito (para importarlo a tu biblioteca). */
export function copyOf(c: Partial<Record<CopyField, unknown>>): Partial<Pick<CircuitRow, CopyField>> {
  const out: Record<string, unknown> = {};
  for (const k of COPY_FIELDS) if (c[k] !== undefined) out[k] = c[k];
  return out as Partial<Pick<CircuitRow, CopyField>>;
}

/** Token del enlace para compartir: 16 letras y números al azar. */
export function newShareToken(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

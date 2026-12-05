import { computeLapStats } from "@/lib/stats";
import type { Lap } from "@/lib/supabase/types";
import { formatLapTime } from "@/lib/utils";
import { pitTotals, type PitStopData } from "@/lib/pit-stops";

/**
 * Resumen corto de la sesión para mandarlo por WhatsApp o donde sea.
 * Solo números de pista: nada de notas ni comentarios del piloto.
 */
export function sessionShareText(input: {
  name: string;
  circuit: string | null;
  /** AAAA-MM-DD */
  date: string;
  laps: Lap[];
  pitIns: number;
  pitStops: PitStopData[];
  url: string | null;
}): string {
  const [y, m, d] = input.date.split("-");
  const head = [input.name, input.circuit, `${d}/${m}/${y}`].filter(Boolean).join(" · ");
  const lines = [`🏁 ${head}`];
  const stats = computeLapStats(input.laps);
  if (stats.count === 0) {
    lines.push("Aún sin vueltas.");
  } else {
    const best = input.laps.find((l) => l.id === stats.bestId);
    const parts = [`${stats.count} ${stats.count === 1 ? "vuelta" : "vueltas"}`];
    if (stats.bestMs !== null)
      parts.push(`mejor ${formatLapTime(stats.bestMs)}${best ? ` (V${best.lap_number})` : ""}`);
    if (stats.averageMs !== null) parts.push(`media ${formatLapTime(Math.round(stats.averageMs))}`);
    lines.push(parts.join(" · "));
  }
  if (input.pitIns > 0) {
    const fuel = pitTotals(input.pitStops).fuelL;
    lines.push(
      `${input.pitIns} ${input.pitIns === 1 ? "parada" : "paradas"}${fuel > 0 ? ` · ${fuel.toLocaleString("es-ES")} L de gasolina` : ""}`,
    );
  }
  if (input.url) lines.push(input.url);
  return lines.join("\n");
}

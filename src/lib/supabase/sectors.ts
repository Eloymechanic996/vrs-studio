import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import type { LapSector } from "./types";

const PAGE = 1000;

/**
 * Todos los sectores de una sesión. Antes se pedían con la lista de ids de las
 * vueltas: con más de ~300 vueltas con sectores la petición era enorme y
 * PostgREST corta en 1000 filas, así que se perdían sectores. Ahora se filtra
 * por la sesión de la vuelta y se pide por páginas.
 */
export async function sectorsOfSession(
  supabase: SupabaseClient<Database>,
  sessionId: string,
): Promise<LapSector[]> {
  const out: LapSector[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("lap_sectors")
      .select("id, lap_id, sector_number, time_ms, created_at, laps!inner(session_id)")
      .eq("laps.session_id", sessionId)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error || !data) break;
    for (const { id, lap_id, sector_number, time_ms, created_at } of data) {
      out.push({ id, lap_id, sector_number, time_ms, created_at });
    }
    if (data.length < PAGE) break;
  }
  return out;
}

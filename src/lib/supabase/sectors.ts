import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import type { LapSector } from "./types";
import { allRows } from "./load";

/**
 * Todos los sectores de una sesión. Antes se pedían con la lista de ids de las
 * vueltas: con más de ~300 vueltas con sectores la petición era enorme y
 * PostgREST corta en 1000 filas, así que se perdían sectores. Ahora se filtra
 * por la sesión de la vuelta y se pide por páginas. Si una falla, lanza el error:
 * con sectores de menos la vuelta teórica sale mal.
 */
export async function sectorsOfSession(
  supabase: SupabaseClient<Database>,
  sessionId: string,
): Promise<LapSector[]> {
  const rows = await allRows((from, to) =>
    supabase
      .from("lap_sectors")
      .select("id, lap_id, sector_number, time_ms, created_at, laps!inner(session_id)")
      .eq("laps.session_id", sessionId)
      .order("id")
      .range(from, to),
  );
  return rows.map(({ id, lap_id, sector_number, time_ms, created_at }) => ({
    id,
    lap_id,
    sector_number,
    time_ms,
    created_at,
  }));
}

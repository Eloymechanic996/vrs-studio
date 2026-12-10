import type { SupabaseClient } from "@supabase/supabase-js";
import { circuitTitle } from "@/lib/circuits";
import type { Database } from "@/lib/supabase/types";

/** Lo que el formulario de sesión necesita de cada circuito de la biblioteca. */
export interface CircuitOption {
  id: string;
  title: string;
  general: boolean;
  usualPitBox: string | null;
  sectorsCount: number | null;
}

export async function loadCircuitOptions(supabase: SupabaseClient<Database>): Promise<CircuitOption[]> {
  const { data } = await supabase
    .from("circuits")
    .select("id, name, layout_name, user_id, usual_pit_box, sectors_count")
    .order("name")
    .order("layout_name");
  return (data ?? []).map((c) => ({
    id: c.id,
    title: circuitTitle(c),
    general: c.user_id === null,
    usualPitBox: c.usual_pit_box,
    sectorsCount: c.sectors_count,
  }));
}

import { NextResponse } from "next/server";
import { problemPage } from "@/lib/problem-page";
import { allRows, must } from "@/lib/supabase/load";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Copia completa de los datos del usuario, en JSON. Entera o nada: antes se quedaba
 * en las primeras mil vueltas, y lo que no se podía leer salía como una lista vacía.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await readEverything(supabase, user).catch(() => null);
  if (!body) {
    return problemPage("No se ha podido preparar la copia de tus datos. Inténtalo de nuevo.", {
      href: "/settings",
      label: "Volver a Ajustes",
    });
  }

  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="vrs-studio-datos.json"',
      "Cache-Control": "no-store",
    },
  });
}

async function readEverything(
  supabase: Awaited<ReturnType<typeof createClient>>,
  user: { id: string; email?: string },
) {
  const [sessions, laps, sectors, events, setups, settings, profile, pitStops, tyreSets, circuits] =
    await Promise.all([
      allRows((a, b) => supabase.from("sessions").select("*").order("date").order("id").range(a, b)),
      allRows((a, b) =>
        supabase
          .from("laps")
          .select("*")
          .order("session_id")
          .order("lap_number")
          .order("id")
          .range(a, b),
      ),
      allRows((a, b) => supabase.from("lap_sectors").select("*").order("id").range(a, b)),
      allRows((a, b) => supabase.from("events").select("*").order("id").range(a, b)),
      allRows((a, b) => supabase.from("setups").select("*").order("id").range(a, b)),
      supabase.from("user_settings").select("*").maybeSingle(),
      supabase.from("profiles").select("*").maybeSingle(),
      allRows((a, b) => supabase.from("pit_stops").select("*").order("event_id").range(a, b)),
      allRows((a, b) => supabase.from("tyre_sets").select("*").order("id").range(a, b)),
      // Solo los tuyos: los generales no son datos de la cuenta.
      allRows((a, b) =>
        supabase.from("circuits").select("*").eq("user_id", user.id).order("id").range(a, b),
      ),
    ]);
  return {
    exported_at: new Date().toISOString(),
    email: user.email,
    profile: must(profile),
    settings: must(settings),
    sessions,
    laps,
    lap_sectors: sectors,
    events,
    setups,
    pit_stops: pitStops,
    tyre_sets: tyreSets,
    circuits,
  };
}

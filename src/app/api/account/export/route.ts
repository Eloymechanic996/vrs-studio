import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Copia completa de los datos del usuario, en JSON. */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const [sessions, laps, sectors, events, setups, settings, profile, pitStops, tyreSets, circuits] = await Promise.all([
    supabase.from("sessions").select("*").order("date"),
    supabase.from("laps").select("*").order("lap_number"),
    supabase.from("lap_sectors").select("*"),
    supabase.from("events").select("*"),
    supabase.from("setups").select("*"),
    supabase.from("user_settings").select("*").maybeSingle(),
    supabase.from("profiles").select("*").maybeSingle(),
    supabase.from("pit_stops").select("*"),
    supabase.from("tyre_sets").select("*"),
    // Solo los tuyos: los generales no son datos de la cuenta.
    supabase.from("circuits").select("*").eq("user_id", user.id),
  ]);

  const body = {
    exported_at: new Date().toISOString(),
    email: user.email,
    profile: profile.data,
    settings: settings.data,
    sessions: sessions.data ?? [],
    laps: laps.data ?? [],
    lap_sectors: sectors.data ?? [],
    events: events.data ?? [],
    setups: setups.data ?? [],
    pit_stops: pitStops.data ?? [],
    tyre_sets: tyreSets.data ?? [],
    circuits: circuits.data ?? [],
  };

  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="vrs-studio-datos.json"',
      "Cache-Control": "no-store",
    },
  });
}

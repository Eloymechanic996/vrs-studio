import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { isMissingTable } from "@/lib/supabase/load";
import { sectorsOfSession } from "@/lib/supabase/sectors";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RealtimeRefresher } from "@/components/realtime-refresher";
import { SESSION_TYPE_LABELS, WEATHER_LABELS } from "@/lib/labels";
import { todayISO, upcomingLabel } from "@/lib/session-dates";
import { fromRow, tyreSetFromRow } from "@/lib/pit-stops";
import { ConditionsCard } from "./conditions-card";
import { ExportButtons } from "./export-buttons";
import { SessionWorkspace } from "./session-workspace";
import { ShareToggle } from "./share-toggle";
import { ShareSummaryButton } from "./share-summary-button";
import { sessionShareText } from "@/lib/share-summary";

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const loadSession = () => supabase.from("sessions").select("*").eq("id", id).maybeSingle();
  let sessionRow = await loadSession();
  // Un fallo suelto de la base no debe sacarte de la sesión a media tanda.
  if (sessionRow.error) sessionRow = await loadSession();
  if (sessionRow.error) throw new Error(sessionRow.error.message);
  const session = sessionRow.data;
  if (!session) notFound();

  const [lapRows, eventRows, setupRow, { data: copyCandidates }, pitRows, tyreRows] =
    await Promise.all([
      supabase
        .from("laps")
        .select("*")
        .eq("session_id", id)
        .order("lap_number", { ascending: true }),
      supabase
        .from("events")
        .select("*")
        .eq("session_id", id)
        .order("created_at", { ascending: true }),
      supabase.from("setups").select("*").eq("session_id", id).maybeSingle(),
      supabase
        .from("sessions")
        .select("id, name, date")
        .eq("modality", session.modality)
        .neq("id", id)
        .order("date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(30),
      // Si la tabla aún no existe (migración sin aplicar), simplemente no hay fichas.
      supabase.from("pit_stops").select("*").eq("session_id", id),
      // Igual: sin la tabla de juegos de ruedas, la sesión funciona sin ellos.
      supabase.from("tyre_sets").select("*").eq("session_id", id).order("created_at"),
    ]);

  // null = no se ha podido cargar. No es lo mismo que «no hay», y se enseña distinto.
  const laps = lapRows.error ? null : lapRows.data;
  const events = eventRows.error ? null : eventRows.data;
  const setup = setupRow.error ? null : { row: setupRow.data };
  const pitStops =
    pitRows.error && !isMissingTable(pitRows.error) ? null : (pitRows.data ?? []).map(fromRow);
  const tyreSets =
    tyreRows.error && !isMissingTable(tyreRows.error)
      ? null
      : (tyreRows.data ?? []).map(tyreSetFromRow);
  const lapIds = (laps ?? []).map((l) => l.id);
  const sectors =
    lapIds.length > 0 ? await sectorsOfSession(supabase, id).catch(() => null) : [];

  const today = todayISO();
  const upcoming = session.date > today ? upcomingLabel(session.date, today) : null;

  return (
    <div className="flex flex-col gap-4">
      <RealtimeRefresher
        sessionId={session.id}
        knownIds={[...lapIds, ...(events ?? []).map((e) => e.id)]}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/sessions"
            aria-label="Volver"
            className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "shrink-0")}
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{session.name}</h1>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <Badge variant="accent">{SESSION_TYPE_LABELS[session.session_type]}</Badge>
              <Badge variant="muted">{session.modality}</Badge>
              {session.circuit_id ? (
                <Link href={`/circuits/${session.circuit_id}`} className="inline-flex">
                  <Badge variant="info">{session.circuit ?? "Circuito"}</Badge>
                </Link>
              ) : session.circuit ? (
                <Badge variant="info">{session.circuit}</Badge>
              ) : null}
              {session.pit_box ? <Badge variant="muted">Box {session.pit_box}</Badge> : null}
              {session.driver ? <Badge variant="default">{session.driver}</Badge> : null}
              {upcoming ? <Badge variant="info">Preparada · {upcoming}</Badge> : null}
              {session.weather ? (
                <Badge variant="muted">{WEATHER_LABELS[session.weather]}</Badge>
              ) : null}
              {session.air_temp !== null ? (
                <Badge variant="muted">{session.air_temp} °C aire</Badge>
              ) : null}
              {session.track_temp !== null ? (
                <Badge variant="muted">{session.track_temp} °C pista</Badge>
              ) : null}
              {session.sectors_count > 0 ? (
                <Badge variant="muted">{session.sectors_count} sectores</Badge>
              ) : null}
            </div>
          </div>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <ShareToggle
            sessionId={session.id}
            isPublic={session.is_public}
            slug={session.public_slug}
          />
          {laps && events && pitStops ? (
            <ShareSummaryButton
              slug={session.is_public ? session.public_slug : null}
              text={sessionShareText({
                name: session.name,
                circuit: session.circuit,
                date: session.date,
                laps,
                pitIns: events.filter((e) => e.event_type === "Pit In").length,
                pitStops,
                url: null,
              })}
            />
          ) : null}
          <ExportButtons sessionId={session.id} />
        </div>
      </div>

      <ConditionsCard session={session} serverToday={today} />

      <SessionWorkspace
        session={session}
        laps={laps}
        events={events}
        setup={setup}
        sectors={sectors}
        pitStops={pitStops}
        tyreSets={tyreSets}
        copyCandidates={copyCandidates ?? []}
      />
    </div>
  );
}

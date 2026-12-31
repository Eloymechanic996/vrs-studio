import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MapPin } from "lucide-react";
import { allRows, must } from "@/lib/supabase/load";
import { createClient } from "@/lib/supabase/server";
import { CircuitDetails } from "@/components/circuit-details";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { circuitTitle, isGeneral, placeText } from "@/lib/circuits";
import { SESSION_TYPE_LABELS } from "@/lib/labels";
import { computeLapStats } from "@/lib/stats";
import type { Lap } from "@/lib/supabase/types";
import { cn, formatLapTime, parseDateOnly } from "@/lib/utils";
import { CircuitActions } from "./circuit-actions";

export const metadata: Metadata = { title: "Circuito" };

export default async function CircuitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const circuit = must(await supabase.from("circuits").select("*").eq("id", id).maybeSingle());
  if (!circuit) notFound();

  const sessions = must(
    await supabase
      .from("sessions")
      .select("id, name, date, session_type, pit_box")
      .eq("circuit_id", id)
      .order("date", { ascending: false })
      .limit(50),
  );
  const ids = (sessions ?? []).map((s) => s.id);
  // Cincuenta sesiones pasan fácil de mil vueltas: sin pedirlas todas, tu mejor vuelta podía faltar.
  const laps: Lap[] = ids.length
    ? await allRows((from, to) =>
        supabase
          .from("laps")
          .select("*")
          .in("session_id", ids)
          .order("session_id")
          .order("lap_number")
          .order("id")
          .range(from, to),
      )
    : [];
  const bySession = new Map<string, Lap[]>();
  for (const l of laps ?? []) bySession.set(l.session_id, [...(bySession.get(l.session_id) ?? []), l]);
  const bests = new Map<string, number | null>();
  for (const s of sessions ?? []) bests.set(s.id, computeLapStats(bySession.get(s.id) ?? []).bestMs);
  const allBest = [...bests.values()].filter((v): v is number => v !== null);
  const myBest = allBest.length ? Math.min(...allBest) : null;
  const general = isGeneral(circuit);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Link
            href="/circuits"
            aria-label="Volver"
            className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "shrink-0")}
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold tracking-tight">
              {circuitTitle(circuit)}
              {general ? <Badge variant="info">General</Badge> : null}
            </h1>
            {placeText(circuit) ? (
              <p className="mt-0.5 flex items-center gap-1 text-sm text-muted">
                <MapPin className="h-3.5 w-3.5" /> {placeText(circuit)}
              </p>
            ) : null}
          </div>
        </div>
        <CircuitActions
          circuitId={circuit.id}
          name={circuitTitle(circuit)}
          general={general}
          shareToken={circuit.share_token}
        />
      </div>

      {general ? (
        <p className="rounded-lg border border-border bg-surface/60 px-4 py-3 text-sm text-muted">
          Circuito general: lo ven todos los usuarios y no se puede cambiar. Si quieres apuntar tus
          propios datos (tu box, notas, otro trazado), cópialo a tu biblioteca.
        </p>
      ) : null}

      <CircuitDetails circuit={circuit} />

      <Card>
        <CardHeader>
          <CardTitle>Tus sesiones aquí</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {myBest !== null ? (
            <p className="text-sm">
              Tu mejor vuelta en este circuito:{" "}
              <span className="tabular font-semibold text-accent">{formatLapTime(myBest)}</span>
            </p>
          ) : null}
          {(sessions ?? []).length === 0 ? (
            <p className="text-sm text-muted">
              Aún no hay sesiones en este circuito. Elígelo al crear una sesión.
            </p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {(sessions ?? []).map((s) => {
                const best = bests.get(s.id) ?? null;
                return (
                  <li key={s.id}>
                    <Link
                      href={`/sessions/${s.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 hover:bg-surface-hover"
                    >
                      <span>
                        <span className="font-medium">{s.name}</span>
                        <span className="block text-xs text-muted">
                          {parseDateOnly(s.date).toLocaleDateString("es-ES")} ·{" "}
                          {SESSION_TYPE_LABELS[s.session_type]}
                          {s.pit_box ? ` · Box ${s.pit_box}` : ""}
                        </span>
                      </span>
                      <span className="tabular text-sm">{best !== null ? formatLapTime(best) : "—"}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <Link href={`/sessions/new?circuit=${circuit.id}`} className={cn(buttonVariants({ variant: "secondary" }), "justify-self-start")}>
            Nueva sesión en este circuito
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}

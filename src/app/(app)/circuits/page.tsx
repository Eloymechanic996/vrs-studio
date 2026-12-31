import type { Metadata } from "next";
import Link from "next/link";
import { MapPin, Plus } from "lucide-react";
import { allRows, must } from "@/lib/supabase/load";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { circuitSummary, circuitTitle, isGeneral, placeText, type Circuit } from "@/lib/circuits";

export const metadata: Metadata = { title: "Circuitos" };

export default async function CircuitsPage() {
  const supabase = await createClient();
  const [circuits, used] = await Promise.all([
    supabase.from("circuits").select("*").order("name").order("layout_name").then(must),
    allRows((from, to) =>
      supabase
        .from("sessions")
        .select("circuit_id")
        .not("circuit_id", "is", null)
        .order("id")
        .range(from, to),
    ),
  ]);
  const counts = new Map<string, number>();
  for (const s of used ?? []) if (s.circuit_id) counts.set(s.circuit_id, (counts.get(s.circuit_id) ?? 0) + 1);
  const all = circuits ?? [];
  const mine = all.filter((c) => !isGeneral(c));
  const general = all.filter(isGeneral);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Circuitos</h1>
          <p className="text-sm text-muted">
            Tu biblioteca de circuitos: elígelos al crear una sesión y compártelos con tu equipo.
          </p>
        </div>
        <Link href="/circuits/new" className={buttonVariants()}>
          <Plus className="h-4 w-4" /> Nuevo circuito
        </Link>
      </div>

      <section aria-labelledby="mine" className="grid gap-3">
        <h2 id="mine" className="text-sm font-semibold uppercase tracking-wider text-muted">
          Mis circuitos ({mine.length})
        </h2>
        {mine.length > 0 ? (
          <CircuitGrid circuits={mine} counts={counts} />
        ) : (
          <p className="rounded-xl border border-dashed border-border p-5 text-sm text-muted">
            Aún no tienes circuitos propios. Crea uno, copia uno general para adaptarlo o abre el enlace
            que te pase un compañero.
          </p>
        )}
      </section>

      {general.length > 0 ? (
        <section aria-labelledby="general" className="grid gap-3">
          <h2 id="general" className="text-sm font-semibold uppercase tracking-wider text-muted">
            Generales · para todos ({general.length})
          </h2>
          <CircuitGrid circuits={general} counts={counts} />
        </section>
      ) : null}
    </div>
  );
}

function CircuitGrid({ circuits, counts }: { circuits: Circuit[]; counts: Map<string, number> }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {circuits.map((c) => {
        const n = counts.get(c.id) ?? 0;
        return (
          <li key={c.id}>
            <Link
              href={`/circuits/${c.id}`}
              className="block h-full rounded-xl border border-border bg-surface/60 p-4 transition-colors hover:bg-surface-hover"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-semibold">{circuitTitle(c)}</h3>
                {isGeneral(c) ? <Badge variant="info">General</Badge> : c.share_token ? <Badge variant="muted">Compartido</Badge> : null}
              </div>
              {placeText(c) ? (
                <p className="mt-1 flex items-center gap-1 text-xs text-muted">
                  <MapPin className="h-3 w-3" /> {placeText(c)}
                </p>
              ) : null}
              {circuitSummary(c) ? <p className="mt-2 text-sm">{circuitSummary(c)}</p> : null}
              <p className="mt-2 text-xs text-muted">
                {n === 0 ? "Sin sesiones" : n === 1 ? "1 sesión" : `${n} sesiones`}
              </p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

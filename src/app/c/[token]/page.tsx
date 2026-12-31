import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, Timer } from "lucide-react";
import { must } from "@/lib/supabase/load";
import { createClient } from "@/lib/supabase/server";
import { CircuitDetails } from "@/components/circuit-details";
import { buttonVariants } from "@/components/ui/button";
import { circuitTitle, placeText, type SharedCircuit } from "@/lib/circuits";
import { isSignedIn } from "@/lib/viewer";
import { ImportCircuit } from "./import-circuit";

export const dynamic = "force-dynamic";

// Un enlace compartido no es para buscadores.
export const metadata: Metadata = {
  title: "Circuito compartido",
  robots: { index: false, follow: false },
};

export default async function SharedCircuitPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9]{12,32}$/.test(token)) notFound();
  const supabase = await createClient();
  const data = must(await supabase.rpc("get_shared_circuit", { p_token: token }));
  if (!data) notFound();
  const circuit = data as unknown as SharedCircuit;
  const signedIn = await isSignedIn();
  const next = encodeURIComponent(`/c/${token}`);

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 pb-16">
      <nav className="flex items-center justify-between py-5">
        <Link href="/inicio" className="flex min-h-10 items-center gap-2 font-bold tracking-tight">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-accent to-accent-2 text-on-accent">
            <Timer className="h-4 w-4" />
          </span>
          VRS <span className="text-accent">Studio</span>
        </Link>
      </nav>

      <header className="py-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-accent">Circuito compartido</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-balance">{circuitTitle(circuit)}</h1>
        {placeText(circuit) ? (
          <p className="mt-1 flex items-center gap-1 text-sm text-muted">
            <MapPin className="h-3.5 w-3.5" /> {placeText(circuit)}
          </p>
        ) : null}
      </header>

      <div className="mb-6 rounded-xl border border-accent/30 bg-accent/5 p-4">
        {signedIn ? (
          <ImportCircuit token={token} />
        ) : (
          <div className="grid gap-3">
            <p className="text-sm">
              Te han pasado este circuito. Entra en VRS Studio para añadirlo a tu biblioteca y usarlo en
              tus sesiones.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link href={`/login?next=${next}`} className={buttonVariants()}>
                Iniciar sesión y añadirlo
              </Link>
              <Link href={`/login?mode=signup&next=${next}`} className={buttonVariants({ variant: "secondary" })}>
                Crear cuenta gratis
              </Link>
            </div>
          </div>
        )}
      </div>

      <CircuitDetails circuit={circuit} />
    </main>
  );
}

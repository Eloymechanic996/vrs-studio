import { SessionForm } from "@/components/session-form";
import { loadCircuitOptions } from "@/lib/circuit-options";
import { createClient } from "@/lib/supabase/server";

export default async function NewSessionPage({
  searchParams,
}: {
  searchParams: Promise<{ circuit?: string | string[] }>;
}) {
  const { circuit } = await searchParams;
  const circuits = await loadCircuitOptions(await createClient());
  // «Nueva sesión en este circuito» desde la ficha del circuito.
  const preset = typeof circuit === "string" && circuits.some((c) => c.id === circuit) ? circuit : undefined;
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Nueva sesión</h1>
        <p className="text-sm text-muted">
          Rellena los datos generales. Luego podrás añadir tiempos, eventos y setup.
        </p>
      </div>
      <SessionForm circuits={circuits} presetCircuitId={preset} />
    </div>
  );
}

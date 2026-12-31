import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { must } from "@/lib/supabase/load";
import { createClient } from "@/lib/supabase/server";
import { CircuitForm } from "@/components/circuit-form";
import { circuitTitle } from "@/lib/circuits";

export const metadata: Metadata = { title: "Editar circuito" };

export default async function EditCircuitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const circuit = must(
    await supabase
      .from("circuits")
      .select("*")
      .eq("id", id)
      .eq("user_id", user?.id ?? "")
      .maybeSingle(),
  );
  // Los generales no se editan: se copian a tu biblioteca desde su ficha.
  if (!circuit) notFound();

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Editar circuito</h1>
        <p className="text-sm text-muted">{circuitTitle(circuit)}</p>
      </div>
      <CircuitForm circuit={circuit} />
    </div>
  );
}

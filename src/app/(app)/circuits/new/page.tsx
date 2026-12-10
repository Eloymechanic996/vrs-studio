import type { Metadata } from "next";
import { CircuitForm } from "@/components/circuit-form";

export const metadata: Metadata = { title: "Nuevo circuito" };

export default function NewCircuitPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Nuevo circuito</h1>
        <p className="text-sm text-muted">
          Solo el nombre es obligatorio: el resto lo puedes completar cuando lo sepas.
        </p>
      </div>
      <CircuitForm />
    </div>
  );
}

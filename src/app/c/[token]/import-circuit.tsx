"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LibraryBig } from "lucide-react";
import { importSharedCircuit } from "@/app/(app)/circuits/actions";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

/** «Añadir a mi biblioteca»: guarda una copia del circuito compartido. */
export function ImportCircuit({ token }: { token: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="grid gap-3">
      <p className="text-sm">
        Añade una copia a tu biblioteca: podrás elegirlo al crear sesiones y cambiar lo que quieras.
      </p>
      <Button
        className="justify-self-start"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            try {
              const r = await importSharedCircuit(token);
              if (!r.ok) return setError(r.error);
              router.push(`/circuits/${r.id}`);
            } catch {
              setError("Sin conexión: inténtalo de nuevo.");
            }
          })
        }
      >
        <LibraryBig className="h-4 w-4" /> {pending ? "Añadiendo…" : "Añadir a mi biblioteca"}
      </Button>
      {error ? <Notice tone="error">{error}</Notice> : null}
    </div>
  );
}

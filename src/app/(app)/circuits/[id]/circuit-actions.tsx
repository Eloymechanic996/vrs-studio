"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Link2, Link2Off, Pencil, Share2, Trash2 } from "lucide-react";
import {
  copyCircuit,
  deleteCircuit,
  shareCircuit,
  unshareCircuit,
} from "@/app/(app)/circuits/actions";
import { useToast } from "@/components/toast";
import { Button, buttonVariants } from "@/components/ui/button";

const noop = () => () => {};

/** Botones de la ficha: editar, compartir y borrar (propios) o copiar (generales). */
export function CircuitActions({
  circuitId,
  name,
  general,
  shareToken,
}: {
  circuitId: string;
  name: string;
  general: boolean;
  shareToken: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [token, setToken] = useState(shareToken);
  // El dominio solo se sabe en el navegador.
  const origin = useSyncExternalStore(noop, () => window.location.origin, () => "");
  const shareUrl = () => `${window.location.origin}/c/${token}`;

  function run<T>(fn: () => Promise<T>, then: (r: T) => void) {
    startTransition(async () => {
      try {
        then(await fn());
      } catch {
        toast({ message: "Sin conexión: inténtalo de nuevo.", tone: "error" });
      }
    });
  }

  if (general) {
    return (
      <Button
        disabled={pending}
        onClick={() =>
          run(
            () => copyCircuit(circuitId),
            (r) => {
              if (!r.ok) return toast({ message: r.error, tone: "error" });
              toast({ message: "Copiado a tu biblioteca", tone: "success", duration: 1800 });
              router.push(`/circuits/${r.id}/edit`);
            },
          )
        }
      >
        <Copy className="h-4 w-4" /> Copiar a mi biblioteca
      </Button>
    );
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl());
      toast({ message: "Enlace copiado", tone: "success", duration: 1500 });
    } catch {
      toast({ message: "No se pudo copiar: mantén pulsado el enlace para copiarlo.", tone: "error" });
    }
  }

  async function nativeShare() {
    try {
      await navigator.share({ title: name, text: `Circuito ${name} para VRS Studio`, url: shareUrl() });
    } catch {
      // Cancelado o no disponible: no pasa nada.
    }
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap justify-end gap-2">
        <Link href={`/circuits/${circuitId}/edit`} className={buttonVariants({ variant: "secondary" })}>
          <Pencil className="h-4 w-4" /> Editar
        </Link>
        {token ? null : (
          <Button
            variant="secondary"
            disabled={pending}
            onClick={() =>
              run(
                () => shareCircuit(circuitId),
                (r) => {
                  if (!r.ok) return toast({ message: r.error, tone: "error" });
                  setToken(r.token);
                },
              )
            }
          >
            <Share2 className="h-4 w-4" /> Compartir
          </Button>
        )}
        <Button
          variant="ghost"
          aria-label="Borrar circuito"
          disabled={pending}
          onClick={() => {
            if (!confirm(`¿Borrar «${name}»? Las sesiones que lo usan se quedan sin circuito de la biblioteca (conservan el nombre).`)) return;
            run(
              () => deleteCircuit(circuitId),
              (r) => {
                if (r && !r.ok) toast({ message: r.error, tone: "error" });
              },
            );
          }}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      {token ? (
        <div className="w-full max-w-md rounded-lg border border-accent/30 bg-accent/5 p-3 text-sm">
          <p className="flex items-center gap-1.5 font-medium">
            <Link2 className="h-4 w-4 text-accent" /> Enlace para compartir
          </p>
          <p className="mt-1 text-xs text-muted">
            Quien lo abra puede añadir una copia a su biblioteca. Tus sesiones y tu box no se comparten.
          </p>
          <input
            readOnly
            aria-label="Enlace del circuito"
            value={`${origin}/c/${token}`}
            onFocus={(e) => e.currentTarget.select()}
            className="mt-2 w-full rounded-md border border-border bg-background px-2 py-1.5 font-mono text-xs"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void copyLink()}>
              <Copy className="h-4 w-4" /> Copiar enlace
            </Button>
            <Button size="sm" variant="secondary" onClick={() => void nativeShare()}>
              <Share2 className="h-4 w-4" /> Enviar…
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() =>
                run(
                  () => unshareCircuit(circuitId),
                  (r) => {
                    if (!r.ok) return toast({ message: r.error, tone: "error" });
                    setToken(null);
                    toast({ message: "El enlace ya no funciona", duration: 1800 });
                  },
                )
              }
            >
              <Link2Off className="h-4 w-4" /> Dejar de compartir
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

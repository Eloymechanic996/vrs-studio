"use client";

import { useState, useTransition } from "react";
import { MonitorSmartphone } from "lucide-react";
import { signOutEverywhere } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useOutbox } from "@/lib/outbox";
import { clearPrivateCaches, forgetSyncedOutbox } from "@/lib/private-data";

/** Cerrar la sesión en todos los dispositivos: móvil perdido, PC prestado del colegio… */
export function SignOutEverywhere() {
  const queue = useOutbox();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onClick() {
    const unsent = queue.filter((op) => !op.synced).length;
    const warning =
      unsent > 0
        ? `\n\nOjo: en este dispositivo hay ${unsent} datos sin enviar; no se enviarán hasta que vuelvas a entrar.`
        : "";
    if (
      !confirm(
        `¿Cerrar la sesión en todos los dispositivos, también en este?\n\nTendrás que volver a entrar en cada uno.${warning}`,
      )
    ) {
      return;
    }
    setError(null);
    startTransition(async () => {
      try {
        await clearPrivateCaches().catch(() => {});
        forgetSyncedOutbox();
        const result = await signOutEverywhere();
        // Si todo va bien, la acción redirige a /login y no se llega aquí.
        if (result && !result.ok) setError(result.error);
      } catch (e) {
        // La redirección de Next llega como "error" controlado: se deja pasar.
        if (e instanceof Error && /NEXT_REDIRECT/.test(e.message)) throw e;
        setError("Sin conexión: hace falta internet para cerrar la sesión en los demás dispositivos.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-3 border-t border-border/60 pt-4">
      <div>
        <h3 className="text-sm font-medium">Cerrar sesión en todos los dispositivos</h3>
        <p className="mt-1 text-sm text-muted">
          Útil si has entrado desde un móvil u ordenador que no es tuyo, o si has perdido el móvil.
          Los demás dispositivos tendrán que volver a iniciar sesión al abrir la app (como mucho en
          una hora, si ya la tenían abierta). Este también se cerrará.
        </p>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button
        type="button"
        variant="outline"
        onClick={onClick}
        disabled={pending}
        className="self-start"
      >
        <MonitorSmartphone className="h-4 w-4" />
        {pending ? "Cerrando…" : "Cerrar sesión en todos"}
      </Button>
    </div>
  );
}

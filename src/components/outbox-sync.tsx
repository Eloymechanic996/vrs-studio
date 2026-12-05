"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CloudOff, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { discardFailed, flushOutbox, onOutboxSynced, useOutbox } from "@/lib/outbox";

/** Mantiene la cola enviándose y muestra en la cabecera lo que falta por guardar. */
export function OutboxSync() {
  const router = useRouter();
  const queue = useOutbox();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    const onOnline = () => {
      update();
      void flushOutbox();
    };
    update();
    void flushOutbox();
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", update);
    const interval = setInterval(() => void flushOutbox(), 15000);
    const unsubscribe = onOutboxSynced(() => router.refresh());
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", update);
      clearInterval(interval);
      unsubscribe();
    };
  }, [router]);

  // Lo rechazado no se va a enviar nunca: no cuenta como "Enviando" (antes se quedaba ahí para siempre).
  const failed = queue.filter((op) => !op.synced && op.error);
  const pending = queue.filter((op) => !op.synced && !op.error).length;

  function reviewFailed() {
    const reasons = [...new Set(failed.map((op) => op.error))].slice(0, 3).join(" · ");
    if (
      confirm(
        `${failed.length === 1 ? "1 dato no se ha podido guardar" : `${failed.length} datos no se han podido guardar`} y no se va${failed.length === 1 ? "" : "n"} a poder enviar (${reasons}).

Si la sesión se borró en otro dispositivo, es normal. ¿Descartarlo${failed.length === 1 ? "" : "s"}?`,
      )
    ) {
      discardFailed();
    }
  }

  if (!offline && pending === 0 && failed.length === 0) return null;

  return (
    <>
      {offline || pending > 0 ? (
        <Badge variant={offline ? "warning" : "info"} title="Datos guardados en este dispositivo">
          {offline ? <CloudOff className="h-3 w-3" /> : <RefreshCw className="h-3 w-3" />}
          {offline ? "Sin conexión" : "Enviando"}
          {pending > 0 ? ` · ${pending}` : ""}
        </Badge>
      ) : null}
      {failed.length > 0 ? (
        <button
          type="button"
          onClick={reviewFailed}
          title="Datos que el servidor ha rechazado"
          className="inline-flex min-h-8 items-center gap-1 rounded-full border border-danger/50 bg-danger/10 px-2.5 text-xs font-medium text-danger pointer-coarse:min-h-10"
        >
          <AlertTriangle className="h-3 w-3" /> {failed.length} sin guardar
        </button>
      ) : null}
    </>
  );
}

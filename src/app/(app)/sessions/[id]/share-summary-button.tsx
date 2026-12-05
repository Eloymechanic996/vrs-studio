"use client";

import { Share2 } from "lucide-react";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";

/**
 * Manda el resumen de la sesión con el menú de compartir del móvil (WhatsApp,
 * Telegram…). Donde no hay menú (PC), lo copia para pegarlo.
 * El enlace público solo va si la sesión está compartida.
 */
export function ShareSummaryButton({ text, slug }: { text: string; slug: string | null }) {
  const toast = useToast();

  async function share() {
    const url = slug ? `${window.location.origin}/s/${slug}` : null;
    const full = url ? `${text}\n${url}` : text;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ text: full });
        return;
      } catch (e) {
        // Cerrar el menú sin elegir nada no es un error.
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(full);
      toast({ message: "Resumen copiado: pégalo donde quieras.", tone: "success" });
    } catch {
      toast({ message: "No se pudo copiar el resumen.", tone: "error" });
    }
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      title="Compartir resumen (WhatsApp…)"
      aria-label="Compartir resumen"
      onClick={() => void share()}
    >
      <Share2 className="h-4 w-4" />
    </Button>
  );
}

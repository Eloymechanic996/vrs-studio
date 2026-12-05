"use client";

import { useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";

/** Lo que hay que mantener pulsado para quitar el candado: un roce no basta. */
export const UNLOCK_HOLD_MS = 800;

/**
 * Botón del candado de la vista compacta: se desbloquea manteniéndolo pulsado.
 * La barra se llena mientras se mantiene; soltar antes lo cancela.
 * Con teclado, Enter desbloquea (con teclado no hay roces sin querer).
 */
export function HoldToUnlock({ onUnlock }: { onUnlock: () => void }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<number | null>(null);

  const cancel = () => {
    setHolding(false);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };

  useEffect(() => cancel, []);

  return (
    <button
      type="button"
      aria-label="Pantalla bloqueada. Mantén pulsado para desbloquear"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        setHolding(true);
        timer.current = window.setTimeout(() => {
          timer.current = null;
          setHolding(false);
          onUnlock();
        }, UNLOCK_HOLD_MS);
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onUnlock();
        }
      }}
      className="relative h-10 min-w-0 flex-1 touch-none select-none overflow-hidden rounded-md border border-warning text-sm font-medium text-warning [-webkit-touch-callout:none]"
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 bg-warning/25"
        style={{
          width: holding ? "100%" : "0%",
          transition: holding ? `width ${UNLOCK_HOLD_MS}ms linear` : "none",
        }}
      />
      <span className="relative flex items-center justify-center gap-2">
        <Lock className="h-4 w-4" /> Bloqueado · mantén pulsado
      </span>
    </button>
  );
}

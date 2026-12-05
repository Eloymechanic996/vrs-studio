"use client";

import { useEffect, useRef } from "react";
import { Pause, Play, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { lapElapsed, totalElapsed, type StopwatchState } from "@/lib/stopwatch";
import { cn, formatLapTime } from "@/lib/utils";

export interface PitClockProps {
  state: StopwatchState;
  /** Tiempo total del cronómetro al pulsar Pit In: de aquí sale cuánto lleva parado. */
  pitInAtMs: number;
  onToggle: () => void;
  onMark: () => void;
  canMark: boolean;
  markLabel: string;
}

const FRAME_MS = 100;

/**
 * El cronómetro dentro de la ficha de boxes: se ve el tiempo y cuánto lleva
 * el coche parado sin cerrar la ficha, y se puede pausar o marcar vuelta.
 * Pinta directamente en el DOM (10 veces por segundo), como el reloj grande.
 */
export function PitClock({
  state,
  pitInAtMs,
  onToggle,
  onMark,
  canMark,
  markLabel,
}: PitClockProps) {
  const lapRef = useRef<HTMLSpanElement>(null);
  const pitRef = useRef<HTMLSpanElement>(null);
  const running = state.runningSince !== null;

  useEffect(() => {
    let frame = 0;
    let last = 0;
    const paint = () => {
      const now = Date.now();
      if (now - last >= FRAME_MS || state.runningSince === null) {
        last = now;
        const lap = formatLapTime(lapElapsed(state, now));
        const pit = formatLapTime(Math.max(0, totalElapsed(state, now) - pitInAtMs));
        if (lapRef.current && lapRef.current.textContent !== lap) lapRef.current.textContent = lap;
        if (pitRef.current && pitRef.current.textContent !== pit) pitRef.current.textContent = pit;
      }
      if (state.runningSince !== null) frame = requestAnimationFrame(paint);
    };
    paint();
    return () => cancelAnimationFrame(frame);
  }, [state, pitInAtMs]);

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border bg-surface-hover/40 px-4 py-2"
      aria-label="Cronómetro"
    >
      <div className="flex min-w-0 gap-4 tabular">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted">Vuelta en curso</p>
          <p
            className={cn(
              "text-lg font-bold leading-tight",
              running ? "text-accent" : "text-foreground",
            )}
          >
            <span ref={lapRef} suppressHydrationWarning>
              {formatLapTime(0)}
            </span>
          </p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted">En boxes</p>
          <p className="text-lg font-bold leading-tight">
            <span ref={pitRef} suppressHydrationWarning>
              {formatLapTime(0)}
            </span>
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          variant={running ? "danger" : "success"}
          onClick={onToggle}
          className="min-w-24"
        >
          {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {running ? "Pausar" : "Reanudar"}
        </Button>
        <Button type="button" size="sm" onClick={onMark} disabled={!canMark} className="min-w-24">
          <Plus className="h-3.5 w-3.5" />
          {markLabel}
        </Button>
      </div>
    </div>
  );
}

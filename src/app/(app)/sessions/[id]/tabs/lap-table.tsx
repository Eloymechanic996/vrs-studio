"use client";

import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight, Clock, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TRACK_STATE_LABELS } from "@/lib/labels";
import { isFlyingLap, LAP_KIND_LABELS, LAP_KIND_SHORT, lapKind } from "@/lib/lap-kind";
import { retryOp } from "@/lib/outbox";
import { formatDelta, lapDelta } from "@/lib/stats";
import type { Lap, LapSector, TrackState } from "@/lib/supabase/types";
import { cn, formatLapTime } from "@/lib/utils";

function trackStateVariant(s: TrackState) {
  if (s === "Green Flag") return "success" as const;
  if (s === "Yellow Flag") return "warning" as const;
  if (s === "Red Flag") return "danger" as const;
  if (s === "Safety Car" || s === "Virtual Safety Car") return "info" as const;
  return "muted" as const;
}

const DOT_COLOR = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  info: "bg-info",
  muted: "bg-muted",
} as const;

/** Vueltas visibles al principio: las últimas. Con 200 vueltas el móvil no tiene que dibujar 4000 elementos. */
const RECENT_LAPS = 25;

// Botones de la fila: 40 px con el dedo, compactos con ratón.
const ICON_BUTTON =
  "inline-grid h-7 w-7 place-items-center rounded text-muted pointer-coarse:h-10 pointer-coarse:w-10";

export function LapTable({
  laps,
  bestLapId,
  bestMs,
  sectorsByLap,
  bestSectors,
  useSectors,
  sectorsCount,
  pendingIds,
  failed,
  onEdit,
  onDelete,
}: {
  laps: Lap[];
  bestLapId: string | null;
  bestMs: number | null;
  sectorsByLap: Map<string, LapSector[]>;
  bestSectors: (number | null)[];
  useSectors: boolean;
  sectorsCount: number;
  pendingIds: Set<string>;
  failed: Map<string, string>;
  onEdit: (lap: Lap) => void;
  onDelete: (lap: Lap) => void;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const hiddenCount = showAll ? 0 : Math.max(0, laps.length - RECENT_LAPS);
  const visible = hiddenCount > 0 ? laps.slice(hiddenCount) : laps;

  return (
    <>
      {hiddenCount > 0 ? (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="flex min-h-10 w-full items-center justify-center gap-1.5 border-b border-border/60 text-xs font-medium text-muted hover:bg-surface/60 hover:text-foreground"
        >
          <ChevronDown className="h-3.5 w-3.5" />
          Ver {hiddenCount === 1 ? "la vuelta anterior" : `las ${hiddenCount} vueltas anteriores`}
        </button>
      ) : null}
      <table className="w-full text-sm">
        <thead className="bg-surface lg:sticky lg:top-0 lg:z-10">
          <tr className="text-left text-xs uppercase tracking-wider text-muted">
            <th className="px-2 py-2 font-medium sm:px-3">#</th>
            <th className="px-2 py-2 font-medium sm:px-3">Tiempo</th>
            <th className="px-2 py-2 font-medium sm:px-3">Δ</th>
            <th className="px-1 py-2 font-medium sm:px-3">
              <span className="sr-only sm:not-sr-only">Estado</span>
            </th>
            <th className="px-1 py-2 sm:px-3">
              <span className="sr-only">Acciones</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {visible.map((lap) => {
            const isBest = lap.id === bestLapId;
            const delta = lapDelta(lap.lap_time_ms, bestMs);
            const lapSectors = sectorsByLap.get(lap.id) ?? [];
            const hasSectors = useSectors && lapSectors.length > 0;
            const expanded = expandedId === lap.id;
            const pending = pendingIds.has(lap.id);
            const error = failed.get(lap.id);
            return (
              <Fragment key={lap.id}>
                <tr className="border-t border-border/60 hover:bg-surface/60">
                  <td className="px-2 py-1 tabular text-muted sm:px-3">
                    <button
                      type="button"
                      disabled={!hasSectors}
                      aria-expanded={hasSectors ? expanded : undefined}
                      onClick={() => setExpandedId(expanded ? null : lap.id)}
                      className={
                        hasSectors
                          ? "flex min-h-10 min-w-10 items-center gap-1 hover:text-foreground pointer-fine:min-h-0 pointer-fine:min-w-0"
                          : ""
                      }
                    >
                      {hasSectors ? (
                        expanded ? (
                          <ChevronDown className="h-3 w-3" />
                        ) : (
                          <ChevronRight className="h-3 w-3" />
                        )
                      ) : null}
                      {String(lap.lap_number).padStart(2, "0")}
                    </button>
                  </td>
                  <td
                    className={cn("px-2 py-2 tabular font-medium sm:px-3", isBest && "text-accent", !isFlyingLap(lap) && "text-muted")}
                  >
                    {formatLapTime(lap.lap_time_ms)}
                    {isFlyingLap(lap) ? null : (
                      <span
                        className="ml-1.5 rounded border border-border px-1 py-px align-middle text-[10px] font-semibold uppercase tracking-wide text-muted"
                        title={`Vuelta ${LAP_KIND_LABELS[lapKind(lap.lap_kind)].toLowerCase()}: no cuenta para la mejor vuelta ni la media`}
                      >
                        {LAP_KIND_SHORT[lapKind(lap.lap_kind)]}
                      </span>
                    )}
                  </td>
                  <td
                    className={cn(
                      "px-2 py-2 tabular text-xs sm:px-3",
                      isBest && "text-accent font-semibold",
                      !isBest && delta !== null && delta > 0 && "text-warning",
                    )}
                  >
                    {isBest ? "—" : formatDelta(delta)}
                  </td>
                  <td className="px-1 py-2 sm:px-3">
                    {error ? (
                      <Badge variant="danger" title={error}>
                        Error
                      </Badge>
                    ) : pending ? (
                      <Badge variant="info" title="Guardada en el dispositivo, pendiente de enviar">
                        <Clock className="h-3 w-3" />
                        <span className="hidden sm:inline">Pendiente</span>
                      </Badge>
                    ) : (
                      <>
                        <span
                          className={cn(
                            "inline-block h-2.5 w-2.5 rounded-full sm:hidden",
                            DOT_COLOR[trackStateVariant(lap.track_state)],
                          )}
                          title={TRACK_STATE_LABELS[lap.track_state]}
                        >
                          <span className="sr-only">{TRACK_STATE_LABELS[lap.track_state]}</span>
                        </span>
                        <Badge
                          variant={trackStateVariant(lap.track_state)}
                          className="hidden sm:inline-flex"
                        >
                          {TRACK_STATE_LABELS[lap.track_state]}
                        </Badge>
                      </>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-1 py-1 text-right sm:px-3">
                    {error ? (
                      <button
                        type="button"
                        onClick={() => retryOp(lap.id)}
                        className={cn(ICON_BUTTON, "hover:bg-surface-hover hover:text-foreground")}
                        aria-label="Reintentar envío"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                    {!pending ? (
                      <button
                        type="button"
                        onClick={() => onEdit(lap)}
                        className={cn(ICON_BUTTON, "hover:bg-surface-hover hover:text-foreground")}
                        aria-label={`Editar vuelta ${lap.lap_number}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onDelete(lap)}
                      className={cn(
                        ICON_BUTTON,
                        "hover:bg-danger/10 hover:text-danger",
                        !pending && "hidden sm:inline-grid",
                      )}
                      aria-label={`Borrar vuelta ${lap.lap_number}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
                {hasSectors && expanded ? (
                  <tr className="border-t border-border/40 bg-surface/30">
                    <td colSpan={5} className="px-6 py-2">
                      <div className="flex flex-wrap gap-2 text-xs">
                        {Array.from({ length: sectorsCount }, (_, i) => {
                          const sec = lapSectors.find((s) => s.sector_number === i + 1);
                          const isBestSec = sec && bestSectors[i] === sec.time_ms;
                          return (
                            <div
                              key={i}
                              className={cn(
                                "rounded border border-border/60 bg-surface px-2 py-1",
                                isBestSec && "border-accent/50 bg-accent/10",
                              )}
                            >
                              <span className="mr-1 text-muted">S{i + 1}</span>
                              <span
                                className={cn(
                                  "tabular font-medium",
                                  isBestSec ? "text-accent" : "text-foreground",
                                )}
                              >
                                {sec ? formatLapTime(sec.time_ms) : "—"}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

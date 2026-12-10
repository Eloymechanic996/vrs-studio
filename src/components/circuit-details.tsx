import { ExternalLink } from "lucide-react";
import {
  DIRECTION_LABELS,
  formatMeters,
  groupThousands,
  PIT_ENTRY_LABELS,
  placeText,
  SURFACE_LABELS,
  TRACK_KIND_LABELS,
  type Circuit,
  type Direction,
  type PitEntry,
  type SharedCircuit,
  type Surface,
  type TrackKind,
} from "@/lib/circuits";
import { formatLapTime } from "@/lib/utils";

function label<T extends string>(map: Record<T, string>, v: string | null | undefined): string | null {
  return v && Object.hasOwn(map, v) ? map[v as T] : null;
}

/** Ficha con los datos de un circuito (propio, general o compartido). */
export function CircuitDetails({ circuit: c }: { circuit: Circuit | SharedCircuit }) {
  const corners =
    c.corners_right != null || c.corners_left != null
      ? `${(c.corners_right ?? 0) + (c.corners_left ?? 0)} (${c.corners_right ?? 0} a derechas, ${c.corners_left ?? 0} a izquierdas)`
      : null;
  const groups: { title: string; rows: [string, string | null][] }[] = [
    {
      title: "El circuito",
      rows: [
        ["Trazado", c.layout_name ? `${c.layout_name}${c.is_variant ? " (variante)" : ""}` : c.is_variant ? "Variante" : null],
        ["Dónde", placeText(c) || null],
        ["Tipo de pista", label<TrackKind>(TRACK_KIND_LABELS, c.track_kind)],
        ["Superficie", label<Surface>(SURFACE_LABELS, c.surface)],
      ],
    },
    {
      title: "Trazado",
      rows: [
        ["Longitud", formatMeters(c.length_m)],
        ["Sentido", label<Direction>(DIRECTION_LABELS, c.direction)],
        ["Curvas", corners],
        ["Ancho", c.width_m != null ? `${groupThousands(Number(c.width_m))} m` : null],
        ["Recta más larga", formatMeters(c.longest_straight_m)],
        ["Desnivel", formatMeters(c.elevation_m)],
      ],
    },
    {
      title: "Boxes y normas",
      rows: [
        ["Entrada a boxes", label<PitEntry>(PIT_ENTRY_LABELS, c.pit_entry)],
        ["Límite en el pit lane", c.pit_speed_kmh != null ? `${c.pit_speed_kmh} km/h` : null],
        ["Tu box habitual", "usual_pit_box" in c ? c.usual_pit_box : null],
        ["Límite de ruido", c.noise_limit_db != null ? `${c.noise_limit_db} dB` : null],
        ["Sectores por vuelta", c.sectors_count != null ? String(c.sectors_count) : null],
        [
          "Récord",
          c.lap_record_ms
            ? `${formatLapTime(c.lap_record_ms)}${c.lap_record_holder ? ` · ${c.lap_record_holder}` : ""}`
            : null,
        ],
      ],
    },
  ];

  return (
    <div className="grid gap-4">
      <div className="grid gap-4 md:grid-cols-3">
        {groups.map((g) => {
          const rows = g.rows.filter(([, v]) => v);
          return (
            <section key={g.title} className="rounded-xl border border-border bg-surface/60 p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">{g.title}</h2>
              {rows.length > 0 ? (
                <dl className="mt-2 grid gap-1.5 text-sm">
                  {rows.map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-3">
                      <dt className="text-muted">{k}</dt>
                      <dd className="text-right font-medium">{v}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="mt-2 text-sm text-muted">Sin datos todavía.</p>
              )}
            </section>
          );
        })}
      </div>
      {c.website || c.notes ? (
        <section className="rounded-xl border border-border bg-surface/60 p-4 text-sm">
          {c.website ? (
            <a
              href={c.website}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex min-h-10 items-center gap-1 text-accent hover:underline"
            >
              {c.website.replace(/^https?:\/\//, "")}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : null}
          {c.notes ? <p className="mt-1 whitespace-pre-line text-muted">{c.notes}</p> : null}
        </section>
      ) : null}
    </div>
  );
}

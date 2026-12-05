"use client";

import { useEffect, useMemo, useState } from "react";
import { Flag, Layers, Settings, Timer, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCell } from "@/components/stat-cell";
import { useSettings } from "@/components/settings-provider";
import { useStopwatch } from "@/hooks/use-stopwatch";
import { WEATHER_LABELS } from "@/lib/labels";
import {
  dropPitOps,
  mergeEvents,
  mergeLaps,
  mergePitStops,
  pruneSynced,
  useOutbox,
} from "@/lib/outbox";
import type { PitStopData } from "@/lib/pit-stops";
import { computeLapStats, consistencyLabel } from "@/lib/stats";
import type { Lap, LapEvent, LapSector, Session, Setup } from "@/lib/supabase/types";
import { cn, formatLapTime } from "@/lib/utils";
import { TimingTab } from "./tabs/timing-tab";
import { EventsTab } from "./tabs/events-tab";
import { SetupTab } from "./tabs/setup-tab";
import { StintsTab } from "./tabs/stints-tab";
import { DangerTab } from "./tabs/danger-tab";

const TABS = [
  { id: "timing", label: "Tiempos", icon: Timer },
  { id: "stints", label: "Stints", icon: Layers },
  { id: "events", label: "Eventos", icon: Flag },
  { id: "setup", label: "Setup", icon: Settings },
  { id: "danger", label: "Avanzado", icon: Trash2 },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function SessionWorkspace({
  session,
  laps: serverLaps,
  events: serverEvents,
  setup,
  sectors: serverSectors,
  pitStops: serverPitStops,
  copyCandidates,
}: {
  session: Session;
  laps: Lap[];
  events: LapEvent[];
  setup: Setup | null;
  sectors: LapSector[];
  pitStops: PitStopData[];
  copyCandidates: { id: string; name: string; date: string }[];
}) {
  const [tab, setTab] = useState<TabId>("timing");
  // Cada pestaña se crea la primera vez que se abre y luego se queda montada.
  const [opened, setOpened] = useState<ReadonlySet<TabId>>(() => new Set<TabId>(["timing"]));
  function openTab(id: TabId) {
    setTab(id);
    setOpened((s) => (s.has(id) ? s : new Set(s).add(id)));
  }
  const { settings } = useSettings();
  const queue = useOutbox();

  const lapData = useMemo(
    () => mergeLaps(serverLaps, serverSectors, queue, session.id),
    [serverLaps, serverSectors, queue, session.id],
  );
  const eventData = useMemo(
    () => mergeEvents(serverEvents, queue, session.id),
    [serverEvents, queue, session.id],
  );

  const pitData = useMemo(
    () => mergePitStops(serverPitStops, queue, session.id),
    [serverPitStops, queue, session.id],
  );

  useEffect(() => {
    pruneSynced(new Set([...serverLaps.map((l) => l.id), ...serverEvents.map((e) => e.id)]));
  }, [serverLaps, serverEvents]);

  // Una ficha que ya falló y cuyo Pit In no existe (se borró en otro dispositivo) se descarta.
  useEffect(() => {
    const known = new Set(eventData.events.map((e) => e.id));
    const failed = [...pitData.failed.keys()];
    if (failed.some((id) => !known.has(id))) dropPitOps((id) => failed.includes(id) && !known.has(id));
  }, [eventData.events, pitData.failed]);

  const stopwatch = useStopwatch(
    session.id,
    serverLaps[serverLaps.length - 1]?.total_time_ms ?? 0,
    settings.keepAwake,
  );

  // Las pestañas abiertas se mantienen montadas: cambiar de una a otra no pierde nada.
  const panel = (id: TabId) => cn(tab !== id && "hidden");
  const show = (id: TabId) => opened.has(id);

  return (
    <div className="flex flex-col gap-4">
      <SessionSummary session={session} laps={lapData.laps} />

      <div
        role="tablist"
        className="grid grid-cols-5 gap-1 rounded-lg border border-border bg-surface/40 p-1 sm:flex"
      >
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={active}
              onClick={() => openTab(t.id)}
              className={cn(
                "flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-md px-1 py-1.5 text-[11px] font-medium leading-tight transition-colors sm:min-h-10 sm:flex-1 sm:flex-row sm:gap-2 sm:px-4 sm:py-2 sm:text-sm",
                active
                  ? "bg-accent text-on-accent"
                  : "text-muted hover:text-foreground hover:bg-surface",
              )}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      <div className={panel("timing")}>
        <TimingTab
          session={session}
          laps={lapData.laps}
          sectors={lapData.sectors}
          pendingIds={lapData.pendingIds}
          failed={lapData.failed}
          stopwatch={stopwatch}
          active={tab === "timing"}
          pitStops={pitData.stops}
        />
      </div>
      {show("stints") ? (
        <div className={panel("stints")}>
          <StintsTab laps={lapData.laps} events={eventData.events} pitStops={pitData.stops} />
        </div>
      ) : null}
      {show("events") ? (
        <div className={panel("events")}>
          <EventsTab
            session={session}
            events={eventData.events}
            pendingIds={eventData.pendingIds}
            laps={lapData.laps}
            stopwatch={stopwatch}
            pitStops={pitData.stops}
            pendingPitIds={pitData.pendingIds}
            failedPits={pitData.failed}
          />
        </div>
      ) : null}
      {show("setup") ? (
        <div className={panel("setup")}>
          <SetupTab session={session} setup={setup} copyCandidates={copyCandidates} />
        </div>
      ) : null}
      {show("danger") ? (
        <div className={panel("danger")}>
          <DangerTab session={session} />
        </div>
      ) : null}
    </div>
  );
}

function SessionSummary({ session, laps }: { session: Session; laps: Lap[] }) {
  const stats = computeLapStats(laps);
  const consistency = consistencyLabel(stats.cv);
  const weather = session.weather ? WEATHER_LABELS[session.weather] : null;

  return (
    <Card>
      <CardHeader className="border-b-0 pb-2">
        <CardTitle className="text-xs uppercase tracking-widest text-muted">Resumen</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-4 pt-0 sm:grid-cols-3 lg:grid-cols-6">
        <StatCell label="Vueltas" value={String(stats.count)} />
        <StatCell
          label="Mejor"
          value={stats.bestMs !== null ? formatLapTime(stats.bestMs) : "—"}
          accent
        />
        <StatCell
          label="Media (limpias)"
          value={stats.averageMs !== null ? formatLapTime(stats.averageMs) : "—"}
          hint={stats.cleanCount ? `${stats.cleanCount} vueltas limpias` : undefined}
        />
        <StatCell
          label="Desv. típica"
          value={stats.stddevMs !== null ? `±${(stats.stddevMs / 1000).toFixed(3)} s` : "—"}
        />
        <div>
          <p className="text-xs uppercase tracking-wider text-muted">Consistencia</p>
          <div className="mt-1 flex items-center gap-2">
            <Badge variant={consistency.tone}>{consistency.label}</Badge>
            {stats.cv !== null ? (
              <span className="text-xs tabular text-muted">CV {(stats.cv * 100).toFixed(2)}%</span>
            ) : null}
          </div>
        </div>
        <StatCell
          label="T. pista / clima"
          value={
            session.track_temp != null
              ? `${session.track_temp}°C · ${weather ?? "-"}`
              : (weather ?? "—")
          }
        />
      </CardContent>
    </Card>
  );
}

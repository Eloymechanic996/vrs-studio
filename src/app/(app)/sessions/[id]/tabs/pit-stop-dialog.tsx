"use client";

import { useEffect, useRef, useState } from "react";
import { CircleDot, Copy, Fuel, LogOut, Target, Wrench, X } from "lucide-react";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { Segmented } from "@/components/ui/segmented";
import { enqueuePit } from "@/lib/outbox";
import { newId } from "@/lib/utils";
import { Readings } from "./pit-readings";
import { nextSetName, parseTargetText, saveTyreSet, tyreSetLabel } from "./tyre-sets";
import { PitClock, type PitClockProps } from "./pit-clock";
import {
  balanceReading,
  convertPressure,
  targetReading,
  wheelReading,
  COMMENTS_MAX,
  DAMAGE_NOTES_MAX,
  DAMAGE_PARTS,
  FUEL_MAX_L,
  numberToField,
  parseDecimal,
  PRESSURE_RANGE,
  TEMP_LABELS,
  TEMP_RANGE,
  tempOrder,
  WHEEL_FIELDS,
  WHEEL_LABELS,
  WHEEL_SHORT,
  WHEELS,
  type PitStopData,
  type PressureTarget,
  type PressureUnit,
  type TyreSet,
  type Tyres,
  type Wheel,
  type WheelField,
} from "@/lib/pit-stops";

const UNIT_KEY = "vrs:pit-pressure-unit";
/** Borrador por parada: si la ficha se cierra sin guardar (toque fuera, Atrás, recarga), no se pierde. */
const DRAFT_PREFIX = "vrs:pit-draft:";
type TyreText = Record<Wheel, Record<WheelField, string>>;

interface Draft {
  comments: string;
  tyres: TyreText;
  unit: PressureUnit;
  damage: boolean;
  damageNotes: string;
  fuel: string;
  tyresChanged: boolean;
  /** Juego que se monta: id, "new" (uno nuevo) o "" (sin elegir). */
  mountId: string;
  newName: string;
  newTarget: string;
  /** ¿Vuelve a salir? "" = sin decir. */
  rejoins: "" | "yes" | "no";
}

function fromData(initial: PitStopData | null, unit: PressureUnit): Draft {
  const tyres = {} as TyreText;
  for (const w of WHEELS) {
    tyres[w] = {} as Record<WheelField, string>;
    for (const f of WHEEL_FIELDS) tyres[w][f] = numberToField(initial?.tyres[w]?.[f]);
  }
  return {
    comments: initial?.driverComments ?? "",
    tyres,
    unit: initial?.pressureUnit ?? unit,
    damage: initial?.damage ?? false,
    damageNotes: initial?.damageNotes ?? "",
    fuel: numberToField(initial?.fuelAddedL),
    tyresChanged: initial?.tyresChanged ?? false,
    mountId: initial?.tyreSetId ?? "",
    newName: "",
    newTarget: "",
    rejoins: initial?.rejoins === true ? "yes" : initial?.rejoins === false ? "no" : "",
  };
}

function readDraft(eventId: string): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_PREFIX + eventId) ?? "null");
    if (!d || typeof d !== "object" || !d.tyres || typeof d.comments !== "string") return null;
    for (const w of WHEELS)
      for (const f of WHEEL_FIELDS) if (typeof d.tyres[w]?.[f] !== "string") return null;
    // Borradores de antes de los juegos de ruedas no traen estos campos.
    return { mountId: "", newName: "", newTarget: "", rejoins: "", ...d } as Draft;
  } catch {
    return null;
  }
}

function writeDraft(eventId: string, draft: Draft | null) {
  try {
    if (draft) localStorage.setItem(DRAFT_PREFIX + eventId, JSON.stringify(draft));
    else localStorage.removeItem(DRAFT_PREFIX + eventId);
  } catch {
    // Sin almacenamiento no hay borrador; la ficha funciona igual.
  }
}

function readUnit(): PressureUnit {
  try {
    return localStorage.getItem(UNIT_KEY) === "psi" ? "psi" : "bar";
  } catch {
    return "bar";
  }
}

/**
 * Ficha de la parada en boxes. Se abre sola al pulsar Pit In y también desde
 * la lista de eventos para completarla o corregirla después.
 */
export function PitStopDialog({
  sessionId,
  eventId,
  lapNumber,
  initial,
  onClose,
  onPitOut,
  onStay,
  clock,
  tyreSets = [],
  mounted = null,
  firstStint = false,
  previous = null,
}: {
  sessionId: string;
  eventId: string;
  lapNumber: number | null;
  initial: PitStopData | null;
  onClose: () => void;
  /** Si el coche sigue en boxes: guardar y marcar la salida en un solo toque. */
  onPitOut?: () => void;
  /** No vuelve a salir: al guardar se para el cronómetro (solo desde Tiempos). */
  onStay?: () => void;
  /** Cronómetro a mano dentro de la ficha (cuando se abre desde Tiempos). */
  clock?: PitClockProps;
  /** Juegos de ruedas de la sesión. */
  tyreSets?: TyreSet[];
  /** El juego que llevaba el coche al entrar (el que se mide ahora). */
  mounted?: TyreSet | null;
  /** Es la primera parada: el juego que llevaba es el de salida y se puede elegir aquí. */
  firstStint?: boolean;
  /** Parada anterior con presiones, para copiarlas. */
  previous?: PitStopData | null;
}) {
  const toast = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  // Lo guardado (o vacío) y, si quedó algo sin guardar la otra vez, el borrador.
  const [base] = useState(() => fromData(initial, readUnit()));
  const [restored, setRestored] = useState(() => readDraft(eventId));
  const start = restored ?? base;
  const [comments, setComments] = useState(start.comments);
  const [tyres, setTyres] = useState<TyreText>(start.tyres);
  const [unit, setUnit] = useState<PressureUnit>(start.unit);
  const [damage, setDamage] = useState(start.damage);
  const [damageNotes, setDamageNotes] = useState(start.damageNotes);
  const [fuel, setFuel] = useState(start.fuel);
  const [tyresChanged, setTyresChanged] = useState(start.tyresChanged);
  // Si no hay juegos, al cambiar ruedas se propone crear uno.
  const [mountId, setMountId] = useState(start.mountId || (tyreSets.length === 0 ? "new" : ""));
  const [newName, setNewName] = useState(start.newName || nextSetName(tyreSets));
  const [newTarget, setNewTarget] = useState(start.newTarget);
  const [rejoins, setRejoins] = useState<Draft["rejoins"]>(start.rejoins);
  const [error, setError] = useState<string | null>(null);
  // Juego con el que rodaba: en la primera parada se puede elegir (es el de salida).
  const [runningId, setRunningId] = useState(mounted?.id ?? "");
  const running = tyreSets.find((t) => t.id === runningId) ?? null;
  // El objetivo va en la unidad del juego; si aún no tiene, en la de la ficha.
  const [targetText, setTargetText] = useState(() => numberToField(mounted?.target?.value));
  const targetUnit: PressureUnit = running?.target?.unit ?? unit;
  const parsedTarget = parseDecimal(targetText);
  const liveTarget: PressureTarget | null =
    running && typeof parsedTarget === "number" && parsedTarget > 0
      ? { value: parsedTarget, unit: targetUnit }
      : null;

  function chooseRunning(id: string) {
    setRunningId(id);
    setTargetText(numberToField(tyreSets.find((t) => t.id === id)?.target?.value));
  }
  const previousHasPressures =
    previous !== null && WHEELS.some((w) => previous.tyres[w]?.p !== undefined);

  /** Las presiones de la parada anterior, pasadas a la unidad de esta ficha. */
  function copyPrevious() {
    if (!previous) return;
    setTyres((t) => {
      const next = { ...t };
      for (const w of WHEELS) {
        const p = previous.tyres[w]?.p;
        if (p === undefined) continue;
        const v = convertPressure(p, previous.pressureUnit, unit);
        next[w] = { ...t[w], p: numberToField(Math.round(v * (unit === "bar" ? 100 : 10)) / (unit === "bar" ? 100 : 10)) };
      }
      return next;
    });
  }

  const current: Draft = {
    comments,
    tyres,
    unit,
    damage,
    damageNotes,
    fuel,
    tyresChanged,
    mountId: base.mountId === "" && mountId === "new" && tyreSets.length === 0 ? "" : mountId,
    newName: newName === nextSetName(tyreSets) ? "" : newName,
    newTarget,
    rejoins,
  };
  const snapshot = JSON.stringify(current);
  const baseSnapshot = JSON.stringify(base);
  useEffect(() => {
    // Cada cambio queda como borrador; si se vuelve a lo guardado, el borrador sobra.
    writeDraft(eventId, snapshot === baseSnapshot ? null : (JSON.parse(snapshot) as Draft));
  }, [eventId, snapshot, baseSnapshot]);

  function discardDraft() {
    setComments(base.comments);
    setTyres(base.tyres);
    setUnit(base.unit);
    setDamage(base.damage);
    setDamageNotes(base.damageNotes);
    setFuel(base.fuel);
    setTyresChanged(base.tyresChanged);
    setMountId(base.mountId || (tyreSets.length === 0 ? "new" : ""));
    setNewName(nextSetName(tyreSets));
    setNewTarget("");
    setRejoins(base.rejoins);
    setRestored(null);
    setError(null);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    // Detrás del diálogo la página no se mueve al deslizar.
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  // Lo que se lleva escrito, en números, para la lectura en directo.
  const live: Tyres = {};
  for (const w of WHEELS) {
    for (const f of WHEEL_FIELDS) {
      const v = parseDecimal(tyres[w][f]);
      if (typeof v === "number") (live[w] ??= {})[f] = v;
    }
  }
  const hasTemps = WHEELS.some((w) => wheelReading(live[w]).length > 0);

  function setTyre(w: Wheel, f: WheelField, value: string) {
    setTyres((t) => ({ ...t, [w]: { ...t[w], [f]: value } }));
  }

  /** Enter salta al siguiente número: se rellenan las 16 casillas sin tocar la pantalla. */
  function nextOnEnter(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const inputs = [
      ...(formRef.current?.querySelectorAll<HTMLInputElement>("input[data-next]") ?? []),
    ];
    const i = inputs.indexOf(e.currentTarget);
    if (i >= 0 && i < inputs.length - 1) inputs[i + 1].focus();
    else e.currentTarget.blur();
  }

  function addPart(part: string) {
    setDamageNotes((n) => {
      const list = n
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
      if (list.some((x) => x.toLowerCase() === part.toLowerCase())) return n;
      return [...list, part].join(", ").slice(0, DAMAGE_NOTES_MAX);
    });
  }

  function build(mountedId: string | null, rejoinsValue: boolean | null): PitStopData | string {
    const parsed: Tyres = {};
    for (const w of WHEELS) {
      for (const f of WHEEL_FIELDS) {
        const v = parseDecimal(tyres[w][f]);
        if (v === null) continue;
        const range = f === "p" ? PRESSURE_RANGE[unit] : TEMP_RANGE;
        const what = f === "p" ? `la presión` : `la temperatura ${TEMP_LABELS[f].toLowerCase()}`;
        if (v === "invalid" || v < range.min || v > range.max) {
          return `Revisa ${what} de la rueda ${WHEEL_SHORT[w]} (${WHEEL_LABELS[w]}) (entre ${range.min} y ${range.max}${f === "p" ? ` ${unit}` : " °C"}).`;
        }
        (parsed[w] ??= {})[f] = v;
      }
    }
    const fuelValue = parseDecimal(fuel);
    if (
      fuelValue === "invalid" ||
      (fuelValue !== null && (fuelValue < 0 || fuelValue > FUEL_MAX_L))
    ) {
      return `Revisa la gasolina: litros entre 0 y ${FUEL_MAX_L}.`;
    }
    return {
      eventId,
      driverComments: comments.trim().slice(0, COMMENTS_MAX) || null,
      tyres: parsed,
      pressureUnit: unit,
      damage,
      damageNotes: damage ? damageNotes.trim().slice(0, DAMAGE_NOTES_MAX) || null : null,
      fuelAddedL: fuelValue === null ? null : Math.round(fuelValue * 10) / 10,
      tyresChanged,
      tyreSetId: tyresChanged ? mountedId : null,
      rejoins: rejoinsValue,
    };
  }

  function save(thenPitOut: boolean) {
    // 1) Objetivo del juego con el que rodaba.
    let runningUpdate: Parameters<typeof saveTyreSet>[1] | null = null;
    if (running) {
      const t = parseTargetText(targetText, targetUnit);
      if (typeof t === "string") return setError(t);
      const changed = JSON.stringify(t) !== JSON.stringify(running.target);
      const becomesStart = firstStint && !running.isStart;
      if (changed || becomesStart) runningUpdate = { ...running, target: t, isStart: running.isStart || becomesStart };
    }
    // 2) Juego que se monta, si se cambian las ruedas.
    let mountedId: string | null = null;
    let newSet: Parameters<typeof saveTyreSet>[1] | null = null;
    if (tyresChanged) {
      if (mountId === "new") {
        if (!newName.trim()) return setError("Ponle un nombre al juego nuevo.");
        const t = parseTargetText(newTarget, unit);
        if (typeof t === "string") return setError(t);
        newSet = { id: newId(), name: newName, target: t, isStart: false };
        mountedId = newSet.id;
      } else if (tyreSets.some((t) => t.id === mountId)) {
        mountedId = mountId;
      } else {
        return setError("Elige qué juego de ruedas montas (o crea uno nuevo).");
      }
    }
    // «Guardar y Pit Out» es volver a pista aunque no se marcara.
    const rejoinsValue = thenPitOut || rejoins === "yes" ? true : rejoins === "no" ? false : null;
    const data = build(mountedId, rejoinsValue);
    if (typeof data === "string") {
      setError(data);
      return;
    }
    // Los juegos van antes que la ficha en la cola: la ficha los necesita en el servidor.
    if (runningUpdate) saveTyreSet(sessionId, runningUpdate);
    if (newSet) saveTyreSet(sessionId, newSet);
    try {
      localStorage.setItem(UNIT_KEY, unit);
    } catch {
      // Recordar la unidad es solo una comodidad.
    }
    enqueuePit({
      kind: "pit",
      id: newId(),
      sessionId,
      createdAt: new Date().toISOString(),
      ...data,
    });
    writeDraft(eventId, null);
    toast({ message: "Parada guardada", tone: "success", duration: 1800 });
    onClose();
    if (thenPitOut) onPitOut?.();
    else if (rejoinsValue === false) onStay?.();
  }

  const numberInput = (w: Wheel, f: WheelField, label: string, placeholder: string) => (
    <label className="flex min-w-0 flex-col items-center gap-1">
      <span className="text-[10px] font-medium uppercase tracking-wide text-muted">{label}</span>
      <Input
        data-next
        inputMode="decimal"
        enterKeyHint="next"
        autoComplete="off"
        aria-label={`${WHEEL_LABELS[w]}: ${f === "p" ? "presión" : `temperatura ${TEMP_LABELS[f as Exclude<WheelField, "p">].toLowerCase()}`}`}
        value={tyres[w][f]}
        onChange={(e) => setTyre(w, f, e.target.value)}
        onKeyDown={nextOnEnter}
        placeholder={placeholder}
        className="h-11 px-1 text-center tabular"
      />
    </label>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Parada en boxes"
      onClick={onClose}
    >
      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault();
          save(false);
        }}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[100dvh] w-full max-w-2xl flex-col rounded-t-2xl border border-border bg-surface shadow-2xl sm:max-h-[92dvh] sm:rounded-2xl"
      >
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Wrench className="h-4 w-4 shrink-0 text-accent" />
              Parada en boxes
            </h2>
            <p className="text-xs text-muted">
              {lapNumber !== null ? `Vuelta ${lapNumber} · ` : ""}Todo es opcional: rellena lo que
              tengas.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar (lo escrito queda como borrador)"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-hover hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </header>
        {clock ? <PitClock {...clock} /> : null}

        <div className="grid gap-5 overflow-y-auto overscroll-contain px-4 py-4">
          {restored ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-info/40 bg-info/10 px-3 py-2 text-xs">
              <span>Borrador recuperado: la última vez se cerró sin guardar.</span>
              <button
                type="button"
                onClick={discardDraft}
                className="min-h-8 font-medium underline pointer-coarse:min-h-10"
              >
                Descartar borrador
              </button>
            </div>
          ) : null}
          <section className="grid gap-1.5">
            <Label htmlFor="pit-comments">Comentarios del piloto</Label>
            <Textarea
              id="pit-comments"
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              maxLength={COMMENTS_MAX}
              rows={2}
              placeholder="Subviraje en lentas, frena tarde la 3…"
            />
          </section>

          <section className="grid gap-2">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h3 className="text-xs font-medium uppercase tracking-wider text-muted">
                  Neumáticos
                </h3>
                <p className="text-xs text-muted">
                  Temperatura en °C · Enter pasa a la siguiente casilla
                </p>
              </div>
              <div className="w-36">
                <Segmented<PressureUnit>
                  label="Unidad de presión"
                  value={unit}
                  onChange={setUnit}
                  options={[
                    { value: "bar", label: "bar" },
                    { value: "psi", label: "psi" },
                  ]}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="grid gap-1">
                <span className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-muted">
                  <CircleDot className="h-3 w-3" /> Rodaba con
                </span>
                {firstStint && tyreSets.length > 0 ? (
                  <Select
                    aria-label="Juego de ruedas con el que rodaba (el de salida)"
                    value={runningId}
                    onChange={(e) => chooseRunning(e.target.value)}
                    className="h-10 w-44"
                  >
                    <option value="">— sin juego —</option>
                    {tyreSets.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <span className="flex h-10 items-center text-sm">
                    {running ? running.name : <span className="text-muted">Sin juego</span>}
                  </span>
                )}
              </div>
              {running ? (
                <label className="grid gap-1">
                  <span className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-muted">
                    <Target className="h-3 w-3" /> Objetivo en caliente
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Input
                      inputMode="decimal"
                      autoComplete="off"
                      aria-label={`Presión objetivo en caliente de ${running.name} (${targetUnit})`}
                      value={targetText}
                      onChange={(e) => setTargetText(e.target.value)}
                      placeholder="—"
                      className="h-10 w-20 px-1 text-center tabular"
                    />
                    <span className="text-xs text-muted">{targetUnit}</span>
                  </span>
                </label>
              ) : null}
              {previousHasPressures ? (
                <Button type="button" variant="outline" size="sm" className="h-10" onClick={copyPrevious}>
                  <Copy className="h-4 w-4" /> Copiar presiones de la parada anterior
                </Button>
              ) : null}
            </div>
            {/* Como se ven las ruedas desde arriba: delante arriba, izquierda a la izquierda. */}
            <div className="grid gap-2 min-[520px]:grid-cols-2">
              {WHEELS.map((w) => (
                <fieldset key={w} className="min-w-0 rounded-lg border border-border p-2.5">
                  <legend className="px-1 text-xs font-semibold">
                    <span className="mr-1.5 rounded bg-accent/15 px-1.5 py-0.5 text-accent">
                      {WHEEL_SHORT[w]}
                    </span>
                    {WHEEL_LABELS[w]}
                  </legend>
                  <div className="grid grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.15fr)] gap-1.5">
                    {tempOrder(w).map((f) =>
                      numberInput(w, f, TEMP_LABELS[f].slice(0, 3) + ".", "°C"),
                    )}
                    {numberInput(w, "p", `Presión`, unit)}
                  </div>
                  {/* Se lee en directo mientras se apuntan las temperaturas. */}
                  <Readings
                    items={[
                      ...wheelReading(live[w]),
                      ...[targetReading(live[w]?.p, unit, liveTarget)].filter((r) => r !== null),
                    ]}
                    className="mt-1.5"
                  />
                </fieldset>
              ))}
            </div>
            <Readings items={balanceReading(live)} />
            {hasTemps ? (
              <p className="text-[11px] text-muted/80">
                Lectura orientativa: depende del neumático, del circuito y del estilo del piloto.
              </p>
            ) : null}
          </section>

          <section className="grid gap-2">
            <h3 className="text-xs font-medium uppercase tracking-wider text-muted">
              Estado del coche
            </h3>
            <Segmented<"ok" | "damage">
              label="Estado del coche"
              value={damage ? "damage" : "ok"}
              onChange={(v) => setDamage(v === "damage")}
              options={[
                { value: "ok", label: "Sin daños" },
                { value: "damage", label: "Con daños" },
              ]}
            />
            {damage ? (
              <div className="grid gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {DAMAGE_PARTS.map((part) => (
                    <button
                      key={part}
                      type="button"
                      onClick={() => addPart(part)}
                      className="min-h-9 rounded-full border border-border px-3 text-xs text-muted hover:border-accent/50 hover:text-foreground pointer-coarse:min-h-10"
                    >
                      + {part}
                    </button>
                  ))}
                </div>
                <Textarea
                  aria-label="Qué daños tiene"
                  value={damageNotes}
                  onChange={(e) => setDamageNotes(e.target.value)}
                  maxLength={DAMAGE_NOTES_MAX}
                  rows={2}
                  placeholder="¿Qué daños? Toca las piezas o escríbelo"
                />
              </div>
            ) : null}
          </section>

          <section className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="pit-fuel" className="flex items-center gap-1.5">
                <Fuel className="h-3.5 w-3.5" /> Gasolina añadida (litros)
              </Label>
              <Input
                id="pit-fuel"
                data-next
                inputMode="decimal"
                enterKeyHint="done"
                autoComplete="off"
                value={fuel}
                onChange={(e) => setFuel(e.target.value)}
                onKeyDown={nextOnEnter}
                placeholder="Vacío = no se ha echado"
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Cambio de ruedas</Label>
              <Segmented<"no" | "yes">
                label="Cambio de ruedas"
                value={tyresChanged ? "yes" : "no"}
                onChange={(v) => setTyresChanged(v === "yes")}
                options={[
                  { value: "no", label: "No" },
                  { value: "yes", label: "Sí" },
                ]}
              />
            </div>
            {tyresChanged ? (
              <div className="grid gap-2 sm:col-span-2">
                <label className="grid gap-1.5">
                  <Label>¿Qué juego montas?</Label>
                  <Select
                    value={mountId}
                    onChange={(e) => setMountId(e.target.value)}
                    aria-label="Juego de ruedas que se monta"
                  >
                    {mountId === "" ? <option value="">— elige —</option> : null}
                    {tyreSets.map((t) => (
                      <option key={t.id} value={t.id}>
                        {tyreSetLabel(t)}
                        {t.id === running?.id ? " (el mismo)" : ""}
                      </option>
                    ))}
                    <option value="new">+ Juego nuevo…</option>
                  </Select>
                </label>
                {mountId === "new" ? (
                  <div className="grid grid-cols-[1fr_auto] gap-2">
                    <Input
                      aria-label="Nombre del juego nuevo"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      maxLength={40}
                      placeholder="Nombre del juego"
                    />
                    <span className="flex items-center gap-1.5">
                      <Input
                        inputMode="decimal"
                        autoComplete="off"
                        aria-label={`Presión objetivo en caliente del juego nuevo (${unit})`}
                        value={newTarget}
                        onChange={(e) => setNewTarget(e.target.value)}
                        placeholder="Objetivo"
                        className="w-24 text-center tabular"
                      />
                      <span className="text-xs text-muted">{unit}</span>
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>

          <section className="grid gap-2">
            <h3 className="text-xs font-medium uppercase tracking-wider text-muted">
              ¿Vuelve a salir?
            </h3>
            <Segmented<"yes" | "no" | "">
              label="¿Vuelve a salir?"
              value={rejoins}
              onChange={setRejoins}
              options={[
                { value: "yes", label: "Sí, vuelve a pista" },
                { value: "no", label: "No, se queda" },
              ]}
            />
            <p className="text-xs text-muted">
              {rejoins === "no"
                ? onStay
                  ? "Al guardar se para el crono. Cuando vuelva a salir, pulsa Iniciar o Pit Out: esa vuelta será de salida."
                  : "Se quedó en boxes: la sesión siguió más tarde con otra salida."
                : "Si vuelve a salir, la vuelta siguiente cuenta como vuelta de salida."}
            </p>
          </section>

          {error ? <Notice tone="error">{error}</Notice> : null}
        </div>

        {/* Dos botones iguales que caben en una fila del móvil; la X de arriba cierra sin guardar. */}
        <footer className="grid grid-cols-2 gap-2 border-t border-border px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex sm:justify-end sm:pb-3">
          {onPitOut && rejoins !== "no" ? (
            <Button type="button" variant="secondary" onClick={() => save(true)} className="px-2">
              <LogOut className="h-4 w-4 shrink-0" />
              Guardar y Pit Out
            </Button>
          ) : (
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
          )}
          <Button type="submit" className="sm:min-w-32">
            Guardar
          </Button>
        </footer>
      </form>
    </div>
  );
}

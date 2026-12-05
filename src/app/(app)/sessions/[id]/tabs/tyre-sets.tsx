"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleDot, Pencil, Plus, Trash2 } from "lucide-react";
import { deleteTyreSet } from "@/app/(app)/actions";
import { useToast } from "@/components/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { Segmented } from "@/components/ui/segmented";
import { dropTyreSetOps, enqueueTyreSet } from "@/lib/outbox";
import {
  numberToField,
  parseDecimal,
  TYRE_SET_NAME_MAX,
  type PressureTarget,
  type PressureUnit,
  type TyreSet,
} from "@/lib/pit-stops";
import { newId } from "@/lib/utils";

const fmt = (n: number) => n.toLocaleString("es-ES", { maximumFractionDigits: 2 });

export function targetText(t: PressureTarget | null): string {
  return t ? `${fmt(t.value)} ${t.unit}` : "sin objetivo";
}

/** «Juego A · 0,95 bar» */
export function tyreSetLabel(s: TyreSet): string {
  return s.target ? `${s.name} · ${fmt(s.target.value)} ${s.target.unit}` : s.name;
}

export function nextSetName(sets: TyreSet[]): string {
  const names = new Set(sets.map((s) => s.name.toLowerCase()));
  for (let i = sets.length + 1; ; i++) if (!names.has(`juego ${i}`)) return `Juego ${i}`;
}

/** Valida el objetivo escrito. Vacío = sin objetivo. */
export function parseTargetText(text: string, unit: PressureUnit): PressureTarget | null | string {
  const v = parseDecimal(text);
  if (v === null) return null;
  const max = unit === "bar" ? 10 : 100;
  if (v === "invalid" || v <= 0 || v > max) return `Revisa la presión objetivo: entre 0 y ${max} ${unit}.`;
  return { value: Math.round(v * 100) / 100, unit };
}

/** Guarda (alta o cambio) un juego por la cola: funciona sin cobertura. */
export function saveTyreSet(
  sessionId: string,
  set: { id: string; name: string; target: PressureTarget | null; isStart: boolean },
) {
  enqueueTyreSet({
    kind: "tyreSet",
    id: newId(),
    sessionId,
    createdAt: new Date().toISOString(),
    tyreSetId: set.id,
    name: Array.from(set.name.trim()).slice(0, TYRE_SET_NAME_MAX).join(""),
    targetPressure: set.target?.value ?? null,
    targetUnit: set.target?.unit ?? null,
    isStart: set.isStart,
  });
}

/**
 * Juegos de ruedas de la sesión («stints» que se montan y se pueden volver a
 * montar). Cada uno con su presión objetivo en caliente; uno es el de salida.
 */
export function TyreSetsCard({
  sessionId,
  sets,
  pendingIds,
  usage,
}: {
  sessionId: string;
  sets: TyreSet[];
  pendingIds: Set<string>;
  /** Juego → números de stint en los que se ha montado. */
  usage: Map<string, number[]>;
}) {
  const [editing, setEditing] = useState<TyreSet | "new" | null>(null);
  const router = useRouter();
  const toast = useToast();
  const start = sets.find((s) => s.isStart) ?? null;

  async function remove(set: TyreSet) {
    if (!confirm(`¿Borrar «${set.name}»? Las paradas que lo montaban se quedan sin juego.`)) return;
    // Lo pendiente de enviar se quita; lo que ya esté en el servidor se borra allí.
    const onlyLocal = pendingIds.has(set.id);
    dropTyreSetOps(set.id);
    const r = await deleteTyreSet(sessionId, set.id).catch(() => null);
    router.refresh();
    if (!r?.ok && !onlyLocal)
      toast({ message: r?.error ?? "Sin conexión: no se pudo borrar el juego.", tone: "error" });
  }

  function setStart(id: string) {
    const set = sets.find((s) => s.id === id);
    if (!set) return;
    saveTyreSet(sessionId, { ...set, isStart: true });
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <CircleDot className="h-4 w-4 text-accent" />
              Juegos de ruedas
            </CardTitle>
            <p className="mt-0.5 text-xs text-muted">
              Cada stint rueda con un juego. Al cambiar ruedas en boxes eliges cuál montas, y puedes
              volver a montar uno ya usado.
            </p>
          </div>
          {editing === null ? (
            <Button type="button" size="sm" onClick={() => setEditing("new")}>
              <Plus className="h-4 w-4" /> Nuevo juego
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="grid gap-3">
        {editing !== null ? (
          <TyreSetForm
            key={editing === "new" ? "new" : editing.id}
            initial={editing === "new" ? null : editing}
            defaultName={nextSetName(sets)}
            makeStart={sets.length === 0}
            onCancel={() => setEditing(null)}
            onSave={(set) => {
              saveTyreSet(sessionId, set);
              setEditing(null);
              toast({ message: `«${set.name}» guardado`, tone: "success", duration: 1500 });
            }}
          />
        ) : null}

        {sets.length > 0 ? (
          <>
            <label className="grid gap-1.5 sm:max-w-xs">
              <Label>Al empezar se monta</Label>
              <Select
                value={start?.id ?? ""}
                onChange={(e) => setStart(e.target.value)}
                aria-label="Juego de salida"
              >
                {start ? null : <option value="">— elige —</option>}
                {sets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {tyreSetLabel(s)}
                  </option>
                ))}
              </Select>
            </label>
            <ul className="divide-y divide-border rounded-lg border border-border">
              {sets.map((s) => {
                const used = usage.get(s.id) ?? [];
                return (
                  <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                        {s.name}
                        {s.isStart ? <Badge variant="info">Salida</Badge> : null}
                        {pendingIds.has(s.id) ? <Badge variant="muted">Enviando…</Badge> : null}
                      </p>
                      <p className="text-xs text-muted">
                        Objetivo en caliente: {targetText(s.target)}
                        {used.length > 0
                          ? ` · ${used.length === 1 ? "stint" : "stints"} ${used.map((n) => `#${n}`).join(", ")}`
                          : " · sin usar"}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Editar ${s.name}`}
                        onClick={() => setEditing(s)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Borrar ${s.name}`}
                        onClick={() => void remove(s)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        ) : editing === null ? (
          <p className="text-sm text-muted">
            Aún no hay juegos. Crea uno por cada juego de ruedas (p. ej. «Nuevas», «Usadas
            mañana») con su presión objetivo.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function TyreSetForm({
  initial,
  defaultName,
  makeStart,
  onCancel,
  onSave,
}: {
  initial: TyreSet | null;
  defaultName: string;
  makeStart: boolean;
  onCancel: () => void;
  onSave: (set: { id: string; name: string; target: PressureTarget | null; isStart: boolean }) => void;
}) {
  const [name, setName] = useState(initial?.name ?? defaultName);
  const [unit, setUnit] = useState<PressureUnit>(initial?.target?.unit ?? "bar");
  const [target, setTarget] = useState(numberToField(initial?.target?.value));
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="grid gap-3 rounded-lg border border-accent/30 bg-accent/5 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return setError("Ponle un nombre al juego.");
        const t = parseTargetText(target, unit);
        if (typeof t === "string") return setError(t);
        onSave({ id: initial?.id ?? newId(), name, target: t, isStart: initial?.isStart ?? makeStart });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <label className="grid gap-1.5">
          <Label>Nombre</Label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={TYRE_SET_NAME_MAX}
            placeholder="Juego 1, Nuevas, Lluvia…"
            aria-label="Nombre del juego"
          />
        </label>
        <label className="grid gap-1.5">
          <Label>Objetivo en caliente</Label>
          <Input
            inputMode="decimal"
            autoComplete="off"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="—"
            className="w-24 text-center tabular"
            aria-label={`Presión objetivo en caliente (${unit})`}
          />
        </label>
        <div className="grid gap-1.5">
          <Label>Unidad</Label>
          <div className="w-32">
            <Segmented<PressureUnit>
              label="Unidad del objetivo"
              value={unit}
              onChange={setUnit}
              options={[
                { value: "bar", label: "bar" },
                { value: "psi", label: "psi" },
              ]}
            />
          </div>
        </div>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit">{initial ? "Guardar" : "Crear juego"}</Button>
      </div>
    </form>
  );
}

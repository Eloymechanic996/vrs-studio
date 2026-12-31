"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { format } from "date-fns";
import { Copy, Save } from "lucide-react";
import { loadSetupFrom } from "@/app/(app)/actions";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import {
  computeRatio,
  CROWN_FIELD,
  PINION_FIELD,
  RATIO_FIELD,
  SETUP_FIELD_MAX,
  setupGroupsFor,
  type SetupGroupKey,
  type SetupValues,
} from "@/lib/setup-fields";
import { enqueueSetup, retryOp, type SetupOp } from "@/lib/outbox";
import type { Session } from "@/lib/supabase/types";
import { newId, parseDateOnly } from "@/lib/utils";

const AUTOSAVE_MS = 1500;

export function SetupTab({
  session,
  initial,
  op,
  copyCandidates,
}: {
  session: Session;
  /** Lo guardado: en este dispositivo si aún no se ha enviado, o en el servidor. */
  initial: SetupValues;
  /** El último guardado de este dispositivo, si sigue en la cola. */
  op: SetupOp | null;
  copyCandidates: { id: string; name: string; date: string }[];
}) {
  const toast = useToast();
  const groups = useMemo(() => setupGroupsFor(session.modality), [session.modality]);
  const [values, setValues] = useState<SetupValues>(initial);
  const [dirty, setDirty] = useState(false);
  const [copyFrom, setCopyFrom] = useState("");
  const [pending, startTransition] = useTransition();
  const valuesRef = useRef(values);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Va a la cola de este dispositivo, como las vueltas: sin cobertura no se pierde. */
  const persist = useCallback(() => {
    if (timer.current === null) return;
    clearTimeout(timer.current);
    timer.current = null;
    enqueueSetup({
      kind: "setup",
      id: newId(),
      sessionId: session.id,
      createdAt: new Date().toISOString(),
      values: valuesRef.current,
    });
    setDirty(false);
  }, [session.id]);

  function schedule(next: SetupValues) {
    valuesRef.current = next;
    setValues(next);
    setDirty(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(persist, AUTOSAVE_MS);
  }

  function change(group: SetupGroupKey, field: string, value: string) {
    const groupValues = { ...valuesRef.current[group], [field]: value };
    if (field === PINION_FIELD || field === CROWN_FIELD) {
      groupValues[RATIO_FIELD] = computeRatio(groupValues[PINION_FIELD], groupValues[CROWN_FIELD]);
    }
    schedule({ ...valuesRef.current, [group]: groupValues });
  }

  // Lo escrito en el último segundo y medio se guarda también al cerrar la app, al
  // cambiar a otra o al salir de la sesión.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") persist();
    };
    window.addEventListener("pagehide", persist);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", persist);
      document.removeEventListener("visibilitychange", onHide);
      persist();
    };
  }, [persist]);

  function copySetup() {
    if (!copyFrom) return;
    if (!confirm("Se sustituirá el setup actual por el de la sesión elegida. ¿Continuar?")) return;
    startTransition(async () => {
      try {
        const result = await loadSetupFrom(copyFrom);
        if (!result.ok) {
          toast({ message: result.error, tone: "error" });
          return;
        }
        schedule({ steering: result.steering, rear_axle: result.rear_axle, engine: result.engine });
        toast({ message: "Setup copiado.", tone: "success" });
      } catch {
        toast({ message: "Sin conexión: no se pudo copiar el setup.", tone: "error" });
      }
    });
  }

  const engineNotes = values.engine.notes ?? "";

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {copyCandidates.length > 0 ? (
        <Card className="lg:col-span-3">
          <CardContent className="flex flex-wrap items-end gap-3">
            <Field label="Copiar setup de otra sesión" className="min-w-52 flex-1">
              <Select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
                <option value="">— elige —</option>
                {copyCandidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {format(parseDateOnly(c.date), "dd/MM/yyyy")} — {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Button variant="secondary" onClick={copySetup} disabled={!copyFrom || pending}>
              <Copy className="h-4 w-4" />
              Copiar
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {groups.map((group) => (
        <Card key={group.key}>
          <CardHeader>
            <CardTitle>{group.title}</CardTitle>
          </CardHeader>
          {/* En tablet, dos columnas: la página se reduce a la mitad. Con las 3 tarjetas en fila (lg), una. */}
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            {group.fields.map((field) => (
              <Field key={field} label={field}>
                <Input
                  value={values[group.key][field] ?? ""}
                  readOnly={field === RATIO_FIELD}
                  placeholder={field === RATIO_FIELD ? "Automática" : undefined}
                  // Piñón y corona son siempre números enteros: teclado numérico en el móvil.
                  inputMode={field === PINION_FIELD || field === CROWN_FIELD ? "numeric" : undefined}
                  enterKeyHint="next"
                  autoComplete="off"
                  maxLength={SETUP_FIELD_MAX}
                  onChange={(e) => change(group.key, field, e.target.value)}
                />
              </Field>
            ))}
            {group.key === "engine" ? (
              <Field label="Notas" className="mt-2 sm:col-span-2 lg:col-span-1">
                <Textarea
                  value={engineNotes}
                  maxLength={SETUP_FIELD_MAX}
                  onChange={(e) => change("engine", "notes", e.target.value)}
                  rows={3}
                />
              </Field>
            ) : null}
          </CardContent>
        </Card>
      ))}

      <div className="flex items-center justify-end gap-3 lg:col-span-3">
        {op?.error && !dirty ? (
          <p className="flex flex-wrap items-center justify-end gap-x-2 text-xs text-danger" title={op.error}>
            No se ha podido guardar.
            <button
              type="button"
              onClick={() => retryOp(op.id)}
              className="min-h-8 font-medium underline pointer-coarse:min-h-10"
            >
              Reintentar
            </button>
          </p>
        ) : (
          <p className="text-xs text-muted" role="status">
            {dirty
              ? "Cambios sin guardar..."
              : op === null
                ? "Se guarda automáticamente"
                : op.synced
                  ? "Guardado"
                  : "Guardado en este dispositivo. Se envía en cuanto haya cobertura."}
          </p>
        )}
        <Button onClick={persist} size="lg" disabled={!dirty}>
          <Save className="h-4 w-4" />
          Guardar setup
        </Button>
      </div>
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import { saveCircuit, type CircuitFormInput } from "@/app/(app)/circuits/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { Segmented } from "@/components/ui/segmented";
import {
  DIRECTION_LABELS,
  DIRECTIONS,
  PIT_ENTRIES,
  PIT_ENTRY_LABELS,
  SURFACE_LABELS,
  SURFACES,
  TRACK_KIND_LABELS,
  TRACK_KINDS,
  type Circuit,
} from "@/lib/circuits";
import { formatLapTime } from "@/lib/utils";

const str = (v: number | string | null | undefined) =>
  v === null || v === undefined ? "" : String(v).replace(".", ",");

/** Crear o editar un circuito de tu biblioteca. */
export function CircuitForm({ circuit }: { circuit?: Circuit }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [variant, setVariant] = useState<"main" | "variant">(circuit?.is_variant ? "variant" : "main");

  function onSubmit(formData: FormData) {
    const input = Object.fromEntries(
      [...formData.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]),
    ) as CircuitFormInput;
    input.is_variant = variant === "variant" ? "yes" : "no";
    setError(null);
    startTransition(async () => {
      try {
        const r = await saveCircuit(input, circuit?.id);
        if (!r.ok) return setError(r.error);
        router.push(`/circuits/${r.id}`);
        router.refresh();
      } catch {
        setError("Sin conexión: no se ha podido guardar.");
      }
    });
  }

  return (
    <form action={onSubmit} className="flex flex-col gap-5">
      <Card>
        <CardHeader>
          <CardTitle>El circuito</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field label="Nombre del circuito" className="md:col-span-2">
            <Input
              name="name"
              required
              maxLength={120}
              defaultValue={circuit?.name ?? ""}
              placeholder="Ej. Circuit de Calafat, Kartódromo de Lucas Guerrero…"
              autoFocus={!circuit}
            />
          </Field>
          <div className="grid gap-1.5 md:col-span-2">
            <span className="text-sm font-medium">¿Qué trazado es?</span>
            <Segmented<"main" | "variant">
              label="¿Qué trazado es?"
              value={variant}
              onChange={setVariant}
              options={[
                { value: "main", label: "El de siempre" },
                { value: "variant", label: "Una variante" },
              ]}
            />
          </div>
          <Field
            label={variant === "variant" ? "Nombre de la variante" : "Nombre del trazado"}
            hint={variant === "variant" ? "Ej. Variante corta, Sin chicane, Inverso…" : "Ej. Trazado completo, Internacional…"}
            className="md:col-span-2"
          >
            <Input name="layout_name" maxLength={120} defaultValue={circuit?.layout_name ?? ""} />
          </Field>
          <Field label="Localidad">
            <Input name="location" maxLength={200} defaultValue={circuit?.location ?? ""} />
          </Field>
          <Field label="Provincia o región">
            <Input name="region" maxLength={120} defaultValue={circuit?.region ?? ""} />
          </Field>
          <Field label="País">
            <Input name="country" maxLength={80} defaultValue={circuit?.country ?? "España"} />
          </Field>
          <Field label="Tipo de pista">
            <Select name="track_kind" defaultValue={circuit?.track_kind ?? ""}>
              <option value="">— elige —</option>
              {TRACK_KINDS.map((k) => (
                <option key={k} value={k}>
                  {TRACK_KIND_LABELS[k]}
                </option>
              ))}
            </Select>
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Trazado</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Longitud (metros)">
            <Input name="length_m" inputMode="numeric" defaultValue={str(circuit?.length_m)} placeholder="3250" />
          </Field>
          <Field label="Sentido de giro">
            <Select name="direction" defaultValue={circuit?.direction ?? ""}>
              <option value="">— elige —</option>
              {DIRECTIONS.map((d) => (
                <option key={d} value={d}>
                  {DIRECTION_LABELS[d]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Superficie">
            <Select name="surface" defaultValue={circuit?.surface ?? ""}>
              <option value="">— elige —</option>
              {SURFACES.map((s) => (
                <option key={s} value={s}>
                  {SURFACE_LABELS[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Curvas a derechas">
            <Input name="corners_right" inputMode="numeric" defaultValue={str(circuit?.corners_right)} />
          </Field>
          <Field label="Curvas a izquierdas">
            <Input name="corners_left" inputMode="numeric" defaultValue={str(circuit?.corners_left)} />
          </Field>
          <Field label="Ancho de pista (m)">
            <Input name="width_m" inputMode="decimal" defaultValue={str(circuit?.width_m)} placeholder="10" />
          </Field>
          <Field label="Recta más larga (m)">
            <Input
              name="longest_straight_m"
              inputMode="numeric"
              defaultValue={str(circuit?.longest_straight_m)}
            />
          </Field>
          <Field label="Desnivel (m)">
            <Input name="elevation_m" inputMode="numeric" defaultValue={str(circuit?.elevation_m)} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Boxes</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <Field label="Entrada a boxes" hint="Dónde está respecto a la línea de meta.">
            <Select name="pit_entry" defaultValue={circuit?.pit_entry ?? ""}>
              <option value="">— elige —</option>
              {PIT_ENTRIES.map((p) => (
                <option key={p} value={p}>
                  {PIT_ENTRY_LABELS[p]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Límite en el pit lane (km/h)">
            <Input name="pit_speed_kmh" inputMode="numeric" defaultValue={str(circuit?.pit_speed_kmh)} />
          </Field>
          <Field label="Tu box habitual" hint="Se propone al crear una sesión aquí.">
            <Input name="usual_pit_box" maxLength={40} defaultValue={circuit?.usual_pit_box ?? ""} placeholder="Ej. 12" />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Cronometraje y normas</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="Sectores por vuelta" hint="Se propone al crear una sesión aquí. 0 = sin sectores.">
            <Input name="sectors_count" inputMode="numeric" defaultValue={str(circuit?.sectors_count)} />
          </Field>
          <Field label="Límite de ruido (dB)">
            <Input name="noise_limit_db" inputMode="numeric" defaultValue={str(circuit?.noise_limit_db)} />
          </Field>
          <Field label="Récord del circuito" hint="Formato 1:32.456">
            <Input
              name="lap_record"
              inputMode="decimal"
              defaultValue={circuit?.lap_record_ms ? formatLapTime(circuit.lap_record_ms) : ""}
            />
          </Field>
          <Field label="¿De quién es el récord?">
            <Input name="lap_record_holder" maxLength={120} defaultValue={circuit?.lap_record_holder ?? ""} />
          </Field>
          <Field label="Web del circuito" className="sm:col-span-2">
            <Input
              name="website"
              inputMode="url"
              maxLength={300}
              defaultValue={circuit?.website ?? ""}
              placeholder="circuitcalafat.com"
            />
          </Field>
          <Field label="Notas" hint="Puntos de frenada, baches, dónde cargar gasolina…" className="sm:col-span-2">
            <Textarea name="notes" rows={4} maxLength={4000} defaultValue={circuit?.notes ?? ""} />
          </Field>
        </CardContent>
      </Card>

      {error ? <Notice tone="error">{error}</Notice> : null}

      <div className="flex justify-end gap-3">
        <Button type="button" variant="ghost" onClick={() => router.back()}>
          Cancelar
        </Button>
        <Button type="submit" size="lg" disabled={pending}>
          <Save className="h-4 w-4" />
          {pending ? "Guardando..." : circuit ? "Guardar cambios" : "Crear circuito"}
        </Button>
      </div>
    </form>
  );
}

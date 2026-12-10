"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  copyOf,
  DIRECTIONS,
  newShareToken,
  PIT_ENTRIES,
  SURFACES,
  TRACK_KINDS,
  type SharedCircuit,
} from "@/lib/circuits";
import { parseLapTime } from "@/lib/utils";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (error: string) => ({ ok: false as const, error });

z.config(z.locales.es());

const id = z.string().uuid();
const token = z.string().regex(/^[A-Za-z0-9]{12,32}$/);

const text = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label}: como máximo ${max} caracteres.`)
    .optional()
    .transform((v) => v || null);

/** Número escrito en el móvil (admite coma). Vacío → null. */
const num = (label: string, min: number, max: number, int = true) =>
  z
    .string()
    .trim()
    .optional()
    .transform((v, ctx) => {
      if (!v) return null;
      const n = /^-?\d+([.,]\d+)?$/.test(v) ? Number(v.replace(",", ".")) : NaN;
      if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) {
        ctx.addIssue({
          code: "custom",
          message: `${label}: escribe ${int ? "un número entero" : "un número"} entre ${min} y ${max}.`,
        });
        return z.NEVER;
      }
      return int ? n : Math.round(n * 10) / 10;
    });

const choice = <T extends readonly string[]>(values: T) =>
  z
    .string()
    .optional()
    .transform((v) => ((values as readonly string[]).includes(v ?? "") ? (v as T[number]) : null));

const circuitSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Ponle un nombre al circuito.")
    .max(120, "El nombre admite como máximo 120 caracteres."),
  layout_name: text(120, "Trazado"),
  is_variant: z
    .string()
    .optional()
    .transform((v) => v === "yes"),
  location: text(200, "Localidad"),
  region: text(120, "Provincia o región"),
  country: text(80, "País"),
  track_kind: choice(TRACK_KINDS),
  surface: choice(SURFACES),
  direction: choice(DIRECTIONS),
  length_m: num("Longitud", 50, 100000),
  width_m: num("Ancho", 1, 50, false),
  corners_right: num("Curvas a derechas", 0, 200),
  corners_left: num("Curvas a izquierdas", 0, 200),
  longest_straight_m: num("Recta más larga", 0, 20000),
  elevation_m: num("Desnivel", 0, 5000),
  pit_entry: choice(PIT_ENTRIES),
  pit_speed_kmh: num("Límite en el pit lane", 1, 300),
  usual_pit_box: text(40, "Box habitual"),
  sectors_count: num("Sectores", 0, 10),
  lap_record: z
    .string()
    .trim()
    .optional()
    .transform((v, ctx) => {
      if (!v) return null;
      const ms = parseLapTime(v);
      if (ms === null || ms <= 0 || ms > 86400000) {
        ctx.addIssue({ code: "custom", message: "Récord: escribe el tiempo como 1:32.456." });
        return z.NEVER;
      }
      return ms;
    }),
  lap_record_holder: text(120, "Quién tiene el récord"),
  noise_limit_db: num("Límite de ruido", 40, 200),
  website: z
    .string()
    .trim()
    .max(300, "La web admite como máximo 300 caracteres.")
    .optional()
    .transform((v, ctx) => {
      if (!v) return null;
      const url = /^https?:\/\//i.test(v) ? v : `https://${v}`;
      try {
        const u = new URL(url);
        if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) throw new Error();
        return url;
      } catch {
        ctx.addIssue({ code: "custom", message: "Revisa la web del circuito (p. ej. circuitcalafat.com)." });
        return z.NEVER;
      }
    }),
  notes: text(4000, "Notas"),
});

export type CircuitFormInput = z.input<typeof circuitSchema>;

function toRow(input: z.output<typeof circuitSchema>) {
  const { lap_record, ...rest } = input;
  return { ...rest, lap_record_ms: lap_record };
}

async function userOrLogin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

function dbError(message: string | undefined, fallback: string) {
  // Los avisos propios de la base de datos (límite, dueño) ya están en español.
  return message && /circuito/i.test(message) ? message : fallback;
}

/** Crear (sin id) o guardar los cambios de un circuito propio. */
export async function saveCircuit(
  raw: CircuitFormInput,
  circuitId?: string,
): Promise<Result<{ id: string }>> {
  const parsed = circuitSchema.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  if (circuitId && !id.safeParse(circuitId).success) return fail("Circuito no válido.");
  const { supabase, user } = await userOrLogin();
  const row = toRow(parsed.data);

  if (circuitId) {
    const { data, error } = await supabase
      .from("circuits")
      .update(row)
      .eq("id", circuitId)
      .eq("user_id", user.id)
      .select("id")
      .maybeSingle();
    if (error || !data) return fail(dbError(error?.message, "No se pudo guardar el circuito."));
    revalidatePath("/circuits");
    return { ok: true, id: data.id };
  }

  const { data, error } = await supabase
    .from("circuits")
    .insert({ ...row, user_id: user.id })
    .select("id")
    .single();
  if (error || !data) return fail(dbError(error?.message, "No se pudo crear el circuito."));
  revalidatePath("/circuits");
  return { ok: true, id: data.id };
}

export async function deleteCircuit(circuitId: string): Promise<Result> {
  if (!id.safeParse(circuitId).success) return fail("Circuito no válido.");
  const { supabase, user } = await userOrLogin();
  const { error } = await supabase.from("circuits").delete().eq("id", circuitId).eq("user_id", user.id);
  if (error) return fail("No se pudo borrar el circuito.");
  revalidatePath("/circuits");
  redirect("/circuits");
}

/** Copia un circuito (uno general o uno tuyo) a tu biblioteca para poder cambiarlo. */
export async function copyCircuit(circuitId: string): Promise<Result<{ id: string }>> {
  if (!id.safeParse(circuitId).success) return fail("Circuito no válido.");
  const { supabase, user } = await userOrLogin();
  const { data: source } = await supabase.from("circuits").select("*").eq("id", circuitId).maybeSingle();
  if (!source) return fail("No se encontró el circuito.");
  const { data, error } = await supabase
    .from("circuits")
    .insert({ ...copyOf(source), name: source.name, user_id: user.id })
    .select("id")
    .single();
  if (error || !data) return fail(dbError(error?.message, "No se pudo copiar el circuito."));
  revalidatePath("/circuits");
  return { ok: true, id: data.id };
}

/** Crea (o devuelve) el enlace para compartir un circuito propio. */
export async function shareCircuit(circuitId: string): Promise<Result<{ token: string }>> {
  if (!id.safeParse(circuitId).success) return fail("Circuito no válido.");
  const { supabase, user } = await userOrLogin();
  const { data: current } = await supabase
    .from("circuits")
    .select("share_token")
    .eq("id", circuitId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!current) return fail("Solo puedes compartir circuitos de tu biblioteca.");
  if (current.share_token) return { ok: true, token: current.share_token };
  const t = newShareToken();
  const { error } = await supabase
    .from("circuits")
    .update({ share_token: t })
    .eq("id", circuitId)
    .eq("user_id", user.id);
  if (error) return fail("No se pudo crear el enlace.");
  revalidatePath(`/circuits/${circuitId}`);
  return { ok: true, token: t };
}

/** Deja de compartir: el enlace anterior ya no abre nada. */
export async function unshareCircuit(circuitId: string): Promise<Result> {
  if (!id.safeParse(circuitId).success) return fail("Circuito no válido.");
  const { supabase, user } = await userOrLogin();
  const { error } = await supabase
    .from("circuits")
    .update({ share_token: null })
    .eq("id", circuitId)
    .eq("user_id", user.id);
  if (error) return fail("No se pudo quitar el enlace.");
  revalidatePath(`/circuits/${circuitId}`);
  return { ok: true };
}

/** Añade a tu biblioteca el circuito de un enlace compartido. */
export async function importSharedCircuit(shareToken: string): Promise<Result<{ id: string }>> {
  if (!token.safeParse(shareToken).success) return fail("El enlace no es válido.");
  const { supabase, user } = await userOrLogin();
  const { data } = await supabase.rpc("get_shared_circuit", { p_token: shareToken });
  if (!data) return fail("Este enlace ya no comparte ningún circuito.");
  const shared = data as unknown as SharedCircuit;
  const { data: created, error } = await supabase
    .from("circuits")
    .insert({ ...copyOf(shared), name: shared.name, user_id: user.id })
    .select("id")
    .single();
  if (error || !created) return fail(dbError(error?.message, "No se pudo añadir el circuito."));
  revalidatePath("/circuits");
  return { ok: true, id: created.id };
}

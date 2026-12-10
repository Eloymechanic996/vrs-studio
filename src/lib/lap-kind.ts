/**
 * Tipo de vuelta. «out» = vuelta de salida (desde boxes o al iniciar el crono),
 * «in» = vuelta de entrada (se cierra al pulsar Box), «inout» = las dos a la vez.
 * Solo las normales cuentan para la mejor vuelta, la media y la consistencia.
 */
export const LAP_KINDS = ["normal", "out", "in", "inout"] as const;
export type LapKind = (typeof LAP_KINDS)[number];

export const LAP_KIND_LABELS: Record<LapKind, string> = {
  normal: "Lanzada",
  out: "De salida",
  in: "De entrada",
  inout: "Salida y entrada",
};

/** Etiqueta corta para la tabla de vueltas. */
export const LAP_KIND_SHORT: Record<LapKind, string> = {
  normal: "",
  out: "Out",
  in: "In",
  inout: "Out/In",
};

export function lapKind(value: string | null | undefined): LapKind {
  return (LAP_KINDS as readonly string[]).includes(value ?? "") ? (value as LapKind) : "normal";
}

/** ¿Cuenta para el ritmo? Las de salida y entrada no. */
export function isFlyingLap(lap: { lap_kind?: string | null }): boolean {
  return lapKind(lap.lap_kind) === "normal";
}

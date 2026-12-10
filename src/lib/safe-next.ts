/**
 * Adónde volver después de entrar. Solo se aceptan destinos propios y conocidos
 * (hoy, un circuito compartido /c/<token>); cualquier otra cosa lleva a tus
 * sesiones, para que un enlace no pueda mandar a otro sitio.
 */
export const DEFAULT_AFTER_LOGIN = "/sessions";

const ALLOWED = /^\/c\/[A-Za-z0-9]{12,32}$/;

export function safeNext(value: unknown): string {
  const v = typeof value === "string" ? value : Array.isArray(value) ? value[0] : "";
  return typeof v === "string" && ALLOWED.test(v) ? v : DEFAULT_AFTER_LOGIN;
}

/** «&next=…» para añadir a un enlace del login, o nada si es el destino normal. */
export function nextQuery(next: string): string {
  return next === DEFAULT_AFTER_LOGIN ? "" : `next=${encodeURIComponent(next)}`;
}

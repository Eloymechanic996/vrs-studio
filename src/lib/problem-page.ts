import { NextResponse } from "next/server";

/**
 * Respuesta de un enlace de descarga que no ha podido ser. El navegador la abre
 * como una página: con JSON salía un texto entre llaves, y en la app instalada
 * no hay botón de atrás. `message` y `back` son nuestros, nunca lo que escribe nadie.
 */
export function problemPage(message: string, back: { href: string; label: string }): NextResponse {
  const html = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VRS Studio</title><style>body{margin:0;min-height:100dvh;display:grid;place-content:center;gap:1rem;padding:1.5rem;text-align:center;font:1rem/1.5 system-ui,sans-serif;color-scheme:light dark}a{display:inline-block;padding:.75rem 1rem;color:inherit}</style><p>${message}</p><p><a href="${back.href}">${back.label}</a></p></html>`;
  return new NextResponse(html, {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

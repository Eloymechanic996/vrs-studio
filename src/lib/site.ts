import type { Metadata } from "next";

type OpenGraph = NonNullable<Metadata["openGraph"]>;

// Dirección pública de la web: la usan el sitemap, robots.txt y las vistas
// previas de enlaces. Si se cambia de dominio, basta con NEXT_PUBLIC_SITE_URL.
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://virtual-racing-studio-wms.vercel.app"
).replace(/\/+$/, "");

export const SITE_NAME = "VRS Studio";

export const SITE_DESCRIPTION =
  "App gratuita para cronometrar vueltas y llevar el control de competición en karting, monoplazas, rally y más: tiempos por vuelta y sectores, paradas en boxes, presiones, gasolina y setup, desde el móvil y sin conexión.";

// Lo común de las vistas previas de enlaces. Las páginas que definen su propio
// openGraph lo reemplazan entero, así que deben incluir esto para no perder la imagen.
export const OG_DEFAULTS: OpenGraph = {
  siteName: SITE_NAME,
  locale: "es_ES",
  type: "website",
  images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "VRS Studio · Cronómetro de vueltas y control de competición" }],
};

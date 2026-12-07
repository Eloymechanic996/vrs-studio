import { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  // Quedan fuera los estáticos y las páginas públicas que no miran la sesión
  // (/inicio y /curso sí la miran, para enseñar «Ir a mis sesiones»).
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.json|icons/|sw.js|swe-worker|workbox-|s/|privacidad|robots.txt|sitemap.xml|opengraph-image|~offline|api/health|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/inicio", "/curso", "/privacidad", "/login"],
      // Lo privado necesita sesión; los enlaces públicos de sesiones son de
      // cada usuario y no deben salir en buscadores.
      disallow: ["/sessions", "/compare", "/settings", "/profile", "/api/", "/auth/", "/s/", "/c/", "/circuits", "/reset-password"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}

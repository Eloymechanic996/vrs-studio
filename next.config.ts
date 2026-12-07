import type { NextConfig } from "next";
import withSerwistInit from "@serwist/next";

const isProd = process.env.NODE_ENV === "production";

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  // Vídeos del curso: YouTube (modo sin cookies) o archivos propios/Supabase Storage.
  "frame-src https://www.youtube-nocookie.com",
  "media-src 'self' blob: https://*.supabase.co",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const baseConfig: NextConfig = {
  reactStrictMode: true,
  // La dirección principal siempre abre la portada, con o sin sesión iniciada;
  // la lista de sesiones vive en /sessions.
  async redirects() {
    return [{ source: "/", destination: "/inicio", permanent: false }];
  },
  // Memoriza los componentes solo: marcar una vuelta ya no repinta toda la página.
  reactCompiler: true,
  turbopack: {
    root: __dirname,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

const withSerwist = withSerwistInit({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  cacheOnNavigation: true,
  // Recuperar la cobertura en plena sesión no debe recargar la página.
  reloadOnOnline: false,
  disable: !isProd,
  additionalPrecacheEntries: [{ url: "/~offline", revision: "1" }],
});

// Serwist solo envuelve el build de producción; en desarrollo Turbopack no lo admite.
const nextConfig: NextConfig = isProd ? withSerwist(baseConfig) : baseConfig;

export default nextConfig;

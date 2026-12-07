import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CloudOff,
  Flag,
  GraduationCap,
  Smartphone,
  Timer,
  Wrench,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { lessonDuration, LESSONS } from "@/lib/course";
import { OG_DEFAULTS, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import { isSignedIn } from "@/lib/viewer";

const TITLE = "VRS Studio · Cronómetro de vueltas y control de competición";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/inicio" },
  keywords: [
    "cronómetro de vueltas",
    "cronometrar vueltas karting",
    "app karting",
    "tiempos por vuelta",
    "cronómetro de sectores",
    "control de competición",
    "presiones de neumáticos",
    "paradas en boxes",
    "setup karting",
    "telemetría karting gratis",
    "VRS Studio",
  ],
  openGraph: { ...OG_DEFAULTS, title: TITLE, description: SITE_DESCRIPTION, url: "/inicio" },
};

const FEATURES = [
  {
    icon: Timer,
    title: "Cronómetro de pista",
    text: "Vueltas y sectores con un toque, botones grandes con el móvil en horizontal y deshacer si marcas de más.",
  },
  {
    icon: Wrench,
    title: "Boxes y setup",
    text: "Fichas de parada con presiones y temperaturas por rueda, presión objetivo, gasolina y el setup del coche.",
  },
  {
    icon: BarChart3,
    title: "Análisis",
    text: "Mejor vuelta, vuelta teórica, consistencia, stints, consumo por vuelta y comparación entre sesiones.",
  },
  {
    icon: CloudOff,
    title: "Funciona sin cobertura",
    text: "Lo que apuntas se guarda en el móvil y se envía solo cuando vuelve la conexión.",
  },
  {
    icon: Flag,
    title: "Estado de pista",
    text: "Bandera amarilla, safety car o roja: las vueltas afectadas quedan marcadas para no falsear los tiempos.",
  },
  {
    icon: Smartphone,
    title: "Se instala en el móvil",
    text: "Sin tiendas de aplicaciones: se añade a la pantalla de inicio desde el navegador, en iPhone y Android.",
  },
];

const STEPS = [
  { title: "Crea tu cuenta", text: "Gratis, con tu correo. Tus datos son privados." },
  { title: "Abre una sesión", text: "Circuito, piloto, modalidad y condiciones." },
  { title: "Cronometra y analiza", text: "Marca las vueltas en pista y revisa los datos al bajar." },
];

const FAQ = [
  {
    q: "¿Cuánto cuesta?",
    a: "Nada. VRS Studio es gratuita; solo necesitas una cuenta con tu correo.",
  },
  {
    q: "¿Para qué modalidades sirve?",
    a: "Karting, monoplazas, rally, turismos, endurance y off-road. El setup se adapta a cada una.",
  },
  {
    q: "¿Necesito instalar algo?",
    a: "No. Funciona en el navegador del móvil, la tablet o el ordenador. Si quieres, puedes añadirla a la pantalla de inicio para abrirla como una app.",
  },
  {
    q: "¿Y si en el circuito no hay cobertura?",
    a: "Puedes seguir cronometrando. Las vueltas se guardan en el móvil y se envían en cuanto vuelve la conexión.",
  },
  {
    q: "¿Quién ve mis tiempos?",
    a: "Solo tú. Si quieres enseñárselos a alguien, puedes crear un enlace de solo lectura para una sesión concreta.",
  },
];

export default async function LandingPage() {
  // Con la sesión iniciada, los botones de entrar o crear cuenta llevan a tus sesiones.
  const signedIn = await isSignedIn();
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: SITE_NAME,
      url: SITE_URL,
      description: SITE_DESCRIPTION,
      applicationCategory: "SportsApplication",
      operatingSystem: "iOS, Android, Windows, macOS",
      inLanguage: "es",
      offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQ.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ];

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16">
      <script
        type="application/ld+json"
        // El JSON no lleva datos de usuarios; se escapa «<» por seguridad.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />

      <nav className="flex items-center justify-between py-5">
        <Link href="/inicio" className="flex items-center gap-2 font-bold tracking-tight">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-accent to-accent-2 text-on-accent">
            <Timer className="h-4 w-4" />
          </span>
          VRS <span className="text-accent">Studio</span>
        </Link>
        {signedIn ? (
          <Link href="/sessions" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            Mis sesiones
          </Link>
        ) : (
          <Link href="/login" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            Iniciar sesión
          </Link>
        )}
      </nav>

      <section className="py-12 text-center sm:py-20">
        <p className="text-xs font-semibold uppercase tracking-widest text-accent">
          Control de competición
        </p>
        <h1 className="mx-auto mt-3 max-w-3xl text-4xl font-bold tracking-tight text-balance sm:text-5xl">
          Cronometra, apunta y analiza tus tandas desde el móvil
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-base text-muted text-pretty sm:text-lg">
          VRS Studio es una app gratuita para pilotos, mecánicos y equipos: tiempos por vuelta y
          por sector, paradas en boxes, presiones, gasolina y setup, todo en el mismo sitio y aunque
          no haya cobertura.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {signedIn ? (
            <Link href="/sessions" className={buttonVariants({ size: "lg" })}>
              Ir a mis sesiones
              <ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <Link href="/login?mode=signup" className={buttonVariants({ size: "lg" })}>
              Crear cuenta gratis
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
          <Link href="/curso" className={buttonVariants({ variant: "secondary", size: "lg" })}>
            <GraduationCap className="h-4 w-4" />
            Ver el curso básico
          </Link>
        </div>
        {signedIn ? null : (
          <p className="mt-4 text-sm text-muted">
            ¿Ya tienes cuenta?{" "}
            <Link href="/login" className="text-accent hover:underline">
              Inicia sesión
            </Link>
          </p>
        )}
      </section>

      <section aria-labelledby="que-hace">
        <h2 id="que-hace" className="text-2xl font-bold tracking-tight">
          Qué puedes hacer
        </h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-xl border border-border bg-surface/60 p-5">
              <Icon className="h-5 w-5 text-accent" aria-hidden />
              <h3 className="mt-3 font-semibold">{title}</h3>
              <p className="mt-1 text-sm text-muted">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="como" className="mt-16">
        <h2 id="como" className="text-2xl font-bold tracking-tight">
          Cómo funciona
        </h2>
        <ol className="mt-6 grid gap-4 sm:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-xl border border-border bg-surface/60 p-5">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-accent text-sm font-bold text-on-accent">
                {i + 1}
              </span>
              <h3 className="mt-3 font-semibold">{s.title}</h3>
              <p className="mt-1 text-sm text-muted">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="curso" className="mt-16">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="curso" className="text-2xl font-bold tracking-tight">
              Curso básico
            </h2>
            <p className="mt-1 text-sm text-muted">
              {LESSONS.length} vídeos de minuto y medio para aprender a usar la app desde cero.
            </p>
          </div>
          <Link href="/curso" className="inline-flex min-h-10 items-center gap-1 text-sm text-accent hover:underline">
            Ver todas las lecciones
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <ol className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {LESSONS.map((l, i) => (
            <li key={l.slug}>
              <Link
                href={`/curso#${l.slug}`}
                className="block h-full rounded-xl border border-border bg-surface/60 p-5 transition-colors hover:bg-surface-hover"
              >
                <span className="text-xs font-semibold text-accent">
                  Lección {i + 1}
                  {lessonDuration(l) ? <span className="font-normal text-muted"> · {lessonDuration(l)}</span> : null}
                </span>
                <h3 className="mt-1 font-semibold">{l.title}</h3>
                <p className="mt-1 text-sm text-muted">{l.summary}</p>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="faq" className="mt-16">
        <h2 id="faq" className="text-2xl font-bold tracking-tight">
          Preguntas frecuentes
        </h2>
        <div className="mt-6 divide-y divide-border rounded-xl border border-border bg-surface/60">
          {FAQ.map((f) => (
            <details key={f.q} className="group p-5">
              <summary className="cursor-pointer list-none font-semibold marker:hidden">
                {f.q}
              </summary>
              <p className="mt-2 text-sm text-muted">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="mt-16 rounded-2xl border border-border bg-gradient-to-br from-accent/15 to-transparent p-8 text-center">
        <h2 className="text-2xl font-bold tracking-tight">¿Listo para tu próxima tanda?</h2>
        {signedIn ? (
          <>
            <p className="mt-2 text-muted">Tus sesiones te esperan.</p>
            <Link href="/sessions" className={`${buttonVariants({ size: "lg" })} mt-6`}>
              Ir a mis sesiones
            </Link>
          </>
        ) : (
          <>
            <p className="mt-2 text-muted">Crea la cuenta en un minuto y pruébala en el próximo entreno.</p>
            <Link href="/login?mode=signup" className={`${buttonVariants({ size: "lg" })} mt-6`}>
              Crear cuenta gratis
            </Link>
          </>
        )}
      </section>

      <footer className="mt-12 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted">
        <Link href="/curso" className="inline-flex min-h-10 items-center hover:text-foreground">
          Curso
        </Link>
        <Link
          href={signedIn ? "/sessions" : "/login"}
          className="inline-flex min-h-10 items-center hover:text-foreground"
        >
          {signedIn ? "Mis sesiones" : "Iniciar sesión"}
        </Link>
        <Link href="/privacidad" className="inline-flex min-h-10 items-center hover:text-foreground">
          Privacidad
        </Link>
      </footer>
    </main>
  );
}

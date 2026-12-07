import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, PlayCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { lessonDuration, LESSONS, type Lesson } from "@/lib/course";
import { OG_DEFAULTS } from "@/lib/site";
import { isSignedIn } from "@/lib/viewer";

export const metadata: Metadata = {
  title: "Curso básico: cómo cronometrar vueltas con VRS Studio",
  description:
    "Aprende a usar VRS Studio paso a paso: crear sesiones, cronometrar vueltas y sectores, apuntar paradas en boxes y presiones, y analizar tus tiempos.",
  alternates: { canonical: "/curso" },
  openGraph: { ...OG_DEFAULTS, url: "/curso" },
};

function LessonVideo({ lesson }: { lesson: Lesson }) {
  if (lesson.youtube) {
    return (
      <iframe
        className="aspect-video w-full rounded-lg border border-border"
        src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(lesson.youtube)}`}
        title={lesson.title}
        loading="lazy"
        allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        allowFullScreen
      />
    );
  }
  if (lesson.src) {
    return (
      <video
        className="aspect-video w-full rounded-lg border border-border bg-black"
        src={lesson.src}
        controls
        preload="metadata"
        playsInline
      />
    );
  }
  return (
    <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-surface text-sm text-muted">
      <PlayCircle className="h-8 w-8" aria-hidden />
      Vídeo en preparación
    </div>
  );
}

export default async function CoursePage() {
  // Con la sesión iniciada, los botones de crear cuenta llevan a tus sesiones.
  const signedIn = await isSignedIn();
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16">
      <nav className="flex items-center justify-between py-5">
        <Link href="/inicio" className="inline-flex min-h-10 items-center gap-1 text-sm text-muted hover:text-foreground">
          <ArrowLeft className="h-4 w-4" />
          VRS Studio
        </Link>
        {signedIn ? (
          <Link href="/sessions" className={buttonVariants({ size: "sm" })}>
            Ir a mis sesiones
          </Link>
        ) : (
          <Link href="/login?mode=signup" className={buttonVariants({ size: "sm" })}>
            Crear cuenta gratis
          </Link>
        )}
      </nav>

      <header className="py-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-accent">Curso básico</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-balance">
          Aprende a usar VRS Studio en {LESSONS.length} lecciones
        </h1>
        <p className="mt-3 text-muted text-pretty">
          De crear la cuenta a analizar tus tiempos. Cada lección tiene un vídeo corto y los pasos
          por escrito para tenerlos a mano en el circuito.
        </p>
        <ol className="mt-6 space-y-1 text-sm">
          {LESSONS.map((l, i) => (
            <li key={l.slug}>
              <a href={`#${l.slug}`} className="inline-flex min-h-9 items-center text-accent hover:underline">
                {i + 1}. {l.title}
              </a>
            </li>
          ))}
        </ol>
      </header>

      <div className="space-y-12">
        {LESSONS.map((l, i) => (
          <section key={l.slug} id={l.slug} className="scroll-mt-6" aria-labelledby={`${l.slug}-t`}>
            <p className="text-xs font-semibold text-accent">
              Lección {i + 1}
              {lessonDuration(l) ? <span className="font-normal text-muted"> · {lessonDuration(l)}</span> : null}
            </p>
            <h2 id={`${l.slug}-t`} className="mt-1 text-xl font-bold tracking-tight">
              {l.title}
            </h2>
            <p className="mt-1 text-sm text-muted">{l.summary}</p>
            <div className="mt-4">
              <LessonVideo lesson={l} />
            </div>
            <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm">
              {l.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </section>
        ))}
      </div>

      <section className="mt-16 rounded-2xl border border-border bg-gradient-to-br from-accent/15 to-transparent p-8 text-center">
        <h2 className="text-2xl font-bold tracking-tight">¿Lo probamos?</h2>
        {signedIn ? (
          <>
            <p className="mt-2 text-muted">Sigue las lecciones con la app abierta.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link href="/sessions" className={buttonVariants({ size: "lg" })}>
                Ir a mis sesiones
              </Link>
            </div>
          </>
        ) : (
          <>
            <p className="mt-2 text-muted">Crea la cuenta gratis y sigue las lecciones con la app abierta.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link href="/login?mode=signup" className={buttonVariants({ size: "lg" })}>
                Crear cuenta gratis
              </Link>
              <Link href="/login" className={buttonVariants({ variant: "secondary", size: "lg" })}>
                Iniciar sesión
              </Link>
            </div>
          </>
        )}
      </section>
    </main>
  );
}

import Link from "next/link";
import { Settings, Timer } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { MainNav } from "@/components/main-nav";
import { OutboxSync } from "@/components/outbox-sync";
import { SignOutButton } from "@/components/sign-out-button";

export function AppShell({
  user,
  children,
}: {
  user: { name: string; avatarUrl: string | null };
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-40 border-b border-border/80 bg-background/80 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-7xl items-center gap-2 px-3 sm:gap-3 sm:px-6">
          <Link href="/sessions" aria-label="VRS Studio · Sesiones" className="group flex min-h-10 min-w-10 items-center justify-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-md bg-gradient-to-br from-accent to-accent-2 text-on-accent">
              <Timer className="h-4 w-4" />
            </span>
            <span className="hidden font-bold tracking-tight text-lg sm:inline">
              VRS<span className="text-accent">.</span>
            </span>
            <span className="text-xs uppercase tracking-widest text-muted hidden lg:inline">
              Studio
            </span>
          </Link>
          <MainNav />

          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <OutboxSync />
            <Link
              href="/profile"
              aria-label="Perfil"
              title="Perfil"
              className="flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-full pr-1 text-xs text-muted hover:text-foreground md:pr-2"
            >
              <Avatar src={user.avatarUrl} name={user.name} />
              <span className="hidden max-w-40 truncate md:inline">{user.name}</span>
            </Link>
            <Link
              href="/settings"
              aria-label="Configuración"
              title="Configuración"
              className="grid h-8 w-8 place-items-center rounded-md text-muted hover:bg-surface hover:text-foreground pointer-coarse:h-10 pointer-coarse:w-10"
            >
              <Settings className="h-4 w-4" />
            </Link>
            <SignOutButton />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>

      <footer className="border-t border-border/40 bg-background/60 pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-7xl justify-center gap-3 px-4 py-4 text-xs text-muted sm:px-6">
          <span>VRS Studio · Control de competición</span>
          <Link href="/privacidad" className="hover:text-foreground pointer-coarse:-my-3 pointer-coarse:py-3">
            Privacidad
          </Link>
        </div>
      </footer>
    </div>
  );
}

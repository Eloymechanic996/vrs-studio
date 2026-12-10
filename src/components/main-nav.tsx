"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/sessions", label: "Sesiones" },
  { href: "/circuits", label: "Circuitos" },
] as const;

/** Sesiones y Circuitos, uno al lado del otro en la cabecera. */
export function MainNav() {
  const path = usePathname();
  return (
    <nav aria-label="Secciones" className="flex items-center gap-1">
      {LINKS.map((l) => {
        const active = path === l.href || path.startsWith(`${l.href}/`);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex min-h-10 items-center rounded-md px-2.5 text-sm font-medium transition-colors sm:px-3",
              active ? "bg-surface text-foreground" : "text-muted hover:text-foreground",
            )}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}

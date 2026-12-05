import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import type { Reading } from "@/lib/pit-stops";
import { cn } from "@/lib/utils";

const TONE = {
  success: { icon: CheckCircle2, className: "text-success" },
  warning: { icon: AlertTriangle, className: "text-warning" },
  info: { icon: Info, className: "text-info" },
} as const;

/** Lista corta de lo que dicen los neumáticos (caída, presión, reparto). */
export function Readings({ items, className }: { items: Reading[]; className?: string }) {
  if (items.length === 0) return null;
  return (
    <ul className={cn("grid gap-0.5 text-[11px] leading-snug", className)}>
      {items.map((r) => {
        const { icon: Icon, className: tone } = TONE[r.tone];
        return (
          <li key={r.text} className={cn("flex items-start gap-1", tone)}>
            <Icon className="mt-px h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{r.text}</span>
          </li>
        );
      })}
    </ul>
  );
}

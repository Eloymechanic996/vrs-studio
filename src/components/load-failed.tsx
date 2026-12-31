"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitle } from "@/components/ui/card";

/** Algo no se ha podido cargar: se dice, en vez de enseñarlo vacío. */
export function LoadFailed({ title, children }: { title: string; children: React.ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 py-12 text-center" role="alert">
        <CardTitle>{title}</CardTitle>
        <p className="max-w-md text-sm text-muted">{children}</p>
        <Button
          variant="secondary"
          disabled={pending}
          onClick={() => startTransition(() => router.refresh())}
        >
          <RefreshCw className="h-4 w-4" />
          {pending ? "Cargando…" : "Reintentar"}
        </Button>
      </CardContent>
    </Card>
  );
}

"use client";

import { msg } from "@/lib/i18n/msg"
import { useEffect } from "react";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Client-side error reporting SDKs were removed on purpose: they cost memory and
    // latency on the POS tablets (docs/domain/DOMAIN_SPEC.md section 12, client budget).
    console.error("[dashboard-error]", error);
  }, [error]);

  return (
    <div className="flex min-h-[400px] flex-col items-center justify-center gap-4 p-8">
      <h2 className="text-xl font-semibold">{msg("Algo ha ido mal")}</h2>
      <p className="text-muted-foreground text-center max-w-md">
        {msg("No se pudo cargar esta pantalla. Inténtalo de nuevo.")}
      </p>
      <button
        onClick={reset}
        className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground hover:bg-primary/90"
      >
        {msg("Reintentar")}
      </button>
    </div>
  );
}

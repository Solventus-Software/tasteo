"use client";

import { useEffect, useMemo, useRef } from "react";
import { useConvexAuth, useMutation } from "convex/react";
import { usePathname } from "next/navigation";
import { useRestaurantStore } from "@/lib/store/restaurant-store";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { toConvexId } from "@/lib/utils/convex-id";
import { useServices } from "@/lib/hooks/use-services";

const platformTechnicalApi = api.platformTechnical;
type RestaurantId = Id<"restaurants">;

function normalizeRouteKey(pathname: string | null): string {
  if (!pathname) return "/";
  const trimmed = pathname.trim();
  if (!trimmed || trimmed === "/") return "/";
  return trimmed.endsWith("/") ? trimmed.slice(0, -1) : trimmed;
}

function toRestaurantId(value?: string): RestaurantId | undefined {
  return toConvexId<"restaurants">(value);
}

function resolveRestaurantId(
  pathname: string | null,
  selectedRestaurantId?: RestaurantId
): RestaurantId | undefined {
  if (pathname) {
    const adminMatch = pathname.match(/^\/admin\/restaurants\/([^/]+)/);
    if (adminMatch?.[1]) {
      return toRestaurantId(decodeURIComponent(adminMatch[1]));
    }
  }
  return selectedRestaurantId;
}

function sanitizeStack(stack: unknown): string | undefined {
  if (typeof stack !== "string") return undefined;
  return stack
    .split("\n")
    .slice(0, 12)
    .map((line) => line.slice(0, 500))
    .join("\n");
}

function fingerprintError(parts: Array<string | undefined>): string {
  const text = parts.filter(Boolean).join("|");
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash +=
      (hash << 1) +
      (hash << 4) +
      (hash << 7) +
      (hash << 8) +
      (hash << 24);
  }
  return `err_${(hash >>> 0).toString(16)}`;
}

function extractMessage(value: unknown): string {
  if (!value) return "Unknown client error";
  if (typeof value === "string") return value.slice(0, 1000);
  if (value instanceof Error) return (value.message || value.name || "Error").slice(0, 1000);
  if (typeof value === "object" && "message" in (value as Record<string, unknown>)) {
    const message = (value as Record<string, unknown>).message;
    if (typeof message === "string") return message.slice(0, 1000);
  }
  return "Unknown client error";
}

export function ClientErrorReporter() {
  const pathname = usePathname();
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const selectedRestaurantId = useRestaurantStore(
    (state) => state.selectedRestaurant?._id as RestaurantId | undefined
  );
  const ingestClientError = useMutation(platformTechnicalApi.ingestClientErrorEvent);
  const { telemetry } = useServices();
  const dedupeMapRef = useRef<Map<string, number>>(new Map());

  const routeKey = useMemo(() => normalizeRouteKey(pathname), [pathname]);
  const restaurantId = useMemo(
    () => resolveRestaurantId(pathname, selectedRestaurantId),
    [pathname, selectedRestaurantId]
  );

  useEffect(() => {
    if (!telemetry) return;
    const emitError = (input: {
      message: string;
      stack?: string;
      severity?: string;
      metadata?: Record<string, unknown>;
    }) => {
      if (authLoading || !isAuthenticated) {
        return;
      }

      const fingerprint = fingerprintError([routeKey, input.message, input.stack]);
      const now = Date.now();
      const lastSeen = dedupeMapRef.current.get(fingerprint) ?? 0;
      if (now - lastSeen < 10_000) {
        return;
      }
      dedupeMapRef.current.set(fingerprint, now);

      void ingestClientError({
        fingerprint,
        message: input.message,
        stack: input.stack,
        routeKey,
        source: "browser",
        severity: input.severity ?? "error",
        restaurantId,
        metadata: input.metadata,
      }).catch(() => undefined);
    };

    const onError = (event: ErrorEvent) => {
      const message = extractMessage(event.error ?? event.message);
      emitError({
        message,
        stack: sanitizeStack((event.error as Error | undefined)?.stack),
        metadata: {
          filename: event.filename,
          lineno: event.lineno,
          colno: event.colno,
        },
      });
    };

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const message = extractMessage(reason);
      emitError({
        message,
        stack: sanitizeStack(reason instanceof Error ? reason.stack : undefined),
        metadata: {
          rejectionType: typeof reason,
        },
      });
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);

    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
    };
  }, [authLoading, ingestClientError, isAuthenticated, restaurantId, routeKey, telemetry]);

  return null;
}

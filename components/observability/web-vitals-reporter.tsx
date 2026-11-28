"use client";

import { useMemo, useRef } from "react";
import { useConvexAuth, useMutation } from "convex/react";
import { usePathname } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";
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

function toMetricName(metricName: string): "lcp" | "inp" | "cls" | "fcp" | "ttfb" | null {
  switch (metricName.toUpperCase()) {
    case "LCP":
      return "lcp";
    case "INP":
      return "inp";
    case "CLS":
      return "cls";
    case "FCP":
      return "fcp";
    case "TTFB":
      return "ttfb";
    default:
      return null;
  }
}

export function WebVitalsReporter() {
  const pathname = usePathname();
  const { telemetry } = useServices();
  if (!telemetry) return null;

  // Don't render on operational routes — useReportWebVitals internally sets up
  // web-vitals metric observers that leak ~360 visibilitychange/pageshow
  // listeners per service shift via new closures on long-lived sessions.
  // The guard must be here
  // (not inside the callback) because the hook itself creates the observers.
  const isOperationalRoute =
    pathname?.startsWith("/dashboard") || pathname?.startsWith("/admin");

  // Exception: the POS register had NO production signal at all after the
  // blanket dashboard exclusion (last vitals row: 2 Mar 2026). Re-enable a
  // deliberately narrow reporter there: INP only, throttled to one report per
  // metric value per 5 minutes, so observer churn stays negligible.
  const isRegisterRoute = pathname?.startsWith("/dashboard/register");

  if (isOperationalRoute) {
    if (isRegisterRoute) {
      return <RegisterInpReporter pathname={pathname ?? null} />;
    }
    return null;
  }

  return <WebVitalsReporterInner pathname={pathname} />;
}

const REGISTER_VITALS_THROTTLE_MS = 5 * 60 * 1000;

function RegisterInpReporter({ pathname }: { pathname: string | null }) {
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const selectedRestaurantId = useRestaurantStore(
    (state) => state.selectedRestaurant?._id as RestaurantId | undefined
  );
  const ingestWebVital = useMutation(platformTechnicalApi.ingestWebVitalEvent);
  const lastSentAtRef = useRef(0);

  const routeKey = useMemo(() => normalizeRouteKey(pathname), [pathname]);

  useReportWebVitals((metric) => {
    if (authLoading || !isAuthenticated) {
      return;
    }
    if (toMetricName(metric.name) !== "inp") {
      return;
    }
    const now = Date.now();
    if (now - lastSentAtRef.current < REGISTER_VITALS_THROTTLE_MS) {
      return;
    }
    lastSentAtRef.current = now;

    void ingestWebVital({
      metric: "inp",
      value: Number(metric.value ?? 0),
      routeKey,
      source: "browser",
      restaurantId: selectedRestaurantId,
    }).catch(() => undefined);
  });

  return null;
}

function WebVitalsReporterInner({ pathname }: { pathname: string | null }) {
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const selectedRestaurantId = useRestaurantStore(
    (state) => state.selectedRestaurant?._id as RestaurantId | undefined
  );
  const ingestWebVital = useMutation(platformTechnicalApi.ingestWebVitalEvent);

  const routeKey = useMemo(() => normalizeRouteKey(pathname), [pathname]);
  const restaurantId = useMemo(
    () => resolveRestaurantId(pathname, selectedRestaurantId),
    [pathname, selectedRestaurantId]
  );

  useReportWebVitals((metric) => {
    if (authLoading || !isAuthenticated) {
      return;
    }

    const normalizedMetric = toMetricName(metric.name);
    if (!normalizedMetric) {
      return;
    }

    void ingestWebVital({
      metric: normalizedMetric,
      value: Number(metric.value ?? 0),
      routeKey,
      source: "browser",
      restaurantId,
    }).catch(() => undefined);
  });

  return null;
}

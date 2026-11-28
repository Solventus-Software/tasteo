"use client";

import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { DashboardShell } from "@/components/dashboard/dashboard-shell"
import { WebappThemeProvider } from "@/lib/context/webapp-theme-context"
import { RBACProvider } from "@/lib/rbac/rbac-context"
import { RouteGuard } from "@/components/rbac/route-guard"
import { PlanGate } from "@/components/plan/plan-gate"
import { useUserRole } from "@/lib/hooks/use-user-role"
import { ClientWrapper } from "@/components/client-wrapper"
import { WebVitalsReporter } from "@/components/observability/web-vitals-reporter"
import { ClientErrorReporter } from "@/components/observability/client-error-reporter"

const KIOSK_STORAGE_KEY = "tasteo:kiosk";

/**
 * Kiosk mode for dedicated POS terminals: mounts the register WITHOUT the
 * DashboardShell (sidebar, notifications dropdown, command palette and their
 * Convex subscriptions + framer-motion). Opt-in only, so default behavior is
 * unchanged: enable with ?kiosk=1 (persisted) on the register, disable with
 * ?kiosk=0.
 */
function useKioskMode(): boolean {
  const pathname = usePathname();
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    // Read the flag from the URL directly (avoids a useSearchParams Suspense
    // boundary requirement in the layout).
    try {
      const kioskParam = new URLSearchParams(window.location.search).get("kiosk");
      if (kioskParam === "1") {
        window.localStorage.setItem(KIOSK_STORAGE_KEY, "1");
      } else if (kioskParam === "0") {
        window.localStorage.removeItem(KIOSK_STORAGE_KEY);
      }
      setEnabled(window.localStorage.getItem(KIOSK_STORAGE_KEY) === "1");
    } catch {
      setEnabled(false);
    }
  }, [pathname]);

  return enabled && pathname === "/dashboard/register";
}

function DashboardContent({ children }: { children: React.ReactNode }) {
  const { role, permissions, isLoading } = useUserRole();
  const kioskMode = useKioskMode();

  return (
    <RBACProvider role={role} permissions={permissions} isLoading={isLoading}>
      <RouteGuard>
        <WebVitalsReporter />
        <ClientErrorReporter />
        {kioskMode ? (
          // display:contents keeps the wrapper layout-neutral; it exists so the
          // layout children render as a single keyed slot (avoids React list-key
          // warnings for Next's children array in dev).
          <div key="kiosk-content" style={{ display: "contents" }}>
            <PlanGate>{children}</PlanGate>
          </div>
        ) : (
          <DashboardShell>
            <PlanGate>{children}</PlanGate>
          </DashboardShell>
        )}
      </RouteGuard>
    </RBACProvider>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <WebappThemeProvider>
      <ClientWrapper>
        <DashboardContent>{children}</DashboardContent>
      </ClientWrapper>
    </WebappThemeProvider>
  )
}

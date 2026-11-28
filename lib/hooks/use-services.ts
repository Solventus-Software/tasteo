import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';

/**
 * Optional services of this installation. Until they load, everything counts
 * as on, so nothing unlocks or disappears by accident; check `isLoading`
 * before redirecting.
 */
export function useServices() {
  const data = useQuery(api.services.status);
  return {
    email: data?.email ?? true,
    onlinePayments: data?.onlinePayments ?? true,
    subscriptions: data?.subscriptions ?? true,
    // Telemetry waits until the installation says it is on.
    telemetry: data?.telemetry ?? false,
    freeTier: data?.freeTier ?? 'none',
    /** Invoices can be issued; hidden until the installation says so. */
    invoicing: data?.invoicing ?? false,
    /** New restaurants must pick a plan before using the dashboard. */
    requiresPlan: (data?.subscriptions ?? true) && (data?.freeTier ?? 'none') === 'none',
    isLoading: data === undefined,
  };
}

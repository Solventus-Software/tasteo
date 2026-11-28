'use client';

import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { useConvexAuth } from 'convex/react';
import { usePlanAccess } from '@/lib/hooks/use-plan-access';

/**
 * Custom hook to fetch real-time statistics for the dashboard sidebar
 * Provides data for:
 * - Takeaway orders count (for Pedidos badge)
 * - POS live status (always "LIVE")
 */
export function useSidebarStats(restaurantId: string) {
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();

  // Order counts need ordering, which the free menu tier does not include.
  const ordering = usePlanAccess(restaurantId || undefined).has('ordering');
  const queriesEnabled = !!restaurantId && isAuthenticated && ordering;

  // Get order stats using Convex
  const orderStats = useQuery(
    api.orders.getStats,
    queriesEnabled
      ? { restaurantId: restaurantId as Id<'restaurants'> }
      : 'skip'
  );

  const isLoading = authLoading || (orderStats === undefined && queriesEnabled);

  // Calculate the data for sidebar badges with fallback values
  const sidebarData = {
    // POS is always live when connected
    posBadge: "LIVE",

    // Active orders count (pending + preparing + ready) with fallback
    pedidosBadge: orderStats
      ? (orderStats.pendingOrders + orderStats.preparingOrders + orderStats.readyOrders)
      : (isLoading ? "..." : 0),

    // No badge for Mesas (Tables) tab
    mesasBadge: undefined,
  };

  return {
    sidebarData,
    isLoading,
    hasError: false, // Convex throws errors, doesn't return them
    errors: {
      orders: null,
    },
    orderStats,
  };
}

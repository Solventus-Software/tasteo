'use client';

import { useLocale } from 'next-intl';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { useConvexAuth } from 'convex/react';
import {
  useDashboardStatsConvex,
  useRevenueDataConvex,
  usePopularItemsConvex,
  useRecentOrdersConvex,
  useHourlyAnalyticsConvex,
} from './use-analytics';
import { useQueryCompletionTelemetry } from './use-query-completion-telemetry';

export interface DashboardPageOptions {
  period?: 'week' | 'month';
  includeHourly?: boolean;
  includeNotifications?: boolean;
  startDate?: Date;
  endDate?: Date;
}

// Combined hook for all dashboard page data with optimized caching
export function useDashboardPageData(restaurantId: string, options: DashboardPageOptions = {}) {
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const {
    period = 'week',
    includeHourly = false,
    includeNotifications = true
  } = options;
  const locale = useLocale();

  // Check if queries should be enabled (user signed in AND restaurantId present)
  const queriesEnabled = !!restaurantId && isAuthenticated;

  // Core dashboard stats - always included
  const { stats: dashboardStats, isLoading: loadingStats } = useDashboardStatsConvex(
    queriesEnabled ? restaurantId : undefined,
    {
      startDate: options.startDate?.getTime(),
      endDate: options.endDate?.getTime(),
    }
  );
  useQueryCompletionTelemetry({
    queryKey: 'analytics.getDashboardStats',
    isLoading: loadingStats,
    restaurantId,
    enabled: queriesEnabled,
  });

  // Revenue data for charts - always included
  const { revenueData: revenueDataPoints, isLoading: loadingRevenue } = useRevenueDataConvex(
    queriesEnabled ? restaurantId : undefined,
    { period, locale }
  );
  useQueryCompletionTelemetry({
    queryKey: 'analytics.getRevenueData',
    isLoading: loadingRevenue,
    restaurantId,
    enabled: queriesEnabled,
  });

  // Popular items - always included
  const { popularItems: popularItemsList, isLoading: loadingPopular } = usePopularItemsConvex(
    queriesEnabled ? restaurantId : undefined,
    { limit: 5, period }
  );
  useQueryCompletionTelemetry({
    queryKey: 'analytics.getPopularItems',
    isLoading: loadingPopular,
    restaurantId,
    enabled: queriesEnabled,
  });

  // Recent orders - always included
  const { recentOrders: recentOrdersList, isLoading: loadingRecent } = useRecentOrdersConvex(
    queriesEnabled ? restaurantId : undefined,
    10
  );
  useQueryCompletionTelemetry({
    queryKey: 'analytics.getRecentOrders',
    isLoading: loadingRecent,
    restaurantId,
    enabled: queriesEnabled,
  });

  // Notifications - conditionally included
  const notificationsData = useQuery(
    api.notifications.getAll,
    queriesEnabled && includeNotifications
      ? {
          restaurantId: restaurantId as Id<'restaurants'>,
          limit: 50,
          offset: 0,
          unreadOnly: false,
        }
      : 'skip'
  );
  useQueryCompletionTelemetry({
    queryKey: 'notifications.getAll',
    isLoading: includeNotifications && notificationsData === undefined && queriesEnabled,
    restaurantId,
    enabled: queriesEnabled && includeNotifications,
  });

  // Hourly analytics - conditionally included
  const { hourlyData, isLoading: loadingHourly } = useHourlyAnalyticsConvex(
    queriesEnabled && includeHourly ? restaurantId : undefined,
    { period }
  );
  useQueryCompletionTelemetry({
    queryKey: 'analytics.getHourlyAnalytics',
    isLoading: loadingHourly,
    restaurantId,
    enabled: queriesEnabled && includeHourly,
  });

  // Compute loading states
  const isLoadingNotifications = includeNotifications && notificationsData === undefined && queriesEnabled;
  const isLoading = authLoading || loadingStats || loadingRevenue || loadingPopular || loadingRecent;
  const isLoadingStats = loadingStats;
  const isLoadingRevenue = loadingRevenue;
  const isLoadingPopularItems = loadingPopular;
  const isLoadingRecentOrders = loadingRecent;
  const isLoadingHourly = loadingHourly;

  // Extract notification data with proper fallbacks
  const notificationsList = notificationsData?.notifications ?? [];
  const unreadCountValue = notificationsData?.unreadCount ?? 0;

  // Compute error states - Convex throws errors, doesn't return them
  const error = null;

  // Refetch functions - Convex queries are reactive, no manual refetch needed
  const refetch = () => {};
  const refetchStats = () => {};
  const refetchRevenue = () => {};
  const refetchPopularItems = () => {};
  const refetchRecentOrders = () => {};
  const refetchNotifications = () => {};
  const refetchUnreadCount = () => {};
  const refetchHourly = () => {};

  return {
    // Data - maintaining same interface as original useDashboard hook
    stats: dashboardStats,
    revenueData: revenueDataPoints,
    popularItems: popularItemsList,
    recentOrders: recentOrdersList,
    notifications: notificationsList,
    unreadCount: unreadCountValue,
    hourlyData: includeHourly ? hourlyData : undefined,

    // Loading states - maintaining same interface
    isLoading,
    isLoadingStats,
    isLoadingRevenue,
    isLoadingPopularItems,
    isLoadingRecentOrders,
    isLoadingNotifications,
    isLoadingHourly,

    // Error states - maintaining same interface
    error,

    // Refetch functions - maintaining same interface (no-ops for Convex)
    refetch,
    refetchStats,
    refetchRevenue,
    refetchPopularItems,
    refetchRecentOrders,
    refetchNotifications,
    refetchUnreadCount,
    refetchHourly,

    // Performance metrics for debugging
    _performance: {
      totalQueries: 4 + (includeNotifications ? 1 : 0) + (includeHourly ? 1 : 0),
      completedQueries: [
        dashboardStats !== undefined ? 1 : 0,
        revenueDataPoints.length > 0 || !loadingRevenue ? 1 : 0,
        popularItemsList.length > 0 || !loadingPopular ? 1 : 0,
        recentOrdersList.length > 0 || !loadingRecent ? 1 : 0,
        ...(includeNotifications ? [notificationsData !== undefined ? 1 : 0] : []),
        ...(includeHourly ? [hourlyData.length > 0 || !loadingHourly ? 1 : 0] : []),
      ].reduce((a, b) => a + b, 0),
      errorQueries: 0, // Convex throws errors instead of returning them
    }
  };
}

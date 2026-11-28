'use client';

import {
  useDashboardStatsConvex,
  useRevenueDataConvex,
  usePopularItemsConvex,
  useRecentOrdersConvex,
  useHourlyAnalyticsConvex,
  useProductAnalyticsConvex,
  useDayOfWeekAnalyticsConvex,
} from './use-analytics';
import { useQueryCompletionTelemetry } from './use-query-completion-telemetry';

// Get comprehensive dashboard statistics
function useDashboardStats(restaurantId: string, options?: {
  startDate?: Date;
  endDate?: Date;
}) {
  const result = useDashboardStatsConvex(restaurantId, {
    startDate: options?.startDate?.getTime(),
    endDate: options?.endDate?.getTime(),
  });
  useQueryCompletionTelemetry({
    queryKey: 'analytics.getDashboardStats',
    isLoading: result.isLoading,
    restaurantId,
    enabled: !!restaurantId,
  });

  return {
    stats: result.stats,
    isLoading: result.isLoading,
    error: result.error,
    refetch: () => {}, // Convex queries are reactive, no manual refetch needed
  };
}

// Get revenue data for charts
function useRevenueData(restaurantId: string, options?: {
  period?: 'week' | 'month';
  startDate?: Date;
  endDate?: Date;
  locale?: string;
}) {
  const result = useRevenueDataConvex(restaurantId, {
    period: options?.period,
    startDate: options?.startDate?.getTime(),
    endDate: options?.endDate?.getTime(),
    locale: options?.locale,
  });
  useQueryCompletionTelemetry({
    queryKey: 'analytics.getRevenueData',
    isLoading: result.isLoading,
    restaurantId,
    enabled: !!restaurantId,
  });

  return {
    revenueData: result.revenueData,
    isLoading: result.isLoading,
    error: result.error,
    refetch: () => {},
  };
}

// Get popular items
function usePopularItems(restaurantId: string, options?: {
  limit?: number;
  period?: 'week' | 'month';
  startDate?: Date;
  endDate?: Date;
}) {
  const result = usePopularItemsConvex(restaurantId, {
    limit: options?.limit || 5,
    period: options?.period,
    startDate: options?.startDate?.getTime(),
    endDate: options?.endDate?.getTime(),
  });
  useQueryCompletionTelemetry({
    queryKey: 'analytics.getPopularItems',
    isLoading: result.isLoading,
    restaurantId,
    enabled: !!restaurantId,
  });

  return {
    popularItems: result.popularItems,
    isLoading: result.isLoading,
    error: result.error,
    refetch: () => {},
  };
}

// Get recent orders
function useRecentOrders(restaurantId: string, limit: number = 10) {
  const result = useRecentOrdersConvex(restaurantId, limit);
  useQueryCompletionTelemetry({
    queryKey: 'analytics.getRecentOrders',
    isLoading: result.isLoading,
    restaurantId,
    enabled: !!restaurantId,
  });

  return {
    recentOrders: result.recentOrders,
    isLoading: result.isLoading,
    error: result.error,
    refetch: () => {},
  };
}

// Get hourly analytics
function useHourlyAnalytics(restaurantId: string, options?: {
  period?: 'week' | 'month';
  startDate?: Date;
  endDate?: Date;
}) {
  const result = useHourlyAnalyticsConvex(restaurantId, {
    period: options?.period,
    startDate: options?.startDate?.getTime(),
    endDate: options?.endDate?.getTime(),
  });
  useQueryCompletionTelemetry({
    queryKey: 'analytics.getHourlyAnalytics',
    isLoading: result.isLoading,
    restaurantId,
    enabled: !!restaurantId,
  });

  return {
    hourlyData: result.hourlyData,
    isLoading: result.isLoading,
    error: result.error,
    refetch: () => {},
  };
}

// Get product analytics
export function useProductAnalytics(restaurantId: string, options?: {
  period?: 'week' | 'month';
  startDate?: Date;
  endDate?: Date;
}) {
  const result = useProductAnalyticsConvex(restaurantId, {
    period: options?.period,
    startDate: options?.startDate?.getTime(),
    endDate: options?.endDate?.getTime(),
  });
  useQueryCompletionTelemetry({
    queryKey: 'analytics.getProductAnalytics',
    isLoading: result.isLoading,
    restaurantId,
    enabled: !!restaurantId,
  });

  return {
    productAnalytics: result.productAnalytics,
    isLoading: result.isLoading,
    error: result.error,
    refetch: () => {},
  };
}

// Get day-of-week analytics
export function useDayOfWeekAnalytics(restaurantId: string, options?: {
  period?: 'week' | 'month';
  startDate?: Date;
  endDate?: Date;
  locale?: string;
}) {
  const result = useDayOfWeekAnalyticsConvex(restaurantId, {
    period: options?.period,
    startDate: options?.startDate?.getTime(),
    endDate: options?.endDate?.getTime(),
    locale: options?.locale,
  });
  useQueryCompletionTelemetry({
    queryKey: 'analytics.getDayOfWeekAnalytics',
    isLoading: result.isLoading,
    restaurantId,
    enabled: !!restaurantId,
  });

  return {
    dayOfWeekData: result.dayOfWeekData,
    isLoading: result.isLoading,
    error: result.error,
    refetch: () => {},
  };
}

// Combined hook for all dashboard data
export function useDashboard(restaurantId: string, options?: {
  period?: 'week' | 'month';
  startDate?: Date;
  endDate?: Date;
  includeHourly?: boolean;
  locale?: string;
}) {
  const dashboardStats = useDashboardStats(restaurantId, {
    startDate: options?.startDate,
    endDate: options?.endDate,
  });
  const revenueData = useRevenueData(restaurantId, {
    period: options?.period,
    startDate: options?.startDate,
    endDate: options?.endDate,
    locale: options?.locale,
  });
  const popularItems = usePopularItems(restaurantId, {
    period: options?.period,
    startDate: options?.startDate,
    endDate: options?.endDate,
  });
  const recentOrders = useRecentOrders(restaurantId);
  const hourlyAnalytics = useHourlyAnalytics(restaurantId, {
    period: options?.period,
    startDate: options?.startDate,
    endDate: options?.endDate,
  });

  return {
    // Data
    stats: dashboardStats.stats,
    revenueData: revenueData.revenueData,
    popularItems: popularItems.popularItems,
    recentOrders: recentOrders.recentOrders,
    hourlyData: options?.includeHourly ? hourlyAnalytics.hourlyData : undefined,

    // Loading states
    isLoading: dashboardStats.isLoading || revenueData.isLoading ||
               popularItems.isLoading || recentOrders.isLoading ||
               (options?.includeHourly && hourlyAnalytics.isLoading),
    isLoadingStats: dashboardStats.isLoading,
    isLoadingRevenue: revenueData.isLoading,
    isLoadingPopularItems: popularItems.isLoading,
    isLoadingRecentOrders: recentOrders.isLoading,
    isLoadingHourly: hourlyAnalytics.isLoading,

    // Error states
    error: dashboardStats.error || revenueData.error ||
           popularItems.error || recentOrders.error ||
           (options?.includeHourly && hourlyAnalytics.error),

    // Refetch functions (Convex queries are reactive, these are no-ops for compatibility)
    refetch: () => {},
    refetchStats: () => {},
    refetchRevenue: () => {},
    refetchPopularItems: () => {},
    refetchRecentOrders: () => {},
    refetchHourly: () => {},
  };
}

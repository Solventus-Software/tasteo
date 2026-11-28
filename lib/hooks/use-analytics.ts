'use client';

import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';

// =============================================================================
// TYPES
// =============================================================================

export interface DashboardStats {
  todayRevenue: number;
  yesterdayRevenue: number;
  revenueChange: number;
  totalActiveOrders: number;
  preparingOrders: number;
  readyOrders: number;
  acceptedOrders: number;
  pendingOrders: number;
  totalTables: number;
  occupiedTables: number;
  occupancyRate: number;
  todayOrdersCount: number;
  yesterdayOrdersCount: number;
}

export interface RevenueDataPoint {
  name: string;
  revenue: number;
  orders: number;
}

export interface PopularItem {
  id: string;
  name: string;
  sales: number;
  revenue: number;
}

export interface RecentOrder {
  id: string;
  code: string;
  customer: string;
  items: string;
  status: string;
  time: string;
  total: number;
}

export interface HourlyDataPoint {
  hour: string;
  orders: number;
}

export interface ProductAnalytics {
  id: string;
  name: string;
  category: string | null;
  quantitySold: number;
  revenue: number;
  avgPrice: number;
  orderCount: number;
  revenuePercentage: number;
}

export interface DayOfWeekAnalytics {
  day: string;
  dayFull: string;
  revenue: number;
  orders: number;
}

// =============================================================================
// QUERY HOOKS
// =============================================================================

/**
 * Get comprehensive dashboard statistics.
 */
export function useDashboardStatsConvex(
  restaurantId: string | undefined,
  options?: {
    startDate?: number;
    endDate?: number;
  }
) {
  const data = useQuery(
    api.analytics.getDashboardStats,
    restaurantId
      ? {
          restaurantId: restaurantId as Id<'restaurants'>,
          startDate: options?.startDate,
          endDate: options?.endDate,
        }
      : 'skip'
  );

  return {
    stats: data ?? null,
    isLoading: data === undefined && !!restaurantId,
    error: null,
  };
}

/**
 * Get revenue data for charts.
 */
export function useRevenueDataConvex(
  restaurantId: string | undefined,
  options?: {
    period?: 'week' | 'month';
    startDate?: number;
    endDate?: number;
    locale?: string;
  }
) {
  const data = useQuery(
    api.analytics.getRevenueData,
    restaurantId
      ? {
          restaurantId: restaurantId as Id<'restaurants'>,
          period: options?.period,
          startDate: options?.startDate,
          endDate: options?.endDate,
          locale: options?.locale,
        }
      : 'skip'
  );

  return {
    revenueData: data?.data ?? [],
    isLoading: data === undefined && !!restaurantId,
    error: null,
  };
}

/**
 * Get popular items by sales quantity.
 */
export function usePopularItemsConvex(
  restaurantId: string | undefined,
  options?: {
    limit?: number;
    period?: 'week' | 'month';
    startDate?: number;
    endDate?: number;
  }
) {
  const data = useQuery(
    api.analytics.getPopularItems,
    restaurantId
      ? {
          restaurantId: restaurantId as Id<'restaurants'>,
          limit: options?.limit,
          period: options?.period,
          startDate: options?.startDate,
          endDate: options?.endDate,
        }
      : 'skip'
  );

  return {
    popularItems: data?.items ?? [],
    isLoading: data === undefined && !!restaurantId,
    error: null,
  };
}

/**
 * Get recent orders with time ago formatting.
 */
export function useRecentOrdersConvex(
  restaurantId: string | undefined,
  limit?: number
) {
  const data = useQuery(
    api.analytics.getRecentOrders,
    restaurantId
      ? {
          restaurantId: restaurantId as Id<'restaurants'>,
          limit,
        }
      : 'skip'
  );

  return {
    recentOrders: data ?? [],
    isLoading: data === undefined && !!restaurantId,
    error: null,
  };
}

/**
 * Get hourly order distribution.
 */
export function useHourlyAnalyticsConvex(
  restaurantId: string | undefined,
  options?: {
    period?: 'week' | 'month';
    startDate?: number;
    endDate?: number;
  }
) {
  const data = useQuery(
    api.analytics.getHourlyAnalytics,
    restaurantId
      ? {
          restaurantId: restaurantId as Id<'restaurants'>,
          period: options?.period,
          startDate: options?.startDate,
          endDate: options?.endDate,
        }
      : 'skip'
  );

  return {
    hourlyData: data ?? [],
    isLoading: data === undefined && !!restaurantId,
    error: null,
  };
}

/**
 * Get detailed product analytics.
 */
export function useProductAnalyticsConvex(
  restaurantId: string | undefined,
  options?: {
    period?: 'week' | 'month';
    startDate?: number;
    endDate?: number;
  }
) {
  const data = useQuery(
    api.analytics.getProductAnalytics,
    restaurantId
      ? {
          restaurantId: restaurantId as Id<'restaurants'>,
          period: options?.period,
          startDate: options?.startDate,
          endDate: options?.endDate,
        }
      : 'skip'
  );

  return {
    productAnalytics: data ?? [],
    isLoading: data === undefined && !!restaurantId,
    error: null,
  };
}

/**
 * Get day-of-week analytics.
 */
export function useDayOfWeekAnalyticsConvex(
  restaurantId: string | undefined,
  options?: {
    period?: 'week' | 'month';
    startDate?: number;
    endDate?: number;
    locale?: string;
  }
) {
  const data = useQuery(
    api.analytics.getDayOfWeekAnalytics,
    restaurantId
      ? {
          restaurantId: restaurantId as Id<'restaurants'>,
          period: options?.period,
          startDate: options?.startDate,
          endDate: options?.endDate,
          locale: options?.locale,
        }
      : 'skip'
  );

  return {
    dayOfWeekData: data ?? [],
    isLoading: data === undefined && !!restaurantId,
    error: null,
  };
}

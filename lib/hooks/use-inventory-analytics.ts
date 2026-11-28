/**
 * React hooks for inventory analytics data fetching
 *
 * This module provides hooks that wrap the Convex inventoryAnalytics queries
 * for use in React components. Part of Phase 7 of the inventory system.
 *
 * Features:
 * - Inventory valuation (total value and by category)
 * - Pour cost analysis for menu items
 * - Top cost items ranking
 * - Stock turnover metrics
 * - Low margin item identification
 *
 * All hooks follow the established patterns in the codebase:
 * - Query hooks return { data, isLoading, error }
 */

import { useQuery } from "convex/react";
import { useConvexAuth } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";

// =============================================================================
// Types
// =============================================================================

/**
 * Category valuation breakdown
 */
export interface CategoryValuation {
  category: string;
  totalValue: number;
  ingredientCount: number;
  percentOfTotal: number;
}

/**
 * Inventory valuation result
 */
export interface InventoryValuation {
  totalValue: number;
  ingredientCount: number;
  categories: CategoryValuation[];
}

/**
 * Pour cost analysis for a menu item
 */
export interface PourCostItem {
  itemId: string;
  itemName: string;
  itemPrice: number;
  recipeCost: number;
  pourCostPercent: number;
  profitMargin: number;
  categoryName: string | null;
}

/**
 * Top cost ingredient
 */
export interface TopCostItem {
  ingredientId: string;
  ingredientName: string;
  category: string;
  baseUnit: string;
  currentStock: number;
  costPerUnit: number;
  inventoryValue: number;
}

/**
 * Low margin item
 */
export interface LowMarginItem {
  itemId: string;
  itemName: string;
  categoryName: string | null;
  price: number;
  cost: number;
  margin: number;
  marginPercent: number;
}

// =============================================================================
// Query Hooks
// =============================================================================

/**
 * Get inventory valuation: total value and breakdown by category.
 *
 * @param restaurantId - The restaurant ID
 * @returns { valuation, isLoading }
 *
 * @example
 * ```tsx
 * const { valuation, isLoading } = useInventoryValuation(restaurantId);
 * console.log(`Total value: ${valuation.totalValue}`);
 * ```
 */
export function useInventoryValuation(restaurantId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.inventoryAnalytics.getInventoryValuation,
    isAuthenticated && restaurantId
      ? { restaurantId: restaurantId as Id<"restaurants"> }
      : "skip"
  );

  return {
    valuation: data ?? { totalValue: 0, ingredientCount: 0, categories: [] },
    isLoading: data === undefined && !!restaurantId && isAuthenticated,
  };
}

/**
 * Get pour cost analysis for menu items with recipes.
 *
 * @param restaurantId - The restaurant ID
 * @param categoryId - Optional category filter
 * @param sortBy - Sort field: "pourCost" | "margin" | "name"
 * @returns { items, isLoading }
 *
 * @example
 * ```tsx
 * const { items, isLoading } = usePourCostAnalysis(restaurantId);
 * ```
 */
export function usePourCostAnalysis(
  restaurantId: string | undefined,
  options?: {
    categoryId?: string;
    sortBy?: "pourCost" | "margin" | "name";
  }
) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.inventoryAnalytics.getPourCostAnalysis,
    isAuthenticated && restaurantId
      ? {
          restaurantId: restaurantId as Id<"restaurants">,
          categoryId: options?.categoryId
            ? (options.categoryId as Id<"categories">)
            : undefined,
          sortBy: options?.sortBy,
        }
      : "skip"
  );

  return {
    items: (data ?? []) as PourCostItem[],
    isLoading: data === undefined && !!restaurantId && isAuthenticated,
  };
}

/**
 * Get top cost items: highest value ingredients by inventory value.
 *
 * @param restaurantId - The restaurant ID
 * @param limit - Maximum number of items to return (default: 10)
 * @returns { items, isLoading }
 *
 * @example
 * ```tsx
 * const { items, isLoading } = useTopCostItems(restaurantId, 5);
 * ```
 */
export function useTopCostItems(
  restaurantId: string | undefined,
  limit?: number
) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.inventoryAnalytics.getTopCostItems,
    isAuthenticated && restaurantId
      ? {
          restaurantId: restaurantId as Id<"restaurants">,
          limit,
        }
      : "skip"
  );

  return {
    items: (data ?? []) as TopCostItem[],
    isLoading: data === undefined && !!restaurantId && isAuthenticated,
  };
}

/**
 * Get low margin items: items below margin threshold.
 *
 * @param restaurantId - The restaurant ID
 * @param marginThreshold - Minimum acceptable margin percentage (default: 30%)
 * @returns { items, isLoading }
 *
 * @example
 * ```tsx
 * const { items, isLoading } = useLowMarginItems(restaurantId, 25);
 * ```
 */
export function useLowMarginItems(
  restaurantId: string | undefined,
  marginThreshold?: number
) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.inventoryAnalytics.getLowMarginItems,
    isAuthenticated && restaurantId
      ? {
          restaurantId: restaurantId as Id<"restaurants">,
          marginThreshold,
        }
      : "skip"
  );

  return {
    items: (data ?? []) as LowMarginItem[],
    isLoading: data === undefined && !!restaurantId && isAuthenticated,
  };
}

// =============================================================================
// Additional Types for Reports Page
// =============================================================================

/**
 * Stock turnover data for an ingredient
 */
export interface StockTurnoverItem {
  ingredientId: string;
  ingredientName: string;
  category: string;
  currentStock: number;
  baseUnit: string;
  totalUsage: number;
  averageStock: number;
  turnoverRate: number;
  daysOfSupply: number;
}

/**
 * Cost trend data point
 */
export interface CostTrendPoint {
  date: string;
  timestamp: number;
  averageCost: number;
  ingredientCount: number;
  totalChanges: number;
  increasedCount: number;
  decreasedCount: number;
}

/**
 * Waste report item
 */
export interface WasteReportItem {
  ingredientId: string;
  ingredientName: string;
  category: string;
  baseUnit: string;
  totalWasteQuantity: number;
  totalWasteCost: number;
  wasteIncidents: number;
}

/**
 * Waste report result
 */
export interface WasteReport {
  totalWasteQuantity: number;
  totalWasteCost: number;
  wasteIncidents: number;
  byIngredient: WasteReportItem[];
  periodStart: number;
  periodEnd: number;
}

/**
 * Get cost trends over time.
 *
 * @param restaurantId - The restaurant ID
 * @param startDate - Start of analysis period (Unix timestamp)
 * @param endDate - End of analysis period (Unix timestamp)
 * @returns { trends, isLoading }
 *
 * @example
 * ```tsx
 * const { trends, isLoading } = useCostTrends(restaurantId, startDate, endDate);
 * ```
 */
export function useCostTrends(
  restaurantId: string | undefined,
  startDate?: number,
  endDate?: number
) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.inventoryAnalytics.getCostTrends,
    isAuthenticated && restaurantId
      ? {
          restaurantId: restaurantId as Id<"restaurants">,
          startDate,
          endDate,
        }
      : "skip"
  );

  return {
    trends: (data ?? []) as CostTrendPoint[],
    isLoading: data === undefined && !!restaurantId && isAuthenticated,
  };
}

/**
 * Get waste report for a period.
 *
 * @param restaurantId - The restaurant ID
 * @param startDate - Start of analysis period (Unix timestamp)
 * @param endDate - End of analysis period (Unix timestamp)
 * @returns { report, isLoading }
 *
 * @example
 * ```tsx
 * const { report, isLoading } = useWasteReport(restaurantId, startDate, endDate);
 * ```
 */
export function useWasteReport(
  restaurantId: string | undefined,
  startDate?: number,
  endDate?: number
) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.inventoryAnalytics.getWasteReport,
    isAuthenticated && restaurantId
      ? {
          restaurantId: restaurantId as Id<"restaurants">,
          startDate,
          endDate,
        }
      : "skip"
  );

  const defaultReport: WasteReport = {
    totalWasteQuantity: 0,
    totalWasteCost: 0,
    wasteIncidents: 0,
    byIngredient: [],
    periodStart: startDate ?? Date.now() - 30 * 24 * 60 * 60 * 1000,
    periodEnd: endDate ?? Date.now(),
  };

  return {
    report: (data ?? defaultReport) as WasteReport,
    isLoading: data === undefined && !!restaurantId && isAuthenticated,
  };
}

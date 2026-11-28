/**
 * Convex Inventory Analytics Queries
 *
 * This module provides analytics and reporting queries for the Tasteo inventory system.
 * Part of Phase 7 of the inventory management feature.
 *
 * Features:
 * - Inventory valuation (total value and by category)
 * - Pour cost analysis (cost metrics by item)
 * - Top cost items ranking
 * - Stock turnover rate calculations
 * - Cost trend analysis over time
 * - Waste/spoilage reporting by period
 * - Low margin item identification
 *
 * Security:
 * - All operations require authentication
 * - Access control enforced via the inventory permission
 * - Multi-tenant isolation via restaurant_id
 *
 * Notes:
 * - All monetary values are in cents for precision
 * - All timestamps are Unix milliseconds
 * - Uses restaurant timezone for accurate date grouping
 */

import { internalMutation, query } from "./lib/server";
import { internal } from "./_generated/api";
import { inventoryUsage } from "./lib/domain";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { requirePermission } from "./lib/permissions";
import {
  getDatePartsInTimezone,
  getValidTimezone,
} from "./lib/timezone";
import {
  getDashboardSummaryHandler,
  getTopCostItemsHandler,
} from "./lib/inventoryAnalyticsHandlers";
import { Id, Doc } from "./_generated/dataModel";

// =============================================================================
// Constants
// =============================================================================

/**
 * Default margin threshold percentage for low margin items
 */
const DEFAULT_MARGIN_THRESHOLD = 30;

/**
 * Default number of days for turnover calculation
 */
const DEFAULT_TURNOVER_DAYS = 30;

// =============================================================================
// Helper Types
// =============================================================================

type Ingredient = Doc<"ingredients">;
type CostHistory = Doc<"ingredient_cost_history">;
type Item = Doc<"items">;

/**
 * Category valuation breakdown
 */
interface CategoryValuation {
  category: string;
  totalValue: number;
  ingredientCount: number;
  percentOfTotal: number;
}

/**
 * Pour cost analysis for a menu item
 */
interface PourCostItem {
  itemId: Id<"items">;
  itemName: string;
  itemPrice: number;
  recipeCost: number;
  pourCostPercent: number;
  profitMargin: number;
  categoryName: string | null;
  hasRecipe: boolean;
  costPerUnit: number;
  marginPercent: number;
}

/**
 * Stock turnover data for an ingredient
 */
interface StockTurnoverItem {
  ingredientId: Id<"ingredients">;
  ingredientName: string;
  category: string;
  currentStock: number;
  baseUnit: string;
  totalUsage: number;
  averageStock: number;
  turnoverRate: number;
  daysOfSupply: number;
  unit: string;
  totalDeducted: number;
  totalReceived: number;
  netChange: number;
  daysOfStock: number | null;
}

/**
 * Cost trend data point
 */
interface CostTrendPoint {
  date: string;
  timestamp: number;
  averageCost: number;
  ingredientCount: number;
  totalChanges: number;
  increasedCount: number;
  decreasedCount: number;
  ingredientId?: Id<"ingredients">;
  ingredientName?: string;
  oldCost?: number;
  newCost?: number;
  changePercent?: number;
  changeReason?: string;
}

/**
 * Waste report item
 */
interface WasteReportItem {
  ingredientId: Id<"ingredients">;
  ingredientName: string;
  category: string;
  baseUnit: string;
  totalWasteQuantity: number;
  totalWasteCost: number;
  wasteIncidents: number;
  ingredientUnit?: string;
  wasteQuantity?: number;
  wasteValue?: number;
  adjustmentCount?: number;
  percentOfTotal?: number;
}

/**
 * Low margin item
 */
interface LowMarginItem {
  itemId: Id<"items">;
  itemName: string;
  categoryName: string | null;
  categoryId: Id<"categories"> | null;
  price: number;
  cost: number;
  calculatedCost: number;
  margin: number;
  marginPercent: number;
}

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Get date string in timezone for grouping (YYYY-MM-DD)
 */
function getDateKey(timestamp: number, timezone: string): string {
  const parts = getDatePartsInTimezone(timestamp, timezone);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

/**
 * Get week key for grouping (YYYY-Www)
 */
function getWeekKey(timestamp: number, timezone: string): string {
  const parts = getDatePartsInTimezone(timestamp, timezone);
  const date = new Date(parts.year, parts.month - 1, parts.day);
  const firstDayOfYear = new Date(date.getFullYear(), 0, 1);
  const daysSinceFirstDay = Math.floor((date.getTime() - firstDayOfYear.getTime()) / 86400000);
  const weekNumber = Math.ceil((daysSinceFirstDay + firstDayOfYear.getDay() + 1) / 7);
  return `${parts.year}-W${String(weekNumber).padStart(2, "0")}`;
}

/**
 * Get month key for grouping (YYYY-MM)
 */
function getMonthKey(timestamp: number, timezone: string): string {
  const parts = getDatePartsInTimezone(timestamp, timezone);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}`;
}

/**
 * Determine grouping type based on date range
 */
function getGroupingType(daysDiff: number): "day" | "week" | "month" {
  if (daysDiff <= 31) return "day";
  if (daysDiff <= 90) return "week";
  return "month";
}

/**
 * Get grouping key for a timestamp
 */
function getGroupingKey(
  timestamp: number,
  groupingType: "day" | "week" | "month",
  timezone: string
): string {
  switch (groupingType) {
    case "day":
      return getDateKey(timestamp, timezone);
    case "week":
      return getWeekKey(timestamp, timezone);
    case "month":
      return getMonthKey(timestamp, timezone);
  }
}

// =============================================================================
// QUERIES
// =============================================================================

/**
 * Get inventory valuation: total value and breakdown by category.
 *
 * Calculates the total value of inventory (current_stock * cost_per_unit)
 * and provides breakdown by ingredient category.
 *
 * @param restaurantId - The restaurant ID
 * @returns Total inventory value and category breakdown
 */
export const getInventoryValuation = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");

    // Get all active ingredients
    const ingredients = await ctx.db
      .query("ingredients")
      .withIndex("by_restaurant_and_active", (q) =>
        q.eq("restaurant_id", args.restaurantId).eq("is_active", true)
      )
      .collect();

    if (ingredients.length === 0) {
      return {
        totalValue: 0,
        ingredientCount: 0,
        categories: [],
        totalIngredients: 0,
        activeIngredients: 0,
        byCategory: [],
      };
    }

    // Calculate total value and category breakdown
    const categoryMap = new Map<string, { value: number; count: number }>();
    let totalValue = 0;
    let activeCount = 0;

    for (const ingredient of ingredients) {
      // Value = current_stock_quantity * current_cost_per_unit (both in base units)
      const value = Math.round(
        ingredient.current_stock_quantity * ingredient.current_cost_per_unit
      );
      totalValue += value;

      if (ingredient.is_active) {
        activeCount++;
      }

      // Aggregate by category
      const existing = categoryMap.get(ingredient.category);
      if (existing) {
        existing.value += value;
        existing.count += 1;
      } else {
        categoryMap.set(ingredient.category, { value, count: 1 });
      }
    }

    // Convert to array and calculate percentages
    const categories: CategoryValuation[] = Array.from(categoryMap.entries())
      .map(([category, data]) => ({
        category,
        totalValue: data.value,
        ingredientCount: data.count,
        percentOfTotal: totalValue > 0 ? Math.round((data.value / totalValue) * 10000) / 100 : 0,
      }))
      .sort((a, b) => b.totalValue - a.totalValue);

    // Also return byCategory format for compatibility
    const byCategory = categories.map((c) => ({
      category: c.category,
      value: c.totalValue,
      ingredientCount: c.ingredientCount,
      percentOfTotal: c.percentOfTotal,
    }));

    return {
      totalValue,
      ingredientCount: ingredients.length,
      categories,
      totalIngredients: ingredients.length,
      activeIngredients: activeCount,
      byCategory,
    };
  },
});

/**
 * Get pour cost analysis: cost metrics by item.
 *
 * For each menu item with a recipe, calculates:
 * - Recipe cost (total cost of ingredients)
 * - Pour cost percentage (cost / price * 100)
 * - Profit margin (price - cost)
 *
 * @param restaurantId - The restaurant ID
 * @param categoryId - Optional category filter
 * @param sortBy - Sort field: "pourCost" | "margin" | "name" (default: pourCost desc)
 * @returns Array of items with pour cost analysis
 */
export const getPourCostAnalysis = query({
  args: {
    restaurantId: v.id("restaurants"),
    categoryId: v.optional(v.id("categories")),
    sortBy: v.optional(v.union(
      v.literal("pourCost"),
      v.literal("margin"),
      v.literal("name")
    )),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");

    // Get all active recipes for the restaurant
    const recipes = await ctx.db
      .query("item_recipes")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .filter((q) => q.eq(q.field("is_active"), true))
      .collect();

    if (recipes.length === 0) {
      return [];
    }

    // Get items for these recipes
    const itemIds = recipes.map((r) => r.item_id);
    const itemsMap = new Map<string, Item | null>();
    for (const itemId of itemIds) {
      itemsMap.set(itemId, await ctx.db.get(itemId));
    }

    // Get categories for items
    const categoryIdsSet = new Set<Id<"categories">>();
    const itemsArray = Array.from(itemsMap.values());
    for (const item of itemsArray) {
      if (item && item.category_id) {
        categoryIdsSet.add(item.category_id);
      }
    }
    const categoryIds = Array.from(categoryIdsSet);

    const categoriesMap = new Map<string, Doc<"categories"> | null>();
    for (const categoryId of categoryIds) {
      categoriesMap.set(categoryId, await ctx.db.get(categoryId));
    }

    // Build pour cost analysis for each item
    const pourCostItems: PourCostItem[] = [];

    for (const recipe of recipes) {
      const item = itemsMap.get(recipe.item_id);
      if (!item || !item.is_available) continue;

      // Apply category filter if provided
      if (args.categoryId && item.category_id !== args.categoryId) continue;

      const category = item.category_id ? categoriesMap.get(item.category_id) : null;

      // Cost per unit (recipe may yield multiple portions)
      const costPerUnit = Math.round(recipe.total_cost / recipe.yield_quantity);

      // Pour cost is cost/price as percentage
      const pourCostPercent = item.price > 0
        ? Math.round((costPerUnit / item.price) * 10000) / 100
        : 0;

      // Profit margin in cents
      const profitMargin = item.price - costPerUnit;
      const marginPercent = item.price > 0
        ? Math.round((profitMargin / item.price) * 10000) / 100
        : 0;

      pourCostItems.push({
        itemId: item._id,
        itemName: item.name,
        itemPrice: item.price,
        recipeCost: costPerUnit,
        pourCostPercent,
        profitMargin,
        categoryName: category?.name ?? null,
        hasRecipe: true,
        costPerUnit,
        marginPercent,
      });
    }

    // Sort based on sortBy parameter
    const sortBy = args.sortBy ?? "pourCost";
    pourCostItems.sort((a, b) => {
      switch (sortBy) {
        case "pourCost":
          return b.pourCostPercent - a.pourCostPercent; // Highest pour cost first
        case "margin":
          return a.profitMargin - b.profitMargin; // Lowest margin first
        case "name":
          return a.itemName.localeCompare(b.itemName);
        default:
          return b.pourCostPercent - a.pourCostPercent;
      }
    });

    return pourCostItems;
  },
});

/**
 * Get top cost items: highest cost ingredients.
 *
 * Returns ingredients sorted by total inventory value (stock * cost).
 *
 * @param restaurantId - The restaurant ID
 * @param limit - Maximum number of items to return (default: 10)
 * @returns Array of top cost ingredients
 */
export const getTopCostItems = query({
  args: {
    restaurantId: v.id("restaurants"),
    limit: v.optional(v.number()),
  },
  handler: getTopCostItemsHandler,
});

/**
 * Get stock turnover rate by ingredient.
 *
 * Calculates turnover rate based on usage (order_deduction adjustments)
 * over a specified period. Turnover rate = total usage / average stock.
 *
 * @param restaurantId - The restaurant ID
 * @param days - Number of days to analyze (default: 30)
 * @param startDate - Optional start of period (timestamp)
 * @param endDate - Optional end of period (timestamp)
 * @returns Array of ingredients with turnover metrics
 */
export const getStockTurnover = query({
  args: {
    restaurantId: v.id("restaurants"),
    days: v.optional(v.number()),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");

    const days = args.days ?? DEFAULT_TURNOVER_DAYS;
    const endDate = args.endDate ?? Date.now();
    const startDate = args.startDate ?? endDate - days * 24 * 60 * 60 * 1000;
    const periodDays = Math.max(1, (endDate - startDate) / (24 * 60 * 60 * 1000));

    // Get all active ingredients
    const ingredients = await ctx.db
      .query("ingredients")
      .withIndex("by_restaurant_and_active", (q) =>
        q.eq("restaurant_id", args.restaurantId).eq("is_active", true)
      )
      .collect();

    if (ingredients.length === 0) {
      return [];
    }

    // Get order deduction adjustments in the period
    // Bounded by ingredients × days (spec step 9), never by the ledger.
    const restaurant = await ctx.db.get(args.restaurantId);
    const usageRows = await inventoryUsage.readDailyUsage(ctx, {
      restaurantId: args.restaurantId,
      startMs: startDate,
      endMs: endDate,
      timezone: restaurant?.timezone,
    });
    const usageMap = new Map<string, { totalDeducted: number; totalReceived: number }>();
    for (const [ingredientId, sums] of inventoryUsage.sumByIngredient(usageRows)) {
      usageMap.set(ingredientId, { totalDeducted: sums.deducted_quantity, totalReceived: sums.received_quantity });
    }

    // Calculate turnover for each ingredient
    const turnoverItems: StockTurnoverItem[] = ingredients.map((ingredient) => {
      const usage = usageMap.get(ingredient._id) ?? { totalDeducted: 0, totalReceived: 0 };
      const totalUsage = usage.totalDeducted;
      const totalDeducted = usage.totalDeducted;
      const totalReceived = usage.totalReceived;
      const netChange = totalReceived - totalDeducted;

      // For simplicity, use current stock as average (could be enhanced with historical data)
      const averageStock = ingredient.current_stock_quantity;

      // Turnover rate = total usage / average stock
      const turnoverRate = averageStock > 0
        ? Math.round((totalDeducted / averageStock) * 100) / 100
        : 0;

      // Days of supply = current stock / (total usage / days)
      const dailyUsage = totalUsage / periodDays;
      const daysOfSupply = dailyUsage > 0
        ? Math.round(ingredient.current_stock_quantity / dailyUsage)
        : Infinity;

      const daysOfStock = dailyUsage > 0
        ? Math.round(ingredient.current_stock_quantity / dailyUsage)
        : null;

      return {
        ingredientId: ingredient._id,
        ingredientName: ingredient.name,
        category: ingredient.category,
        currentStock: ingredient.current_stock_quantity,
        baseUnit: ingredient.base_unit,
        totalUsage,
        averageStock,
        turnoverRate,
        daysOfSupply: daysOfSupply === Infinity ? -1 : daysOfSupply,
        unit: ingredient.base_unit,
        totalDeducted,
        totalReceived,
        netChange,
        daysOfStock,
      };
    });

    // Sort by turnover rate descending (highest turnover first)
    turnoverItems.sort((a, b) => b.turnoverRate - a.turnoverRate);

    return turnoverItems;
  },
});

/**
 * Get cost trends: cost changes over time.
 *
 * Analyzes ingredient cost history to show trends in costs.
 * Groups data by day/week/month based on date range.
 *
 * @param restaurantId - The restaurant ID
 * @param startDate - Start of analysis period (Unix timestamp)
 * @param endDate - End of analysis period (Unix timestamp)
 * @param ingredientId - Optional specific ingredient
 * @returns Array of cost trend data points
 */
export const getCostTrends = query({
  args: {
    restaurantId: v.id("restaurants"),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
    ingredientId: v.optional(v.id("ingredients")),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");

    // Get restaurant timezone
    const restaurant = await ctx.db.get(args.restaurantId);
    const timezone = getValidTimezone(restaurant?.timezone);

    // Default to last 30 days (or 90 days for broader view)
    const endDate = args.endDate ?? Date.now();
    const startDate = args.startDate ?? endDate - 30 * 24 * 60 * 60 * 1000;

    // Determine grouping type based on date range
    const daysDiff = Math.floor((endDate - startDate) / (1000 * 60 * 60 * 24));
    const groupingType = getGroupingType(daysDiff);

    // Get all cost history entries in the period
    let costHistoryEntries: CostHistory[] = [];

    if (args.ingredientId) {
      // Verify ingredient belongs to restaurant
      const ingredient = await ctx.db.get(args.ingredientId);
      if (!ingredient || ingredient.restaurant_id !== args.restaurantId) {
        throw new ConvexError({
          code: "NOT_FOUND",
          message: "Ingredient not found",
        });
      }

      costHistoryEntries = await ctx.db
        .query("ingredient_cost_history")
        .withIndex("by_ingredient_and_date", (q) =>
          q.eq("ingredient_id", args.ingredientId!).gte("effective_date", startDate).lte("effective_date", endDate)
        )
        .collect();
    } else {
      // Get all ingredients for this restaurant
      const allIngredients = await ctx.db
        .query("ingredients")
        .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
        .collect();

      const ingredientIds = allIngredients.map((i) => i._id);

      // Get cost history for these ingredients in date range
      for (const ingredientId of ingredientIds) {
        const entries = await ctx.db
          .query("ingredient_cost_history")
          .withIndex("by_ingredient_and_date", (q) =>
            q.eq("ingredient_id", ingredientId).gte("effective_date", startDate).lte("effective_date", endDate)
          )
          .collect();
        costHistoryEntries.push(...entries);
      }
    }

    if (costHistoryEntries.length === 0) {
      return [];
    }

    // Group by date period
    const groupedData = new Map<string, {
      timestamp: number;
      totalNewCost: number;
      entryCount: number;
      increasedCount: number;
      decreasedCount: number;
    }>();

    for (const entry of costHistoryEntries) {
      const key = getGroupingKey(entry.effective_date, groupingType, timezone);

      const existing = groupedData.get(key);
      if (existing) {
        existing.totalNewCost += entry.new_cost_per_unit;
        existing.entryCount += 1;
        if (entry.cost_change_percent > 0) existing.increasedCount += 1;
        if (entry.cost_change_percent < 0) existing.decreasedCount += 1;
      } else {
        groupedData.set(key, {
          timestamp: entry.effective_date,
          totalNewCost: entry.new_cost_per_unit,
          entryCount: 1,
          increasedCount: entry.cost_change_percent > 0 ? 1 : 0,
          decreasedCount: entry.cost_change_percent < 0 ? 1 : 0,
        });
      }
    }

    // Convert to array and calculate averages
    const trendPoints: CostTrendPoint[] = Array.from(groupedData.entries())
      .map(([date, data]) => ({
        date,
        timestamp: data.timestamp,
        averageCost: Math.round(data.totalNewCost / data.entryCount),
        ingredientCount: data.entryCount,
        totalChanges: data.entryCount,
        increasedCount: data.increasedCount,
        decreasedCount: data.decreasedCount,
      }))
      .sort((a, b) => a.timestamp - b.timestamp);

    return trendPoints;
  },
});

/**
 * Get waste report: waste/spoilage totals by period.
 *
 * Aggregates waste adjustments to show spoilage patterns.
 *
 * @param restaurantId - The restaurant ID
 * @param startDate - Start of analysis period (Unix timestamp)
 * @param endDate - End of analysis period (Unix timestamp)
 * @returns Waste report with totals and breakdown by ingredient
 */
export const getWasteReport = query({
  args: {
    restaurantId: v.id("restaurants"),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");

    // Default to last 30 days
    const endDate = args.endDate ?? Date.now();
    const startDate = args.startDate ?? endDate - 30 * 24 * 60 * 60 * 1000;

    // Get waste adjustments in the period
    // From the daily aggregate (spec step 9); waste cost is the ingredient cost
    // at the time the adjustment was folded.
    const restaurant = await ctx.db.get(args.restaurantId);
    const usageRows = await inventoryUsage.readDailyUsage(ctx, {
      restaurantId: args.restaurantId,
      startMs: startDate,
      endMs: endDate,
      timezone: restaurant?.timezone,
    });
    const sums = inventoryUsage.sumByIngredient(usageRows);
    const wasteEntries = Array.from(sums.entries()).filter(([, s]) => s.waste_count > 0);
    if (wasteEntries.length === 0) {
      return {
        totalWasteQuantity: 0,
        totalWasteCost: 0,
        totalWasteValue: 0,
        wasteIncidents: 0,
        adjustmentCount: 0,
        byIngredient: [],
        byType: [],
        periodStart: startDate,
        periodEnd: endDate,
      };
    }
    const ingredientsMap = new Map<Id<"ingredients">, Ingredient | null>();
    for (const [id] of wasteEntries) {
      ingredientsMap.set(id, await ctx.db.get(id));
    }
    let totalWasteQuantity = 0;
    let totalWasteCost = 0;
    let wasteIncidents = 0;
    for (const [, data] of wasteEntries) {
      totalWasteQuantity += data.waste_quantity;
      totalWasteCost += data.waste_cost_cents;
      wasteIncidents += data.waste_count;
    }
    const byIngredient: WasteReportItem[] = [];
    for (const [ingredientId, data] of wasteEntries) {
      const ingredient = ingredientsMap.get(ingredientId);
      if (!ingredient) continue;
      byIngredient.push({
        ingredientId: ingredient._id,
        ingredientName: ingredient.name,
        category: ingredient.category,
        baseUnit: ingredient.base_unit,
        totalWasteQuantity: data.waste_quantity,
        totalWasteCost: data.waste_cost_cents,
        wasteIncidents: data.waste_count,
        ingredientUnit: ingredient.base_unit,
        wasteQuantity: data.waste_quantity,
        wasteValue: data.waste_cost_cents,
        adjustmentCount: data.waste_count,
        percentOfTotal: totalWasteCost > 0 ? Math.round((data.waste_cost_cents / totalWasteCost) * 10000) / 100 : 0,
      });
    }
    byIngredient.sort((a, b) => b.totalWasteCost - a.totalWasteCost);
    const byType = [{ type: "waste", quantity: totalWasteQuantity, value: totalWasteCost, count: wasteIncidents }];

    return {
      totalWasteQuantity,
      totalWasteCost,
      totalWasteValue: totalWasteCost,
      wasteIncidents,
      adjustmentCount: wasteIncidents,
      byIngredient,
      byType,
      periodStart: startDate,
      periodEnd: endDate,
    };
  },
});

/**
 * Get low margin items: items below a margin threshold.
 *
 * Identifies menu items whose profit margin is below the specified threshold.
 * Uses the calculated_cost from recipes to determine cost.
 *
 * @param restaurantId - The restaurant ID
 * @param marginThreshold - Minimum acceptable margin percentage (default: 30%)
 * @returns Array of low margin items
 */
export const getLowMarginItems = query({
  args: {
    restaurantId: v.id("restaurants"),
    marginThreshold: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");

    const marginThreshold = args.marginThreshold ?? DEFAULT_MARGIN_THRESHOLD;

    // Get all active recipes for the restaurant
    const recipes = await ctx.db
      .query("item_recipes")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .filter((q) => q.eq(q.field("is_active"), true))
      .collect();

    if (recipes.length === 0) {
      return [];
    }

    // Get low margin items
    const lowMarginItems: LowMarginItem[] = [];

    for (const recipe of recipes) {
      const item = await ctx.db.get(recipe.item_id);
      if (!item || !item.is_available) continue;

      // Cost per unit (recipe may yield multiple portions)
      const costPerUnit = Math.round(recipe.total_cost / recipe.yield_quantity);
      const price = item.price;

      // Calculate margin
      const margin = price - costPerUnit;
      const marginPercent = price > 0 ? (margin / price) * 100 : 0;

      // Check if below threshold
      if (marginPercent < marginThreshold) {
        // Get category name
        let categoryName: string | null = null;
        if (item.category_id) {
          const category = await ctx.db.get(item.category_id);
          categoryName = category?.name ?? null;
        }

        lowMarginItems.push({
          itemId: item._id,
          itemName: item.name,
          categoryName,
          categoryId: item.category_id ?? null,
          price,
          cost: costPerUnit,
          calculatedCost: costPerUnit,
          margin,
          marginPercent: Math.round(marginPercent * 100) / 100,
        });
      }
    }

    // Sort by margin ascending (lowest margin first)
    lowMarginItems.sort((a, b) => a.marginPercent - b.marginPercent);

    return lowMarginItems;
  },
});

/**
 * Get summary metrics for inventory dashboard.
 *
 * Returns key metrics in a single query for dashboard widgets.
 *
 * @param restaurantId - The restaurant ID
 * @returns Dashboard summary metrics
 */
export const getDashboardSummary = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: getDashboardSummaryHandler,
});

/**
 * Rebuild the daily usage aggregate for one restaurant from the adjustments
 * ledger, in bounded steps chained through the scheduler. Run once after
 * deploying the aggregate, or whenever the ledger was corrected by hand.
 */
export const rebuildDailyUsageInternal = internalMutation({
  args: {
    restaurantId: v.id("restaurants"),
    cursor: v.optional(
      v.object({
        phase: v.union(v.literal("clear"), v.literal("fold")),
        afterCreatedAt: v.optional(v.number()),
        processed: v.number(),
      })
    ),
  },
  handler: async (ctx, args) => {
    const next = await inventoryUsage.rebuildDailyUsageStep(ctx, args.restaurantId, args.cursor ?? { phase: "clear", processed: 0 });
    if (next) {
      await ctx.scheduler.runAfter(0, internal.inventoryAnalytics.rebuildDailyUsageInternal, {
        restaurantId: args.restaurantId,
        cursor: next,
      });
    }
    return { done: next === null, next };
  },
});

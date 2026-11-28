/**
 * Convex Analytics Queries
 *
 * This module provides all analytics operations for the Tasteo platform.
 * Handles dashboard stats, revenue data, popular items, hourly/daily analytics.
 *
 * Features:
 * - Dashboard statistics (today's revenue, orders, table occupancy)
 * - Revenue charts with smart grouping (day/week/month based on range)
 * - Popular items by sales quantity
 * - Recent orders with time ago formatting
 * - Hourly order distribution
 * - Product analytics with category breakdown
 * - Day of week analytics
 *
 * Security:
 * - All operations require authentication
 * - Access control enforced via the dashboard or analytics permission
 */

import { orderRevenue } from "./lib/orderRevenue";
import { query } from "./lib/server";
import { v } from "convex/values";
import { requireAnyPermission } from "./lib/permissions";
import {
  getHourInTimezone,
  getDayOfWeekInTimezone,
  businessDayOffsetMs,
  getBusinessDayRange,
  getDatePartsInTimezone,
  getValidTimezone,
} from "./lib/timezone";
import { getRestaurantPlanTier } from "./lib/featureGates";
import { getPlanLimits } from "./lib/planLimits";
import type { QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";

/**
 * Convex caps a query execution at ~4,096 db calls and ~16,384 scanned
 * documents. The caller has already read one document per order, and item /
 * category lookups after this need headroom, so both budgets sit well below
 * the hard limits. Ranges that exceed them are truncated to the most recent
 * orders (never a full order_items table scan — that always dies in prod).
 */
const MAX_PER_ORDER_ITEM_LOOKUPS = 3500;
const MAX_ANALYTICS_DOCS_READ = 14000;

/**
 * Collect order_items for a set of orders using the by_order_id index
 * (bounded reads). For ranges too large to cover within Convex limits,
 * covers as many of the most recent orders as fit the budget and reports
 * truncation instead of erroring.
 */
async function collectOrderItemsForOrders(
  ctx: QueryCtx,
  orders: Doc<"orders">[]
): Promise<{ items: Doc<"order_items">[]; truncated: boolean }> {
  if (orders.length === 0) return { items: [], truncated: false };

  // Newest first so truncation drops the oldest data
  const sorted = [...orders].sort((a, b) => b.created_at - a.created_at);
  const lookupBudget = Math.min(sorted.length, MAX_PER_ORDER_ITEM_LOOKUPS);

  const items: Doc<"order_items">[] = [];
  let docsRead = orders.length;
  let processed = 0;
  const CHUNK_SIZE = 500;

  while (processed < lookupBudget && docsRead < MAX_ANALYTICS_DOCS_READ) {
    const chunk = sorted.slice(
      processed,
      Math.min(processed + CHUNK_SIZE, lookupBudget)
    );
    const arrays = await Promise.all(
      chunk.map((o) =>
        ctx.db
          .query("order_items")
          .withIndex("by_order_id", (q) => q.eq("order_id", o._id))
          .collect()
      )
    );
    for (const arr of arrays) {
      items.push(...arr);
      docsRead += arr.length;
    }
    processed += chunk.length;
  }

  const truncated = processed < sorted.length;
  if (truncated) {
    console.warn("[perf] collectOrderItemsForOrders truncated", {
      totalOrders: sorted.length,
      coveredOrders: processed,
      itemsRead: items.length,
    });
  }
  return { items, truncated };
}

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

/**
 * Calculate data retention cutoff date based on plan tier.
 * Returns null if no cutoff applies (unlimited retention).
 */
function getDataRetentionCutoff(dataRetentionDays: number): Date | null {
  if (dataRetentionDays === Infinity) {
    return null; // No cutoff for unlimited retention
  }
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - dataRetentionDays);
  cutoff.setHours(0, 0, 0, 0); // Start of that day
  return cutoff;
}

/**
 * Calculate time ago string from a timestamp.
 */
function getTimeAgo(timestamp: number): string {
  const now = Date.now();
  const diffInMinutes = Math.floor((now - timestamp) / (1000 * 60));

  if (diffInMinutes < 1) return "Ahora";
  if (diffInMinutes < 60) return `${diffInMinutes} min`;

  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) return `${diffInHours}h`;

  const diffInDays = Math.floor(diffInHours / 24);
  return `${diffInDays}d`;
}

/** Counts as sold: paid and not handed back. The same rule as the revenue figures. */
function isSale(order: { status: string; payment_status: string }): boolean {
  return order.payment_status === "paid" && order.status !== "cancelled";
}

// The Convex runtime only formats dates in English, so the names live here.
const DATE_NAMES = {
  es: {
    months: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"],
    weekdays: ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"],
    weekdaysLong: ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"],
  },
  en: {
    months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    weekdays: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
    weekdaysLong: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  },
};

function dayAndMonth(date: Date, locale: string): string {
  const month = dateNames(locale).months[date.getMonth()];
  return locale.startsWith("es") ? `${date.getDate()} ${month}` : `${month} ${date.getDate()}`;
}

function dateNames(locale: string) {
  return locale.startsWith("es") ? DATE_NAMES.es : DATE_NAMES.en;
}

/**
 * Format date for grouping key based on locale.
 */
function formatDateKey(
  date: Date,
  groupingType: "day" | "week" | "month",
  daysDiff: number,
  locale: string
): string {
  const names = dateNames(locale);
  const monthName = (value: Date) => names.months[value.getMonth()];

  if (groupingType === "month") {
    return `${monthName(date)} ${date.getFullYear()}`;
  }

  if (groupingType === "week") {
    // Get the Monday of this week
    const dayOfWeek = date.getDay();
    const monday = new Date(date);
    const diff = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    monday.setDate(date.getDate() + diff);

    const isSpanish = locale.startsWith("es");
    return `${isSpanish ? "Semana" : "Week"} ${dayAndMonth(monday, locale)}`;
  }

  // Day grouping
  if (daysDiff <= 7) {
    return `${names.weekdays[date.getDay()]}, ${dayAndMonth(date, locale)}`;
  }

  return dayAndMonth(date, locale);
}

/**
 * Format date for grouping key based on locale and timezone.
 * Uses the timestamp's date in the restaurant's timezone for accurate grouping.
 *
 * Memoized per calendar day: formatDateKey constructs several Intl formatters
 * via toLocaleDateString, and calling it once per order (instead of once per
 * unique day) blows Convex's 1s execution limit on multi-month ranges.
 */
const dateKeyCache = new Map<string, string>();
const DATE_KEY_CACHE_MAX = 5000;

function formatDateKeyInTimezone(
  timestamp: number,
  groupingType: "day" | "week" | "month",
  daysDiff: number,
  locale: string,
  timezone: string
): string {
  // Get the date parts in the restaurant's timezone
  const parts = getDatePartsInTimezone(timestamp, timezone);

  const cacheKey = `${parts.year}-${parts.month}-${parts.day}|${groupingType}|${daysDiff}|${locale}`;
  const cached = dateKeyCache.get(cacheKey);
  if (cached !== undefined) return cached;

  // Create a Date object with the local date values (for formatting)
  // This ensures the date used for formatting matches the restaurant's local date
  const localDate = new Date(parts.year, parts.month - 1, parts.day);

  const key = formatDateKey(localDate, groupingType, daysDiff, locale);
  if (dateKeyCache.size >= DATE_KEY_CACHE_MAX) dateKeyCache.clear();
  dateKeyCache.set(cacheKey, key);
  return key;
}

/**
 * Determine grouping type based on date range.
 */
function getGroupingType(daysDiff: number): "day" | "week" | "month" {
  if (daysDiff <= 31) return "day";
  if (daysDiff <= 90) return "week";
  return "month";
}

// =============================================================================
// QUERIES
// =============================================================================

/**
 * Get comprehensive dashboard statistics.
 * Returns today's revenue, orders, table occupancy with yesterday comparison.
 * Uses restaurant's timezone for accurate day boundaries.
 */
export const getDashboardStats = query({
  args: {
    restaurantId: v.id("restaurants"),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAnyPermission(ctx, args.restaurantId, ["dashboard", "analytics"]);

    // Get restaurant timezone
    const restaurant = await ctx.db.get(args.restaurantId);
    const timezone = getValidTimezone(restaurant?.timezone);

    const now = new Date();
    const dayOffset = businessDayOffsetMs(restaurant);
    const { start: todayStart, end: todayEnd } = getBusinessDayRange(now, timezone, dayOffset);

    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const { start: yesterdayStart, end: yesterdayEnd } = getBusinessDayRange(yesterday, timezone, dayOffset);


    // Get today's orders (bounded index range — avoids scanning full history)
    const todayOrders = await ctx.db
      .query("orders")
      .withIndex("by_restaurant_and_created_at", (q) =>
        q
          .eq("restaurant_id", args.restaurantId)
          .gte("created_at", todayStart)
          .lte("created_at", todayEnd)
      )
      .collect();

    // Get yesterday's orders for comparison (bounded index range)
    const yesterdayOrders = await ctx.db
      .query("orders")
      .withIndex("by_restaurant_and_created_at", (q) =>
        q
          .eq("restaurant_id", args.restaurantId)
          .gte("created_at", yesterdayStart)
          .lte("created_at", yesterdayEnd)
      )
      .collect();

    // Get active orders (pending, accepted, preparing, ready) via per-status
    // index ranges instead of collecting the restaurant's entire order history.
    const activeStatuses = ["pending", "accepted", "preparing", "ready"] as const;
    const activeOrdersArrays = await Promise.all(
      activeStatuses.map((status) =>
        ctx.db
          .query("orders")
          .withIndex("by_restaurant_and_status", (q) =>
            q.eq("restaurant_id", args.restaurantId).eq("status", status)
          )
          .collect()
      )
    );
    const activeOrders = activeOrdersArrays.flat();

    // Get table statistics
    const tables = await ctx.db
      .query("restaurant_tables")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .filter((q) => q.eq(q.field("is_active"), true))
      .collect();

    // Calculate today's revenue (paid orders only)
    const todayRevenue = todayOrders
      .filter((o) => o.payment_status === "paid")
      .reduce((sum, o) => sum + orderRevenue(o), 0);

    // Calculate yesterday's revenue
    const yesterdayRevenue = yesterdayOrders
      .filter((o) => o.payment_status === "paid")
      .reduce((sum, o) => sum + orderRevenue(o), 0);

    // Calculate revenue change percentage
    const revenueChange =
      yesterdayRevenue > 0
        ? ((todayRevenue - yesterdayRevenue) / yesterdayRevenue) * 100
        : 0;

    // Calculate table occupancy
    const totalTables = tables.length;
    const occupiedTables = tables.filter((t) => t.status === "occupied").length;
    const occupancyRate =
      totalTables > 0 ? (occupiedTables / totalTables) * 100 : 0;

    // Count orders by status
    const preparingOrders = activeOrders.filter(
      (o) => o.status === "preparing"
    ).length;
    const readyOrders = activeOrders.filter((o) => o.status === "ready").length;
    const acceptedOrders = activeOrders.filter(
      (o) => o.status === "accepted"
    ).length;
    const pendingOrders = activeOrders.filter(
      (o) => o.status === "pending"
    ).length;

    return {
      todayRevenue,
      yesterdayRevenue,
      revenueChange,
      totalActiveOrders: activeOrders.length,
      preparingOrders,
      readyOrders,
      acceptedOrders,
      pendingOrders,
      totalTables,
      occupiedTables,
      occupancyRate,
      todayOrdersCount: todayOrders.length,
      yesterdayOrdersCount: yesterdayOrders.length,
    };
  },
});

/**
 * Get revenue data for charts.
 * Supports smart grouping based on date range (day/week/month).
 * Uses restaurant's timezone for accurate date grouping.
 */
export const getRevenueData = query({
  args: {
    restaurantId: v.id("restaurants"),
    period: v.optional(v.union(v.literal("week"), v.literal("month"))),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
    locale: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAnyPermission(ctx, args.restaurantId, ["dashboard", "analytics"]);

    // Get restaurant timezone
    const restaurant = await ctx.db.get(args.restaurantId);
    const timezone = getValidTimezone(restaurant?.timezone);
    const dayOffset = businessDayOffsetMs(restaurant);

    // Get plan tier and data retention limit
    const tier = await getRestaurantPlanTier(ctx, args.restaurantId);
    const limits = getPlanLimits(tier);
    const retentionCutoff = getDataRetentionCutoff(limits.dataRetentionDays);
    const dataLimited = retentionCutoff !== null;

    const locale = args.locale || "en";
    let startDate: Date;
    let endDate: Date;

    // Use custom date range if provided, otherwise use period
    if (args.startDate && args.endDate) {
      // The picker sends calendar days; the business day starts a few hours later.
      startDate = new Date(args.startDate + dayOffset);
      endDate = new Date(args.endDate + dayOffset);
    } else {
      endDate = new Date();
      startDate = new Date();
      const period = args.period || "week";

      if (period === "week") {
        startDate.setDate(endDate.getDate() - 7);
      } else {
        startDate.setMonth(endDate.getMonth() - 1);
      }
    }

    // Apply data retention limit: clamp startDate to retention cutoff
    if (retentionCutoff && startDate < retentionCutoff) {
      startDate = retentionCutoff;
    }

    // Calculate days difference for smart grouping
    const daysDiff = Math.floor(
      (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)
    );
    const groupingType = getGroupingType(daysDiff);

    // Get paid orders in range (bounded index range, then filter paid in JS)
    const orders = (
      await ctx.db
        .query("orders")
        .withIndex("by_restaurant_and_created_at", (q) =>
          q
            .eq("restaurant_id", args.restaurantId)
            .gte("created_at", startDate.getTime())
            .lte("created_at", endDate.getTime())
        )
        .collect()
    ).filter((o) => o.payment_status === "paid");

    // Group orders by date key in restaurant's timezone
    const groupedData: Record<string, { revenue: number; orders: number }> = {};

    for (const order of orders) {
      // Use timezone-aware date key to correctly group orders near midnight
      const key = formatDateKeyInTimezone(
        order.created_at - dayOffset,
        groupingType,
        daysDiff,
        locale,
        timezone
      );

      if (!groupedData[key]) {
        groupedData[key] = { revenue: 0, orders: 0 };
      }
      groupedData[key].revenue += orderRevenue(order);
      groupedData[key].orders += 1;
    }

    // Fill in missing time periods with zeros
    const filledData: Array<{ name: string; revenue: number; orders: number }> =
      [];
    const currentDate = new Date(startDate.getTime() - dayOffset);
    const lastDay = new Date(endDate.getTime() - dayOffset);

    while (currentDate <= lastDay) {
      const key = formatDateKey(currentDate, groupingType, daysDiff, locale);

      // Only add if not already added (avoid duplicates in same period)
      if (!filledData.find((d) => d.name === key)) {
        filledData.push({
          name: key,
          // Revenue is already in cents, no need to round for display formatting
          revenue: groupedData[key]?.revenue ?? 0,
          orders: groupedData[key]?.orders || 0,
        });
      }

      // Increment date based on grouping type
      if (groupingType === "day") {
        currentDate.setDate(currentDate.getDate() + 1);
      } else if (groupingType === "week") {
        currentDate.setDate(currentDate.getDate() + 7);
      } else {
        currentDate.setMonth(currentDate.getMonth() + 1);
      }
    }

    // Smart label formatting: detailed for first/last, simplified for middle
    const formattedData = filledData.map((item, index) => {
      const isFirst = index === 0;
      const isLast = index === filledData.length - 1;

      // For first and last items, keep the full label
      if (isFirst || isLast) {
        return item;
      }

      // For middle items, simplify the label
      let simplifiedName = item.name;

      if (groupingType === "month") {
        simplifiedName = item.name.replace(/\s+\d{4}$/, "");
      } else if (groupingType === "week") {
        simplifiedName = item.name
          .replace(/^Week\s+/, "W ")
          .replace(/^Semana\s+/, "S ");
      } else if (groupingType === "day") {
        if (daysDiff <= 7) {
          simplifiedName = item.name.split(",")[0];
        } else {
          simplifiedName = item.name.match(/\d+/)?.[0] ?? item.name;
        }
      }

      return {
        ...item,
        name: simplifiedName,
      };
    });

    return {
      data: formattedData,
      dataLimited,
      retentionDays: dataLimited ? limits.dataRetentionDays : null,
    };
  },
});

/**
 * Get popular items by sales quantity.
 */
export const getPopularItems = query({
  args: {
    restaurantId: v.id("restaurants"),
    limit: v.optional(v.number()),
    period: v.optional(v.union(v.literal("week"), v.literal("month"))),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAnyPermission(ctx, args.restaurantId, ["dashboard", "analytics"]);
    const dayOffset = businessDayOffsetMs(await ctx.db.get(args.restaurantId));

    // Get plan tier and data retention limit
    const tier = await getRestaurantPlanTier(ctx, args.restaurantId);
    const limits = getPlanLimits(tier);
    const retentionCutoff = getDataRetentionCutoff(limits.dataRetentionDays);
    const dataLimited = retentionCutoff !== null;

    const limit = Math.min(Math.max(args.limit ?? 5, 1), 20);

    let startDate: Date;
    let endDate: Date;

    if (args.startDate && args.endDate) {
      // The picker sends calendar days; the business day starts a few hours later.
      startDate = new Date(args.startDate + dayOffset);
      endDate = new Date(args.endDate + dayOffset);
    } else {
      endDate = new Date();
      startDate = new Date();
      const period = args.period || "week";

      if (period === "week") {
        startDate.setDate(endDate.getDate() - 7);
      } else {
        startDate.setMonth(endDate.getMonth() - 1);
      }
    }

    // Apply data retention limit: clamp startDate to retention cutoff
    if (retentionCutoff && startDate < retentionCutoff) {
      startDate = retentionCutoff;
    }

    // Get orders in range (bounded index range)
    const orders = (await ctx.db
      .query("orders")
      .withIndex("by_restaurant_and_created_at", (q) =>
        q
          .eq("restaurant_id", args.restaurantId)
          .gte("created_at", startDate.getTime())
          .lte("created_at", endDate.getTime())
      )
      .collect()
    ).filter(isSale);

    if (orders.length === 0) {
      return {
        items: [],
        dataLimited,
        retentionDays: dataLimited ? limits.dataRetentionDays : null,
      };
    }

    // Get order items for these orders via per-order index reads
    // (bounded; very large ranges cover the most recent orders only)
    const { items: orderItems, truncated } = await collectOrderItemsForOrders(
      ctx,
      orders
    );

    // Get all items for name lookup
    const itemIds = [...new Set(orderItems.map((oi) => oi.menu_item_id))];
    const items = await Promise.all(
      itemIds.map((id) => ctx.db.get(id))
    );
    const itemMap = new Map(
      items.filter(Boolean).map((item) => [item!._id, item!])
    );

    // Aggregate by item
    const itemStats: Record<
      string,
      { id: string; name: string; sales: number; revenue: number }
    > = {};

    for (const orderItem of orderItems) {
      const item = itemMap.get(orderItem.menu_item_id);
      if (!item) continue;

      const itemId = item._id.toString();
      if (!itemStats[itemId]) {
        itemStats[itemId] = {
          id: itemId,
          name: item.name,
          sales: 0,
          revenue: 0,
        };
      }

      itemStats[itemId].sales += orderItem.quantity;
      itemStats[itemId].revenue += orderItem.total_price ?? 0;
    }

    // Sort by sales and limit
    const sortedItems = Object.values(itemStats)
      .sort((a, b) => b.sales - a.sales)
      .slice(0, limit);

    return {
      items: sortedItems,
      dataLimited,
      retentionDays: dataLimited ? limits.dataRetentionDays : null,
      // True when the range was too large to cover fully and only the most
      // recent orders were aggregated
      truncated,
    };
  },
});

/**
 * Get recent orders with time ago formatting.
 */
export const getRecentOrders = query({
  args: {
    restaurantId: v.id("restaurants"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAnyPermission(ctx, args.restaurantId, ["dashboard", "analytics"]);

    const limit = Math.min(Math.max(args.limit ?? 10, 1), 50);

    // Get recent orders
    const orders = await ctx.db
      .query("orders")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .order("desc")
      .take(limit);

    // Get order items for each order
    const result = await Promise.all(
      orders.map(async (order) => {
        const orderItems = await ctx.db
          .query("order_items")
          .withIndex("by_order_id", (q) => q.eq("order_id", order._id))
          .collect();

        // Get item names
        const itemDetails = await Promise.all(
          orderItems.map(async (oi) => {
            const item = await ctx.db.get(oi.menu_item_id);
            return `${oi.quantity}x ${item?.name || "Item"}`;
          })
        );

        const itemsString = itemDetails.join(", ") || "Sin items";
        const timeAgo = getTimeAgo(order.created_at);

        return {
          id: order._id,
          code: order.code,
          customer: order.customer_name || "Cliente anónimo",
          items: itemsString,
          status: order.status,
          time: timeAgo,
          total: orderRevenue(order),
        };
      })
    );

    return result;
  },
});

/**
 * Get hourly order distribution.
 * Shows total orders by hour of day in the restaurant's timezone.
 */
export const getHourlyAnalytics = query({
  args: {
    restaurantId: v.id("restaurants"),
    period: v.optional(v.union(v.literal("week"), v.literal("month"))),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAnyPermission(ctx, args.restaurantId, ["dashboard", "analytics"]);

    // Get restaurant timezone
    const restaurant = await ctx.db.get(args.restaurantId);
    const timezone = getValidTimezone(restaurant?.timezone);
    const dayOffset = businessDayOffsetMs(restaurant);

    let startDate: Date;
    let endDate: Date;

    if (args.startDate && args.endDate) {
      // The picker sends calendar days; the business day starts a few hours later.
      startDate = new Date(args.startDate + dayOffset);
      endDate = new Date(args.endDate + dayOffset);
    } else {
      endDate = new Date();
      startDate = new Date();
      const period = args.period || "week";

      if (period === "week") {
        startDate.setDate(endDate.getDate() - 7);
      } else {
        startDate.setDate(endDate.getDate() - 30);
      }
    }

    // Get orders in range (bounded index range)
    const orders = (await ctx.db
      .query("orders")
      .withIndex("by_restaurant_and_created_at", (q) =>
        q
          .eq("restaurant_id", args.restaurantId)
          .gte("created_at", startDate.getTime())
          .lte("created_at", endDate.getTime())
      )
      .collect()
    ).filter((order) => order.status !== "cancelled");

    if (orders.length === 0) {
      return [];
    }

    // Initialize hourly data
    const hourlyData = Array.from({ length: 24 }, (_, i) => ({
      hour: `${i.toString().padStart(2, "0")}:00`,
      orders: 0,
    }));

    // Count orders by hour in restaurant's timezone
    for (const order of orders) {
      const hour = getHourInTimezone(order.created_at, timezone);
      hourlyData[hour].orders += 1;
    }

    // Rearrange to start from 6 AM
    return [...hourlyData.slice(6), ...hourlyData.slice(0, 6)];
  },
});

/**
 * Get detailed product analytics with category breakdown.
 */
export const getProductAnalytics = query({
  args: {
    restaurantId: v.id("restaurants"),
    period: v.optional(v.union(v.literal("week"), v.literal("month"))),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAnyPermission(ctx, args.restaurantId, ["dashboard", "analytics"]);
    const dayOffset = businessDayOffsetMs(await ctx.db.get(args.restaurantId));

    let startDate: Date;
    let endDate: Date;

    if (args.startDate && args.endDate) {
      // The picker sends calendar days; the business day starts a few hours later.
      startDate = new Date(args.startDate + dayOffset);
      endDate = new Date(args.endDate + dayOffset);
    } else {
      endDate = new Date();
      startDate = new Date();
      const period = args.period || "week";

      if (period === "week") {
        startDate.setDate(endDate.getDate() - 7);
      } else {
        startDate.setMonth(endDate.getMonth() - 1);
      }
    }

    // Get orders in range (bounded index range)
    const orders = (await ctx.db
      .query("orders")
      .withIndex("by_restaurant_and_created_at", (q) =>
        q
          .eq("restaurant_id", args.restaurantId)
          .gte("created_at", startDate.getTime())
          .lte("created_at", endDate.getTime())
      )
      .collect()
    ).filter(isSale);

    if (orders.length === 0) {
      return [];
    }

    // Get order items via per-order index reads
    // (bounded; very large ranges cover the most recent orders only)
    const { items: orderItems } = await collectOrderItemsForOrders(
      ctx,
      orders
    );

    if (orderItems.length === 0) {
      return [];
    }

    // Calculate total revenue
    const totalRevenue = orderItems.reduce(
      (sum, item) => sum + (item.total_price ?? 0),
      0
    );

    // Get items and categories
    const itemIds = [...new Set(orderItems.map((oi) => oi.menu_item_id))];
    const items = await Promise.all(itemIds.map((id) => ctx.db.get(id)));
    const itemMap = new Map(
      items.filter(Boolean).map((item) => [item!._id, item!])
    );

    const categoryIds = [
      ...new Set(items.filter(Boolean).map((item) => item!.category_id)),
    ];
    const categories = await Promise.all(
      categoryIds.map((id) => ctx.db.get(id))
    );
    const categoryMap = new Map(
      categories.filter(Boolean).map((cat) => [cat!._id, cat!])
    );

    // Aggregate by item
    const itemStats: Record<
      string,
      {
        id: string;
        name: string;
        categoryName: string | null;
        basePrice: number;
        quantitySold: number;
        revenue: number;
        orderIds: Set<string>;
      }
    > = {};

    for (const orderItem of orderItems) {
      const item = itemMap.get(orderItem.menu_item_id);
      if (!item) continue;

      const itemId = item._id.toString();
      const category = item.category_id
        ? categoryMap.get(item.category_id)
        : null;

      if (!itemStats[itemId]) {
        itemStats[itemId] = {
          id: itemId,
          name: item.name,
          categoryName: category?.name || null,
          basePrice: item.price,
          quantitySold: 0,
          revenue: 0,
          orderIds: new Set(),
        };
      }

      itemStats[itemId].quantitySold += orderItem.quantity;
      itemStats[itemId].revenue += orderItem.total_price ?? 0;
      itemStats[itemId].orderIds.add(orderItem.order_id.toString());
    }

    // Convert to array and calculate metrics
    // Note: revenue, avgPrice are in cents (for display, use formatCurrency on frontend)
    return Object.values(itemStats)
      .map((item) => ({
        id: item.id,
        name: item.name,
        category: item.categoryName,
        quantitySold: item.quantitySold,
        // Revenue is already in cents, return as-is
        revenue: item.revenue,
        // Average price per unit in cents
        avgPrice:
          item.quantitySold > 0
            ? Math.round(item.revenue / item.quantitySold)
            : 0,
        orderCount: item.orderIds.size,
        revenuePercentage:
          totalRevenue > 0
            ? Math.round((item.revenue / totalRevenue) * 10000) / 100
            : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);
  },
});

/**
 * Get day-of-week analytics.
 * Shows revenue and orders by day of week in the restaurant's timezone.
 */
export const getDayOfWeekAnalytics = query({
  args: {
    restaurantId: v.id("restaurants"),
    period: v.optional(v.union(v.literal("week"), v.literal("month"))),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
    locale: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAnyPermission(ctx, args.restaurantId, ["dashboard", "analytics"]);

    // Get restaurant timezone
    const restaurant = await ctx.db.get(args.restaurantId);
    const timezone = getValidTimezone(restaurant?.timezone);
    const dayOffset = businessDayOffsetMs(restaurant);

    const locale = args.locale || "en";

    let startDate: Date;
    let endDate: Date;

    if (args.startDate && args.endDate) {
      // The picker sends calendar days; the business day starts a few hours later.
      startDate = new Date(args.startDate + dayOffset);
      endDate = new Date(args.endDate + dayOffset);
    } else {
      endDate = new Date();
      startDate = new Date();
      const period = args.period || "week";

      if (period === "week") {
        startDate.setDate(endDate.getDate() - 7);
      } else {
        startDate.setMonth(endDate.getMonth() - 1);
      }
    }

    // Get paid orders in range (bounded index range, then filter paid in JS)
    const orders = (
      await ctx.db
        .query("orders")
        .withIndex("by_restaurant_and_created_at", (q) =>
          q
            .eq("restaurant_id", args.restaurantId)
            .gte("created_at", startDate.getTime())
            .lte("created_at", endDate.getTime())
        )
        .collect()
    ).filter((o) => o.payment_status === "paid");

    if (orders.length === 0) {
      return [];
    }

    // Initialize data for all 7 days (using fixed date for consistent day names)
    const dayData = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(2024, 0, 7 + index); // Start from Sunday, Jan 7, 2024
      return {
        day: dateNames(locale).weekdays[date.getDay()],
        dayFull: dateNames(locale).weekdaysLong[date.getDay()],
        dayIndex: index,
        revenue: 0,
        orders: 0,
      };
    });

    // Aggregate by day of week in restaurant's timezone
    for (const order of orders) {
      const dayIndex = getDayOfWeekInTimezone(order.created_at - dayOffset, timezone);
      dayData[dayIndex].revenue += orderRevenue(order);
      dayData[dayIndex].orders += 1;
    }

    // Return data - revenue is in cents
    return dayData.map((d) => ({
      day: d.day,
      dayFull: d.dayFull,
      // Revenue is in cents (for display, use formatCurrency on frontend)
      revenue: d.revenue,
      orders: d.orders,
    }));
  },
});

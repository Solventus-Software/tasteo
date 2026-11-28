/**
 * Convex Register Shifts Module
 *
 * Handles cash register open/close cycles (cierre de caja / arqueo de caja).
 * Features:
 * - Open a shift with a starting cash float (fondo de caja)
 * - Take X report snapshots during the day (non-destructive)
 * - Perform Z closing at end of day with denomination counting
 * - View history of past closings with reconciliation details
 *
 * Security:
 * - All operations require authentication
 * - Access control enforced via requirePermission("register")
 */

import { query, mutation } from "./lib/server";
import { v, ConvexError } from "convex/values";
import { requirePermission } from "./lib/permissions";
import { requireCurrentUser } from "./lib/auth";
import { Id, Doc } from "./_generated/dataModel";
import { MutationCtx, QueryCtx } from "./lib/server";
import { cashDenominationBreakdownValidator } from "./schema";
import { register } from "./lib/domain";

// =============================================================================
// SHARED HELPERS
// =============================================================================

/**
 * Extract VAT from a tax-inclusive total.
 * Prices in the system are tax-inclusive (IVA incluido).
 * Formula: base = total / (1 + rate/100), vat = total - base
 * Same logic as calculateVatFromTotal in convex/invoices.ts.
 */
function extractVat(totalWithVat: number, vatRate: number): number {
  if (vatRate <= 0) return 0;
  const base = Math.round(totalWithVat / (1 + vatRate / 100));
  return totalWithVat - base;
}

/**
 * Sum all manual cash exits ("salidas") for a shift.
 */
async function getShiftCashExitsTotal(
  ctx: QueryCtx | MutationCtx,
  shiftId: Id<"register_shifts">
): Promise<number> {
  const exits = await ctx.db
    .query("register_cash_exits")
    .withIndex("by_shift_id", (q) => q.eq("shift_id", shiftId))
    .collect();

  return exits.reduce((sum, entry) => sum + entry.amount, 0);
}

/**
 * Sum all manual cash entries ("entradas") for a shift.
 */
async function getShiftCashEntriesTotal(
  ctx: QueryCtx | MutationCtx,
  shiftId: Id<"register_shifts">
): Promise<number> {
  const entries = await ctx.db
    .query("register_cash_entries")
    .withIndex("by_shift_id", (q) => q.eq("shift_id", shiftId))
    .collect();

  return entries.reduce((sum, entry) => sum + entry.amount, 0);
}

/**
 * Sum internal consumption totals for a shift.
 */
async function getShiftInternalConsumptionTotals(
  ctx: QueryCtx | MutationCtx,
  shiftId: Id<"register_shifts">
): Promise<{
  totalCost: number;
  totalValue: number;
  count: number;
  paidValue: number;
  unpaidValue: number;
  paidCount: number;
  unpaidCount: number;
}> {
  const consumptions = await ctx.db
    .query("register_internal_consumptions")
    .withIndex("by_shift_id", (q) => q.eq("shift_id", shiftId))
    .collect();

  const totals = consumptions.reduce(
    (acc, entry) => {
      const isPaid = entry.is_paid_by_employee ?? true;
      acc.totalCost += entry.total_cost;
      acc.totalValue += entry.total_value;
      acc.count += 1;
      if (isPaid) {
        acc.paidValue += entry.total_value;
        acc.paidCount += 1;
      } else {
        acc.unpaidValue += entry.total_value;
        acc.unpaidCount += 1;
      }
      return acc;
    },
    {
      totalCost: 0,
      totalValue: 0,
      count: 0,
      paidValue: 0,
      unpaidValue: 0,
      paidCount: 0,
      unpaidCount: 0,
    }
  );

  return totals;
}

/**
 * Sum card tips recorded in session payment transactions for a shift window.
 * Tips are represented as (amount_total - charged_amount) for card transactions.
 */
async function getShiftCardTipsTotal(
  ctx: QueryCtx | MutationCtx,
  shift: Doc<"register_shifts">
): Promise<number> {
  const startTime = shift.opened_at;
  const endTime = shift.closed_at ?? Date.now();

  const transactions = await ctx.db
    .query("session_payment_transactions")
    .withIndex("by_restaurant_and_created_at", (q) =>
      q.eq("restaurant_id", shift.restaurant_id).gte("created_at", startTime).lte("created_at", endTime)
    )
    .filter((q) => q.eq(q.field("payment_method"), "card"))
    .collect();

  return transactions.reduce((sum, transaction) => {
    const chargedAmount = transaction.charged_amount ?? 0;
    const totalAmount = transaction.amount_total ?? chargedAmount;
    const tipAmount = Math.max(0, totalAmount - chargedAmount);
    return sum + tipAmount;
  }, 0);
}

/**
 * Compute sales summary for a shift by aggregating paid orders within the shift timeframe.
 * Pattern follows convex/analytics.ts aggregation approach.
 *
 * Tax is extracted from order totals using the restaurant's VAT rate because
 * POS orders currently store tax_amount as 0 (the order system doesn't compute it).
 * Prices are tax-inclusive (IVA incluido), so we extract the VAT portion.
 */
async function computeShiftSalesSummary(
  ctx: QueryCtx | MutationCtx,
  shift: Doc<"register_shifts">
) {
  const startTime = shift.opened_at;
  const endTime = shift.closed_at ?? Date.now();

  // Get the restaurant's VAT rate (default 10% = standard Spanish hospitality IVA)
  const restaurant = await ctx.db.get(shift.restaurant_id);
  const vatRate = restaurant?.default_vat_rate ?? (restaurant?.tax_rate || 10);

  // Get all paid orders within the shift timeframe
  const orders = await ctx.db
    .query("orders")
    .withIndex("by_restaurant_and_created_at", (q) =>
      q.eq("restaurant_id", shift.restaurant_id).gte("created_at", startTime).lte("created_at", endTime)
    )
    .filter((q) => q.eq(q.field("payment_status"), "paid"))
    .collect();

  // Get refunded orders within the shift timeframe
  const refundedOrders = await ctx.db
    .query("orders")
    .withIndex("by_restaurant_and_created_at", (q) =>
      q.eq("restaurant_id", shift.restaurant_id).gte("created_at", startTime).lte("created_at", endTime)
    )
    .filter((q) => q.eq(q.field("payment_status"), "refunded"))
    .collect();

  let subtotal = 0; // Gross total before discounts for actually collected sales
  let totalSales = 0; // Net total (what was actually collected)
  let salesCash = 0; // Net cash (actual cash received)
  let salesCard = 0; // Net card (actual card charged)
  let salesDigital = 0;
  let discountTotal = 0;
  let discountCash = 0;
  let discountCard = 0;
  let totalTax = 0;
  let collectedOrderCount = 0;
  const cardTipsTotal = await getShiftCardTipsTotal(ctx, shift);
  const cashExitsTotal = await getShiftCashExitsTotal(ctx, shift._id);
  const cashEntriesTotal = await getShiftCashEntriesTotal(ctx, shift._id);
  const internalConsumptionTotals = await getShiftInternalConsumptionTotals(
    ctx,
    shift._id
  );

  for (const order of orders) {
    const netAmount = order.total_amount ?? 0;
    const discount = order.discount_amount ?? 0;
    let orderCashCollected = Math.max(0, order.cash_amount ?? 0);
    let orderCardCollected = Math.max(0, order.card_amount ?? 0);
    let orderDigitalCollected = 0;

    const hasExplicitSplitBreakdown =
      order.cash_amount != null || order.card_amount != null;

    if (hasExplicitSplitBreakdown) {
      const splitCollected = orderCashCollected + orderCardCollected;
      if (order.payment_method === "digital" && splitCollected < netAmount) {
        orderDigitalCollected = Math.max(0, netAmount - splitCollected);
      }
    } else if (order.payment_method === "cash") {
      orderCashCollected = netAmount;
    } else if (order.payment_method === "card") {
      orderCardCollected = netAmount;
    } else if (order.payment_method === "digital") {
      orderDigitalCollected = netAmount;
    }

    const collectedNetAmount =
      orderCashCollected + orderCardCollected + orderDigitalCollected;
    if (collectedNetAmount <= 0) {
      continue;
    }

    collectedOrderCount += 1;
    salesCash += orderCashCollected;
    salesCard += orderCardCollected;
    salesDigital += orderDigitalCollected;
    totalSales += collectedNetAmount;

    const recognizedDiscount =
      netAmount > 0
        ? Math.min(discount, Math.round(discount * (collectedNetAmount / netAmount)))
        : 0;
    discountTotal += recognizedDiscount;
    subtotal += collectedNetAmount + recognizedDiscount;

    // Use stored tax_amount if available, otherwise extract VAT from the collected total.
    const orderTax = order.tax_amount > 0
      ? Math.min(
          order.tax_amount,
          Math.round(order.tax_amount * (collectedNetAmount / Math.max(1, netAmount)))
        )
      : extractVat(collectedNetAmount, vatRate);
    totalTax += orderTax;

    if (orderCashCollected > 0 || orderCardCollected > 0) {
      const nonDigitalCollected = orderCashCollected + orderCardCollected;
      if (nonDigitalCollected > 0) {
        const cashRatio = orderCashCollected / nonDigitalCollected;
        const cashDiscount = Math.round(recognizedDiscount * cashRatio);
        discountCash += cashDiscount;
        discountCard += recognizedDiscount - cashDiscount;
      }
    }
  }

  // Calculate refunds
  let refundsTotal = 0;
  let refundsCash = 0;

  for (const order of refundedOrders) {
    const amount = order.total_amount ?? 0;
    refundsTotal += amount;
    if (order.payment_method === "cash") {
      refundsCash += amount;
    }
  }

  const totalOrders = collectedOrderCount;
  const averageTicket = totalOrders > 0 ? Math.round(totalSales / totalOrders) : 0;

  return {
    subtotal,
    total_sales: totalSales,
    total_orders: totalOrders,
    sales_cash: salesCash,
    sales_card: salesCard,
    card_tips_total: cardTipsTotal,
    card_collected_total: salesCard + cardTipsTotal,
    sales_digital: salesDigital,
    cash_exits_total: cashExitsTotal,
    cash_entries_total: cashEntriesTotal,
    refunds_total: refundsTotal,
    refunds_cash: refundsCash,
    discount_total: discountTotal,
    discount_cash: discountCash,
    discount_card: discountCard,
    total_tax: totalTax,
    internal_consumption_total_cost: internalConsumptionTotals.totalCost,
    internal_consumption_total_value: internalConsumptionTotals.totalValue,
    internal_consumption_paid_value_total: internalConsumptionTotals.paidValue,
    internal_consumption_unpaid_value_total: internalConsumptionTotals.unpaidValue,
    internal_consumption_count: internalConsumptionTotals.count,
    internal_consumption_paid_count: internalConsumptionTotals.paidCount,
    internal_consumption_unpaid_count: internalConsumptionTotals.unpaidCount,
    average_ticket: averageTicket,
  };
}

// =============================================================================
// QUERIES
// =============================================================================

/**
 * Get the currently open shift for a restaurant (at most one).
 */
export const getCurrentShift = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "register");

    const shift = await ctx.db
      .query("register_shifts")
      .withIndex("by_restaurant_and_status", (q) =>
        q.eq("restaurant_id", args.restaurantId).eq("status", "open")
      )
      .first();

    return shift;
  },
});

/**
 * Get real-time sales summary for a shift.
 * Uses live order data aggregation.
 */

/**
 * Shift figures: from the payment ledger (step 5) when the shift has ledger
 * rows or was opened on the ledger; legacy created_at window for shifts closed
 * before the ledger existed, so historical Z reports stay readable.
 */
async function computeShiftSummary(
  ctx: QueryCtx | MutationCtx,
  shift: Doc<"register_shifts">
): Promise<register.ShiftSummary> {
  const fromLedger = await register.computeShiftSummaryFromLedger(ctx, shift);
  if (fromLedger) return fromLedger;
  const legacy = await computeShiftSalesSummary(ctx, shift);
  return { ...legacy, refunds_card: 0, summary_source: "legacy" };
}

export const getShiftSalesSummary = query({
  args: {
    restaurantId: v.id("restaurants"),
    shiftId: v.optional(v.id("register_shifts")),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "register");

    let shift: Doc<"register_shifts"> | null = null;

    if (args.shiftId) {
      shift = await ctx.db.get(args.shiftId);
    } else {
      // Get current open shift
      shift = await ctx.db
        .query("register_shifts")
        .withIndex("by_restaurant_and_status", (q) =>
          q.eq("restaurant_id", args.restaurantId).eq("status", "open")
        )
        .first();
    }

    if (!shift) {
      return null;
    }

    // Verify shift belongs to the restaurant
    if (shift.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Shift does not belong to this restaurant",
      });
    }

    return await computeShiftSummary(ctx, shift);
  },
});

/**
 * Get shift history for a restaurant (past closed shifts, newest first).
 */
export const getShiftHistory = query({
  args: {
    restaurantId: v.id("restaurants"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "register");

    const limit = Math.min(Math.max(args.limit ?? 20, 1), 100);

    const shifts = await ctx.db
      .query("register_shifts")
      .withIndex("by_restaurant_and_opened_at", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .order("desc")
      .filter((q) => q.eq(q.field("status"), "closed"))
      .take(limit);

    // Enrich with user names
    const enrichedShifts = await Promise.all(
      shifts.map(async (shift) => {
        const openedByUser = await ctx.db.get(shift.opened_by);
        const closedByUser = shift.closed_by
          ? await ctx.db.get(shift.closed_by)
          : null;

        return {
          ...shift,
          opened_by_name: openedByUser
            ? `${openedByUser.first_name} ${openedByUser.last_name}`
            : "Unknown",
          closed_by_name: closedByUser
            ? `${closedByUser.first_name} ${closedByUser.last_name}`
            : undefined,
        };
      })
    );

    return enrichedShifts;
  },
});

/**
 * Get full detail of a shift including its reports.
 */
export const getShiftDetail = query({
  args: {
    shiftId: v.id("register_shifts"),
  },
  handler: async (ctx, args) => {
    const shift = await ctx.db.get(args.shiftId);
    if (!shift) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Shift not found",
      });
    }

    await requirePermission(ctx, shift.restaurant_id, "register");

    // Get reports for this shift
    const reports = await ctx.db
      .query("register_reports")
      .withIndex("by_shift_id", (q) => q.eq("shift_id", args.shiftId))
      .collect();

    // Enrich with user names
    const openedByUser = await ctx.db.get(shift.opened_by);
    const closedByUser = shift.closed_by
      ? await ctx.db.get(shift.closed_by)
      : null;

    const enrichedReports = await Promise.all(
      reports.map(async (report) => {
        const generatedByUser = await ctx.db.get(report.generated_by);
        return {
          ...report,
          generated_by_name: generatedByUser
            ? `${generatedByUser.first_name} ${generatedByUser.last_name}`
            : "Unknown",
        };
      })
    );

    return {
      ...shift,
      opened_by_name: openedByUser
        ? `${openedByUser.first_name} ${openedByUser.last_name}`
        : "Unknown",
      closed_by_name: closedByUser
        ? `${closedByUser.first_name} ${closedByUser.last_name}`
        : undefined,
      reports: enrichedReports,
    };
  },
});

/**
 * Get X/Z reports for a shift.
 */
export const getReportsByShift = query({
  args: {
    shiftId: v.id("register_shifts"),
  },
  handler: async (ctx, args) => {
    const shift = await ctx.db.get(args.shiftId);
    if (!shift) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Shift not found",
      });
    }

    await requirePermission(ctx, shift.restaurant_id, "register");

    const reports = await ctx.db
      .query("register_reports")
      .withIndex("by_shift_id", (q) => q.eq("shift_id", args.shiftId))
      .collect();

    // Enrich with user names
    return await Promise.all(
      reports.map(async (report) => {
        const generatedByUser = await ctx.db.get(report.generated_by);
        return {
          ...report,
          generated_by_name: generatedByUser
            ? `${generatedByUser.first_name} ${generatedByUser.last_name}`
            : "Unknown",
        };
      })
    );
  },
});

/**
 * Get cash exits ("salidas") for a shift.
 */
export const getCashExitsByShift = query({
  args: {
    shiftId: v.id("register_shifts"),
  },
  handler: async (ctx, args) => {
    const shift = await ctx.db.get(args.shiftId);
    if (!shift) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Shift not found",
      });
    }

    await requirePermission(ctx, shift.restaurant_id, "register");

    const entries = await ctx.db
      .query("register_cash_exits")
      .withIndex("by_shift_id", (q) => q.eq("shift_id", args.shiftId))
      .order("desc")
      .collect();

    const enriched = await Promise.all(
      entries.map(async (entry) => {
        const createdByUser = await ctx.db.get(entry.created_by);
        return {
          ...entry,
          created_by_name: createdByUser
            ? `${createdByUser.first_name} ${createdByUser.last_name}`
            : "Unknown",
        };
      })
    );

    const totalAmount = entries.reduce((sum, entry) => sum + entry.amount, 0);

    return {
      exits: enriched,
      totalAmount,
    };
  },
});

/**
 * Get cash entries ("entradas") for a shift.
 */
export const getCashEntriesByShift = query({
  args: {
    shiftId: v.id("register_shifts"),
  },
  handler: async (ctx, args) => {
    const shift = await ctx.db.get(args.shiftId);
    if (!shift) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Shift not found",
      });
    }

    await requirePermission(ctx, shift.restaurant_id, "register");

    const entries = await ctx.db
      .query("register_cash_entries")
      .withIndex("by_shift_id", (q) => q.eq("shift_id", args.shiftId))
      .order("desc")
      .collect();

    const enriched = await Promise.all(
      entries.map(async (entry) => {
        const createdByUser = await ctx.db.get(entry.created_by);
        return {
          ...entry,
          created_by_name: createdByUser
            ? `${createdByUser.first_name} ${createdByUser.last_name}`
            : "Unknown",
        };
      })
    );

    const totalAmount = entries.reduce((sum, entry) => sum + entry.amount, 0);

    return {
      entries: enriched,
      totalAmount,
    };
  },
});

/**
 * Get menu items available to log internal consumption.
 * Returns items with default unit price/cost candidates.
 */
export const getInternalConsumptionItems = query({
  args: {
    restaurantId: v.id("restaurants"),
    search: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "register");

    const limit = Math.min(Math.max(args.limit ?? 200, 1), 500);
    const search = args.search?.trim().toLowerCase();

    let items = await ctx.db
      .query("items")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();

    // Internal consumption must allow items without recipe configuration.
    // If recipe/ingredients are missing, staff can still register the record
    // with manual cost/price overrides.
    items = items.filter((item) => item.is_available);

    if (search) {
      items = items.filter((item) =>
        item.name.toLowerCase().includes(search) ||
        (item.description?.toLowerCase().includes(search) ?? false)
      );
    }

    return items
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, limit)
      .map((item) => ({
        _id: item._id,
        name: item.name,
        price: item.price,
        calculated_cost: item.calculated_cost ?? 0,
        has_recipe: item.has_recipe === true,
      }));
  },
});

/**
 * Get internal consumptions logged for a shift.
 */
export const getInternalConsumptionsByShift = query({
  args: {
    shiftId: v.id("register_shifts"),
  },
  handler: async (ctx, args) => {
    const shift = await ctx.db.get(args.shiftId);
    if (!shift) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Shift not found",
      });
    }

    await requirePermission(ctx, shift.restaurant_id, "register");

    const entries = await ctx.db
      .query("register_internal_consumptions")
      .withIndex("by_shift_id", (q) => q.eq("shift_id", args.shiftId))
      .order("desc")
      .collect();

    const enriched = await Promise.all(
      entries.map(async (entry) => {
        const createdByUser = await ctx.db.get(entry.created_by);
        const consumedByUser = entry.consumed_by_user_id
          ? await ctx.db.get(entry.consumed_by_user_id)
          : null;

        const createdByName = createdByUser
          ? `${createdByUser.first_name} ${createdByUser.last_name}`.trim() ||
            createdByUser.email
          : "Unknown";
        const consumedByName =
          entry.consumed_by_name ||
          (consumedByUser
            ? `${consumedByUser.first_name} ${consumedByUser.last_name}`.trim() ||
              consumedByUser.email
            : createdByName);

        return {
          ...entry,
          created_by_name: createdByName,
          consumed_by_name: consumedByName,
          is_paid_by_employee: entry.is_paid_by_employee ?? true,
        };
      })
    );

    const totals = entries.reduce(
      (acc, entry) => {
        const isPaid = entry.is_paid_by_employee ?? true;
        acc.totalCost += entry.total_cost;
        acc.totalValue += entry.total_value;
        acc.totalQuantity += entry.quantity;
        if (isPaid) {
          acc.paidValue += entry.total_value;
          acc.paidCount += 1;
        } else {
          acc.unpaidValue += entry.total_value;
          acc.unpaidCount += 1;
        }
        return acc;
      },
      {
        totalCost: 0,
        totalValue: 0,
        totalQuantity: 0,
        paidValue: 0,
        unpaidValue: 0,
        paidCount: 0,
        unpaidCount: 0,
      }
    );

    return {
      consumptions: enriched,
      totalCost: totals.totalCost,
      totalValue: totals.totalValue,
      totalQuantity: totals.totalQuantity,
      paidValue: totals.paidValue,
      unpaidValue: totals.unpaidValue,
      paidCount: totals.paidCount,
      unpaidCount: totals.unpaidCount,
    };
  },
});

// =============================================================================
// MUTATIONS
// =============================================================================

/**
 * Open a new register shift.
 * Enforces max 1 open shift per restaurant.
 */
export const openShift = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    openingCash: v.number(), // In cents
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "register");
    const user = await requireCurrentUser(ctx);
    return register.openShift(ctx, {
      restaurantId: args.restaurantId,
      openingCashCents: args.openingCash,
      actor: { kind: "user", userId: user._id },
    });
  },
});

/**
 * Register a manual cash exit ("salida") during an open shift.
 */
export const createCashExit = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    shiftId: v.id("register_shifts"),
    amount: v.number(),
    description: v.string(),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "register");
    const user = await requireCurrentUser(ctx);
    const id = await register.recordCashMovement(ctx, {
      restaurantId: args.restaurantId,
      shiftId: args.shiftId,
      direction: "exit",
      amountCents: args.amount,
      description: args.description,
      notes: args.notes,
      actor: { kind: "user", userId: user._id },
    });
    return await ctx.db.get(id as Id<"register_cash_exits">);
  },
});

/**
 * Register a manual cash entry ("entrada") during an open shift.
 */
export const createCashEntry = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    shiftId: v.id("register_shifts"),
    amount: v.number(),
    description: v.string(),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "register");
    const user = await requireCurrentUser(ctx);
    const id = await register.recordCashMovement(ctx, {
      restaurantId: args.restaurantId,
      shiftId: args.shiftId,
      direction: "entry",
      amountCents: args.amount,
      description: args.description,
      notes: args.notes,
      actor: { kind: "user", userId: user._id },
    });
    return await ctx.db.get(id as Id<"register_cash_entries">);
  },
});

/**
 * Register an internal consumption during an open shift.
 * Tracks cost/value and deducts stock only when the item has an active recipe
 * with ingredient rows configured.
 */
export const createInternalConsumption = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    shiftId: v.id("register_shifts"),
    itemId: v.id("items"),
    employeeUserId: v.optional(v.id("users")),
    isPaidByEmployee: v.optional(v.boolean()),
    quantity: v.number(),
    unitCost: v.optional(v.number()),
    unitPrice: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "register");
    const user = await requireCurrentUser(ctx);
    const id = await register.recordInternalConsumption(ctx, {
      restaurantId: args.restaurantId,
      shiftId: args.shiftId,
      itemId: args.itemId,
      quantity: args.quantity,
      consumedByUserId: args.employeeUserId ?? user._id,
      paidByEmployee: args.isPaidByEmployee ?? true,
      unitCostCents: args.unitCost,
      unitPriceCents: args.unitPrice,
      notes: args.notes,
      source: "register",
      actor: { kind: "user", userId: user._id },
    });
    return await ctx.db.get(id);
  },
});

/**
 * Generate an X report snapshot.
 * Only one X report per shift is allowed. If one already exists, it is replaced
 * with a fresh snapshot so the data is always current.
 */
export const generateXReport = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    shiftId: v.id("register_shifts"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "register");
    const user = await requireCurrentUser(ctx);
    const shift = await ctx.db.get(args.shiftId);
    if (!shift || shift.restaurant_id !== args.restaurantId) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Shift not found" });
    }
    if (shift.status !== "open") {
      throw new ConvexError({ code: "BAD_REQUEST", message: "Cannot generate X report for a closed shift" });
    }
    const summary = await computeShiftSummary(ctx, shift);
    // Every X is a new snapshot; earlier ones are kept (spec 5.5).
    return register.generateXReport(ctx, {
      restaurantId: args.restaurantId,
      shiftId: args.shiftId,
      summary,
      actor: { kind: "user", userId: user._id },
    });
  },
});

/**
 * Close a shift (Z closing).
 * Computes expected cash, saves Z report, and closes the shift.
 */
export const closeShift = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    shiftId: v.id("register_shifts"),
    cashDenominationBreakdown: cashDenominationBreakdownValidator,
    countedCardTotal: v.number(),
    notes: v.optional(v.string()),
    /** Close despite active table sessions or unpaid orders. Must say why. */
    force: v.optional(v.object({ reason: v.string() })),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "register");
    const user = await requireCurrentUser(ctx);
    const shift = await ctx.db.get(args.shiftId);
    if (!shift || shift.restaurant_id !== args.restaurantId) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Shift not found" });
    }
    if (shift.status !== "open") {
      throw new ConvexError({ code: "BAD_REQUEST", message: "Shift is already closed" });
    }
    const summary = await computeShiftSummary(ctx, shift);
    return register.closeShift(ctx, {
      restaurantId: args.restaurantId,
      shiftId: args.shiftId,
      summary,
      cashDenominationBreakdown: args.cashDenominationBreakdown,
      countedCardTotalCents: args.countedCardTotal,
      notes: args.notes,
      force: args.force,
      actor: { kind: "user", userId: user._id },
    });
  },
});

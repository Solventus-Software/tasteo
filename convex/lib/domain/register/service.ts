/**
 * Register application service.
 *
 * Spec 5.5 and 6.4. The shift is the register day; money is attributed to it
 * through the payment ledger (`session_payment_transactions.shift_id`, stamped
 * by the Payments service at the moment the money moved), never through order
 * timestamps. Cash entries, exits and internal consumption are ledgers of
 * their own. The Z report is a fold over those ledgers, snapshotted once.
 *
 * Facts: ShiftOpened, CashEntryRecorded, CashExitRecorded,
 *        InternalConsumptionRecorded, XReportGenerated, ShiftClosed.
 *
 * Shifts closed before the ledger existed have no rows with their id; their
 * reports keep being computed by the legacy created_at window (registerShifts.ts)
 * so history stays readable. `summary_source` on shifts and reports says which.
 */
import { ConvexError } from "convex/values";
import type { Doc, Id } from "../../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../../_generated/server";
import { emit, type Actor } from "../events";

type DbCtx = QueryCtx | MutationCtx;

export interface ShiftSummary {
  subtotal: number;
  total_sales: number;
  total_orders: number;
  sales_cash: number;
  sales_card: number;
  sales_digital: number;
  card_tips_total: number;
  card_collected_total: number;
  cash_exits_total: number;
  cash_entries_total: number;
  refunds_total: number;
  refunds_cash: number;
  refunds_card: number;
  discount_total: number;
  discount_cash: number;
  discount_card: number;
  total_tax: number;
  internal_consumption_total_cost: number;
  internal_consumption_total_value: number;
  internal_consumption_paid_value_total: number;
  internal_consumption_unpaid_value_total: number;
  internal_consumption_count: number;
  internal_consumption_paid_count: number;
  internal_consumption_unpaid_count: number;
  average_ticket: number;
  summary_source: "ledger" | "legacy";
}

function extractVat(grossCents: number, vatRate: number): number {
  const rate = vatRate / 100;
  return grossCents - Math.round(grossCents / (1 + rate));
}

async function sumBy<T extends { amount: number }>(rows: T[]): Promise<number> {
  return rows.reduce((s, r) => s + r.amount, 0);
}

export async function shiftCashMovements(ctx: DbCtx, shiftId: Id<"register_shifts">) {
  const [entries, exits] = await Promise.all([
    ctx.db.query("register_cash_entries").withIndex("by_shift_id", (q) => q.eq("shift_id", shiftId)).collect(),
    ctx.db.query("register_cash_exits").withIndex("by_shift_id", (q) => q.eq("shift_id", shiftId)).collect(),
  ]);
  return { entriesTotal: await sumBy(entries), exitsTotal: await sumBy(exits) };
}

export async function shiftInternalConsumption(ctx: DbCtx, shiftId: Id<"register_shifts">) {
  const rows = await ctx.db
    .query("register_internal_consumptions")
    .withIndex("by_shift_id", (q) => q.eq("shift_id", shiftId))
    .collect();
  const acc = { totalCost: 0, totalValue: 0, count: 0, paidValue: 0, unpaidValue: 0, paidCount: 0, unpaidCount: 0 };
  for (const r of rows) {
    const paid = r.is_paid_by_employee ?? true;
    acc.totalCost += r.total_cost;
    acc.totalValue += r.total_value;
    acc.count += 1;
    if (paid) {
      acc.paidValue += r.total_value;
      acc.paidCount += 1;
    } else {
      acc.unpaidValue += r.total_value;
      acc.unpaidCount += 1;
    }
  }
  return acc;
}

/**
 * Fold the payment ledger for a shift. Returns null when the shift has no
 * ledger rows and is already closed (a legacy shift), so the caller can fall
 * back to the created_at computation for historical reports.
 */
export async function computeShiftSummaryFromLedger(
  ctx: DbCtx,
  shift: Doc<"register_shifts">
): Promise<ShiftSummary | null> {
  const rows = await ctx.db
    .query("session_payment_transactions")
    .withIndex("by_shift_id", (q) => q.eq("shift_id", shift._id))
    .collect();
  if (rows.length === 0 && shift.status === "closed" && shift.summary_source !== "ledger") {
    return null;
  }

  const restaurant = await ctx.db.get(shift.restaurant_id);
  const vatRate = restaurant?.default_vat_rate ?? (restaurant?.tax_rate || 10);

  let salesCash = 0;
  let salesCard = 0;
  let salesDigital = 0;
  let cardTips = 0;
  let refundsTotal = 0;
  let refundsCash = 0;
  let refundsCard = 0;
  let discountTotal = 0;
  let discountCash = 0;
  let discountCard = 0;
  const paidOrders = new Set<string>();

  for (const row of rows) {
    const method = row.payment_method ?? "cash";
    const charged = row.charged_amount ?? 0;
    const kind = row.kind ?? "payment";

    if (kind === "refund") {
      const amount = -charged;
      refundsTotal += amount;
      if (method === "cash") refundsCash += amount;
      else if (method === "card") refundsCard += amount;
      continue;
    }

    // payments and reversals net into sales by method
    if (method === "cash") salesCash += charged;
    else if (method === "card") salesCard += charged;
    else salesDigital += charged;

    if (kind === "payment") {
      const discount = row.discount_amount ?? 0;
      discountTotal += discount;
      if (method === "cash") discountCash += discount;
      else if (method === "card") discountCard += discount;
      if (method === "card") cardTips += Math.max(0, (row.amount_total ?? charged) - charged);
      if (row.order_id) paidOrders.add(row.order_id);
      if (charged > 0) {
        const allocations = await ctx.db
          .query("session_payment_allocations")
          .withIndex("by_transaction_id", (q) => q.eq("transaction_id", row._id))
          .collect();
        for (const a of allocations) if (a.order_id) paidOrders.add(a.order_id);
      }
    }
  }

  const totalSales = salesCash + salesCard + salesDigital;
  const { entriesTotal, exitsTotal } = await shiftCashMovements(ctx, shift._id);
  const ic = await shiftInternalConsumption(ctx, shift._id);
  const totalOrders = paidOrders.size;

  return {
    subtotal: totalSales + discountTotal,
    total_sales: totalSales,
    total_orders: totalOrders,
    sales_cash: salesCash,
    sales_card: salesCard,
    sales_digital: salesDigital,
    card_tips_total: cardTips,
    card_collected_total: salesCard + cardTips - refundsCard,
    cash_exits_total: exitsTotal,
    cash_entries_total: entriesTotal,
    refunds_total: refundsTotal,
    refunds_cash: refundsCash,
    refunds_card: refundsCard,
    discount_total: discountTotal,
    discount_cash: discountCash,
    discount_card: discountCard,
    total_tax: extractVat(Math.max(0, totalSales), vatRate),
    internal_consumption_total_cost: ic.totalCost,
    internal_consumption_total_value: ic.totalValue,
    internal_consumption_paid_value_total: ic.paidValue,
    internal_consumption_unpaid_value_total: ic.unpaidValue,
    internal_consumption_count: ic.count,
    internal_consumption_paid_count: ic.paidCount,
    internal_consumption_unpaid_count: ic.unpaidCount,
    average_ticket: totalOrders > 0 ? Math.round(totalSales / totalOrders) : 0,
    summary_source: "ledger",
  };
}

/**
 * expected_cash = opening + cash sales + entries − cash refunds − exits
 *               + internal consumption paid by staff (they put cash in the drawer)
 * expected_card = card sales + card tips − card refunds
 */
export function expectedTotals(shift: Doc<"register_shifts">, s: ShiftSummary) {
  return {
    expectedCash:
      shift.opening_cash +
      s.sales_cash +
      s.cash_entries_total -
      s.refunds_cash -
      s.cash_exits_total +
      s.internal_consumption_paid_value_total,
    expectedCard: s.sales_card + s.card_tips_total - s.refunds_card,
  };
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

export async function openShift(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants">; openingCashCents: number; actor: Actor & { kind: "user" } }
): Promise<Id<"register_shifts">> {
  const existing = await ctx.db
    .query("register_shifts")
    .withIndex("by_restaurant_and_status", (q) => q.eq("restaurant_id", args.restaurantId).eq("status", "open"))
    .first();
  if (existing) {
    throw new ConvexError({ code: "CONFLICT", message: "A shift is already open for this restaurant" });
  }
  const last = await ctx.db
    .query("register_shifts")
    .withIndex("by_restaurant_and_opened_at", (q) => q.eq("restaurant_id", args.restaurantId))
    .order("desc")
    .first();
  const now = Date.now();
  const shiftId = await ctx.db.insert("register_shifts", {
    restaurant_id: args.restaurantId,
    shift_number: (last?.shift_number ?? 0) + 1,
    status: "open",
    opening_cash: args.openingCashCents,
    opened_by: args.actor.userId,
    opened_at: now,
    summary_source: "ledger",
  });
  await emit(ctx, {
    aggregateType: "shift",
    aggregateId: shiftId,
    restaurantId: args.restaurantId,
    actor: args.actor,
    occurredAt: now,
    shiftId,
    fact: "ShiftOpened",
    payload: { openingCashCents: args.openingCashCents },
  });
  return shiftId;
}

async function requireOpenShift(
  ctx: MutationCtx,
  restaurantId: Id<"restaurants">,
  shiftId: Id<"register_shifts">
): Promise<Doc<"register_shifts">> {
  const shift = await ctx.db.get(shiftId);
  if (!shift) throw new ConvexError({ code: "NOT_FOUND", message: "Shift not found" });
  if (shift.restaurant_id !== restaurantId) {
    throw new ConvexError({ code: "FORBIDDEN", message: "Shift does not belong to this restaurant" });
  }
  if (shift.status !== "open") {
    throw new ConvexError({ code: "BAD_REQUEST", message: "Cannot operate on a closed shift" });
  }
  return shift;
}

export async function recordCashMovement(
  ctx: MutationCtx,
  args: {
    restaurantId: Id<"restaurants">;
    shiftId: Id<"register_shifts">;
    direction: "entry" | "exit";
    amountCents: number;
    description: string;
    notes?: string;
    actor: Actor & { kind: "user" };
  }
): Promise<Id<"register_cash_entries"> | Id<"register_cash_exits">> {
  const shift = await requireOpenShift(ctx, args.restaurantId, args.shiftId);
  const amount = Math.round(args.amountCents);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ConvexError({ code: "BAD_REQUEST", message: "Amount must be greater than 0" });
  }
  const description = args.description.trim();
  if (!description) {
    throw new ConvexError({ code: "BAD_REQUEST", message: "Description is required" });
  }
  const now = Date.now();
  const doc = {
    restaurant_id: args.restaurantId,
    shift_id: shift._id,
    amount,
    description,
    notes: args.notes?.trim() || undefined,
    created_by: args.actor.userId,
    created_at: now,
  };
  const id =
    args.direction === "entry"
      ? await ctx.db.insert("register_cash_entries", doc)
      : await ctx.db.insert("register_cash_exits", doc);
  await emit(ctx, {
    aggregateType: "shift",
    aggregateId: shift._id,
    restaurantId: args.restaurantId,
    actor: args.actor,
    occurredAt: now,
    shiftId: shift._id,
    fact: args.direction === "entry" ? "CashEntryRecorded" : "CashExitRecorded",
    payload: { id, amountCents: amount, description },
  });
  return id;
}

export interface InternalConsumptionRecordedPayload {
  consumptionId: Id<"register_internal_consumptions">;
  itemId: Id<"items">;
  quantity: number;
  paidByEmployee: boolean;
  totalValueCents: number;
  totalCostCents: number;
  source: "register" | "checkout";
}

/**
 * One implementation for the register screen and the checkout path. Stock is
 * deducted by the Inventory policy on InternalConsumptionRecorded (shared
 * algorithm, settings-gated, auto-86 aware).
 */
export async function recordInternalConsumption(
  ctx: MutationCtx,
  args: {
    restaurantId: Id<"restaurants">;
    shiftId: Id<"register_shifts">;
    itemId: Id<"items">;
    itemName?: string;
    quantity: number;
    consumedByUserId: Id<"users">;
    paidByEmployee: boolean;
    unitCostCents?: number;
    unitPriceCents?: number;
    notes?: string;
    source: "register" | "checkout";
    actor: Actor & { kind: "user" };
  }
): Promise<Id<"register_internal_consumptions">> {
  const shift = await requireOpenShift(ctx, args.restaurantId, args.shiftId);
  if (!Number.isFinite(args.quantity) || args.quantity <= 0) {
    throw new ConvexError({ code: "BAD_REQUEST", message: "Quantity must be greater than 0" });
  }
  const item = await ctx.db.get(args.itemId);
  if (!item || item.restaurant_id !== args.restaurantId) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Item not found" });
  }
  const staff = await ctx.db
    .query("restaurant_staff")
    .withIndex("by_user_and_restaurant", (q) => q.eq("user_id", args.consumedByUserId).eq("restaurant_id", args.restaurantId))
    .unique();
  if (!staff || !staff.is_active) {
    throw new ConvexError({ code: "BAD_REQUEST", message: "Selected employee is not active in this restaurant" });
  }
  const consumedBy = await ctx.db.get(args.consumedByUserId);
  if (!consumedBy) throw new ConvexError({ code: "NOT_FOUND", message: "Selected employee not found" });

  const unitCost = Math.round(args.unitCostCents ?? item.calculated_cost ?? 0);
  const unitPrice = Math.round(args.unitPriceCents ?? item.price ?? 0);
  if (!Number.isFinite(unitCost) || unitCost < 0) {
    throw new ConvexError({ code: "BAD_REQUEST", message: "Unit cost must be a valid non-negative number" });
  }
  if (!Number.isFinite(unitPrice) || unitPrice < 0) {
    throw new ConvexError({ code: "BAD_REQUEST", message: "Unit price must be a valid non-negative number" });
  }
  const now = Date.now();
  const totalCost = Math.round(unitCost * args.quantity);
  const totalValue = Math.round(unitPrice * args.quantity);
  const consumptionId = await ctx.db.insert("register_internal_consumptions", {
    restaurant_id: args.restaurantId,
    shift_id: shift._id,
    item_id: item._id,
    item_name: args.itemName ?? item.name,
    consumed_by_user_id: args.consumedByUserId,
    consumed_by_name: `${consumedBy.first_name ?? ""} ${consumedBy.last_name ?? ""}`.trim() || consumedBy.email,
    is_paid_by_employee: args.paidByEmployee,
    quantity: args.quantity,
    unit_cost: unitCost,
    unit_price: unitPrice,
    total_cost: totalCost,
    total_value: totalValue,
    cost_overridden: args.unitCostCents !== undefined,
    price_overridden: args.unitPriceCents !== undefined,
    notes: args.notes?.trim() || undefined,
    created_by: args.actor.userId,
    created_at: now,
  });
  await emit<"InternalConsumptionRecorded", InternalConsumptionRecordedPayload>(ctx, {
    aggregateType: "shift",
    aggregateId: shift._id,
    restaurantId: args.restaurantId,
    actor: args.actor,
    occurredAt: now,
    shiftId: shift._id,
    fact: "InternalConsumptionRecorded",
    payload: {
      consumptionId,
      itemId: item._id,
      quantity: args.quantity,
      paidByEmployee: args.paidByEmployee,
      totalValueCents: totalValue,
      totalCostCents: totalCost,
      source: args.source,
    },
  });
  return consumptionId;
}

function reportFields(shift: Doc<"register_shifts">, s: ShiftSummary) {
  const { expectedCash, expectedCard } = expectedTotals(shift, s);
  return {
    subtotal: s.subtotal,
    total_sales: s.total_sales,
    total_orders: s.total_orders,
    sales_cash: s.sales_cash,
    sales_card: s.sales_card,
    sales_digital: s.sales_digital,
    cash_exits_total: s.cash_exits_total,
    cash_entries_total: s.cash_entries_total,
    refunds_total: s.refunds_total,
    refunds_cash: s.refunds_cash,
    refunds_card: s.refunds_card,
    discount_total: s.discount_total,
    discount_cash: s.discount_cash,
    discount_card: s.discount_card,
    total_tax: s.total_tax,
    internal_consumption_total_cost: s.internal_consumption_total_cost,
    internal_consumption_total_value: s.internal_consumption_total_value,
    internal_consumption_paid_value_total: s.internal_consumption_paid_value_total,
    internal_consumption_unpaid_value_total: s.internal_consumption_unpaid_value_total,
    internal_consumption_count: s.internal_consumption_count,
    internal_consumption_paid_count: s.internal_consumption_paid_count,
    internal_consumption_unpaid_count: s.internal_consumption_unpaid_count,
    opening_cash: shift.opening_cash,
    expected_cash: expectedCash,
    expected_card: expectedCard,
    card_tips_total: s.card_tips_total,
    average_ticket: s.average_ticket,
    summary_source: s.summary_source,
  };
}

/** X report: a new snapshot every time; earlier X reports are kept. */
export async function generateXReport(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants">; shiftId: Id<"register_shifts">; summary: ShiftSummary; actor: Actor & { kind: "user" } }
): Promise<Id<"register_reports">> {
  const shift = await requireOpenShift(ctx, args.restaurantId, args.shiftId);
  const now = Date.now();
  const reportId = await ctx.db.insert("register_reports", {
    restaurant_id: args.restaurantId,
    shift_id: shift._id,
    report_type: "x",
    generated_by: args.actor.userId,
    generated_at: now,
    ...reportFields(shift, args.summary),
  });
  await emit(ctx, {
    aggregateType: "shift",
    aggregateId: shift._id,
    restaurantId: args.restaurantId,
    actor: args.actor,
    occurredAt: now,
    shiftId: shift._id,
    fact: "XReportGenerated",
    payload: { reportId, totalSales: args.summary.total_sales },
  });
  return reportId;
}

export interface CloseShiftBlocker {
  activeSessions: number;
  unpaidOrders: number;
}

/** What would stop a clean close (spec 5.5). Bounded by the shift's own window. */
export async function findCloseBlockers(
  ctx: DbCtx,
  shift: Doc<"register_shifts">
): Promise<CloseShiftBlocker> {
  const activeSessions = await ctx.db
    .query("table_sessions")
    .withIndex("by_restaurant_and_status", (q) => q.eq("restaurant_id", shift.restaurant_id).eq("status", "active"))
    .collect();
  const ordersSinceOpen = await ctx.db
    .query("orders")
    .withIndex("by_restaurant_and_created_at", (q) =>
      q.eq("restaurant_id", shift.restaurant_id).gte("created_at", shift.opened_at)
    )
    .collect();
  const unpaid = ordersSinceOpen.filter(
    (o) => o.status !== "cancelled" && (o.payment_status ?? "pending") === "pending"
  );
  return { activeSessions: activeSessions.length, unpaidOrders: unpaid.length };
}

export const CASH_DENOMINATION_CENTS: Record<string, number> = {
  bill_500: 50000,
  bill_200: 20000,
  bill_100: 10000,
  bill_50: 5000,
  bill_20: 2000,
  bill_10: 1000,
  bill_5: 500,
  coin_2: 200,
  coin_1: 100,
  coin_050: 50,
  coin_020: 20,
  coin_010: 10,
  coin_005: 5,
  coin_002: 2,
  coin_001: 1,
};

export function countCash(breakdown: Record<string, number>): number {
  return Object.entries(CASH_DENOMINATION_CENTS).reduce((sum, [k, cents]) => sum + (breakdown[k] ?? 0) * cents, 0);
}

export async function closeShift(
  ctx: MutationCtx,
  args: {
    restaurantId: Id<"restaurants">;
    shiftId: Id<"register_shifts">;
    summary: ShiftSummary;
    cashDenominationBreakdown: Doc<"register_shifts">["cash_denomination_breakdown"] & Record<string, number>;
    countedCardTotalCents: number;
    notes?: string;
    /** Close despite open sessions / unpaid orders; must say why. */
    force?: { reason: string };
    actor: Actor & { kind: "user" };
  }
): Promise<Id<"register_shifts">> {
  const shift = await requireOpenShift(ctx, args.restaurantId, args.shiftId);
  if (!Number.isFinite(args.countedCardTotalCents) || args.countedCardTotalCents < 0) {
    throw new ConvexError({ code: "BAD_REQUEST", message: "Counted card total must be a valid non-negative number" });
  }

  const blockers = await findCloseBlockers(ctx, shift);
  if ((blockers.activeSessions > 0 || blockers.unpaidOrders > 0) && !args.force?.reason?.trim()) {
    throw new ConvexError({
      code: "SHIFT_HAS_OPEN_WORK",
      message: `Cannot close: ${blockers.activeSessions} active table session(s) and ${blockers.unpaidOrders} unpaid order(s). Settle or cancel them, or close with a reason.`,
      activeSessions: blockers.activeSessions,
      unpaidOrders: blockers.unpaidOrders,
    });
  }

  const countedCash = countCash(args.cashDenominationBreakdown);
  const countedCard = Math.max(0, Math.round(args.countedCardTotalCents));
  const { expectedCash, expectedCard } = expectedTotals(shift, args.summary);
  const difference = countedCash - expectedCash;
  const cardDifference = countedCard - expectedCard;
  const closedAt = Date.now();
  const fields = reportFields(shift, args.summary);

  await ctx.db.insert("register_reports", {
    restaurant_id: args.restaurantId,
    shift_id: shift._id,
    report_type: "z",
    generated_by: args.actor.userId,
    generated_at: closedAt,
    ...fields,
    counted_cash: countedCash,
    difference,
    counted_card: countedCard,
    card_difference: cardDifference,
    cash_denomination_breakdown: args.cashDenominationBreakdown,
    notes: args.notes,
  });

  // Report-only fields stay off the shift document.
  const { opening_cash: _o, expected_cash: _ec, expected_card: _ecd, average_ticket: _avg, ...snapshot } = fields;
  await ctx.db.patch(shift._id, {
    status: "closed",
    closing_cash_counted: countedCash,
    closing_cash_expected: expectedCash,
    closing_difference: difference,
    closing_card_counted: countedCard,
    closing_card_expected: expectedCard,
    closing_card_difference: cardDifference,
    closed_by: args.actor.userId,
    closed_at: closedAt,
    cash_denomination_breakdown: args.cashDenominationBreakdown,
    ...snapshot,
    force_close_reason: args.force?.reason?.trim() || undefined,
    notes: args.notes,
  });

  await emit(ctx, {
    aggregateType: "shift",
    aggregateId: shift._id,
    restaurantId: args.restaurantId,
    actor: args.actor,
    occurredAt: closedAt,
    shiftId: shift._id,
    fact: "ShiftClosed",
    payload: {
      totalSales: args.summary.total_sales,
      expectedCash,
      countedCash,
      difference,
      expectedCard,
      countedCard,
      cardDifference,
      forced: Boolean(args.force),
      blockers,
    },
  });
  return shift._id;
}

/** A drawer nobody counted (automatic closes). */
export const UNCOUNTED_DRAWER: Doc<"register_shifts">["cash_denomination_breakdown"] & Record<string, number> = {
  bill_500: 0,
  bill_200: 0,
  bill_100: 0,
  bill_50: 0,
  bill_20: 0,
  bill_10: 0,
  bill_5: 0,
  coin_2: 0,
  coin_1: 0,
  coin_050: 0,
  coin_020: 0,
  coin_010: 0,
  coin_005: 0,
  coin_002: 0,
  coin_001: 0,
};

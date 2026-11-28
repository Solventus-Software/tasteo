import { recordPayment, syncOrderSettlement } from "./domain";
import { ConvexError } from "convex/values";
import { Doc, Id } from "../_generated/dataModel";
import { MutationCtx, QueryCtx } from "../lib/server";
import {
} from "../invoices";
import {
  buildSplitSelectionForTarget,
  computeNextSplitShareAmount,
} from "./splitPeople";

export type ItemPaymentToProcess = {
  orderItemId: Id<"order_items">;
  quantityToPay: number;
};

export type PaidItemForInvoiceLine = {
  orderId: Id<"orders">;
  orderItemId?: Id<"order_items">;
  menuItemName: string;
  quantityPaid: number;
  unitPrice: number;
  totalPrice: number;
};

export type SplitQuoteComputation = {
  shareAmount: number;
  remainingDue: number;
  remainingPeople: number;
  quoteHash: string;
  recommendedItems: ItemPaymentToProcess[];
  recommendedTotal: number;
};

export type SplitPlanScope = {
  sessionId: Id<"table_sessions">;
  scopeOrderId?: Id<"orders">;
};

type SplitUnit = {
  orderId: Id<"orders">;
  orderItemId: Id<"order_items">;
  unitPrice: number;
};

export type RemainingDueOrderEntry = {
  order: Doc<"orders">;
  orderItems: Doc<"order_items">[];
  remainingDue: number;
  effectiveOrderTotal: number;
  effectivePaidFromItems: number;
  peopleAllocatedAmount: number;
};

/**
 * Resolve display name for order items.
 * Wildcard items use special instructions as the custom item name.
 */
export function getOrderItemDisplayName(
  menuItem: Doc<"items"> | null,
  specialInstructions?: string | null
): string {
  if (menuItem?.item_type === "wildcard") {
    const customName = specialInstructions?.trim();
    if (customName) return customName;
  }
  return menuItem?.name ?? "Unknown Item";
}

/**
 * Convert base paid amount (before discount) to effective paid amount
 * after applying order-level discount proportionally across the order.
 */
export function calculateEffectivePaidAmount(
  basePaidAmount: number,
  orderTotalAmount: number,
  orderDiscountAmount: number
): number {
  if (orderTotalAmount <= 0) return 0;
  const paidClamped = Math.max(0, Math.min(basePaidAmount, orderTotalAmount));
  const discountClamped = Math.max(0, Math.min(orderDiscountAmount, orderTotalAmount));
  const effectiveOrderTotal = orderTotalAmount - discountClamped;
  return Math.round((paidClamped / orderTotalAmount) * effectiveOrderTotal);
}

/**
 * Calculate how much should be charged for a new base payment chunk,
 * taking existing order-level discount into account.
 */
export function calculateDiscountAdjustedChunkDue(
  basePaidBefore: number,
  baseToPayNow: number,
  orderTotalAmount: number,
  orderDiscountAmount: number
): number {
  if (baseToPayNow <= 0 || orderTotalAmount <= 0) return 0;

  const effectivePaidBefore = calculateEffectivePaidAmount(
    basePaidBefore,
    orderTotalAmount,
    orderDiscountAmount
  );
  const effectivePaidAfter = calculateEffectivePaidAmount(
    Math.min(orderTotalAmount, basePaidBefore + baseToPayNow),
    orderTotalAmount,
    orderDiscountAmount
  );

  return Math.max(0, effectivePaidAfter - effectivePaidBefore);
}

export function calculateOrderItemsRawBaseTotal(
  orderItems: Array<{ quantity: number; unit_price: number }>
): number {
  return orderItems.reduce((sum, item) => {
    const qty = Math.max(0, item.quantity ?? 0);
    const unit = Math.max(0, item.unit_price ?? 0);
    return sum + qty * unit;
  }, 0);
}

export function normalizePaidBaseToOrderTotal(
  rawPaidBase: number,
  rawOrderItemsBaseTotal: number,
  orderTotalAmount: number
): number {
  if (orderTotalAmount <= 0) return 0;

  const paidRawClamped = Math.max(0, rawPaidBase);
  if (rawOrderItemsBaseTotal <= 0) {
    return Math.min(orderTotalAmount, paidRawClamped);
  }

  const rawClamped = Math.min(paidRawClamped, rawOrderItemsBaseTotal);
  return Math.round((rawClamped / rawOrderItemsBaseTotal) * orderTotalAmount);
}

export function accumulateOrderPaymentBreakdown(
  order: Pick<Doc<"orders">, "cash_amount" | "card_amount">,
  paymentMethod: "cash" | "card" | "digital",
  chargedAmount: number
): { cashAmount?: number; cardAmount?: number } {
  const charge = Math.max(0, Math.round(chargedAmount));
  const currentCash = Math.max(0, order.cash_amount ?? 0);
  const currentCard = Math.max(0, order.card_amount ?? 0);

  let nextCash = currentCash;
  let nextCard = currentCard;
  if (paymentMethod === "cash") {
    nextCash += charge;
  } else if (paymentMethod === "card") {
    nextCard += charge;
  }

  return {
    cashAmount: nextCash > 0 ? nextCash : undefined,
    cardAmount: nextCard > 0 ? nextCard : undefined,
  };
}

function encodeSplitSelection(items: ItemPaymentToProcess[]): string {
  return [...items]
    .sort((a, b) => a.orderItemId.localeCompare(b.orderItemId))
    .map((item) => `${item.orderItemId}:${item.quantityToPay}`)
    .join(",");
}

function buildSplitQuoteHash(input: {
  sessionId: Id<"table_sessions">;
  scopeOrderId?: Id<"orders">;
  splitPlanId: Id<"session_split_plans">;
  version: number;
  remainingDue: number;
  remainingPeople: number;
  shareAmount: number;
  selection: ItemPaymentToProcess[];
}): string {
  return [
    "spq",
    input.sessionId,
    input.scopeOrderId ?? "all",
    input.splitPlanId,
    input.version,
    input.remainingDue,
    input.remainingPeople,
    input.shareAmount,
    encodeSplitSelection(input.selection),
  ].join("|");
}

async function getPeopleAllocatedAmountByOrderForScope(
  ctx: QueryCtx | MutationCtx,
  scope: SplitPlanScope
): Promise<Map<string, number>> {
  const transactions = await ctx.db
    .query("session_payment_transactions")
    .withIndex("by_table_session_id", (q) => q.eq("table_session_id", scope.sessionId))
    .collect();

  const peopleTransactions = transactions.filter(
    (transaction) => transaction.payment_mode === "people"
  );
  const totalsByOrder = new Map<string, number>();

  for (const transaction of peopleTransactions) {
    let allocations = await ctx.db
      .query("session_payment_allocations")
      .withIndex("by_transaction_id", (q) =>
        q.eq("transaction_id", transaction._id)
      )
      .collect();

    // Backward compatibility for rows written before transaction_id was populated.
    if (allocations.length === 0) {
      allocations = await ctx.db
        .query("session_payment_allocations")
        .filter((q) =>
          q.eq(q.field("payment_transaction_id"), transaction._id)
        )
        .collect();
    }

    for (const allocation of allocations) {
      const orderId = allocation.order_id;
      if (!orderId) continue;
      if (scope.scopeOrderId && orderId !== scope.scopeOrderId) {
        continue;
      }
      // Item-level allocations are handled through paid_quantity progress.
      // Only order-level people allocations should reduce remaining due here.
      if (allocation.order_item_id) continue;
      const allocatedAmount = allocation.allocated_amount ?? 0;
      if (allocatedAmount <= 0) continue;

      const key = orderId.toString();
      totalsByOrder.set(key, (totalsByOrder.get(key) ?? 0) + allocatedAmount);
    }
  }

  return totalsByOrder;
}

export async function getRemainingDueOrderEntriesForScope(
  ctx: QueryCtx | MutationCtx,
  scope: SplitPlanScope
): Promise<{ entries: RemainingDueOrderEntry[]; totalRemainingDue: number }> {
  const orders = await ctx.db
    .query("orders")
    .withIndex("by_table_session_id", (q) => q.eq("table_session_id", scope.sessionId))
    .filter((q) => q.neq(q.field("status"), "cancelled"))
    .collect();

  const scopedOrders = scope.scopeOrderId
    ? orders.filter((order) => order._id === scope.scopeOrderId)
    : orders;

  const peopleAllocatedByOrder = await getPeopleAllocatedAmountByOrderForScope(
    ctx,
    scope
  );

  const entries: RemainingDueOrderEntry[] = [];
  let totalRemainingDue = 0;

  for (const order of scopedOrders) {
    const orderItems = await ctx.db
      .query("order_items")
      .withIndex("by_order_id", (q) => q.eq("order_id", order._id))
      .collect();

    const orderTotal = order.total_amount ?? 0;
    const orderDiscount = Math.max(
      0,
      Math.min(order.discount_amount ?? 0, orderTotal)
    );
    const effectiveOrderTotal = Math.max(0, orderTotal - orderDiscount);

    const rawOrderItemsBaseTotal = calculateOrderItemsRawBaseTotal(orderItems);
    const rawPaidBaseFromItems = orderItems.reduce((sum, item) => {
      const paidQty = item.paid_quantity ?? 0;
      if (paidQty <= 0) return sum;
      return sum + paidQty * item.unit_price;
    }, 0);
    const normalizedPaidBaseFromItems = normalizePaidBaseToOrderTotal(
      rawPaidBaseFromItems,
      rawOrderItemsBaseTotal,
      orderTotal
    );
    const effectivePaidFromItems = calculateEffectivePaidAmount(
      normalizedPaidBaseFromItems,
      orderTotal,
      orderDiscount
    );

    const peopleAllocatedAmount = peopleAllocatedByOrder.get(order._id.toString()) ?? 0;
    const remainingDue = Math.max(
      0,
      effectiveOrderTotal - effectivePaidFromItems - peopleAllocatedAmount
    );

    entries.push({
      order,
      orderItems,
      remainingDue,
      effectiveOrderTotal,
      effectivePaidFromItems,
      peopleAllocatedAmount,
    });
    totalRemainingDue += remainingDue;
  }

  return { entries, totalRemainingDue };
}

async function getUnpaidUnitsForSplitScope(
  ctx: QueryCtx | MutationCtx,
  scope: SplitPlanScope
): Promise<{ units: SplitUnit[]; totalUnpaid: number }> {
  const { entries, totalRemainingDue } = await getRemainingDueOrderEntriesForScope(
    ctx,
    scope
  );

  const units: SplitUnit[] = [];
  for (const entry of entries) {
    for (const item of entry.orderItems) {
      const paidQty = item.paid_quantity ?? 0;
      const unpaidQty = item.quantity - paidQty;
      if (unpaidQty <= 0) continue;

      for (let i = 0; i < unpaidQty; i++) {
        units.push({
          orderId: entry.order._id,
          orderItemId: item._id,
          unitPrice: item.unit_price,
        });
      }
    }
  }

  return { units, totalUnpaid: totalRemainingDue };
}

export async function getActiveSplitPeoplePlan(
  ctx: QueryCtx | MutationCtx,
  scope: SplitPlanScope
) {
  const plans = await ctx.db
    .query("session_split_plans")
    .withIndex("by_table_session_and_status", (q) =>
      q.eq("table_session_id", scope.sessionId).eq("status", "active")
    )
    .collect();

  return (
    plans.find(
      (plan) =>
        plan.mode === "people" &&
        ((scope.scopeOrderId && plan.scope_order_id === scope.scopeOrderId) ||
          (!scope.scopeOrderId && !plan.scope_order_id))
    ) ?? null
  );
}

export async function computeSplitPeopleQuote(
  ctx: QueryCtx | MutationCtx,
  input: {
    scope: SplitPlanScope;
    splitPlanId: Id<"session_split_plans">;
    splitPlanVersion: number;
    remainingPeopleCount: number;
  }
): Promise<SplitQuoteComputation> {
  const { units, totalUnpaid } = await getUnpaidUnitsForSplitScope(ctx, input.scope);
  const remainingPeople = Math.max(1, input.remainingPeopleCount);
  const shareAmount = computeNextSplitShareAmount(totalUnpaid, remainingPeople);
  const selectionResult = buildSplitSelectionForTarget(
    units,
    Math.max(1, shareAmount)
  );
  const recommendedItems: ItemPaymentToProcess[] = selectionResult.recommendedItems.map(
    (item) => ({
      orderItemId: item.orderItemId as Id<"order_items">,
      quantityToPay: item.quantityToPay,
    })
  );
  const recommendedTotal = selectionResult.recommendedTotal;

  const quoteHash = buildSplitQuoteHash({
    sessionId: input.scope.sessionId,
    scopeOrderId: input.scope.scopeOrderId,
    splitPlanId: input.splitPlanId,
    version: input.splitPlanVersion,
    remainingDue: totalUnpaid,
    remainingPeople,
    shareAmount,
    selection: recommendedItems,
  });

  return {
    shareAmount,
    remainingDue: totalUnpaid,
    remainingPeople,
    quoteHash,
    recommendedItems,
    recommendedTotal,
  };
}

export async function recordSessionPaymentTransaction(
  ctx: MutationCtx,
  input: {
    sessionId: Id<"table_sessions">;
    scopeOrderId?: Id<"orders">;
    splitPlanId?: Id<"session_split_plans">;
    paymentMethod: "cash" | "card" | "digital";
    paymentMode: "all" | "items" | "people";
    grossAllocatedAmount: number;
    discountAmount?: number;
    chargedAmount: number;
    tipAmount?: number;
    personSequence?: number;
    userId: Id<"users">;
    paidItems: PaidItemForInvoiceLine[];
    orderAmountAllocations?: Array<{
      orderId: Id<"orders">;
      amount: number;
      description?: string;
    }>;
  }
) {
  // Thin adapter over the Payments service (the payment ledger has one writer).
  const session = await ctx.db.get(input.sessionId);
  if (!session) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Session not found" });
  }
  return recordPayment(ctx, {
    restaurantId: session.restaurant_id,
    sessionId: input.sessionId,
    scopeOrderId: input.scopeOrderId,
    splitPlanId: input.splitPlanId,
    method: input.paymentMethod,
    mode: input.paymentMode,
    grossAllocatedCents: input.grossAllocatedAmount,
    discountCents: input.discountAmount,
    chargedCents: input.chargedAmount,
    tipCents: input.tipAmount,
    personSequence: input.personSequence,
    actor: { kind: "user", userId: input.userId },
    allocations: [
      ...input.paidItems.map((paidItem) => ({
        orderId: paidItem.orderId,
        orderItemId: paidItem.orderItemId,
        amountCents: paidItem.totalPrice,
        sourceType: "item" as const,
        description: paidItem.menuItemName,
      })),
      ...(input.orderAmountAllocations ?? [])
        .filter((a) => a.amount > 0)
        .map((a) => ({
          orderId: a.orderId,
          amountCents: a.amount,
          sourceType: "fee" as const,
          description: a.description ?? "Split por persona",
        })),
    ],
  });
}

export async function refreshActiveSplitPlanSnapshotsAfterPayment(
  ctx: MutationCtx,
  input: {
    sessionId: Id<"table_sessions">;
    userId: Id<"users">;
    peoplePaidPlanId?: Id<"session_split_plans">;
    peoplePaidInitialRemainingPeopleCount?: number;
  }
) {
  const now = Date.now();
  const activePlans = await ctx.db
    .query("session_split_plans")
    .withIndex("by_table_session_and_status", (q) =>
      q.eq("table_session_id", input.sessionId).eq("status", "active")
    )
    .collect();

  for (const plan of activePlans) {
    if (plan.mode !== "people") continue;

    const scope: SplitPlanScope = {
      sessionId: input.sessionId,
      scopeOrderId: plan.scope_order_id,
    };
    const { totalUnpaid } = await getUnpaidUnitsForSplitScope(ctx, scope);

    let remainingPeopleCount = plan.remaining_people_count ?? 0;
    let paidPeopleCount = plan.paid_people_count ?? 0;
    if (input.peoplePaidPlanId && plan._id === input.peoplePaidPlanId) {
      const beforeCount =
        input.peoplePaidInitialRemainingPeopleCount !== undefined &&
        input.peoplePaidInitialRemainingPeopleCount > 0
          ? input.peoplePaidInitialRemainingPeopleCount
          : remainingPeopleCount;
      remainingPeopleCount = Math.max(0, beforeCount - 1);
      paidPeopleCount += 1;
    }

    const hasRemainingDue = totalUnpaid > 0;
    if (hasRemainingDue && remainingPeopleCount <= 0) {
      remainingPeopleCount = 1;
    }

    const nextShare = hasRemainingDue
      ? computeNextSplitShareAmount(totalUnpaid, Math.max(1, remainingPeopleCount))
      : 0;

    await ctx.db.patch(plan._id, {
      status: hasRemainingDue ? "active" : "completed",
      remaining_people_count: remainingPeopleCount,
      paid_people_count: paidPeopleCount,
      remaining_due_snapshot: totalUnpaid,
      next_share_snapshot: nextShare,
      version: (plan.version ?? 0) + 1,
      last_quote_hash: undefined,
      updated_by: input.userId,
      updated_at: now,
    });
  }
}

export type ProcessSelectedItemsPaymentResult = {
  totalPaidAmount: number;
  discountAmount?: number;
  newlyAppliedDiscount: number;
  itemsUpdated: number;
  ordersAffected: number;
  partialPaymentId: string;
  ordersFullyPaid: Id<"orders">[];
  paidItemsForInvoice: PaidItemForInvoiceLine[];
  invoice?: {
    invoiceId: Id<"invoices">;
    invoiceNumber: string;
    success: boolean;
    error?: string;
  };
};

export async function processSelectedItemsPaymentInternal(
  ctx: MutationCtx,
  input: {
    session: Doc<"table_sessions">;
    userId: Id<"users">;
    itemsToProcess: ItemPaymentToProcess[];
    paymentMethod: "cash" | "card" | "digital";
    discountAmount?: number;
    scopeOrderId?: Id<"orders">;
  }
): Promise<ProcessSelectedItemsPaymentResult> {
  const { session, userId } = input;
  const now = Date.now();
  const partialPaymentId = `pp_${now}_${Math.random().toString(36).substring(2, 9)}`;

  const sessionOrders = await ctx.db
    .query("orders")
    .withIndex("by_table_session_id", (q) => q.eq("table_session_id", session._id))
    .collect();

  const sessionOrderIds = new Set(sessionOrders.map((order) => order._id.toString()));
  if (input.scopeOrderId && !sessionOrderIds.has(input.scopeOrderId)) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Scope order does not belong to this session",
    });
  }

  const affectedOrderIds = new Set<string>();
  const paidRawAmountByOrder = new Map<string, number>();
  const rawPaidBaseBeforeByOrder = new Map<string, number>();
  const rawOrderItemsBaseTotalByOrder = new Map<string, number>();
  const normalizedPaidBaseBeforeByOrder = new Map<string, number>();
  const orderFinancialsByOrder = new Map<
    string,
    { orderTotal: number; existingDiscount: number }
  >();
  const remainingDueBeforeByOrder = new Map<string, number>();
  let itemsUpdated = 0;

  const { entries: remainingDueEntriesBeforePayment } =
    await getRemainingDueOrderEntriesForScope(ctx, {
      sessionId: session._id,
      scopeOrderId: input.scopeOrderId,
    });
  for (const entry of remainingDueEntriesBeforePayment) {
    remainingDueBeforeByOrder.set(entry.order._id.toString(), entry.remainingDue);
  }

  for (const sessionOrder of sessionOrders) {
    const orderItems = await ctx.db
      .query("order_items")
      .withIndex("by_order_id", (q) => q.eq("order_id", sessionOrder._id))
      .collect();

    const rawOrderItemsBaseTotal = calculateOrderItemsRawBaseTotal(orderItems);
    const rawPaidBaseBefore = orderItems.reduce((sum, item) => {
      const paidQty = item.paid_quantity ?? 0;
      if (paidQty <= 0) return sum;
      return sum + paidQty * item.unit_price;
    }, 0);
    const orderTotal = sessionOrder.total_amount ?? 0;

    rawPaidBaseBeforeByOrder.set(sessionOrder._id, rawPaidBaseBefore);
    rawOrderItemsBaseTotalByOrder.set(sessionOrder._id, rawOrderItemsBaseTotal);
    normalizedPaidBaseBeforeByOrder.set(
      sessionOrder._id,
      normalizePaidBaseToOrderTotal(
        rawPaidBaseBefore,
        rawOrderItemsBaseTotal,
        orderTotal
      )
    );
    orderFinancialsByOrder.set(sessionOrder._id, {
      orderTotal,
      existingDiscount: Math.max(
        0,
        Math.min(sessionOrder.discount_amount ?? 0, orderTotal)
      ),
    });
  }

  const selectedItemsForAllocationByOrder = new Map<
    string,
    Array<{
      orderId: Id<"orders">;
      orderItemId: Id<"order_items">;
      menuItemName: string;
      quantityPaid: number;
      unitPrice: number;
      rawTotalPrice: number;
    }>
  >();

  for (const { orderItemId, quantityToPay } of input.itemsToProcess) {
    const orderItem = await ctx.db.get(orderItemId);
    if (!orderItem) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: `Order item ${orderItemId} not found`,
      });
    }

    if (!sessionOrderIds.has(orderItem.order_id.toString())) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: `Order item ${orderItemId} does not belong to this session`,
      });
    }

    if (input.scopeOrderId && orderItem.order_id !== input.scopeOrderId) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Selected item is outside the split scope",
      });
    }

    const currentPaidQty = orderItem.paid_quantity ?? 0;
    const unpaidQty = orderItem.quantity - currentPaidQty;
    if (unpaidQty <= 0) {
      throw new ConvexError({
        code: "CONFLICT",
        message: `Order item ${orderItemId} is already fully paid`,
      });
    }

    if (quantityToPay <= 0) continue;
    if (quantityToPay > unpaidQty) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: `Cannot pay ${quantityToPay} units - only ${unpaidQty} unpaid units remaining`,
      });
    }

    const menuItem = await ctx.db.get(orderItem.menu_item_id);
    const menuItemName = getOrderItemDisplayName(menuItem, orderItem.special_instructions);

    const newPaidQty = currentPaidQty + quantityToPay;
    const isFullyPaid = newPaidQty >= orderItem.quantity;

    await ctx.db.patch(orderItemId, {
      paid_quantity: newPaidQty,
      payment_status: isFullyPaid ? "paid" : "pending",
      paid_at: isFullyPaid ? now : orderItem.paid_at,
      payment_method: input.paymentMethod,
      partial_payment_id: partialPaymentId,
      updated_at: now,
    });

    const itemTotalPrice = quantityToPay * orderItem.unit_price;
    itemsUpdated++;
    affectedOrderIds.add(orderItem.order_id.toString());
    const currentOrderPaidRaw = paidRawAmountByOrder.get(orderItem.order_id.toString()) ?? 0;
    paidRawAmountByOrder.set(orderItem.order_id.toString(), currentOrderPaidRaw + itemTotalPrice);

    const orderIdKey = orderItem.order_id.toString();
    const selectedItems = selectedItemsForAllocationByOrder.get(orderIdKey) ?? [];
    selectedItems.push({
      orderId: orderItem.order_id,
      orderItemId,
      menuItemName,
      quantityPaid: quantityToPay,
      unitPrice: orderItem.unit_price,
      rawTotalPrice: itemTotalPrice,
    });
    selectedItemsForAllocationByOrder.set(orderIdKey, selectedItems);
  }

  await ctx.db.patch(session._id, {
    last_activity_at: now,
    updated_at: now,
  });

  const dueAmountByOrder = new Map<string, number>();
  const chargedAmountByOrder = new Map<string, number>();
  let existingOrderDiscountApplied = 0;
  let totalDueBeforeNewDiscount = 0;
  for (const [orderId, paidRawNow] of paidRawAmountByOrder.entries()) {
    const financials = orderFinancialsByOrder.get(orderId);
    if (!financials) continue;
    const rawPaidBefore = rawPaidBaseBeforeByOrder.get(orderId) ?? 0;
    const rawOrderItemsBaseTotal = rawOrderItemsBaseTotalByOrder.get(orderId) ?? 0;
    const normalizedPaidBefore = normalizedPaidBaseBeforeByOrder.get(orderId) ?? 0;
    const normalizedPaidAfter = normalizePaidBaseToOrderTotal(
      rawPaidBefore + paidRawNow,
      rawOrderItemsBaseTotal,
      financials.orderTotal
    );
    const normalizedChunkBase = Math.max(0, normalizedPaidAfter - normalizedPaidBefore);
    const dueForOrder = calculateDiscountAdjustedChunkDue(
      normalizedPaidBefore,
      normalizedChunkBase,
      financials.orderTotal,
      financials.existingDiscount
    );
    existingOrderDiscountApplied += Math.max(0, normalizedChunkBase - dueForOrder);
    const cappedDue = Math.max(
      0,
      Math.min(remainingDueBeforeByOrder.get(orderId) ?? dueForOrder, dueForOrder)
    );
    dueAmountByOrder.set(orderId, cappedDue);
    chargedAmountByOrder.set(orderId, cappedDue);
    totalDueBeforeNewDiscount += cappedDue;
  }

  const paidItemsForInvoice: PaidItemForInvoiceLine[] = [];
  for (const [orderId, orderDueAmount] of dueAmountByOrder.entries()) {
    if (orderDueAmount <= 0) continue;

    const selectedItems = selectedItemsForAllocationByOrder.get(orderId) ?? [];
    if (selectedItems.length === 0) continue;

    const rawSelectedTotal = selectedItems.reduce(
      (sum, item) => sum + item.rawTotalPrice,
      0
    );
    let remainingOrderDue = orderDueAmount;

    for (let i = 0; i < selectedItems.length; i++) {
      const selectedItem = selectedItems[i];
      const isLast = i === selectedItems.length - 1;
      const proportionalAmount =
        rawSelectedTotal > 0
          ? Math.round((selectedItem.rawTotalPrice / rawSelectedTotal) * orderDueAmount)
          : Math.round(orderDueAmount / selectedItems.length);

      const allocatedAmount = isLast
        ? remainingOrderDue
        : Math.max(0, Math.min(remainingOrderDue, proportionalAmount));
      if (allocatedAmount <= 0) continue;

      paidItemsForInvoice.push({
        orderId: selectedItem.orderId,
        orderItemId: selectedItem.orderItemId,
        menuItemName: selectedItem.menuItemName,
        quantityPaid: selectedItem.quantityPaid,
        unitPrice: selectedItem.unitPrice,
        totalPrice: allocatedAmount,
      });
      remainingOrderDue -= allocatedAmount;
    }
  }

  const clampedDiscount = input.discountAmount
    ? Math.max(0, Math.min(input.discountAmount, totalDueBeforeNewDiscount))
    : 0;
  const totalAfterDiscount = totalDueBeforeNewDiscount - clampedDiscount;
  const totalDiscountApplied = existingOrderDiscountApplied + clampedDiscount;

  if (clampedDiscount > 0 && totalDueBeforeNewDiscount > 0) {
    let remainingDiscount = clampedDiscount;
    const orderEntries = [...dueAmountByOrder.entries()].filter(([, amount]) => amount > 0);
    for (let i = 0; i < orderEntries.length; i++) {
      const [orderId, orderDueAmount] = orderEntries[i];
      const isLast = i === orderEntries.length - 1;
      const orderDiscount = isLast
        ? remainingDiscount
        : Math.round((orderDueAmount / totalDueBeforeNewDiscount) * clampedDiscount);
      remainingDiscount -= orderDiscount;
      chargedAmountByOrder.set(orderId, Math.max(0, orderDueAmount - orderDiscount));
      if (orderDiscount > 0) {
        const financials = orderFinancialsByOrder.get(orderId);
        if (!financials) continue;
        await ctx.db.patch(orderId as Id<"orders">, {
          discount_amount: Math.min(financials.orderTotal, financials.existingDiscount + orderDiscount),
        });
      }
    }
  }

  for (const [orderId, chargedAmount] of chargedAmountByOrder.entries()) {
    if (chargedAmount <= 0) continue;
    const order = sessionOrders.find((entry) => entry._id.toString() === orderId);
    if (!order) continue;

    const breakdown = accumulateOrderPaymentBreakdown(
      order,
      input.paymentMethod,
      chargedAmount
    );

    await ctx.db.patch(order._id, {
      cash_amount: breakdown.cashAmount,
      card_amount: breakdown.cardAmount,
      updated_at: now,
    });
  }

  const ordersFullyPaid: Id<"orders">[] = [];
  const { entries: remainingDueEntriesAfterPayment } =
    await getRemainingDueOrderEntriesForScope(ctx, {
      sessionId: session._id,
      scopeOrderId: input.scopeOrderId,
    });
  const remainingDueAfterMap = new Map(
    remainingDueEntriesAfterPayment.map((entry) => [
      entry.order._id.toString(),
      entry.remainingDue,
    ])
  );

  for (const orderIdStr of affectedOrderIds) {
    const orderId = orderIdStr as Id<"orders">;
    const order = await ctx.db.get(orderId);
    if (!order) continue;

    // payment_status is a projection of the ledger + item progress (spec 5.2).
    const settlement = await syncOrderSettlement(ctx, {
      orderId,
      actor: { kind: "user", userId: input.userId },
      paymentMethod: input.paymentMethod,
    });
    if (settlement.paymentStatus === "paid") {
      ordersFullyPaid.push(orderId);
    }
  }

  // The invoice for this payment is issued by the Invoicing policy when the
  // caller records the ledger row (recordSessionPaymentTransaction).

  return {
    totalPaidAmount: totalAfterDiscount,
    discountAmount: totalDiscountApplied > 0 ? totalDiscountApplied : undefined,
    newlyAppliedDiscount: clampedDiscount,
    itemsUpdated,
    ordersAffected: affectedOrderIds.size,
    partialPaymentId,
    ordersFullyPaid,
    paidItemsForInvoice,
  };
}

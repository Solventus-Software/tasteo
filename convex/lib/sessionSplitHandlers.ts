import { ConvexError } from "convex/values";
import { Id } from "../_generated/dataModel";
import { MutationCtx, QueryCtx } from "../lib/server";
import {
} from "../invoices";
import { requireCurrentUser } from "./auth";
import { invoiceInfoForTransaction, register, syncOrderSettlement } from "./domain";
import { requireFeature } from "./permissions";
import {
  accumulateOrderPaymentBreakdown,
  computeSplitPeopleQuote,
  getActiveSplitPeoplePlan,
  getRemainingDueOrderEntriesForScope,
  ItemPaymentToProcess,
  processSelectedItemsPaymentInternal,
  recordSessionPaymentTransaction,
  refreshActiveSplitPlanSnapshotsAfterPayment,
  SplitPlanScope,
} from "./sessionPayments";
import { computeNextSplitShareAmount } from "./splitPeople";
import { refreshSessionFinancialSummary } from "./sessionSummary";

export async function upsertSplitPeoplePlanHandler(
  ctx: MutationCtx,
  args: {
    sessionId: Id<"table_sessions">;
    scopeOrderId?: Id<"orders">;
    remainingPeopleCount: number;
  }
) {
  const session = await ctx.db.get(args.sessionId);
  if (!session) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Session not found" });
  }
  await requireFeature(ctx, session.restaurant_id, "ordering");
  const user = await requireCurrentUser(ctx);

  if (args.remainingPeopleCount < 1) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "remainingPeopleCount must be at least 1",
    });
  }

  if (args.scopeOrderId) {
    const scopedOrder = await ctx.db.get(args.scopeOrderId);
    if (!scopedOrder || scopedOrder.table_session_id !== args.sessionId) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Scope order does not belong to session",
      });
    }
  }

  const scope: SplitPlanScope = {
    sessionId: args.sessionId,
    scopeOrderId: args.scopeOrderId,
  };
  const existingPlan = await getActiveSplitPeoplePlan(ctx, scope);
  const { totalRemainingDue: totalUnpaid } = await getRemainingDueOrderEntriesForScope(
    ctx,
    scope
  );
  const nextShare = computeNextSplitShareAmount(totalUnpaid, args.remainingPeopleCount);
  const now = Date.now();

  if (existingPlan) {
    await ctx.db.patch(existingPlan._id, {
      mode: "people",
      remaining_people_count: args.remainingPeopleCount,
      remaining_due_snapshot: totalUnpaid,
      next_share_snapshot: nextShare,
      version: (existingPlan.version ?? 0) + 1,
      updated_by: user._id,
      updated_at: now,
    });
    return await ctx.db.get(existingPlan._id);
  }

  const planId = await ctx.db.insert("session_split_plans", {
    table_session_id: args.sessionId,
    scope_order_id: args.scopeOrderId,
    mode: "people",
    status: totalUnpaid > 0 ? "active" : "completed",
    remaining_people_count: args.remainingPeopleCount,
    paid_people_count: 0,
    remaining_due_snapshot: totalUnpaid,
    next_share_snapshot: nextShare,
    version: 1,
    created_by: user._id,
    updated_by: user._id,
    created_at: now,
    updated_at: now,
  });

  return await ctx.db.get(planId);
}

export async function setSplitPeopleRemainingPeopleCountHandler(
  ctx: MutationCtx,
  args: {
    sessionId: Id<"table_sessions">;
    scopeOrderId?: Id<"orders">;
    remainingPeopleCount: number;
  }
) {
  const session = await ctx.db.get(args.sessionId);
  if (!session) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Session not found" });
  }
  await requireFeature(ctx, session.restaurant_id, "ordering");
  const user = await requireCurrentUser(ctx);

  if (args.remainingPeopleCount < 1) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "remainingPeopleCount must be at least 1",
    });
  }

  const scope: SplitPlanScope = {
    sessionId: args.sessionId,
    scopeOrderId: args.scopeOrderId,
  };
  const activePlan = await getActiveSplitPeoplePlan(ctx, scope);
  if (!activePlan) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "No active split-by-people plan found",
    });
  }

  await ctx.db.patch(activePlan._id, {
    remaining_people_count: args.remainingPeopleCount,
    version: (activePlan.version ?? 0) + 1,
    updated_by: user._id,
    updated_at: Date.now(),
  });

  return await ctx.db.get(activePlan._id);
}

export async function getSplitPeoplePlanStateHandler(
  ctx: QueryCtx,
  args: {
    sessionId: Id<"table_sessions">;
    scopeOrderId?: Id<"orders">;
  }
) {
  const session = await ctx.db.get(args.sessionId);
  if (!session) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Session not found" });
  }
  await requireFeature(ctx, session.restaurant_id, "ordering");

  const scope: SplitPlanScope = {
    sessionId: args.sessionId,
    scopeOrderId: args.scopeOrderId,
  };
  const activePlan = await getActiveSplitPeoplePlan(ctx, scope);
  if (activePlan) return activePlan;

  const completedPlans = await ctx.db
    .query("session_split_plans")
    .withIndex("by_table_session_and_status", (q) =>
      q.eq("table_session_id", args.sessionId).eq("status", "completed")
    )
    .collect();

  return (
    completedPlans
      .filter(
        (plan) =>
          plan.mode === "people" &&
          ((args.scopeOrderId && plan.scope_order_id === args.scopeOrderId) ||
            (!args.scopeOrderId && !plan.scope_order_id))
      )
      .sort((a, b) => b.updated_at - a.updated_at)[0] ?? null
  );
}

export async function createSplitPeopleQuoteHandler(
  ctx: MutationCtx,
  args: {
    sessionId: Id<"table_sessions">;
    scopeOrderId?: Id<"orders">;
    remainingPeopleCountOverride?: number;
  }
) {
  const session = await ctx.db.get(args.sessionId);
  if (!session) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Session not found" });
  }
  await requireFeature(ctx, session.restaurant_id, "ordering");

  const scope: SplitPlanScope = {
    sessionId: args.sessionId,
    scopeOrderId: args.scopeOrderId,
  };
  const activePlan = await getActiveSplitPeoplePlan(ctx, scope);
  if (!activePlan) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "No active split-by-people plan found",
    });
  }

  const override = args.remainingPeopleCountOverride;
  if (override !== undefined && override < 1) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "remainingPeopleCountOverride must be at least 1",
    });
  }
  const remainingPeopleCount =
    override && override > 0 ? override : Math.max(1, activePlan.remaining_people_count ?? 1);

  const quote = await computeSplitPeopleQuote(ctx, {
    scope,
    splitPlanId: activePlan._id,
    splitPlanVersion: activePlan.version ?? 1,
    remainingPeopleCount,
  });

  return {
    splitPlanId: activePlan._id,
    splitPlanVersion: activePlan.version ?? 1,
    quoteHash: quote.quoteHash,
    shareAmount: quote.shareAmount,
    remainingDue: quote.remainingDue,
    remainingPeople: quote.remainingPeople,
    recommendedTotal: quote.recommendedTotal,
    recommendedItems: quote.recommendedItems,
    staleFromSnapshot:
      quote.shareAmount !== activePlan.next_share_snapshot ||
      quote.remainingDue !== activePlan.remaining_due_snapshot,
  };
}

function mapOrderItemIdsToPaymentSelections(
  orderItems: Array<Id<"order_items">>,
  orderItemDocs: Array<
    | {
        _id: Id<"order_items">;
        quantity: number;
        paid_quantity?: number;
      }
    | null
  >
): ItemPaymentToProcess[] {
  const selections: ItemPaymentToProcess[] = [];
  for (let i = 0; i < orderItems.length; i++) {
    const orderItem = orderItemDocs[i];
    if (!orderItem) continue;
    const paidQty = orderItem.paid_quantity ?? 0;
    const unpaidQty = orderItem.quantity - paidQty;
    selections.push({ orderItemId: orderItems[i], quantityToPay: unpaidQty });
  }
  return selections;
}

export async function paySelectedItemsHandler(
  ctx: MutationCtx,
  args: {
    sessionId: Id<"table_sessions">;
    scopeOrderId?: Id<"orders">;
    orderItemIds?: Id<"order_items">[];
    items?: ItemPaymentToProcess[];
    paymentMethod: "cash" | "card" | "digital";
    discountAmount?: number;
    tipAmount?: number;
  }
): Promise<{
  totalPaidAmount: number;
  discountAmount?: number;
  itemsUpdated: number;
  ordersAffected: number;
  partialPaymentId: string;
  ordersFullyPaid: Id<"orders">[];
  invoice?: {
    invoiceId: Id<"invoices">;
    invoiceNumber: string;
    success: boolean;
    error?: string;
  };
}> {
  const session = await ctx.db.get(args.sessionId);
  if (!session) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Session not found",
    });
  }

  await requireFeature(ctx, session.restaurant_id, "ordering");

  const user = await requireCurrentUser(ctx);
  const tipAmount = args.tipAmount ? Math.max(0, Math.round(args.tipAmount)) : 0;
  if (tipAmount > 0 && args.paymentMethod !== "card") {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Tips are only supported for card payments",
    });
  }

  let itemsToProcess: ItemPaymentToProcess[];
  if (args.items && args.items.length > 0) {
    itemsToProcess = args.items;
  } else if (args.orderItemIds && args.orderItemIds.length > 0) {
    const orderItemDocs = await Promise.all(
      args.orderItemIds.map((orderItemId) => ctx.db.get(orderItemId))
    );
    itemsToProcess = mapOrderItemIdsToPaymentSelections(args.orderItemIds, orderItemDocs);
  } else {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "No items selected for payment",
    });
  }

  if (itemsToProcess.length === 0) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "No items selected for payment",
    });
  }

  const paymentResult = await processSelectedItemsPaymentInternal(ctx, {
    session,
    userId: user._id,
    itemsToProcess,
    paymentMethod: args.paymentMethod,
    discountAmount: args.discountAmount,
    scopeOrderId: args.scopeOrderId,
  });

  const transactionId = await recordSessionPaymentTransaction(ctx, {
    sessionId: session._id,
    scopeOrderId: args.scopeOrderId,
    paymentMethod: args.paymentMethod,
    paymentMode: "items",
    grossAllocatedAmount: paymentResult.totalPaidAmount + paymentResult.newlyAppliedDiscount,
    discountAmount:
      paymentResult.newlyAppliedDiscount > 0
        ? paymentResult.newlyAppliedDiscount
        : undefined,
    chargedAmount: paymentResult.totalPaidAmount,
    tipAmount:
      args.paymentMethod === "card" && tipAmount > 0
        ? tipAmount
        : undefined,
    userId: user._id,
    paidItems: paymentResult.paidItemsForInvoice,
  });

  await refreshActiveSplitPlanSnapshotsAfterPayment(ctx, {
    sessionId: session._id,
    userId: user._id,
  });

  await refreshSessionFinancialSummary(ctx, session._id);

  return {
    totalPaidAmount: paymentResult.totalPaidAmount,
    discountAmount: paymentResult.discountAmount,
    itemsUpdated: paymentResult.itemsUpdated,
    ordersAffected: paymentResult.ordersAffected,
    partialPaymentId: paymentResult.partialPaymentId,
    ordersFullyPaid: paymentResult.ordersFullyPaid,
    invoice: await invoiceInfoForTransaction(ctx, transactionId),
  };
}

export async function convertSelectedItemsToInternalConsumptionHandler(
  ctx: MutationCtx,
  args: {
    sessionId: Id<"table_sessions">;
    scopeOrderId?: Id<"orders">;
    orderItemIds?: Id<"order_items">[];
    items?: ItemPaymentToProcess[];
  }
): Promise<{
  totalInternalConsumptionCost: number;
  totalInternalConsumptionValue: number;
  itemsUpdated: number;
  ordersAffected: number;
  internalConsumptionBatchId: string;
  ordersFullySettled: Id<"orders">[];
}> {
  const session = await ctx.db.get(args.sessionId);
  if (!session) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Session not found",
    });
  }

  await requireFeature(ctx, session.restaurant_id, "ordering");
  const user = await requireCurrentUser(ctx);

  const openShift = await ctx.db
    .query("register_shifts")
    .withIndex("by_restaurant_and_status", (q) =>
      q.eq("restaurant_id", session.restaurant_id).eq("status", "open")
    )
    .first();

  if (!openShift) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "An open shift is required to register internal consumption",
    });
  }

  let itemsToProcess: ItemPaymentToProcess[];
  if (args.items && args.items.length > 0) {
    itemsToProcess = args.items;
  } else if (args.orderItemIds && args.orderItemIds.length > 0) {
    const orderItemDocs = await Promise.all(
      args.orderItemIds.map((orderItemId) => ctx.db.get(orderItemId))
    );
    itemsToProcess = mapOrderItemIdsToPaymentSelections(args.orderItemIds, orderItemDocs);
  } else {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "No items selected for internal consumption",
    });
  }

  if (itemsToProcess.length === 0) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "No items selected for internal consumption",
    });
  }

  const sessionOrders = await ctx.db
    .query("orders")
    .withIndex("by_table_session_id", (q) => q.eq("table_session_id", session._id))
    .collect();

  const sessionOrderIds = new Set(sessionOrders.map((order) => order._id.toString()));
  if (args.scopeOrderId && !sessionOrderIds.has(args.scopeOrderId)) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Scope order does not belong to this session",
    });
  }

  const batchId = `ic_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  const now = Date.now();

  let itemsUpdated = 0;
  let totalInternalConsumptionCost = 0;
  let totalInternalConsumptionValue = 0;
  const affectedOrderIds = new Set<string>();

  for (const { orderItemId, quantityToPay } of itemsToProcess) {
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

    if (args.scopeOrderId && orderItem.order_id !== args.scopeOrderId) {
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
        message: `Order item ${orderItemId} is already fully settled`,
      });
    }

    if (quantityToPay <= 0) continue;
    if (quantityToPay > unpaidQty) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: `Cannot convert ${quantityToPay} units - only ${unpaidQty} unsettled units remaining`,
      });
    }

    const menuItem = await ctx.db.get(orderItem.menu_item_id);
    if (!menuItem) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: `Menu item ${orderItem.menu_item_id} not found`,
      });
    }

    const itemName =
      menuItem.item_type === "wildcard"
        ? orderItem.special_instructions?.trim() || menuItem.name
        : menuItem.name;
    const unitCost = Math.max(0, Math.round(menuItem.calculated_cost ?? 0));
    const unitPrice = Math.max(0, Math.round(orderItem.unit_price ?? menuItem.price ?? 0));
    const totalCost = unitCost * quantityToPay;
    const totalValue = unitPrice * quantityToPay;
    const newPaidQty = currentPaidQty + quantityToPay;
    const currentInternalConsumptionQty =
      orderItem.internal_consumption_quantity ?? 0;
    const newInternalConsumptionQty =
      currentInternalConsumptionQty + quantityToPay;
    const isFullySettled = newPaidQty >= orderItem.quantity;

    await ctx.db.patch(orderItem._id, {
      paid_quantity: newPaidQty,
      internal_consumption_quantity: newInternalConsumptionQty,
      payment_status: isFullySettled ? "paid" : "pending",
      paid_at: isFullySettled ? now : orderItem.paid_at,
      partial_payment_id: batchId,
      updated_at: now,
    });

    // Register service: one implementation with the register screen; Inventory
    // deducts through its policy (shared algorithm, settings-gated).
    await register.recordInternalConsumption(ctx, {
      restaurantId: session.restaurant_id,
      shiftId: openShift._id,
      itemId: menuItem._id,
      itemName,
      quantity: quantityToPay,
      consumedByUserId: user._id,
      paidByEmployee: false,
      unitCostCents: unitCost,
      unitPriceCents: unitPrice,
      notes: `Registered from checkout for order ${sessionOrders.find((order) => order._id === orderItem.order_id)?.code ?? orderItem.order_id}`,
      source: "checkout",
      actor: { kind: "user", userId: user._id },
    });
    itemsUpdated++;
    totalInternalConsumptionCost += totalCost;
    totalInternalConsumptionValue += totalValue;
    affectedOrderIds.add(orderItem.order_id.toString());
  }

  if (itemsUpdated === 0) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "No items selected for internal consumption",
    });
  }


  await ctx.db.patch(session._id, {
    last_activity_at: now,
    updated_at: now,
  });

  const ordersFullySettled: Id<"orders">[] = [];
  const { entries: remainingDueEntriesAfterSettlement } =
    await getRemainingDueOrderEntriesForScope(ctx, {
      sessionId: session._id,
      scopeOrderId: args.scopeOrderId,
    });
  const remainingDueAfterMap = new Map(
    remainingDueEntriesAfterSettlement.map((entry) => [
      entry.order._id.toString(),
      entry.remainingDue,
    ])
  );

  for (const orderIdStr of affectedOrderIds) {
    const orderId = orderIdStr as Id<"orders">;
    const order = await ctx.db.get(orderId);
    if (!order) continue;

    const remainingDue = remainingDueAfterMap.get(orderIdStr) ?? 0;
    const settlement = await syncOrderSettlement(ctx, {
      orderId,
      actor: { kind: "user", userId: user._id },
    });
    if (settlement.paymentStatus === "paid") {
      ordersFullySettled.push(orderId);
    }
  }

  await refreshActiveSplitPlanSnapshotsAfterPayment(ctx, {
    sessionId: session._id,
    userId: user._id,
  });
  await refreshSessionFinancialSummary(ctx, session._id);

  return {
    totalInternalConsumptionCost,
    totalInternalConsumptionValue,
    itemsUpdated,
    ordersAffected: affectedOrderIds.size,
    internalConsumptionBatchId: batchId,
    ordersFullySettled,
  };
}

export async function paySplitPeopleQuoteHandler(
  ctx: MutationCtx,
  args: {
    sessionId: Id<"table_sessions">;
    scopeOrderId?: Id<"orders">;
    remainingPeopleCount?: number;
    quoteHash: string;
    paymentMethod: "cash" | "card" | "digital";
    discountAmount?: number;
    tipAmount?: number;
  }
): Promise<{
  totalPaidAmount: number;
  discountAmount?: number;
  itemsUpdated: number;
  ordersAffected: number;
  partialPaymentId: string;
  ordersFullyPaid: Id<"orders">[];
  quoteShareAmount: number;
  quoteRemainingDue: number;
  invoice?: {
    invoiceId: Id<"invoices">;
    invoiceNumber: string;
    success: boolean;
    error?: string;
  };
}> {
  const session = await ctx.db.get(args.sessionId);
  if (!session) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Session not found" });
  }
  await requireFeature(ctx, session.restaurant_id, "ordering");
  const user = await requireCurrentUser(ctx);
  const tipAmount = args.tipAmount ? Math.max(0, Math.round(args.tipAmount)) : 0;
  if (tipAmount > 0 && args.paymentMethod !== "card") {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Tips are only supported for card payments",
    });
  }

  const scope: SplitPlanScope = {
    sessionId: args.sessionId,
    scopeOrderId: args.scopeOrderId,
  };
  if (args.remainingPeopleCount !== undefined && args.remainingPeopleCount < 1) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "remainingPeopleCount must be at least 1",
    });
  }
  const activePlan = await getActiveSplitPeoplePlan(ctx, scope);
  if (!activePlan) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "No active split-by-people plan found",
    });
  }

  const quote = await computeSplitPeopleQuote(ctx, {
    scope,
    splitPlanId: activePlan._id,
    splitPlanVersion: activePlan.version ?? 1,
    remainingPeopleCount:
      args.remainingPeopleCount && args.remainingPeopleCount > 0
        ? args.remainingPeopleCount
        : Math.max(1, activePlan.remaining_people_count ?? 1),
  });

  if (quote.quoteHash !== args.quoteHash) {
    throw new ConvexError({
      code: "CONFLICT",
      message: "Split quote is stale. Please request a new quote.",
    });
  }

  if (quote.remainingDue <= 0 || quote.shareAmount <= 0) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "No amount pending payment for split quote",
    });
  }

  const partialPaymentId = `sp_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  const { entries: remainingDueEntriesBeforePayment } =
    await getRemainingDueOrderEntriesForScope(ctx, scope);
  const payableEntries = remainingDueEntriesBeforePayment.filter(
    (entry) => entry.remainingDue > 0
  );
  if (payableEntries.length === 0) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "No amount pending payment for split quote",
    });
  }

  const grossShareAmount = Math.max(0, Math.min(quote.shareAmount, quote.remainingDue));
  const clampedDiscount = args.discountAmount
    ? Math.max(0, Math.min(args.discountAmount, grossShareAmount))
    : 0;
  const chargedAmount = Math.max(0, grossShareAmount - clampedDiscount);

  const grossByOrder = new Map<string, number>();
  let remainingGross = grossShareAmount;
  const sortedEntries = [...payableEntries].sort(
    (a, b) => a.order.created_at - b.order.created_at
  );
  for (const entry of sortedEntries) {
    if (remainingGross <= 0) break;
    const allocation = Math.min(entry.remainingDue, remainingGross);
    if (allocation <= 0) continue;
    grossByOrder.set(entry.order._id.toString(), allocation);
    remainingGross -= allocation;
  }

  if (grossByOrder.size === 0) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Unable to allocate split payment amount",
    });
  }

  const chargedByOrder = new Map<string, number>();
  if (clampedDiscount > 0) {
    let remainingDiscount = clampedDiscount;
    const orderEntries = [...grossByOrder.entries()].filter(([, amount]) => amount > 0);
    for (let i = 0; i < orderEntries.length; i++) {
      const [orderId, grossForOrder] = orderEntries[i];
      const isLast = i === orderEntries.length - 1;
      const discountForOrder = isLast
        ? remainingDiscount
        : Math.round((grossForOrder / grossShareAmount) * clampedDiscount);
      const boundedDiscount = Math.max(0, Math.min(grossForOrder, discountForOrder));
      remainingDiscount -= boundedDiscount;

      const order = payableEntries.find(
        (entry) => entry.order._id.toString() === orderId
      )?.order;
      if (order && boundedDiscount > 0) {
        const orderTotal = order.total_amount ?? 0;
        const existingDiscount = Math.max(
          0,
          Math.min(order.discount_amount ?? 0, orderTotal)
        );
        await ctx.db.patch(order._id, {
          discount_amount: Math.min(orderTotal, existingDiscount + boundedDiscount),
        });
      }

      chargedByOrder.set(orderId, Math.max(0, grossForOrder - boundedDiscount));
    }
  } else {
    for (const [orderId, grossForOrder] of grossByOrder.entries()) {
      chargedByOrder.set(orderId, grossForOrder);
    }
  }

  for (const [orderId, chargedAmount] of chargedByOrder.entries()) {
    if (chargedAmount <= 0) continue;
    const order = payableEntries.find(
      (entry) => entry.order._id.toString() === orderId
    )?.order;
    if (!order) continue;

    const breakdown = accumulateOrderPaymentBreakdown(
      order,
      args.paymentMethod,
      chargedAmount
    );

    await ctx.db.patch(order._id, {
      cash_amount: breakdown.cashAmount,
      card_amount: breakdown.cardAmount,
      updated_at: Date.now(),
    });
  }

  const personSequence = (activePlan.paid_people_count ?? 0) + 1;

  const orderAmountAllocations = [...chargedByOrder.entries()]
    .filter(([, amount]) => amount > 0)
    .map(([orderId, amount]) => ({
      orderId: orderId as Id<"orders">,
      amount,
      description: `Split persona #${personSequence}`,
    }));

  const transactionId = await recordSessionPaymentTransaction(ctx, {
    sessionId: session._id,
    scopeOrderId: args.scopeOrderId,
    splitPlanId: activePlan._id,
    paymentMethod: args.paymentMethod,
    paymentMode: "people",
    grossAllocatedAmount: grossShareAmount,
    discountAmount: clampedDiscount > 0 ? clampedDiscount : undefined,
    chargedAmount,
    tipAmount:
      args.paymentMethod === "card" && tipAmount > 0
        ? tipAmount
        : undefined,
    personSequence,
    userId: user._id,
    paidItems: [],
    orderAmountAllocations,
  });

  const ordersFullyPaid: Id<"orders">[] = [];
  const { entries: remainingDueEntriesAfterPayment } =
    await getRemainingDueOrderEntriesForScope(ctx, scope);
  for (const entry of remainingDueEntriesAfterPayment) {
    const settlement = await syncOrderSettlement(ctx, {
      orderId: entry.order._id,
      actor: { kind: "user", userId: user._id },
      paymentMethod: args.paymentMethod,
    });
    if (settlement.paymentStatus === "paid") {
      ordersFullyPaid.push(entry.order._id);
    }
  }

  // Stamp partial_payment_id on order items for each affected order.
  // This enables the fallback query path in getByOrderIdHandler to discover
  // multi-order invoices via order_items → partial_payment_id → invoice.
  for (const orderId of chargedByOrder.keys()) {
    const orderItems = await ctx.db
      .query("order_items")
      .withIndex("by_order_id", (q) => q.eq("order_id", orderId as Id<"orders">))
      .collect();
    for (const item of orderItems) {
      if (!item.partial_payment_id) {
        await ctx.db.patch(item._id, {
          partial_payment_id: partialPaymentId,
        });
      }
    }
  }

  // Issued by the Invoicing policy when the ledger row above was recorded.
  const invoice = await invoiceInfoForTransaction(ctx, transactionId);

  await refreshActiveSplitPlanSnapshotsAfterPayment(ctx, {
    sessionId: session._id,
    userId: user._id,
    peoplePaidPlanId: activePlan._id,
    peoplePaidInitialRemainingPeopleCount: args.remainingPeopleCount,
  });

  await refreshSessionFinancialSummary(ctx, session._id);

  return {
    totalPaidAmount: chargedAmount,
    discountAmount: clampedDiscount > 0 ? clampedDiscount : undefined,
    itemsUpdated: [...chargedByOrder.values()].filter((amount) => amount > 0).length,
    ordersAffected: grossByOrder.size,
    partialPaymentId,
    ordersFullyPaid,
    quoteShareAmount: quote.shareAmount,
    quoteRemainingDue: quote.remainingDue,
    invoice,
  };
}

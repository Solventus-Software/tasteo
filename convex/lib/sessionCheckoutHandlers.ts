import { ConvexError } from "convex/values";
import { Id } from "../_generated/dataModel";
import { MutationCtx, QueryCtx } from "../lib/server";
import {
} from "../invoices";
import { requireCurrentUser } from "./auth";
import { invoiceInfoForTransaction, syncOrderSettlement } from "./domain";
import { getMenuDishes, type MenuDishInfo } from "./orderCore";
import { requireFeature } from "./permissions";
import {
  accumulateOrderPaymentBreakdown,
  calculateDiscountAdjustedChunkDue,
  calculateOrderItemsRawBaseTotal,
  getOrderItemDisplayName,
  getRemainingDueOrderEntriesForScope,
  normalizePaidBaseToOrderTotal,
  recordSessionPaymentTransaction,
  refreshActiveSplitPlanSnapshotsAfterPayment,
  SplitPlanScope,
} from "./sessionPayments";
import { refreshSessionFinancialSummary } from "./sessionSummary";

type PaymentMethod = "cash" | "card" | "digital";

type UnpaidItemDetail = {
  _id: Id<"order_items">;
  itemName: string;
  quantity: number;
  unpaidQuantity: number;
  paidQuantity: number;
  unitPrice: number;
  totalPrice: number;
  unpaidTotalPrice: number;
  specialInstructions?: string;
  paymentStatus: "pending" | "paid" | undefined;
  options: Array<{
    optionId: Id<"item_options">;
    optionName: string;
    quantity: number;
    priceAdjustment: number;
  }>;
  /** Set when the line is a dish of a set menu. */
  menu?: MenuDishInfo;
};

type UnpaidOrderGroup = {
  orderId: Id<"orders">;
  orderCode: string;
  orderCreatedAt: number;
  items: UnpaidItemDetail[];
  orderTotalUnpaid: number;
};

type InvoiceInfo = {
  orderId: Id<"orders">;
  invoiceId?: Id<"invoices">;
  invoiceNumber?: string;
  success: boolean;
  error?: string;
};

export async function getUnpaidSessionItemsHandler(
  ctx: QueryCtx,
  args: { sessionId: Id<"table_sessions"> }
): Promise<{
  orders: UnpaidOrderGroup[];
  totalUnpaid: number;
  itemCount: number;
}> {
  const session = await ctx.db.get(args.sessionId);
  if (!session) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Session not found",
    });
  }

  await requireFeature(ctx, session.restaurant_id, "ordering");

  const scope: SplitPlanScope = { sessionId: args.sessionId };
  const { entries } = await getRemainingDueOrderEntriesForScope(ctx, scope);

  const result: UnpaidOrderGroup[] = [];
  let totalUnpaid = 0;
  let totalItemCount = 0;

  for (const entry of entries) {
    const order = entry.order;
    const orderItems = entry.orderItems;
    const orderRemainingDue = entry.remainingDue;
    if (orderRemainingDue <= 0) {
      continue;
    }

    const unpaidOrderItems = orderItems.filter((item) => {
      if (item.payment_status === "paid" && item.paid_quantity === undefined) {
        return false;
      }

      const paidQty = item.paid_quantity ?? 0;
      const unpaidQty = item.quantity - paidQty;
      return unpaidQty > 0;
    });

    if (unpaidOrderItems.length === 0) {
      continue;
    }

    const menuDishes = await getMenuDishes(ctx, order._id);

    const items: UnpaidItemDetail[] = [];

    for (const orderItem of unpaidOrderItems) {
      const menuItem = await ctx.db.get(orderItem.menu_item_id);
      const itemName = getOrderItemDisplayName(menuItem, orderItem.special_instructions);

      const orderItemOptions = await ctx.db
        .query("order_item_options")
        .withIndex("by_order_item_id", (q) => q.eq("order_item_id", orderItem._id))
        .collect();

      const options: UnpaidItemDetail["options"] = [];

      for (const optionSelection of orderItemOptions) {
        const option = await ctx.db.get(optionSelection.option_id);
        options.push({
          optionId: optionSelection.option_id,
          optionName: option?.name ?? "Unknown Option",
          quantity: optionSelection.quantity,
          priceAdjustment: optionSelection.price_adjustment,
        });
      }

      const paidQuantity = orderItem.paid_quantity ?? 0;
      const unpaidQuantity = orderItem.quantity - paidQuantity;
      const unpaidTotalPrice = unpaidQuantity * orderItem.unit_price;

      items.push({
        _id: orderItem._id,
        itemName,
        quantity: orderItem.quantity,
        unpaidQuantity,
        paidQuantity,
        unitPrice: orderItem.unit_price,
        totalPrice: orderItem.total_price,
        unpaidTotalPrice,
        specialInstructions: orderItem.special_instructions,
        paymentStatus: orderItem.payment_status,
        options,
        menu: menuDishes.get(orderItem._id),
      });
      totalItemCount += unpaidQuantity;
    }

    result.push({
      orderId: order._id,
      orderCode: order.code ?? `#${order._id.slice(-4).toUpperCase()}`,
      orderCreatedAt: order.created_at,
      items,
      orderTotalUnpaid: orderRemainingDue,
    });
    totalUnpaid += orderRemainingDue;
  }

  result.sort((a, b) => a.orderCreatedAt - b.orderCreatedAt);

  return {
    orders: result,
    totalUnpaid,
    itemCount: totalItemCount,
  };
}

export async function applySessionDiscountHandler(
  ctx: MutationCtx,
  args: {
    sessionId: Id<"table_sessions">;
    discountAmount: number;
  }
): Promise<{
  affectedOrders: number;
  appliedDiscount: number;
  remainingDue: number;
}> {
  const session = await ctx.db.get(args.sessionId);
  if (!session) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Session not found",
    });
  }

  await requireFeature(ctx, session.restaurant_id, "ordering");

  const scope: SplitPlanScope = { sessionId: args.sessionId };
  const { entries } = await getRemainingDueOrderEntriesForScope(ctx, scope);
  if (entries.length === 0) {
    return { affectedOrders: 0, appliedDiscount: 0, remainingDue: 0 };
  }

  const remainingDueByOrder = new Map<string, number>();
  const financialsByOrder = new Map<string, { orderTotal: number; existingDiscount: number }>();
  let totalRemainingDue = 0;

  for (const entry of entries) {
    const order = entry.order;
    const orderTotal = order.total_amount ?? 0;
    const existingDiscount = Math.max(0, Math.min(order.discount_amount ?? 0, orderTotal));
    const remainingDue = entry.remainingDue;

    remainingDueByOrder.set(order._id, remainingDue);
    financialsByOrder.set(order._id, { orderTotal, existingDiscount });
    totalRemainingDue += remainingDue;
  }

  const clampedDiscount = Math.max(0, Math.min(args.discountAmount, totalRemainingDue));
  if (clampedDiscount <= 0 || totalRemainingDue <= 0) {
    return {
      affectedOrders: 0,
      appliedDiscount: 0,
      remainingDue: totalRemainingDue,
    };
  }

  let remainingDiscountToDistribute = clampedDiscount;
  const distributionEntries = [...remainingDueByOrder.entries()].filter(([, due]) => due > 0);
  let affectedOrders = 0;

  for (let i = 0; i < distributionEntries.length; i++) {
    const [orderId, remainingDue] = distributionEntries[i];
    const isLast = i === distributionEntries.length - 1;

    const discountForOrder = isLast
      ? remainingDiscountToDistribute
      : Math.round((remainingDue / totalRemainingDue) * clampedDiscount);

    remainingDiscountToDistribute -= discountForOrder;

    if (discountForOrder <= 0) continue;

    const financials = financialsByOrder.get(orderId);
    if (!financials) continue;

    const nextDiscount = Math.max(
      0,
      Math.min(financials.existingDiscount + discountForOrder, financials.orderTotal)
    );

    await ctx.db.patch(orderId as Id<"orders">, {
      discount_amount: nextDiscount,
    });
    affectedOrders++;
  }

  const { entries: remainingDueEntriesAfterDiscount } = await getRemainingDueOrderEntriesForScope(
    ctx,
    scope
  );
  for (const entry of remainingDueEntriesAfterDiscount) {
    if (entry.order.status === "cancelled") continue;

    // A discount can settle or un-settle an order; the projection decides.
    await syncOrderSettlement(ctx, {
      orderId: entry.order._id,
      actor: { kind: "user", userId: (await requireCurrentUser(ctx))._id },
    });
  }

  await refreshSessionFinancialSummary(ctx, args.sessionId);

  return {
    affectedOrders,
    appliedDiscount: clampedDiscount,
    remainingDue: Math.max(0, totalRemainingDue - clampedDiscount),
  };
}

export async function bulkMarkPaidHandler(
  ctx: MutationCtx,
  args: {
    sessionId: Id<"table_sessions">;
    paymentMethod?: PaymentMethod;
    discountAmount?: number;
    tipAmount?: number;
  }
): Promise<{
  updatedCount: number;
  updatedItemCount: number;
  invoices: InvoiceInfo[];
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

  const orders = await ctx.db
    .query("orders")
    .withIndex("by_table_session_id", (q) => q.eq("table_session_id", args.sessionId))
    .filter((q) =>
      q.and(q.neq(q.field("status"), "cancelled"), q.neq(q.field("payment_status"), "paid"))
    )
    .collect();

  const now = Date.now();
  let updatedOrderCount = 0;
  let updatedItemCount = 0;
  const invoiceResults: InvoiceInfo[] = [];

  const paymentMethod = args.paymentMethod ?? "cash";
  const tipAmount = args.tipAmount ? Math.max(0, Math.round(args.tipAmount)) : 0;
  if (tipAmount > 0 && paymentMethod !== "card") {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Tips are only supported for card payments",
    });
  }

  const allPaidItems: Array<{
    orderId: Id<"orders">;
    orderItemId: Id<"order_items">;
    menuItemName: string;
    quantityPaid: number;
    unitPrice: number;
    totalPrice: number;
  }> = [];
  const paidRawAmountByOrder = new Map<string, number>();
  const rawPaidBaseBeforeByOrder = new Map<string, number>();
  const rawOrderItemsBaseTotalByOrder = new Map<string, number>();
  const normalizedPaidBaseBeforeByOrder = new Map<string, number>();
  const orderFinancialsByOrder = new Map<string, { orderTotal: number; existingDiscount: number }>();
  const remainingDueBeforeByOrder = new Map<string, number>();

  const { entries: remainingDueEntries } = await getRemainingDueOrderEntriesForScope(ctx, {
    sessionId: args.sessionId,
  });
  for (const entry of remainingDueEntries) {
    remainingDueBeforeByOrder.set(entry.order._id.toString(), entry.remainingDue);
  }

  for (const order of orders) {
    await ctx.db.patch(order._id, {
      payment_method: paymentMethod,
      updated_at: now,
    });
    updatedOrderCount++;

    const orderItems = await ctx.db
      .query("order_items")
      .withIndex("by_order_id", (q) => q.eq("order_id", order._id))
      .collect();

    const rawOrderItemsBaseTotal = calculateOrderItemsRawBaseTotal(orderItems);
    const rawPaidBaseBefore = orderItems.reduce((sum, item) => {
      const paidQty = item.paid_quantity ?? 0;
      if (paidQty <= 0) return sum;
      return sum + paidQty * item.unit_price;
    }, 0);
    const orderTotal = order.total_amount ?? 0;
    rawPaidBaseBeforeByOrder.set(order._id, rawPaidBaseBefore);
    rawOrderItemsBaseTotalByOrder.set(order._id, rawOrderItemsBaseTotal);
    normalizedPaidBaseBeforeByOrder.set(
      order._id,
      normalizePaidBaseToOrderTotal(rawPaidBaseBefore, rawOrderItemsBaseTotal, orderTotal)
    );
    orderFinancialsByOrder.set(order._id, {
      orderTotal,
      existingDiscount: Math.max(0, Math.min(order.discount_amount ?? 0, orderTotal)),
    });

    for (const item of orderItems) {
      const paidQty = item.paid_quantity ?? 0;
      const unpaidQty = item.quantity - paidQty;

      if (unpaidQty > 0) {
        await ctx.db.patch(item._id, {
          payment_status: "paid",
          paid_quantity: item.quantity,
          paid_at: now,
          payment_method: paymentMethod,
        });
        updatedItemCount++;

        const menuItem = await ctx.db.get(item.menu_item_id);
        const menuItemName = getOrderItemDisplayName(menuItem, item.special_instructions);
        const itemTotalPrice = unpaidQty * item.unit_price;

        allPaidItems.push({
          orderId: order._id,
          orderItemId: item._id,
          menuItemName,
          quantityPaid: unpaidQty,
          unitPrice: item.unit_price,
          totalPrice: itemTotalPrice,
        });
        const currentOrderPaidRaw = paidRawAmountByOrder.get(order._id) ?? 0;
        paidRawAmountByOrder.set(order._id, currentOrderPaidRaw + itemTotalPrice);
      }
    }
  }

  // Every line is now marked paid; project payment_status from that state
  // (sets paid_at, writes history, emits OrderPaid, commits the order).
  for (const order of orders) {
    await syncOrderSettlement(ctx, {
      orderId: order._id,
      actor: { kind: "user", userId: user._id },
      paymentMethod,
    });
  }

  const dueAmountByOrder = new Map<string, number>();
  const normalizedChunkBaseByOrder = new Map<string, number>();
  const chargedAmountByOrder = new Map<string, number>();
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
    normalizedChunkBaseByOrder.set(orderId, normalizedChunkBase);
    const dueForOrder = calculateDiscountAdjustedChunkDue(
      normalizedPaidBefore,
      normalizedChunkBase,
      financials.orderTotal,
      financials.existingDiscount
    );
    const cappedDue = Math.max(
      0,
      Math.min(remainingDueBeforeByOrder.get(orderId) ?? dueForOrder, dueForOrder)
    );
    dueAmountByOrder.set(orderId, cappedDue);
    chargedAmountByOrder.set(orderId, cappedDue);
    totalDueBeforeNewDiscount += cappedDue;
  }
  const totalPaidBaseAmount = [...normalizedChunkBaseByOrder.values()].reduce(
    (sum, value) => sum + value,
    0
  );
  const existingDiscountApplied = Math.max(0, totalPaidBaseAmount - totalDueBeforeNewDiscount);

  const clampedDiscount = args.discountAmount
    ? Math.max(0, Math.min(args.discountAmount, totalDueBeforeNewDiscount))
    : 0;
  const totalAfterDiscount = totalDueBeforeNewDiscount - clampedDiscount;
  const totalDiscountApplied = existingDiscountApplied + clampedDiscount;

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

  for (const order of orders) {
    const chargedAmount = chargedAmountByOrder.get(order._id.toString()) ?? 0;
    if (chargedAmount <= 0) continue;

    const breakdown = accumulateOrderPaymentBreakdown(
      order,
      paymentMethod,
      chargedAmount
    );

    await ctx.db.patch(order._id, {
      cash_amount: breakdown.cashAmount,
      card_amount: breakdown.cardAmount,
      updated_at: now,
    });
  }

  // Every payment is a ledger row, whatever the method (spec 6.2 PaymentRecorded).
  // Item allocations make the invoice the policy issues line-accurate.
  if (orders.length > 0) {
    const transactionId = await recordSessionPaymentTransaction(ctx, {
      sessionId: args.sessionId,
      paymentMethod,
      paymentMode: "all",
      grossAllocatedAmount: totalDueBeforeNewDiscount,
      discountAmount: clampedDiscount > 0 ? clampedDiscount : undefined,
      chargedAmount: totalAfterDiscount,
      tipAmount,
      userId: user._id,
      paidItems: allPaidItems,
    });
    const info = await invoiceInfoForTransaction(ctx, transactionId);
    invoiceResults.push(
      info.success
        ? { orderId: orders[0]._id, invoiceId: info.invoiceId, invoiceNumber: info.invoiceNumber, success: true }
        : { orderId: orders[0]._id, success: false, error: info.error }
    );
  }

  await ctx.db.patch(args.sessionId, {
    last_activity_at: now,
    updated_at: now,
  });

  await refreshActiveSplitPlanSnapshotsAfterPayment(ctx, {
    sessionId: args.sessionId,
    userId: user._id,
  });

  await refreshSessionFinancialSummary(ctx, args.sessionId);

  return {
    updatedCount: updatedOrderCount,
    updatedItemCount,
    invoices: invoiceResults,
  };
}

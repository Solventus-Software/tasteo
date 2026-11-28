/**
 * Payments application service.
 *
 * Spec 5.2 and 6.2: every movement of money is one row in
 * `session_payment_transactions` (the payment ledger) with its allocations,
 * stamped with the open register shift and the settlement instant. An order's
 * `payment_status` is a projection of that ledger and of item-level progress,
 * recomputed here and nowhere else.
 *
 * Facts:
 *   PaymentRecorded         a positive transaction (kind "payment")
 *   RefundIssued            a negative transaction (kind "refund")
 *   PaymentReverted         a negative transaction undoing a payment (kind "reversal")
 *   OrderSettlementChanged  payment_status moved (pending ↔ paid)
 *   OrderPaid               settlement reached paid
 *
 * The table name keeps its historical `session_` prefix; since step 3 the
 * session is optional so quick sales and refunds live in the same ledger.
 */
import { ConvexError } from "convex/values";
import type { Doc, Id } from "../../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../../_generated/server";
import { getOrderItemDisplayName, getRemainingDueOrderEntriesForScope } from "../../sessionPayments";
import { emit, type Actor } from "../events";
import { commitOrderOnPayment } from "../ordering/service";

export type PaymentMethod = "cash" | "card" | "digital";
export type PaymentMode = "all" | "items" | "people";
export type TransactionKind = "payment" | "refund" | "reversal";

export interface PaymentAllocationInput {
  orderId?: Id<"orders">;
  orderItemId?: Id<"order_items">;
  amountCents: number;
  sourceType: "item" | "fee" | "adjustment";
  description?: string;
  metadata?: Record<string, unknown>;
}

export interface RecordPaymentInput {
  restaurantId: Id<"restaurants">;
  sessionId?: Id<"table_sessions">;
  /** Primary order for standalone payments, refunds and reversals. */
  orderId?: Id<"orders">;
  scopeOrderId?: Id<"orders">;
  splitPlanId?: Id<"session_split_plans">;
  kind?: TransactionKind;
  method: PaymentMethod;
  mode: PaymentMode;
  grossAllocatedCents: number;
  discountCents?: number;
  chargedCents: number;
  tipCents?: number;
  personSequence?: number;
  providerReference?: string;
  allocations: PaymentAllocationInput[];
  actor: Actor;
  metadata?: Record<string, unknown>;
}

export interface PaymentRecordedPayload {
  transactionId: Id<"session_payment_transactions">;
  kind: TransactionKind;
  orderIds: Id<"orders">[];
  sessionId?: Id<"table_sessions">;
  chargedCents: number;
  tipCents: number;
  discountCents: number;
  method: PaymentMethod;
  mode: PaymentMode;
  shiftId?: Id<"register_shifts">;
  paidAt: number;
}

/** The register shift open right now for a restaurant, if any (decision D3). */
export async function findOpenShiftId(
  ctx: MutationCtx,
  restaurantId: Id<"restaurants">
): Promise<Id<"register_shifts"> | undefined> {
  const shift = await ctx.db
    .query("register_shifts")
    .withIndex("by_restaurant_and_status", (q) => q.eq("restaurant_id", restaurantId).eq("status", "open"))
    .first();
  return shift?._id;
}

/**
 * Append one transaction with its allocations and emit the matching fact.
 * Amounts are integer cents; refunds and reversals carry negative amounts.
 */
export async function recordPayment(
  ctx: MutationCtx,
  input: RecordPaymentInput
): Promise<Id<"session_payment_transactions">> {
  const now = Date.now();
  const kind: TransactionKind = input.kind ?? "payment";
  const tipCents = Math.max(0, Math.round(input.tipCents ?? 0));
  const chargedCents = Math.round(input.chargedCents);
  const discountCents = Math.max(0, Math.round(input.discountCents ?? 0));
  const shiftId = await findOpenShiftId(ctx, input.restaurantId);
  // Decision D3: cash taken by staff belongs to a drawer. Card and guest
  // payments outside a shift are allowed and surface as unassigned.
  if (!shiftId && kind === "payment" && input.method === "cash" && chargedCents > 0 && input.actor.kind === "user") {
    throw new ConvexError({
      code: "NO_OPEN_SHIFT",
      message: "Open the register before taking a cash payment",
    });
  }

  const transactionId = await ctx.db.insert("session_payment_transactions", {
    restaurant_id: input.restaurantId,
    table_session_id: input.sessionId,
    order_id: input.orderId,
    scope_order_id: input.scopeOrderId,
    split_plan_id: input.splitPlanId,
    kind,
    shift_id: shiftId,
    paid_at: now,
    payment_method: input.method,
    payment_mode: input.mode,
    amount_total: chargedCents + tipCents,
    gross_allocated_amount: Math.round(input.grossAllocatedCents),
    discount_amount: discountCents > 0 ? discountCents : undefined,
    charged_amount: chargedCents,
    person_sequence: input.personSequence,
    provider_reference: input.providerReference,
    created_by: input.actor.kind === "user" ? input.actor.userId : undefined,
    metadata:
      tipCents > 0 || input.metadata
        ? { ...(tipCents > 0 ? { tip_amount: tipCents } : {}), ...(input.metadata ?? {}) }
        : undefined,
    created_at: now,
  });

  let sortOrder = 0;
  const orderIds = new Set<Id<"orders">>();
  if (input.orderId) orderIds.add(input.orderId);

  for (const allocation of input.allocations) {
    if (allocation.amountCents === 0) continue;
    if (allocation.orderId) orderIds.add(allocation.orderId);
    await ctx.db.insert("session_payment_allocations", {
      transaction_id: transactionId,
      payment_transaction_id: transactionId,
      order_id: allocation.orderId,
      order_item_id: allocation.orderItemId,
      description: allocation.description,
      allocated_amount: Math.round(allocation.amountCents),
      source_type: allocation.sourceType,
      sort_order: sortOrder++,
      metadata: allocation.metadata,
      created_at: now,
    });
  }

  if (tipCents > 0) {
    await ctx.db.insert("session_payment_allocations", {
      transaction_id: transactionId,
      payment_transaction_id: transactionId,
      description: "Propina",
      allocated_amount: tipCents,
      source_type: "fee",
      sort_order: sortOrder++,
      created_at: now,
    });
  }

  if (discountCents > 0 && input.allocations.length > 0) {
    await ctx.db.insert("session_payment_allocations", {
      transaction_id: transactionId,
      payment_transaction_id: transactionId,
      order_id: input.allocations[0].orderId ?? input.orderId,
      description: "Ajuste de descuento",
      allocated_amount: -discountCents,
      source_type: "adjustment",
      sort_order: sortOrder++,
      created_at: now,
    });
  }

  const fact = kind === "refund" ? "RefundIssued" : kind === "reversal" ? "PaymentReverted" : "PaymentRecorded";
  await emit<typeof fact, PaymentRecordedPayload>(ctx, {
    aggregateType: "payment",
    aggregateId: transactionId,
    restaurantId: input.restaurantId,
    actor: input.actor,
    occurredAt: now,
    shiftId,
    fact,
    payload: {
      transactionId,
      kind,
      orderIds: [...orderIds],
      sessionId: input.sessionId,
      chargedCents,
      tipCents,
      discountCents,
      method: input.method,
      mode: input.mode,
      shiftId,
      paidAt: now,
    },
  });

  return transactionId;
}

/**
 * Mark every line of an order as fully paid and return item allocations for
 * the ledger. Used by whole-order payments (quick sale, Stripe, mark-paid).
 */
export async function markOrderItemsPaid(
  ctx: MutationCtx,
  order: Doc<"orders">,
  method: PaymentMethod,
  now: number
): Promise<PaymentAllocationInput[]> {
  const items = await ctx.db
    .query("order_items")
    .withIndex("by_order_id", (q) => q.eq("order_id", order._id))
    .collect();

  const allocations: PaymentAllocationInput[] = [];
  let allocated = 0;
  for (const item of items) {
    if ((item.paid_quantity ?? 0) < item.quantity) {
      await ctx.db.patch(item._id, {
        paid_quantity: item.quantity,
        payment_status: "paid",
        paid_at: now,
        payment_method: method,
        updated_at: now,
      });
    }
    const menuItem = await ctx.db.get(item.menu_item_id);
    allocations.push({
      orderId: order._id,
      orderItemId: item._id,
      amountCents: item.total_price,
      sourceType: "item",
      description: getOrderItemDisplayName(menuItem, item.special_instructions),
    });
    allocated += item.total_price;
  }

  // Structured menus carry their own price; keep the ledger total equal to the order total.
  const remainder = (order.total_amount ?? 0) - allocated;
  if (remainder > 0) {
    allocations.push({ orderId: order._id, amountCents: remainder, sourceType: "fee", description: "Menú" });
  }
  return allocations;
}

/** Undo item-level payment progress (refund, reversal). */
export async function resetOrderItemsPayment(ctx: MutationCtx, orderId: Id<"orders">): Promise<void> {
  const items = await ctx.db
    .query("order_items")
    .withIndex("by_order_id", (q) => q.eq("order_id", orderId))
    .collect();
  for (const item of items) {
    await ctx.db.patch(item._id, {
      paid_quantity: 0,
      internal_consumption_quantity: undefined,
      payment_status: "pending",
      paid_at: undefined,
      payment_method: undefined,
      partial_payment_id: undefined,
    });
  }
}

export interface OrderSettlementChangedPayload {
  from: Doc<"orders">["payment_status"];
  to: Doc<"orders">["payment_status"];
  dueCents: number;
  method?: PaymentMethod;
}

/** Remaining due for one order, session-scoped or standalone. */
export async function computeOrderDueCents(ctx: QueryCtx | MutationCtx, order: Doc<"orders">): Promise<number> {
  if (order.table_session_id) {
    const { entries } = await getRemainingDueOrderEntriesForScope(ctx, {
      sessionId: order.table_session_id,
      scopeOrderId: order._id,
    });
    return entries[0]?.remainingDue ?? 0;
  }
  // Standalone orders settle purely from the ledger: payments minus refunds
  // and reversals recorded against the order.
  const rows = await ctx.db
    .query("session_payment_transactions")
    .withIndex("by_order_id", (q) => q.eq("order_id", order._id))
    .collect();
  const settled = rows.reduce((sum, row) => sum + (row.charged_amount ?? 0), 0);
  const orderTotal = order.total_amount ?? 0;
  const discount = Math.max(0, Math.min(order.discount_amount ?? 0, orderTotal));
  return Math.max(0, orderTotal - discount - settled);
}

/**
 * Recompute an order's payment_status from the ledger and item progress.
 * The single writer of `orders.payment_status` for pending ↔ paid.
 * Refunded and cancelled are terminal and left alone.
 */
export async function syncOrderSettlement(
  ctx: MutationCtx,
  args: { orderId: Id<"orders">; actor: Actor; paymentMethod?: PaymentMethod }
): Promise<{ paymentStatus: Doc<"orders">["payment_status"]; becamePaid: boolean; dueCents: number }> {
  const order = await ctx.db.get(args.orderId);
  if (!order) return { paymentStatus: "pending", becamePaid: false, dueCents: 0 };
  const current = order.payment_status ?? "pending";
  if (current === "refunded" || current === "cancelled" || order.status === "cancelled") {
    return { paymentStatus: current, becamePaid: false, dueCents: 0 };
  }

  const dueCents = await computeOrderDueCents(ctx, order);
  const target: Doc<"orders">["payment_status"] = dueCents <= 0 ? "paid" : "pending";
  if (target === current) {
    return { paymentStatus: current, becamePaid: false, dueCents };
  }

  const now = Date.now();
  const patch: Partial<Doc<"orders">> = { payment_status: target, updated_at: now };
  if (args.actor.kind === "user") patch.updated_by = args.actor.userId;
  if (target === "paid") {
    patch.paid_at = order.paid_at ?? now;
    if (args.paymentMethod) patch.payment_method = args.paymentMethod;
  } else {
    patch.cash_amount = undefined;
    patch.card_amount = undefined;
  }
  await ctx.db.patch(order._id, patch);

  await ctx.db.insert("order_history", {
    order_id: order._id,
    changed_by: args.actor.kind === "user" ? args.actor.userId : undefined,
    payment_status: target,
    previous_payment_status: current,
    changed_at: now,
  });

  const base = {
    aggregateType: "order",
    aggregateId: order._id,
    restaurantId: order.restaurant_id,
    actor: args.actor,
    occurredAt: now,
  };
  await emit<"OrderSettlementChanged", OrderSettlementChangedPayload>(ctx, {
    ...base,
    fact: "OrderSettlementChanged",
    payload: { from: current, to: target, dueCents, method: args.paymentMethod },
  });

  if (target === "paid") {
    await emit<"OrderPaid", { paidAt: number; method?: PaymentMethod }>(ctx, {
      ...base,
      fact: "OrderPaid",
      payload: { paidAt: patch.paid_at ?? now, method: args.paymentMethod ?? order.payment_method },
    });
    await commitOrderOnPayment(ctx, order._id, args.actor);
  }

  return { paymentStatus: target, becamePaid: target === "paid", dueCents };
}

/** Net amount of an order that is held in Stripe: captured minus refunded. */
export async function stripePaidCents(ctx: QueryCtx | MutationCtx, order: Doc<"orders">): Promise<number> {
  const intent = order.stripe_payment_intent_id;
  if (!intent) return 0;
  const rows = await ctx.db
    .query("session_payment_transactions")
    .withIndex("by_order_id", (q) => q.eq("order_id", order._id))
    .collect();
  const net = rows
    .filter((row) => row.provider_reference === intent)
    .reduce((sum, row) => sum + (row.charged_amount ?? 0), 0);
  return Math.max(0, net);
}

/**
 * Refund an order: status projection plus one negative ledger row per place the
 * money goes back to. The Stripe row carries the intent, which is what makes
 * the Stripe refund policy act on it; the rest comes out of the till.
 */
export async function refundOrderPayment(
  ctx: MutationCtx,
  args: {
    order: Doc<"orders">;
    actor: Actor;
    reason?: string;
    notes?: string;
    /** Refund only what Stripe holds (cancelling a partly paid order). */
    stripeOnly?: boolean;
  }
): Promise<void> {
  const { order } = args;
  await ctx.db.patch(order._id, {
    payment_status: "refunded",
    updated_at: Date.now(),
    ...(args.actor.kind === "user" ? { updated_by: args.actor.userId } : {}),
    ...(args.notes !== undefined ? { notes: args.notes } : {}),
  });
  const due = Math.max(0, (order.total_amount ?? 0) - (order.discount_amount ?? 0));
  const stripe = await stripePaidCents(ctx, order);
  if (stripe > 0) {
    await recordRefund(ctx, { ...args, cents: stripe, method: "card", providerReference: order.stripe_payment_intent_id });
  }
  const till = args.stripeOnly ? 0 : Math.max(0, due - stripe);
  if (till > 0 || stripe === 0) {
    const method =
      stripe > 0 && (order.cash_amount ?? 0) > 0
        ? "cash"
        : ((order.payment_method as PaymentMethod | undefined) ?? "cash");
    await recordRefund(ctx, { ...args, cents: till, method });
  }
}

/** Negative transaction returning money. */
async function recordRefund(
  ctx: MutationCtx,
  args: {
    order: Doc<"orders">;
    cents: number;
    method: PaymentMethod;
    providerReference?: string;
    actor: Actor;
    reason?: string;
  }
): Promise<Id<"session_payment_transactions">> {
  const cents = Math.max(0, Math.round(args.cents));
  return recordPayment(ctx, {
    restaurantId: args.order.restaurant_id,
    sessionId: args.order.table_session_id,
    orderId: args.order._id,
    kind: "refund",
    method: args.method,
    mode: "all",
    grossAllocatedCents: -cents,
    chargedCents: -cents,
    providerReference: args.providerReference,
    allocations: [{ orderId: args.order._id, amountCents: -cents, sourceType: "fee", description: "Reembolso" }],
    actor: args.actor,
    metadata: args.reason ? { reason: args.reason } : undefined,
  });
}

/**
 * Stripe captured money an order cannot take (already paid, cancelled, or more
 * than was due). It never enters the ledger; the refund policy sends it back.
 */
export async function recordUnexpectedCapture(
  ctx: MutationCtx,
  args: { order: Doc<"orders">; paymentIntentId: string; cents: number; actor: Actor }
): Promise<void> {
  if (args.cents <= 0) return;
  await emit<"UnexpectedPaymentCaptured", UnexpectedCapturePayload>(ctx, {
    aggregateType: "order",
    aggregateId: args.order._id,
    restaurantId: args.order.restaurant_id,
    actor: args.actor,
    fact: "UnexpectedPaymentCaptured",
    payload: { paymentIntentId: args.paymentIntentId, amountCents: args.cents },
    eventKey: `unexpected-capture:${args.paymentIntentId}:${args.order._id}`,
  });
}

export interface UnexpectedCapturePayload {
  paymentIntentId: string;
  amountCents: number;
}

/** Negative transaction for "mark as unpaid" (staff correction). */
export async function recordPaymentReversal(
  ctx: MutationCtx,
  args: { order: Doc<"orders">; actor: Actor; reason?: string }
): Promise<Id<"session_payment_transactions">> {
  const total = Math.max(0, (args.order.total_amount ?? 0) - (args.order.discount_amount ?? 0));
  const cents = (args.order.cash_amount ?? 0) + (args.order.card_amount ?? 0) || total;
  return recordPayment(ctx, {
    restaurantId: args.order.restaurant_id,
    sessionId: args.order.table_session_id,
    orderId: args.order._id,
    kind: "reversal",
    method: (args.order.payment_method as PaymentMethod | undefined) ?? "cash",
    mode: "all",
    grossAllocatedCents: -cents,
    chargedCents: -cents,
    allocations: [{ orderId: args.order._id, amountCents: -cents, sourceType: "adjustment", description: "Pago anulado" }],
    actor: args.actor,
    metadata: args.reason ? { reason: args.reason } : undefined,
  });
}

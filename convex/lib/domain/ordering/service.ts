/**
 * Ordering application service.
 *
 * The only code allowed to change `orders.status`. Every screen, webhook and
 * peer context that wants an order to move calls `transitionOrderStatus`;
 * nothing else patches the field (enforced by scripts/lint/domain-writes.mjs).
 *
 * Facts emitted (docs/domain/DOMAIN_SPEC.md sections 5.1 and 6.1):
 *   OrderStatusChanged   every successful transition
 *   OrderCommitted       once per order, the first time it reaches preparing,
 *                        ready or completed, or is paid (whichever comes first)
 *   OrderCancelled       transition to cancelled
 *   OrderLinesChanged    line added / quantity changed / removed after commit
 *   OrderDeleted         order document removed
 *   OrderRefunded        payment refunded
 *
 * Inventory reacts to OrderCommitted / OrderLinesChanged / OrderCancelled /
 * OrderDeleted / OrderRefunded through policies in
 * convex/lib/domain/inventory/policies.ts. This module knows nothing about stock.
 */
import { ConvexError } from "convex/values";
import type { Doc, Id } from "../../../_generated/dataModel";
import type { MutationCtx } from "../../../_generated/server";
import { emit, type Actor } from "../events";

export type OrderStatus = Doc<"orders">["status"];

// ---------------------------------------------------------------------------
// State machine (spec 5.1)
// ---------------------------------------------------------------------------

/**
 * pending ──► accepted ──► preparing ──► ready ──► completed
 *    │            │            │           │
 *    └────────────┴────────────┴───────────┴──► cancelled
 *
 * `completed` is also reachable from pending and accepted: an order that is
 * settled and closed without kitchen tracking (quick sale, table close) is
 * done. `completed ──► cancelled` is allowed only after a refund.
 * `delivered` exists in the validator but is never written; it maps to completed.
 */
export const VALID_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ["accepted", "preparing", "completed", "cancelled"],
  accepted: ["preparing", "completed", "cancelled"],
  preparing: ["ready", "completed", "cancelled"],
  ready: ["completed", "cancelled"],
  delivered: ["completed", "cancelled"],
  completed: ["cancelled"], // guarded: only when payment_status === "refunded"
  cancelled: [],
};

export function isValidStatusTransition(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return true;
  return VALID_STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

/** Reaching any of these means the order is committed to the kitchen/inventory. */
export const COMMIT_STATUSES: ReadonlySet<OrderStatus> = new Set(["preparing", "ready", "completed"]);

/**
 * Cancelling from one of these does not give ingredients back: the food was
 * already served or plated.
 */
export const STOCK_CONSUMED_STATUSES: ReadonlySet<OrderStatus> = new Set(["ready", "delivered", "completed"]);

export const commitEventKey = (orderId: Id<"orders">): string => `order:${orderId}:committed`;

// ---------------------------------------------------------------------------
// Payload types (also consumed by inventory policies)
// ---------------------------------------------------------------------------

export interface OrderStatusChangedPayload {
  from: OrderStatus;
  to: OrderStatus;
  reason?: string;
}

export interface OrderCommittedPayload {
  /** What committed the order: "status:preparing", "status:completed", "paid". */
  trigger: string;
  statusAtCommit: OrderStatus;
}

export interface OrderCancelledPayload {
  previousStatus: OrderStatus;
  previousPaymentStatus: Doc<"orders">["payment_status"];
  reason?: string;
}

export interface LineDelta {
  menuItemId: Id<"items">;
  /** Positive = more of this line, negative = less. */
  quantityDelta: number;
  options: Array<{ optionId: Id<"item_options">; quantity: number }>;
}

export interface OrderLinesChangedPayload {
  deltas: LineDelta[];
}

export interface OrderDeletedPayload {
  previousStatus: OrderStatus;
  paymentStatus: Doc<"orders">["payment_status"];
}

export interface OrderRefundedPayload {
  amountCents: number;
  /** True when the food was not served and ingredients should return to stock. */
  restock: boolean;
  reason?: string;
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

export interface TransitionOrderStatusArgs {
  orderId: Id<"orders">;
  to: OrderStatus;
  actor: Actor;
  /** Short business reason; goes into the fact payload. */
  reason?: string;
  /** Free text for the order_history row. */
  historyNotes?: string;
  /** Replacement value for `orders.notes` (callers build the "[Cancelled: …]" text). */
  notes?: string;
  /** On cancel: flip a pending payment to cancelled as well. */
  cancelPendingPayment?: boolean;
  /**
   * A payment change made in the same mutation, recorded on the same history
   * row so the order timeline shows one entry (payment itself is written by
   * the caller until migration step 3 moves it here).
   */
  paymentHistory?: {
    payment_status: Doc<"orders">["payment_status"];
    previous_payment_status: Doc<"orders">["payment_status"];
  };
}

export interface TransitionResult {
  order: Doc<"orders">;
  previousStatus: OrderStatus;
  changed: boolean;
}

/**
 * Move an order through its state machine.
 *
 * Same-status calls are a no-op (returns `changed: false`, writes nothing).
 * Throws `INVALID_OPERATION` on an illegal transition, `NOT_FOUND` on a missing
 * order. Writes the history row, then emits the facts; policies run inside this
 * mutation, so a failing policy rolls everything back.
 */
export async function transitionOrderStatus(
  ctx: MutationCtx,
  args: TransitionOrderStatusArgs
): Promise<TransitionResult> {
  const order = await ctx.db.get(args.orderId);
  if (!order) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Order not found" });
  }

  const from = order.status;
  const to: OrderStatus = args.to === "delivered" ? "completed" : args.to;

  if (from === to) {
    return { order, previousStatus: from, changed: false };
  }

  if (!isValidStatusTransition(from, to)) {
    throw new ConvexError({
      code: "INVALID_OPERATION",
      message: `Invalid status transition from '${from}' to '${to}'`,
    });
  }
  if (from === "completed" && to === "cancelled" && order.payment_status !== "refunded") {
    throw new ConvexError({
      code: "INVALID_OPERATION",
      message: "Cannot cancel a completed order unless it has been refunded",
    });
  }

  const now = Date.now();
  const previousPaymentStatus = order.payment_status;
  const flipPayment =
    to === "cancelled" && args.cancelPendingPayment === true && previousPaymentStatus === "pending";

  const patch: Partial<Doc<"orders">> = {
    status: to,
    updated_at: now,
  };
  if (args.actor.kind === "user") patch.updated_by = args.actor.userId;
  if (args.notes !== undefined) patch.notes = args.notes;
  if (flipPayment) patch.payment_status = "cancelled";

  await ctx.db.patch(order._id, patch);

  await ctx.db.insert("order_history", {
    order_id: order._id,
    changed_by: args.actor.kind === "user" ? args.actor.userId : undefined,
    status: to,
    previous_status: from,
    payment_status: flipPayment ? "cancelled" : args.paymentHistory?.payment_status,
    previous_payment_status: flipPayment ? previousPaymentStatus : args.paymentHistory?.previous_payment_status,
    notes: args.historyNotes,
    changed_at: now,
  });

  const base = {
    aggregateType: "order",
    aggregateId: order._id,
    restaurantId: order.restaurant_id,
    actor: args.actor,
    occurredAt: now,
  };

  await emit<"OrderStatusChanged", OrderStatusChangedPayload>(ctx, {
    ...base,
    fact: "OrderStatusChanged",
    payload: { from, to, reason: args.reason },
  });

  if (COMMIT_STATUSES.has(to)) {
    await emitOrderCommitted(ctx, order, args.actor, `status:${to}`, to, now);
  }

  if (to === "cancelled") {
    await emit<"OrderCancelled", OrderCancelledPayload>(ctx, {
      ...base,
      fact: "OrderCancelled",
      payload: { previousStatus: from, previousPaymentStatus, reason: args.reason },
    });
  }

  const updated = (await ctx.db.get(order._id)) as Doc<"orders">;
  return { order: updated, previousStatus: from, changed: true };
}

/**
 * An order that gets paid is committed even if it never went through the
 * kitchen statuses. Idempotent through the commit event key.
 */
export async function commitOrderOnPayment(
  ctx: MutationCtx,
  orderId: Id<"orders">,
  actor: Actor
): Promise<void> {
  const order = await ctx.db.get(orderId);
  if (!order || order.status === "cancelled") return;
  await emitOrderCommitted(ctx, order, actor, "paid", order.status, Date.now());
}

async function emitOrderCommitted(
  ctx: MutationCtx,
  order: Doc<"orders">,
  actor: Actor,
  trigger: string,
  statusAtCommit: OrderStatus,
  occurredAt: number
): Promise<void> {
  await emit<"OrderCommitted", OrderCommittedPayload>(ctx, {
    aggregateType: "order",
    aggregateId: order._id,
    restaurantId: order.restaurant_id,
    actor,
    occurredAt,
    eventKey: commitEventKey(order._id),
    fact: "OrderCommitted",
    payload: { trigger, statusAtCommit },
  });
}

/** True once OrderCommitted has been emitted for the order. */
export async function isOrderCommitted(ctx: MutationCtx, orderId: Id<"orders">): Promise<boolean> {
  const existing = await ctx.db
    .query("domain_events")
    .withIndex("by_event_key", (q) => q.eq("event_key", commitEventKey(orderId)))
    .unique();
  return existing !== null;
}

/**
 * Report line changes on an order. Emits OrderLinesChanged only when the order
 * is already committed; before that, the eventual OrderCommitted reads the
 * final lines itself.
 */
export async function notifyOrderLinesChanged(
  ctx: MutationCtx,
  args: { orderId: Id<"orders">; actor: Actor; deltas: LineDelta[] }
): Promise<void> {
  const deltas = args.deltas.filter((d) => d.quantityDelta !== 0);
  if (deltas.length === 0) return;
  const order = await ctx.db.get(args.orderId);
  if (!order) return;
  if (!(await isOrderCommitted(ctx, order._id))) return;

  await emit<"OrderLinesChanged", OrderLinesChangedPayload>(ctx, {
    aggregateType: "order",
    aggregateId: order._id,
    restaurantId: order.restaurant_id,
    actor: args.actor,
    fact: "OrderLinesChanged",
    payload: { deltas },
  });
}

/** Call before the order document is deleted. */
export async function recordOrderDeleted(
  ctx: MutationCtx,
  order: Doc<"orders">,
  actor: Actor
): Promise<void> {
  await emit<"OrderDeleted", OrderDeletedPayload>(ctx, {
    aggregateType: "order",
    aggregateId: order._id,
    restaurantId: order.restaurant_id,
    actor,
    fact: "OrderDeleted",
    payload: { previousStatus: order.status, paymentStatus: order.payment_status },
  });
}

export async function recordOrderRefunded(
  ctx: MutationCtx,
  order: Doc<"orders">,
  actor: Actor,
  args: { amountCents: number; restock: boolean; reason?: string }
): Promise<void> {
  await emit<"OrderRefunded", OrderRefundedPayload>(ctx, {
    aggregateType: "order",
    aggregateId: order._id,
    restaurantId: order.restaurant_id,
    actor,
    fact: "OrderRefunded",
    payload: { amountCents: args.amountCents, restock: args.restock, reason: args.reason },
  });
}

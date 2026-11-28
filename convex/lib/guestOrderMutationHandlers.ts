import { notifyGuestOrder, systemActor, transitionOrderStatus } from "./domain";
import { ConvexError } from "convex/values";
import { Doc, Id } from "../_generated/dataModel";
import { MutationCtx } from "../lib/server";
import { type GuestTokenPayload, verifyGuestToken } from "./guestTokens";
import { refreshSessionFinancialSummaryByOrderId } from "./sessionSummary";

export type AssertGuestOrderAccessFn = (
  ctx: MutationCtx,
  order: Doc<"orders">,
  sessionData: GuestTokenPayload
) => Promise<void>;

export async function updateOrderPaymentMethodHandler(
  ctx: MutationCtx,
  args: {
    orderId: string;
    paymentMethod: "cash" | "card";
    guestToken: string;
  },
  assertGuestOrderAccess: AssertGuestOrderAccessFn
) {
  const sessionData = await verifyGuestToken(args.guestToken);

  let order: Doc<"orders"> | null = null;

  try {
    order = await ctx.db.get(args.orderId as Id<"orders">);
  } catch {
    // Invalid ID format
  }

  if (!order) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Order not found",
    });
  }
  await assertGuestOrderAccess(ctx, order, sessionData);

  if (order.table_session_id) {
    const session = await ctx.db.get(order.table_session_id);
    if (!session || session.status !== "active") {
      throw new ConvexError({
        code: "SESSION_CLOSED",
        message: "La sesión de esta mesa ha sido cerrada. Ya no se pueden realizar cambios.",
      });
    }
  }

  const now = Date.now();

  // Choosing cash only changes how the guest intends to pay. It never moves
  // the order back in the kitchen flow (the previous unconditional
  // `status: "pending"` write could regress a preparing order).
  await ctx.db.patch(order._id, {
    payment_method: args.paymentMethod,
    payment_status: args.paymentMethod === "cash" ? "pending" : order.payment_status,
    updated_at: now,
  });

  await refreshSessionFinancialSummaryByOrderId(ctx, order._id);
  if (args.paymentMethod === "cash") await notifyGuestOrder(ctx, order);

  return {
    success: true,
    orderId: order._id,
    paymentMethod: args.paymentMethod,
  };
}

export async function cancelOrderHandler(
  ctx: MutationCtx,
  args: {
    orderId: string;
    guestToken: string;
  },
  assertGuestOrderAccess: AssertGuestOrderAccessFn,
  cancelWindowMs: number
) {
  const sessionData = await verifyGuestToken(args.guestToken);

  if (!sessionData?.session_id) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Invalid session data in token",
    });
  }

  let order: Doc<"orders"> | null = null;

  try {
    order = await ctx.db.get(args.orderId as Id<"orders">);
  } catch {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Invalid order ID format",
    });
  }

  if (!order) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Order not found",
    });
  }
  await assertGuestOrderAccess(ctx, order, sessionData);

  if (order.status !== "pending") {
    throw new ConvexError({
      code: "CONFLICT",
      message: "Order cannot be cancelled - it has already been processed",
    });
  }

  const now = Date.now();
  const orderAge = now - order.created_at;
  // An order still at the payment step was never placed: the guest may drop it
  // at any time. A card payment that lands afterwards is refunded.
  const neverPlaced = !order.payment_method && order.payment_status === "pending";
  if (orderAge > cancelWindowMs && !neverPlaced) {
    throw new ConvexError({
      code: "TIME_EXPIRED",
      message: "Cancellation window has expired",
    });
  }

  await transitionOrderStatus(ctx, {
    orderId: order._id,
    to: "cancelled",
    actor: order.table_session_id
      ? { kind: "guest", sessionId: order.table_session_id }
      : systemActor("guest"),
    reason: "guest_cancelled",
    historyNotes: "Order cancelled by guest within cancellation window",
    cancelPendingPayment: true,
  });

  await refreshSessionFinancialSummaryByOrderId(ctx, order._id);

  return {
    success: true,
    orderId: order._id,
    message: "Order cancelled successfully",
  };
}

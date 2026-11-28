import { Doc, Id } from "../_generated/dataModel";
import { MutationCtx, QueryCtx } from "../lib/server";
import { getRemainingDueOrderEntriesForScope } from "./sessionPayments";

type AnyConvexCtx = QueryCtx | MutationCtx;

export type SessionFinancialSummary = {
  orderCount: number;
  totalAmount: number;
  paidAmount: number;
  totalDiscount: number;
  hasUnpaidOrders: boolean;
};

const EMPTY_SUMMARY: SessionFinancialSummary = {
  orderCount: 0,
  totalAmount: 0,
  paidAmount: 0,
  totalDiscount: 0,
  hasUnpaidOrders: false,
};

export function getInitialSessionSummaryFields(now: number) {
  return {
    summary_order_count: 0,
    summary_total_amount: 0,
    summary_paid_amount: 0,
    summary_total_discount: 0,
    summary_has_unpaid_orders: false,
    summary_updated_at: now,
  } as const;
}

export function getStoredSessionFinancialSummary(
  session: Doc<"table_sessions">
): SessionFinancialSummary | null {
  if (
    typeof session.summary_order_count !== "number" ||
    typeof session.summary_total_amount !== "number" ||
    typeof session.summary_paid_amount !== "number" ||
    typeof session.summary_total_discount !== "number" ||
    typeof session.summary_has_unpaid_orders !== "boolean"
  ) {
    return null;
  }

  return {
    orderCount: session.summary_order_count,
    totalAmount: session.summary_total_amount,
    paidAmount: session.summary_paid_amount,
    totalDiscount: session.summary_total_discount,
    hasUnpaidOrders: session.summary_has_unpaid_orders,
  };
}

export async function computeSessionFinancialSummary(
  ctx: AnyConvexCtx,
  sessionId: Id<"table_sessions">,
  preloadedSession?: Doc<"table_sessions">
): Promise<SessionFinancialSummary | null> {
  const session = preloadedSession ?? (await ctx.db.get(sessionId));
  if (!session) return null;

  const orders = await ctx.db
    .query("orders")
    .withIndex("by_table_session_id", (q) => q.eq("table_session_id", sessionId))
    .filter((q) =>
      q.and(
        q.neq(q.field("status"), "cancelled"),
        q.neq(q.field("status"), "pending")
      )
    )
    .collect();

  if (orders.length === 0) {
    return EMPTY_SUMMARY;
  }

  const totalDiscount = orders.reduce((sum, order) => sum + (order.discount_amount ?? 0), 0);
  const totalAmount =
    orders.reduce((sum, order) => sum + (order.total_amount ?? 0), 0) - totalDiscount;

  const { totalRemainingDue } = await getRemainingDueOrderEntriesForScope(ctx, {
    sessionId,
  });
  const paidAmount = Math.max(0, totalAmount - totalRemainingDue);

  return {
    orderCount: orders.length,
    totalAmount,
    paidAmount,
    totalDiscount,
    hasUnpaidOrders: totalAmount > paidAmount,
  };
}

export async function refreshSessionFinancialSummary(
  ctx: MutationCtx,
  sessionId: Id<"table_sessions">
): Promise<SessionFinancialSummary | null> {
  const session = await ctx.db.get(sessionId);
  if (!session || session.status !== "active") return null;

  const summary = await computeSessionFinancialSummary(ctx, sessionId, session);
  if (!summary) return null;

  await ctx.db.patch(sessionId, {
    summary_order_count: summary.orderCount,
    summary_total_amount: summary.totalAmount,
    summary_paid_amount: summary.paidAmount,
    summary_total_discount: summary.totalDiscount,
    summary_has_unpaid_orders: summary.hasUnpaidOrders,
    summary_updated_at: Date.now(),
  });

  return summary;
}

export async function refreshSessionFinancialSummaryByOrderId(
  ctx: MutationCtx,
  orderId: Id<"orders">
) {
  const order = await ctx.db.get(orderId);
  if (!order?.table_session_id) return;

  await refreshSessionFinancialSummary(ctx, order.table_session_id);
}

/**
 * Sessions & Tables application service.
 *
 * Spec 5.3 and 5.4:
 * - `closeSession` is the only way a session ends. Every caller (staff close,
 *   auto-close, empty-table close, guest "new session") runs the same cleanup.
 * - `restaurant_tables.status` for occupied/available is a projection computed
 *   by `refreshTableStatus`; nothing else writes it. Reserved and maintenance
 *   are manual states set through `setTableManualStatus` and never overridden
 *   while the table is free.
 *
 * Facts: SessionOpened, SessionClosed, TableOccupancyChanged.
 */
import { ConvexError } from "convex/values";
import type { Doc, Id } from "../../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../../_generated/server";
import { getRemainingDueOrderEntriesForScope } from "../../sessionPayments";
import { getInitialSessionSummaryFields } from "../../sessionSummary";
import { emit, systemActor, type Actor } from "../events";
import { transitionOrderStatus } from "../ordering/service";
import { syncOrderSettlement } from "../payments/service";

type DbCtx = QueryCtx | MutationCtx;
export type SessionCloseReason = NonNullable<Doc<"table_sessions">["close_reason"]>;

const OPEN_ORDER_STATUSES: Array<Doc<"orders">["status"]> = ["pending", "accepted", "preparing", "ready"];

/**
 * A table is occupied while it has an active session, an order still in the
 * kitchen flow, or an order that has not been paid. Bounded by indexes on the
 * table: no scan of the table's history.
 */
export async function isTableOccupied(ctx: DbCtx, tableId: Id<"restaurant_tables">): Promise<boolean> {
  const activeSession = await ctx.db
    .query("table_sessions")
    .withIndex("by_table_and_status", (q) => q.eq("table_id", tableId).eq("status", "active"))
    .first();
  if (activeSession) return true;

  for (const status of OPEN_ORDER_STATUSES) {
    const open = await ctx.db
      .query("orders")
      .withIndex("by_table_and_status", (q) => q.eq("table_id", tableId).eq("status", status))
      .first();
    if (open) return true;
  }

  const unpaid = await ctx.db
    .query("orders")
    .withIndex("by_table_and_payment_status", (q) => q.eq("table_id", tableId).eq("payment_status", "pending"))
    .filter((q) => q.neq(q.field("status"), "cancelled"))
    .first();
  return unpaid !== null;
}

/**
 * Project the table's status from sessions and orders. Manual states
 * (reserved, maintenance) are kept while the table is free.
 */
export async function refreshTableStatus(
  ctx: MutationCtx,
  tableId: Id<"restaurant_tables">,
  actor: Actor = systemActor("sessions.projection")
): Promise<Doc<"restaurant_tables">["status"] | null> {
  const table = await ctx.db.get(tableId);
  if (!table) return null;
  const occupied = await isTableOccupied(ctx, tableId);
  const manualHold = table.status === "reserved" || table.status === "maintenance";
  const target: Doc<"restaurant_tables">["status"] = occupied ? "occupied" : manualHold ? table.status : "available";
  if (target === table.status) return target;

  const now = Date.now();
  await ctx.db.patch(tableId, { status: target, updated_at: now });
  await emit(ctx, {
    aggregateType: "table",
    aggregateId: tableId,
    restaurantId: table.restaurant_id,
    actor,
    occurredAt: now,
    fact: "TableOccupancyChanged",
    payload: { from: table.status, to: target },
  });
  return target;
}

/** Staff marks a table reserved / under maintenance / back to normal. */
export async function setTableManualStatus(
  ctx: MutationCtx,
  args: { tableId: Id<"restaurant_tables">; status: Doc<"restaurant_tables">["status"]; actor: Actor }
): Promise<Doc<"restaurant_tables">["status"] | null> {
  if (args.status === "occupied") {
    throw new ConvexError({
      code: "INVALID_OPERATION",
      message: "Occupied is derived from sessions and orders; open a session instead",
    });
  }
  if (await isTableOccupied(ctx, args.tableId)) {
    throw new ConvexError({
      code: "CONFLICT",
      message: "Table is in use; close its session or settle its orders first",
    });
  }
  const table = await ctx.db.get(args.tableId);
  if (!table) return null;
  if (table.status !== args.status) {
    await ctx.db.patch(args.tableId, { status: args.status, updated_at: Date.now() });
  }
  return args.status;
}

/** Call after inserting a session document: projects the table and emits the fact. */
export interface OpenSessionArgs {
  restaurantId: Id<"restaurants">;
  tableId: Id<"restaurant_tables">;
  sessionCode: string;
  origin: "guest" | "staff" | "join" | "move" | "unjoin";
  /** Guests have no user: the session itself is the actor. */
  userId?: Id<"users">;
  primarySessionId?: Id<"table_sessions">;
  expectedGuests?: number;
}

/** The only way a table session starts: document, table projection and fact. */
export async function openSession(ctx: MutationCtx, args: OpenSessionArgs): Promise<Id<"table_sessions">> {
  const now = Date.now();
  const sessionId = await ctx.db.insert("table_sessions", {
    table_id: args.tableId,
    restaurant_id: args.restaurantId,
    session_code: args.sessionCode,
    status: "active",
    started_at: now,
    last_activity_at: now,
    primary_session_id: args.primarySessionId,
    expected_guests: args.expectedGuests,
    ...getInitialSessionSummaryFields(now),
    created_at: now,
    updated_at: now,
  });
  const actor: Actor = args.userId ? { kind: "user", userId: args.userId } : { kind: "guest", sessionId };
  await refreshTableStatus(ctx, args.tableId, actor);
  await emit(ctx, {
    aggregateType: "session",
    aggregateId: sessionId,
    restaurantId: args.restaurantId,
    actor,
    fact: "SessionOpened",
    payload: { tableId: args.tableId, origin: args.origin, primarySessionId: args.primarySessionId },
  });
  return sessionId;
}

export interface CloseSessionArgs {
  sessionId: Id<"table_sessions">;
  reason: SessionCloseReason;
  /** Cancel unpaid, unserved orders instead of refusing. */
  cancelUnpaidOrders?: boolean;
  actor: Actor;
}

export interface CloseSessionResult {
  success: true;
  linkedTablesCleanedUp: number;
  autoCompletedCount: number;
  cancelledCount: number;
}

/**
 * The single close implementation.
 *
 * Refuses (`SESSION_HAS_UNPAID_ORDERS`) when due remains unless
 * `cancelUnpaidOrders` is set, and always refuses to cancel served food
 * (`SESSION_HAS_SERVED_UNPAID_ORDERS`). Then: session closed, members inactive,
 * placeholder sessions of joined tables closed, settled orders completed,
 * every touched table re-projected, SessionClosed emitted.
 */
export async function closeSession(ctx: MutationCtx, args: CloseSessionArgs): Promise<CloseSessionResult> {
  const session = await ctx.db.get(args.sessionId);
  if (!session) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Session not found" });
  }
  if (session.status !== "active") {
    throw new ConvexError({ code: "INVALID_OPERATION", message: "Session is already closed" });
  }

  const { entries } = await getRemainingDueOrderEntriesForScope(ctx, { sessionId: session._id });
  const unpaidEntries = entries.filter((entry) => entry.remainingDue > 0);
  let cancelledCount = 0;
  if (unpaidEntries.length > 0) {
    if (!args.cancelUnpaidOrders) {
      const due = unpaidEntries.reduce((sum, e) => sum + e.remainingDue, 0);
      throw new ConvexError({
        code: "SESSION_HAS_UNPAID_ORDERS",
        message: `La mesa tiene ${unpaidEntries.length} pedido(s) sin pagar (${(due / 100).toFixed(2)} EUR). Cobra o cancela los pedidos antes de cerrar.`,
      });
    }
    const served = unpaidEntries.filter((entry) => ["ready", "delivered", "completed"].includes(entry.order.status));
    if (served.length > 0) {
      throw new ConvexError({
        code: "SESSION_HAS_SERVED_UNPAID_ORDERS",
        message: "Hay pedidos servidos sin pagar en esta mesa. Cóbralos o cancélalos individualmente antes de cerrar.",
      });
    }
    for (const entry of unpaidEntries) {
      const existingNotes = entry.order.notes || "";
      await transitionOrderStatus(ctx, {
        orderId: entry.order._id,
        to: "cancelled",
        actor: args.actor,
        reason: "session_closed_with_unpaid_orders",
        historyNotes: "Cancelado al cerrar la mesa con pedidos sin pagar",
        notes: existingNotes
          ? `${existingNotes}\n[Cancelled: mesa cerrada con pedidos sin pagar]`
          : "[Cancelled: mesa cerrada con pedidos sin pagar]",
        cancelPendingPayment: true,
      });
      cancelledCount++;
    }
  }

  const now = Date.now();
  await ctx.db.patch(session._id, {
    status: "closed",
    closed_at: now,
    close_reason: args.reason,
    linked_tables: [],
    updated_at: now,
  });

  const members = await ctx.db
    .query("session_members")
    .withIndex("by_table_session_id", (q) => q.eq("table_session_id", session._id))
    .collect();
  for (const member of members) {
    if (member.is_active) {
      await ctx.db.patch(member._id, { is_active: false, left_at: now, updated_at: now });
    }
  }

  const tablesToRefresh = new Set<Id<"restaurant_tables">>([session.table_id]);
  let linkedTablesCleanedUp = 0;
  const placeholders = await ctx.db
    .query("table_sessions")
    .withIndex("by_primary_session", (q) => q.eq("primary_session_id", session._id))
    .collect();
  for (const placeholder of placeholders) {
    if (placeholder.status === "active") {
      await ctx.db.patch(placeholder._id, { status: "closed", closed_at: now, close_reason: args.reason, updated_at: now });
      linkedTablesCleanedUp++;
    }
    tablesToRefresh.add(placeholder.table_id);
  }
  if (linkedTablesCleanedUp > 0 && args.actor.kind === "user") {
    await ctx.db.insert("activity_logs", {
      user_id: args.actor.userId,
      restaurant_id: session.restaurant_id,
      action: "linked_tables_cleanup",
      resource_type: "table_session",
      resource_id: session._id,
      details: {
        primarySessionId: session._id,
        linkedTablesCount: session.linked_tables?.length ?? placeholders.length,
        linkedTablesCleanedUp,
      },
      created_at: now,
    });
  }

  // Settled orders are done; anything cancelled above already moved.
  let autoCompletedCount = 0;
  const sessionOrders = await ctx.db
    .query("orders")
    .withIndex("by_table_session_id", (q) => q.eq("table_session_id", session._id))
    .collect();
  const { entries: atClose } = await getRemainingDueOrderEntriesForScope(ctx, { sessionId: session._id });
  const dueByOrder = new Map(atClose.map((e) => [e.order._id.toString(), e.remainingDue]));
  for (const order of sessionOrders) {
    if (order.status === "cancelled") continue;
    const due = dueByOrder.get(order._id.toString());
    const settled = due !== undefined ? due <= 0 : order.payment_status === "paid";
    if (!settled) continue;
    if (order.payment_status !== "paid") {
      await syncOrderSettlement(ctx, { orderId: order._id, actor: args.actor });
    }
    if (order.status !== "completed") {
      await transitionOrderStatus(ctx, {
        orderId: order._id,
        to: "completed",
        actor: args.actor,
        reason: "session_closed_settled",
        historyNotes: "Auto-completed on session close (no remaining due)",
      });
      autoCompletedCount++;
    }
  }

  for (const tableId of tablesToRefresh) {
    await refreshTableStatus(ctx, tableId, args.actor);
  }

  await emit(ctx, {
    aggregateType: "session",
    aggregateId: session._id,
    restaurantId: session.restaurant_id,
    actor: args.actor,
    occurredAt: now,
    fact: "SessionClosed",
    payload: {
      tableId: session.table_id,
      reason: args.reason,
      cancelledCount,
      autoCompletedCount,
      linkedTablesCleanedUp,
    },
  });

  return { success: true, linkedTablesCleanedUp, autoCompletedCount, cancelledCount };
}

/**
 * Close sessions idle past the cutoff whose orders are all settled. Bounded by
 * `limit`; the cron calls it repeatedly. Sessions with due are left alone.
 */
export async function autoCloseStaleSessions(
  ctx: MutationCtx,
  args: { restaurantId?: Id<"restaurants">; cutoff: number; limit?: number; actor?: Actor }
): Promise<{ closedCount: number; skippedWithDue: number }> {
  const actor = args.actor ?? systemActor("sessions.auto-close");
  const limit = args.limit ?? 100;
  const candidates = args.restaurantId
    ? await ctx.db
        .query("table_sessions")
        .withIndex("by_restaurant_and_status", (q) => q.eq("restaurant_id", args.restaurantId!).eq("status", "active"))
        .filter((q) => q.lt(q.field("last_activity_at"), args.cutoff))
        .take(limit)
    : await ctx.db
        .query("table_sessions")
        .withIndex("by_status_and_last_activity", (q) => q.eq("status", "active").lt("last_activity_at", args.cutoff))
        .take(limit);

  let closedCount = 0;
  let skippedWithDue = 0;
  for (const session of candidates) {
    if (session.primary_session_id) continue; // placeholders close with their primary
    const { totalRemainingDue } = await getRemainingDueOrderEntriesForScope(ctx, { sessionId: session._id });
    if (totalRemainingDue > 0) {
      skippedWithDue++;
      continue;
    }
    await closeSession(ctx, { sessionId: session._id, reason: "timeout", actor });
    closedCount++;
  }
  return { closedCount, skippedWithDue };
}

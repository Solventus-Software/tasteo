import { ConvexError } from "convex/values";
import { Id } from "../_generated/dataModel";
import { MutationCtx, QueryCtx } from "../lib/server";
import { requireCurrentUser } from "./auth";
import { requirePermission, requireFeature, requireRestaurantFeature } from "./permissions";
import { createGuestToken, verifyGuestToken } from "./guestTokens";
import {
  closeSessionIfEmptyAndStaffOnly,
  generateSessionPIN,
  getActiveSessionForTable,
  getSessionWithDetails,
} from "./sessionCore";
import { sessions, systemActor, transitionOrderStatus } from "./domain";
import {
  computeSessionFinancialSummary,
  getStoredSessionFinancialSummary,
  refreshSessionFinancialSummary,
} from "./sessionSummary";

type SessionCloseReason =
  | "manual_new_session"
  | "all_paid_auto_closed"
  | "timeout"
  | "staff_closed"
  | "payment_completed";

type DeviceType = "mobile" | "tablet" | "desktop";

export async function checkTableSessionHandler(ctx: QueryCtx, args: { qrToken: string }) {
  let table = await ctx.db
    .query("restaurant_tables")
    .withIndex("by_qr_token_uuid", (q) => q.eq("qr_token_uuid", args.qrToken))
    .first();

  if (!table) {
    table = await ctx.db
      .query("restaurant_tables")
      .withIndex("by_qr_static_id", (q) => q.eq("qr_static_id", args.qrToken))
      .first();
  }

  if (!table || !table.is_active) {
    return {
      valid: false,
      error: "Invalid QR code",
    };
  }

  const restaurant = await ctx.db.get(table.restaurant_id);
  if (!restaurant || !restaurant.is_active) {
    return {
      valid: false,
      error: "Restaurant not available",
    };
  }

  let activeSession = await getActiveSessionForTable(ctx, table._id);
  let isLinkedTable = false;
  let primaryTableNumber: string | null = null;

  if (activeSession?.primary_session_id) {
    isLinkedTable = true;
    const primarySession = await ctx.db.get(activeSession.primary_session_id);
    if (primarySession && primarySession.status === "active") {
      const primaryTable = await ctx.db.get(primarySession.table_id);
      primaryTableNumber = primaryTable?.table_number ?? null;
      activeSession = primarySession;
    }
  }

  return {
    valid: true,
    tableId: table._id,
    tableNumber: table.table_number,
    restaurant: {
      _id: restaurant._id,
      name: restaurant.name,
      slug: restaurant.slug,
    },
    hasActiveSession: !!activeSession,
    isLinkedTable,
    primaryTableNumber,
    session: activeSession
      ? {
          _id: activeSession._id,
          startedAt: activeSession.started_at,
          lastActivityAt: activeSession.last_activity_at,
        }
      : null,
  };
}

export async function getSessionForGuestHandler(
  ctx: QueryCtx,
  args: { sessionId: Id<"table_sessions">; guestToken: string }
) {
  const sessionData = await verifyGuestToken(args.guestToken);
  if (sessionData.table_session_id !== args.sessionId) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Not authorized to access this session",
    });
  }

  const session = await ctx.db.get(args.sessionId);
  if (!session) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Session not found",
    });
  }
  if (sessionData.restaurant_id !== session.restaurant_id) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Not authorized to access this session",
    });
  }

  const table = await ctx.db.get(session.table_id);
  const restaurant = session.restaurant_id ? await ctx.db.get(session.restaurant_id) : null;

  const members = await ctx.db
    .query("session_members")
    .withIndex("by_table_session_and_active", (q) =>
      q.eq("table_session_id", args.sessionId).eq("is_active", true)
    )
    .collect();

  const orders = await ctx.db
    .query("orders")
    .withIndex("by_table_session_id", (q) => q.eq("table_session_id", args.sessionId))
    .filter((q) => q.neq(q.field("status"), "cancelled"))
    .collect();

  return {
    _id: session._id,
    status: session.status,
    startedAt: session.started_at,
    lastActivityAt: session.last_activity_at,
    table: table
      ? {
          _id: table._id,
          tableNumber: table.table_number,
        }
      : null,
    restaurant: restaurant
      ? {
          _id: restaurant._id,
          name: restaurant.name,
          slug: restaurant.slug,
        }
      : null,
    memberCount: members.length,
    orderCount: orders.length,
    hasUnpaidOrders: orders.some((o) => o.payment_status !== "paid"),
  };
}

export async function getSessionMembersHandler(
  ctx: QueryCtx,
  args: { sessionId: Id<"table_sessions">; guestToken: string }
) {
  const sessionData = await verifyGuestToken(args.guestToken);
  if (sessionData.table_session_id !== args.sessionId) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Not authorized to access this session",
    });
  }

  const members = await ctx.db
    .query("session_members")
    .withIndex("by_table_session_id", (q) => q.eq("table_session_id", args.sessionId))
    .collect();

  return members.map((member) => ({
    _id: member._id,
    displayName: member.display_name,
    isHost: member.is_host,
    isActive: member.is_active,
    joinedAt: member.joined_at,
  }));
}

export async function startSessionHandler(
  ctx: MutationCtx,
  args: {
    qrToken: string;
    displayName?: string;
    userAgent?: string;
    deviceType?: DeviceType;
  }
) {
  let table = await ctx.db
    .query("restaurant_tables")
    .withIndex("by_qr_token_uuid", (q) => q.eq("qr_token_uuid", args.qrToken))
    .first();

  if (!table) {
    table = await ctx.db
      .query("restaurant_tables")
      .withIndex("by_qr_static_id", (q) => q.eq("qr_static_id", args.qrToken))
      .first();
  }

  if (!table || !table.is_active) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Invalid QR code",
    });
  }
  await requireRestaurantFeature(ctx, table.restaurant_id, "ordering");

  const existingSession = await getActiveSessionForTable(ctx, table._id);
  if (existingSession) {
    throw new ConvexError({
      code: "CONFLICT",
      message: "Active session already exists at this table",
      data: { sessionId: existingSession._id },
    });
  }

  const now = Date.now();
  const sessionCode = generateSessionPIN();

  const sessionId = await sessions.openSession(ctx, {
    restaurantId: table.restaurant_id,
    tableId: table._id,
    sessionCode,
    origin: "guest",
  });

  const deviceSessionId = await ctx.db.insert("device_sessions", {
    table_id: table._id,
    table_session_id: sessionId,
    user_agent: args.userAgent,
    device_type: args.deviceType,
    started_at: now,
    expires_at: now + 24 * 60 * 60 * 1000,
    last_activity_at: now,
    created_at: now,
    updated_at: now,
  });

  await ctx.db.insert("session_members", {
    table_session_id: sessionId,
    device_session_id: deviceSessionId,
    display_name: args.displayName || "Guest",
    is_host: true,
    is_active: true,
    joined_at: now,
    created_at: now,
    updated_at: now,
  });

  const guestToken = await createGuestToken({
    session_id: deviceSessionId,
    restaurant_id: table.restaurant_id,
    table_id: table._id,
    table_number: table.table_number,
    table_session_id: sessionId,
  });

  return {
    sessionId,
    sessionCode,
    deviceSessionId,
    guestToken,
    tableId: table._id,
    tableNumber: table.table_number,
  };
}

export async function joinSessionHandler(
  ctx: MutationCtx,
  args: {
    sessionId: Id<"table_sessions">;
    sessionCode: string;
    displayName?: string;
    userAgent?: string;
    deviceType?: DeviceType;
  }
) {
  const session = await ctx.db.get(args.sessionId);
  if (!session) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Session not found",
    });
  }

  if (session.status !== "active") {
    throw new ConvexError({
      code: "INVALID_OPERATION",
      message: "Session is no longer active",
    });
  }
  await requireRestaurantFeature(ctx, session.restaurant_id, "ordering");

  if (session.session_code !== args.sessionCode) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Invalid session code",
    });
  }

  const now = Date.now();

  const deviceSessionId = await ctx.db.insert("device_sessions", {
    table_id: session.table_id,
    table_session_id: args.sessionId,
    user_agent: args.userAgent,
    device_type: args.deviceType,
    started_at: now,
    expires_at: now + 24 * 60 * 60 * 1000,
    last_activity_at: now,
    created_at: now,
    updated_at: now,
  });

  const memberId = await ctx.db.insert("session_members", {
    table_session_id: args.sessionId,
    device_session_id: deviceSessionId,
    display_name: args.displayName || "Guest",
    is_host: false,
    is_active: true,
    joined_at: now,
    created_at: now,
    updated_at: now,
  });

  await ctx.db.patch(args.sessionId, {
    last_activity_at: now,
    updated_at: now,
  });

  const table = await ctx.db.get(session.table_id);
  const guestToken = await createGuestToken({
    session_id: deviceSessionId,
    restaurant_id: session.restaurant_id,
    table_id: session.table_id,
    table_number: table?.table_number,
    table_session_id: args.sessionId,
  });

  return {
    memberId,
    deviceSessionId,
    guestToken,
    sessionId: args.sessionId,
    tableId: session.table_id,
    tableNumber: table?.table_number,
  };
}

export async function getAllActiveSessionsHandler(
  ctx: QueryCtx,
  args: { restaurantId: Id<"restaurants"> }
) {
  await requireFeature(ctx, args.restaurantId, "ordering");

  const sessions = await ctx.db
    .query("table_sessions")
    .withIndex("by_restaurant_and_status", (q) =>
      q.eq("restaurant_id", args.restaurantId).eq("status", "active")
    )
    .collect();

  const sessionsWithDetails = await Promise.all(
    sessions.map(async (session) => {
      const table = await ctx.db.get(session.table_id);

      const members = await ctx.db
        .query("session_members")
        .withIndex("by_table_session_and_active", (q) =>
          q.eq("table_session_id", session._id).eq("is_active", true)
        )
        .collect();

      const summary =
        getStoredSessionFinancialSummary(session) ??
        (await computeSessionFinancialSummary(ctx, session._id, session)) ?? {
          orderCount: 0,
          totalAmount: 0,
          paidAmount: 0,
          totalDiscount: 0,
          hasUnpaidOrders: false,
        };

      const isPrimary = !session.primary_session_id;
      const primarySessionId = session.primary_session_id ?? null;

      const linkedTables: { _id: Id<"restaurant_tables">; tableNumber: string }[] = [];
      if (isPrimary && session.linked_tables && session.linked_tables.length > 0) {
        for (const tableId of session.linked_tables) {
          const linkedTable = await ctx.db.get(tableId);
          if (linkedTable) {
            linkedTables.push({
              _id: linkedTable._id,
              tableNumber: linkedTable.table_number,
            });
          }
        }
      }

      return {
        _id: session._id,
        status: session.status,
        sessionCode: session.session_code,
        startedAt: session.started_at,
        lastActivityAt: session.last_activity_at,
        table: table
          ? {
              _id: table._id,
              tableNumber: table.table_number,
            }
          : null,
        memberCount: members.length,
        orderCount: summary.orderCount,
        totalAmount: summary.totalAmount,
        paidAmount: summary.paidAmount,
        totalDiscount: summary.totalDiscount,
        hasUnpaidOrders: summary.hasUnpaidOrders,
        isPrimary,
        primarySessionId,
        linkedTables,
        linkedTableCount: linkedTables.length,
      };
    })
  );

  sessionsWithDetails.sort((a, b) => b.lastActivityAt - a.lastActivityAt);
  return sessionsWithDetails;
}

export async function getSessionDetailsHandler(
  ctx: QueryCtx,
  args: { sessionId: Id<"table_sessions"> }
) {
  const session = await ctx.db.get(args.sessionId);
  if (!session) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Session not found",
    });
  }

  await requireFeature(ctx, session.restaurant_id, "ordering");
  await requirePermission(ctx, session.restaurant_id, "orders");

  if (session.primary_session_id) {
    const primarySession = await ctx.db.get(session.primary_session_id);
    if (!primarySession) {
      return await getSessionWithDetails(ctx, args.sessionId);
    }

    const primaryDetails = await getSessionWithDetails(ctx, session.primary_session_id);
    if (primaryDetails) {
      return {
        ...primaryDetails,
        redirectedFrom: {
          sessionId: args.sessionId,
          tableId: session.table_id,
        },
      };
    }
  }

  return await getSessionWithDetails(ctx, args.sessionId);
}

export async function closeSessionHandler(
  ctx: MutationCtx,
  args: {
    sessionId: Id<"table_sessions">;
    reason?: SessionCloseReason;
    cancelUnpaidOrders?: boolean;
  }
) {
  const session = await ctx.db.get(args.sessionId);
  if (!session) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Session not found",
    });
  }
  await requireFeature(ctx, session.restaurant_id, "ordering");
  const user = await requireCurrentUser(ctx);
  // Single close implementation (spec 5.3): sessions.closeSession.
  const result = await sessions.closeSession(ctx, {
    sessionId: args.sessionId,
    reason: args.reason ?? "staff_closed",
    cancelUnpaidOrders: args.cancelUnpaidOrders,
    actor: { kind: "user", userId: user._id },
  });
  return { success: true, linkedTablesCleanedUp: result.linkedTablesCleanedUp, autoCompletedCount: result.autoCompletedCount };
}

export async function createStaffSessionHandler(
  ctx: MutationCtx,
  args: {
    tableId: Id<"restaurant_tables">;
    customerName?: string;
    expectedGuests?: number;
  }
) {
  const table = await ctx.db.get(args.tableId);
  if (!table) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Table not found",
    });
  }

  await requireFeature(ctx, table.restaurant_id, "ordering");

  const existingSession = await getActiveSessionForTable(ctx, args.tableId);
  if (existingSession) {
    throw new ConvexError({
      code: "CONFLICT",
      message: "Table already has an active session",
      data: { sessionId: existingSession._id },
    });
  }

  const sessionCode = generateSessionPIN();

  const sessionId = await sessions.openSession(ctx, {
    restaurantId: table.restaurant_id,
    tableId: args.tableId,
    sessionCode,
    origin: "staff",
    userId: (await requireCurrentUser(ctx))._id,
    expectedGuests: args.expectedGuests,
  });

  return {
    sessionId,
    sessionCode,
    tableNumber: table.table_number,
  };
}

export async function updateSessionExpectedGuestsHandler(
  ctx: MutationCtx,
  args: {
    sessionId: Id<"table_sessions">;
    expectedGuests?: number;
  }
) {
  const session = await ctx.db.get(args.sessionId);
  if (!session) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Session not found",
    });
  }

  await requireFeature(ctx, session.restaurant_id, "ordering");

  if (session.status !== "active") {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Session is not active",
    });
  }

  if (
    args.expectedGuests !== undefined &&
    (!Number.isInteger(args.expectedGuests) || args.expectedGuests < 0)
  ) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Expected guests must be a non-negative integer",
    });
  }

  const normalizedGuests =
    args.expectedGuests && args.expectedGuests > 0 ? args.expectedGuests : undefined;

  const now = Date.now();
  await ctx.db.patch(args.sessionId, {
    expected_guests: normalizedGuests,
    updated_at: now,
  });

  return {
    success: true,
    expectedGuests: normalizedGuests,
  };
}

export async function closeEmptySessionIfNoOrdersHandler(
  ctx: MutationCtx,
  args: { sessionId: Id<"table_sessions"> }
) {
  const session = await ctx.db.get(args.sessionId);
  if (!session) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Session not found",
    });
  }

  await requireFeature(ctx, session.restaurant_id, "ordering");

  const closed = await closeSessionIfEmptyAndStaffOnly(ctx, args.sessionId, "staff_closed");
  return { closed };
}

export async function autoCloseStaleSessionsHandler(
  ctx: MutationCtx,
  args: {
    restaurantId: Id<"restaurants">;
    maxInactiveMinutes?: number;
  }
) {
  await requireFeature(ctx, args.restaurantId, "ordering");
  const user = await requireCurrentUser(ctx);
  const maxInactive = args.maxInactiveMinutes ?? 120;
  const { closedCount } = await sessions.autoCloseStaleSessions(ctx, {
    restaurantId: args.restaurantId,
    cutoff: Date.now() - maxInactive * 60 * 1000,
    actor: { kind: "user", userId: user._id },
  });
  return { closedCount };
}

export async function repairOrphanedUnpaidOrdersHandler(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants">; dryRun?: boolean }
) {
  const pendingOrders = await ctx.db
    .query("orders")
    .withIndex("by_restaurant_and_payment_status", (q) =>
      q.eq("restaurant_id", args.restaurantId).eq("payment_status", "pending")
    )
    .collect();

  const results: Array<{
    orderId: Id<"orders">;
    code?: string;
    total: number;
    status: string;
    sessionStatus: string;
    action: string;
  }> = [];

  for (const order of pendingOrders) {
    if (order.status === "cancelled") continue;
    const session = order.table_session_id
      ? await ctx.db.get(order.table_session_id)
      : null;
    const sessionStatus = session ? session.status : "none";
    if (session && session.status === "active") {
      // Live table — not a ghost.
      continue;
    }

    const entry = {
      orderId: order._id,
      code: order.code,
      total: order.total_amount ?? 0,
      status: order.status,
      sessionStatus,
      action: args.dryRun ? "would_cancel" : "cancelled",
    };

    if (!args.dryRun) {
      const existingNotes = order.notes || "";
      // CLI runs are unauthenticated admin calls: record them as a system actor.
      const identity = await ctx.auth.getUserIdentity();
      const actor = identity
        ? { kind: "user" as const, userId: (await requireCurrentUser(ctx))._id }
        : systemActor("sessions.repair-orphaned-orders");
      await transitionOrderStatus(ctx, {
        orderId: order._id,
        to: "cancelled",
        actor,
        reason: "orphaned_unpaid_order_repair",
        historyNotes: "Reparación: pedido huérfano de sesión cerrada",
        notes: existingNotes
          ? `${existingNotes}\n[Cancelled: reparación de pedido huérfano sin pagar (sesión cerrada)]`
          : "[Cancelled: reparación de pedido huérfano sin pagar (sesión cerrada)]",
        cancelPendingPayment: true,
      });
    }

    results.push(entry);
  }

  return { count: results.length, results };
}

export async function recomputeActiveSessionSummariesHandler(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants"> }
) {
  await requireFeature(ctx, args.restaurantId, "ordering");

  const sessions = await ctx.db
    .query("table_sessions")
    .withIndex("by_restaurant_and_status", (q) =>
      q.eq("restaurant_id", args.restaurantId).eq("status", "active")
    )
    .collect();

  let recomputedCount = 0;
  for (const session of sessions) {
    const result = await refreshSessionFinancialSummary(ctx, session._id);
    if (result) recomputedCount += 1;
  }

  return {
    sessionCount: sessions.length,
    recomputedCount,
  };
}

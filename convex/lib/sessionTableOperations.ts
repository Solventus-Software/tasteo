import { sessions } from "./domain";
import { ConvexError } from "convex/values";
import { Id } from "../_generated/dataModel";
import { MutationCtx } from "../lib/server";
import { requireCurrentUser } from "./auth";
import { requirePermission, requireFeature } from "./permissions";
import {
  closeSessionIfEmptyAndStaffOnly,
  generateSessionPIN,
  getActiveSessionForTable,
} from "./sessionCore";
import {
  refreshSessionFinancialSummary,
} from "./sessionSummary";

/**
 * Join multiple tables into a shared session.
 */
export async function joinTablesHandler(
  ctx: MutationCtx,
  args: {
    primarySessionId: Id<"table_sessions">;
    tableIdsToJoin: Id<"restaurant_tables">[];
  }
) {
  const primarySession = await ctx.db.get(args.primarySessionId);
  if (!primarySession) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Session not found" });
  }

  await requireFeature(ctx, primarySession.restaurant_id, "ordering");

  if (primarySession.status !== "active") {
    throw new ConvexError({ code: "BAD_REQUEST", message: "Session is not active" });
  }

  if (primarySession.primary_session_id) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Cannot join tables to a linked session. Use the primary session instead.",
    });
  }

  const now = Date.now();
  const linkedSessionIds: Id<"table_sessions">[] = [];
  const linkedTableIds: Id<"restaurant_tables">[] = [];

  for (const tableId of args.tableIdsToJoin) {
    const table = await ctx.db.get(tableId);
    if (!table) {
      throw new ConvexError({ code: "NOT_FOUND", message: `Table ${tableId} not found` });
    }

    if (table.restaurant_id !== primarySession.restaurant_id) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "All tables must belong to the same restaurant",
      });
    }

    const existingSession = await getActiveSessionForTable(ctx, tableId);
    if (existingSession) {
      throw new ConvexError({
        code: "CONFLICT",
        message: `Table ${table.table_number} already has an active session`,
      });
    }

    const currentLinkedTables = primarySession.linked_tables || [];
    if (currentLinkedTables.includes(tableId)) {
      continue;
    }

    const linkedSessionId = await sessions.openSession(ctx, {
      restaurantId: primarySession.restaurant_id,
      tableId,
      sessionCode: primarySession.session_code ?? generateSessionPIN(),
      origin: "join",
      userId: (await requireCurrentUser(ctx))._id,
      primarySessionId: args.primarySessionId,
    });

    linkedSessionIds.push(linkedSessionId);
    linkedTableIds.push(tableId);
  }

  const existingLinkedTables = primarySession.linked_tables || [];
  const allLinkedTables = [...existingLinkedTables, ...linkedTableIds];

  await ctx.db.patch(args.primarySessionId, {
    linked_tables: allLinkedTables,
    last_activity_at: now,
    updated_at: now,
  });

  const currentUser = await requireCurrentUser(ctx);
  await ctx.db.insert("activity_logs", {
    restaurant_id: primarySession.restaurant_id,
    user_id: currentUser._id,
    action: "tables_joined",
    resource_type: "session",
    resource_id: args.primarySessionId.toString(),
    details: {
      primary_session_id: args.primarySessionId,
      tables_joined: linkedTableIds.map((id) => id.toString()),
      linked_session_ids: linkedSessionIds.map((id) => id.toString()),
    },
    created_at: now,
  });

  const updatedSession = await ctx.db.get(args.primarySessionId);
  return {
    session: updatedSession,
    linkedTableIds,
    linkedSessionIds,
    totalLinkedTables: allLinkedTables.length,
  };
}

/**
 * Move an entire active session from one table to another table.
 */
export async function moveSessionToTableHandler(
  ctx: MutationCtx,
  args: {
    sessionId: Id<"table_sessions">;
    targetTableId: Id<"restaurant_tables">;
  }
) {
  const sessionInput = await ctx.db.get(args.sessionId);
  if (!sessionInput) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Session not found",
    });
  }

  const session = sessionInput.primary_session_id
    ? await ctx.db.get(sessionInput.primary_session_id)
    : sessionInput;

  if (!session) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Primary session not found",
    });
  }

  if (session.status !== "active") {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Session is not active",
    });
  }

  if (session.linked_tables && session.linked_tables.length > 0) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Cannot move a joined session. Separate linked tables first.",
    });
  }

  await requirePermission(ctx, session.restaurant_id, "tables");

  const targetTable = await ctx.db.get(args.targetTableId);
  if (!targetTable || targetTable.restaurant_id !== session.restaurant_id) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Target table not found in this restaurant",
    });
  }

  if (session.table_id === args.targetTableId) {
    return {
      success: true,
      moved: false,
      sessionId: session._id,
      previousTableId: session.table_id,
      targetTableId: args.targetTableId,
    };
  }

  const existingTargetSession = await getActiveSessionForTable(ctx, args.targetTableId);
  if (existingTargetSession && existingTargetSession._id !== session._id) {
    throw new ConvexError({
      code: "CONFLICT",
      message: "Target table already has an active session",
    });
  }

  const now = Date.now();
  const previousTableId = session.table_id;

  await ctx.db.patch(session._id, {
    table_id: args.targetTableId,
    last_activity_at: now,
    updated_at: now,
  });

  const sessionOrders = await ctx.db
    .query("orders")
    .withIndex("by_table_session_id", (q) => q.eq("table_session_id", session._id))
    .collect();

  for (const order of sessionOrders) {
    await ctx.db.patch(order._id, {
      table_id: args.targetTableId,
      updated_at: now,
    });
  }

  {
    const mover = { kind: "user" as const, userId: (await requireCurrentUser(ctx))._id };
    await sessions.refreshTableStatus(ctx, args.targetTableId, mover);
    await sessions.refreshTableStatus(ctx, previousTableId, mover);
  }

  return {
    success: true,
    moved: true,
    sessionId: session._id,
    previousTableId,
    targetTableId: args.targetTableId,
  };
}

/**
 * Move a single order from its current table/session to another table.
 */
export async function moveOrderToTableHandler(
  ctx: MutationCtx,
  args: {
    orderId: Id<"orders">;
    targetTableId: Id<"restaurant_tables">;
    targetSessionId?: Id<"table_sessions">;
  }
) {
  const order = await ctx.db.get(args.orderId);
  if (!order) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Order not found",
    });
  }

  await requirePermission(ctx, order.restaurant_id, "orders");

  const targetTable = await ctx.db.get(args.targetTableId);
  if (!targetTable || targetTable.restaurant_id !== order.restaurant_id) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Target table not found in this restaurant",
    });
  }

  const sourceSessionId = order.table_session_id ?? null;
  const sourceTableId = order.table_id ?? null;

  let destinationSessionId: Id<"table_sessions"> | undefined = args.targetSessionId;

  if (destinationSessionId) {
    const providedSession = await ctx.db.get(destinationSessionId);
    if (!providedSession) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Target session not found",
      });
    }
    if (providedSession.restaurant_id !== order.restaurant_id) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Target session belongs to another restaurant",
      });
    }
    if (providedSession.status !== "active") {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Target session is not active",
      });
    }

    destinationSessionId = providedSession.primary_session_id ?? providedSession._id;
  } else {
    const existingTargetSession = await getActiveSessionForTable(ctx, args.targetTableId);
    if (existingTargetSession) {
      destinationSessionId =
        existingTargetSession.primary_session_id ?? existingTargetSession._id;
    } else {
      destinationSessionId = await sessions.openSession(ctx, {
        restaurantId: order.restaurant_id,
        tableId: args.targetTableId,
        sessionCode: generateSessionPIN(),
        origin: "move",
        userId: (await requireCurrentUser(ctx))._id,
      });
    }
  }

  if (
    sourceSessionId === destinationSessionId &&
    sourceTableId === args.targetTableId
  ) {
    return {
      success: true,
      moved: false,
      orderId: args.orderId,
      sessionId: destinationSessionId,
    };
  }

  const now = Date.now();
  await ctx.db.patch(args.orderId, {
    table_id: args.targetTableId,
    table_session_id: destinationSessionId,
    updated_at: now,
  });

  {
    const mover = { kind: "user" as const, userId: (await requireCurrentUser(ctx))._id };
    await sessions.refreshTableStatus(ctx, args.targetTableId, mover);
    if (sourceSessionId) {
      await closeSessionIfEmptyAndStaffOnly(ctx, sourceSessionId, "staff_closed");
    }
    if (sourceTableId) {
      await sessions.refreshTableStatus(ctx, sourceTableId, mover);
    }
  }

  if (destinationSessionId) {
    await refreshSessionFinancialSummary(ctx, destinationSessionId);
  }
  if (sourceSessionId && sourceSessionId !== destinationSessionId) {
    await refreshSessionFinancialSummary(ctx, sourceSessionId);
  }

  return {
    success: true,
    moved: true,
    orderId: args.orderId,
    sessionId: destinationSessionId,
    targetTableId: args.targetTableId,
  };
}

/**
 * Unjoin/separate a table from a shared session.
 */
export async function unjoinTableHandler(
  ctx: MutationCtx,
  args: {
    primarySessionId: Id<"table_sessions">;
    tableIdToRemove: Id<"restaurant_tables">;
    createNewSession?: boolean;
    moveOrderIds?: Id<"orders">[];
  }
) {
  const primarySession = await ctx.db.get(args.primarySessionId);
  if (!primarySession) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Session not found" });
  }

  await requireFeature(ctx, primarySession.restaurant_id, "ordering");

  if (primarySession.primary_session_id) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Cannot unjoin from a linked session. Use the primary session instead.",
    });
  }

  const linkedTables = primarySession.linked_tables || [];
  if (!linkedTables.includes(args.tableIdToRemove)) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Table is not linked to this session",
    });
  }

  const table = await ctx.db.get(args.tableIdToRemove);
  if (!table) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Table not found" });
  }

  const now = Date.now();
  let newSessionId: Id<"table_sessions"> | null = null;

  const placeholderSession = await ctx.db
    .query("table_sessions")
    .withIndex("by_primary_session", (q) =>
      q.eq("primary_session_id", args.primarySessionId)
    )
    .filter((q) => q.eq(q.field("table_id"), args.tableIdToRemove))
    .first();

  if (placeholderSession) {
    await ctx.db.delete(placeholderSession._id);
  }

  const updatedLinkedTables = linkedTables.filter((id) => id !== args.tableIdToRemove);
  await ctx.db.patch(args.primarySessionId, {
    linked_tables: updatedLinkedTables.length > 0 ? updatedLinkedTables : undefined,
    last_activity_at: now,
    updated_at: now,
  });

  if (args.createNewSession) {
    newSessionId = await sessions.openSession(ctx, {
      restaurantId: primarySession.restaurant_id,
      tableId: args.tableIdToRemove,
      sessionCode: generateSessionPIN(),
      origin: "unjoin",
      userId: (await requireCurrentUser(ctx))._id,
    });

    if (args.moveOrderIds && args.moveOrderIds.length > 0) {
      for (const orderId of args.moveOrderIds) {
        const order = await ctx.db.get(orderId);
        if (order && order.table_session_id === args.primarySessionId) {
          await ctx.db.patch(orderId, {
            table_session_id: newSessionId,
            updated_at: now,
          });
        }
      }
    }
  }
  await sessions.refreshTableStatus(ctx, args.tableIdToRemove, { kind: "user", userId: (await requireCurrentUser(ctx))._id });

  if (newSessionId) {
    await refreshSessionFinancialSummary(ctx, newSessionId);
  }
  await refreshSessionFinancialSummary(ctx, args.primarySessionId);

  const currentUser = await requireCurrentUser(ctx);
  await ctx.db.insert("activity_logs", {
    restaurant_id: primarySession.restaurant_id,
    user_id: currentUser._id,
    action: "table_unjoined",
    resource_type: "session",
    resource_id: args.primarySessionId.toString(),
    details: {
      primary_session_id: args.primarySessionId,
      table_removed: args.tableIdToRemove.toString(),
      table_number: table.table_number,
      new_session_created: !!newSessionId,
      new_session_id: newSessionId?.toString(),
      orders_moved: args.moveOrderIds?.length || 0,
    },
    created_at: now,
  });

  return {
    success: true,
    tableId: args.tableIdToRemove,
    newSessionId,
    remainingLinkedTables: updatedLinkedTables.length,
  };
}

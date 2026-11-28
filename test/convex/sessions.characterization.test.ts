/**
 * Characterization tests: table-session lifecycle and table operations.
 *
 * These pin the CURRENT observable behavior of the production session paths
 * before the domain refactor. They must
 * stay green against today's code. Assertions that pin a defect the spec
 * already knows about carry a `// KNOWN_DEFECT(<ref>)` marker so they can be
 * flipped when the defect is fixed.
 *
 * Covered here: createStaffSession, closeSession, joinTables/unjoinTable,
 * moveOrderToTable. Payments live in sessions-payments.characterization.test.ts.
 */
import { describe, expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import { createConvexTest, seedItem, seedRestaurant, seedTable } from "./harness";
import {
  asUser,
  createTableOrder,
  expectConvexError,
  getActiveSessionForTable,
  getActivityLogs,
  getDoc,
  getDocOrNull,
  getOrderHistory,
  getPlaceholderSessions,
  getSessionOrders,
  openStaffSession,
} from "./helpers/sessions";

describe("sessions: staff session open", () => {
  it("createStaffSession writes an active session with zeroed summary and occupies the table", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const asOwner = asUser(t, owner);

    const before = Date.now();
    const result = await asOwner.mutation(api.sessions.createStaffSession, {
      tableId,
      expectedGuests: 3,
    });

    expect(result.tableNumber).toBe("1");
    expect(result.sessionCode).toMatch(/^\d{4}$/);

    const session = await getDoc(t, result.sessionId);
    expect(session.status).toBe("active");
    expect(session.table_id).toBe(tableId);
    expect(session.restaurant_id).toBe(restaurantId);
    expect(session.session_code).toBe(result.sessionCode);
    expect(session.expected_guests).toBe(3);
    expect(session.primary_session_id).toBeUndefined();
    expect(session.linked_tables).toBeUndefined();
    expect(session.started_at).toBeGreaterThanOrEqual(before);
    expect(session.last_activity_at).toBe(session.started_at);
    expect(session.closed_at).toBeUndefined();
    expect(session.summary_order_count).toBe(0);
    expect(session.summary_total_amount).toBe(0);
    expect(session.summary_paid_amount).toBe(0);
    expect(session.summary_total_discount).toBe(0);
    expect(session.summary_has_unpaid_orders).toBe(false);

    const table = await getDoc(t, tableId);
    expect(table.status).toBe("occupied");

    // Staff-opened sessions create no session_members row (spec 6.2 SessionOpened "Today").
    const members = await t.run(async (ctx) =>
      ctx.db
        .query("session_members")
        .withIndex("by_table_session_id", (q) => q.eq("table_session_id", result.sessionId))
        .collect()
    );
    expect(members).toHaveLength(0);
  });

  it("rejects a second active session on the same table with CONFLICT", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const asOwner = asUser(t, owner);

    const sessionId = await openStaffSession(asOwner, tableId);
    const error = await expectConvexError(
      asOwner.mutation(api.sessions.createStaffSession, { tableId }),
      "CONFLICT"
    );
    expect(error.message).toBe("Table already has an active session");
    expect(error.data?.sessionId).toBe(sessionId);
  });

  it("orders.create does NOT auto-open a session; the order is only attached when tableSessionId is passed", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const asOwner = asUser(t, owner);

    const detached = await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      lines: [{ itemId, quantity: 1 }],
    });
    expect(detached.table_id).toBe(tableId);
    expect(detached.table_session_id).toBeUndefined();
    expect(await getActiveSessionForTable(t, tableId)).toBeNull();
    // ...but the table is still flipped to occupied by the order alone.
    expect((await getDoc(t, tableId)).status).toBe("occupied");

    const sessionId = await openStaffSession(asOwner, tableId);
    const attached = await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [{ itemId, quantity: 2 }],
    });
    expect(attached.table_session_id).toBe(sessionId);
    expect(attached.status).toBe("accepted");
    expect(attached.payment_status).toBe("pending");
    expect(attached.subtotal).toBe(2000);
    expect(attached.total_amount).toBe(2000);
    expect(attached.discount_amount).toBe(0);

    // Session summary is refreshed by orders.create (via updateOrderTotals).
    const session = await getDoc(t, sessionId);
    expect(session.summary_order_count).toBe(1);
    expect(session.summary_total_amount).toBe(2000);
    expect(session.summary_paid_amount).toBe(0);
    expect(session.summary_has_unpaid_orders).toBe(true);
  });
});

describe("sessions: closeSession", () => {
  it("rejects closing with unpaid orders when cancelUnpaidOrders is not set", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1250 });
    const asOwner = asUser(t, owner);

    const sessionId = await openStaffSession(asOwner, tableId);
    const order = await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [{ itemId, quantity: 2 }],
    });

    const error = await expectConvexError(
      asOwner.mutation(api.sessions.closeSession, { sessionId }),
      "SESSION_HAS_UNPAID_ORDERS"
    );
    expect(error.message).toContain("1 pedido(s) sin pagar");
    expect(error.message).toContain("25.00 EUR");

    // Nothing changed.
    expect((await getDoc(t, sessionId)).status).toBe("active");
    expect((await getDoc(t, tableId)).status).toBe("occupied");
    const orderAfter = await getDoc(t, order._id);
    expect(orderAfter.status).toBe("accepted");
    expect(orderAfter.payment_status).toBe("pending");
  });

  it("cancelUnpaidOrders=true cancels the unpaid orders, closes the session and frees the table", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const asOwner = asUser(t, owner);

    const sessionId = await openStaffSession(asOwner, tableId);
    const order = await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [{ itemId, quantity: 1 }],
    });

    const result = await asOwner.mutation(api.sessions.closeSession, {
      sessionId,
      cancelUnpaidOrders: true,
    });
    expect(result).toEqual({ success: true, linkedTablesCleanedUp: 0, autoCompletedCount: 0 });

    const orderAfter = await getDoc(t, order._id);
    expect(orderAfter.status).toBe("cancelled");
    expect(orderAfter.payment_status).toBe("cancelled");
    expect(orderAfter.notes).toBe("[Cancelled: mesa cerrada con pedidos sin pagar]");
    expect(orderAfter.updated_by).toBe(owner.userId);

    const history = await getOrderHistory(t, order._id);
    const cancelEntry = history.find((h) => h.status === "cancelled");
    expect(cancelEntry).toBeDefined();
    expect(cancelEntry?.previous_status).toBe("accepted");
    expect(cancelEntry?.payment_status).toBe("cancelled");
    expect(cancelEntry?.previous_payment_status).toBe("pending");

    const session = await getDoc(t, sessionId);
    expect(session.status).toBe("closed");
    expect(session.close_reason).toBe("staff_closed");
    expect(session.closed_at).toBeDefined();

    expect((await getDoc(t, tableId)).status).toBe("available");
  });

  it("refuses to auto-cancel served (ready) unpaid orders even with cancelUnpaidOrders", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const asOwner = asUser(t, owner);

    const sessionId = await openStaffSession(asOwner, tableId);
    const order = await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [{ itemId, quantity: 1 }],
    });
    await t.run(async (ctx) => {
      await ctx.db.patch(order._id, { status: "ready" });
    });

    await expectConvexError(
      asOwner.mutation(api.sessions.closeSession, { sessionId, cancelUnpaidOrders: true }),
      "SESSION_HAS_SERVED_UNPAID_ORDERS"
    );
    expect((await getDoc(t, sessionId)).status).toBe("active");
    expect((await getDoc(t, order._id)).status).toBe("ready");
  });

  it("after full payment, closeSession completes the orders, records history and frees the table", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const asOwner = asUser(t, owner);

    const sessionId = await openStaffSession(asOwner, tableId);
    const orderA = await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [{ itemId, quantity: 1 }],
    });
    const orderB = await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [{ itemId, quantity: 2 }],
    });

    await asOwner.mutation(api.sessions.bulkMarkPaid, { sessionId, paymentMethod: "cash" });

    const result = await asOwner.mutation(api.sessions.closeSession, {
      sessionId,
      reason: "payment_completed",
    });
    expect(result).toEqual({ success: true, linkedTablesCleanedUp: 0, autoCompletedCount: 2 });

    for (const orderId of [orderA._id, orderB._id]) {
      const order = await getDoc(t, orderId);
      expect(order.status).toBe("completed");
      expect(order.payment_status).toBe("paid");
      const history = await getOrderHistory(t, orderId);
      const completion = history.find((h) => h.status === "completed");
      expect(completion?.previous_status).toBe("accepted");
      expect(completion?.notes).toBe("Auto-completed on session close (no remaining due)");
      expect(completion?.changed_by).toBe(owner.userId);
    }

    const session = await getDoc(t, sessionId);
    expect(session.status).toBe("closed");
    expect(session.close_reason).toBe("payment_completed");
    expect((await getDoc(t, tableId)).status).toBe("available");
  });

  it("closing an already-closed session is rejected with INVALID_OPERATION", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const asOwner = asUser(t, owner);

    const sessionId = await openStaffSession(asOwner, tableId);
    await asOwner.mutation(api.sessions.closeSession, { sessionId });
    await expectConvexError(
      asOwner.mutation(api.sessions.closeSession, { sessionId }),
      "INVALID_OPERATION"
    );
  });
});

describe("sessions: joinTables / unjoinTable", () => {
  it("joinTables creates active placeholder sessions, links the tables, occupies them and logs the action", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId: t1 } = await seedTable(t, restaurantId, { number: "1" });
    const { tableId: t2 } = await seedTable(t, restaurantId, { number: "2" });
    const { tableId: t3 } = await seedTable(t, restaurantId, { number: "3" });
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 500 });
    const asOwner = asUser(t, owner);

    const primaryId = await openStaffSession(asOwner, t1);
    const primaryBefore = await getDoc(t, primaryId);

    const result = await asOwner.mutation(api.sessions.joinTables, {
      primarySessionId: primaryId,
      tableIdsToJoin: [t2, t3],
    });
    expect(result.linkedTableIds).toEqual([t2, t3]);
    expect(result.linkedSessionIds).toHaveLength(2);
    expect(result.totalLinkedTables).toBe(2);

    const primary = await getDoc(t, primaryId);
    expect(primary.linked_tables).toEqual([t2, t3]);
    expect(primary.status).toBe("active");

    const placeholders = await getPlaceholderSessions(t, primaryId);
    expect(placeholders).toHaveLength(2);
    for (const placeholder of placeholders) {
      expect(placeholder.status).toBe("active");
      expect(placeholder.primary_session_id).toBe(primaryId);
      expect(placeholder.session_code).toBe(primaryBefore.session_code);
      expect([t2, t3]).toContain(placeholder.table_id);
      expect(placeholder.summary_order_count).toBe(0);
    }

    expect((await getDoc(t, t2)).status).toBe("occupied");
    expect((await getDoc(t, t3)).status).toBe("occupied");

    const logs = await getActivityLogs(t, restaurantId, "tables_joined");
    expect(logs).toHaveLength(1);
    expect(logs[0].resource_type).toBe("session");
    expect(logs[0].resource_id).toBe(primaryId);
    expect(logs[0].user_id).toBe(owner.userId);
    expect(logs[0].details).toEqual({
      primary_session_id: primaryId,
      tables_joined: [t2, t3],
      linked_session_ids: result.linkedSessionIds,
    });

    // An order placed against a placeholder session is re-parented to the primary.
    const placeholderForT2 = placeholders.find((p) => p.table_id === t2)!;
    const order = await createTableOrder(asOwner, {
      restaurantId,
      tableId: t2,
      sessionId: placeholderForT2._id,
      lines: [{ itemId, quantity: 1 }],
    });
    expect(order.table_id).toBe(t2);
    expect(order.table_session_id).toBe(primaryId);

    // Joining a table that already has an active session is a CONFLICT.
    const { tableId: t4 } = await seedTable(t, restaurantId, { number: "4" });
    await openStaffSession(asOwner, t4);
    await expectConvexError(
      asOwner.mutation(api.sessions.joinTables, { primarySessionId: primaryId, tableIdsToJoin: [t4] }),
      "CONFLICT"
    );

    // Joining through a placeholder (linked) session is rejected.
    await expectConvexError(
      asOwner.mutation(api.sessions.joinTables, {
        primarySessionId: placeholderForT2._id,
        tableIdsToJoin: [t4],
      }),
      "BAD_REQUEST"
    );
  });

  it("unjoinTable deletes the placeholder, unlinks the table, frees it and logs; with createNewSession it moves orders instead", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId: t1 } = await seedTable(t, restaurantId, { number: "1" });
    const { tableId: t2 } = await seedTable(t, restaurantId, { number: "2" });
    const { tableId: t3 } = await seedTable(t, restaurantId, { number: "3" });
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 700 });
    const asOwner = asUser(t, owner);

    const primaryId = await openStaffSession(asOwner, t1);
    await asOwner.mutation(api.sessions.joinTables, {
      primarySessionId: primaryId,
      tableIdsToJoin: [t2, t3],
    });
    const orderOnPrimary = await createTableOrder(asOwner, {
      restaurantId,
      tableId: t1,
      sessionId: primaryId,
      lines: [{ itemId, quantity: 1 }],
    });
    const orderToMove = await createTableOrder(asOwner, {
      restaurantId,
      tableId: t3,
      sessionId: primaryId,
      lines: [{ itemId, quantity: 2 }],
    });

    // Plain unjoin of T2.
    const unjoinT2 = await asOwner.mutation(api.sessions.unjoinTable, {
      primarySessionId: primaryId,
      tableIdToRemove: t2,
    });
    expect(unjoinT2).toEqual({ success: true, tableId: t2, newSessionId: null, remainingLinkedTables: 1 });

    let placeholders = await getPlaceholderSessions(t, primaryId);
    expect(placeholders.map((p) => p.table_id)).toEqual([t3]);
    expect((await getDoc(t, primaryId)).linked_tables).toEqual([t3]);
    expect((await getDoc(t, t2)).status).toBe("available");

    // Unjoin T3 into its own session, moving one order.
    const unjoinT3 = await asOwner.mutation(api.sessions.unjoinTable, {
      primarySessionId: primaryId,
      tableIdToRemove: t3,
      createNewSession: true,
      moveOrderIds: [orderToMove._id],
    });
    expect(unjoinT3.success).toBe(true);
    expect(unjoinT3.remainingLinkedTables).toBe(0);
    expect(unjoinT3.newSessionId).not.toBeNull();

    placeholders = await getPlaceholderSessions(t, primaryId);
    expect(placeholders).toHaveLength(0);
    const primary = await getDoc(t, primaryId);
    expect(primary.linked_tables).toBeUndefined();

    const newSession = await getDoc(t, unjoinT3.newSessionId!);
    expect(newSession.status).toBe("active");
    expect(newSession.table_id).toBe(t3);
    expect(newSession.primary_session_id).toBeUndefined();
    expect(newSession.summary_order_count).toBe(1);
    expect(newSession.summary_total_amount).toBe(1400);
    // Table stays occupied because a new session now lives there.
    expect((await getDoc(t, t3)).status).toBe("occupied");

    const moved = await getDoc(t, orderToMove._id);
    expect(moved.table_session_id).toBe(unjoinT3.newSessionId);
    // unjoinTable re-parents the session but leaves table_id untouched (it was already T3).
    expect(moved.table_id).toBe(t3);
    expect((await getDoc(t, orderOnPrimary._id)).table_session_id).toBe(primaryId);

    // Primary summary now only counts its own order.
    expect(primary.summary_order_count).toBe(1);
    expect(primary.summary_total_amount).toBe(700);

    const logs = await getActivityLogs(t, restaurantId, "table_unjoined");
    expect(logs).toHaveLength(2);
    const t3Log = logs.find((l) => (l.details as { table_removed: string }).table_removed === t3);
    expect(t3Log?.details).toEqual({
      primary_session_id: primaryId,
      table_removed: t3,
      table_number: "3",
      new_session_created: true,
      new_session_id: unjoinT3.newSessionId,
      orders_moved: 1,
    });

    // Unjoining a table that is not linked is rejected.
    await expectConvexError(
      asOwner.mutation(api.sessions.unjoinTable, { primarySessionId: primaryId, tableIdToRemove: t2 }),
      "BAD_REQUEST"
    );
  });

  it("closeSession on a primary with linked tables closes the placeholders, frees the tables and logs the cleanup", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId: t1 } = await seedTable(t, restaurantId, { number: "1" });
    const { tableId: t2 } = await seedTable(t, restaurantId, { number: "2" });
    const asOwner = asUser(t, owner);

    const primaryId = await openStaffSession(asOwner, t1);
    await asOwner.mutation(api.sessions.joinTables, { primarySessionId: primaryId, tableIdsToJoin: [t2] });

    const result = await asOwner.mutation(api.sessions.closeSession, { sessionId: primaryId });
    expect(result).toEqual({ success: true, linkedTablesCleanedUp: 1, autoCompletedCount: 0 });

    const primary = await getDoc(t, primaryId);
    expect(primary.status).toBe("closed");
    expect(primary.linked_tables).toEqual([]);

    const placeholders = await getPlaceholderSessions(t, primaryId);
    expect(placeholders).toHaveLength(1);
    expect(placeholders[0].status).toBe("closed");
    expect(placeholders[0].close_reason).toBe("staff_closed");

    expect((await getDoc(t, t1)).status).toBe("available");
    expect((await getDoc(t, t2)).status).toBe("available");

    const logs = await getActivityLogs(t, restaurantId, "linked_tables_cleanup");
    expect(logs).toHaveLength(1);
    expect(logs[0].resource_type).toBe("table_session");
    expect(logs[0].details).toEqual({
      primarySessionId: primaryId,
      linkedTablesCount: 1,
      linkedTablesCleanedUp: 1,
    });
  });
});

describe("sessions: moveOrderToTable", () => {
  it("re-parents the order to a fresh session on the target, occupies the target and keeps the discount", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId: t1 } = await seedTable(t, restaurantId, { number: "1" });
    const { tableId: t2 } = await seedTable(t, restaurantId, { number: "2" });
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const asOwner = asUser(t, owner);

    const sourceSessionId = await openStaffSession(asOwner, t1);
    const order = await createTableOrder(asOwner, {
      restaurantId,
      tableId: t1,
      sessionId: sourceSessionId,
      lines: [{ itemId, quantity: 2 }],
    });
    await asOwner.mutation(api.sessions.applySessionDiscount, {
      sessionId: sourceSessionId,
      discountAmount: 300,
    });
    expect((await getDoc(t, order._id)).discount_amount).toBe(300);

    const result = await asOwner.mutation(api.sessions.moveOrderToTable, {
      orderId: order._id,
      targetTableId: t2,
    });
    expect(result.success).toBe(true);
    expect(result.moved).toBe(true);
    expect(result.targetTableId).toBe(t2);
    expect(result.sessionId).not.toBe(sourceSessionId);

    const moved = await getDoc(t, order._id);
    expect(moved.table_id).toBe(t2);
    expect(moved.table_session_id).toBe(result.sessionId);
    expect(moved.discount_amount).toBe(300);

    const targetSession = await getDoc(t, result.sessionId!);
    expect(targetSession.status).toBe("active");
    expect(targetSession.table_id).toBe(t2);
    expect(targetSession.summary_order_count).toBe(1);
    expect(targetSession.summary_total_amount).toBe(1700);
    expect(targetSession.summary_total_discount).toBe(300);
    expect((await getDoc(t, t2)).status).toBe("occupied");

    // Source: restaurant.can_order is true, so the now-empty source session is
    // NOT auto-closed and the source table stays occupied.
    const source = await getDoc(t, sourceSessionId);
    expect(source.status).toBe("active");
    expect(source.summary_order_count).toBe(0);
    expect(source.summary_total_amount).toBe(0);
    expect(source.summary_has_unpaid_orders).toBe(false);
    expect((await getDoc(t, t1)).status).toBe("occupied");
    expect(await getSessionOrders(t, sourceSessionId)).toHaveLength(0);

    // No order_history row is written for the move (spec 6.1 "Today").
    const history = await getOrderHistory(t, order._id);
    expect(history.every((h) => h.status !== "moved")).toBe(true);
  });

  it("reuses the active session already on the target table and is a no-op for same-table moves", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId: t1 } = await seedTable(t, restaurantId, { number: "1" });
    const { tableId: t2 } = await seedTable(t, restaurantId, { number: "2" });
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const asOwner = asUser(t, owner);

    const s1 = await openStaffSession(asOwner, t1);
    const s2 = await openStaffSession(asOwner, t2);
    const order = await createTableOrder(asOwner, {
      restaurantId,
      tableId: t1,
      sessionId: s1,
      lines: [{ itemId, quantity: 1 }],
    });

    const moved = await asOwner.mutation(api.sessions.moveOrderToTable, {
      orderId: order._id,
      targetTableId: t2,
    });
    expect(moved.moved).toBe(true);
    expect(moved.sessionId).toBe(s2);
    expect((await getDoc(t, order._id)).table_session_id).toBe(s2);
    expect((await getDoc(t, s2)).summary_order_count).toBe(1);
    expect(await getDocOrNull(t, s1)).not.toBeNull();

    const noop = await asOwner.mutation(api.sessions.moveOrderToTable, {
      orderId: order._id,
      targetTableId: t2,
    });
    expect(noop).toEqual({ success: true, moved: false, orderId: order._id, sessionId: s2 });
  });
});

import { describe, expect, it } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { createConvexTest, expectConvexError, seedItem, seedRestaurant, seedTable, type Harness } from "./harness";
import { asUser, createTableOrder, getDoc, openStaffSession } from "./helpers/sessions";

/**
 * Step 6 contract (docs/domain/DOMAIN_SPEC.md 5.3, 5.4): table status is a
 * projection of sessions and open orders; every session close runs the same
 * cleanup; auto-close is a scheduled sweep with full cleanup.
 */

async function facts(t: Harness, aggregateType: string, aggregateId: string) {
  return t.run(async (ctx) =>
    ctx.db
      .query("domain_events")
      .withIndex("by_aggregate", (q) => q.eq("aggregate_type", aggregateType).eq("aggregate_id", aggregateId))
      .collect()
  );
}

describe("table status projection", () => {
  it("follows sessions and open orders; manual holds survive while the table is free", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const asOwner = asUser(t, owner);

    // Manual hold on a free table.
    await asOwner.mutation(api.tables.updateStatus, { id: tableId, status: "reserved" });
    expect((await getDoc(t, tableId)).status).toBe("reserved");

    // Occupied is never set by hand.
    await expectConvexError(asOwner.mutation(api.tables.updateStatus, { id: tableId, status: "occupied" }), "INVALID_OPERATION");

    // A session occupies the table.
    const sessionId = await openStaffSession(asOwner, tableId);
    expect((await getDoc(t, tableId)).status).toBe("occupied");
    // A hold cannot be placed while in use.
    await expectConvexError(asOwner.mutation(api.tables.updateStatus, { id: tableId, status: "maintenance" }), "CONFLICT");

    // Closing the empty session frees the table (the hold was replaced by occupancy).
    await asOwner.mutation(api.sessions.closeSession, { sessionId });
    expect((await getDoc(t, tableId)).status).toBe("available");

    // An order on the table without a session also occupies it, until paid and completed.
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, tableId, items: [{ menuItemId: itemId, quantity: 1 }] });
    expect((await getDoc(t, tableId)).status).toBe("occupied");
    await asOwner.mutation(api.orders.processPayment, { orderId: order!._id, paymentMethod: "cash", amountPaid: 1000 });
    // Paid but still in the kitchen flow (accepted) → still occupied.
    expect((await getDoc(t, tableId)).status).toBe("occupied");
    await asOwner.mutation(api.orders.update, { id: order!._id, status: "completed" });
    expect((await getDoc(t, tableId)).status).toBe("available");

    const tableFacts = await facts(t, "table", tableId);
    expect(tableFacts.map((f) => (f.payload as { to: string }).to)).toEqual(["occupied", "available", "occupied", "available"]);
  });

  it("cancelling the last order frees the table; deleting the last order frees it too", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const asOwner = asUser(t, owner);
    const { order: a } = await asOwner.mutation(api.orders.create, { restaurantId, tableId, items: [{ menuItemId: itemId, quantity: 1 }] });
    const { order: b } = await asOwner.mutation(api.orders.create, { restaurantId, tableId, items: [{ menuItemId: itemId, quantity: 1 }] });
    await asOwner.mutation(api.orders.cancel, { id: a!._id, reason: "x" });
    expect((await getDoc(t, tableId)).status).toBe("occupied");
    await asOwner.mutation(api.orders.deleteOrder, { id: b!._id });
    expect((await getDoc(t, tableId)).status).toBe("available");
  });
});

describe("closeSession is the single implementation", () => {
  it("emits SessionOpened and SessionClosed, deactivates members, completes settled orders and frees joined tables", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId, { number: "1" });
    const { tableId: second } = await seedTable(t, restaurantId, { number: "2" });
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const asOwner = asUser(t, owner);

    const sessionId = await openStaffSession(asOwner, tableId);
    await asOwner.mutation(api.sessions.joinTables, { primarySessionId: sessionId, tableIdsToJoin: [second] });
    expect((await getDoc(t, second)).status).toBe("occupied");
    const order = await createTableOrder(asOwner, { restaurantId, tableId, sessionId, lines: [{ itemId, quantity: 1 }] });
    await asOwner.mutation(api.sessions.bulkMarkPaid, { sessionId, paymentMethod: "card" });

    const result = await asOwner.mutation(api.sessions.closeSession, { sessionId });
    expect(result).toMatchObject({ success: true, linkedTablesCleanedUp: 1, autoCompletedCount: 1 });

    expect((await getDoc(t, sessionId)).status).toBe("closed");
    expect((await getDoc(t, order._id)).status).toBe("completed");
    expect((await getDoc(t, tableId)).status).toBe("available");
    expect((await getDoc(t, second)).status).toBe("available");
    const placeholders = await t.run(async (ctx) =>
      ctx.db.query("table_sessions").withIndex("by_primary_session", (q) => q.eq("primary_session_id", sessionId)).collect()
    );
    expect(placeholders.every((p) => p.status === "closed")).toBe(true);

    const sessionFacts = await facts(t, "session", sessionId);
    expect(sessionFacts.map((f) => f.fact)).toEqual(["SessionOpened", "SessionClosed"]);
    expect(sessionFacts[1].payload).toMatchObject({ reason: "staff_closed", autoCompletedCount: 1, linkedTablesCleanedUp: 1 });
  });

  it("the scheduled sweep closes idle settled sessions with the full cleanup and leaves sessions with due alone", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId: paidTable } = await seedTable(t, restaurantId, { number: "1" });
    const { tableId: dueTable } = await seedTable(t, restaurantId, { number: "2" });
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const asOwner = asUser(t, owner);

    const settled = await openStaffSession(asOwner, paidTable);
    const settledOrder = await createTableOrder(asOwner, { restaurantId, tableId: paidTable, sessionId: settled, lines: [{ itemId, quantity: 1 }] });
    await asOwner.mutation(api.sessions.bulkMarkPaid, { sessionId: settled, paymentMethod: "cash" });
    const withDue = await openStaffSession(asOwner, dueTable);
    await createTableOrder(asOwner, { restaurantId, tableId: dueTable, sessionId: withDue, lines: [{ itemId, quantity: 1 }] });

    // Make both look idle for 3 hours.
    const stale = Date.now() - 3 * 60 * 60 * 1000;
    await t.run(async (ctx) => {
      await ctx.db.patch(settled, { last_activity_at: stale } as never);
      await ctx.db.patch(withDue, { last_activity_at: stale } as never);
    });

    const sweep = await t.mutation(internal.sessions.autoCloseStaleSessionsInternal, {});
    expect(sweep).toEqual({ closedCount: 1, skippedWithDue: 1 });

    const closed = await getDoc(t, settled);
    expect(closed.status).toBe("closed");
    expect(closed.close_reason).toBe("timeout");
    expect((await getDoc(t, settledOrder._id)).status).toBe("completed");
    expect((await getDoc(t, paidTable)).status).toBe("available");
    expect((await getDoc(t, withDue)).status).toBe("active");
    expect((await getDoc(t, dueTable)).status).toBe("occupied");
    const closeFact = (await facts(t, "session", settled)).find((f) => f.fact === "SessionClosed")!;
    expect(closeFact.actor).toEqual({ kind: "system", source: "sessions.auto-close" });
  });
});

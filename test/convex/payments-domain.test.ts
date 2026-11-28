import { describe, expect, it } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { createConvexTest, seedItem, seedRestaurant, seedTable, type Harness } from "./harness";
import { getOrderHistory } from "./helpers/ordering";
import {
  asUser,
  createTableOrder,
  getDoc,
  getOrderItems,
  getSessionTransactions,
  getTransactionAllocations,
  openStaffSession,
} from "./helpers/sessions";

/**
 * Step 3 contract (docs/domain/DOMAIN_SPEC.md 5.2, 6.2): every payment is a
 * ledger row stamped with the open shift; payment_status is a projection of
 * the ledger and item progress; refunds and reversals are negative rows.
 */

async function ledgerFor(t: Harness, orderId: Id<"orders">) {
  return t.run(async (ctx) =>
    ctx.db
      .query("session_payment_transactions")
      .withIndex("by_order_id", (q) => q.eq("order_id", orderId))
      .collect()
  );
}

async function factsFor(t: Harness, aggregateType: string, aggregateId: string) {
  return t.run(async (ctx) =>
    ctx.db
      .query("domain_events")
      .withIndex("by_aggregate", (q) => q.eq("aggregate_type", aggregateType).eq("aggregate_id", aggregateId))
      .collect()
  );
}

describe("quick sale (processPayment)", () => {
  it("writes one ledger row with the open shift, marks lines paid, and the session sees the order as settled", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t, { openShift: false });
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId } = await seedItem(t, restaurantId, { name: "Beer", priceCents: 1000 });
    const asOwner = asUser(t, owner);
    const shiftId = await asOwner.mutation(api.registerShifts.openShift, { restaurantId, openingCash: 5000 });

    const sessionId = await openStaffSession(asOwner, tableId);
    const order = await createTableOrder(asOwner, { restaurantId, tableId, sessionId, lines: [{ itemId, quantity: 2 }] });

    await asOwner.mutation(api.orders.processPayment, { orderId: order._id, paymentMethod: "cash", amountPaid: 2000 });

    const rows = await ledgerFor(t, order._id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: "payment",
      payment_method: "cash",
      payment_mode: "all",
      charged_amount: 2000,
      amount_total: 2000,
      table_session_id: sessionId,
      shift_id: shiftId,
      restaurant_id: restaurantId,
    });
    expect(rows[0].paid_at).toBeDefined();
    const allocations = await getTransactionAllocations(t, rows[0]._id);
    expect(allocations).toHaveLength(1);
    expect(allocations[0]).toMatchObject({ order_id: order._id, source_type: "item", allocated_amount: 2000, description: "Beer" });

    const [line] = await getOrderItems(t, order._id);
    expect(line.paid_quantity).toBe(2);
    expect(line.payment_status).toBe("paid");

    // The two definitions of "paid" agree now (spec 5.2).
    const unpaid = await asOwner.query(api.sessions.getUnpaidSessionItems, { sessionId });
    expect(unpaid.totalUnpaid).toBe(0);
    const session = await getDoc(t, sessionId);
    expect(session.summary_paid_amount).toBe(2000);
    expect(session.summary_has_unpaid_orders).toBe(false);
    await asOwner.mutation(api.sessions.closeSession, { sessionId });
    expect((await getDoc(t, order._id)).status).toBe("completed");

    const facts = await factsFor(t, "order", order._id);
    expect(facts.map((f) => f.fact)).toEqual(
      expect.arrayContaining(["OrderSettlementChanged", "OrderPaid", "OrderCommitted"])
    );
    expect((await factsFor(t, "payment", rows[0]._id))[0]).toMatchObject({
      fact: "PaymentRecorded",
      shift_id: shiftId,
    });
  });

  it("stamps no shift when the register is closed, and records the discount on the row", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t, { openShift: false });
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const asOwner = asUser(t, owner);
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }] });
    await asOwner.mutation(api.orders.processPayment, {
      orderId: order!._id,
      paymentMethod: "card",
      amountPaid: 800,
      discountAmount: 200,
    });
    const [row] = await ledgerFor(t, order!._id);
    expect(row.shift_id).toBeUndefined();
    expect(row).toMatchObject({ charged_amount: 800, gross_allocated_amount: 1000, discount_amount: 200 });
    expect(row.table_session_id).toBeUndefined();
    const allocations = await getTransactionAllocations(t, row._id);
    expect(allocations.map((a) => [a.source_type, a.allocated_amount])).toEqual([
      ["item", 1000],
      ["adjustment", -200],
    ]);
  });
});

describe("table payments", () => {
  it("bulkMarkPaid in cash writes a ledger row like card does, and projects every order to paid", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1500 });
    const asOwner = asUser(t, owner);
    const sessionId = await openStaffSession(asOwner, tableId);
    const a = await createTableOrder(asOwner, { restaurantId, tableId, sessionId, lines: [{ itemId, quantity: 1 }] });
    const b = await createTableOrder(asOwner, { restaurantId, tableId, sessionId, lines: [{ itemId, quantity: 2 }] });

    await asOwner.mutation(api.sessions.bulkMarkPaid, { sessionId, paymentMethod: "cash" });

    const rows = await getSessionTransactions(t, sessionId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "payment", payment_method: "cash", payment_mode: "all", charged_amount: 4500 });
    for (const order of [a, b]) {
      const doc = await getDoc(t, order._id);
      expect(doc.payment_status).toBe("paid");
      expect(doc.paid_at).toBeDefined();
      expect(doc.payment_method).toBe("cash");
      expect((await getOrderHistory(t, order._id)).some((h) => h.payment_status === "paid")).toBe(true);
    }
  });
});

describe("refund and reversal", () => {
  it("refund writes a negative ledger row and resets item progress", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const asOwner = asUser(t, owner);
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 2 }] });
    await asOwner.mutation(api.orders.processPayment, { orderId: order!._id, paymentMethod: "card", amountPaid: 2000 });

    await asOwner.mutation(api.orders.refund, { orderId: order!._id, reason: "cold" });

    const rows = await ledgerFor(t, order!._id);
    expect(rows.map((r) => [r.kind, r.charged_amount])).toEqual([
      ["payment", 2000],
      ["refund", -2000],
    ]);
    expect(rows[1].metadata).toMatchObject({ reason: "cold" });
    const [line] = await getOrderItems(t, order!._id);
    expect(line.paid_quantity).toBe(0);
    expect((await getDoc(t, order!._id)).payment_status).toBe("refunded");
    expect((await factsFor(t, "payment", rows[1]._id))[0].fact).toBe("RefundIssued");
  });

  it("mark-as-unpaid writes a reversal row and the projection flips back to pending", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const asOwner = asUser(t, owner);
    const sessionId = await openStaffSession(asOwner, tableId);
    const order = await createTableOrder(asOwner, { restaurantId, tableId, sessionId, lines: [{ itemId, quantity: 1 }] });
    await asOwner.mutation(api.orders.processPayment, { orderId: order._id, paymentMethod: "cash", amountPaid: 1000 });
    expect((await getDoc(t, order._id)).payment_status).toBe("paid");

    await asOwner.mutation(api.orders.update, { id: order._id, paymentStatus: "pending" });

    const doc = await getDoc(t, order._id);
    expect(doc.payment_status).toBe("pending");
    expect(doc.cash_amount).toBeUndefined();
    expect((await getOrderItems(t, order._id))[0].paid_quantity).toBe(0);
    const rows = await ledgerFor(t, order._id);
    expect(rows.map((r) => [r.kind, r.charged_amount])).toEqual([
      ["payment", 1000],
      ["reversal", -1000],
    ]);
    expect((await asOwner.query(api.sessions.getUnpaidSessionItems, { sessionId })).totalUnpaid).toBe(1000);
  });
});

describe("Stripe webhook", () => {
  it("payment_intent.succeeded settles the order through the ledger with the intent as provider reference", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t, { inventory: false });
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1200 });
    const asOwner = asUser(t, owner);
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }] });

    await t.mutation(internal.stripeWebhook.handlePaymentIntentSucceeded, {
      paymentIntentId: "pi_test_123",
      metadata: { order_type: "guest_order", order_id: order!._id },
      paymentMethodType: "card",
    });

    const doc = await getDoc(t, order!._id);
    expect(doc.payment_status).toBe("paid");
    expect(doc.paid_at).toBeDefined();
    expect(doc.stripe_payment_intent_id).toBe("pi_test_123");
    const rows = await ledgerFor(t, order!._id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "payment", payment_method: "card", provider_reference: "pi_test_123", charged_amount: 1200 });
    expect(rows[0].created_by).toBeUndefined();
    const facts = await factsFor(t, "payment", rows[0]._id);
    expect(facts[0].actor).toEqual({ kind: "system", source: "stripe.webhook" });
    expect((await getOrderItems(t, order!._id))[0].paid_quantity).toBe(1);
  });
});

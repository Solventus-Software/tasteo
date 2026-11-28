import { describe, expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { createConvexTest, expectConvexError, seedItem, seedRestaurant, seedTable, type Harness } from "./harness";
import { getAdjustmentsForOrder, seedIngredient, seedRecipe } from "./helpers/ordering";
import { denominations } from "./helpers/register";
import { asUser, createTableOrder, getDoc, openStaffSession } from "./helpers/sessions";

/**
 * Step 5 contract (docs/domain/DOMAIN_SPEC.md 5.5, 6.4): the Z report folds
 * the payment ledger by shift id; money is attributed by when it moved, not by
 * order creation time; close is guarded; X reports append; internal
 * consumption has one implementation and deducts through Inventory.
 */

async function reports(t: Harness, shiftId: Id<"register_shifts">) {
  return t.run(async (ctx) =>
    ctx.db.query("register_reports").withIndex("by_shift_id", (q) => q.eq("shift_id", shiftId)).collect()
  );
}

async function setup(t: Harness) {
  const { restaurantId, owner } = await seedRestaurant(t, { openShift: false });
  const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
  const asOwner = asUser(t, owner);
  const shiftId = await asOwner.mutation(api.registerShifts.openShift, { restaurantId, openingCash: 5000 });
  return { restaurantId, owner, itemId, asOwner, shiftId };
}

async function quickSale(asOwner: ReturnType<typeof asUser>, restaurantId: Id<"restaurants">, itemId: Id<"items">, qty: number, method: "cash" | "card" | "digital") {
  const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: qty }] });
  await asOwner.mutation(api.orders.processPayment, { orderId: order!._id, paymentMethod: method, amountPaid: qty * 1000 });
  return order!._id;
}

describe("shift figures come from the payment ledger", () => {
  it("counts a sale by the shift open when it was paid, even for an order created before the shift", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t, { openShift: false });
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const asOwner = asUser(t, owner);
    // Order created with no shift open.
    const { order: early } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 3 }] });

    const shiftId = await asOwner.mutation(api.registerShifts.openShift, { restaurantId, openingCash: 5000 });
    await asOwner.mutation(api.orders.processPayment, { orderId: early!._id, paymentMethod: "cash", amountPaid: 3000 });
    await quickSale(asOwner, restaurantId, itemId, 2, "card");

    const summary = await asOwner.query(api.registerShifts.getShiftSalesSummary, { restaurantId, shiftId });
    expect(summary).toMatchObject({
      summary_source: "ledger",
      sales_cash: 3000,
      sales_card: 2000,
      total_sales: 5000,
      total_orders: 2,
      average_ticket: 2500,
    });
  });

  it("card refunds reduce expected card; cash refunds reduce expected cash; reversals net out of sales", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, asOwner, shiftId } = await setup(t);
    const cashOrder = await quickSale(asOwner, restaurantId, itemId, 1, "cash");
    const cardOrder = await quickSale(asOwner, restaurantId, itemId, 2, "card");
    const reversed = await quickSale(asOwner, restaurantId, itemId, 1, "cash");
    await asOwner.mutation(api.orders.refund, { orderId: cashOrder, reason: "r1" });
    await asOwner.mutation(api.orders.refund, { orderId: cardOrder, reason: "r2" });
    await asOwner.mutation(api.orders.update, { id: reversed, paymentStatus: "pending" });

    // The reversed order is unpaid again, so the close must be forced.
    await asOwner.mutation(api.registerShifts.closeShift, {
      restaurantId,
      shiftId,
      cashDenominationBreakdown: denominations({ bill_50: 1 }), // 5000 counted
      countedCardTotal: 0,
      force: { reason: "test" },
    });
    const z = (await reports(t, shiftId)).find((r) => r.report_type === "z")!;
    // Sales: cash 1000 + 1000 − 1000 (reversal) = 1000; card 2000.
    expect(z.sales_cash).toBe(1000);
    expect(z.sales_card).toBe(2000);
    expect(z.refunds_total).toBe(3000);
    expect(z.refunds_cash).toBe(1000);
    expect(z.refunds_card).toBe(2000);
    // expected cash = 5000 + 1000 − 1000 = 5000 ; expected card = 2000 − 2000 = 0
    expect(z.expected_cash).toBe(5000);
    expect(z.difference).toBe(0);
    expect(z.expected_card).toBe(0);
    expect(z.summary_source).toBe("ledger");
  });

  it("internal consumption paid by the employee adds to expected cash and deducts stock only when inventory is on", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t, { openShift: false, inventory: true });
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 400 });
    const ingredientId = await seedIngredient(t, restaurantId, { stock: 1000 });
    await seedRecipe(t, restaurantId, itemId, [{ ingredientId, quantity: 100 }], { yieldQuantity: 2 });
    const asOwner = asUser(t, owner);
    const shiftId = await asOwner.mutation(api.registerShifts.openShift, { restaurantId, openingCash: 1000 });

    const consumption = await asOwner.mutation(api.registerShifts.createInternalConsumption, {
      restaurantId,
      shiftId,
      itemId,
      quantity: 2,
      isPaidByEmployee: true,
    });
    expect(consumption!.total_value).toBe(800);
    // Shared algorithm honours yield: 100/2 * 2 = 100.
    expect((await getDoc(t, ingredientId)).current_stock_quantity).toBe(900);
    const adjustments = await t.run(async (ctx) =>
      ctx.db
        .query("inventory_adjustments")
        .withIndex("by_reference", (q) => q.eq("reference_type", "internal_consumption").eq("reference_id", consumption!._id))
        .collect()
    );
    expect(adjustments).toHaveLength(1);
    expect(adjustments[0].adjustment_type).toBe("internal_consumption");

    const summary = await asOwner.query(api.registerShifts.getShiftSalesSummary, { restaurantId, shiftId });
    expect(summary?.internal_consumption_paid_value_total).toBe(800);
    await asOwner.mutation(api.registerShifts.closeShift, {
      restaurantId,
      shiftId,
      cashDenominationBreakdown: denominations({ bill_10: 1, bill_5: 1, coin_2: 1, coin_1: 1 }), // 1800
      countedCardTotal: 0,
    });
    const z = (await reports(t, shiftId)).find((r) => r.report_type === "z")!;
    expect(z.expected_cash).toBe(1800);
    expect(z.difference).toBe(0);

    // With inventory off, the consumption is recorded but nothing is deducted.
    await t.run(async (ctx) => ctx.db.patch(restaurantId, { inventory_enabled: false } as never));
    const shift2 = await asOwner.mutation(api.registerShifts.openShift, { restaurantId, openingCash: 0 });
    await asOwner.mutation(api.registerShifts.createInternalConsumption, { restaurantId, shiftId: shift2, itemId, quantity: 1 });
    expect((await getDoc(t, ingredientId)).current_stock_quantity).toBe(900);
  });

  it("the checkout path records internal consumption through the same service and deducts stock", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t, { openShift: false, inventory: true });
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const ingredientId = await seedIngredient(t, restaurantId, { stock: 500 });
    await seedRecipe(t, restaurantId, itemId, [{ ingredientId, quantity: 50 }]);
    const { tableId } = await seedTable(t, restaurantId);
    const asOwner = asUser(t, owner);
    const shiftId = await asOwner.mutation(api.registerShifts.openShift, { restaurantId, openingCash: 0 });
    const sessionId = await openStaffSession(asOwner, tableId);
    const order = await createTableOrder(asOwner, { restaurantId, tableId, sessionId, lines: [{ itemId, quantity: 2 }] });
    const [line] = await t.run(async (ctx) =>
      ctx.db.query("order_items").withIndex("by_order_id", (q) => q.eq("order_id", order._id)).collect()
    );

    await asOwner.mutation(api.sessions.convertSelectedItemsToInternalConsumption, {
      sessionId,
      items: [{ orderItemId: line._id, quantityToPay: 2 }],
    });

    const rows = await t.run(async (ctx) =>
      ctx.db.query("register_internal_consumptions").withIndex("by_shift_id", (q) => q.eq("shift_id", shiftId)).collect()
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ quantity: 2, is_paid_by_employee: false, total_value: 2000 });
    // The order commits on settlement and deducts its lines once; the
    // consumption record is accounting for who ate it, not a second deduction.
    expect((await getDoc(t, ingredientId)).current_stock_quantity).toBe(400);
    expect(await getAdjustmentsForOrder(t, order._id)).toHaveLength(1);
    const consumptionAdjustments = await t.run(async (ctx) =>
      ctx.db
        .query("inventory_adjustments")
        .withIndex("by_reference", (q) => q.eq("reference_type", "internal_consumption").eq("reference_id", rows[0]._id))
        .collect()
    );
    expect(consumptionAdjustments).toHaveLength(0);
    const shift = await getDoc(t, shiftId);
    // Cached totals are no longer patched onto the open shift; reports compute them.
    expect(shift.internal_consumption_count).toBeUndefined();
  });
});

describe("close guards and X reports", () => {
  it("refuses to close with an active session or an unpaid order, unless forced with a reason", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, asOwner, shiftId } = await setup(t);
    const { tableId } = await seedTable(t, restaurantId);
    const sessionId = await openStaffSession(asOwner, tableId);
    await createTableOrder(asOwner, { restaurantId, tableId, sessionId, lines: [{ itemId, quantity: 1 }] });

    const err = await expectConvexError(
      asOwner.mutation(api.registerShifts.closeShift, {
        restaurantId,
        shiftId,
        cashDenominationBreakdown: denominations({ bill_50: 1 }),
        countedCardTotal: 0,
      }),
      "SHIFT_HAS_OPEN_WORK"
    );
    expect(err).toMatchObject({ activeSessions: 1, unpaidOrders: 1 });
    expect((await getDoc(t, shiftId)).status).toBe("open");

    await asOwner.mutation(api.registerShifts.closeShift, {
      restaurantId,
      shiftId,
      cashDenominationBreakdown: denominations({ bill_50: 1 }),
      countedCardTotal: 0,
      force: { reason: "end of night, table walked out" },
    });
    const shift = await getDoc(t, shiftId);
    expect(shift.status).toBe("closed");
    expect(shift.force_close_reason).toBe("end of night, table walked out");
    expect(shift.summary_source).toBe("ledger");
  });

  it("appends a new X snapshot each time instead of replacing the previous one", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, asOwner, shiftId } = await setup(t);
    const first = await asOwner.mutation(api.registerShifts.generateXReport, { restaurantId, shiftId });
    await quickSale(asOwner, restaurantId, itemId, 1, "cash");
    const second = await asOwner.mutation(api.registerShifts.generateXReport, { restaurantId, shiftId });
    expect(second).not.toBe(first);
    const xs = (await reports(t, shiftId)).filter((r) => r.report_type === "x").sort((a, b) => a.generated_at - b.generated_at);
    expect(xs).toHaveLength(2);
    expect(xs[0].total_sales).toBe(0);
    expect(xs[1].total_sales).toBe(1000);
  });

  it("cash entries and exits are ledger rows only; the open shift document carries no running totals", async () => {
    const t = createConvexTest();
    const { restaurantId, asOwner, shiftId } = await setup(t);
    await asOwner.mutation(api.registerShifts.createCashEntry, { restaurantId, shiftId, amount: 700, description: "change" });
    await asOwner.mutation(api.registerShifts.createCashExit, { restaurantId, shiftId, amount: 200, description: "supplier" });
    const shift = await getDoc(t, shiftId);
    expect(shift.cash_entries_total).toBeUndefined();
    expect(shift.cash_exits_total).toBeUndefined();
    const summary = await asOwner.query(api.registerShifts.getShiftSalesSummary, { restaurantId, shiftId });
    expect(summary).toMatchObject({ cash_entries_total: 700, cash_exits_total: 200 });
    const facts = await t.run(async (ctx) =>
      ctx.db.query("domain_events").withIndex("by_shift", (q) => q.eq("shift_id", shiftId)).collect()
    );
    expect(facts.map((f) => f.fact)).toEqual(expect.arrayContaining(["ShiftOpened", "CashEntryRecorded", "CashExitRecorded"]));
  });
});

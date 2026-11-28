/**
 * Characterization tests for register shifts (convex/registerShifts.ts).
 *
 * These pin the CURRENT observable behaviour of the production register paths
 * before the domain refactor.
 * They must stay green against today's code. Assertions that pin a known
 * defect are marked `// KNOWN_DEFECT(<spec ref>)` so they can be flipped when
 * the defect is fixed.
 *
 * All money is in cents, all timestamps in ms.
 */
import { describe, expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import { createConvexTest, seedItem, seedRestaurant, seedTable } from "./harness";
import {
  createPaidStandaloneOrder,
  denominations,
  insertActiveSession,
  insertUnpaidOrderAt,
  seedRecipe,
  seedStaffMember,
} from "./helpers/register";

async function setup(options: { inventory?: boolean } = {}) {
  const t = createConvexTest();
  const { restaurantId, owner } = await seedRestaurant(t, { openShift: false, ...options });
  const asOwner = t.withIdentity(owner.identity);
  return { t, restaurantId, owner, asOwner };
}

describe("registerShifts.openShift", () => {
  it("writes an open shift with sequential shift_number and opening cash in cents", async () => {
    const { t, restaurantId, owner, asOwner } = await setup();

    const before = Date.now();
    const shiftId = await asOwner.mutation(api.registerShifts.openShift, {
      restaurantId,
      openingCash: 5000,
    });

    const shift = await t.run((ctx) => ctx.db.get(shiftId));
    expect(shift).toMatchObject({
      restaurant_id: restaurantId,
      status: "open",
      shift_number: 1,
      opening_cash: 5000,
      opened_by: owner.userId,
    });
    expect(shift!.opened_at).toBeGreaterThanOrEqual(before);
    expect(shift!.closed_at).toBeUndefined();

    // getCurrentShift returns the same document
    const current = await asOwner.query(api.registerShifts.getCurrentShift, { restaurantId });
    expect(current?._id).toBe(shiftId);
  });

  it("rejects a second openShift while one is open", async () => {
    const { t, restaurantId, asOwner } = await setup();
    await asOwner.mutation(api.registerShifts.openShift, { restaurantId, openingCash: 1000 });

    await expect(
      asOwner.mutation(api.registerShifts.openShift, { restaurantId, openingCash: 1000 })
    ).rejects.toThrow(/already open/i);

    const open = await t.run((ctx) =>
      ctx.db
        .query("register_shifts")
        .withIndex("by_restaurant_and_status", (q) =>
          q.eq("restaurant_id", restaurantId).eq("status", "open")
        )
        .collect()
    );
    expect(open).toHaveLength(1);
  });

  it("increments shift_number after open -> close -> open", async () => {
    const { t, restaurantId, asOwner } = await setup();
    const first = await asOwner.mutation(api.registerShifts.openShift, {
      restaurantId,
      openingCash: 1000,
    });
    await asOwner.mutation(api.registerShifts.closeShift, {
      restaurantId,
      shiftId: first,
      cashDenominationBreakdown: denominations({ bill_10: 1 }),
      countedCardTotal: 0,
    });
    const second = await asOwner.mutation(api.registerShifts.openShift, {
      restaurantId,
      openingCash: 2000,
    });

    const [s1, s2] = await t.run(async (ctx) => [await ctx.db.get(first), await ctx.db.get(second)]);
    expect(s1?.shift_number).toBe(1);
    expect(s1?.status).toBe("closed");
    expect(s2?.shift_number).toBe(2);
    expect(s2?.status).toBe("open");
  });
});

describe("registerShifts.createCashEntry / createCashExit", () => {
  it("writes ledger rows with created_by and no cached totals on the shift", async () => {
    const { t, restaurantId, owner, asOwner } = await setup();
    const shiftId = await asOwner.mutation(api.registerShifts.openShift, {
      restaurantId,
      openingCash: 5000,
    });

    const entry = await asOwner.mutation(api.registerShifts.createCashEntry, {
      restaurantId,
      shiftId,
      amount: 2000,
      description: "  Cambio del banco  ",
      notes: "  ",
    });
    const exit1 = await asOwner.mutation(api.registerShifts.createCashExit, {
      restaurantId,
      shiftId,
      amount: 500.4,
      description: "Pan",
      notes: "proveedor",
    });
    const exit2 = await asOwner.mutation(api.registerShifts.createCashExit, {
      restaurantId,
      shiftId,
      amount: 300,
      description: "Hielo",
    });

    expect(entry).toMatchObject({
      restaurant_id: restaurantId,
      shift_id: shiftId,
      amount: 2000,
      description: "Cambio del banco", // trimmed
      created_by: owner.userId,
    });
    expect(entry!.notes).toBeUndefined(); // blank notes dropped
    expect(exit1).toMatchObject({ amount: 500, description: "Pan", notes: "proveedor", created_by: owner.userId }); // rounded
    expect(exit2).toMatchObject({ amount: 300 });

    const rows = await t.run(async (ctx) => ({
      entries: await ctx.db
        .query("register_cash_entries")
        .withIndex("by_shift_id", (q) => q.eq("shift_id", shiftId))
        .collect(),
      exits: await ctx.db
        .query("register_cash_exits")
        .withIndex("by_shift_id", (q) => q.eq("shift_id", shiftId))
        .collect(),
      shift: await ctx.db.get(shiftId),
    }));
    expect(rows.entries).toHaveLength(1);
    expect(rows.exits).toHaveLength(2);
    // Step 5: the ledger rows are the only source; the open shift carries no running totals.
    expect(rows.shift?.cash_entries_total).toBeUndefined();
    expect(rows.shift?.cash_exits_total).toBeUndefined();

    // Live summary agrees with the ledger
    const summary = await asOwner.query(api.registerShifts.getShiftSalesSummary, { restaurantId });
    expect(summary?.cash_entries_total).toBe(2000);
    expect(summary?.cash_exits_total).toBe(800);

    // Read queries expose the rows and totals
    const exits = await asOwner.query(api.registerShifts.getCashExitsByShift, { shiftId });
    expect(exits.totalAmount).toBe(800);
    expect(exits.exits).toHaveLength(2);
    const entries = await asOwner.query(api.registerShifts.getCashEntriesByShift, { shiftId });
    expect(entries.totalAmount).toBe(2000);
    expect(entries.entries[0]?.created_by_name).toContain("Test User");
  });

  it("rejects amount <= 0 and empty description, on both entry and exit", async () => {
    const { t, restaurantId, asOwner } = await setup();
    const shiftId = await asOwner.mutation(api.registerShifts.openShift, {
      restaurantId,
      openingCash: 0,
    });

    for (const fn of [api.registerShifts.createCashEntry, api.registerShifts.createCashExit]) {
      await expect(
        asOwner.mutation(fn, { restaurantId, shiftId, amount: 0, description: "x" })
      ).rejects.toThrow(/greater than 0/i);
      await expect(
        asOwner.mutation(fn, { restaurantId, shiftId, amount: -100, description: "x" })
      ).rejects.toThrow(/greater than 0/i);
      await expect(
        asOwner.mutation(fn, { restaurantId, shiftId, amount: 100, description: "   " })
      ).rejects.toThrow(/description is required/i);
    }

    const shift = await t.run((ctx) => ctx.db.get(shiftId));
    expect(shift?.cash_entries_total).toBeUndefined();
    expect(shift?.cash_exits_total).toBeUndefined();
  });

  it("rejects entries/exits on a closed shift", async () => {
    const { restaurantId, asOwner } = await setup();
    const shiftId = await asOwner.mutation(api.registerShifts.openShift, {
      restaurantId,
      openingCash: 0,
    });
    await asOwner.mutation(api.registerShifts.closeShift, {
      restaurantId,
      shiftId,
      cashDenominationBreakdown: denominations(),
      countedCardTotal: 0,
    });

    await expect(
      asOwner.mutation(api.registerShifts.createCashEntry, {
        restaurantId,
        shiftId,
        amount: 100,
        description: "late",
      })
    ).rejects.toThrow(/closed shift/i);
    await expect(
      asOwner.mutation(api.registerShifts.createCashExit, {
        restaurantId,
        shiftId,
        amount: 100,
        description: "late",
      })
    ).rejects.toThrow(/closed shift/i);
  });

  it("rejects a shift that belongs to another restaurant", async () => {
    const { t, restaurantId, asOwner } = await setup();
    const other = await seedRestaurant(t, { openShift: false });
    const otherShift = await t
      .withIdentity(other.owner.identity)
      .mutation(api.registerShifts.openShift, { restaurantId: other.restaurantId, openingCash: 0 });

    await expect(
      asOwner.mutation(api.registerShifts.createCashExit, {
        restaurantId,
        shiftId: otherShift,
        amount: 100,
        description: "x",
      })
    ).rejects.toThrow(/does not belong/i);
  });
});

describe("registerShifts sales attribution (computeShiftSalesSummary)", () => {
  it("attributes paid orders to the shift open when they were paid, split by payment method", async () => {
    const { t, restaurantId, asOwner } = await setup();
    const { itemId: item10 } = await seedItem(t, restaurantId, { priceCents: 1000, name: "A" });
    const { itemId: item25 } = await seedItem(t, restaurantId, { priceCents: 2500, name: "B" });

    const shiftId = await asOwner.mutation(api.registerShifts.openShift, {
      restaurantId,
      openingCash: 5000,
    });

    await createPaidStandaloneOrder(asOwner, restaurantId, item10, "cash");
    await createPaidStandaloneOrder(asOwner, restaurantId, item25, "card");

    const summary = await asOwner.query(api.registerShifts.getShiftSalesSummary, {
      restaurantId,
      shiftId,
    });
    expect(summary).toMatchObject({
      sales_cash: 1000,
      sales_card: 2500,
      sales_digital: 0,
      total_sales: 3500,
      subtotal: 3500,
      total_orders: 2,
      refunds_total: 0,
      refunds_cash: 0,
      discount_total: 0,
      card_tips_total: 0,
      card_collected_total: 2500,
      average_ticket: 1750,
    });
    // VAT is extracted from tax-inclusive totals with the restaurant default (10%):
    // 1000 -> base 909, vat 91; 2500 -> base 2273, vat 227
    expect(summary?.total_tax).toBe(91 + 227);

    // An order created BEFORE the shift opened but paid DURING the shift.
    const shift = await t.run((ctx) => ctx.db.get(shiftId));
    const oldOrderId = await insertUnpaidOrderAt(t, restaurantId, 4000, shift!.opened_at - 60_000);
    await asOwner.mutation(api.orders.processPayment, {
      orderId: oldOrderId,
      paymentMethod: "cash",
      amountPaid: 4000,
    });
    const oldOrder = await t.run((ctx) => ctx.db.get(oldOrderId));
    expect(oldOrder?.payment_status).toBe("paid");
    expect(oldOrder?.status).toBe("completed");

    const after = await asOwner.query(api.registerShifts.getShiftSalesSummary, {
      restaurantId,
      shiftId,
    });
    // Step 5: money is attributed to the shift open when it was paid (ledger shift_id).
    expect(after?.sales_cash).toBe(5000);
    expect(after?.total_orders).toBe(3);
    expect(after?.total_sales).toBe(7500);

    // An order created AFTER the shift is opened but paid later is counted (window is open-ended while open).
    const inWindow = await insertUnpaidOrderAt(t, restaurantId, 700, Date.now());
    await asOwner.mutation(api.orders.processPayment, {
      orderId: inWindow,
      paymentMethod: "digital",
      amountPaid: 700,
    });
    const withDigital = await asOwner.query(api.registerShifts.getShiftSalesSummary, {
      restaurantId,
      shiftId,
    });
    expect(withDigital?.sales_digital).toBe(700);
    expect(withDigital?.total_orders).toBe(4);
    expect(withDigital?.total_sales).toBe(8200);
  });

  it("does not count unpaid orders, and reads the split breakdown written by processPayment", async () => {
    const { t, restaurantId, asOwner } = await setup();
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const shiftId = await asOwner.mutation(api.registerShifts.openShift, {
      restaurantId,
      openingCash: 0,
    });

    // Unpaid order in window
    await asOwner.mutation(api.orders.create, {
      restaurantId,
      orderType: "takeaway",
      autoAccept: true,
      items: [{ menuItemId: itemId, quantity: 3 }],
    });
    // Paid cash order with a payment-time discount: net collected = 2000 - 500
    const discounted = await createPaidStandaloneOrder(asOwner, restaurantId, itemId, "cash", {
      quantity: 2,
      discountAmount: 500,
    });
    const doc = await t.run((ctx) => ctx.db.get(discounted));
    expect(doc).toMatchObject({
      payment_status: "paid",
      payment_method: "cash",
      total_amount: 2000, // original total preserved
      discount_amount: 500,
      cash_amount: 1500,
    });
    expect(doc?.card_amount).toBeUndefined();

    const summary = await asOwner.query(api.registerShifts.getShiftSalesSummary, {
      restaurantId,
      shiftId,
    });
    expect(summary).toMatchObject({
      total_orders: 1,
      sales_cash: 1500,
      sales_card: 0,
      total_sales: 1500,
      // Step 5: the discount is what the payment row recorded (ledger), not a pro-rated recognition.
      discount_total: 500,
      discount_cash: 500,
      discount_card: 0,
      subtotal: 2000,
      summary_source: "ledger",
    });
  });

  it("counts refunds by order total; refunds_cash only for cash orders", async () => {
    const { t, restaurantId, asOwner } = await setup();
    const { itemId: item10 } = await seedItem(t, restaurantId, { priceCents: 1000, name: "A" });
    const { itemId: item25 } = await seedItem(t, restaurantId, { priceCents: 2500, name: "B" });
    const shiftId = await asOwner.mutation(api.registerShifts.openShift, {
      restaurantId,
      openingCash: 0,
    });

    const cashOrder = await createPaidStandaloneOrder(asOwner, restaurantId, item10, "cash");
    const cardOrder = await createPaidStandaloneOrder(asOwner, restaurantId, item25, "card");
    await createPaidStandaloneOrder(asOwner, restaurantId, item10, "cash"); // stays paid

    await asOwner.mutation(api.orders.refund, { orderId: cashOrder, reason: "cold" });
    await asOwner.mutation(api.orders.refund, { orderId: cardOrder });

    const refunded = await t.run((ctx) => ctx.db.get(cashOrder));
    expect(refunded?.payment_status).toBe("refunded");
    expect(refunded?.payment_method).toBe("cash");
    expect(refunded?.notes).toBe("[Refunded: cold]");

    const summary = await asOwner.query(api.registerShifts.getShiftSalesSummary, {
      restaurantId,
      shiftId,
    });
    expect(summary).toMatchObject({
      // Step 5: sales are what was charged during the shift; refunds are negative ledger rows by method.
      total_orders: 3,
      sales_cash: 2000,
      sales_card: 2500,
      total_sales: 4500,
      refunds_total: 3500,
      refunds_cash: 1000,
      refunds_card: 2500,
    });
    // Card refunds reduce expected card: 2500 charged − 2500 refunded.
    expect(summary?.card_collected_total).toBe(0);
  });

  it("returns null when no shift is open and no shiftId is passed", async () => {
    const { restaurantId, asOwner } = await setup();
    const summary = await asOwner.query(api.registerShifts.getShiftSalesSummary, { restaurantId });
    expect(summary).toBeNull();
    const current = await asOwner.query(api.registerShifts.getCurrentShift, { restaurantId });
    expect(current).toBeNull();
  });
});

describe("registerShifts.createInternalConsumption", () => {
  it("writes the consumption row and an internal_consumption inventory adjustment, and reduces stock", async () => {
    const { t, restaurantId, owner, asOwner } = await setup({ inventory: true });
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 300, name: "Cafe" });
    const { ingredientId } = await seedRecipe(t, restaurantId, itemId, {
      stock: 1000,
      quantityPerUnit: 50,
      costPerUnit: 2,
    });
    const shiftId = await asOwner.mutation(api.registerShifts.openShift, {
      restaurantId,
      openingCash: 5000,
    });

    const row = await asOwner.mutation(api.registerShifts.createInternalConsumption, {
      restaurantId,
      shiftId,
      itemId,
      quantity: 2,
      isPaidByEmployee: true,
      notes: " staff coffee ",
    });

    expect(row).toMatchObject({
      restaurant_id: restaurantId,
      shift_id: shiftId,
      item_id: itemId,
      item_name: "Cafe",
      consumed_by_user_id: owner.userId,
      is_paid_by_employee: true,
      quantity: 2,
      unit_cost: 100, // item.calculated_cost = 2c/g * 50g
      unit_price: 300,
      total_cost: 200,
      total_value: 600,
      cost_overridden: false,
      price_overridden: false,
      notes: "staff coffee",
      created_by: owner.userId,
    });
    expect(row?.consumed_by_name).toContain("Test User");

    const state = await t.run(async (ctx) => ({
      consumptions: await ctx.db
        .query("register_internal_consumptions")
        .withIndex("by_shift_id", (q) => q.eq("shift_id", shiftId))
        .collect(),
      adjustments: await ctx.db
        .query("inventory_adjustments")
        .withIndex("by_ingredient_id", (q) => q.eq("ingredient_id", ingredientId))
        .collect(),
      ingredient: await ctx.db.get(ingredientId),
      shift: await ctx.db.get(shiftId),
    }));
    expect(state.consumptions).toHaveLength(1);
    expect(state.adjustments).toHaveLength(1);
    expect(state.adjustments[0]).toMatchObject({
      restaurant_id: restaurantId,
      adjustment_type: "internal_consumption",
      reference_type: "internal_consumption",
      reference_id: row!._id,
      quantity_change: -100,
      previous_quantity: 1000,
      new_quantity: 900,
      performed_by: owner.userId,
      notes: "Internal consumption (item_recipe)",
    });
    expect(state.ingredient?.current_stock_quantity).toBe(900);
    // Step 5: no running totals on the open shift; reports compute them.
    expect(state.shift?.internal_consumption_count).toBeUndefined();

    // Paid-by-employee cash is in the drawer, so it enters expected cash.
    const xId = await asOwner.mutation(api.registerShifts.generateXReport, { restaurantId, shiftId });
    const x = await t.run((ctx) => ctx.db.get(xId));
    expect(x).toMatchObject({
      internal_consumption_paid_value_total: 600,
      internal_consumption_count: 1,
      sales_cash: 0,
    });
    expect(x?.expected_cash).toBe(5600);
  });

  it("honours cost/price overrides and unpaid flag, and respects the inventory settings gate", async () => {
    // inventory disabled on purpose: no stock movement is recorded.
    const { t, restaurantId, asOwner } = await setup({ inventory: false });
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 300 });
    const { ingredientId } = await seedRecipe(t, restaurantId, itemId, { stock: 60, quantityPerUnit: 50 });
    const shiftId = await asOwner.mutation(api.registerShifts.openShift, { restaurantId, openingCash: 0 });

    const row = await asOwner.mutation(api.registerShifts.createInternalConsumption, {
      restaurantId,
      shiftId,
      itemId,
      quantity: 2,
      isPaidByEmployee: false,
      unitCost: 80.6,
      unitPrice: 0,
    });
    expect(row).toMatchObject({
      is_paid_by_employee: false,
      unit_cost: 81,
      unit_price: 0,
      total_cost: 162,
      total_value: 0,
      cost_overridden: true,
      price_overridden: true,
    });

    const state = await t.run(async (ctx) => ({
      ingredient: await ctx.db.get(ingredientId),
      adjustment: await ctx.db
        .query("inventory_adjustments")
        .withIndex("by_ingredient_id", (q) => q.eq("ingredient_id", ingredientId))
        .first(),
      shift: await ctx.db.get(shiftId),
    }));
    // Step 5: the shared deduction policy is gated by inventory settings.
    expect(state.ingredient?.current_stock_quantity).toBe(60);
    expect(state.adjustment).toBeNull();
    expect(state.shift?.internal_consumption_unpaid_count).toBeUndefined();
  });

  it("requires the consumer to be an active staff member and rejects bad input / closed shift", async () => {
    const { t, restaurantId, asOwner } = await setup({ inventory: true });
    const { itemId } = await seedItem(t, restaurantId);
    const shiftId = await asOwner.mutation(api.registerShifts.openShift, { restaurantId, openingCash: 0 });

    // A user with no staff row in this restaurant
    const outsider = await seedRestaurant(t, { openShift: false });
    await expect(
      asOwner.mutation(api.registerShifts.createInternalConsumption, {
        restaurantId,
        shiftId,
        itemId,
        employeeUserId: outsider.owner.userId,
        quantity: 1,
      })
    ).rejects.toThrow(/not active in this restaurant/i);

    // An inactive staff member
    const inactive = await seedStaffMember(t, restaurantId);
    await t.run(async (ctx) => {
      const staff = await ctx.db
        .query("restaurant_staff")
        .withIndex("by_user_and_restaurant", (q) =>
          q.eq("user_id", inactive.userId).eq("restaurant_id", restaurantId)
        )
        .unique();
      await ctx.db.patch(staff!._id, { is_active: false });
    });
    await expect(
      asOwner.mutation(api.registerShifts.createInternalConsumption, {
        restaurantId,
        shiftId,
        itemId,
        employeeUserId: inactive.userId,
        quantity: 1,
      })
    ).rejects.toThrow(/not active in this restaurant/i);

    await expect(
      asOwner.mutation(api.registerShifts.createInternalConsumption, {
        restaurantId,
        shiftId,
        itemId,
        quantity: 0,
      })
    ).rejects.toThrow(/greater than 0/i);

    // Item from another restaurant
    const foreignItem = await seedItem(t, outsider.restaurantId);
    await expect(
      asOwner.mutation(api.registerShifts.createInternalConsumption, {
        restaurantId,
        shiftId,
        itemId: foreignItem.itemId,
        quantity: 1,
      })
    ).rejects.toThrow(/item not found/i);

    // Item without a recipe: row is written, no stock movement
    const row = await asOwner.mutation(api.registerShifts.createInternalConsumption, {
      restaurantId,
      shiftId,
      itemId,
      quantity: 1,
    });
    expect(row).toMatchObject({ unit_cost: 0, unit_price: 1000, total_value: 1000 });
    const adjustments = await t.run((ctx) =>
      ctx.db
        .query("inventory_adjustments")
        .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
        .collect()
    );
    expect(adjustments).toHaveLength(0);

    await asOwner.mutation(api.registerShifts.closeShift, {
      restaurantId,
      shiftId,
      cashDenominationBreakdown: denominations(),
      countedCardTotal: 0,
    });
    await expect(
      asOwner.mutation(api.registerShifts.createInternalConsumption, {
        restaurantId,
        shiftId,
        itemId,
        quantity: 1,
      })
    ).rejects.toThrow(/closed shift/i);
  });
});

describe("registerShifts.generateXReport", () => {
  it("appends a new X row each time; rejected on a closed shift", async () => {
    const { t, restaurantId, owner, asOwner } = await setup();
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const shiftId = await asOwner.mutation(api.registerShifts.openShift, {
      restaurantId,
      openingCash: 5000,
    });

    const firstId = await asOwner.mutation(api.registerShifts.generateXReport, { restaurantId, shiftId });
    const first = await t.run((ctx) => ctx.db.get(firstId));
    expect(first).toMatchObject({
      report_type: "x",
      shift_id: shiftId,
      generated_by: owner.userId,
      opening_cash: 5000,
      expected_cash: 5000,
      total_sales: 0,
      total_orders: 0,
    });
    expect(first?.counted_cash).toBeUndefined();

    await createPaidStandaloneOrder(asOwner, restaurantId, itemId, "cash");
    const secondId = await asOwner.mutation(api.registerShifts.generateXReport, { restaurantId, shiftId });

    // Step 5: every X is a new snapshot; the first one is kept.
    expect(secondId).not.toBe(firstId);
    const reports = await t.run((ctx) =>
      ctx.db
        .query("register_reports")
        .withIndex("by_shift_id", (q) => q.eq("shift_id", shiftId))
        .collect()
    );
    expect(reports).toHaveLength(2);
    expect(reports.find((r) => r._id === secondId)).toMatchObject({
      report_type: "x",
      sales_cash: 1000,
      total_orders: 1,
      expected_cash: 6000,
    });

    const viaQuery = await asOwner.query(api.registerShifts.getReportsByShift, { shiftId });
    expect(viaQuery).toHaveLength(2);
    expect(viaQuery[0]?.generated_by_name).toContain("Test User");

    await asOwner.mutation(api.registerShifts.closeShift, {
      restaurantId,
      shiftId,
      cashDenominationBreakdown: denominations(),
      countedCardTotal: 0,
    });
    await expect(
      asOwner.mutation(api.registerShifts.generateXReport, { restaurantId, shiftId })
    ).rejects.toThrow(/closed shift/i);
  });
});

describe("registerShifts.closeShift", () => {
  it("writes the Z report and snapshot, computes expected cash and differences", async () => {
    const { t, restaurantId, owner, asOwner } = await setup();
    const { itemId: item10 } = await seedItem(t, restaurantId, { priceCents: 1000, name: "A" });
    const { itemId: item25 } = await seedItem(t, restaurantId, { priceCents: 2500, name: "B" });

    const shiftId = await asOwner.mutation(api.registerShifts.openShift, {
      restaurantId,
      openingCash: 5000,
    });

    // Sales: cash 1000 (kept), cash 2500 (refunded), card 2500
    await createPaidStandaloneOrder(asOwner, restaurantId, item10, "cash");
    const refundedCash = await createPaidStandaloneOrder(asOwner, restaurantId, item25, "cash");
    await createPaidStandaloneOrder(asOwner, restaurantId, item25, "card");
    await asOwner.mutation(api.orders.refund, { orderId: refundedCash });
    // Ledger: +2000 entry, -500 exit
    await asOwner.mutation(api.registerShifts.createCashEntry, {
      restaurantId,
      shiftId,
      amount: 2000,
      description: "bank",
    });
    await asOwner.mutation(api.registerShifts.createCashExit, {
      restaurantId,
      shiftId,
      amount: 500,
      description: "bread",
    });

    // Counted: 1 x 50 EUR + 3 x 1 EUR = 5300
    const breakdown = denominations({ bill_50: 1, coin_1: 3 });
    const before = Date.now();
    const returned = await asOwner.mutation(api.registerShifts.closeShift, {
      restaurantId,
      shiftId,
      cashDenominationBreakdown: breakdown,
      countedCardTotal: 2600.4,
      notes: "fin",
    });
    expect(returned).toBe(shiftId);

    // Step 5 (ledger): cash charged 1000 + 2500, cash refunded 2500, +2000 entry, −500 exit.
    // The legacy window excluded the refunded sale AND subtracted the refund,
    // understating expected cash by the refunded amount.
    const expectedCash = 5000 + 3500 + 2000 - 500 - 2500; // = 7500
    const { shift, reports } = await t.run(async (ctx) => ({
      shift: await ctx.db.get(shiftId),
      reports: await ctx.db
        .query("register_reports")
        .withIndex("by_shift_id", (q) => q.eq("shift_id", shiftId))
        .collect(),
    }));

    expect(shift).toMatchObject({
      status: "closed",
      closed_by: owner.userId,
      closing_cash_counted: 5300,
      closing_cash_expected: expectedCash,
      closing_difference: 5300 - expectedCash,
      closing_card_counted: 2600,
      closing_card_expected: 2500,
      closing_card_difference: 100,
      cash_denomination_breakdown: breakdown,
      total_sales: 6000,
      total_orders: 3,
      sales_cash: 3500,
      sales_card: 2500,
      cash_entries_total: 2000,
      cash_exits_total: 500,
      refunds_total: 2500,
      refunds_cash: 2500,
      summary_source: "ledger",
      notes: "fin",
    });
    expect(shift!.closed_at).toBeGreaterThanOrEqual(before);

    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({
      report_type: "z",
      generated_by: owner.userId,
      generated_at: shift!.closed_at,
      opening_cash: 5000,
      expected_cash: expectedCash,
      counted_cash: 5300,
      difference: 5300 - expectedCash,
      expected_card: 2500,
      counted_card: 2600,
      card_difference: 100,
      sales_cash: 3500,
      sales_card: 2500,
      total_sales: 6000,
      total_orders: 3,
      refunds_total: 2500,
      refunds_cash: 2500,
      cash_entries_total: 2000,
      cash_exits_total: 500,
      cash_denomination_breakdown: breakdown,
      notes: "fin",
    });

    // Closed shift is no longer "current" and appears in history/detail
    expect(await asOwner.query(api.registerShifts.getCurrentShift, { restaurantId })).toBeNull();
    const history = await asOwner.query(api.registerShifts.getShiftHistory, { restaurantId });
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ _id: shiftId, status: "closed" });
    expect(history[0]?.closed_by_name).toContain("Test User");
    const detail = await asOwner.query(api.registerShifts.getShiftDetail, { shiftId });
    expect(detail.reports).toHaveLength(1);
    expect(detail.reports[0]?.report_type).toBe("z");

    // A closed shift cannot be closed again
    await expect(
      asOwner.mutation(api.registerShifts.closeShift, {
        restaurantId,
        shiftId,
        cashDenominationBreakdown: denominations(),
        countedCardTotal: 0,
      })
    ).rejects.toThrow(/already closed/i);
  });

  it("rejects a negative counted card total", async () => {
    const { restaurantId, asOwner } = await setup();
    const shiftId = await asOwner.mutation(api.registerShifts.openShift, { restaurantId, openingCash: 0 });
    await expect(
      asOwner.mutation(api.registerShifts.closeShift, {
        restaurantId,
        shiftId,
        cashDenominationBreakdown: denominations(),
        countedCardTotal: -1,
      })
    ).rejects.toThrow(/non-negative/i);
  });

  it("refuses to close with an active table session and an unpaid order unless forced", async () => {
    const { t, restaurantId, asOwner } = await setup();
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const shiftId = await asOwner.mutation(api.registerShifts.openShift, { restaurantId, openingCash: 1000 });

    const sessionId = await insertActiveSession(t, restaurantId, tableId);
    const created = await asOwner.mutation(api.orders.create, {
      restaurantId,
      tableId,
      tableSessionId: sessionId,
      items: [{ menuItemId: itemId, quantity: 2 }],
    });
    const unpaidOrderId = created.order!._id;

    // Step 5: open work blocks the close.
    await expect(
      asOwner.mutation(api.registerShifts.closeShift, {
        restaurantId,
        shiftId,
        cashDenominationBreakdown: denominations({ bill_10: 1 }),
        countedCardTotal: 0,
      })
    ).rejects.toThrow(/SHIFT_HAS_OPEN_WORK/);
    expect((await t.run((ctx) => ctx.db.get(shiftId)))?.status).toBe("open");

    // Closing anyway requires a reason, which is recorded on the shift.
    const returned = await asOwner.mutation(api.registerShifts.closeShift, {
      restaurantId,
      shiftId,
      cashDenominationBreakdown: denominations({ bill_10: 1 }),
      countedCardTotal: 0,
      force: { reason: "table left without paying" },
    });
    expect(returned).toBe(shiftId);

    const state = await t.run(async (ctx) => ({
      shift: await ctx.db.get(shiftId),
      session: await ctx.db.get(sessionId),
      order: await ctx.db.get(unpaidOrderId),
    }));
    expect(state.shift).toMatchObject({
      status: "closed",
      total_orders: 0,
      closing_cash_expected: 1000,
      closing_difference: 0,
      force_close_reason: "table left without paying",
    });
    // Session and order are left untouched
    expect(state.session?.status).toBe("active");
    expect(state.order).toMatchObject({ payment_status: "pending", total_amount: 2000, table_session_id: sessionId });
  });
});

describe("registerShifts permissions", () => {
  it("rejects a staff member without the register permission, and a non-member", async () => {
    const { t, restaurantId } = await setup();
    const noRegister = await seedStaffMember(t, restaurantId, ["register"]);
    const asNoRegister = t.withIdentity(noRegister.identity);

    await expect(
      asNoRegister.mutation(api.registerShifts.openShift, { restaurantId, openingCash: 0 })
    ).rejects.toThrow(/Missing required permission: register/);
    await expect(
      asNoRegister.query(api.registerShifts.getCurrentShift, { restaurantId })
    ).rejects.toThrow(/Missing required permission: register/);

    const stranger = await seedRestaurant(t, { openShift: false });
    await expect(
      t
        .withIdentity(stranger.owner.identity)
        .mutation(api.registerShifts.openShift, { restaurantId, openingCash: 0 })
    ).rejects.toThrow(/No access to this restaurant/);

    // Unauthenticated
    await expect(
      t.mutation(api.registerShifts.openShift, { restaurantId, openingCash: 0 })
    ).rejects.toThrow();

    const shifts = await t.run((ctx) =>
      ctx.db
        .query("register_shifts")
        .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
        .collect()
    );
    expect(shifts).toHaveLength(0);
  });

  it("allows a staff member with register permission (permission, not role, is enforced)", async () => {
    const { t, restaurantId } = await setup();
    const employee = await seedStaffMember(t, restaurantId, ["settings", "staff"]);
    const shiftId = await t
      .withIdentity(employee.identity)
      .mutation(api.registerShifts.openShift, { restaurantId, openingCash: 100 });
    const shift = await t.run((ctx) => ctx.db.get(shiftId));
    expect(shift).toMatchObject({ status: "open", opened_by: employee.userId });
  });
});

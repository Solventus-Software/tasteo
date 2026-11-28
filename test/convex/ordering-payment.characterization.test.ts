/**
 * Characterization tests for the Ordering context, payment paths
 * (written before the domain rewrite): `api.orders.processPayment` and
 * `api.orders.refund`.
 *
 * These pin CURRENT behavior. Lines marked `KNOWN_DEFECT` pin something the
 * spec intends to change; flip them when the defect is fixed.
 */
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import { createConvexTest, seedItem, seedRestaurant, seedTable, expectConvexError } from "./harness";
import {
  countTable,
  getAdjustmentsForOrder,
  getOrderHistory,
  getOrderItems,
  seedIngredient,
  seedRecipe,
} from "./helpers/ordering";


/** Standalone (no table, no session) quick-sale order: 2 x 1250 = 2500. */
async function seedStandaloneOrder(
  t: ReturnType<typeof createConvexTest>,
  options: { inventory?: boolean; autoAccept?: boolean } = {}
) {
  const { restaurantId, owner } = await seedRestaurant(t, { inventory: options.inventory ?? false });
  const { itemId } = await seedItem(t, restaurantId, { priceCents: 1250 });
  const asOwner = t.withIdentity(owner.identity);
  const { order } = await asOwner.mutation(api.orders.create, {
    restaurantId,
    autoAccept: options.autoAccept ?? false,
    items: [{ menuItemId: itemId, quantity: 2 }],
  });
  return { restaurantId, owner, asOwner, itemId, orderId: order!._id };
}

describe("orders.processPayment on a standalone order", () => {
  it("cash: marks paid, completes the order, stores cash_amount and logs one history row", async () => {
    const t = createConvexTest();
    const { owner, asOwner, orderId } = await seedStandaloneOrder(t);

    const result = await asOwner.mutation(api.orders.processPayment, {
      orderId,
      paymentMethod: "cash",
      amountPaid: 3000,
    });
    expect(result.change).toBe(500);

    const order = await t.run(async (ctx) => ctx.db.get(orderId));
    expect(order!.payment_status).toBe("paid");
    // Standalone orders finish their lifecycle on payment (pending -> completed)
    expect(order!.status).toBe("completed");
    expect(order!.payment_method).toBe("cash");
    expect(order!.cash_amount).toBe(2500);
    expect(order!.card_amount).toBeUndefined();
    expect(order!.discount_amount).toBe(0);
    // total_amount is preserved (not overwritten with amountPaid)
    expect(order!.total_amount).toBe(2500);
    expect(order!.updated_by).toBe(owner.userId);

    // Step 3: the ledger projection logs the payment, the state machine logs
    // the completion. Two rows, in that order.
    const history = await getOrderHistory(t, orderId);
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({
      payment_status: "paid",
      previous_payment_status: "pending",
      changed_by: owner.userId,
    });
    expect(history[1]).toMatchObject({
      status: "completed",
      previous_status: "pending",
      changed_by: owner.userId,
    });

    // Step 3: a whole-order payment marks every line paid.
    const [line] = await getOrderItems(t, orderId);
    expect(line.paid_quantity).toBe(line.quantity);
    expect(line.payment_status).toBe("paid");
    expect(line.paid_at).toBeDefined();
    expect(line.payment_method).toBe("cash");

    // KNOWN_DEFECT(D5): quick-sale payment issues no invoice
    expect(await countTable(t, "invoices")).toBe(0);
    // Step 3: the quick sale is one ledger row.
    expect(await countTable(t, "session_payment_transactions")).toBe(1);
  });

  it("card: stores card_amount and clears cash_amount", async () => {
    const t = createConvexTest();
    const { asOwner, orderId } = await seedStandaloneOrder(t);
    await asOwner.mutation(api.orders.processPayment, {
      orderId,
      paymentMethod: "card",
      amountPaid: 2500,
    });
    const order = await t.run(async (ctx) => ctx.db.get(orderId));
    expect(order!.payment_method).toBe("card");
    expect(order!.card_amount).toBe(2500);
    expect(order!.cash_amount).toBeUndefined();
  });

  it("digital: stores neither cash_amount nor card_amount", async () => {
    const t = createConvexTest();
    const { asOwner, orderId } = await seedStandaloneOrder(t);
    await asOwner.mutation(api.orders.processPayment, {
      orderId,
      paymentMethod: "digital",
      amountPaid: 2500,
    });
    const order = await t.run(async (ctx) => ctx.db.get(orderId));
    expect(order!.payment_method).toBe("digital");
    expect(order!.card_amount).toBeUndefined();
    expect(order!.cash_amount).toBeUndefined();
    expect(order!.payment_status).toBe("paid");
  });

  it("applies a payment-time discount on top of a pre-set discount and clamps to the total", async () => {
    const t = createConvexTest();
    const { asOwner, orderId } = await seedStandaloneOrder(t);
    await asOwner.mutation(api.orders.setDiscount, { orderId, discountAmount: 500 });

    const result = await asOwner.mutation(api.orders.processPayment, {
      orderId,
      paymentMethod: "cash",
      amountPaid: 1500,
      discountAmount: 5000, // more than remaining; clamped to 2000
    });
    expect(result.change).toBe(1500);

    const order = await t.run(async (ctx) => ctx.db.get(orderId));
    expect(order!.discount_amount).toBe(2500);
    expect(order!.total_amount).toBe(2500);
    // A fully discounted order stores no cash_amount
    expect(order!.cash_amount).toBeUndefined();
    expect(order!.payment_status).toBe("paid");
  });

  it("rejects an insufficient amount with INVALID_OPERATION and leaves the order unpaid", async () => {
    const t = createConvexTest();
    const { asOwner, orderId } = await seedStandaloneOrder(t);
    await expectConvexError(
      asOwner.mutation(api.orders.processPayment, {
        orderId,
        paymentMethod: "cash",
        amountPaid: 2499,
      }),
      "INVALID_OPERATION"
    );
    const order = await t.run(async (ctx) => ctx.db.get(orderId));
    expect(order!.payment_status).toBe("pending");
    expect(order!.status).toBe("pending");
    expect(await getOrderHistory(t, orderId)).toHaveLength(0);
  });

  it("is idempotent: a second payment returns change 0 and writes nothing", async () => {
    const t = createConvexTest();
    const { asOwner, orderId } = await seedStandaloneOrder(t);
    await asOwner.mutation(api.orders.processPayment, {
      orderId,
      paymentMethod: "cash",
      amountPaid: 2500,
    });
    const second = await asOwner.mutation(api.orders.processPayment, {
      orderId,
      paymentMethod: "card",
      amountPaid: 9999,
    });
    expect(second.change).toBe(0);
    const order = await t.run(async (ctx) => ctx.db.get(orderId));
    expect(order!.payment_method).toBe("cash");
    expect(await getOrderHistory(t, orderId)).toHaveLength(2);
  });

  it("commits the order on payment: a never-bumped quick sale deducts stock once (D1)", async () => {
    const t = createConvexTest();
    const { restaurantId, asOwner, itemId, orderId } = await seedStandaloneOrder(t, { inventory: true });
    const ingredientId = await seedIngredient(t, restaurantId, { stock: 1000 });
    await seedRecipe(t, restaurantId, itemId, [{ ingredientId, quantity: 100 }]);

    await asOwner.mutation(api.orders.processPayment, {
      orderId,
      paymentMethod: "cash",
      amountPaid: 2500,
    });

    const order = await t.run(async (ctx) => ctx.db.get(orderId));
    expect(order!.status).toBe("completed");
    expect(order!.payment_status).toBe("paid");
    // Fixed in step 2 (D1): payment emits OrderCommitted; Inventory deducts 100 x 2.
    const adjustments = await getAdjustmentsForOrder(t, orderId);
    expect(adjustments).toHaveLength(1);
    expect(adjustments[0].adjustment_type).toBe("order_deduction");
    expect(adjustments[0].quantity_change).toBe(-200);
    const ingredient = await t.run(async (ctx) => ctx.db.get(ingredientId));
    expect(ingredient!.current_stock_quantity).toBe(800);
  });
});

describe("orders.processPayment on a table order", () => {
  it("moves pending -> accepted (not completed) and leaves the table occupied", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const { tableId } = await seedTable(t, restaurantId);
    const asOwner = t.withIdentity(owner.identity);
    const { order } = await asOwner.mutation(api.orders.create, {
      restaurantId,
      tableId,
      items: [{ menuItemId: itemId, quantity: 1 }],
    });

    await asOwner.mutation(api.orders.processPayment, {
      orderId: order!._id,
      paymentMethod: "card",
      amountPaid: 1000,
    });

    const paid = await t.run(async (ctx) => ctx.db.get(order!._id));
    // D10 (kept): table orders complete at session close, not on payment
    expect(paid!.status).toBe("accepted");
    expect(paid!.payment_status).toBe("paid");
    const table = await t.run(async (ctx) => ctx.db.get(tableId));
    expect(table!.status).toBe("occupied");

    const history = await getOrderHistory(t, order!._id);
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({ payment_status: "paid", previous_payment_status: "pending" });
    expect(history[1]).toMatchObject({ status: "accepted", previous_status: "pending" });
  });

  it("keeps an accepted table order at accepted when paid", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const { tableId } = await seedTable(t, restaurantId);
    const asOwner = t.withIdentity(owner.identity);
    const { order } = await asOwner.mutation(api.orders.create, {
      restaurantId,
      tableId,
      autoAccept: true,
      items: [{ menuItemId: itemId, quantity: 1 }],
    });
    await asOwner.mutation(api.orders.processPayment, {
      orderId: order!._id,
      paymentMethod: "cash",
      amountPaid: 1000,
    });
    const paid = await t.run(async (ctx) => ctx.db.get(order!._id));
    expect(paid!.status).toBe("accepted");
    const [row] = await getOrderHistory(t, order!._id);
    // No status change -> status fields absent on the history row
    expect(row.status).toBeUndefined();
    expect(row.previous_status).toBeUndefined();
  });
});

describe("orders.refund", () => {
  it("marks a paid completed order refunded, resets item payment fields, logs the amount, keeps status", async () => {
    const t = createConvexTest();
    const { owner, asOwner, orderId } = await seedStandaloneOrder(t);
    await asOwner.mutation(api.orders.processPayment, {
      orderId,
      paymentMethod: "cash",
      amountPaid: 2500,
    });
    // Simulate item-level payment marks so the reset is observable.
    const [line] = await getOrderItems(t, orderId);
    await t.run(async (ctx) =>
      ctx.db.patch(line._id, {
        paid_quantity: 2,
        payment_status: "paid",
        paid_at: Date.now(),
        payment_method: "cash",
      } as never)
    );

    await asOwner.mutation(api.orders.refund, { orderId, reason: "wrong order" });

    const order = await t.run(async (ctx) => ctx.db.get(orderId));
    expect(order!.payment_status).toBe("refunded");
    expect(order!.status).toBe("completed");
    // Payment breakdown and method are NOT cleared by refund
    expect(order!.payment_method).toBe("cash");
    expect(order!.cash_amount).toBe(2500);
    expect(order!.notes).toBe("[Refunded: wrong order]");
    expect(order!.updated_by).toBe(owner.userId);

    const [resetLine] = await getOrderItems(t, orderId);
    expect(resetLine.paid_quantity).toBe(0);
    expect(resetLine.payment_status).toBe("pending");
    expect(resetLine.paid_at).toBeUndefined();
    expect(resetLine.payment_method).toBeUndefined();
    expect(resetLine.partial_payment_id).toBeUndefined();
    expect(resetLine.internal_consumption_quantity).toBeUndefined();

    const history = await getOrderHistory(t, orderId);
    expect(history).toHaveLength(3);
    expect(history[2]).toMatchObject({
      payment_status: "refunded",
      previous_payment_status: "paid",
      notes: "wrong order",
      metadata: { refunded_amount: 2500 },
    });
    expect(history[2].status).toBeUndefined();

    // Step 3: payment row plus negative refund row.
    expect(await countTable(t, "session_payment_transactions")).toBe(2);
  });

  it("does not restore stock on refund of an order that was deducted at preparing", async () => {
    const t = createConvexTest();
    const { restaurantId, asOwner, itemId, orderId } = await seedStandaloneOrder(t, {
      inventory: true,
      autoAccept: true,
    });
    const ingredientId = await seedIngredient(t, restaurantId, { stock: 1000 });
    await seedRecipe(t, restaurantId, itemId, [{ ingredientId, quantity: 100 }]);
    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    await asOwner.mutation(api.orders.processPayment, {
      orderId,
      paymentMethod: "cash",
      amountPaid: 2500,
    });
    expect((await t.run(async (ctx) => ctx.db.get(ingredientId)))!.current_stock_quantity).toBe(800);

    await asOwner.mutation(api.orders.refund, { orderId });

    // KNOWN_DEFECT(D4): full refund does not restore stock
    expect((await getAdjustmentsForOrder(t, orderId)).map((a) => a.adjustment_type)).toEqual(["order_deduction"]);
    const ingredient = await t.run(async (ctx) => ctx.db.get(ingredientId));
    // KNOWN_DEFECT(D4): ingredient stock stays at the deducted level after a full refund
    expect(ingredient!.current_stock_quantity).toBe(800);
  });

  it("rejects refund of an unpaid order and of a non-completed paid order", async () => {
    const t = createConvexTest();
    const { asOwner, orderId } = await seedStandaloneOrder(t);
    // Unpaid, pending: status check fires first
    await expectConvexError(asOwner.mutation(api.orders.refund, { orderId }), "INVALID_OPERATION");

    // Paid table order stays "accepted" -> not refundable
    const { restaurantId, owner } = await seedRestaurant(t);
    const { itemId } = await seedItem(t, restaurantId);
    const { tableId } = await seedTable(t, restaurantId);
    const asOtherOwner = t.withIdentity(owner.identity);
    const { order } = await asOtherOwner.mutation(api.orders.create, {
      restaurantId,
      tableId,
      items: [{ menuItemId: itemId, quantity: 1 }],
    });
    await asOtherOwner.mutation(api.orders.processPayment, {
      orderId: order!._id,
      paymentMethod: "cash",
      amountPaid: 1000,
    });
    await expectConvexError(
      asOtherOwner.mutation(api.orders.refund, { orderId: order!._id }),
      "INVALID_OPERATION"
    );
  });

  it("blocks a second payment on a refunded order", async () => {
    const t = createConvexTest();
    const { asOwner, orderId } = await seedStandaloneOrder(t);
    await asOwner.mutation(api.orders.processPayment, {
      orderId,
      paymentMethod: "cash",
      amountPaid: 2500,
    });
    await asOwner.mutation(api.orders.refund, { orderId });
    await expectConvexError(
      asOwner.mutation(api.orders.processPayment, {
        orderId,
        paymentMethod: "cash",
        amountPaid: 2500,
      }),
      "INVALID_OPERATION"
    );
  });
});

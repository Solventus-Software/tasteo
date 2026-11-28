import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { createGuestToken } from "../../convex/lib/guestTokens";
import { createConvexTest, expectConvexError, seedItem, seedRestaurant, seedTable, type Harness } from "./harness";
import { seedIngredient, seedRecipe } from "./helpers/ordering";
import { asUser, createTableOrder, enableInvoicing, getDoc, getRestaurantInvoices, openStaffSession } from "./helpers/sessions";
import { denominations } from "./helpers/register";

/**
 * Order and money integrity: the server prices every line, quantities and
 * amounts are validated, guest endpoints require a signed token, card payments
 * settle on capture and refunds reach Stripe.
 */

async function ledger(t: Harness, orderId: Id<"orders">) {
  return t.run(async (ctx) =>
    ctx.db.query("session_payment_transactions").withIndex("by_order_id", (q) => q.eq("order_id", orderId)).collect()
  );
}

async function setup(options: { inventory?: boolean; openShift?: boolean } = {}) {
  const t = createConvexTest();
  const { restaurantId, owner } = await seedRestaurant(t, options);
  const { itemId, categoryId } = await seedItem(t, restaurantId, { priceCents: 1000 });
  return { t, restaurantId, owner, itemId, categoryId, asOwner: asUser(t, owner) };
}

async function guestAt(ctx: Awaited<ReturnType<typeof setup>>) {
  const { tableId } = await seedTable(ctx.t, ctx.restaurantId);
  const sessionId = await openStaffSession(ctx.asOwner, tableId);
  const guestToken = await createGuestToken({
    session_id: "device-1",
    restaurant_id: ctx.restaurantId,
    table_id: tableId,
    table_session_id: sessionId,
  });
  return { tableId, sessionId, guestToken };
}

async function addOption(ctx: Awaited<ReturnType<typeof setup>>, price: number, itemId: Id<"items"> = ctx.itemId) {
  const now = Date.now();
  return ctx.t.run(async (db) => {
    const groupId = await db.db.insert("item_option_groups", {
      item_id: itemId,
      restaurant_id: ctx.restaurantId,
      name: "Extras",
      min_selections: 0,
      max_selections: 3,
      sort_order: 0,
      is_active: true,
      created_at: now,
      updated_at: now,
    });
    const optionId = await db.db.insert("item_options", {
      option_group_id: groupId,
      name: "Cheese",
      price_adjustment: price,
      is_default: false,
      is_available: true,
      max_quantity: 3,
      sort_order: 0,
      created_at: now,
      updated_at: now,
    });
    return { groupId, optionId };
  });
}

const guestLine = (itemId: Id<"items">, over: Record<string, unknown> = {}) => ({
  type: "item",
  menu_item_id: itemId,
  quantity: 1,
  unit_price: 1,
  total_price: 1,
  ...over,
});

describe("quantities and amounts", () => {
  it.each([0, -1, 1.5, 1001])("refuses quantity %s on every order path", async (quantity) => {
    const { t, restaurantId, itemId, asOwner } = await setup();
      await expectConvexError(
        asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity }] }),
        "INVALID_QUANTITY"
      );
      const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }] });
      await expectConvexError(
        asOwner.mutation(api.orders.addItem, { orderId: order!._id, menuItemId: itemId, quantity }),
        "INVALID_QUANTITY"
      );
      const [line] = await t.run(async (ctx) => ctx.db.query("order_items").collect());
      await expectConvexError(asOwner.mutation(api.orders.updateItem, { id: line._id, quantity }), "INVALID_QUANTITY");
  });

  it("refuses fractional or negative discounts and payments", async () => {
    const { restaurantId, itemId, asOwner } = await setup();
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }] });
    for (const discountAmount of [12.5, -1]) {
      await expectConvexError(asOwner.mutation(api.orders.setDiscount, { orderId: order!._id, discountAmount }), "INVALID_AMOUNT");
    }
    await expectConvexError(
      asOwner.mutation(api.orders.processPayment, { orderId: order!._id, paymentMethod: "card", amountPaid: 1000.5 }),
      "INVALID_AMOUNT"
    );
  });

  it("does not let lines of a paid order change", async () => {
    const { t, restaurantId, itemId, asOwner } = await setup();
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }] });
    await asOwner.mutation(api.orders.processPayment, { orderId: order!._id, paymentMethod: "card", amountPaid: 1000 });
    const [line] = await t.run(async (ctx) => ctx.db.query("order_items").collect());
    await expectConvexError(asOwner.mutation(api.orders.updateItem, { id: line._id, quantity: 2 }), "INVALID_OPERATION");
  });

  it("POS lines honour the option price override and refuse options of another item", async () => {
    const ctx = await setup();
    const other = await seedItem(ctx.t, ctx.restaurantId, { name: "Other", priceCents: 500 });
    const foreign = await addOption(ctx, -900, other.itemId);
    await expectConvexError(
      ctx.asOwner.mutation(api.orders.create, {
        restaurantId: ctx.restaurantId,
        items: [{ menuItemId: ctx.itemId, quantity: 1, selectedOptions: [{ optionGroupId: foreign.groupId, optionId: foreign.optionId, quantity: 1 }] }],
      }),
      "NOT_FOUND"
    );
    await ctx.t.run(async (db) => {
      await db.db.insert("item_option_links", {
        item_id: ctx.itemId,
        item_option_id: foreign.optionId,
        price_adjustment_override: 250,
        created_at: Date.now(),
      });
    });
    const { order } = await ctx.asOwner.mutation(api.orders.create, {
      restaurantId: ctx.restaurantId,
      items: [{ menuItemId: ctx.itemId, quantity: 2, selectedOptions: [{ optionGroupId: foreign.groupId, optionId: foreign.optionId, quantity: 1 }] }],
    });
    expect(order!.total_amount).toBe(2500);
  });
});

describe("guest orders are priced by the server", () => {
  const send = (ctx: Awaited<ReturnType<typeof setup>>, guestToken: string, items: unknown[], total: number, extra: Record<string, unknown> = {}) =>
    ctx.t.mutation(api.guestOrders.createPendingOrder, {
      restaurantId: ctx.restaurantId,
      guestToken,
      idempotencyKey: "key-1",
      cartData: { items, total },
      ...extra,
    } as never);

  it("ignores client line prices and refuses a total that is not the catalog's", async () => {
    const ctx = await setup();
    const { guestToken } = await guestAt(ctx);
    await expectConvexError(send(ctx, guestToken, [guestLine(ctx.itemId)], 1), "PRICE_CHANGED");
    const { orderId } = (await send(ctx, guestToken, [guestLine(ctx.itemId, { quantity: 2 })], 2000)) as { orderId: Id<"orders"> };
    const order = await getDoc(ctx.t, orderId);
    expect(order).toMatchObject({ subtotal: 2000, total_amount: 2000, payment_status: "pending" });
    const [line] = await ctx.t.run(async (db) => db.db.query("order_items").collect());
    expect(line).toMatchObject({ unit_price: 1000, total_price: 2000 });
  });

  it("adds tip and option prices, and refuses a discount smuggled in as another item's option", async () => {
    const ctx = await setup();
    const { guestToken } = await guestAt(ctx);
    const own = await addOption(ctx, 150);
    const { orderId } = (await ctx.t.mutation(api.guestOrders.createPendingOrder, {
      restaurantId: ctx.restaurantId,
      guestToken,
      idempotencyKey: "tip",
      cartData: {
        items: [guestLine(ctx.itemId, { selected_options: { [own.groupId]: [own.optionId, own.optionId] } })],
        total: 1500,
        tipAmount: 200,
      },
    })) as { orderId: Id<"orders"> };
    expect(await getDoc(ctx.t, orderId)).toMatchObject({ subtotal: 1300, service_fee: 200, total_amount: 1500 });

    const other = await seedItem(ctx.t, ctx.restaurantId, { name: "Other", priceCents: 500 });
    const foreign = await addOption(ctx, -900, other.itemId);
    await expectConvexError(
      send(ctx, guestToken, [guestLine(ctx.itemId, { selected_options: { [foreign.groupId]: [foreign.optionId] } })], 100),
      "NOT_FOUND"
    );
  });

  it.each([
    ["an item of another restaurant", "foreign"],
    ["an unavailable item", "unavailable"],
    ["a wildcard item", "wildcard"],
  ])("refuses %s", async (_label, kind) => {
    const ctx = await setup();
    const { guestToken } = await guestAt(ctx);
    let itemId = ctx.itemId;
    if (kind === "foreign") {
      const other = await seedRestaurant(ctx.t);
      itemId = (await seedItem(ctx.t, other.restaurantId, { priceCents: 1 })).itemId;
    } else {
      await ctx.t.run(async (db) => db.db.patch(itemId, kind === "wildcard" ? { item_type: "wildcard" } : { is_available: false }));
    }
    await expectConvexError(send(ctx, guestToken, [guestLine(itemId)], 1000), kind === "foreign" ? "BAD_REQUEST" : "UNAVAILABLE");
  });

  it("refuses bad quantities, empty carts and forged tokens", async () => {
    const ctx = await setup();
    const { guestToken } = await guestAt(ctx);
    await expectConvexError(send(ctx, guestToken, [guestLine(ctx.itemId, { quantity: -3 })], -3000), "INVALID_QUANTITY");
    await expectConvexError(send(ctx, guestToken, [], 0), "BAD_REQUEST");
    const forged = guestToken.slice(0, -4) + "AAAA";
    await expect(send(ctx, forged, [guestLine(ctx.itemId)], 1000)).rejects.toThrow();
  });

  it("returns the same order for a retried request", async () => {
    const ctx = await setup();
    const { guestToken } = await guestAt(ctx);
    const first = (await send(ctx, guestToken, [guestLine(ctx.itemId)], 1000)) as { orderId: Id<"orders"> };
    const second = (await send(ctx, guestToken, [guestLine(ctx.itemId)], 1000)) as { orderId: Id<"orders"> };
    expect(second.orderId).toBe(first.orderId);
    expect(await ctx.t.run(async (db) => db.db.query("orders").collect())).toHaveLength(1);
  });
});

describe("quickSale", () => {
  it("commits order and payment together", async () => {
    const { restaurantId, itemId, asOwner, t } = await setup();
    const result = await asOwner.mutation(api.orders.quickSale, {
      restaurantId,
      items: [{ menuItemId: itemId, quantity: 2 }],
      payment: { method: "cash", cashReceived: 2500, discountAmount: 200 },
    });
    expect(result.change).toBe(700);
    expect(result.order).toMatchObject({ status: "completed", payment_status: "paid" });
    expect((await ledger(t, result.order!._id))[0]).toMatchObject({ charged_amount: 1800 });
  });

  it("leaves nothing behind when the payment is refused", async () => {
    const { restaurantId, itemId, asOwner, t } = await setup();
    await expectConvexError(
      asOwner.mutation(api.orders.quickSale, {
        restaurantId,
        items: [{ menuItemId: itemId, quantity: 1 }],
        payment: { method: "cash", cashReceived: 100 },
      }),
      "INVALID_OPERATION"
    );
    expect(await t.run(async (ctx) => ctx.db.query("orders").collect())).toHaveLength(0);
  });
});

describe("cash needs an open register (D3)", () => {
  it("refuses staff cash without a shift, allows card as unassigned", async () => {
    const { restaurantId, itemId, asOwner, t } = await setup({ openShift: false });
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }] });
    await expectConvexError(
      asOwner.mutation(api.orders.processPayment, { orderId: order!._id, paymentMethod: "cash", amountPaid: 1000 }),
      "NO_OPEN_SHIFT"
    );
    expect((await getDoc(t, order!._id)).payment_status).toBe("pending");
    await asOwner.mutation(api.orders.processPayment, { orderId: order!._id, paymentMethod: "card", amountPaid: 1000 });
    expect((await ledger(t, order!._id))[0].shift_id).toBeUndefined();
  });
});

describe("Stripe settlement", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete process.env.STRIPE_SECRET_KEY;
  });

  async function paidGuestOrder(ctx: Awaited<ReturnType<typeof setup>>, amountReceived = 1000) {
    const { guestToken } = await guestAt(ctx);
    const { orderId } = (await ctx.t.mutation(api.guestOrders.createPendingOrder, {
      restaurantId: ctx.restaurantId,
      guestToken,
      idempotencyKey: "pay",
      cartData: { items: [guestLine(ctx.itemId)], total: 1000 },
    })) as { orderId: Id<"orders"> };
    await ctx.t.mutation(internal.stripeWebhook.handlePaymentIntentSucceeded, {
      paymentIntentId: "pi_1",
      metadata: { order_type: "guest_order", order_id: orderId },
      paymentMethodType: "link",
      amountReceived,
    });
    return orderId;
  }

  it("settles and accepts the order, whatever the wallet, with the captured amount", async () => {
    const ctx = await setup();
    const orderId = await paidGuestOrder(ctx);
    expect(await getDoc(ctx.t, orderId)).toMatchObject({ status: "accepted", payment_status: "paid", payment_method: "card" });
    expect((await ledger(ctx.t, orderId))[0]).toMatchObject({ charged_amount: 1000, provider_reference: "pi_1" });
  });

  it("a duplicate delivery changes nothing", async () => {
    const ctx = await setup();
    const orderId = await paidGuestOrder(ctx);
    await ctx.t.mutation(internal.stripeWebhook.handlePaymentIntentSucceeded, {
      paymentIntentId: "pi_1",
      metadata: { order_type: "guest_order", order_id: orderId },
      paymentMethodType: "card",
      amountReceived: 1000,
    });
    expect(await ledger(ctx.t, orderId)).toHaveLength(1);
  });

  it("cancelling a card-paid guest order refunds it in Stripe once", async () => {
    const ctx = await setup();
    const orderId = await paidGuestOrder(ctx);
    process.env.STRIPE_SECRET_KEY = "sk_test_fake";
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "re_1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.useFakeTimers();
    await ctx.asOwner.mutation(api.orders.cancel, { id: orderId, reason: "out of stock" });
    for (let i = 0; i < 4; i++) {
      vi.runOnlyPendingTimers();
      await ctx.t.finishInProgressScheduledFunctions();
    }
    expect(await getDoc(ctx.t, orderId)).toMatchObject({ status: "cancelled", payment_status: "refunded" });
    expect((await ledger(ctx.t, orderId)).map((r) => r.charged_amount)).toEqual([1000, -1000]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe("https://api.stripe.com/v1/refunds");
    expect(init.headers["Idempotency-Key"]).toMatch(/^refund-/);
    expect(String(init.body)).toContain("payment_intent=pi_1&amount=1000&reverse_transfer=true");
  });

  it("a refused refund is recorded for a person to resolve", async () => {
    const ctx = await setup();
    const orderId = await paidGuestOrder(ctx);
    process.env.STRIPE_SECRET_KEY = "sk_test_fake";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { message: "no" } }), { status: 402 })));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.useFakeTimers();
    await ctx.asOwner.mutation(api.orders.cancel, { id: orderId });
    for (let i = 0; i < 4; i++) {
      vi.runOnlyPendingTimers();
      await ctx.t.finishInProgressScheduledFunctions();
    }
    const failures = await ctx.t.run(async (db) => db.db.query("policy_failures").collect());
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatchObject({ policy: "payments.refund-stripe", status: "dead" });
  });

  it("a till refund never calls Stripe", async () => {
    const { t, restaurantId, itemId, asOwner } = await setup();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { order } = await asOwner.mutation(api.orders.quickSale, {
      restaurantId,
      items: [{ menuItemId: itemId, quantity: 1 }],
      payment: { method: "card" },
    });
    await asOwner.mutation(api.orders.refund, { orderId: order!._id });
    await t.finishInProgressScheduledFunctions();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("manual stock adjustments", () => {
  it("cannot pose as an order deduction", async () => {
    const { t, restaurantId, asOwner } = await setup({ inventory: true });
    const ingredientId = await seedIngredient(t, restaurantId, { stock: 10 });
    await expect(
      asOwner.mutation(api.ingredients.updateStock, {
        ingredientId,
        restaurantId,
        quantityChange: -1,
        adjustmentType: "order_deduction",
        referenceType: "order",
      } as never)
    ).rejects.toThrow();
  });
});

describe("full service path", () => {
  it("order → kitchen → payment → stock → invoice → refund → Z", async () => {
    const { t, restaurantId, itemId, asOwner } = await setup({ inventory: true, openShift: false });
    await enableInvoicing(t, restaurantId);
    const shiftId = await asOwner.mutation(api.registerShifts.openShift, { restaurantId, openingCash: 5000 });
    const ingredientId = await seedIngredient(t, restaurantId, { stock: 100 });
    await seedRecipe(t, restaurantId, itemId, [{ ingredientId, quantity: 10 }]);

    const { order } = await asOwner.mutation(api.orders.create, {
      restaurantId,
      autoAccept: true,
      items: [{ menuItemId: itemId, quantity: 2 }],
    });
    const orderId = order!._id;
    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    expect((await getDoc(t, ingredientId)).current_stock_quantity).toBe(80);
    await asOwner.mutation(api.orders.update, { id: orderId, status: "ready" });
    await asOwner.mutation(api.orders.processPayment, { orderId, paymentMethod: "cash", amountPaid: 2000 });
    expect(await getDoc(t, orderId)).toMatchObject({ status: "completed", payment_status: "paid" });
    expect((await getDoc(t, ingredientId)).current_stock_quantity).toBe(80);
    expect((await getRestaurantInvoices(t, restaurantId)).map((i) => i.total_amount)).toEqual([2000]);

    // A second sale stays; the first is refunded.
    await asOwner.mutation(api.orders.quickSale, {
      restaurantId,
      items: [{ menuItemId: itemId, quantity: 1 }],
      payment: { method: "cash", cashReceived: 1000 },
    });
    await asOwner.mutation(api.orders.refund, { orderId, reason: "cold" });
    expect((await getRestaurantInvoices(t, restaurantId)).map((i) => i.total_amount).sort((a, b) => a - b)).toEqual([-2000, 1000, 2000]);
    expect((await getDoc(t, ingredientId)).current_stock_quantity).toBe(70);

    await asOwner.mutation(api.registerShifts.closeShift, {
      restaurantId,
      shiftId,
      cashDenominationBreakdown: denominations({ bill_50: 1, bill_10: 1 }),
      countedCardTotal: 0,
    });
    const shift = await getDoc(t, shiftId);
    expect(shift).toMatchObject({ status: "closed", closing_cash_expected: 6000, closing_difference: 0 });
  });

  it("table service: shared bill on an open table closes clean", async () => {
    const { t, restaurantId, itemId, asOwner } = await setup();
    const { tableId } = await seedTable(t, restaurantId);
    const sessionId = await openStaffSession(asOwner, tableId);
    await createTableOrder(asOwner, { restaurantId, tableId, sessionId, lines: [{ itemId, quantity: 2 }] });
    await asOwner.mutation(api.sessions.bulkMarkPaid, { sessionId, paymentMethod: "card" });
    await asOwner.mutation(api.sessions.closeSession, { sessionId });
    expect((await getDoc(t, tableId)).status).toBe("available");
  });
});

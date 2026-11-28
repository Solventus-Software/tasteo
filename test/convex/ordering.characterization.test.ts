/**
 * Characterization tests for the Ordering context (written before the domain rewrite).
 *
 * These pin the CURRENT observable behavior of `api.orders.*` before the
 * refactor. They are a safety net, not a wish list: every assertion below
 * describes what production does today. Lines marked `KNOWN_DEFECT` pin a
 * behavior the spec intends to change; flip them when the defect is fixed.
 *
 * Covered here: create, update (status transitions), stock deduction and
 * restoration, permission. Payment paths live in
 * ordering-payment.characterization.test.ts.
 */
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { createConvexTest, seedItem, seedRestaurant, seedTable, seedUser, expectConvexError } from "./harness";
import {
  getAdjustmentsForOrder,
  getOrderHistory,
  getOrderItems,
  seedIngredient,
  seedRecipe,
} from "./helpers/ordering";


describe("orders.create", () => {
  it("creates a pending dine-in order with items, totals in cents and occupies the table", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1250 });
    const { itemId: itemB } = await seedItem(t, restaurantId, { priceCents: 300, name: "Side" });
    const { tableId } = await seedTable(t, restaurantId);
    const asOwner = t.withIdentity(owner.identity);

    const result = await asOwner.mutation(api.orders.create, {
      restaurantId,
      tableId,
      items: [
        { menuItemId: itemId, quantity: 2 },
        { menuItemId: itemB, quantity: 1, specialInstructions: "no salt" },
      ],
    });
    const orderId = result.order!._id;

    const order = await t.run(async (ctx) => ctx.db.get(orderId));
    expect(order).not.toBeNull();
    expect(order!.status).toBe("pending");
    expect(order!.payment_status).toBe("pending");
    expect(order!.order_type).toBe("dine_in");
    expect(order!.table_id).toBe(tableId);
    expect(order!.table_session_id).toBeUndefined();
    expect(order!.created_by).toBe(owner.userId);
    expect(order!.zone_statuses).toEqual([]);
    // Order code: 4-digit, counts orders since shift open (or today when no shift)
    expect(order!.code).toBe("0001");

    const items = await getOrderItems(t, orderId);
    expect(items).toHaveLength(2);
    const lineA = items.find((i) => i.menu_item_id === itemId)!;
    const lineB = items.find((i) => i.menu_item_id === itemB)!;
    expect(lineA.quantity).toBe(2);
    expect(lineA.unit_price).toBe(1250);
    expect(lineA.total_price).toBe(2500);
    expect(lineB.total_price).toBe(300);
    expect(lineB.special_instructions).toBe("no salt");
    // Items carry no payment fields on creation
    expect(lineA.paid_quantity).toBeUndefined();
    expect(lineA.payment_status).toBeUndefined();

    // Totals: subtotal == total_amount == sum(total_price); tax/service/discount are 0
    const expectedTotal = items.reduce((s, i) => s + i.total_price, 0);
    expect(expectedTotal).toBe(2800);
    expect(order!.subtotal).toBe(2800);
    expect(order!.total_amount).toBe(2800);
    expect(order!.tax_amount).toBe(0);
    expect(order!.service_fee).toBe(0);
    expect(order!.discount_amount).toBe(0);

    const table = await t.run(async (ctx) => ctx.db.get(tableId));
    expect(table!.status).toBe("occupied");

    // Creation writes no order_history row
    expect(await getOrderHistory(t, orderId)).toHaveLength(0);

    // Return value shape (secondary to documents)
    expect(result.stockWarnings).toEqual([]);
    expect(result.order!.total_amount).toBe(2800);
  });

  it("stores status accepted when autoAccept is true and increments the order code", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const asOwner = t.withIdentity(owner.identity);

    const first = await asOwner.mutation(api.orders.create, {
      restaurantId,
      items: [{ menuItemId: itemId, quantity: 1 }],
    });
    const second = await asOwner.mutation(api.orders.create, {
      restaurantId,
      autoAccept: true,
      items: [{ menuItemId: itemId, quantity: 1 }],
    });

    const [a, b] = await t.run(async (ctx) => [
      await ctx.db.get(first.order!._id),
      await ctx.db.get(second.order!._id),
    ]);
    expect(a!.status).toBe("pending");
    expect(a!.code).toBe("0001");
    expect(b!.status).toBe("accepted");
    expect(b!.code).toBe("0002");
    // autoAccept writes no history row either
    expect(await getOrderHistory(t, second.order!._id)).toHaveLength(0);
    // A standalone order has no table and no session
    expect(b!.table_id).toBeUndefined();
    expect(b!.table_session_id).toBeUndefined();
  });

  it("creates an empty order (no items) with zero totals", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const asOwner = t.withIdentity(owner.identity);

    const result = await asOwner.mutation(api.orders.create, { restaurantId });
    const order = await t.run(async (ctx) => ctx.db.get(result.order!._id));
    expect(order!.subtotal).toBe(0);
    expect(order!.total_amount).toBe(0);
    expect(await getOrderItems(t, order!._id)).toHaveLength(0);
  });

  it("rejects an item from another restaurant with NOT_FOUND", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const other = await seedRestaurant(t);
    const { itemId: foreignItem } = await seedItem(t, other.restaurantId);
    const asOwner = t.withIdentity(owner.identity);

    await expectConvexError(
      asOwner.mutation(api.orders.create, {
        restaurantId,
        items: [{ menuItemId: foreignItem, quantity: 1 }],
      }),
      "NOT_FOUND"
    );
  });

  it("rejects a table from another restaurant with NOT_FOUND", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const other = await seedRestaurant(t);
    const { tableId: foreignTable } = await seedTable(t, other.restaurantId);
    const asOwner = t.withIdentity(owner.identity);

    await expectConvexError(
      asOwner.mutation(api.orders.create, { restaurantId, tableId: foreignTable }),
      "NOT_FOUND"
    );
  });
});

describe("orders.create permission", () => {
  it("rejects an authenticated user with no staff membership with FORBIDDEN", async () => {
    const t = createConvexTest();
    const { restaurantId } = await seedRestaurant(t);
    const stranger = await seedUser(t);
    const asStranger = t.withIdentity(stranger.identity);

    await expectConvexError(
      asStranger.mutation(api.orders.create, { restaurantId }),
      "FORBIDDEN"
    );
  });

  it("rejects a staff member whose permissions lack 'orders' with FORBIDDEN", async () => {
    const t = createConvexTest();
    const { restaurantId } = await seedRestaurant(t);
    const waiter = await seedUser(t, { role: "employee" });
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("restaurant_staff", {
        user_id: waiter.userId,
        restaurant_id: restaurantId,
        role: "employee",
        permissions: {
          dashboard: true,
          register: false,
          orders: false,
          menu: false,
          tables: false,
          analytics: false,
          staff: false,
          settings: false,
        },
        is_active: true,
        created_at: now,
        updated_at: now,
      } as never);
    });

    await expectConvexError(
      t.withIdentity(waiter.identity).mutation(api.orders.create, { restaurantId }),
      "FORBIDDEN"
    );
  });

  it("rejects an unauthenticated caller with UNAUTHORIZED", async () => {
    const t = createConvexTest();
    const { restaurantId } = await seedRestaurant(t);
    await expectConvexError(t.mutation(api.orders.create, { restaurantId }), "UNAUTHORIZED");
  });
});

describe("orders.update status transitions", () => {
  async function seedAcceptedTableOrder(t: ReturnType<typeof createConvexTest>) {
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
    return { restaurantId, owner, asOwner, tableId, itemId, orderId: order!._id };
  }

  it("walks pending -> accepted -> preparing -> completed and logs one history row per change", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { itemId } = await seedItem(t, restaurantId);
    const { tableId } = await seedTable(t, restaurantId);
    const asOwner = t.withIdentity(owner.identity);
    const { order } = await asOwner.mutation(api.orders.create, {
      restaurantId,
      tableId,
      items: [{ menuItemId: itemId, quantity: 1 }],
    });
    const orderId = order!._id;

    await asOwner.mutation(api.orders.update, { id: orderId, status: "accepted" });
    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    await asOwner.mutation(api.orders.update, { id: orderId, status: "completed" });

    const final = await t.run(async (ctx) => ctx.db.get(orderId));
    expect(final!.status).toBe("completed");
    expect(final!.payment_status).toBe("pending");
    expect(final!.updated_by).toBe(owner.userId);

    const history = await getOrderHistory(t, orderId);
    expect(history.map((h) => [h.previous_status, h.status])).toEqual([
      ["pending", "accepted"],
      ["accepted", "preparing"],
      ["preparing", "completed"],
    ]);
    for (const h of history) {
      expect(h.changed_by).toBe(owner.userId);
      // Status-only changes do not carry payment fields
      expect(h.payment_status).toBeUndefined();
      expect(h.previous_payment_status).toBeUndefined();
    }

    // Completing an UNPAID table order leaves the table occupied
    const table = await t.run(async (ctx) => ctx.db.get(tableId));
    expect(table!.status).toBe("occupied");
  });

  it("populates zone_statuses as [] when moving to preparing with no preparation zones", async () => {
    const t = createConvexTest();
    const { asOwner, orderId } = await seedAcceptedTableOrder(t);
    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    const order = await t.run(async (ctx) => ctx.db.get(orderId));
    expect(order!.status).toBe("preparing");
    expect(order!.zone_statuses).toEqual([]);
  });

  it("rejects completed -> pending with INVALID_OPERATION and writes nothing", async () => {
    const t = createConvexTest();
    const { asOwner, orderId } = await seedAcceptedTableOrder(t);
    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    await asOwner.mutation(api.orders.update, { id: orderId, status: "completed" });
    const historyBefore = await getOrderHistory(t, orderId);

    await expectConvexError(
      asOwner.mutation(api.orders.update, { id: orderId, status: "pending" }),
      "INVALID_OPERATION"
    );

    const order = await t.run(async (ctx) => ctx.db.get(orderId));
    expect(order!.status).toBe("completed");
    expect(await getOrderHistory(t, orderId)).toHaveLength(historyBefore.length);
  });

  it("allows accepted -> completed (settled orders close without kitchen tracking, spec 5.1)", async () => {
    const t = createConvexTest();
    const { asOwner, orderId } = await seedAcceptedTableOrder(t);
    await asOwner.mutation(api.orders.update, { id: orderId, status: "completed" });
    const order = await t.run(async (ctx) => ctx.db.get(orderId));
    expect(order!.status).toBe("completed");
    const history = await getOrderHistory(t, orderId);
    expect(history.at(-1)).toMatchObject({ status: "completed", previous_status: "accepted" });
  });

  it("still rejects backwards and post-terminal transitions", async () => {
    const t = createConvexTest();
    const { asOwner, orderId } = await seedAcceptedTableOrder(t);
    await expectConvexError(
      asOwner.mutation(api.orders.update, { id: orderId, status: "pending" }),
      "INVALID_OPERATION"
    );
  });

  it("treats a same-status update as a no-op with no history row", async () => {
    const t = createConvexTest();
    const { asOwner, orderId } = await seedAcceptedTableOrder(t);
    await asOwner.mutation(api.orders.update, { id: orderId, status: "accepted" });
    expect(await getOrderHistory(t, orderId)).toHaveLength(0);
  });

  it("never stores 'delivered': it is mapped to 'completed' on write", async () => {
    const t = createConvexTest();
    const { asOwner, orderId } = await seedAcceptedTableOrder(t);
    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    await asOwner.mutation(api.orders.update, { id: orderId, status: "delivered" });

    const order = await t.run(async (ctx) => ctx.db.get(orderId));
    expect(order!.status).toBe("completed");
    const history = await getOrderHistory(t, orderId);
    expect(history.at(-1)!.status).toBe("completed");
    expect(history.at(-1)!.previous_status).toBe("preparing");
  });

  it("collapses preparing -> ready into completed when skip_delivered_step is unset", async () => {
    const t = createConvexTest();
    const { asOwner, orderId } = await seedAcceptedTableOrder(t);
    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    await asOwner.mutation(api.orders.update, { id: orderId, status: "ready" });

    const order = await t.run(async (ctx) => ctx.db.get(orderId));
    // restaurants.skip_delivered_step defaults to "skip" (anything but false)
    expect(order!.status).toBe("completed");
  });

  it("stores 'ready' when skip_delivered_step is explicitly false", async () => {
    const t = createConvexTest();
    const { restaurantId, asOwner, orderId } = await seedAcceptedTableOrder(t);
    await t.run(async (ctx) => ctx.db.patch(restaurantId, { skip_delivered_step: false } as never));
    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    await asOwner.mutation(api.orders.update, { id: orderId, status: "ready" });

    const order = await t.run(async (ctx) => ctx.db.get(orderId));
    expect(order!.status).toBe("ready");
  });

  it("frees the table on completion only when every order on it is paid and completed", async () => {
    const t = createConvexTest();
    const { asOwner, orderId, tableId } = await seedAcceptedTableOrder(t);
    // Mark paid through update's paymentStatus arg (the table-order path).
    await asOwner.mutation(api.orders.update, { id: orderId, paymentStatus: "paid" });
    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    await asOwner.mutation(api.orders.update, { id: orderId, status: "completed" });

    const table = await t.run(async (ctx) => ctx.db.get(tableId));
    expect(table!.status).toBe("available");

    const history = await getOrderHistory(t, orderId);
    const paymentRow = history.find((h) => h.payment_status === "paid")!;
    expect(paymentRow.previous_payment_status).toBe("pending");
    expect(paymentRow.status).toBeUndefined();
  });

  it("rejects update on a missing order with NOT_FOUND", async () => {
    const t = createConvexTest();
    const { asOwner, orderId } = await seedAcceptedTableOrder(t);
    await t.run(async (ctx) => ctx.db.delete(orderId));
    await expectConvexError(
      asOwner.mutation(api.orders.update, { id: orderId, status: "accepted" }),
      "NOT_FOUND"
    );
  });
});

describe("stock deduction on the preparing transition", () => {
  async function seedInventoryOrder(
    t: ReturnType<typeof createConvexTest>,
    options: { inventory: boolean; yieldQuantity?: number; quantity?: number; tableOrder?: boolean }
  ) {
    const { restaurantId, owner } = await seedRestaurant(t, { inventory: options.inventory });
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const ingredientId = await seedIngredient(t, restaurantId, { stock: 1000 });
    await seedRecipe(t, restaurantId, itemId, [{ ingredientId, quantity: 100 }], {
      yieldQuantity: options.yieldQuantity ?? 1,
    });
    let tableId: Id<"restaurant_tables"> | undefined;
    if (options.tableOrder) {
      tableId = (await seedTable(t, restaurantId)).tableId;
    }
    const asOwner = t.withIdentity(owner.identity);
    const { order } = await asOwner.mutation(api.orders.create, {
      restaurantId,
      tableId,
      autoAccept: true,
      items: [{ menuItemId: itemId, quantity: options.quantity ?? 2 }],
    });
    return { restaurantId, owner, asOwner, itemId, ingredientId, tableId, orderId: order!._id };
  }

  it("does not touch stock on create or accept, even with inventory enabled", async () => {
    const t = createConvexTest();
    const { ingredientId, orderId } = await seedInventoryOrder(t, { inventory: true });
    const ingredient = await t.run(async (ctx) => ctx.db.get(ingredientId));
    expect(ingredient!.current_stock_quantity).toBe(1000);
    expect(await getAdjustmentsForOrder(t, orderId)).toHaveLength(0);
  });

  it("deducts recipe_qty / yield * order_qty on preparing and writes an order_deduction row", async () => {
    const t = createConvexTest();
    // Recipe yields 4 portions of 100g each; the order is for 2 items: 100/4*2 = 50.
    const { restaurantId, asOwner, ingredientId, orderId } = await seedInventoryOrder(t, {
      inventory: true,
      yieldQuantity: 4,
      quantity: 2,
    });

    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });

    const adjustments = await getAdjustmentsForOrder(t, orderId);
    expect(adjustments).toHaveLength(1);
    const deduction = adjustments[0];
    expect(deduction.adjustment_type).toBe("order_deduction");
    expect(deduction.restaurant_id).toBe(restaurantId);
    expect(deduction.ingredient_id).toBe(ingredientId);
    expect(deduction.reference_type).toBe("order");
    expect(deduction.reference_id).toBe(orderId);
    // Fixed in step 2: yield_quantity is honoured.
    expect(deduction.quantity_change).toBe(-50);
    expect(deduction.previous_quantity).toBe(1000);
    expect(deduction.new_quantity).toBe(950);
    expect(deduction.notes).toBe("Order deduction (item_recipe)");
    // The staff member who bumped the ticket is recorded as the actor.
    expect(deduction.performed_by).toBeDefined();

    const ingredient = await t.run(async (ctx) => ctx.db.get(ingredientId));
    expect(ingredient!.current_stock_quantity).toBe(950);
  });

  it("does not deduct twice when preparing is set again", async () => {
    const t = createConvexTest();
    const { asOwner, ingredientId, orderId } = await seedInventoryOrder(t, { inventory: true });
    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    expect(await getAdjustmentsForOrder(t, orderId)).toHaveLength(1);
    const ingredient = await t.run(async (ctx) => ctx.db.get(ingredientId));
    expect(ingredient!.current_stock_quantity).toBe(800);
  });

  it("lets stock go negative and flags it in the adjustment notes", async () => {
    const t = createConvexTest();
    const { asOwner, ingredientId, orderId } = await seedInventoryOrder(t, {
      inventory: true,
      quantity: 11, // 11 * 100g > 1000g in stock
    });
    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    const [deduction] = await getAdjustmentsForOrder(t, orderId);
    expect(deduction.new_quantity).toBe(-100);
    expect(deduction.notes).toContain("[WARNING: Stock went negative]");
    const ingredient = await t.run(async (ctx) => ctx.db.get(ingredientId));
    expect(ingredient!.current_stock_quantity).toBe(-100);
  });

  it("skips deduction entirely when inventory is disabled", async () => {
    const t = createConvexTest();
    const { asOwner, ingredientId, orderId } = await seedInventoryOrder(t, { inventory: false });
    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    expect(await getAdjustmentsForOrder(t, orderId)).toHaveLength(0);
    const ingredient = await t.run(async (ctx) => ctx.db.get(ingredientId));
    expect(ingredient!.current_stock_quantity).toBe(1000);
  });

  it("skips deduction when inventory_enabled is true but inventory_auto_deduct is false", async () => {
    const t = createConvexTest();
    const { restaurantId, asOwner, ingredientId, orderId } = await seedInventoryOrder(t, { inventory: true });
    await t.run(async (ctx) => ctx.db.patch(restaurantId, { inventory_auto_deduct: false } as never));
    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    expect(await getAdjustmentsForOrder(t, orderId)).toHaveLength(0);
    const ingredient = await t.run(async (ctx) => ctx.db.get(ingredientId));
    expect(ingredient!.current_stock_quantity).toBe(1000);
  });

  it("restores stock with an order_cancellation row when a preparing order is cancelled", async () => {
    const t = createConvexTest();
    const { asOwner, ingredientId, orderId } = await seedInventoryOrder(t, { inventory: true });
    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });

    await asOwner.mutation(api.orders.cancel, { id: orderId, reason: "kitchen error" });

    const adjustments = await getAdjustmentsForOrder(t, orderId);
    expect(adjustments).toHaveLength(2);
    const restoration = adjustments.find((a) => a.adjustment_type === "order_cancellation")!;
    expect(restoration.quantity_change).toBe(200);
    expect(restoration.previous_quantity).toBe(800);
    expect(restoration.new_quantity).toBe(1000);
    expect(restoration.ingredient_id).toBe(ingredientId);
    expect(restoration.notes).toContain("Stock restored: order cancelled");

    const ingredient = await t.run(async (ctx) => ctx.db.get(ingredientId));
    expect(ingredient!.current_stock_quantity).toBe(1000);

    const order = await t.run(async (ctx) => ctx.db.get(orderId));
    expect(order!.status).toBe("cancelled");
    expect(order!.payment_status).toBe("cancelled");
  });

  it("does not restore stock when a completed order is cancelled after refund", async () => {
    const t = createConvexTest();
    // Standalone order so processPayment completes it.
    const { asOwner, ingredientId, orderId } = await seedInventoryOrder(t, { inventory: true });
    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    await asOwner.mutation(api.orders.processPayment, {
      orderId,
      paymentMethod: "cash",
      amountPaid: 2000,
    });
    await asOwner.mutation(api.orders.refund, { orderId });
    await asOwner.mutation(api.orders.cancel, { id: orderId });

    const adjustments = await getAdjustmentsForOrder(t, orderId);
    expect(adjustments.map((a) => a.adjustment_type)).toEqual(["order_deduction"]);
    const ingredient = await t.run(async (ctx) => ctx.db.get(ingredientId));
    expect(ingredient!.current_stock_quantity).toBe(800);
  });
});

describe("orders.cancel on a pending order", () => {
  it("cancels payment too, appends the reason to notes, logs history and frees the table", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { itemId } = await seedItem(t, restaurantId);
    const { tableId } = await seedTable(t, restaurantId);
    const asOwner = t.withIdentity(owner.identity);
    const { order } = await asOwner.mutation(api.orders.create, {
      restaurantId,
      tableId,
      notes: "window seat",
      items: [{ menuItemId: itemId, quantity: 1 }],
    });
    const orderId = order!._id;
    expect((await t.run(async (ctx) => ctx.db.get(tableId)))!.status).toBe("occupied");

    await asOwner.mutation(api.orders.cancel, { id: orderId, reason: "customer left" });

    const cancelled = await t.run(async (ctx) => ctx.db.get(orderId));
    expect(cancelled!.status).toBe("cancelled");
    expect(cancelled!.payment_status).toBe("cancelled");
    expect(cancelled!.notes).toBe("window seat\n[Cancelled: customer left]");
    expect(cancelled!.updated_by).toBe(owner.userId);
    // Items are kept (cancel does not delete lines)
    expect(await getOrderItems(t, orderId)).toHaveLength(1);

    const history = await getOrderHistory(t, orderId);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      status: "cancelled",
      previous_status: "pending",
      payment_status: "cancelled",
      previous_payment_status: "pending",
      notes: "customer left",
      changed_by: owner.userId,
    });

    const table = await t.run(async (ctx) => ctx.db.get(tableId));
    expect(table!.status).toBe("available");
  });

  it("keeps the table occupied when another active order remains on it", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { itemId } = await seedItem(t, restaurantId);
    const { tableId } = await seedTable(t, restaurantId);
    const asOwner = t.withIdentity(owner.identity);
    const first = await asOwner.mutation(api.orders.create, {
      restaurantId,
      tableId,
      items: [{ menuItemId: itemId, quantity: 1 }],
    });
    await asOwner.mutation(api.orders.create, {
      restaurantId,
      tableId,
      items: [{ menuItemId: itemId, quantity: 1 }],
    });

    await asOwner.mutation(api.orders.cancel, { id: first.order!._id });

    const table = await t.run(async (ctx) => ctx.db.get(tableId));
    expect(table!.status).toBe("occupied");
  });

  it("writes '[Cancelled: reason]' alone when the order had no notes", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const asOwner = t.withIdentity(owner.identity);
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId });
    await asOwner.mutation(api.orders.cancel, { id: order!._id, reason: "dup" });
    const cancelled = await t.run(async (ctx) => ctx.db.get(order!._id));
    expect(cancelled!.notes).toBe("[Cancelled: dup]");
  });

  it("rejects cancelling an already cancelled order and a completed unpaid order", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { itemId } = await seedItem(t, restaurantId);
    const asOwner = t.withIdentity(owner.identity);

    const a = await asOwner.mutation(api.orders.create, { restaurantId });
    await asOwner.mutation(api.orders.cancel, { id: a.order!._id });
    await expectConvexError(
      asOwner.mutation(api.orders.cancel, { id: a.order!._id }),
      "INVALID_OPERATION"
    );

    const b = await asOwner.mutation(api.orders.create, {
      restaurantId,
      autoAccept: true,
      items: [{ menuItemId: itemId, quantity: 1 }],
    });
    await asOwner.mutation(api.orders.update, { id: b.order!._id, status: "preparing" });
    await asOwner.mutation(api.orders.update, { id: b.order!._id, status: "completed" });
    await expectConvexError(
      asOwner.mutation(api.orders.cancel, { id: b.order!._id }),
      "INVALID_OPERATION"
    );
  });
});

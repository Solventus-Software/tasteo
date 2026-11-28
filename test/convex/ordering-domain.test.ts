import { describe, expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { createConvexTest, seedItem, seedRestaurant, seedTable, type Harness } from "./harness";
import { getAdjustmentsForOrder, getOrderHistory, seedIngredient, seedRecipe } from "./helpers/ordering";
import { asUser, createTableOrder, getDoc, openStaffSession } from "./helpers/sessions";

/**
 * Step 2 contract (docs/domain/DOMAIN_SPEC.md 5.1, 6.1, 6.5):
 * one status writer, OrderCommitted on the first commit-worthy transition or on
 * payment, stock as a policy, restoration on cancel/delete/refund-with-restock,
 * deltas after commit, auto-86 through the Menu service.
 */

async function events(t: Harness, orderId: Id<"orders">, fact?: string) {
  return t.run(async (ctx) => {
    const rows = await ctx.db
      .query("domain_events")
      .withIndex("by_aggregate", (q) => q.eq("aggregate_type", "order").eq("aggregate_id", orderId))
      .collect();
    return fact ? rows.filter((r) => r.fact === fact) : rows;
  });
}

async function setup(t: Harness, opts: Partial<{ stock: number; recipeQty: number; yieldQty: number; auto86: boolean }> = {}) {
  const { restaurantId, owner } = await seedRestaurant(t, { inventory: true });
  if (opts.auto86) {
    await t.run(async (ctx) => ctx.db.patch(restaurantId, { inventory_auto_86: true } as never));
  }
  const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
  const ingredientId = await seedIngredient(t, restaurantId, { stock: opts.stock ?? 1000 });
  await seedRecipe(t, restaurantId, itemId, [{ ingredientId, quantity: opts.recipeQty ?? 100 }], {
    yieldQuantity: opts.yieldQty ?? 1,
  });
  const asOwner = asUser(t, owner);
  return { restaurantId, owner, itemId, ingredientId, asOwner };
}

async function stockOf(t: Harness, ingredientId: Id<"ingredients">): Promise<number> {
  return (await getDoc(t, ingredientId)).current_stock_quantity;
}

describe("OrderCommitted", () => {
  it("is emitted once whichever comes first: preparing bump then payment deducts a single time", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t);
    const { order } = await asOwner.mutation(api.orders.create, {
      restaurantId,
      items: [{ menuItemId: itemId, quantity: 2 }],
    });
    const orderId = order!._id;

    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    expect(await stockOf(t, ingredientId)).toBe(800);

    await asOwner.mutation(api.orders.processPayment, { orderId, paymentMethod: "cash", amountPaid: 2000 });
    expect(await stockOf(t, ingredientId)).toBe(800);

    const committed = await events(t, orderId, "OrderCommitted");
    expect(committed).toHaveLength(1);
    expect(committed[0].payload).toMatchObject({ trigger: "status:preparing" });
    expect(committed[0].event_key).toBe(`order:${orderId}:committed`);
    expect(await getAdjustmentsForOrder(t, orderId)).toHaveLength(1);
  });

  it("fires on table checkout (bulkMarkPaid) for orders that never reached the kitchen", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t);
    const { tableId } = await seedTable(t, restaurantId);
    const sessionId = await openStaffSession(asOwner, tableId);
    const a = await createTableOrder(asOwner, { restaurantId, tableId, sessionId, lines: [{ itemId, quantity: 1 }] });
    const b = await createTableOrder(asOwner, { restaurantId, tableId, sessionId, lines: [{ itemId, quantity: 3 }] });

    await asOwner.mutation(api.sessions.bulkMarkPaid, { sessionId, paymentMethod: "cash" });

    expect(await stockOf(t, ingredientId)).toBe(600);
    expect((await events(t, a._id, "OrderCommitted"))[0].payload).toMatchObject({ trigger: "paid" });
    expect(await events(t, b._id, "OrderCommitted")).toHaveLength(1);
  });

  it("fires when a session closes with settled orders and completes them through the service", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t);
    const { tableId } = await seedTable(t, restaurantId);
    const sessionId = await openStaffSession(asOwner, tableId);
    const order = await createTableOrder(asOwner, { restaurantId, tableId, sessionId, lines: [{ itemId, quantity: 1 }] });
    await asOwner.mutation(api.sessions.bulkMarkPaid, { sessionId, paymentMethod: "card" });
    await asOwner.mutation(api.sessions.closeSession, { sessionId });

    const doc = await getDoc(t, order._id);
    expect(doc.status).toBe("completed");
    const history = await getOrderHistory(t, order._id);
    expect(history.at(-1)).toMatchObject({ status: "completed", previous_status: "accepted" });
    expect(await stockOf(t, ingredientId)).toBe(900);
    expect(await events(t, order._id, "OrderCommitted")).toHaveLength(1);
  });

  it("honours recipe yield and option add/remove operations", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t, { recipeQty: 200, yieldQty: 4 });
    const extraId = await seedIngredient(t, restaurantId, { name: "Extra", stock: 100 });
    const optionId = await t.run(async (ctx) => {
      const now = Date.now();
      const groupId = await ctx.db.insert("item_option_groups", {
        restaurant_id: restaurantId,
        item_id: itemId,
        name: "Extras",
        min_selections: 0,
        max_selections: 5,
        sort_order: 0,
        is_active: true,
        created_at: now,
        updated_at: now,
      } as never);
      const optionId = await ctx.db.insert("item_options", {
        option_group_id: groupId,
        name: "Double extra",
        price_adjustment: 0,
        is_default: false,
        is_available: true,
        max_quantity: 1,
        sort_order: 0,
        created_at: now,
        updated_at: now,
      } as never);
      const recipeRow = (ingredientId: Id<"ingredients">, operation: string, quantity: number, sort: number) => ({
        restaurant_id: restaurantId,
        item_option_id: optionId,
        ingredient_id: ingredientId,
        operation,
        quantity,
        cost_at_time: 1,
        ingredient_cost: quantity,
        shrinkage_cost: 0,
        total_cost: quantity,
        sort_order: sort,
        created_at: now,
        updated_at: now,
      });
      await ctx.db.insert("option_recipe_items", recipeRow(extraId, "add", 10, 0) as never);
      await ctx.db.insert("option_recipe_items", recipeRow(ingredientId, "remove", 0, 1) as never);
      return { optionId, groupId };
    });

    const { order } = await asOwner.mutation(api.orders.create, {
      restaurantId,
      items: [
        {
          menuItemId: itemId,
          quantity: 2,
          selectedOptions: [{ optionGroupId: optionId.groupId, optionId: optionId.optionId, quantity: 1 }],
        },
      ],
    });
    await asOwner.mutation(api.orders.update, { id: order!._id, status: "preparing" });

    // Base ingredient removed by the option; extra added 10 x 1 x 2.
    expect(await stockOf(t, ingredientId)).toBe(1000);
    expect(await stockOf(t, extraId)).toBe(80);
  });

  it("skips deduction when auto-deduct is off, and does not double-deduct legacy orders that already have rows", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t);
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }] });
    // Simulate a pre-migration deduction row.
    await t.run(async (ctx) =>
      ctx.db.insert("inventory_adjustments", {
        restaurant_id: restaurantId,
        ingredient_id: ingredientId,
        adjustment_type: "order_deduction",
        quantity_change: -100,
        previous_quantity: 1000,
        new_quantity: 900,
        reference_type: "order",
        reference_id: order!._id,
        created_at: Date.now(),
      } as never)
    );
    await asOwner.mutation(api.orders.update, { id: order!._id, status: "preparing" });
    expect(await getAdjustmentsForOrder(t, order!._id)).toHaveLength(1);

    await t.run(async (ctx) => ctx.db.patch(restaurantId, { inventory_auto_deduct: false } as never));
    const { order: second } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }] });
    await asOwner.mutation(api.orders.processPayment, { orderId: second!._id, paymentMethod: "cash", amountPaid: 1000 });
    expect(await getAdjustmentsForOrder(t, second!._id)).toHaveLength(0);
    // The fact is still recorded; only the policy declined.
    expect(await events(t, second!._id, "OrderCommitted")).toHaveLength(1);
  });
});

describe("restoration", () => {
  it("restores on delete of a committed unpaid order", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t);
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 2 }] });
    await asOwner.mutation(api.orders.update, { id: order!._id, status: "preparing" });
    expect(await stockOf(t, ingredientId)).toBe(800);

    await asOwner.mutation(api.orders.deleteOrder, { id: order!._id });

    expect(await stockOf(t, ingredientId)).toBe(1000);
    const rows = await getAdjustmentsForOrder(t, order!._id);
    expect(rows.map((r) => r.adjustment_type).sort()).toEqual(["order_cancellation", "order_deduction"]);
    expect(await events(t, order!._id, "OrderDeleted")).toHaveLength(1);
  });

  it("restores on refund only when restock is requested", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t);
    const mk = async () => {
      const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }] });
      await asOwner.mutation(api.orders.processPayment, { orderId: order!._id, paymentMethod: "cash", amountPaid: 1000 });
      return order!._id;
    };
    const a = await mk();
    const b = await mk();
    expect(await stockOf(t, ingredientId)).toBe(800);

    await asOwner.mutation(api.orders.refund, { orderId: a, reason: "bad service" });
    expect(await stockOf(t, ingredientId)).toBe(800);

    await asOwner.mutation(api.orders.refund, { orderId: b, reason: "never made", restock: true });
    expect(await stockOf(t, ingredientId)).toBe(900);
    expect((await events(t, b, "OrderRefunded"))[0].payload).toMatchObject({ restock: true, amountCents: 1000 });
  });

  it("does not restore when cancelling an order that was already ready", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t);
    await t.run(async (ctx) => ctx.db.patch(restaurantId, { skip_delivered_step: false } as never));
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }] });
    await asOwner.mutation(api.orders.update, { id: order!._id, status: "preparing" });
    await asOwner.mutation(api.orders.update, { id: order!._id, status: "ready" });
    await asOwner.mutation(api.orders.cancel, { id: order!._id, reason: "walked out" });
    expect(await stockOf(t, ingredientId)).toBe(900);
    expect(await getAdjustmentsForOrder(t, order!._id)).toHaveLength(1);
  });
});

describe("line changes after commit", () => {
  it("deducts added lines and restores reduced ones, and restoration on cancel nets to zero", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t);
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }] });
    const orderId = order!._id;
    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    expect(await stockOf(t, ingredientId)).toBe(900);

    const line = await asOwner.mutation(api.orders.addItem, { orderId, menuItemId: itemId, quantity: 2 });
    expect(await stockOf(t, ingredientId)).toBe(700);

    await asOwner.mutation(api.orders.updateItem, { id: line!._id, quantity: 1 });
    expect(await stockOf(t, ingredientId)).toBe(800);

    await asOwner.mutation(api.orders.removeItem, { id: line!._id });
    expect(await stockOf(t, ingredientId)).toBe(900);

    await asOwner.mutation(api.orders.cancel, { id: orderId, reason: "changed mind" });
    expect(await stockOf(t, ingredientId)).toBe(1000);
    expect(await events(t, orderId, "OrderLinesChanged")).toHaveLength(3);
  });

  it("does nothing before commit: the eventual commit reads the final lines", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t);
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }] });
    await asOwner.mutation(api.orders.addItem, { orderId: order!._id, menuItemId: itemId, quantity: 2 });
    expect(await stockOf(t, ingredientId)).toBe(1000);
    expect(await events(t, order!._id, "OrderLinesChanged")).toHaveLength(0);
    await asOwner.mutation(api.orders.update, { id: order!._id, status: "preparing" });
    expect(await stockOf(t, ingredientId)).toBe(700);
  });
});

describe("auto-86", () => {
  it("takes the item off sale when its ingredient hits zero through an order and puts it back on restock", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t, { stock: 100, recipeQty: 100, auto86: true });
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }] });
    await asOwner.mutation(api.orders.processPayment, { orderId: order!._id, paymentMethod: "cash", amountPaid: 1000 });

    let item = await getDoc(t, itemId);
    expect(item.is_available).toBe(false);
    expect(item.auto_disabled_reason).toContain("Out of stock");

    // Half a portion is not enough to sell one.
    await asOwner.mutation(api.ingredients.updateStock, {
      ingredientId,
      restaurantId,
      quantityChange: 50,
      adjustmentType: "stock_in",
      referenceType: "manual",
    });
    expect((await getDoc(t, itemId)).is_available).toBe(false);

    await asOwner.mutation(api.ingredients.updateStock, {
      ingredientId,
      restaurantId,
      quantityChange: 50,
      adjustmentType: "stock_in",
      referenceType: "manual",
    });
    item = await getDoc(t, itemId);
    expect(item.is_available).toBe(true);
    expect(item.auto_disabled_reason).toBeUndefined();

    const availability = await t.run(async (ctx) =>
      ctx.db
        .query("domain_events")
        .withIndex("by_aggregate", (q) => q.eq("aggregate_type", "item").eq("aggregate_id", itemId))
        .collect()
    );
    expect(availability.map((e) => (e.payload as { available: boolean }).available)).toEqual([false, true]);
  });

  it("goes off sale when the stock left cannot cover one portion, not only at zero", async () => {
    const t = createConvexTest();
    // 250 in stock, 100 per portion: two portions can be sold, the third cannot.
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t, { stock: 250, recipeQty: 100, auto86: true });
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 2 }] });
    await asOwner.mutation(api.orders.processPayment, { orderId: order!._id, paymentMethod: "cash", amountPaid: 2000 });

    expect(await stockOf(t, ingredientId)).toBe(50);
    const item = await getDoc(t, itemId);
    expect(item.is_available).toBe(false);
    expect(item.auto_disabled_reason).toContain("Out of stock");

    // Waste with stock still above a portion leaves a yield-2 recipe on sale.
    const two = await setup(t, { stock: 300, recipeQty: 100, yieldQty: 2, auto86: true });
    await two.asOwner.mutation(api.ingredients.updateStock, {
      ingredientId: two.ingredientId,
      restaurantId: two.restaurantId,
      quantityChange: -240,
      adjustmentType: "waste",
      referenceType: "manual",
    });
    expect((await getDoc(t, two.itemId)).is_available).toBe(true); // 60 left, 50 per portion
    await two.asOwner.mutation(api.ingredients.updateStock, {
      ingredientId: two.ingredientId,
      restaurantId: two.restaurantId,
      quantityChange: -20,
      adjustmentType: "waste",
      referenceType: "manual",
    });
    expect((await getDoc(t, two.itemId)).is_available).toBe(false); // 40 left
  });

  it("never overrides a manual sold-out and a manual re-enable clears the auto reason", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, ingredientId, asOwner } = await setup(t, { stock: 100, recipeQty: 100, auto86: true });
    // Manual sold-out first.
    await asOwner.mutation(api.menus.updateItem, { restaurantId, id: itemId, isAvailable: false });
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }] });
    await asOwner.mutation(api.orders.processPayment, { orderId: order!._id, paymentMethod: "cash", amountPaid: 1000 });
    let item = await getDoc(t, itemId);
    expect(item.is_available).toBe(false);
    expect(item.auto_disabled_reason).toBeUndefined(); // still a manual decision

    // Restock: auto-86 must not re-enable a manual sold-out.
    await asOwner.mutation(api.ingredients.updateStock, {
      ingredientId,
      restaurantId,
      quantityChange: 100,
      adjustmentType: "stock_in",
      referenceType: "manual",
    });
    item = await getDoc(t, itemId);
    expect(item.is_available).toBe(false);

    // Manual re-enable wins.
    await asOwner.mutation(api.menus.updateItem, { restaurantId, id: itemId, isAvailable: true });
    expect((await getDoc(t, itemId)).is_available).toBe(true);
  });

  it("manual adjustments still refuse to go negative", async () => {
    const t = createConvexTest();
    const { restaurantId, ingredientId, asOwner } = await setup(t, { stock: 10 });
    await expect(
      asOwner.mutation(api.ingredients.updateStock, {
        ingredientId,
        restaurantId,
        quantityChange: -20,
        adjustmentType: "waste",
        referenceType: "manual",
      })
    ).rejects.toThrow();
  });
});

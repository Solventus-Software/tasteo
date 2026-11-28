import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { createConvexTest, seedItem, seedRestaurant, type Harness } from "./harness";
import { seedIngredient, seedRecipe } from "./helpers/ordering";
import { asUser } from "./helpers/sessions";

/**
 * Step 9 contract (docs/domain/DOMAIN_SPEC.md section 12): inventory
 * analytics read the daily per-ingredient aggregate, folded asynchronously
 * from StockAdjusted, and every history read is bounded by an index range.
 */

async function drainScheduler(t: Harness, rounds = 4) {
  for (let i = 0; i < rounds; i++) {
    vi.runOnlyPendingTimers();
    await t.finishInProgressScheduledFunctions();
  }
}

async function usageRows(t: Harness, restaurantId: Id<"restaurants">) {
  return t.run(async (ctx) =>
    ctx.db
      .query("inventory_daily_usage")
      .withIndex("by_restaurant_and_day", (q) => q.eq("restaurant_id", restaurantId))
      .collect()
  );
}

describe("daily usage aggregate", () => {
  afterEach(() => vi.useRealTimers());

  it("folds every StockAdjusted into one row per ingredient and day, and analytics read it", async () => {
    vi.useFakeTimers();
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t, { inventory: true });
    const asOwner = asUser(t, owner);
    const ingredientId = await seedIngredient(t, restaurantId, { stock: 1000 });
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    await seedRecipe(t, restaurantId, itemId, [{ ingredientId, quantity: 20 }]);

    await asOwner.mutation(api.ingredients.updateStock, {
      ingredientId,
      restaurantId,
      quantityChange: 100,
      adjustmentType: "stock_in",
      referenceType: "manual",
    });
    await asOwner.mutation(api.ingredients.updateStock, {
      ingredientId,
      restaurantId,
      quantityChange: -10,
      adjustmentType: "waste",
      referenceType: "manual",
    });
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }] });
    await asOwner.mutation(api.orders.update, { id: order!._id, status: "preparing" });

    await drainScheduler(t);

    const rows = await usageRows(t, restaurantId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      ingredient_id: ingredientId,
      received_quantity: 100,
      waste_quantity: 10,
      waste_cost_cents: 10,
      waste_count: 1,
      deducted_quantity: 20,
      adjustment_count: 3,
    });
    expect(rows[0].day).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const turnover = await asOwner.query(api.inventoryAnalytics.getStockTurnover, { restaurantId, days: 7 });
    expect(turnover).toHaveLength(1);
    expect(turnover[0]).toMatchObject({ ingredientId, totalDeducted: 20, totalReceived: 100, totalUsage: 20 });

    const waste = await asOwner.query(api.inventoryAnalytics.getWasteReport, { restaurantId });
    expect(waste).toMatchObject({ totalWasteQuantity: 10, totalWasteCost: 10, wasteIncidents: 1, adjustmentCount: 1 });
    expect(waste.byIngredient).toHaveLength(1);
    expect(waste.byIngredient[0]).toMatchObject({ ingredientId, totalWasteQuantity: 10, totalWasteCost: 10, percentOfTotal: 100 });
    expect(waste.byType).toEqual([{ type: "waste", quantity: 10, value: 10, count: 1 }]);

    const summary = await asOwner.query(api.inventoryAnalytics.getDashboardSummary, { restaurantId });
    expect(summary.recentAdjustments).toBe(3);
  });

  it("rebuild clears and refolds the aggregate from the ledger in steps", async () => {
    vi.useFakeTimers();
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t, { inventory: true });
    const asOwner = asUser(t, owner);
    const a = await seedIngredient(t, restaurantId, { name: "A", stock: 100 });
    const b = await seedIngredient(t, restaurantId, { name: "B", stock: 100 });
    for (const [ingredientId, change, type] of [
      [a, 5, "stock_in"],
      [a, -2, "waste"],
      [b, -3, "waste"],
    ] as const) {
      await asOwner.mutation(api.ingredients.updateStock, {
        ingredientId,
        restaurantId,
        quantityChange: change,
        adjustmentType: type,
        referenceType: "manual",
      });
    }
    await drainScheduler(t);
    const before = (await usageRows(t, restaurantId)).map(({ _id, _creationTime, updated_at, ...rest }) => rest);
    expect(before).toHaveLength(2);

    // Corrupt the aggregate, then rebuild.
    await t.run(async (ctx) => {
      for (const row of await ctx.db.query("inventory_daily_usage").collect()) {
        await ctx.db.patch(row._id, { waste_quantity: 999 });
      }
    });
    const first = await t.mutation(internal.inventoryAnalytics.rebuildDailyUsageInternal, { restaurantId });
    expect(first.done).toBe(false);
    expect(first.next).toMatchObject({ phase: "fold" });
    await drainScheduler(t);

    const after = (await usageRows(t, restaurantId)).map(({ _id, _creationTime, updated_at, ...rest }) => rest);
    expect(after).toHaveLength(2);
    expect(after.sort((x, y) => (x.ingredient_id < y.ingredient_id ? -1 : 1))).toEqual(
      before.sort((x, y) => (x.ingredient_id < y.ingredient_id ? -1 : 1))
    );
  });
});

describe("bounded adjustment history", () => {
  it("pushes date range and type into the index and pages by created_at", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t, { inventory: true });
    const asOwner = asUser(t, owner);
    const ingredientId = await seedIngredient(t, restaurantId, { stock: 100 });
    const day = 24 * 60 * 60 * 1000;
    const now = Date.now();
    const insert = (createdAt: number, type: "waste" | "stock_in", change: number) =>
      t.run(async (ctx) =>
        ctx.db.insert("inventory_adjustments", {
          restaurant_id: restaurantId,
          ingredient_id: ingredientId,
          adjustment_type: type,
          quantity_change: change,
          previous_quantity: 100,
          new_quantity: 100 + change,
          reference_type: "manual",
          created_at: createdAt,
        })
      );
    const oldest = await insert(now - 3 * day, "waste", -1);
    const middle = await insert(now - 2 * day, "stock_in", 5);
    const newest = await insert(now - 1 * day, "waste", -2);

    const onlyWaste = await asOwner.query(api.ingredients.getAllAdjustments, { restaurantId, adjustmentType: "waste" });
    expect(onlyWaste.data.map((r) => r._id)).toEqual([newest, oldest]);

    const window = await asOwner.query(api.ingredients.getAllAdjustments, {
      restaurantId,
      startDate: now - 2.5 * day,
      endDate: now - 1.5 * day,
    });
    expect(window.data.map((r) => r._id)).toEqual([middle]);
    expect(window.pagination.hasMore).toBe(false);

    const page1 = await asOwner.query(api.ingredients.getAllAdjustments, { restaurantId, limit: 2 });
    expect(page1.data.map((r) => r._id)).toEqual([newest, middle]);
    expect(page1.pagination.hasMore).toBe(true);
    const page2 = await asOwner.query(api.ingredients.getAllAdjustments, {
      restaurantId,
      limit: 2,
      cursor: page1.pagination.nextCursor,
    });
    expect(page2.data.map((r) => r._id)).toEqual([oldest]);
    expect(page2.pagination.hasMore).toBe(false);

    const perIngredient = await asOwner.query(api.ingredients.getAdjustmentHistory, { restaurantId, ingredientId, limit: 2 });
    expect(perIngredient.map((r) => r._id)).toEqual([newest, middle]);
  });
});

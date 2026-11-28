/**
 * Seed helpers for the Ordering characterization suite.
 *
 * These only insert documents the production mutations read (ingredients,
 * recipes). They never re-implement production logic.
 */
import type { Id } from "../../../convex/_generated/dataModel";
import type { Harness } from "../harness";

/**
 * Seed an active ingredient with a starting stock level (in its base unit).
 */
export async function seedIngredient(
  t: Harness,
  restaurantId: Id<"restaurants">,
  options: Partial<{ name: string; stock: number; unit: "g" | "kg" | "ml" | "l" | "unit" | "portion" }> = {}
): Promise<Id<"ingredients">> {
  const now = Date.now();
  return t.run(async (ctx) =>
    ctx.db.insert("ingredients", {
      restaurant_id: restaurantId,
      name: options.name ?? "Test Ingredient",
      category: "Test",
      base_unit: options.unit ?? "g",
      current_cost_per_unit: 1,
      current_stock_quantity: options.stock ?? 1000,
      minimum_stock_quantity: 0,
      default_shrinkage_rate: 0,
      is_active: true,
      created_at: now,
      updated_at: now,
    } as never)
  );
}

/**
 * Seed an active recipe for an item with the given ingredient lines.
 * `yieldQuantity` defaults to 1; pass a larger value to exercise the
 * yield-is-ignored behavior of stock deduction.
 */
export async function seedRecipe(
  t: Harness,
  restaurantId: Id<"restaurants">,
  itemId: Id<"items">,
  lines: Array<{ ingredientId: Id<"ingredients">; quantity: number }>,
  options: Partial<{ yieldQuantity: number }> = {}
): Promise<Id<"item_recipes">> {
  const now = Date.now();
  return t.run(async (ctx) => {
    const recipeId = await ctx.db.insert("item_recipes", {
      restaurant_id: restaurantId,
      item_id: itemId,
      name: "Test Recipe",
      yield_quantity: options.yieldQuantity ?? 1,
      yield_unit: "portion",
      base_cost: 0,
      shrinkage_cost: 0,
      total_cost: 0,
      version: 1,
      is_active: true,
      created_at: now,
      updated_at: now,
    } as never);
    let sort = 0;
    for (const line of lines) {
      await ctx.db.insert("item_recipe_items", {
        recipe_id: recipeId,
        ingredient_id: line.ingredientId,
        quantity: line.quantity,
        cost_at_time: 1,
        ingredient_cost: line.quantity,
        shrinkage_cost: 0,
        total_cost: line.quantity,
        sort_order: sort++,
        created_at: now,
        updated_at: now,
      } as never);
    }
    return recipeId;
  });
}

/** All order_items rows for an order. */
export function getOrderItems(t: Harness, orderId: Id<"orders">) {
  return t.run(async (ctx) =>
    ctx.db
      .query("order_items")
      .withIndex("by_order_id", (q) => q.eq("order_id", orderId))
      .collect()
  );
}

/** All order_history rows for an order, oldest first. */
export function getOrderHistory(t: Harness, orderId: Id<"orders">) {
  return t.run(async (ctx) =>
    ctx.db
      .query("order_history")
      .withIndex("by_order_and_changed_at", (q) => q.eq("order_id", orderId))
      .order("asc")
      .collect()
  );
}

/** All inventory_adjustments rows that reference an order. */
export function getAdjustmentsForOrder(t: Harness, orderId: Id<"orders">) {
  return t.run(async (ctx) =>
    ctx.db
      .query("inventory_adjustments")
      .withIndex("by_reference", (q) => q.eq("reference_type", "order").eq("reference_id", orderId))
      .collect()
  );
}

/** Whole-table counts used to pin "nothing was written" facts. */
export async function countTable(
  t: Harness,
  table: "invoices" | "session_payment_transactions" | "inventory_adjustments" | "order_history"
): Promise<number> {
  return t.run(async (ctx) => (await ctx.db.query(table).collect()).length);
}

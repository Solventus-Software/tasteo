/**
 * Seed helpers for register-shift characterization tests.
 *
 * Nothing here re-implements production logic. These helpers only insert
 * fixture documents that the harness does not cover (staff with custom
 * permissions, recipes/ingredients, table sessions) and wrap the real
 * `orders.create` + `orders.processPayment` mutations for standalone sales.
 */
import { api } from "../../../convex/_generated/api";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import { seedUser, type Harness, type SeededUser } from "../harness";

export type Denominations = Doc<"register_reports">["cash_denomination_breakdown"] & {};

/** All-zero denomination breakdown; pass overrides for the notes/coins counted. */
export function denominations(overrides: Partial<Denominations> = {}): Denominations {
  return {
    bill_500: 0,
    bill_200: 0,
    bill_100: 0,
    bill_50: 0,
    bill_20: 0,
    bill_10: 0,
    bill_5: 0,
    coin_2: 0,
    coin_1: 0,
    coin_050: 0,
    coin_020: 0,
    coin_010: 0,
    coin_005: 0,
    coin_002: 0,
    coin_001: 0,
    ...overrides,
  };
}

/**
 * Seed a second user with an active restaurant_staff row whose permissions
 * are ALL true except the keys in `deny`.
 */
export async function seedStaffMember(
  t: Harness,
  restaurantId: Id<"restaurants">,
  deny: string[] = []
): Promise<SeededUser> {
  const user = await seedUser(t, { role: "employee" });
  const now = Date.now();
  const permissions: Record<string, boolean> = {
    dashboard: true,
    register: true,
    orders: true,
    menu: true,
    tables: true,
    analytics: true,
    staff: true,
    settings: true,
    inventory: true,
  };
  for (const key of deny) permissions[key] = false;
  await t.run(async (ctx) => {
    await ctx.db.insert("restaurant_staff", {
      user_id: user.userId,
      restaurant_id: restaurantId,
      role: "employee",
      permissions,
      is_active: true,
      created_at: now,
      updated_at: now,
    } as never);
  });
  return user;
}

/**
 * Seed an ingredient plus an active recipe for `itemId` that consumes
 * `quantityPerUnit` of the ingredient per unit of the item.
 */
export async function seedRecipe(
  t: Harness,
  restaurantId: Id<"restaurants">,
  itemId: Id<"items">,
  options: Partial<{ stock: number; quantityPerUnit: number; costPerUnit: number }> = {}
): Promise<{ ingredientId: Id<"ingredients">; recipeId: Id<"item_recipes"> }> {
  const now = Date.now();
  const stock = options.stock ?? 1000;
  const quantityPerUnit = options.quantityPerUnit ?? 50;
  const costPerUnit = options.costPerUnit ?? 2; // cents per gram
  return t.run(async (ctx) => {
    const ingredientId = await ctx.db.insert("ingredients", {
      restaurant_id: restaurantId,
      name: "Coffee beans",
      category: "Dry goods",
      base_unit: "g",
      current_cost_per_unit: costPerUnit,
      current_stock_quantity: stock,
      minimum_stock_quantity: 0,
      default_shrinkage_rate: 0,
      is_active: true,
      created_at: now,
      updated_at: now,
    } as never);
    const ingredientCost = costPerUnit * quantityPerUnit;
    const recipeId = await ctx.db.insert("item_recipes", {
      restaurant_id: restaurantId,
      item_id: itemId,
      name: "Test recipe",
      yield_quantity: 1,
      yield_unit: "portion",
      base_cost: ingredientCost,
      shrinkage_cost: 0,
      total_cost: ingredientCost,
      version: 1,
      is_active: true,
      created_at: now,
      updated_at: now,
    } as never);
    await ctx.db.insert("item_recipe_items", {
      recipe_id: recipeId,
      ingredient_id: ingredientId,
      quantity: quantityPerUnit,
      cost_at_time: costPerUnit,
      ingredient_cost: ingredientCost,
      shrinkage_cost: 0,
      total_cost: ingredientCost,
      sort_order: 0,
      created_at: now,
      updated_at: now,
    } as never);
    await ctx.db.patch(itemId, { has_recipe: true, calculated_cost: ingredientCost } as never);
    return { ingredientId, recipeId };
  });
}

/**
 * Create a standalone (no table) order with one line of `itemId` via the real
 * `orders.create` mutation and pay it in full via `orders.processPayment`.
 */
export async function createPaidStandaloneOrder(
  asUser: ReturnType<Harness["withIdentity"]>,
  restaurantId: Id<"restaurants">,
  itemId: Id<"items">,
  paymentMethod: "cash" | "card" | "digital",
  options: Partial<{ quantity: number; discountAmount: number }> = {}
): Promise<Id<"orders">> {
  // orders.create returns { order, stockWarnings }, not the id.
  const created = await asUser.mutation(api.orders.create, {
    restaurantId,
    orderType: "takeaway",
    autoAccept: true,
    items: [{ menuItemId: itemId, quantity: options.quantity ?? 1 }],
  });
  const orderId = created.order!._id;
  await asUser.mutation(api.orders.processPayment, {
    orderId,
    paymentMethod,
    amountPaid: 1_000_000, // overpay; change is returned, order is settled in full
    discountAmount: options.discountAmount,
  });
  return orderId;
}

/**
 * Insert an already-priced, unpaid standalone order directly with an explicit
 * `created_at` (bypasses `orders.create`, which always stamps Date.now()).
 */
export async function insertUnpaidOrderAt(
  t: Harness,
  restaurantId: Id<"restaurants">,
  totalCents: number,
  createdAt: number,
  extra: Partial<Doc<"orders">> = {}
): Promise<Id<"orders">> {
  return t.run(async (ctx) =>
    ctx.db.insert("orders", {
      restaurant_id: restaurantId,
      order_type: "takeaway",
      status: "accepted",
      payment_status: "pending",
      subtotal: totalCents,
      tax_amount: 0,
      service_fee: 0,
      discount_amount: 0,
      total_amount: totalCents,
      zone_statuses: [],
      created_at: createdAt,
      updated_at: createdAt,
      ...extra,
    } as never)
  );
}

/** Insert an active table session directly. */
export async function insertActiveSession(
  t: Harness,
  restaurantId: Id<"restaurants">,
  tableId: Id<"restaurant_tables">
): Promise<Id<"table_sessions">> {
  const now = Date.now();
  return t.run(async (ctx) => {
    await ctx.db.patch(tableId, { status: "occupied", updated_at: now } as never);
    return ctx.db.insert("table_sessions", {
      table_id: tableId,
      restaurant_id: restaurantId,
      session_code: "1234",
      status: "active",
      started_at: now,
      last_activity_at: now,
      created_at: now,
      updated_at: now,
    } as never);
  });
}

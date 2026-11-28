/**
 * Auto-86: take menu items off sale when they cannot be made and put them
 * back when they can. Runs as a policy on every stock change fact.
 *
 * Rules (spec 6.3 ItemAvailabilityChanged, 6.5 ItemAutoDisabled):
 * - Gated by `restaurants.inventory_auto_86`.
 * - An item can be made when every ingredient of its active recipe has at
 *   least one portion's worth in stock (recipe quantity / yield). Selling the
 *   last full portion takes the item off sale, before the kitchen is asked for
 *   one it cannot make.
 * - Off sale: only items that are currently available (a manual sold-out is
 *   never overridden). Back on sale: only items this system took off
 *   (`auto_disabled_reason` set), once every ingredient covers a portion again.
 * - Availability writes go through the Menu service, never directly.
 */
import type { Doc, Id } from "../../../_generated/dataModel";
import type { MutationCtx } from "../../../_generated/server";
import { systemActor } from "../events";
import { setItemAvailability } from "../menu/service";
import type { StockChange } from "./stockDeduction";

const ACTOR = systemActor("inventory.auto-86");

async function itemsUsingIngredient(
  ctx: MutationCtx,
  restaurantId: Id<"restaurants">,
  ingredientId: Id<"ingredients">
): Promise<Id<"items">[]> {
  const recipeItems = await ctx.db
    .query("item_recipe_items")
    .withIndex("by_ingredient_id", (q) => q.eq("ingredient_id", ingredientId))
    .collect();
  const recipes = await Promise.all(recipeItems.map((ri) => ctx.db.get(ri.recipe_id)));
  const itemIds = new Set<Id<"items">>();
  for (const recipe of recipes) {
    if (!recipe || !recipe.is_active || recipe.restaurant_id !== restaurantId) continue;
    itemIds.add(recipe.item_id);
  }
  return [...itemIds];
}

/**
 * The first ingredient of the item's active recipe that cannot cover one
 * portion, or null when every ingredient can. Items without a recipe are
 * never auto-86'd.
 */
async function ingredientShortForOnePortion(
  ctx: MutationCtx,
  itemId: Id<"items">
): Promise<Doc<"ingredients"> | null> {
  const recipe = await ctx.db
    .query("item_recipes")
    .withIndex("by_item_and_active", (q) => q.eq("item_id", itemId).eq("is_active", true))
    .unique();
  if (!recipe) return null;
  const portions = recipe.yield_quantity > 0 ? recipe.yield_quantity : 1;
  const recipeItems = await ctx.db
    .query("item_recipe_items")
    .withIndex("by_recipe_id", (q) => q.eq("recipe_id", recipe._id))
    .collect();
  for (const line of recipeItems) {
    const ingredient = await ctx.db.get(line.ingredient_id);
    if (!ingredient) continue;
    const needed = line.quantity / portions;
    // Tolerate float noise from fractional stock (0.1 + 0.2).
    if (ingredient.current_stock_quantity + 1e-9 < needed) return ingredient;
  }
  return null;
}

/**
 * Evaluate a batch of stock changes for one restaurant and apply auto-86.
 * Returns the ids of items disabled and re-enabled (for tests and logs).
 */
export async function evaluateAuto86(
  ctx: MutationCtx,
  restaurantId: Id<"restaurants">,
  changes: StockChange[]
): Promise<{ disabled: Id<"items">[]; enabled: Id<"items">[] }> {
  const disabled: Id<"items">[] = [];
  const enabled: Id<"items">[] = [];
  const moved = changes.filter((change) => change.next !== change.previous);
  if (moved.length === 0) return { disabled, enabled };

  const restaurant = await ctx.db.get(restaurantId);
  if (!restaurant?.inventory_auto_86) return { disabled, enabled };

  const itemIds = new Set<Id<"items">>();
  for (const change of moved) {
    for (const itemId of await itemsUsingIngredient(ctx, restaurantId, change.ingredientId)) itemIds.add(itemId);
  }

  for (const itemId of itemIds) {
    const short = await ingredientShortForOnePortion(ctx, itemId);
    const result = await setItemAvailability(ctx, {
      itemId,
      available: short === null,
      source: "auto86",
      reason: short ? `Out of stock: ${short.name}` : undefined,
      actor: ACTOR,
    });
    if (result.changed) (short ? disabled : enabled).push(itemId);
  }

  return { disabled, enabled };
}

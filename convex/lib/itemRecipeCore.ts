import { computeMargin } from "./domain/menu/margin";
import { ConvexError } from "convex/values";
import { Doc, Id } from "../_generated/dataModel";
import { MutationCtx, QueryCtx } from "../lib/server";

export const DEFAULT_SHRINKAGE_RATE = 0.05;

type ItemRecipe = Doc<"item_recipes">;
type Ingredient = Doc<"ingredients">;

export interface RecipeItemWithIngredient {
  _id: Id<"item_recipe_items">;
  ingredientId: Id<"ingredients">;
  ingredientName: string;
  ingredientUnit: string;
  quantity: number;
  costAtTime: number;
  customShrinkageRate: number | null;
  ingredientCost: number;
  shrinkageCost: number;
  totalCost: number;
  sortOrder: number;
  notes: string | null;
}

export interface RecipeWithItems {
  _id: Id<"item_recipes">;
  restaurantId: Id<"restaurants">;
  itemId: Id<"items">;
  name: string;
  description: string | null;
  yieldQuantity: number;
  yieldUnit: string;
  baseCost: number;
  shrinkageCost: number;
  totalCost: number;
  costPerUnit: number;
  version: number;
  isActive: boolean;
  items: RecipeItemWithIngredient[];
  createdAt: number;
  updatedAt: number;
}

export interface RecipeCostBreakdown {
  itemId: Id<"items">;
  itemName: string;
  itemPrice: number;
  hasRecipe: boolean;
  recipe: {
    _id: Id<"item_recipes">;
    name: string;
    yieldQuantity: number;
    yieldUnit: string;
    baseCost: number;
    shrinkageCost: number;
    totalCost: number;
    costPerUnit: number;
    profitMargin: number;
    ingredients: Array<{
      name: string;
      quantity: number;
      unit: string;
      ingredientCost: number;
      shrinkageCost: number;
      totalCost: number;
      percentOfTotal: number;
    }>;
  } | null;
}

export interface RecipeItemInput {
  ingredientId: Id<"ingredients">;
  quantity: number;
  customShrinkageRate?: number;
  notes?: string;
}

export async function getRecipeWithAccess(
  ctx: QueryCtx | MutationCtx,
  recipeId: Id<"item_recipes">,
  restaurantId: Id<"restaurants">
): Promise<ItemRecipe> {
  const recipe = await ctx.db.get(recipeId);

  if (!recipe || recipe.restaurant_id !== restaurantId) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Recipe not found",
    });
  }

  return recipe;
}

export async function getActiveRecipeForItem(
  ctx: QueryCtx | MutationCtx,
  itemId: Id<"items">
): Promise<ItemRecipe | null> {
  return await ctx.db
    .query("item_recipes")
    .withIndex("by_item_and_active", (q) => q.eq("item_id", itemId).eq("is_active", true))
    .unique();
}

export function calculateRecipeItemCosts(
  ingredient: Ingredient,
  quantity: number,
  customShrinkageRate?: number
): {
  costAtTime: number;
  ingredientCost: number;
  shrinkageCost: number;
  totalCost: number;
} {
  const costAtTime = ingredient.current_cost_per_unit;
  const ingredientCost = Math.round(costAtTime * quantity);
  const shrinkageRate =
    customShrinkageRate ?? ingredient.default_shrinkage_rate ?? DEFAULT_SHRINKAGE_RATE;
  const shrinkageCost = Math.round(ingredientCost * shrinkageRate);
  const totalCost = ingredientCost + shrinkageCost;

  return { costAtTime, ingredientCost, shrinkageCost, totalCost };
}

export async function calculateRecipeTotals(
  ctx: MutationCtx,
  recipeId: Id<"item_recipes">
): Promise<{
  baseCost: number;
  shrinkageCost: number;
  totalCost: number;
}> {
  const items = await ctx.db
    .query("item_recipe_items")
    .withIndex("by_recipe_id", (q) => q.eq("recipe_id", recipeId))
    .collect();

  let baseCost = 0;
  let shrinkageCost = 0;

  for (const item of items) {
    baseCost += item.ingredient_cost;
    shrinkageCost += item.shrinkage_cost;
  }

  return {
    baseCost,
    shrinkageCost,
    totalCost: baseCost + shrinkageCost,
  };
}

export async function recalculateRecipeCosts(
  ctx: MutationCtx,
  recipeId: Id<"item_recipes">
): Promise<{
  baseCost: number;
  shrinkageCost: number;
  totalCost: number;
}> {
  const costs = await calculateRecipeTotals(ctx, recipeId);

  await ctx.db.patch(recipeId, {
    base_cost: costs.baseCost,
    shrinkage_cost: costs.shrinkageCost,
    total_cost: costs.totalCost,
    updated_at: Date.now(),
  });

  return costs;
}

export async function updateRecipeAndItemCosts(
  ctx: MutationCtx,
  recipeId: Id<"item_recipes">
): Promise<void> {
  const recipe = await ctx.db.get(recipeId);
  if (!recipe) {
    return;
  }

  const costs = await calculateRecipeTotals(ctx, recipeId);
  const now = Date.now();

  await ctx.db.patch(recipeId, {
    base_cost: costs.baseCost,
    shrinkage_cost: costs.shrinkageCost,
    total_cost: costs.totalCost,
    updated_at: now,
  });

  const item = await ctx.db.get(recipe.item_id);
  if (!item) {
    return;
  }

  const costPerUnit = Math.round(costs.totalCost / (recipe.yield_quantity > 0 ? recipe.yield_quantity : 1));
  // Margin on the net price (spec 8): the item's VAT rate, else the restaurant default.
  const restaurant = await ctx.db.get(item.restaurant_id);
  const vatRate = item.vat_rate ?? restaurant?.default_vat_rate ?? 10;
  const { marginPercent } = computeMargin({ priceCents: item.price, costCents: costPerUnit, vatRate });

  await ctx.db.patch(recipe.item_id, {
    calculated_cost: costPerUnit,
    cost_margin: marginPercent,
    updated_at: now,
  });
}

/**
 * Recompute an item's stored cost and margin from its active recipe. Used when
 * the price or VAT rate changes without any recipe edit.
 */
export async function recomputeItemMargin(ctx: MutationCtx, itemId: Id<"items">): Promise<void> {
  const recipe = await getActiveRecipeForItem(ctx, itemId);
  if (recipe) {
    await updateRecipeAndItemCosts(ctx, recipe._id);
  }
}

/** Refresh every recipe line using an ingredient at its current cost, then the recipes and items. */
export async function recalculateItemRecipesForIngredient(
  ctx: MutationCtx,
  ingredient: Ingredient
): Promise<{ updatedRecipeCount: number }> {
  const recipeItems = await ctx.db
    .query("item_recipe_items")
    .withIndex("by_ingredient_id", (q) => q.eq("ingredient_id", ingredient._id))
    .collect();
  const now = Date.now();
  const recipeIds = new Set<Id<"item_recipes">>();
  for (const recipeItem of recipeItems) {
    const costs = calculateRecipeItemCosts(ingredient, recipeItem.quantity, recipeItem.custom_shrinkage_rate ?? undefined);
    await ctx.db.patch(recipeItem._id, {
      cost_at_time: costs.costAtTime,
      ingredient_cost: costs.ingredientCost,
      shrinkage_cost: costs.shrinkageCost,
      total_cost: costs.totalCost,
      updated_at: now,
    });
    recipeIds.add(recipeItem.recipe_id);
  }
  for (const recipeId of recipeIds) {
    const recipe = await ctx.db.get(recipeId);
    if (!recipe) continue;
    await ctx.db.patch(recipeId, { version: recipe.version + 1, updated_at: now });
    await updateRecipeAndItemCosts(ctx, recipeId);
  }
  return { updatedRecipeCount: recipeIds.size };
}

export async function transformRecipeToResponse(
  ctx: QueryCtx,
  recipe: ItemRecipe
): Promise<RecipeWithItems> {
  const recipeItems = await ctx.db
    .query("item_recipe_items")
    .withIndex("by_recipe_id", (q) => q.eq("recipe_id", recipe._id))
    .collect();

  recipeItems.sort((a, b) => a.sort_order - b.sort_order);

  const itemsWithIngredients: RecipeItemWithIngredient[] = [];

  for (const item of recipeItems) {
    const ingredient = await ctx.db.get(item.ingredient_id);
    if (!ingredient) {
      continue;
    }

    itemsWithIngredients.push({
      _id: item._id,
      ingredientId: item.ingredient_id,
      ingredientName: ingredient.name,
      ingredientUnit: ingredient.base_unit,
      quantity: item.quantity,
      costAtTime: item.cost_at_time,
      customShrinkageRate: item.custom_shrinkage_rate ?? null,
      ingredientCost: item.ingredient_cost,
      shrinkageCost: item.shrinkage_cost,
      totalCost: item.total_cost,
      sortOrder: item.sort_order,
      notes: item.notes ?? null,
    });
  }

  const costPerUnit = Math.round(recipe.total_cost / recipe.yield_quantity);

  return {
    _id: recipe._id,
    restaurantId: recipe.restaurant_id,
    itemId: recipe.item_id,
    name: recipe.name,
    description: recipe.description ?? null,
    yieldQuantity: recipe.yield_quantity,
    yieldUnit: recipe.yield_unit,
    baseCost: recipe.base_cost,
    shrinkageCost: recipe.shrinkage_cost,
    totalCost: recipe.total_cost,
    costPerUnit,
    version: recipe.version,
    isActive: recipe.is_active,
    items: itemsWithIngredients,
    createdAt: recipe.created_at,
    updatedAt: recipe.updated_at,
  };
}

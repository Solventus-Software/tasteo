/**
 * Convex Option Recipes Queries and Mutations
 *
 * This module provides all option recipe (escandallo de opciones) operations for the Tasteo inventory system.
 * Part of Phase 4 of the inventory management feature.
 *
 * Option recipes define how selecting an option modifies the ingredient requirements:
 * - ADD: Adds additional ingredients (e.g., extra cheese adds 30g mozzarella)
 * - REPLACE: Swaps one ingredient for another (e.g., oat milk replaces regular milk)
 * - REMOVE: Removes an ingredient from the base recipe (e.g., no onions)
 *
 * Cost Calculation Rules:
 * - ADD: Adds the ingredient cost to the option's cost
 * - REPLACE: Adds replacement ingredient cost, subtracts replaced ingredient cost
 * - REMOVE: No cost impact (cost already accounted for in base recipe)
 *
 * Features:
 * - CRUD operations for option recipe items
 * - Operation types: add, replace, remove
 * - Automatic cost calculations with shrinkage
 * - Updates to option.has_recipe and option.calculated_cost
 * - Copy recipe between options
 *
 * Security:
 * - All operations require authentication
 * - Access control enforced via requirePermission for mutations (inventory permission)
 * - Multi-tenant isolation via restaurant_id
 */

import { query, mutation } from "./lib/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { requirePermission, requireFeature } from "./lib/permissions";
import { optionOperationValidator } from "./schema";
import { Id, Doc } from "./_generated/dataModel";
import { QueryCtx, MutationCtx } from "./lib/server";
import {
  getByItemOptionIdHandler,
  getOptionsWithoutRecipesHandler,
} from "./lib/optionRecipeQueryHandlers";

// =============================================================================
// Constants
// =============================================================================

/**
 * Default shrinkage rate if ingredient doesn't have one (5%)
 */
const DEFAULT_SHRINKAGE_RATE = 0.05;

// =============================================================================
// Helper Types
// =============================================================================

type Ingredient = Doc<"ingredients">;
type ItemOption = Doc<"item_options">;

/**
 * Operation types for option recipes
 */
type OptionOperation = "add" | "replace" | "remove";

/**
 * Option recipe item with full ingredient details
 */
export interface OptionRecipeItemWithIngredient {
  _id: Id<"option_recipe_items">;
  operation: OptionOperation;
  ingredientId: Id<"ingredients">;
  ingredientName: string;
  ingredientUnit: string;
  replacesIngredientId: Id<"ingredients"> | null;
  replacesIngredientName: string | null;
  quantity: number;
  costAtTime: number;
  customShrinkageRate: number | null;
  ingredientCost: number;
  shrinkageCost: number;
  totalCost: number;
  sortOrder: number;
  notes: string | null;
}

/**
 * Full option recipe response
 */
export interface OptionRecipeResponse {
  itemOptionId: Id<"item_options">;
  optionName: string;
  priceAdjustment: number;
  hasRecipe: boolean;
  totalCost: number;
  margin: number;
  marginPercent: number;
  items: OptionRecipeItemWithIngredient[];
}

/**
 * Cost breakdown for display
 */
export interface OptionCostBreakdown {
  itemOptionId: Id<"item_options">;
  optionName: string;
  priceAdjustment: number;
  hasRecipe: boolean;
  baseCost: number; // Sum of ADD operations
  replacementCostDelta: number; // Sum of REPLACE cost deltas
  totalCost: number;
  margin: number;
  marginPercent: number;
  ingredients: Array<{
    operation: OptionOperation;
    ingredientName: string;
    replacesIngredientName: string | null;
    quantity: number;
    unit: string;
    ingredientCost: number;
    shrinkageCost: number;
    totalCost: number;
    percentOfTotal: number;
  }>;
}

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Get the restaurant_id for an item_option by traversing option_group → item/category → restaurant
 */
async function getRestaurantIdForOption(
  ctx: QueryCtx | MutationCtx,
  optionId: Id<"item_options">
): Promise<Id<"restaurants"> | null> {
  const option = await ctx.db.get(optionId);
  if (!option) return null;

  const optionGroup = await ctx.db.get(option.option_group_id);
  if (!optionGroup) return null;

  // If option group has restaurant_id directly (category-level groups)
  if (optionGroup.restaurant_id) {
    return optionGroup.restaurant_id;
  }

  // Otherwise get it through the item
  if (optionGroup.item_id) {
    const item = await ctx.db.get(optionGroup.item_id);
    if (item) {
      return item.restaurant_id;
    }
  }

  // If we have a category_id, get restaurant through category
  if (optionGroup.category_id) {
    const category = await ctx.db.get(optionGroup.category_id);
    if (category) {
      return category.restaurant_id;
    }
  }

  return null;
}

/**
 * Verify option exists and belongs to the restaurant.
 */
export async function getOptionWithAccess(
  ctx: QueryCtx | MutationCtx,
  optionId: Id<"item_options">,
  restaurantId: Id<"restaurants">
): Promise<ItemOption> {
  const option = await ctx.db.get(optionId);

  if (!option) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Option not found",
    });
  }

  const optionRestaurantId = await getRestaurantIdForOption(ctx, optionId);
  if (optionRestaurantId !== restaurantId) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Option not found",
    });
  }

  return option;
}

/**
 * Calculate costs for an option recipe item based on ingredient and quantity.
 */
export function calculateOptionRecipeItemCosts(
  ingredient: Ingredient,
  quantity: number,
  customShrinkageRate?: number
): {
  costAtTime: number;
  ingredientCost: number;
  shrinkageCost: number;
  totalCost: number;
} {
  // Cost at time captures the current ingredient cost
  const costAtTime = ingredient.current_cost_per_unit;

  // Cost is cost_per_unit * quantity
  const ingredientCost = Math.round(costAtTime * quantity);

  // Use custom shrinkage rate if provided, otherwise use ingredient default or system default
  const shrinkageRate = customShrinkageRate ?? ingredient.default_shrinkage_rate ?? DEFAULT_SHRINKAGE_RATE;

  // Shrinkage cost is ingredient cost * shrinkage rate
  const shrinkageCost = Math.round(ingredientCost * shrinkageRate);

  // Total is ingredient cost + shrinkage
  const totalCost = ingredientCost + shrinkageCost;

  return { costAtTime, ingredientCost, shrinkageCost, totalCost };
}

/**
 * Calculate total option cost from recipe items.
 *
 * Cost rules by operation:
 * - ADD: Adds full cost to the option
 * - REPLACE: Net cost is (new ingredient cost - replaced ingredient cost)
 *   For REPLACE, we only store the replacement ingredient's cost in the record,
 *   but we need to calculate the delta when determining option cost
 * - REMOVE: No cost (removing an ingredient doesn't cost extra)
 */
export async function calculateOptionTotalCost(
  ctx: QueryCtx | MutationCtx,
  itemOptionId: Id<"item_options">
): Promise<number> {
  const recipeItems = await ctx.db
    .query("option_recipe_items")
    .withIndex("by_item_option_id", (q) => q.eq("item_option_id", itemOptionId))
    .collect();

  let totalCost = 0;

  for (const item of recipeItems) {
    switch (item.operation) {
      case "add":
        // ADD: Full cost of added ingredient
        totalCost += item.total_cost;
        break;
      case "replace":
        // REPLACE: Cost delta = replacement cost - original ingredient cost
        // The total_cost already contains the replacement ingredient cost
        // We need to subtract what the replaced ingredient would have cost
        if (item.replaces_ingredient_id) {
          const replacedIngredient = await ctx.db.get(item.replaces_ingredient_id);
          if (replacedIngredient) {
            // Saved: what the base recipe would have used, not the replacement's
            // quantity (200 g of tofu may replace 150 g of chicken).
            const base = await baseRecipeLine(ctx, itemOptionId, item.replaces_ingredient_id);
            const quantity = base?.quantity ?? item.quantity;
            const shrinkage =
              base?.shrinkage ?? replacedIngredient.default_shrinkage_rate ?? DEFAULT_SHRINKAGE_RATE;
            const ingredientCost = Math.round(replacedIngredient.current_cost_per_unit * quantity);
            totalCost += item.total_cost - (ingredientCost + Math.round(ingredientCost * shrinkage));
          }
        } else {
          // No replaced ingredient specified, just add the cost
          totalCost += item.total_cost;
        }
        break;
      case "remove":
        // REMOVE: No cost impact (the ingredient is removed from base recipe)
        break;
    }
  }

  // Negative when the replacement is cheaper: the option then saves money.
  return totalCost;
}

/**
 * Per-serving quantity of an ingredient in the base recipe of the option's
 * item. Shared category options have no single item, so there is no answer.
 */
async function baseRecipeLine(
  ctx: QueryCtx | MutationCtx,
  itemOptionId: Id<"item_options">,
  ingredientId: Id<"ingredients">
): Promise<{ quantity: number; shrinkage?: number } | null> {
  const option = await ctx.db.get(itemOptionId);
  const group = option ? await ctx.db.get(option.option_group_id) : null;
  if (!group?.item_id) return null;
  const recipe = await ctx.db
    .query("item_recipes")
    .withIndex("by_item_and_active", (q) => q.eq("item_id", group.item_id!).eq("is_active", true))
    .unique();
  if (!recipe) return null;
  const line = await ctx.db
    .query("item_recipe_items")
    .withIndex("by_ingredient_id", (q) => q.eq("ingredient_id", ingredientId))
    .filter((q) => q.eq(q.field("recipe_id"), recipe._id))
    .first();
  if (!line) return null;
  const servings = recipe.yield_quantity > 0 ? recipe.yield_quantity : 1;
  return { quantity: line.quantity / servings, shrinkage: line.custom_shrinkage_rate };
}

/**
 * Update option's has_recipe and calculated_cost fields.
 */
export async function updateOptionRecipeStatus(
  ctx: MutationCtx,
  itemOptionId: Id<"item_options">
): Promise<void> {
  const recipeItems = await ctx.db
    .query("option_recipe_items")
    .withIndex("by_item_option_id", (q) => q.eq("item_option_id", itemOptionId))
    .collect();

  const hasRecipe = recipeItems.length > 0;
  const calculatedCost = hasRecipe ? await calculateOptionTotalCost(ctx, itemOptionId) : undefined;

  await ctx.db.patch(itemOptionId, {
    has_recipe: hasRecipe || undefined,
    calculated_cost: calculatedCost,
    updated_at: Date.now(),
  });
}

/**
 * Transform recipe items to response format with ingredient details.
 */
export async function transformRecipeItemsToResponse(
  ctx: QueryCtx,
  itemOptionId: Id<"item_options">
): Promise<OptionRecipeItemWithIngredient[]> {
  const recipeItems = await ctx.db
    .query("option_recipe_items")
    .withIndex("by_item_option_id", (q) => q.eq("item_option_id", itemOptionId))
    .collect();

  // Sort by sort_order
  recipeItems.sort((a, b) => a.sort_order - b.sort_order);

  const result: OptionRecipeItemWithIngredient[] = [];

  for (const item of recipeItems) {
    const ingredient = await ctx.db.get(item.ingredient_id);
    if (!ingredient) continue;

    let replacesIngredientName: string | null = null;
    if (item.replaces_ingredient_id) {
      const replacedIngredient = await ctx.db.get(item.replaces_ingredient_id);
      replacesIngredientName = replacedIngredient?.name ?? null;
    }

    result.push({
      _id: item._id,
      operation: item.operation as OptionOperation,
      ingredientId: item.ingredient_id,
      ingredientName: ingredient.name,
      ingredientUnit: ingredient.base_unit,
      replacesIngredientId: item.replaces_ingredient_id ?? null,
      replacesIngredientName,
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

  return result;
}

// =============================================================================
// QUERIES
// =============================================================================

/**
 * Get all recipe items for an option with full ingredient details.
 *
 * @param itemOptionId - The item option ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns The option recipe with items or null if no recipe exists
 */
export const getByItemOptionId = query({
  args: {
    itemOptionId: v.id("item_options"),
    restaurantId: v.id("restaurants"),
  },
  handler: getByItemOptionIdHandler,
});

/**
 * Get cost breakdown for an option including all recipe details.
 *
 * @param itemOptionId - The item option ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Cost breakdown including margin analysis
 */
export const getOptionCost = query({
  args: {
    itemOptionId: v.id("item_options"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args): Promise<OptionCostBreakdown> => {
    await requireFeature(ctx, args.restaurantId, "inventory");

    const option = await getOptionWithAccess(ctx, args.itemOptionId, args.restaurantId);

    const recipeItems = await ctx.db
      .query("option_recipe_items")
      .withIndex("by_item_option_id", (q) => q.eq("item_option_id", args.itemOptionId))
      .collect();

    let baseCost = 0; // Sum of ADD operations
    let replacementCostDelta = 0; // Sum of REPLACE cost deltas
    const ingredients: OptionCostBreakdown["ingredients"] = [];

    for (const recipeItem of recipeItems) {
      const ingredient = await ctx.db.get(recipeItem.ingredient_id);
      if (!ingredient) continue;

      let replacesIngredientName: string | null = null;

      switch (recipeItem.operation) {
        case "add":
          baseCost += recipeItem.total_cost;
          break;
        case "replace":
          if (recipeItem.replaces_ingredient_id) {
            const replacedIngredient = await ctx.db.get(recipeItem.replaces_ingredient_id);
            if (replacedIngredient) {
              replacesIngredientName = replacedIngredient.name;
              const replacedShrinkageRate = recipeItem.custom_shrinkage_rate ?? replacedIngredient.default_shrinkage_rate ?? DEFAULT_SHRINKAGE_RATE;
              const replacedIngredientCost = Math.round(replacedIngredient.current_cost_per_unit * recipeItem.quantity);
              const replacedShrinkageCost = Math.round(replacedIngredientCost * replacedShrinkageRate);
              const replacedTotalCost = replacedIngredientCost + replacedShrinkageCost;
              const delta = recipeItem.total_cost - replacedTotalCost;
              replacementCostDelta += delta;
            }
          } else {
            baseCost += recipeItem.total_cost;
          }
          break;
        case "remove":
          // No cost impact
          break;
      }

      ingredients.push({
        operation: recipeItem.operation as OptionOperation,
        ingredientName: ingredient.name,
        replacesIngredientName,
        quantity: recipeItem.quantity,
        unit: ingredient.base_unit,
        ingredientCost: recipeItem.ingredient_cost,
        shrinkageCost: recipeItem.shrinkage_cost,
        totalCost: recipeItem.total_cost,
        percentOfTotal: 0, // Will be calculated after we know total
      });
    }

    const totalCost = Math.max(0, baseCost + replacementCostDelta);

    // Calculate percentOfTotal for each ingredient
    for (const ing of ingredients) {
      if (totalCost > 0 && ing.operation !== "remove") {
        // For ADD: use totalCost directly
        // For REPLACE: we'd need to track the delta, but for simplicity show the raw cost
        ing.percentOfTotal = Math.round((ing.totalCost / totalCost) * 10000) / 100;
      }
    }

    const priceAdjustment = option.price_adjustment;
    const margin = priceAdjustment - totalCost;
    const marginPercent = priceAdjustment > 0 ? (margin / priceAdjustment) * 100 : 0;

    return {
      itemOptionId: args.itemOptionId,
      optionName: option.name,
      priceAdjustment,
      hasRecipe: recipeItems.length > 0,
      baseCost,
      replacementCostDelta,
      totalCost,
      margin,
      marginPercent: Math.round(marginPercent * 100) / 100,
      ingredients,
    };
  },
});

/**
 * Get all options that don't have recipes for a restaurant.
 *
 * @param restaurantId - The restaurant ID
 * @returns Array of options without recipes
 */
export const getOptionsWithoutRecipes = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: getOptionsWithoutRecipesHandler,
});

// =============================================================================
// MUTATIONS
// =============================================================================

/**
 * Add an ingredient to an option recipe.
 *
 * @param itemOptionId - The item option ID
 * @param restaurantId - The restaurant ID (for access control)
 * @param operation - Operation type: 'add', 'replace', or 'remove'
 * @param ingredientId - The ingredient to add/use as replacement
 * @param replacesIngredientId - For 'replace' operation: the ingredient being replaced
 * @param quantity - Amount in ingredient's base unit (0 for 'remove' operations)
 * @param customShrinkageRate - Optional override for ingredient's shrinkage rate
 * @param notes - Optional preparation notes
 * @returns The created recipe item
 */
export const addIngredient = mutation({
  args: {
    itemOptionId: v.id("item_options"),
    restaurantId: v.id("restaurants"),
    operation: optionOperationValidator,
    ingredientId: v.id("ingredients"),
    replacesIngredientId: v.optional(v.id("ingredients")),
    quantity: v.number(),
    customShrinkageRate: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");

    // Verify option exists and belongs to restaurant
    await getOptionWithAccess(ctx, args.itemOptionId, args.restaurantId);

    // Verify ingredient exists and belongs to restaurant
    const ingredient = await ctx.db.get(args.ingredientId);
    if (!ingredient || ingredient.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Ingredient not found",
      });
    }

    if (!ingredient.is_active) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Cannot add inactive ingredient to recipe",
      });
    }

    // Validate operation-specific requirements
    if (args.operation === "replace") {
      if (!args.replacesIngredientId) {
        throw new ConvexError({
          code: "BAD_REQUEST",
          message: "Replace operation requires replacesIngredientId",
        });
      }
      // Verify replaced ingredient exists
      const replacedIngredient = await ctx.db.get(args.replacesIngredientId);
      if (!replacedIngredient || replacedIngredient.restaurant_id !== args.restaurantId) {
        throw new ConvexError({
          code: "NOT_FOUND",
          message: "Replaced ingredient not found",
        });
      }
    }

    // Validate quantity
    if (args.operation !== "remove" && args.quantity <= 0) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Quantity must be greater than 0 for add/replace operations",
      });
    }

    // For remove operation, quantity should be 0
    const quantity = args.operation === "remove" ? 0 : args.quantity;

    const now = Date.now();

    // Get max sort order
    const existingItems = await ctx.db
      .query("option_recipe_items")
      .withIndex("by_item_option_id", (q) => q.eq("item_option_id", args.itemOptionId))
      .collect();
    const maxSortOrder = Math.max(0, ...existingItems.map((i) => i.sort_order));

    // Calculate costs (will be 0 for remove operations)
    const costs = calculateOptionRecipeItemCosts(ingredient, quantity, args.customShrinkageRate);

    // Create recipe item
    const recipeItemId = await ctx.db.insert("option_recipe_items", {
      restaurant_id: args.restaurantId,
      item_option_id: args.itemOptionId,
      operation: args.operation,
      ingredient_id: args.ingredientId,
      replaces_ingredient_id: args.replacesIngredientId,
      quantity,
      cost_at_time: costs.costAtTime,
      custom_shrinkage_rate: args.customShrinkageRate,
      ingredient_cost: costs.ingredientCost,
      shrinkage_cost: costs.shrinkageCost,
      total_cost: costs.totalCost,
      sort_order: maxSortOrder + 1,
      notes: args.notes,
      created_at: now,
      updated_at: now,
    });

    // Update option's has_recipe and calculated_cost
    await updateOptionRecipeStatus(ctx, args.itemOptionId);

    return await ctx.db.get(recipeItemId);
  },
});

/**
 * Update an ingredient in an option recipe.
 *
 * @param recipeItemId - The recipe item ID
 * @param restaurantId - The restaurant ID (for access control)
 * @param operation - Optional new operation type
 * @param ingredientId - Optional new ingredient
 * @param replacesIngredientId - Optional new replaced ingredient (for replace operation)
 * @param quantity - Optional new quantity
 * @param customShrinkageRate - Optional new shrinkage rate
 * @param notes - Optional new notes
 * @returns The updated recipe item
 */
export const updateIngredient = mutation({
  args: {
    recipeItemId: v.id("option_recipe_items"),
    restaurantId: v.id("restaurants"),
    operation: v.optional(optionOperationValidator),
    ingredientId: v.optional(v.id("ingredients")),
    replacesIngredientId: v.optional(v.id("ingredients")),
    quantity: v.optional(v.number()),
    customShrinkageRate: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");

    // Get the recipe item
    const recipeItem = await ctx.db.get(args.recipeItemId);
    if (!recipeItem || recipeItem.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Recipe item not found",
      });
    }

    const now = Date.now();
    const newOperation = args.operation ?? recipeItem.operation;
    const newIngredientId = args.ingredientId ?? recipeItem.ingredient_id;

    // For remove operation, quantity is always 0
    let newQuantity = args.quantity ?? recipeItem.quantity;
    if (newOperation === "remove") {
      newQuantity = 0;
    }

    // Validate quantity for add/replace
    if (newOperation !== "remove" && newQuantity <= 0) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Quantity must be greater than 0 for add/replace operations",
      });
    }

    // Validate replace operation
    const newReplacesIngredientId = args.replacesIngredientId !== undefined
      ? args.replacesIngredientId
      : recipeItem.replaces_ingredient_id;

    if (newOperation === "replace" && !newReplacesIngredientId) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Replace operation requires replacesIngredientId",
      });
    }

    // Verify ingredient if changed
    if (args.ingredientId) {
      const ingredient = await ctx.db.get(args.ingredientId);
      if (!ingredient || ingredient.restaurant_id !== args.restaurantId) {
        throw new ConvexError({
          code: "NOT_FOUND",
          message: "Ingredient not found",
        });
      }
      if (!ingredient.is_active) {
        throw new ConvexError({
          code: "BAD_REQUEST",
          message: "Cannot use inactive ingredient in recipe",
        });
      }
    }

    // Verify replaced ingredient if changed
    if (args.replacesIngredientId) {
      const replacedIngredient = await ctx.db.get(args.replacesIngredientId);
      if (!replacedIngredient || replacedIngredient.restaurant_id !== args.restaurantId) {
        throw new ConvexError({
          code: "NOT_FOUND",
          message: "Replaced ingredient not found",
        });
      }
    }

    // Get ingredient for cost calculation
    const ingredient = await ctx.db.get(newIngredientId);
    if (!ingredient) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Ingredient not found",
      });
    }

    const newShrinkageRate = args.customShrinkageRate !== undefined
      ? args.customShrinkageRate
      : recipeItem.custom_shrinkage_rate;

    // Recalculate costs
    const costs = calculateOptionRecipeItemCosts(ingredient, newQuantity, newShrinkageRate ?? undefined);

    // Build update object
    const updateData: Record<string, unknown> = {
      operation: newOperation,
      ingredient_id: newIngredientId,
      replaces_ingredient_id: newOperation === "replace" ? newReplacesIngredientId : undefined,
      quantity: newQuantity,
      cost_at_time: costs.costAtTime,
      custom_shrinkage_rate: newShrinkageRate,
      ingredient_cost: costs.ingredientCost,
      shrinkage_cost: costs.shrinkageCost,
      total_cost: costs.totalCost,
      updated_at: now,
    };

    if (args.notes !== undefined) {
      updateData.notes = args.notes;
    }

    await ctx.db.patch(args.recipeItemId, updateData);

    // Update option's calculated_cost
    await updateOptionRecipeStatus(ctx, recipeItem.item_option_id);

    return await ctx.db.get(args.recipeItemId);
  },
});

/**
 * Remove an ingredient from an option recipe.
 *
 * @param recipeItemId - The recipe item ID to remove
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Success indicator
 */
export const removeIngredient = mutation({
  args: {
    recipeItemId: v.id("option_recipe_items"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");

    // Get the recipe item
    const recipeItem = await ctx.db.get(args.recipeItemId);
    if (!recipeItem || recipeItem.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Recipe item not found",
      });
    }

    const itemOptionId = recipeItem.item_option_id;

    // Delete the recipe item
    await ctx.db.delete(args.recipeItemId);

    // Update option's has_recipe and calculated_cost
    await updateOptionRecipeStatus(ctx, itemOptionId);

    return { success: true };
  },
});

/**
 * Recalculate costs for all recipe items of an option using current ingredient prices.
 *
 * This mutation should be called when ingredient costs change to update
 * all option recipes that use those ingredients.
 *
 * @param itemOptionId - The item option ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns The updated recipe items
 */
export const recalculateCosts = mutation({
  args: {
    itemOptionId: v.id("item_options"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");

    await getOptionWithAccess(ctx, args.itemOptionId, args.restaurantId);

    const now = Date.now();

    // Get all recipe items
    const recipeItems = await ctx.db
      .query("option_recipe_items")
      .withIndex("by_item_option_id", (q) => q.eq("item_option_id", args.itemOptionId))
      .collect();

    // Recalculate each item's costs with current ingredient prices
    for (const recipeItem of recipeItems) {
      const ingredient = await ctx.db.get(recipeItem.ingredient_id);
      if (ingredient) {
        const costs = calculateOptionRecipeItemCosts(
          ingredient,
          recipeItem.quantity,
          recipeItem.custom_shrinkage_rate ?? undefined
        );

        await ctx.db.patch(recipeItem._id, {
          cost_at_time: costs.costAtTime,
          ingredient_cost: costs.ingredientCost,
          shrinkage_cost: costs.shrinkageCost,
          total_cost: costs.totalCost,
          updated_at: now,
        });
      }
    }

    // Update option's calculated_cost
    await updateOptionRecipeStatus(ctx, args.itemOptionId);

    return await transformRecipeItemsToResponse(ctx, args.itemOptionId);
  },
});

/**
 * Recalculate costs for all option recipes that use a specific ingredient.
 *
 * This is called when an ingredient's cost changes.
 *
 * @param ingredientId - The ingredient whose cost changed
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Number of options updated
 */
/** Refresh every option recipe line using an ingredient at its current cost. */
export async function recalculateOptionRecipesForIngredient(
  ctx: MutationCtx,
  ingredient: Doc<"ingredients">
): Promise<{ updatedOptionCount: number }> {
  const recipeItems = await ctx.db
    .query("option_recipe_items")
    .withIndex("by_ingredient_id", (q) => q.eq("ingredient_id", ingredient._id))
    .collect();
  const now = Date.now();
  const updatedOptionIds = new Set<Id<"item_options">>();
  for (const recipeItem of recipeItems) {
    if (recipeItem.restaurant_id !== ingredient.restaurant_id) continue;
    const costs = calculateOptionRecipeItemCosts(ingredient, recipeItem.quantity, recipeItem.custom_shrinkage_rate ?? undefined);
    await ctx.db.patch(recipeItem._id, {
      cost_at_time: costs.costAtTime,
      ingredient_cost: costs.ingredientCost,
      shrinkage_cost: costs.shrinkageCost,
      total_cost: costs.totalCost,
      updated_at: now,
    });
    updatedOptionIds.add(recipeItem.item_option_id);
  }
  for (const optionId of updatedOptionIds) {
    await updateOptionRecipeStatus(ctx, optionId);
  }
  return { updatedOptionCount: updatedOptionIds.size };
}

export const recalculateCostsForIngredient = mutation({
  args: {
    ingredientId: v.id("ingredients"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");
    const ingredient = await ctx.db.get(args.ingredientId);
    if (!ingredient || ingredient.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Ingredient not found",
      });
    }
    return recalculateOptionRecipesForIngredient(ctx, ingredient);
  },
});

/**
 * Copy recipe from one option to another.
 *
 * @param sourceOptionId - The option to copy from
 * @param targetOptionId - The option to copy to
 * @param restaurantId - The restaurant ID (for access control)
 * @returns The new recipe items
 */
export const copyRecipeToOption = mutation({
  args: {
    sourceOptionId: v.id("item_options"),
    targetOptionId: v.id("item_options"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");

    // Verify both options exist and belong to restaurant
    await getOptionWithAccess(ctx, args.sourceOptionId, args.restaurantId);
    await getOptionWithAccess(ctx, args.targetOptionId, args.restaurantId);

    // Get source recipe items
    const sourceItems = await ctx.db
      .query("option_recipe_items")
      .withIndex("by_item_option_id", (q) => q.eq("item_option_id", args.sourceOptionId))
      .collect();

    if (sourceItems.length === 0) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Source option has no recipe to copy",
      });
    }

    // Check if target already has recipe items
    const existingTargetItems = await ctx.db
      .query("option_recipe_items")
      .withIndex("by_item_option_id", (q) => q.eq("item_option_id", args.targetOptionId))
      .collect();

    if (existingTargetItems.length > 0) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "Target option already has recipe items. Delete them first.",
      });
    }

    const now = Date.now();

    // Copy each recipe item
    for (const sourceItem of sourceItems) {
      // Recalculate costs with current ingredient prices
      const ingredient = await ctx.db.get(sourceItem.ingredient_id);
      if (!ingredient) continue;

      const costs = calculateOptionRecipeItemCosts(
        ingredient,
        sourceItem.quantity,
        sourceItem.custom_shrinkage_rate ?? undefined
      );

      await ctx.db.insert("option_recipe_items", {
        restaurant_id: args.restaurantId,
        item_option_id: args.targetOptionId,
        operation: sourceItem.operation,
        ingredient_id: sourceItem.ingredient_id,
        replaces_ingredient_id: sourceItem.replaces_ingredient_id,
        quantity: sourceItem.quantity,
        cost_at_time: costs.costAtTime,
        custom_shrinkage_rate: sourceItem.custom_shrinkage_rate,
        ingredient_cost: costs.ingredientCost,
        shrinkage_cost: costs.shrinkageCost,
        total_cost: costs.totalCost,
        sort_order: sourceItem.sort_order,
        notes: sourceItem.notes,
        created_at: now,
        updated_at: now,
      });
    }

    // Update target option's has_recipe and calculated_cost
    await updateOptionRecipeStatus(ctx, args.targetOptionId);

    return await transformRecipeItemsToResponse(ctx, args.targetOptionId);
  },
});

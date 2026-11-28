/**
 * Convex Item Recipes Queries and Mutations
 *
 * This module provides all recipe (escandallo) operations for the Tasteo inventory system.
 * Part of Phase 2 of the inventory management feature.
 *
 * Features:
 * - CRUD operations for item recipes
 * - Ingredient management within recipes
 * - Automatic cost calculations with shrinkage
 * - Updates to item.has_recipe and item.calculated_cost
 * - Cost breakdown and margin analysis
 *
 * Security:
 * - All operations require authentication
 * - Access control enforced via requirePermission for mutations (inventory permission)
 * - Multi-tenant isolation via restaurant_id
 */

import { query, mutation } from "./lib/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { requireFeature } from "./lib/permissions";
import { recipeYieldUnitValidator } from "./schema";
import {
  DEFAULT_SHRINKAGE_RATE,
  getActiveRecipeForItem,
  getRecipeWithAccess,
  transformRecipeToResponse,
} from "./lib/itemRecipeCore";
import type {
  RecipeCostBreakdown,
  RecipeWithItems,
} from "./lib/itemRecipeCore";
import {
  addRecipeIngredientHandler,
  createRecipeHandler,
  deleteRecipeHandler,
  reactivateRecipeHandler,
  recalculateCostsForIngredientHandler,
  recalculateRecipeCostsHandler,
  removeRecipeIngredientHandler,
  reorderRecipeIngredientsHandler,
  updateRecipeHandler,
  updateRecipeIngredientHandler,
  updateRecipeIngredientQuantityHandler,
} from "./lib/itemRecipeMutationHandlers";

export type {
  RecipeCostBreakdown,
  RecipeItemWithIngredient,
  RecipeWithItems,
} from "./lib/itemRecipeCore";

// =============================================================================
// QUERIES
// =============================================================================

/**
 * Get the active recipe for an item with all recipe items and ingredient details.
 *
 * @param itemId - The menu item ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns The recipe with items or null if no active recipe exists
 */
export const getByItemId = query({
  args: {
    itemId: v.id("items"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args): Promise<RecipeWithItems | null> => {
    await requireFeature(ctx, args.restaurantId, "inventory");

    // Verify item belongs to restaurant
    const item = await ctx.db.get(args.itemId);
    if (!item || item.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Item not found",
      });
    }

    // Get active recipe for item
    const recipe = await getActiveRecipeForItem(ctx, args.itemId);
    if (!recipe) {
      return null;
    }

    return transformRecipeToResponse(ctx, recipe);
  },
});

/**
 * Get a recipe by its ID with all items and ingredient details.
 *
 * @param recipeId - The recipe ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns The recipe with items
 */
export const getById = query({
  args: {
    recipeId: v.id("item_recipes"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args): Promise<RecipeWithItems> => {
    await requireFeature(ctx, args.restaurantId, "inventory");

    const recipe = await getRecipeWithAccess(ctx, args.recipeId, args.restaurantId);
    return transformRecipeToResponse(ctx, recipe);
  },
});

/**
 * Get cost breakdown for an item including recipe details.
 *
 * @param itemId - The menu item ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Cost breakdown including profit margin
 */
export const getRecipeCost = query({
  args: {
    itemId: v.id("items"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args): Promise<RecipeCostBreakdown> => {
    await requireFeature(ctx, args.restaurantId, "inventory");

    // Get item
    const item = await ctx.db.get(args.itemId);
    if (!item || item.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Item not found",
      });
    }

    // Base response
    const response: RecipeCostBreakdown = {
      itemId: item._id,
      itemName: item.name,
      itemPrice: item.price,
      hasRecipe: item.has_recipe ?? false,
      recipe: null,
    };

    // Get active recipe
    const recipe = await getActiveRecipeForItem(ctx, args.itemId);
    if (!recipe) {
      return response;
    }

    // Get recipe items with ingredients
    const recipeItems = await ctx.db
      .query("item_recipe_items")
      .withIndex("by_recipe_id", (q) => q.eq("recipe_id", recipe._id))
      .collect();

    const ingredients: RecipeCostBreakdown["recipe"] extends infer R
      ? R extends { ingredients: infer I }
        ? I
        : never
      : never = [];

    for (const recipeItem of recipeItems) {
      const ingredient = await ctx.db.get(recipeItem.ingredient_id);
      if (ingredient) {
        ingredients.push({
          name: ingredient.name,
          quantity: recipeItem.quantity,
          unit: ingredient.base_unit,
          ingredientCost: recipeItem.ingredient_cost,
          shrinkageCost: recipeItem.shrinkage_cost,
          totalCost: recipeItem.total_cost,
          percentOfTotal:
            recipe.total_cost > 0
              ? Math.round((recipeItem.total_cost / recipe.total_cost) * 10000) / 100
              : 0,
        });
      }
    }

    // Sort by cost contribution (highest first)
    ingredients.sort((a, b) => b.totalCost - a.totalCost);

    const costPerUnit = Math.round(recipe.total_cost / recipe.yield_quantity);
    const profitMargin =
      item.price > 0 ? ((item.price - costPerUnit) / item.price) * 100 : 0;

    response.recipe = {
      _id: recipe._id,
      name: recipe.name,
      yieldQuantity: recipe.yield_quantity,
      yieldUnit: recipe.yield_unit,
      baseCost: recipe.base_cost,
      shrinkageCost: recipe.shrinkage_cost,
      totalCost: recipe.total_cost,
      costPerUnit,
      profitMargin: Math.round(profitMargin * 100) / 100,
      ingredients,
    };

    return response;
  },
});

/**
 * Get cost breakdown for an item's recipe (alternative format).
 *
 * Returns detailed cost information including per-unit cost and margin analysis.
 *
 * @param itemId - The item ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Cost breakdown with ingredients, totals, and per-unit calculations
 */
export const getCostBreakdown = query({
  args: {
    itemId: v.id("items"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "inventory");

    // Get the item for price comparison
    const item = await ctx.db.get(args.itemId);
    if (!item || item.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Item not found",
      });
    }

    // Get the active recipe
    const recipe = await ctx.db
      .query("item_recipes")
      .withIndex("by_item_and_active", (q) =>
        q.eq("item_id", args.itemId).eq("is_active", true)
      )
      .first();

    if (!recipe || recipe.restaurant_id !== args.restaurantId) {
      return null;
    }

    // Get recipe items with ingredient details
    const recipeItems = await ctx.db
      .query("item_recipe_items")
      .withIndex("by_recipe_id", (q) => q.eq("recipe_id", recipe._id))
      .collect();

    // Fetch ingredient details and calculate breakdown
    const ingredientBreakdown = await Promise.all(
      recipeItems.map(async (recipeItem) => {
        const ingredient = await ctx.db.get(recipeItem.ingredient_id);
        return {
          ingredientId: recipeItem.ingredient_id,
          ingredientName: ingredient?.name ?? "Unknown",
          unit: ingredient?.base_unit ?? "unit",
          quantity: recipeItem.quantity,
          costPerUnit: recipeItem.cost_at_time,
          ingredientCost: recipeItem.ingredient_cost,
          shrinkageRate:
            recipeItem.custom_shrinkage_rate ??
            ingredient?.default_shrinkage_rate ??
            DEFAULT_SHRINKAGE_RATE,
          shrinkageCost: recipeItem.shrinkage_cost,
          totalCost: recipeItem.total_cost,
        };
      })
    );

    // Sort by sort_order
    ingredientBreakdown.sort((a, b) => {
      const itemA = recipeItems.find((i) => i.ingredient_id === a.ingredientId);
      const itemB = recipeItems.find((i) => i.ingredient_id === b.ingredientId);
      return (itemA?.sort_order ?? 0) - (itemB?.sort_order ?? 0);
    });

    // Calculate per-unit cost (recipe yields multiple portions)
    const costPerUnit = recipe.yield_quantity > 0
      ? Math.round(recipe.total_cost / recipe.yield_quantity)
      : recipe.total_cost;

    // Calculate margin if item has a price
    const itemPrice = item.price ?? 0;
    const margin = itemPrice > 0 ? itemPrice - costPerUnit : 0;
    const marginPercent = itemPrice > 0 ? (margin / itemPrice) * 100 : 0;

    return {
      recipeId: recipe._id,
      recipeName: recipe.name,
      yieldQuantity: recipe.yield_quantity,
      yieldUnit: recipe.yield_unit,
      baseCost: recipe.base_cost,
      shrinkageCost: recipe.shrinkage_cost,
      totalCost: recipe.total_cost,
      costPerUnit,
      itemPrice,
      margin,
      marginPercent: Math.round(marginPercent * 100) / 100,
      ingredients: ingredientBreakdown,
    };
  },
});

/**
 * Get all menu items that don't have recipes.
 *
 * @param restaurantId - The restaurant ID
 * @returns Array of items without recipes
 */
export const getItemsWithoutRecipes = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "inventory");

    // Get all active items for the restaurant
    const items = await ctx.db
      .query("items")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();

    // Filter to items without recipes
    const itemsWithoutRecipes = items.filter(
      (item) => !item.has_recipe && item.is_available
    );

    // Sort by name
    itemsWithoutRecipes.sort((a, b) => a.name.localeCompare(b.name));

    return itemsWithoutRecipes.map((item) => ({
      _id: item._id,
      name: item.name,
      price: item.price,
      categoryId: item.category_id,
    }));
  },
});

/**
 * Get all recipes for a restaurant.
 *
 * @param restaurantId - The restaurant ID
 * @param activeOnly - If true, only returns active recipes
 * @returns Array of recipes with basic info
 */
export const getAll = query({
  args: {
    restaurantId: v.id("restaurants"),
    activeOnly: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "inventory");

    const recipes = await ctx.db
      .query("item_recipes")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();

    let filtered = recipes;
    if (args.activeOnly) {
      filtered = recipes.filter((r) => r.is_active);
    }

    // Enrich with item names
    const enriched = [];
    for (const recipe of filtered) {
      const item = await ctx.db.get(recipe.item_id);
      enriched.push({
        _id: recipe._id,
        name: recipe.name,
        itemId: recipe.item_id,
        itemName: item?.name ?? "Unknown",
        itemPrice: item?.price ?? 0,
        totalCost: recipe.total_cost,
        costPerUnit: Math.round(recipe.total_cost / recipe.yield_quantity),
        yieldQuantity: recipe.yield_quantity,
        yieldUnit: recipe.yield_unit,
        isActive: recipe.is_active,
        version: recipe.version,
        updatedAt: recipe.updated_at,
      });
    }

    // Sort by item name
    enriched.sort((a, b) => a.itemName.localeCompare(b.itemName));

    return enriched;
  },
});

// =============================================================================
// MUTATIONS
// =============================================================================

/**
 * Create a new recipe for an item with ingredients.
 *
 * Creates the recipe and all recipe items, calculates costs,
 * and updates the item's has_recipe and calculated_cost fields.
 *
 * @param restaurantId - The restaurant ID
 * @param itemId - The menu item to create recipe for
 * @param name - Recipe name
 * @param items - Array of ingredient items with quantities
 * @param description - Optional preparation notes
 * @param yieldQuantity - Number of servings produced (default: 1)
 * @param yieldUnit - Unit type for yield (default: "portion")
 * @returns The created recipe with items
 */
export const create = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    itemId: v.id("items"),
    name: v.string(),
    description: v.optional(v.string()),
    yieldQuantity: v.optional(v.number()),
    yieldUnit: v.optional(recipeYieldUnitValidator),
    items: v.optional(v.array(
      v.object({
        ingredientId: v.id("ingredients"),
        quantity: v.number(),
        customShrinkageRate: v.optional(v.number()),
        notes: v.optional(v.string()),
      })
    )),
  },
  handler: async (ctx, args) => createRecipeHandler(ctx, args),
});

/**
 * Update a recipe's basic information.
 *
 * Updates name, description, yield quantity/unit, and increments version.
 *
 * @param recipeId - The recipe ID
 * @param restaurantId - The restaurant ID (for access control)
 * @param name - Optional new name
 * @param description - Optional new description
 * @param yieldQuantity - Optional new yield quantity
 * @param yieldUnit - Optional new yield unit
 * @returns The updated recipe
 */
export const update = mutation({
  args: {
    recipeId: v.id("item_recipes"),
    restaurantId: v.id("restaurants"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    yieldQuantity: v.optional(v.number()),
    yieldUnit: v.optional(recipeYieldUnitValidator),
  },
  handler: async (ctx, args) => updateRecipeHandler(ctx, args),
});

/**
 * Add an ingredient to a recipe.
 *
 * @param recipeId - The recipe ID
 * @param restaurantId - The restaurant ID (for access control)
 * @param ingredientId - The ingredient to add
 * @param quantity - Amount in ingredient's base unit
 * @param customShrinkageRate - Optional override for ingredient's shrinkage rate
 * @param notes - Optional preparation notes
 * @returns The updated recipe
 */
export const addIngredient = mutation({
  args: {
    recipeId: v.id("item_recipes"),
    restaurantId: v.id("restaurants"),
    ingredientId: v.id("ingredients"),
    quantity: v.number(),
    customShrinkageRate: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => addRecipeIngredientHandler(ctx, args),
});

/**
 * Remove an ingredient from a recipe.
 *
 * @param recipeId - The recipe ID
 * @param restaurantId - The restaurant ID (for access control)
 * @param recipeItemId - The recipe item to remove
 * @returns The updated recipe
 */
export const removeIngredient = mutation({
  args: {
    recipeId: v.id("item_recipes"),
    restaurantId: v.id("restaurants"),
    recipeItemId: v.id("item_recipe_items"),
  },
  handler: async (ctx, args) => removeRecipeIngredientHandler(ctx, args),
});

/**
 * Update an ingredient's quantity in a recipe (with recipeId parameter).
 *
 * @param recipeId - The recipe ID
 * @param restaurantId - The restaurant ID (for access control)
 * @param recipeItemId - The recipe item to update
 * @param quantity - New quantity
 * @param customShrinkageRate - Optional new shrinkage rate
 * @param notes - Optional new notes
 * @returns The updated recipe
 */
export const updateIngredientQuantity = mutation({
  args: {
    recipeId: v.id("item_recipes"),
    restaurantId: v.id("restaurants"),
    recipeItemId: v.id("item_recipe_items"),
    quantity: v.optional(v.number()),
    customShrinkageRate: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) =>
    updateRecipeIngredientQuantityHandler(ctx, args),
});

/**
 * Update an ingredient in a recipe (without recipeId parameter).
 *
 * @param recipeItemId - The recipe item ID
 * @param restaurantId - The restaurant ID (for access control)
 * @param quantity - Optional new quantity
 * @param customShrinkageRate - Optional new shrinkage rate
 * @param notes - Optional new notes
 * @returns The updated recipe item
 */
export const updateIngredient = mutation({
  args: {
    recipeItemId: v.id("item_recipe_items"),
    restaurantId: v.id("restaurants"),
    quantity: v.optional(v.number()),
    customShrinkageRate: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => updateRecipeIngredientHandler(ctx, args),
});

/**
 * Recalculate all costs for a recipe using current ingredient prices.
 *
 * This mutation should be called when ingredient costs change to update
 * all recipes that use those ingredients.
 *
 * @param recipeId - The recipe ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns The updated recipe
 */
export const recalculateCosts = mutation({
  args: {
    recipeId: v.id("item_recipes"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => recalculateRecipeCostsHandler(ctx, args),
});

/**
 * Recalculate costs for all recipes that use a specific ingredient.
 *
 * This is called when an ingredient's cost changes.
 *
 * @param ingredientId - The ingredient whose cost changed
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Number of recipes updated
 */
export const recalculateCostsForIngredient = mutation({
  args: {
    ingredientId: v.id("ingredients"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => recalculateCostsForIngredientHandler(ctx, args),
});

/**
 * Soft delete a recipe (sets is_active = false).
 *
 * Also updates the item's has_recipe and calculated_cost fields.
 *
 * @param recipeId - The recipe ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Success indicator
 */
export const deleteRecipe = mutation({
  args: {
    recipeId: v.id("item_recipes"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => deleteRecipeHandler(ctx, args),
});

/**
 * Reactivate a soft-deleted recipe.
 *
 * @param recipeId - The recipe ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns The reactivated recipe
 */
export const reactivate = mutation({
  args: {
    recipeId: v.id("item_recipes"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => reactivateRecipeHandler(ctx, args),
});

/**
 * Reorder ingredients in a recipe.
 *
 * @param recipeId - The recipe ID
 * @param restaurantId - The restaurant ID (for access control)
 * @param itemIds - Array of recipe item IDs in new order
 * @returns The updated recipe
 */
export const reorderIngredients = mutation({
  args: {
    recipeId: v.id("item_recipes"),
    restaurantId: v.id("restaurants"),
    itemIds: v.array(v.id("item_recipe_items")),
  },
  handler: async (ctx, args) => reorderRecipeIngredientsHandler(ctx, args),
});

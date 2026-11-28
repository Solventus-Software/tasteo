import { ConvexError } from "convex/values";
import { Doc, Id } from "../_generated/dataModel";
import { MutationCtx } from "../lib/server";
import { requirePermission } from "./permissions";
import {
  calculateRecipeItemCosts,
  getActiveRecipeForItem,
  getRecipeWithAccess,
  transformRecipeToResponse,
  updateRecipeAndItemCosts,
  recalculateItemRecipesForIngredient,
} from "./itemRecipeCore";

const DEFAULT_YIELD_QUANTITY = 1;
const DEFAULT_YIELD_UNIT = "portion" as const;
const INITIAL_VERSION = 1;

type Ingredient = Doc<"ingredients">;
type RecipeYieldUnit = Doc<"item_recipes">["yield_unit"];

export async function createRecipeHandler(
  ctx: MutationCtx,
  args: {
    restaurantId: Id<"restaurants">;
    itemId: Id<"items">;
    name: string;
    description?: string;
    yieldQuantity?: number;
    yieldUnit?: RecipeYieldUnit;
    items?: Array<{
      ingredientId: Id<"ingredients">;
      quantity: number;
      customShrinkageRate?: number;
      notes?: string;
    }>;
  }
) {
  await requirePermission(ctx, args.restaurantId, "inventory");

  const item = await ctx.db.get(args.itemId);
  if (!item || item.restaurant_id !== args.restaurantId) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Item not found",
    });
  }

  const existingRecipe = await getActiveRecipeForItem(ctx, args.itemId);
  if (existingRecipe) {
    throw new ConvexError({
      code: "CONFLICT",
      message:
        "Item already has an active recipe. Deactivate it first or update the existing recipe.",
    });
  }

  const recipeItems = args.items ?? [];
  const seenIngredients = new Set<string>();
  for (const recipeItem of recipeItems) {
    if (seenIngredients.has(recipeItem.ingredientId)) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "An ingredient can appear only once in a recipe",
      });
    }
    seenIngredients.add(recipeItem.ingredientId);
  }

  const ingredientMap = new Map<string, Ingredient>();
  for (const recipeItem of recipeItems) {
    const ingredient = await ctx.db.get(recipeItem.ingredientId);
    if (!ingredient || ingredient.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: `Ingredient not found: ${recipeItem.ingredientId}`,
      });
    }
    if (!ingredient.is_active) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: `Ingredient is inactive: ${ingredient.name}`,
      });
    }
    ingredientMap.set(recipeItem.ingredientId, ingredient);
  }

  for (const recipeItem of recipeItems) {
    if (recipeItem.quantity <= 0) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Ingredient quantity must be greater than 0",
      });
    }
  }

  const now = Date.now();
  const yieldQuantity = args.yieldQuantity ?? DEFAULT_YIELD_QUANTITY;
  const yieldUnit = args.yieldUnit ?? DEFAULT_YIELD_UNIT;

  if (yieldQuantity <= 0) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Yield quantity must be greater than 0",
    });
  }

  const recipeId = await ctx.db.insert("item_recipes", {
    restaurant_id: args.restaurantId,
    item_id: args.itemId,
    name: args.name,
    description: args.description,
    yield_quantity: yieldQuantity,
    yield_unit: yieldUnit,
    base_cost: 0,
    shrinkage_cost: 0,
    total_cost: 0,
    version: INITIAL_VERSION,
    is_active: true,
    created_at: now,
    updated_at: now,
  });

  let sortOrder = 0;
  for (const recipeItem of recipeItems) {
    const ingredient = ingredientMap.get(recipeItem.ingredientId);
    if (!ingredient) {
      continue;
    }

    const costs = calculateRecipeItemCosts(
      ingredient,
      recipeItem.quantity,
      recipeItem.customShrinkageRate
    );

    await ctx.db.insert("item_recipe_items", {
      recipe_id: recipeId,
      ingredient_id: recipeItem.ingredientId,
      quantity: recipeItem.quantity,
      cost_at_time: costs.costAtTime,
      custom_shrinkage_rate: recipeItem.customShrinkageRate,
      ingredient_cost: costs.ingredientCost,
      shrinkage_cost: costs.shrinkageCost,
      total_cost: costs.totalCost,
      sort_order: sortOrder++,
      notes: recipeItem.notes,
      created_at: now,
      updated_at: now,
    });
  }

  await updateRecipeAndItemCosts(ctx, recipeId);

  await ctx.db.patch(args.itemId, {
    has_recipe: true,
    updated_at: now,
  });

  const recipe = await ctx.db.get(recipeId);
  if (!recipe) {
    throw new ConvexError({
      code: "INTERNAL_ERROR",
      message: "Failed to create recipe",
    });
  }

  return transformRecipeToResponse(ctx, recipe);
}

export async function updateRecipeHandler(
  ctx: MutationCtx,
  args: {
    recipeId: Id<"item_recipes">;
    restaurantId: Id<"restaurants">;
    name?: string;
    description?: string;
    yieldQuantity?: number;
    yieldUnit?: RecipeYieldUnit;
  }
) {
  await requirePermission(ctx, args.restaurantId, "inventory");

  const recipe = await getRecipeWithAccess(ctx, args.recipeId, args.restaurantId);
  const now = Date.now();

  const updateData: Record<string, unknown> = {
    updated_at: now,
    version: recipe.version + 1,
  };

  if (args.name !== undefined) {
    updateData.name = args.name;
  }
  if (args.description !== undefined) {
    updateData.description = args.description;
  }
  if (args.yieldQuantity !== undefined) {
    if (args.yieldQuantity <= 0) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Yield quantity must be greater than 0",
      });
    }
    updateData.yield_quantity = args.yieldQuantity;
  }
  if (args.yieldUnit !== undefined) {
    updateData.yield_unit = args.yieldUnit;
  }

  await ctx.db.patch(args.recipeId, updateData);

  if (args.yieldQuantity !== undefined) {
    await updateRecipeAndItemCosts(ctx, args.recipeId);
  }

  const updated = await ctx.db.get(args.recipeId);
  if (!updated) {
    throw new ConvexError({
      code: "INTERNAL_ERROR",
      message: "Failed to update recipe",
    });
  }

  return transformRecipeToResponse(ctx, updated);
}

export async function addRecipeIngredientHandler(
  ctx: MutationCtx,
  args: {
    recipeId: Id<"item_recipes">;
    restaurantId: Id<"restaurants">;
    ingredientId: Id<"ingredients">;
    quantity: number;
    customShrinkageRate?: number;
    notes?: string;
  }
) {
  await requirePermission(ctx, args.restaurantId, "inventory");

  const recipe = await getRecipeWithAccess(ctx, args.recipeId, args.restaurantId);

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

  const existingItem = await ctx.db
    .query("item_recipe_items")
    .withIndex("by_recipe_id", (q) => q.eq("recipe_id", args.recipeId))
    .filter((q) => q.eq(q.field("ingredient_id"), args.ingredientId))
    .unique();

  if (existingItem) {
    throw new ConvexError({
      code: "CONFLICT",
      message: "Ingredient is already in this recipe. Use updateIngredientQuantity instead.",
    });
  }

  if (args.quantity <= 0) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Quantity must be greater than 0",
    });
  }

  const now = Date.now();

  const existingItems = await ctx.db
    .query("item_recipe_items")
    .withIndex("by_recipe_id", (q) => q.eq("recipe_id", args.recipeId))
    .collect();
  const maxSortOrder = Math.max(0, ...existingItems.map((i) => i.sort_order));

  const costs = calculateRecipeItemCosts(
    ingredient,
    args.quantity,
    args.customShrinkageRate
  );

  await ctx.db.insert("item_recipe_items", {
    recipe_id: args.recipeId,
    ingredient_id: args.ingredientId,
    quantity: args.quantity,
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

  await ctx.db.patch(args.recipeId, {
    version: recipe.version + 1,
    updated_at: now,
  });
  await updateRecipeAndItemCosts(ctx, args.recipeId);

  const updated = await ctx.db.get(args.recipeId);
  if (!updated) {
    throw new ConvexError({
      code: "INTERNAL_ERROR",
      message: "Failed to update recipe",
    });
  }

  return transformRecipeToResponse(ctx, updated);
}

export async function removeRecipeIngredientHandler(
  ctx: MutationCtx,
  args: {
    recipeId: Id<"item_recipes">;
    restaurantId: Id<"restaurants">;
    recipeItemId: Id<"item_recipe_items">;
  }
) {
  await requirePermission(ctx, args.restaurantId, "inventory");

  const recipe = await getRecipeWithAccess(ctx, args.recipeId, args.restaurantId);

  const recipeItem = await ctx.db.get(args.recipeItemId);
  if (!recipeItem || recipeItem.recipe_id !== args.recipeId) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Recipe item not found",
    });
  }

  const now = Date.now();

  await ctx.db.delete(args.recipeItemId);

  await ctx.db.patch(args.recipeId, {
    version: recipe.version + 1,
    updated_at: now,
  });

  await updateRecipeAndItemCosts(ctx, args.recipeId);

  const updated = await ctx.db.get(args.recipeId);
  if (!updated) {
    throw new ConvexError({
      code: "INTERNAL_ERROR",
      message: "Failed to update recipe",
    });
  }

  return transformRecipeToResponse(ctx, updated);
}

export async function updateRecipeIngredientQuantityHandler(
  ctx: MutationCtx,
  args: {
    recipeId: Id<"item_recipes">;
    restaurantId: Id<"restaurants">;
    recipeItemId: Id<"item_recipe_items">;
    quantity?: number;
    customShrinkageRate?: number;
    notes?: string;
  }
) {
  await requirePermission(ctx, args.restaurantId, "inventory");

  const recipe = await getRecipeWithAccess(ctx, args.recipeId, args.restaurantId);

  const recipeItem = await ctx.db.get(args.recipeItemId);
  if (!recipeItem || recipeItem.recipe_id !== args.recipeId) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Recipe item not found",
    });
  }

  const newQuantity = args.quantity ?? recipeItem.quantity;
  if (newQuantity <= 0) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Quantity must be greater than 0",
    });
  }

  const now = Date.now();

  const ingredient = await ctx.db.get(recipeItem.ingredient_id);
  if (!ingredient) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Ingredient not found",
    });
  }

  const newShrinkageRate =
    args.customShrinkageRate !== undefined
      ? args.customShrinkageRate
      : recipeItem.custom_shrinkage_rate;

  const costs = calculateRecipeItemCosts(
    ingredient,
    newQuantity,
    newShrinkageRate ?? undefined
  );

  const updateData: Record<string, unknown> = {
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

  await ctx.db.patch(args.recipeId, {
    version: recipe.version + 1,
    updated_at: now,
  });

  await updateRecipeAndItemCosts(ctx, args.recipeId);

  const updated = await ctx.db.get(args.recipeId);
  if (!updated) {
    throw new ConvexError({
      code: "INTERNAL_ERROR",
      message: "Failed to update recipe",
    });
  }

  return transformRecipeToResponse(ctx, updated);
}

export async function updateRecipeIngredientHandler(
  ctx: MutationCtx,
  args: {
    recipeItemId: Id<"item_recipe_items">;
    restaurantId: Id<"restaurants">;
    quantity?: number;
    customShrinkageRate?: number;
    notes?: string;
  }
) {
  await requirePermission(ctx, args.restaurantId, "inventory");

  const recipeItem = await ctx.db.get(args.recipeItemId);
  if (!recipeItem) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Recipe item not found",
    });
  }

  const recipe = await ctx.db.get(recipeItem.recipe_id);
  if (!recipe || recipe.restaurant_id !== args.restaurantId) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Recipe item not found",
    });
  }

  if (args.quantity !== undefined && args.quantity <= 0) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Quantity must be greater than 0",
    });
  }

  const ingredient = await ctx.db.get(recipeItem.ingredient_id);
  if (!ingredient) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Ingredient not found",
    });
  }

  const now = Date.now();

  const updateData: Record<string, unknown> = {
    updated_at: now,
  };

  if (args.notes !== undefined) {
    updateData.notes = args.notes;
  }

  const newQuantity = args.quantity ?? recipeItem.quantity;
  const newShrinkageRate =
    args.customShrinkageRate !== undefined
      ? args.customShrinkageRate
      : recipeItem.custom_shrinkage_rate;

  if (args.quantity !== undefined || args.customShrinkageRate !== undefined) {
    const costs = calculateRecipeItemCosts(
      ingredient,
      newQuantity,
      newShrinkageRate ?? undefined
    );

    updateData.quantity = newQuantity;
    updateData.custom_shrinkage_rate = newShrinkageRate;
    updateData.cost_at_time = costs.costAtTime;
    updateData.ingredient_cost = costs.ingredientCost;
    updateData.shrinkage_cost = costs.shrinkageCost;
    updateData.total_cost = costs.totalCost;
  }

  await ctx.db.patch(args.recipeItemId, updateData);

  // Recipe totals AND the item's cost/margin (was recipe only), with a version bump.
  await ctx.db.patch(recipeItem.recipe_id, { version: recipe.version + 1, updated_at: now });
  await updateRecipeAndItemCosts(ctx, recipeItem.recipe_id);

  return await ctx.db.get(args.recipeItemId);
}

export async function recalculateRecipeCostsHandler(
  ctx: MutationCtx,
  args: {
    recipeId: Id<"item_recipes">;
    restaurantId: Id<"restaurants">;
  }
) {
  await requirePermission(ctx, args.restaurantId, "inventory");

  const recipe = await getRecipeWithAccess(ctx, args.recipeId, args.restaurantId);
  const now = Date.now();

  const recipeItems = await ctx.db
    .query("item_recipe_items")
    .withIndex("by_recipe_id", (q) => q.eq("recipe_id", args.recipeId))
    .collect();

  for (const recipeItem of recipeItems) {
    const ingredient = await ctx.db.get(recipeItem.ingredient_id);
    if (!ingredient) {
      continue;
    }

    const costs = calculateRecipeItemCosts(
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

  await ctx.db.patch(args.recipeId, {
    version: recipe.version + 1,
    updated_at: now,
  });

  await updateRecipeAndItemCosts(ctx, args.recipeId);

  const updated = await ctx.db.get(args.recipeId);
  if (!updated) {
    throw new ConvexError({
      code: "INTERNAL_ERROR",
      message: "Failed to update recipe",
    });
  }

  return transformRecipeToResponse(ctx, updated);
}

export async function recalculateCostsForIngredientHandler(
  ctx: MutationCtx,
  args: {
    ingredientId: Id<"ingredients">;
    restaurantId: Id<"restaurants">;
  }
) {
  await requirePermission(ctx, args.restaurantId, "inventory");
  const ingredient = await ctx.db.get(args.ingredientId);
  if (!ingredient || ingredient.restaurant_id !== args.restaurantId) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Ingredient not found",
    });
  }
  return recalculateItemRecipesForIngredient(ctx, ingredient);
}

export async function deleteRecipeHandler(
  ctx: MutationCtx,
  args: {
    recipeId: Id<"item_recipes">;
    restaurantId: Id<"restaurants">;
  }
) {
  await requirePermission(ctx, args.restaurantId, "inventory");

  const recipe = await getRecipeWithAccess(ctx, args.recipeId, args.restaurantId);
  const now = Date.now();

  await ctx.db.patch(args.recipeId, {
    is_active: false,
    updated_at: now,
  });

  await ctx.db.patch(recipe.item_id, {
    has_recipe: false,
    calculated_cost: undefined,
    cost_margin: undefined,
    updated_at: now,
  });

  return { success: true };
}

export async function reactivateRecipeHandler(
  ctx: MutationCtx,
  args: {
    recipeId: Id<"item_recipes">;
    restaurantId: Id<"restaurants">;
  }
) {
  await requirePermission(ctx, args.restaurantId, "inventory");

  const recipe = await ctx.db.get(args.recipeId);
  if (!recipe || recipe.restaurant_id !== args.restaurantId) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Recipe not found",
    });
  }

  if (recipe.is_active) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Recipe is already active",
    });
  }

  const existingActive = await getActiveRecipeForItem(ctx, recipe.item_id);
  if (existingActive) {
    throw new ConvexError({
      code: "CONFLICT",
      message: "Item already has an active recipe. Deactivate it first.",
    });
  }

  const now = Date.now();

  await ctx.db.patch(args.recipeId, {
    is_active: true,
    updated_at: now,
  });

  await ctx.db.patch(recipe.item_id, {
    has_recipe: true,
    updated_at: now,
  });

  await updateRecipeAndItemCosts(ctx, args.recipeId);

  const updated = await ctx.db.get(args.recipeId);
  if (!updated) {
    throw new ConvexError({
      code: "INTERNAL_ERROR",
      message: "Failed to reactivate recipe",
    });
  }

  return transformRecipeToResponse(ctx, updated);
}

export async function reorderRecipeIngredientsHandler(
  ctx: MutationCtx,
  args: {
    recipeId: Id<"item_recipes">;
    restaurantId: Id<"restaurants">;
    itemIds: Id<"item_recipe_items">[];
  }
) {
  await requirePermission(ctx, args.restaurantId, "inventory");

  await getRecipeWithAccess(ctx, args.recipeId, args.restaurantId);

  const now = Date.now();

  for (let i = 0; i < args.itemIds.length; i++) {
    const item = await ctx.db.get(args.itemIds[i]);
    if (item && item.recipe_id === args.recipeId) {
      await ctx.db.patch(args.itemIds[i], {
        sort_order: i,
        updated_at: now,
      });
    }
  }

  const updated = await ctx.db.get(args.recipeId);
  if (!updated) {
    throw new ConvexError({
      code: "INTERNAL_ERROR",
      message: "Failed to reorder ingredients",
    });
  }

  return transformRecipeToResponse(ctx, updated);
}

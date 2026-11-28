
import { Id } from "../_generated/dataModel";
import { MutationCtx, QueryCtx } from "../lib/server";
import { requireFeature } from "./permissions";

export type CartItemStockShortage = {
  ingredientId: Id<"ingredients">;
  ingredientName: string;
  required: number;
  available: number;
  shortage: number;
  unit: string;
};

export type CartStockValidationResult = {
  hasShortage: boolean;
  shortages: CartItemStockShortage[];
  itemName: string;
};






async function calculateItemIngredientRequirements(
  ctx: Pick<QueryCtx | MutationCtx, "db">,
  itemId: Id<"items">,
  quantity: number,
  selectedOptions: Array<{ optionId: Id<"item_options">; quantity: number }>,
  addRequired: (ingredientId: string, qty: number) => void
): Promise<void> {
  const removedIngredients = new Set<string>();
  const replacedIngredients = new Set<string>();

  for (const selectedOption of selectedOptions) {
    const optionRecipeItems = await ctx.db
      .query("option_recipe_items")
      .withIndex("by_item_option_id", (q) => q.eq("item_option_id", selectedOption.optionId))
      .collect();

    for (const optionRecipeItem of optionRecipeItems) {
      const totalQuantity = optionRecipeItem.quantity * selectedOption.quantity * quantity;

      switch (optionRecipeItem.operation) {
        case "add":
          addRequired(optionRecipeItem.ingredient_id, totalQuantity);
          break;
        case "replace":
          if (optionRecipeItem.replaces_ingredient_id) {
            replacedIngredients.add(optionRecipeItem.replaces_ingredient_id);
          }
          addRequired(optionRecipeItem.ingredient_id, totalQuantity);
          break;
        case "remove":
          removedIngredients.add(optionRecipeItem.ingredient_id);
          break;
      }
    }
  }

  const recipe = await ctx.db
    .query("item_recipes")
    .withIndex("by_item_and_active", (q) => q.eq("item_id", itemId).eq("is_active", true))
    .unique();

  if (!recipe) {
    return;
  }

  const recipeItems = await ctx.db
    .query("item_recipe_items")
    .withIndex("by_recipe_id", (q) => q.eq("recipe_id", recipe._id))
    .collect();

  for (const recipeItem of recipeItems) {
    if (removedIngredients.has(recipeItem.ingredient_id)) {
      continue;
    }
    if (replacedIngredients.has(recipeItem.ingredient_id)) {
      continue;
    }

    const totalQuantity = recipeItem.quantity * quantity;
    addRequired(recipeItem.ingredient_id, totalQuantity);
  }
}

export async function checkCartItemStockHandler(
  ctx: QueryCtx,
  args: {
    restaurantId: Id<"restaurants">;
    itemId: Id<"items">;
    quantity: number;
    selectedOptions?: Array<{ optionId: Id<"item_options">; quantity: number }>;
    existingCartItems?: Array<{
      itemId: Id<"items">;
      quantity: number;
      selectedOptions?: Array<{ optionId: Id<"item_options">; quantity: number }>;
    }>;
  }
): Promise<CartStockValidationResult> {
  // Stock levels are not public: require membership in the restaurant.
  await requireFeature(ctx, args.restaurantId, "ordering");
  const restaurant = await ctx.db.get(args.restaurantId);
  if (!restaurant || !restaurant.inventory_enabled) {
    return { hasShortage: false, shortages: [], itemName: "" };
  }

  const menuItem = await ctx.db.get(args.itemId);
  if (!menuItem) {
    return { hasShortage: false, shortages: [], itemName: "" };
  }

  const requiredIngredients = new Map<string, number>();

  const addRequired = (ingredientId: string, qty: number) => {
    const existing = requiredIngredients.get(ingredientId) || 0;
    requiredIngredients.set(ingredientId, existing + qty);
  };

  await calculateItemIngredientRequirements(
    ctx,
    args.itemId,
    args.quantity,
    args.selectedOptions || [],
    addRequired
  );

  if (args.existingCartItems) {
    for (const cartItem of args.existingCartItems) {
      await calculateItemIngredientRequirements(
        ctx,
        cartItem.itemId,
        cartItem.quantity,
        cartItem.selectedOptions || [],
        addRequired
      );
    }
  }

  const shortages: CartItemStockShortage[] = [];

  for (const [ingredientId, required] of requiredIngredients) {
    const ingredient = await ctx.db.get(ingredientId as Id<"ingredients">);
    if (!ingredient) {
      continue;
    }

    const available = ingredient.current_stock_quantity;
    if (available < required) {
      shortages.push({
        ingredientId: ingredientId as Id<"ingredients">,
        ingredientName: ingredient.name,
        required,
        available,
        shortage: required - available,
        unit: ingredient.base_unit,
      });
    }
  }

  return {
    hasShortage: shortages.length > 0,
    shortages,
    itemName: menuItem.name,
  };
}

export async function validateCartStockHandler(
  ctx: QueryCtx,
  args: {
    restaurantId: Id<"restaurants">;
    cartItems: Array<{
      itemId: Id<"items">;
      quantity: number;
      selectedOptions?: Array<{ optionId: Id<"item_options">; quantity: number }>;
    }>;
  }
): Promise<{ hasShortage: boolean; shortages: CartItemStockShortage[] }> {
  // Stock levels are not public: require membership in the restaurant.
  await requireFeature(ctx, args.restaurantId, "ordering");
  const restaurant = await ctx.db.get(args.restaurantId);
  if (!restaurant || !restaurant.inventory_enabled) {
    return { hasShortage: false, shortages: [] };
  }

  const requiredIngredients = new Map<string, number>();

  const addRequired = (ingredientId: string, qty: number) => {
    const existing = requiredIngredients.get(ingredientId) || 0;
    requiredIngredients.set(ingredientId, existing + qty);
  };

  for (const cartItem of args.cartItems) {
    await calculateItemIngredientRequirements(
      ctx,
      cartItem.itemId,
      cartItem.quantity,
      cartItem.selectedOptions || [],
      addRequired
    );
  }

  const shortages: CartItemStockShortage[] = [];

  for (const [ingredientId, required] of requiredIngredients) {
    const ingredient = await ctx.db.get(ingredientId as Id<"ingredients">);
    if (!ingredient) {
      continue;
    }

    const available = ingredient.current_stock_quantity;
    if (available < required) {
      shortages.push({
        ingredientId: ingredientId as Id<"ingredients">,
        ingredientName: ingredient.name,
        required,
        available,
        shortage: required - available,
        unit: ingredient.base_unit,
      });
    }
  }

  return {
    hasShortage: shortages.length > 0,
    shortages,
  };
}



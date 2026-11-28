import { inventoryUsage } from "./domain";
import { computeMargin } from "./domain/menu/margin";
import { Id } from "../_generated/dataModel";
import { QueryCtx } from "../lib/server";
import { requirePermission } from "./permissions";

export async function getTopCostItemsHandler(
  ctx: QueryCtx,
  args: {
    restaurantId: Id<"restaurants">;
    limit?: number;
  }
) {
  await requirePermission(ctx, args.restaurantId, "inventory");

  const limit = Math.min(Math.max(args.limit ?? 10, 1), 50);

  const ingredients = await ctx.db
    .query("ingredients")
    .withIndex("by_restaurant_and_active", (q) =>
      q.eq("restaurant_id", args.restaurantId).eq("is_active", true)
    )
    .collect();

  if (ingredients.length === 0) {
    return [];
  }

  const valuedIngredients = ingredients.map((ingredient) => {
    const inventoryValue = Math.round(
      ingredient.current_stock_quantity * ingredient.current_cost_per_unit
    );
    return {
      ingredientId: ingredient._id,
      ingredientName: ingredient.name,
      category: ingredient.category,
      baseUnit: ingredient.base_unit,
      currentStock: ingredient.current_stock_quantity,
      costPerUnit: ingredient.current_cost_per_unit,
      inventoryValue,
    };
  });

  valuedIngredients.sort((a, b) => b.inventoryValue - a.inventoryValue);

  return valuedIngredients.slice(0, limit);
}

export async function getDashboardSummaryHandler(
  ctx: QueryCtx,
  args: {
    restaurantId: Id<"restaurants">;
  }
) {
  await requirePermission(ctx, args.restaurantId, "inventory");

  const restaurant = await ctx.db.get(args.restaurantId);
  if (!restaurant?.inventory_enabled) {
    return {
      inventoryEnabled: false,
      totalValue: 0,
      ingredientCount: 0,
      lowStockCount: 0,
      itemsWithRecipes: 0,
      averageMargin: 0,
      recentAdjustments: 0,
    };
  }

  const ingredients = await ctx.db
    .query("ingredients")
    .withIndex("by_restaurant_and_active", (q) =>
      q.eq("restaurant_id", args.restaurantId).eq("is_active", true)
    )
    .collect();

  let totalValue = 0;
  let lowStockCount = 0;

  for (const ingredient of ingredients) {
    totalValue += ingredient.current_stock_quantity * ingredient.current_cost_per_unit;
    if (ingredient.current_stock_quantity < ingredient.minimum_stock_quantity) {
      lowStockCount++;
    }
  }

  const recipes = await ctx.db
    .query("item_recipes")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
    .collect();
  const activeRecipes = recipes.filter((recipe) => recipe.is_active);

  const items = await ctx.db
    .query("items")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
    .collect();

  let marginSum = 0;
  let marginCount = 0;
  const restaurantForVat = await ctx.db.get(args.restaurantId);
  const defaultVatRate = restaurantForVat?.default_vat_rate ?? 10;

  for (const item of items) {
    if (
      item.is_available &&
      item.calculated_cost !== undefined &&
      item.calculated_cost !== null &&
      item.price > 0
    ) {
      const { marginPercent } = computeMargin({
        priceCents: item.price,
        costCents: item.calculated_cost,
        vatRate: item.vat_rate ?? defaultVatRate,
      });
      marginSum += marginPercent;
      marginCount++;
    }
  }

  const averageMargin = marginCount > 0 ? Math.round((marginSum / marginCount) * 100) / 100 : 0;

  // Last 7 days from the daily aggregate: ingredients × 7 rows at most.
  const now = Date.now();
  const usageRows = await inventoryUsage.readDailyUsage(ctx, {
    restaurantId: args.restaurantId,
    startMs: now - 7 * 24 * 60 * 60 * 1000,
    endMs: now,
    timezone: restaurant.timezone,
  });
  const recentAdjustments = usageRows.reduce((sum, row) => sum + row.adjustment_count, 0);

  return {
    inventoryEnabled: true,
    totalValue,
    ingredientCount: ingredients.length,
    lowStockCount,
    itemsWithRecipes: activeRecipes.length,
    averageMargin,
    recentAdjustments,
  };
}

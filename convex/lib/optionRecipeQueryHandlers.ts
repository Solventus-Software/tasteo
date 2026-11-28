import { computeMargin } from "./domain/menu/margin";
import { Id } from "../_generated/dataModel";
import { QueryCtx } from "../lib/server";
import {
  calculateOptionTotalCost,
  getOptionWithAccess,
  OptionRecipeResponse,
  transformRecipeItemsToResponse,
} from "../optionRecipes";
import { requireFeature } from "./permissions";

export async function getByItemOptionIdHandler(
  ctx: QueryCtx,
  args: {
    itemOptionId: Id<"item_options">;
    restaurantId: Id<"restaurants">;
  }
): Promise<OptionRecipeResponse | null> {
  await requireFeature(ctx, args.restaurantId, "inventory");

  const option = await getOptionWithAccess(ctx, args.itemOptionId, args.restaurantId);
  const items = await transformRecipeItemsToResponse(ctx, args.itemOptionId);

  if (items.length === 0) {
    return null;
  }

  const totalCost = await calculateOptionTotalCost(ctx, args.itemOptionId);
  const priceAdjustment = option.price_adjustment;
  const restaurant = await ctx.db.get(args.restaurantId);
  const { netPriceCents, marginPercent } = computeMargin({
    priceCents: priceAdjustment,
    costCents: totalCost,
    vatRate: restaurant?.default_vat_rate ?? 10,
  });
  const margin = netPriceCents - totalCost;

  return {
    itemOptionId: args.itemOptionId,
    optionName: option.name,
    priceAdjustment,
    hasRecipe: true,
    totalCost,
    margin,
    marginPercent,
    items,
  };
}

export async function getOptionsWithoutRecipesHandler(
  ctx: QueryCtx,
  args: {
    restaurantId: Id<"restaurants">;
  }
) {
  await requireFeature(ctx, args.restaurantId, "inventory");

  const categoryLevelGroups = await ctx.db
    .query("item_option_groups")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
    .collect();

  const items = await ctx.db
    .query("items")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
    .collect();

  const allOptionGroups = [...categoryLevelGroups];

  for (const item of items) {
    const itemGroups = await ctx.db
      .query("item_option_groups")
      .withIndex("by_item_id", (q) => q.eq("item_id", item._id))
      .collect();
    allOptionGroups.push(...itemGroups);
  }

  const optionsWithoutRecipes: Array<{
    _id: Id<"item_options">;
    name: string;
    priceAdjustment: number;
    optionGroupName: string;
    itemName: string | null;
  }> = [];

  for (const group of allOptionGroups) {
    if (!group.is_active) continue;

    const options = await ctx.db
      .query("item_options")
      .withIndex("by_option_group_id", (q) => q.eq("option_group_id", group._id))
      .collect();

    for (const option of options) {
      if (!option.is_available) continue;
      if (option.has_recipe) continue;

      let itemName: string | null = null;
      if (group.item_id) {
        const item = await ctx.db.get(group.item_id);
        itemName = item?.name ?? null;
      }

      optionsWithoutRecipes.push({
        _id: option._id,
        name: option.name,
        priceAdjustment: option.price_adjustment,
        optionGroupName: group.name,
        itemName,
      });
    }
  }

  optionsWithoutRecipes.sort((a, b) => a.name.localeCompare(b.name));

  return optionsWithoutRecipes;
}

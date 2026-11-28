/**
 * Menu / recipe cost policies (spec 6.3, 6.5):
 *   IngredientCostChanged → every recipe and option recipe using it is refreshed
 *   ItemPriceChanged      → the item's stored cost margin is recomputed
 * Synchronous and bounded by the number of recipes that use the ingredient.
 */
import type { Id } from "../../../_generated/dataModel";
import { registerSyncPolicy } from "../events";
import { recalculateItemRecipesForIngredient, recomputeItemMargin } from "../../itemRecipeCore";
import { recalculateOptionRecipesForIngredient } from "../../../optionRecipes";

registerSyncPolicy("IngredientCostChanged", "menu.recalculate-recipe-costs", async (ctx, event) => {
  const ingredient = await ctx.db.get(event.aggregate_id as Id<"ingredients">);
  if (!ingredient) return;
  await recalculateItemRecipesForIngredient(ctx, ingredient);
  await recalculateOptionRecipesForIngredient(ctx, ingredient);
});

registerSyncPolicy("ItemPriceChanged", "menu.recompute-item-margin", async (ctx, event) => {
  await recomputeItemMargin(ctx, event.aggregate_id as Id<"items">);
});

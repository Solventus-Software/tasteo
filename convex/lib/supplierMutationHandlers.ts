import { ConvexError } from "convex/values";
import { Id } from "../_generated/dataModel";
import { MutationCtx } from "../lib/server";
import { requirePermission } from "./permissions";

export async function clearPreferredHandler(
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

  const now = Date.now();

  const preferredLinks = await ctx.db
    .query("ingredient_suppliers")
    .withIndex("by_ingredient_and_preferred", (q) =>
      q.eq("ingredient_id", args.ingredientId).eq("is_preferred", true)
    )
    .collect();

  for (const link of preferredLinks) {
    await ctx.db.patch(link._id, {
      is_preferred: false,
      updated_at: now,
    });
  }

  return { success: true };
}

export async function recordOrderHandler(
  ctx: MutationCtx,
  args: {
    linkId: Id<"ingredient_suppliers">;
    restaurantId: Id<"restaurants">;
  }
) {
  await requirePermission(ctx, args.restaurantId, "inventory");

  const link = await ctx.db.get(args.linkId);
  if (!link) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Ingredient-supplier link not found",
    });
  }

  const ingredient = await ctx.db.get(link.ingredient_id);
  if (!ingredient || ingredient.restaurant_id !== args.restaurantId) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Ingredient-supplier link not found",
    });
  }

  const now = Date.now();

  await ctx.db.patch(args.linkId, {
    last_ordered_at: now,
    updated_at: now,
  });

  return await ctx.db.get(args.linkId);
}

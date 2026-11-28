import { Doc, Id } from "../_generated/dataModel";
import { QueryCtx } from "../lib/server";
import { requireFeature } from "./permissions";

export async function getAllAdjustmentsHandler(
  ctx: QueryCtx,
  args: {
    restaurantId: Id<"restaurants">;
    startDate?: number;
    endDate?: number;
    adjustmentType?: Doc<"inventory_adjustments">["adjustment_type"];
    referenceType?: Doc<"inventory_adjustments">["reference_type"];
    ingredientId?: Id<"ingredients">;
    limit?: number;
    cursor?: string;
  }
) {
  await requireFeature(ctx, args.restaurantId, "inventory");

  const limit = Math.min(Math.max(args.limit ?? 100, 1), 200);
  // Newest first, range and type pushed into the index (spec step 9). The
  // cursor is the `created_at` of the last row returned.
  const cursorCreatedAt = args.cursor ? Number(args.cursor) : undefined;
  const upper = Math.min(args.endDate ?? Number.MAX_SAFE_INTEGER, Number.isFinite(cursorCreatedAt) ? cursorCreatedAt! - 1 : Number.MAX_SAFE_INTEGER);
  const lower = args.startDate ?? 0;
  const restaurantId = args.restaurantId;
  const type = args.adjustmentType;
  const ingredientId = args.ingredientId;
  let indexed = ingredientId
    ? ctx.db
        .query("inventory_adjustments")
        .withIndex("by_ingredient_and_date", (q) => q.eq("ingredient_id", ingredientId).gte("created_at", lower).lte("created_at", upper))
    : type
      ? ctx.db
          .query("inventory_adjustments")
          .withIndex("by_restaurant_type_and_date", (q) =>
            q.eq("restaurant_id", restaurantId).eq("adjustment_type", type).gte("created_at", lower).lte("created_at", upper)
          )
      : ctx.db
          .query("inventory_adjustments")
          .withIndex("by_restaurant_and_date", (q) => q.eq("restaurant_id", restaurantId).gte("created_at", lower).lte("created_at", upper));
  if (ingredientId) {
    indexed = indexed.filter((q) => q.eq(q.field("restaurant_id"), restaurantId));
  }
  if (ingredientId && type) {
    indexed = indexed.filter((q) => q.eq(q.field("adjustment_type"), type));
  }
  if (args.referenceType) {
    const referenceType = args.referenceType;
    indexed = indexed.filter((q) => q.eq(q.field("reference_type"), referenceType));
  }
  const page = await indexed.order("desc").take(limit + 1);
  const hasMore = page.length > limit;
  const paginatedAdjustments = hasMore ? page.slice(0, limit) : page;
  const nextCursor = hasMore ? String(paginatedAdjustments[paginatedAdjustments.length - 1].created_at) : undefined;
  const totalCount = paginatedAdjustments.length;
  const ingredientIds = [...new Set(paginatedAdjustments.map((adjustment) => adjustment.ingredient_id))];
  const ingredientsMap = new Map<Id<"ingredients">, Doc<"ingredients"> | null>();

  for (const ingredientId of ingredientIds) {
    const ingredient = await ctx.db.get(ingredientId);
    ingredientsMap.set(ingredientId, ingredient);
  }

  const userIds = [
    ...new Set(
      paginatedAdjustments
        .filter((adjustment) => adjustment.performed_by)
        .map((adjustment) => adjustment.performed_by!)
    ),
  ];
  const usersMap = new Map<Id<"users">, Doc<"users"> | null>();

  for (const userId of userIds) {
    const user = await ctx.db.get(userId);
    usersMap.set(userId, user);
  }

  const adjustmentsWithDetails = paginatedAdjustments.map((adjustment) => {
    const ingredient = ingredientsMap.get(adjustment.ingredient_id);
    const user = adjustment.performed_by ? usersMap.get(adjustment.performed_by) : null;

    return {
      ...adjustment,
      ingredient: ingredient
        ? {
            _id: ingredient._id,
            name: ingredient.name,
            base_unit: ingredient.base_unit,
            category: ingredient.category,
          }
        : null,
      performedByUser: user
        ? {
            _id: user._id,
            name: `${user.first_name} ${user.last_name}`.trim(),
          }
        : null,
    };
  });

  return {
    data: adjustmentsWithDetails,
    pagination: {
      totalCount,
      hasMore: nextCursor !== undefined,
      nextCursor,
    },
  };
}

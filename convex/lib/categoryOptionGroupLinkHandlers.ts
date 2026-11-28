import { ConvexError } from "convex/values";
import { Doc, Id } from "../_generated/dataModel";
import { MutationCtx } from "../lib/server";
import { requirePermission } from "./permissions";

async function getParentCategoryId(
  ctx: MutationCtx,
  categoryId: Id<"categories">,
  cache: Map<string, Id<"categories"> | null>
): Promise<Id<"categories"> | null> {
  const key = categoryId.toString();
  if (cache.has(key)) {
    return cache.get(key) ?? null;
  }

  const category = await ctx.db.get(categoryId);
  const parentId = category?.parent_category_id ?? null;
  cache.set(key, parentId);
  return parentId;
}

async function canItemUseGroupCategory(
  ctx: MutationCtx,
  item: Doc<"items">,
  groupCategoryId: Id<"categories">,
  cache: Map<string, Id<"categories"> | null>
): Promise<boolean> {
  if (item.category_id === groupCategoryId) {
    return true;
  }

  const parentCategoryId = await getParentCategoryId(ctx, item.category_id, cache);
  return parentCategoryId === groupCategoryId;
}

export async function linkOptionToItemHandler(
  ctx: MutationCtx,
  args: {
    itemId: Id<"items">;
    optionId: Id<"item_options">;
    priceAdjustmentOverride?: number;
    isDefaultOverride?: boolean;
    maxQuantityOverride?: number;
    sortOrderOverride?: number;
  }
) {
  const item = await ctx.db.get(args.itemId);
  if (!item) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Item not found",
    });
  }

  await requirePermission(ctx, item.restaurant_id, "menu");

  const option = await ctx.db.get(args.optionId);
  if (!option) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Option not found",
    });
  }

  const group = await ctx.db.get(option.option_group_id);
  if (!group) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Option group not found",
    });
  }

  if (!group.category_id) {
    throw new ConvexError({
      code: "INVALID_ARGUMENT",
      message: "Can only link options from category-level groups",
    });
  }

  const categoryParentCache = new Map<string, Id<"categories"> | null>();
  const allowedForItem = await canItemUseGroupCategory(
    ctx,
    item,
    group.category_id,
    categoryParentCache
  );
  if (!allowedForItem) {
    throw new ConvexError({
      code: "INVALID_ARGUMENT",
      message: "Item must belong to the same category as the option group or a direct subcategory",
    });
  }

  const existingLink = await ctx.db
    .query("item_option_links")
    .withIndex("by_item_and_option", (q) =>
      q.eq("item_id", args.itemId).eq("item_option_id", args.optionId)
    )
    .unique();

  if (existingLink) {
    throw new ConvexError({
      code: "ALREADY_EXISTS",
      message: "Option is already linked to this item",
    });
  }

  const now = Date.now();

  return await ctx.db.insert("item_option_links", {
    item_id: args.itemId,
    item_option_id: args.optionId,
    price_adjustment_override: args.priceAdjustmentOverride,
    is_default_override: args.isDefaultOverride,
    max_quantity_override: args.maxQuantityOverride,
    sort_order_override: args.sortOrderOverride,
    created_at: now,
  });
}

export async function bulkLinkOptionsToItemHandler(
  ctx: MutationCtx,
  args: {
    itemId: Id<"items">;
    optionIds: Id<"item_options">[];
  }
) {
  const item = await ctx.db.get(args.itemId);
  if (!item) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Item not found",
    });
  }

  await requirePermission(ctx, item.restaurant_id, "menu");

  const now = Date.now();
  const linkIds: Id<"item_option_links">[] = [];
  const skipped: Id<"item_options">[] = [];
  const categoryParentCache = new Map<string, Id<"categories"> | null>();

  for (const optionId of args.optionIds) {
    const option = await ctx.db.get(optionId);
    if (!option) {
      skipped.push(optionId);
      continue;
    }

    const group = await ctx.db.get(option.option_group_id);
    if (!group || !group.category_id) {
      skipped.push(optionId);
      continue;
    }

    const allowedForItem = await canItemUseGroupCategory(
      ctx,
      item,
      group.category_id,
      categoryParentCache
    );
    if (!allowedForItem) {
      skipped.push(optionId);
      continue;
    }

    const existingLink = await ctx.db
      .query("item_option_links")
      .withIndex("by_item_and_option", (q) =>
        q.eq("item_id", args.itemId).eq("item_option_id", optionId)
      )
      .unique();

    if (existingLink) {
      skipped.push(optionId);
      continue;
    }

    const linkId = await ctx.db.insert("item_option_links", {
      item_id: args.itemId,
      item_option_id: optionId,
      created_at: now,
    });

    linkIds.push(linkId);
  }

  return { linked: linkIds, skipped };
}

export async function bulkLinkOptionToItemsHandler(
  ctx: MutationCtx,
  args: {
    optionId: Id<"item_options">;
    itemIds: Id<"items">[];
  }
) {
  const option = await ctx.db.get(args.optionId);
  if (!option) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Option not found",
    });
  }

  const group = await ctx.db.get(option.option_group_id);
  if (!group) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Option group not found",
    });
  }

  if (!group.category_id) {
    throw new ConvexError({
      code: "INVALID_ARGUMENT",
      message: "Can only link options from category-level groups",
    });
  }

  const restaurantId = group.restaurant_id
    ? group.restaurant_id
    : group.category_id
      ? (await ctx.db.get(group.category_id))?.restaurant_id
      : undefined;

  if (!restaurantId) {
    throw new ConvexError({
      code: "INVALID_STATE",
      message: "Option group has no valid restaurant reference",
    });
  }

  await requirePermission(ctx, restaurantId, "menu");

  const now = Date.now();
  const linkIds: Id<"item_option_links">[] = [];
  const skipped: Id<"items">[] = [];
  const categoryParentCache = new Map<string, Id<"categories"> | null>();

  for (const itemId of args.itemIds) {
    const item = await ctx.db.get(itemId);
    if (!item) {
      skipped.push(itemId);
      continue;
    }

    const allowedForItem = await canItemUseGroupCategory(
      ctx,
      item,
      group.category_id,
      categoryParentCache
    );
    if (!allowedForItem) {
      skipped.push(itemId);
      continue;
    }

    const existingLink = await ctx.db
      .query("item_option_links")
      .withIndex("by_item_and_option", (q) =>
        q.eq("item_id", itemId).eq("item_option_id", args.optionId)
      )
      .unique();

    if (existingLink) {
      skipped.push(itemId);
      continue;
    }

    const linkId = await ctx.db.insert("item_option_links", {
      item_id: itemId,
      item_option_id: args.optionId,
      created_at: now,
    });

    linkIds.push(linkId);
  }

  return { linked: linkIds, skipped };
}

export async function updateLinkOverridesHandler(
  ctx: MutationCtx,
  args: {
    itemId: Id<"items">;
    optionId: Id<"item_options">;
    priceAdjustmentOverride?: number | null;
    isDefaultOverride?: boolean | null;
    maxQuantityOverride?: number | null;
    sortOrderOverride?: number | null;
  }
) {
  const item = await ctx.db.get(args.itemId);
  if (!item) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Item not found",
    });
  }

  await requirePermission(ctx, item.restaurant_id, "menu");

  const link = await ctx.db
    .query("item_option_links")
    .withIndex("by_item_and_option", (q) =>
      q.eq("item_id", args.itemId).eq("item_option_id", args.optionId)
    )
    .unique();

  if (!link) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Link not found",
    });
  }

  const updates: Partial<{
    price_adjustment_override: number | undefined;
    is_default_override: boolean | undefined;
    max_quantity_override: number | undefined;
    sort_order_override: number | undefined;
  }> = {};

  if (args.priceAdjustmentOverride !== undefined) {
    updates.price_adjustment_override =
      args.priceAdjustmentOverride === null ? undefined : args.priceAdjustmentOverride;
  }

  if (args.isDefaultOverride !== undefined) {
    updates.is_default_override =
      args.isDefaultOverride === null ? undefined : args.isDefaultOverride;
  }

  if (args.maxQuantityOverride !== undefined) {
    updates.max_quantity_override =
      args.maxQuantityOverride === null ? undefined : args.maxQuantityOverride;
  }

  if (args.sortOrderOverride !== undefined) {
    updates.sort_order_override =
      args.sortOrderOverride === null ? undefined : args.sortOrderOverride;
  }

  await ctx.db.patch(link._id, updates);

  return link._id;
}

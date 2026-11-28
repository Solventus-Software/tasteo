/**
 * Convex Category-Level Option Groups Queries and Mutations
 *
 * This module provides operations for managing category-level option groups,
 * which allow defining shared options across all items in a category.
 *
 * Features:
 * - Create/manage option groups at the category level
 * - Link category options to individual items with optional overrides
 * - Bulk operations for linking options to multiple items
 *
 * Security:
 * - All operations require authentication
 * - Access control enforced via requirePermission for mutations
 * - Multi-tenant isolation via restaurant_id
 */

import { query, mutation } from "./lib/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { requirePermission, requireRestaurantAccess } from "./lib/permissions";
import {
  bulkLinkOptionToItemsHandler,
  bulkLinkOptionsToItemHandler,
  linkOptionToItemHandler,
  updateLinkOverridesHandler,
} from "./lib/categoryOptionGroupLinkHandlers";
import { languageCodeValidator } from "./schema";
import { eurosToCents, centsToEuros } from "./lib/currency";
import { Id, Doc } from "./_generated/dataModel";
import { QueryCtx, MutationCtx } from "./lib/server";

// =============================================================================
// Constants
// =============================================================================

const DEFAULT_MIN_SELECTIONS = 0;
const DEFAULT_MAX_SELECTIONS = 1;
const DEFAULT_PRICE_ADJUSTMENT = 0;
const DEFAULT_MAX_QUANTITY = 1;

// =============================================================================
// Helper Types
// =============================================================================

type CategoryOptionGroup = Doc<"item_option_groups"> & {
  options?: (Doc<"item_options"> & {
    translations?: Doc<"item_options_translations">[];
  })[];
  translations?: Doc<"item_option_groups_translations">[];
};

type LinkedOption = Doc<"item_options"> & {
  link: Doc<"item_option_links">;
  group: Doc<"item_option_groups">;
  effectivePriceAdjustment: number;
  effectiveIsDefault: boolean;
  effectiveMaxQuantity: number;
  effectiveSortOrder: number;
};

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Get the restaurant ID for a category
 */
async function getCategoryRestaurantId(
  ctx: QueryCtx | MutationCtx,
  categoryId: Id<"categories">
): Promise<Id<"restaurants">> {
  const category = await ctx.db.get(categoryId);
  if (!category) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Category not found",
    });
  }
  return category.restaurant_id;
}

/**
 * Get the restaurant ID for an item
 */
async function getItemRestaurantId(
  ctx: QueryCtx | MutationCtx,
  itemId: Id<"items">
): Promise<Id<"restaurants">> {
  const item = await ctx.db.get(itemId);
  if (!item) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Item not found",
    });
  }
  return item.restaurant_id;
}

/**
 * Get the restaurant ID for an option group (category-level)
 */
async function getOptionGroupRestaurantId(
  ctx: QueryCtx | MutationCtx,
  optionGroupId: Id<"item_option_groups">
): Promise<Id<"restaurants">> {
  const group = await ctx.db.get(optionGroupId);
  if (!group) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Option group not found",
    });
  }

  // Category-level groups have restaurant_id directly
  if (group.restaurant_id) {
    return group.restaurant_id;
  }

  // Category-level groups can also derive from category_id
  if (group.category_id) {
    return getCategoryRestaurantId(ctx, group.category_id);
  }

  // Item-level groups derive from item_id
  if (group.item_id) {
    return getItemRestaurantId(ctx, group.item_id);
  }

  throw new ConvexError({
    code: "INVALID_STATE",
    message: "Option group has no valid restaurant reference",
  });
}

/**
 * Get the restaurant ID for an option via its group
 */
async function getOptionRestaurantId(
  ctx: QueryCtx | MutationCtx,
  optionId: Id<"item_options">
): Promise<Id<"restaurants">> {
  const option = await ctx.db.get(optionId);
  if (!option) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Option not found",
    });
  }
  return getOptionGroupRestaurantId(ctx, option.option_group_id);
}

/**
 * Get next sort order for options in a group
 */
async function getNextOptionSortOrder(
  ctx: QueryCtx | MutationCtx,
  groupId: Id<"item_option_groups">
): Promise<number> {
  const options = await ctx.db
    .query("item_options")
    .withIndex("by_option_group_id", (q) => q.eq("option_group_id", groupId))
    .collect();

  if (options.length === 0) return 0;

  const maxSortOrder = Math.max(...options.map((o) => o.sort_order ?? 0));
  return maxSortOrder + 1;
}

/**
 * Get next sort order for groups in a category
 */
async function getNextGroupSortOrder(
  ctx: QueryCtx | MutationCtx,
  categoryId: Id<"categories">
): Promise<number> {
  const groups = await ctx.db
    .query("item_option_groups")
    .withIndex("by_category_id", (q) => q.eq("category_id", categoryId))
    .collect();

  if (groups.length === 0) return 0;

  const maxSortOrder = Math.max(...groups.map((g) => g.sort_order ?? 0));
  return maxSortOrder + 1;
}

// =============================================================================
// Queries
// =============================================================================

/**
 * Get all option groups for a category (category-level groups only)
 */
export const getByCategoryId = query({
  args: {
    categoryId: v.id("categories"),
    includeInactive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getCategoryRestaurantId(ctx, args.categoryId);
    await requireRestaurantAccess(ctx, restaurantId);

    const groups = await ctx.db
      .query("item_option_groups")
      .withIndex("by_category_id", (q) => q.eq("category_id", args.categoryId))
      .collect();

    // Filter by active status unless includeInactive is true
    const filteredGroups = args.includeInactive
      ? groups
      : groups.filter((g) => g.is_active);

    // Sort by sort_order
    return filteredGroups.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  },
});

/**
 * Get a group with all its options and translations
 */
export const getGroupWithOptions = query({
  args: {
    groupId: v.id("item_option_groups"),
    includeUnavailable: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const group = await ctx.db.get(args.groupId);
    if (!group) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Option group not found",
      });
    }

    // Verify this is a category-level group
    if (!group.category_id) {
      throw new ConvexError({
        code: "INVALID_ARGUMENT",
        message: "This is not a category-level option group",
      });
    }

    const restaurantId = await getOptionGroupRestaurantId(ctx, args.groupId);
    await requireRestaurantAccess(ctx, restaurantId);

    // Get group translations
    const groupTranslations = await ctx.db
      .query("item_option_groups_translations")
      .withIndex("by_option_group_id", (q) => q.eq("option_group_id", args.groupId))
      .collect();

    // Get options
    const options = await ctx.db
      .query("item_options")
      .withIndex("by_option_group_id", (q) => q.eq("option_group_id", args.groupId))
      .collect();

    // Filter and sort options
    const filteredOptions = args.includeUnavailable
      ? options
      : options.filter((o) => o.is_available);
    const sortedOptions = filteredOptions.sort(
      (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)
    );

    // Get translations for each option
    const optionsWithTranslations = await Promise.all(
      sortedOptions.map(async (option) => {
        const translations = await ctx.db
          .query("item_options_translations")
          .withIndex("by_option_id", (q) => q.eq("option_id", option._id))
          .collect();

        return {
          ...option,
          price_adjustment_euros: centsToEuros(option.price_adjustment),
          translations,
        };
      })
    );

    return {
      ...group,
      translations: groupTranslations,
      options: optionsWithTranslations,
    } as CategoryOptionGroup;
  },
});

/**
 * Get all linked options for an item (from category-level groups)
 */
export const getLinkedOptionsForItem = query({
  args: {
    itemId: v.id("items"),
  },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.itemId);
    if (!item) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Item not found",
      });
    }

    await requireRestaurantAccess(ctx, item.restaurant_id);

    // Get all links for this item
    const links = await ctx.db
      .query("item_option_links")
      .withIndex("by_item_id", (q) => q.eq("item_id", args.itemId))
      .collect();

    if (links.length === 0) {
      return [];
    }

    // Get option and group details for each link
    const linkedOptions: LinkedOption[] = [];

    for (const link of links) {
      const option = await ctx.db.get(link.item_option_id);
      if (!option) continue;

      const group = await ctx.db.get(option.option_group_id);
      if (!group || !group.category_id) continue; // Only include category-level options

      // Calculate effective values (override if set, else original)
      const effectivePriceAdjustment =
        link.price_adjustment_override ?? option.price_adjustment;
      const effectiveIsDefault = link.is_default_override ?? option.is_default;
      const effectiveMaxQuantity = link.max_quantity_override ?? option.max_quantity;
      const effectiveSortOrder = link.sort_order_override ?? option.sort_order;

      linkedOptions.push({
        ...option,
        link,
        group,
        effectivePriceAdjustment,
        effectiveIsDefault,
        effectiveMaxQuantity,
        effectiveSortOrder,
      });
    }

    // Sort by group sort_order, then by option effective sort_order
    return linkedOptions.sort((a, b) => {
      const groupOrderDiff = (a.group.sort_order ?? 0) - (b.group.sort_order ?? 0);
      if (groupOrderDiff !== 0) return groupOrderDiff;
      return a.effectiveSortOrder - b.effectiveSortOrder;
    });
  },
});

/**
 * Get available options for an item (category options NOT yet linked)
 */
export const getAvailableOptionsForItem = query({
  args: {
    itemId: v.id("items"),
  },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.itemId);
    if (!item) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Item not found",
      });
    }

    await requireRestaurantAccess(ctx, item.restaurant_id);

    // Inheritance: subcategory items can use shared groups from:
    // - their own category
    // - their direct parent category (if present)
    const itemCategory = await ctx.db.get(item.category_id);
    const allowedCategoryIds: Id<"categories">[] = [item.category_id];
    if (itemCategory?.parent_category_id) {
      allowedCategoryIds.push(itemCategory.parent_category_id);
    }

    const categoryGroupsNested = await Promise.all(
      allowedCategoryIds.map((categoryId) =>
        ctx.db
          .query("item_option_groups")
          .withIndex("by_category_id", (q) => q.eq("category_id", categoryId))
          .collect()
      )
    );
    const categoryGroups = categoryGroupsNested.flat();

    if (categoryGroups.length === 0) {
      return [];
    }

    // Get existing links for this item
    const existingLinks = await ctx.db
      .query("item_option_links")
      .withIndex("by_item_id", (q) => q.eq("item_id", args.itemId))
      .collect();

    const linkedOptionIds = new Set(existingLinks.map((l) => l.item_option_id));

    // Get all options from category groups that are NOT yet linked
    const availableOptions: Array<
      Doc<"item_options"> & { group: Doc<"item_option_groups"> }
    > = [];

    for (const group of categoryGroups) {
      if (!group.is_active) continue;

      const options = await ctx.db
        .query("item_options")
        .withIndex("by_option_group_id", (q) => q.eq("option_group_id", group._id))
        .collect();

      for (const option of options) {
        if (option.is_available && !linkedOptionIds.has(option._id)) {
          availableOptions.push({
            ...option,
            group,
          });
        }
      }
    }

    // Sort by group sort_order, then option sort_order
    return availableOptions.sort((a, b) => {
      const groupOrderDiff = (a.group.sort_order ?? 0) - (b.group.sort_order ?? 0);
      if (groupOrderDiff !== 0) return groupOrderDiff;
      return (a.sort_order ?? 0) - (b.sort_order ?? 0);
    });
  },
});

/**
 * Get all items that have linked to a specific option
 */
export const getItemsLinkedToOption = query({
  args: {
    optionId: v.id("item_options"),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getOptionRestaurantId(ctx, args.optionId);
    await requireRestaurantAccess(ctx, restaurantId);

    // Get all links to this option
    const links = await ctx.db
      .query("item_option_links")
      .withIndex("by_item_option_id", (q) => q.eq("item_option_id", args.optionId))
      .collect();

    if (links.length === 0) {
      return [];
    }

    // Get item details for each link
    const items: Array<Doc<"items"> & { link: Doc<"item_option_links"> }> = [];

    for (const link of links) {
      const item = await ctx.db.get(link.item_id);
      if (item && item.is_available) {
        items.push({
          ...item,
          link,
        });
      }
    }

    // Sort by item name
    return items.sort((a, b) => a.name.localeCompare(b.name));
  },
});

// =============================================================================
// Mutations - Group Management
// =============================================================================

/**
 * Create a category-level option group
 */
export const createCategoryGroup = mutation({
  args: {
    categoryId: v.id("categories"),
    name: v.string(),
    description: v.optional(v.string()),
    minSelections: v.optional(v.number()),
    maxSelections: v.optional(v.number()),
    sortOrder: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getCategoryRestaurantId(ctx, args.categoryId);
    await requirePermission(ctx, restaurantId, "menu");

    const now = Date.now();
    const nextSortOrder =
      args.sortOrder ?? (await getNextGroupSortOrder(ctx, args.categoryId));

    const groupId = await ctx.db.insert("item_option_groups", {
      category_id: args.categoryId,
      restaurant_id: restaurantId,
      item_id: undefined, // Not an item-level group
      name: args.name,
      description: args.description,
      min_selections: args.minSelections ?? DEFAULT_MIN_SELECTIONS,
      max_selections: args.maxSelections ?? DEFAULT_MAX_SELECTIONS,
      sort_order: nextSortOrder,
      is_active: true,
      created_at: now,
      updated_at: now,
    });

    return groupId;
  },
});

/**
 * Update a category-level option group
 */
export const updateCategoryGroup = mutation({
  args: {
    groupId: v.id("item_option_groups"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    minSelections: v.optional(v.number()),
    maxSelections: v.optional(v.number()),
    sortOrder: v.optional(v.number()),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const group = await ctx.db.get(args.groupId);
    if (!group) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Option group not found",
      });
    }

    if (!group.category_id) {
      throw new ConvexError({
        code: "INVALID_ARGUMENT",
        message: "This is not a category-level option group",
      });
    }

    const restaurantId = await getOptionGroupRestaurantId(ctx, args.groupId);
    await requirePermission(ctx, restaurantId, "menu");

    const now = Date.now();

    await ctx.db.patch(args.groupId, {
      ...(args.name !== undefined && { name: args.name }),
      ...(args.description !== undefined && { description: args.description }),
      ...(args.minSelections !== undefined && { min_selections: args.minSelections }),
      ...(args.maxSelections !== undefined && { max_selections: args.maxSelections }),
      ...(args.sortOrder !== undefined && { sort_order: args.sortOrder }),
      ...(args.isActive !== undefined && { is_active: args.isActive }),
      updated_at: now,
    });

    return args.groupId;
  },
});

/**
 * Delete a category-level option group and all its options
 */
export const deleteCategoryGroup = mutation({
  args: {
    groupId: v.id("item_option_groups"),
  },
  handler: async (ctx, args) => {
    const group = await ctx.db.get(args.groupId);
    if (!group) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Option group not found",
      });
    }

    if (!group.category_id) {
      throw new ConvexError({
        code: "INVALID_ARGUMENT",
        message: "This is not a category-level option group",
      });
    }

    const restaurantId = await getOptionGroupRestaurantId(ctx, args.groupId);
    await requirePermission(ctx, restaurantId, "menu");

    // Get all options in this group
    const options = await ctx.db
      .query("item_options")
      .withIndex("by_option_group_id", (q) => q.eq("option_group_id", args.groupId))
      .collect();

    // Delete all option links, option translations, and options
    for (const option of options) {
      // Delete links to this option
      const links = await ctx.db
        .query("item_option_links")
        .withIndex("by_item_option_id", (q) => q.eq("item_option_id", option._id))
        .collect();
      for (const link of links) {
        await ctx.db.delete(link._id);
      }

      // Delete option translations
      const optionTranslations = await ctx.db
        .query("item_options_translations")
        .withIndex("by_option_id", (q) => q.eq("option_id", option._id))
        .collect();
      for (const t of optionTranslations) {
        await ctx.db.delete(t._id);
      }

      // Delete option recipe items
      const recipeItems = await ctx.db
        .query("option_recipe_items")
        .withIndex("by_item_option_id", (q) => q.eq("item_option_id", option._id))
        .collect();
      for (const ri of recipeItems) {
        await ctx.db.delete(ri._id);
      }

      // Delete the option itself
      await ctx.db.delete(option._id);
    }

    // Delete group translations
    const groupTranslations = await ctx.db
      .query("item_option_groups_translations")
      .withIndex("by_option_group_id", (q) => q.eq("option_group_id", args.groupId))
      .collect();
    for (const t of groupTranslations) {
      await ctx.db.delete(t._id);
    }

    // Delete the group
    await ctx.db.delete(args.groupId);

    return { deleted: true };
  },
});

// =============================================================================
// Mutations - Option Management
// =============================================================================

/**
 * Add an option to a category-level group
 */
export const addOptionToGroup = mutation({
  args: {
    groupId: v.id("item_option_groups"),
    name: v.string(),
    description: v.optional(v.string()),
    priceAdjustment: v.optional(v.number()), // In euros
    isDefault: v.optional(v.boolean()),
    maxQuantity: v.optional(v.number()),
    sortOrder: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const group = await ctx.db.get(args.groupId);
    if (!group) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Option group not found",
      });
    }

    if (!group.category_id) {
      throw new ConvexError({
        code: "INVALID_ARGUMENT",
        message: "This is not a category-level option group",
      });
    }

    const restaurantId = await getOptionGroupRestaurantId(ctx, args.groupId);
    await requirePermission(ctx, restaurantId, "menu");

    const now = Date.now();
    const nextSortOrder =
      args.sortOrder ?? (await getNextOptionSortOrder(ctx, args.groupId));

    const optionId = await ctx.db.insert("item_options", {
      option_group_id: args.groupId,
      name: args.name,
      description: args.description,
      price_adjustment: eurosToCents(args.priceAdjustment ?? DEFAULT_PRICE_ADJUSTMENT),
      is_default: args.isDefault ?? false,
      is_available: true,
      max_quantity: args.maxQuantity ?? DEFAULT_MAX_QUANTITY,
      sort_order: nextSortOrder,
      created_at: now,
      updated_at: now,
    });

    return optionId;
  },
});

/**
 * Update an option in a category-level group
 */
export const updateOption = mutation({
  args: {
    optionId: v.id("item_options"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    priceAdjustment: v.optional(v.number()), // In euros
    isDefault: v.optional(v.boolean()),
    isAvailable: v.optional(v.boolean()),
    maxQuantity: v.optional(v.number()),
    sortOrder: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const option = await ctx.db.get(args.optionId);
    if (!option) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Option not found",
      });
    }

    const restaurantId = await getOptionRestaurantId(ctx, args.optionId);
    await requirePermission(ctx, restaurantId, "menu");

    const now = Date.now();

    await ctx.db.patch(args.optionId, {
      ...(args.name !== undefined && { name: args.name }),
      ...(args.description !== undefined && { description: args.description }),
      ...(args.priceAdjustment !== undefined && {
        price_adjustment: eurosToCents(args.priceAdjustment),
      }),
      ...(args.isDefault !== undefined && { is_default: args.isDefault }),
      ...(args.isAvailable !== undefined && { is_available: args.isAvailable }),
      ...(args.maxQuantity !== undefined && { max_quantity: args.maxQuantity }),
      ...(args.sortOrder !== undefined && { sort_order: args.sortOrder }),
      updated_at: now,
    });

    return args.optionId;
  },
});

/**
 * Delete an option from a category-level group
 */
export const deleteOption = mutation({
  args: {
    optionId: v.id("item_options"),
  },
  handler: async (ctx, args) => {
    const option = await ctx.db.get(args.optionId);
    if (!option) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Option not found",
      });
    }

    const restaurantId = await getOptionRestaurantId(ctx, args.optionId);
    await requirePermission(ctx, restaurantId, "menu");

    // Delete all links to this option
    const links = await ctx.db
      .query("item_option_links")
      .withIndex("by_item_option_id", (q) => q.eq("item_option_id", args.optionId))
      .collect();
    for (const link of links) {
      await ctx.db.delete(link._id);
    }

    // Delete option translations
    const translations = await ctx.db
      .query("item_options_translations")
      .withIndex("by_option_id", (q) => q.eq("option_id", args.optionId))
      .collect();
    for (const t of translations) {
      await ctx.db.delete(t._id);
    }

    // Delete option recipe items
    const recipeItems = await ctx.db
      .query("option_recipe_items")
      .withIndex("by_item_option_id", (q) => q.eq("item_option_id", args.optionId))
      .collect();
    for (const ri of recipeItems) {
      await ctx.db.delete(ri._id);
    }

    // Delete the option
    await ctx.db.delete(args.optionId);

    return { deleted: true };
  },
});

// =============================================================================
// Mutations - Item Linking
// =============================================================================

/**
 * Link a category-level option to an item
 */
export const linkOptionToItem = mutation({
  args: {
    itemId: v.id("items"),
    optionId: v.id("item_options"),
    priceAdjustmentOverride: v.optional(v.number()), // In cents
    isDefaultOverride: v.optional(v.boolean()),
    maxQuantityOverride: v.optional(v.number()),
    sortOrderOverride: v.optional(v.number()),
  },
  handler: linkOptionToItemHandler,
});

/**
 * Unlink a category-level option from an item
 */
export const unlinkOptionFromItem = mutation({
  args: {
    itemId: v.id("items"),
    optionId: v.id("item_options"),
  },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.itemId);
    if (!item) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Item not found",
      });
    }

    await requirePermission(ctx, item.restaurant_id, "menu");

    // Find the link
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

    await ctx.db.delete(link._id);

    return { deleted: true };
  },
});

/**
 * Bulk link multiple options to an item
 */
export const bulkLinkOptionsToItem = mutation({
  args: {
    itemId: v.id("items"),
    optionIds: v.array(v.id("item_options")),
  },
  handler: bulkLinkOptionsToItemHandler,
});

/**
 * Bulk link one option to multiple items
 */
export const bulkLinkOptionToItems = mutation({
  args: {
    optionId: v.id("item_options"),
    itemIds: v.array(v.id("items")),
  },
  handler: bulkLinkOptionToItemsHandler,
});

/**
 * Update overrides for an existing link
 */
export const updateLinkOverrides = mutation({
  args: {
    itemId: v.id("items"),
    optionId: v.id("item_options"),
    priceAdjustmentOverride: v.optional(v.union(v.number(), v.null())), // In cents, null to clear
    isDefaultOverride: v.optional(v.union(v.boolean(), v.null())), // null to clear
    maxQuantityOverride: v.optional(v.union(v.number(), v.null())), // null to clear
    sortOrderOverride: v.optional(v.union(v.number(), v.null())), // null to clear
  },
  handler: updateLinkOverridesHandler,
});

// =============================================================================
// Mutations - Translations
// =============================================================================

/**
 * Create or update a translation for a category-level option group
 */
export const upsertGroupTranslation = mutation({
  args: {
    groupId: v.id("item_option_groups"),
    languageCode: languageCodeValidator,
    name: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getOptionGroupRestaurantId(ctx, args.groupId);
    await requirePermission(ctx, restaurantId, "menu");

    const existing = await ctx.db
      .query("item_option_groups_translations")
      .withIndex("by_option_group_and_language", (q) =>
        q.eq("option_group_id", args.groupId).eq("language_code", args.languageCode)
      )
      .unique();

    const now = Date.now();

    if (existing) {
      await ctx.db.patch(existing._id, {
        name: args.name,
        description: args.description,
        updated_at: now,
      });
      return existing._id;
    }

    const translationId = await ctx.db.insert("item_option_groups_translations", {
      option_group_id: args.groupId,
      language_code: args.languageCode,
      name: args.name,
      description: args.description,
      created_at: now,
      updated_at: now,
    });

    return translationId;
  },
});

/**
 * Create or update a translation for a category-level option
 */
export const upsertOptionTranslation = mutation({
  args: {
    optionId: v.id("item_options"),
    languageCode: languageCodeValidator,
    name: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getOptionRestaurantId(ctx, args.optionId);
    await requirePermission(ctx, restaurantId, "menu");

    const existing = await ctx.db
      .query("item_options_translations")
      .withIndex("by_option_and_language", (q) =>
        q.eq("option_id", args.optionId).eq("language_code", args.languageCode)
      )
      .unique();

    const now = Date.now();

    if (existing) {
      await ctx.db.patch(existing._id, {
        name: args.name,
        description: args.description,
        updated_at: now,
      });
      return existing._id;
    }

    const translationId = await ctx.db.insert("item_options_translations", {
      option_id: args.optionId,
      language_code: args.languageCode,
      name: args.name,
      description: args.description,
      created_at: now,
      updated_at: now,
    });

    return translationId;
  },
});

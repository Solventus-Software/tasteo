import { deleteOptionDependents } from "./lib/domain";
/**
 * Convex Item Options Queries and Mutations
 *
 * This module provides all item option-related operations for the Tasteo platform.
 *
 * Features:
 * - Option groups with translations
 * - Options within groups with translations
 * - Clone option groups from one item to another
 * - Reorder option groups and options
 *
 * Security:
 * - All operations require authentication
 * - Access control enforced via requirePermission for mutations
 * - Multi-tenant isolation via item → restaurant relationship
 */

import { query, mutation } from "./lib/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { requirePermission, requireRestaurantAccess } from "./lib/permissions";
import { getOptionGroupsHandler } from "./lib/itemOptionHandlers";
import { languageCodeValidator } from "./schema";
import { Id } from "./_generated/dataModel";
import { QueryCtx, MutationCtx } from "./lib/server";

// =============================================================================
// Helper Types
// =============================================================================

// =============================================================================
// Helper Functions
// =============================================================================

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
 * Get the restaurant ID for an option group.
 *
 * Supports both item-level and category-level option groups:
 * - Item-level groups: restaurant_id derived from item.restaurant_id
 * - Category-level groups: restaurant_id stored directly on the group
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

  // Item-level groups derive restaurant_id from the item
  if (group.item_id) {
    return getItemRestaurantId(ctx, group.item_id);
  }

  // This should never happen - groups should have either item_id or restaurant_id
  throw new ConvexError({
    code: "INVALID_STATE",
    message: "Option group has neither item_id nor restaurant_id",
  });
}

/**
 * Get the restaurant ID for an option via option group → item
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
 * Get next sort order for option groups or options
 */
async function getNextSortOrder(
  ctx: QueryCtx | MutationCtx,
  table: "item_option_groups" | "item_options",
  parentField: string,
  parentId: Id<"items"> | Id<"item_option_groups">
): Promise<number> {
  let items: { sort_order?: number }[] = [];

  if (table === "item_option_groups") {
    items = await ctx.db
      .query("item_option_groups")
      .withIndex("by_item_id", (q) => q.eq("item_id", parentId as Id<"items">))
      .collect();
  } else {
    items = await ctx.db
      .query("item_options")
      .withIndex("by_option_group_id", (q) => q.eq("option_group_id", parentId as Id<"item_option_groups">))
      .collect();
  }

  const maxOrder = items.reduce((max, item) => Math.max(max, item.sort_order ?? 0), -1);
  return maxOrder + 1;
}

// =============================================================================
// QUERIES
// =============================================================================

/**
 * Get all option groups for an item with options and translations.
 *
 * Returns both:
 * 1. Item-specific option groups (existing behavior)
 * 2. Category-level option groups where the item has linked options
 *
 * For category-level groups, only options that are linked to this item are included,
 * and any overrides from item_option_links are applied.
 *
 * @param itemId - The item ID
 * @returns Array of option groups with nested options and translations
 */
export const getOptionGroups = query({
  args: {
    itemId: v.id("items"),
    includeUnavailable: v.optional(v.boolean()),
  },
  handler: getOptionGroupsHandler,
});

/**
 * Get an option group with all its translations.
 *
 * @param optionGroupId - The option group ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Option group with translations
 */
export const getOptionGroupWithTranslations = query({
  args: {
    optionGroupId: v.id("item_option_groups"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const group = await ctx.db.get(args.optionGroupId);
    if (!group) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Option group not found",
      });
    }

    // Verify the group belongs to this restaurant
    // For category-level groups: check restaurant_id directly
    // For item-level groups: check via item.restaurant_id
    if (group.restaurant_id) {
      // Category-level group: verify restaurant_id matches
      if (group.restaurant_id !== args.restaurantId) {
        throw new ConvexError({
          code: "NOT_FOUND",
          message: "Option group not found",
        });
      }
    } else if (group.item_id) {
      // Item-level group: verify via item
      const item = await ctx.db.get(group.item_id);
      if (!item || item.restaurant_id !== args.restaurantId) {
        throw new ConvexError({
          code: "NOT_FOUND",
          message: "Option group not found",
        });
      }
    } else {
      // Invalid state: group has neither restaurant_id nor item_id
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Option group not found",
      });
    }

    const translations = await ctx.db
      .query("item_option_groups_translations")
      .withIndex("by_option_group_id", (q) => q.eq("option_group_id", args.optionGroupId))
      .collect();

    return {
      ...group,
      translations,
    };
  },
});

/**
 * Get an option with all its translations.
 *
 * @param optionId - The option ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Option with translations
 */
export const getOptionWithTranslations = query({
  args: {
    optionId: v.id("item_options"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const option = await ctx.db.get(args.optionId);
    if (!option) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Option not found",
      });
    }

    // Verify the option belongs to a group in this restaurant
    const group = await ctx.db.get(option.option_group_id);
    if (!group) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Option not found",
      });
    }

    // Verify group belongs to this restaurant
    // For category-level groups: check restaurant_id directly
    // For item-level groups: check via item.restaurant_id
    if (group.restaurant_id) {
      if (group.restaurant_id !== args.restaurantId) {
        throw new ConvexError({
          code: "NOT_FOUND",
          message: "Option not found",
        });
      }
    } else if (group.item_id) {
      const item = await ctx.db.get(group.item_id);
      if (!item || item.restaurant_id !== args.restaurantId) {
        throw new ConvexError({
          code: "NOT_FOUND",
          message: "Option not found",
        });
      }
    } else {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Option not found",
      });
    }

    const translations = await ctx.db
      .query("item_options_translations")
      .withIndex("by_option_id", (q) => q.eq("option_id", args.optionId))
      .collect();

    return {
      ...option,
      translations,
    };
  },
});

// =============================================================================
// OPTION GROUP MUTATIONS
// =============================================================================

/**
 * Create a new option group.
 *
 * @param itemId - The item ID
 * @param name - Group name
 * @param description - Optional description
 * @param minSelections - Minimum selections (0 = optional)
 * @param maxSelections - Maximum selections (1 = single choice)
 * @param sortOrder - Optional position
 * @param isActive - Whether active
 * @returns The created option group
 */
export const createOptionGroup = mutation({
  args: {
    itemId: v.id("items"),
    name: v.string(),
    description: v.optional(v.string()),
    minSelections: v.optional(v.number()),
    maxSelections: v.optional(v.number()),
    sortOrder: v.optional(v.number()),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getItemRestaurantId(ctx, args.itemId);
    await requirePermission(ctx, restaurantId, "menu");

    const now = Date.now();
    const nextSortOrder = args.sortOrder ?? await getNextSortOrder(ctx, "item_option_groups", "item_id", args.itemId);

    const groupId = await ctx.db.insert("item_option_groups", {
      item_id: args.itemId,
      restaurant_id: restaurantId,
      name: args.name,
      description: args.description,
      min_selections: args.minSelections ?? 0,
      max_selections: args.maxSelections ?? 1,
      sort_order: nextSortOrder,
      is_active: args.isActive ?? true,
      created_at: now,
      updated_at: now,
    });

    return await ctx.db.get(groupId);
  },
});

/**
 * Update an option group.
 *
 * @param id - The option group ID
 * @param ...fields - Fields to update
 * @returns The updated option group
 */
export const updateOptionGroup = mutation({
  args: {
    id: v.id("item_option_groups"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    minSelections: v.optional(v.number()),
    maxSelections: v.optional(v.number()),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getOptionGroupRestaurantId(ctx, args.id);
    await requirePermission(ctx, restaurantId, "menu");

    const updateData: Record<string, unknown> = {
      updated_at: Date.now(),
    };

    if (args.name !== undefined) updateData.name = args.name;
    if (args.description !== undefined) updateData.description = args.description;
    if (args.minSelections !== undefined) updateData.min_selections = args.minSelections;
    if (args.maxSelections !== undefined) updateData.max_selections = args.maxSelections;
    if (args.isActive !== undefined) updateData.is_active = args.isActive;

    await ctx.db.patch(args.id, updateData);

    return await ctx.db.get(args.id);
  },
});

/**
 * Delete an option group.
 *
 * Also deletes all options and their translations.
 *
 * @param id - The option group ID
 * @returns Success indicator
 */

export const deleteOptionGroup = mutation({
  args: {
    id: v.id("item_option_groups"),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getOptionGroupRestaurantId(ctx, args.id);
    await requirePermission(ctx, restaurantId, "menu");

    // Delete all options and their translations
    const options = await ctx.db
      .query("item_options")
      .withIndex("by_option_group_id", (q) => q.eq("option_group_id", args.id))
      .collect();

    for (const option of options) {
      // Delete option translations
      const translations = await ctx.db
        .query("item_options_translations")
        .withIndex("by_option_id", (q) => q.eq("option_id", option._id))
        .collect();

      for (const t of translations) {
        await ctx.db.delete(t._id);
      }

      // Delete the option
      await deleteOptionDependents(ctx, option._id);
      await ctx.db.delete(option._id);
    }

    // Delete group translations
    const groupTranslations = await ctx.db
      .query("item_option_groups_translations")
      .withIndex("by_option_group_id", (q) => q.eq("option_group_id", args.id))
      .collect();

    for (const t of groupTranslations) {
      await ctx.db.delete(t._id);
    }

    // Delete the group
    await ctx.db.delete(args.id);

    return { success: true };
  },
});

/**
 * Reorder option groups within an item.
 *
 * @param itemId - The item ID
 * @param orderedGroupIds - Array of group IDs in new order
 * @returns Success indicator
 */
export const reorderOptionGroups = mutation({
  args: {
    itemId: v.id("items"),
    orderedGroupIds: v.array(v.id("item_option_groups")),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getItemRestaurantId(ctx, args.itemId);
    await requirePermission(ctx, restaurantId, "menu");

    const now = Date.now();

    for (let i = 0; i < args.orderedGroupIds.length; i++) {
      const groupId = args.orderedGroupIds[i];
      const group = await ctx.db.get(groupId);

      if (group && group.item_id === args.itemId) {
        await ctx.db.patch(groupId, {
          sort_order: i,
          updated_at: now,
        });
      }
    }

    return { success: true };
  },
});

// =============================================================================
// OPTION MUTATIONS
// =============================================================================

/** The options editor works in cents, unlike the item price field. May be negative. */
function requireOptionCents(amount: number): number {
  if (!Number.isInteger(amount)) {
    throw new ConvexError({ code: "INVALID_AMOUNT", message: "Option price must be a whole number of cents" });
  }
  return amount;
}

/**
 * Create a new option.
 *
 * @param groupId - The option group ID
 * @param name - Option name
 * @param description - Optional description
 * @param priceAdjustment - Price adjustment (can be negative)
 * @param isDefault - Pre-selected when shown
 * @param isAvailable - Whether available
 * @param sortOrder - Optional position
 * @param maxQuantity - Max times can be selected
 * @returns The created option
 */
export const createOption = mutation({
  args: {
    groupId: v.id("item_option_groups"),
    name: v.string(),
    description: v.optional(v.string()),
    priceAdjustment: v.optional(v.number()), // Cents
    isDefault: v.optional(v.boolean()),
    isAvailable: v.optional(v.boolean()),
    sortOrder: v.optional(v.number()),
    maxQuantity: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getOptionGroupRestaurantId(ctx, args.groupId);
    await requirePermission(ctx, restaurantId, "menu");

    const now = Date.now();
    const nextSortOrder = args.sortOrder ?? await getNextSortOrder(ctx, "item_options", "option_group_id", args.groupId);

    const optionId = await ctx.db.insert("item_options", {
      option_group_id: args.groupId,
      name: args.name,
      description: args.description,
      price_adjustment: requireOptionCents(args.priceAdjustment ?? 0),
      is_default: args.isDefault ?? false,
      is_available: args.isAvailable ?? true,
      sort_order: nextSortOrder,
      max_quantity: args.maxQuantity ?? 1,
      created_at: now,
      updated_at: now,
    });

    return await ctx.db.get(optionId);
  },
});

/**
 * Update an option.
 *
 * @param id - The option ID
 * @param ...fields - Fields to update
 * @returns The updated option
 */
export const updateOption = mutation({
  args: {
    id: v.id("item_options"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    priceAdjustment: v.optional(v.number()), // Cents
    isDefault: v.optional(v.boolean()),
    isAvailable: v.optional(v.boolean()),
    maxQuantity: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getOptionRestaurantId(ctx, args.id);
    await requirePermission(ctx, restaurantId, "menu");

    const updateData: Record<string, unknown> = {
      updated_at: Date.now(),
    };

    if (args.name !== undefined) updateData.name = args.name;
    if (args.description !== undefined) updateData.description = args.description;
    if (args.priceAdjustment !== undefined) updateData.price_adjustment = requireOptionCents(args.priceAdjustment);
    if (args.isDefault !== undefined) updateData.is_default = args.isDefault;
    if (args.isAvailable !== undefined) updateData.is_available = args.isAvailable;
    if (args.maxQuantity !== undefined) updateData.max_quantity = args.maxQuantity;

    await ctx.db.patch(args.id, updateData);

    return await ctx.db.get(args.id);
  },
});

/**
 * Delete an option.
 *
 * Also deletes all translations.
 *
 * @param id - The option ID
 * @returns Success indicator
 */
export const deleteOption = mutation({
  args: {
    id: v.id("item_options"),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getOptionRestaurantId(ctx, args.id);
    await requirePermission(ctx, restaurantId, "menu");

    // Delete translations
    const translations = await ctx.db
      .query("item_options_translations")
      .withIndex("by_option_id", (q) => q.eq("option_id", args.id))
      .collect();

    for (const t of translations) {
      await ctx.db.delete(t._id);
    }

    // Delete the option
    await deleteOptionDependents(ctx, args.id);
    await ctx.db.delete(args.id);

    return { success: true };
  },
});

/**
 * Reorder options within a group.
 *
 * @param groupId - The option group ID
 * @param orderedOptionIds - Array of option IDs in new order
 * @returns Success indicator
 */
export const reorderOptions = mutation({
  args: {
    groupId: v.id("item_option_groups"),
    orderedOptionIds: v.array(v.id("item_options")),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getOptionGroupRestaurantId(ctx, args.groupId);
    await requirePermission(ctx, restaurantId, "menu");

    const now = Date.now();

    for (let i = 0; i < args.orderedOptionIds.length; i++) {
      const optionId = args.orderedOptionIds[i];
      const option = await ctx.db.get(optionId);

      if (option && option.option_group_id === args.groupId) {
        await ctx.db.patch(optionId, {
          sort_order: i,
          updated_at: now,
        });
      }
    }

    return { success: true };
  },
});

/**
 * Clone option groups from one item to another.
 *
 * Creates copies of all option groups and their options (without translations).
 *
 * @param sourceItemId - The item to clone from
 * @param targetItemId - The item to clone to
 * @returns Success indicator
 */
export const cloneOptionGroups = mutation({
  args: {
    sourceItemId: v.id("items"),
    targetItemId: v.id("items"),
  },
  handler: async (ctx, args) => {
    // Verify both items exist and user has access
    await getItemRestaurantId(ctx, args.sourceItemId);
    const targetRestaurantId = await getItemRestaurantId(ctx, args.targetItemId);

    // User needs menu permission on target restaurant
    await requirePermission(ctx, targetRestaurantId, "menu");

    // Get all option groups from source item
    const sourceGroups = await ctx.db
      .query("item_option_groups")
      .withIndex("by_item_id", (q) => q.eq("item_id", args.sourceItemId))
      .collect();

    if (sourceGroups.length === 0) {
      return { success: true, message: "No option groups to clone" };
    }

    const now = Date.now();

    // Clone each group and its options
    for (const sourceGroup of sourceGroups) {
      // Create new group for target item
      const newGroupId = await ctx.db.insert("item_option_groups", {
        item_id: args.targetItemId,
        restaurant_id: targetRestaurantId,
        name: sourceGroup.name,
        description: sourceGroup.description,
        min_selections: sourceGroup.min_selections,
        max_selections: sourceGroup.max_selections,
        sort_order: sourceGroup.sort_order,
        is_active: sourceGroup.is_active,
        created_at: now,
        updated_at: now,
      });

      // Get options for this group
      const sourceOptions = await ctx.db
        .query("item_options")
        .withIndex("by_option_group_id", (q) => q.eq("option_group_id", sourceGroup._id))
        .collect();

      // Clone each option
      for (const sourceOption of sourceOptions) {
        await ctx.db.insert("item_options", {
          option_group_id: newGroupId,
          name: sourceOption.name,
          description: sourceOption.description,
          price_adjustment: sourceOption.price_adjustment,
          is_default: sourceOption.is_default,
          is_available: sourceOption.is_available,
          sort_order: sourceOption.sort_order,
          max_quantity: sourceOption.max_quantity,
          created_at: now,
          updated_at: now,
        });
      }
    }

    return { success: true };
  },
});

// =============================================================================
// TRANSLATION MUTATIONS
// =============================================================================

/**
 * Create a translation for an option group.
 */
export const createOptionGroupTranslation = mutation({
  args: {
    optionGroupId: v.id("item_option_groups"),
    languageCode: languageCodeValidator,
    name: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getOptionGroupRestaurantId(ctx, args.optionGroupId);
    await requirePermission(ctx, restaurantId, "menu");

    // Check if translation already exists
    const existing = await ctx.db
      .query("item_option_groups_translations")
      .withIndex("by_option_group_and_language", (q) =>
        q.eq("option_group_id", args.optionGroupId).eq("language_code", args.languageCode)
      )
      .unique();

    if (existing) {
      throw new ConvexError({
        code: "CONFLICT",
        message: `Translation for ${args.languageCode} already exists`,
      });
    }

    const now = Date.now();

    const translationId = await ctx.db.insert("item_option_groups_translations", {
      option_group_id: args.optionGroupId,
      language_code: args.languageCode,
      name: args.name,
      description: args.description,
      created_at: now,
      updated_at: now,
    });

    return await ctx.db.get(translationId);
  },
});

/**
 * Update an option group translation.
 */
export const updateOptionGroupTranslation = mutation({
  args: {
    id: v.id("item_option_groups_translations"),
    optionGroupId: v.id("item_option_groups"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getOptionGroupRestaurantId(ctx, args.optionGroupId);
    await requirePermission(ctx, restaurantId, "menu");

    const updateData: Record<string, unknown> = {
      updated_at: Date.now(),
    };

    if (args.name !== undefined) updateData.name = args.name;
    if (args.description !== undefined) updateData.description = args.description;

    await ctx.db.patch(args.id, updateData);

    return await ctx.db.get(args.id);
  },
});

/**
 * Delete an option group translation.
 */
export const deleteOptionGroupTranslation = mutation({
  args: {
    id: v.id("item_option_groups_translations"),
    optionGroupId: v.id("item_option_groups"),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getOptionGroupRestaurantId(ctx, args.optionGroupId);
    await requirePermission(ctx, restaurantId, "menu");

    await ctx.db.delete(args.id);

    return { success: true };
  },
});

/**
 * Batch update translations for an option group.
 */
export const batchUpdateOptionGroupTranslations = mutation({
  args: {
    optionGroupId: v.id("item_option_groups"),
    translations: v.array(
      v.object({
        language_code: languageCodeValidator,
        name: v.string(),
        description: v.optional(v.string()),
      })
    ),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getOptionGroupRestaurantId(ctx, args.optionGroupId);
    await requirePermission(ctx, restaurantId, "menu");

    const now = Date.now();
    const results = [];

    for (const translation of args.translations) {
      // Check if translation exists
      const existing = await ctx.db
        .query("item_option_groups_translations")
        .withIndex("by_option_group_and_language", (q) =>
          q.eq("option_group_id", args.optionGroupId).eq("language_code", translation.language_code)
        )
        .unique();

      if (existing) {
        // Update existing
        await ctx.db.patch(existing._id, {
          name: translation.name,
          description: translation.description,
          updated_at: now,
        });
        results.push(await ctx.db.get(existing._id));
      } else {
        // Create new
        const id = await ctx.db.insert("item_option_groups_translations", {
          option_group_id: args.optionGroupId,
          language_code: translation.language_code,
          name: translation.name,
          description: translation.description,
          created_at: now,
          updated_at: now,
        });
        results.push(await ctx.db.get(id));
      }
    }

    return { translations: results, success: true };
  },
});

/**
 * Create a translation for an option.
 */
export const createOptionTranslation = mutation({
  args: {
    optionId: v.id("item_options"),
    languageCode: languageCodeValidator,
    name: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getOptionRestaurantId(ctx, args.optionId);
    await requirePermission(ctx, restaurantId, "menu");

    // Check if translation already exists
    const existing = await ctx.db
      .query("item_options_translations")
      .withIndex("by_option_and_language", (q) =>
        q.eq("option_id", args.optionId).eq("language_code", args.languageCode)
      )
      .unique();

    if (existing) {
      throw new ConvexError({
        code: "CONFLICT",
        message: `Translation for ${args.languageCode} already exists`,
      });
    }

    const now = Date.now();

    const translationId = await ctx.db.insert("item_options_translations", {
      option_id: args.optionId,
      language_code: args.languageCode,
      name: args.name,
      description: args.description,
      created_at: now,
      updated_at: now,
    });

    return await ctx.db.get(translationId);
  },
});

/**
 * Update an option translation.
 */
export const updateOptionTranslation = mutation({
  args: {
    id: v.id("item_options_translations"),
    optionId: v.id("item_options"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getOptionRestaurantId(ctx, args.optionId);
    await requirePermission(ctx, restaurantId, "menu");

    const updateData: Record<string, unknown> = {
      updated_at: Date.now(),
    };

    if (args.name !== undefined) updateData.name = args.name;
    if (args.description !== undefined) updateData.description = args.description;

    await ctx.db.patch(args.id, updateData);

    return await ctx.db.get(args.id);
  },
});

/**
 * Delete an option translation.
 */
export const deleteOptionTranslation = mutation({
  args: {
    id: v.id("item_options_translations"),
    optionId: v.id("item_options"),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getOptionRestaurantId(ctx, args.optionId);
    await requirePermission(ctx, restaurantId, "menu");

    await ctx.db.delete(args.id);

    return { success: true };
  },
});

/**
 * Batch update translations for an option.
 */
export const batchUpdateOptionTranslations = mutation({
  args: {
    optionId: v.id("item_options"),
    translations: v.array(
      v.object({
        language_code: languageCodeValidator,
        name: v.string(),
        description: v.optional(v.string()),
      })
    ),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getOptionRestaurantId(ctx, args.optionId);
    await requirePermission(ctx, restaurantId, "menu");

    const now = Date.now();
    const results = [];

    for (const translation of args.translations) {
      // Check if translation exists
      const existing = await ctx.db
        .query("item_options_translations")
        .withIndex("by_option_and_language", (q) =>
          q.eq("option_id", args.optionId).eq("language_code", translation.language_code)
        )
        .unique();

      if (existing) {
        // Update existing
        await ctx.db.patch(existing._id, {
          name: translation.name,
          description: translation.description,
          updated_at: now,
        });
        results.push(await ctx.db.get(existing._id));
      } else {
        // Create new
        const id = await ctx.db.insert("item_options_translations", {
          option_id: args.optionId,
          language_code: translation.language_code,
          name: translation.name,
          description: translation.description,
          created_at: now,
          updated_at: now,
        });
        results.push(await ctx.db.get(id));
      }
    }

    return { translations: results, success: true };
  },
});

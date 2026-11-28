import { deleteItemCatalogDependents, emit, setItemAvailability } from "./domain";
import { ConvexError, v } from "convex/values";
import { mutation } from "../lib/server";
import { requirePermission } from "./permissions";
import { checkResourceLimit } from "./featureGates";
import { eurosToCents } from "./currency";
import { tryCompleteItemCard } from "../actionCards";
import { getNextSortOrder } from "./menuCore";

// =============================================================================
// ITEM MUTATIONS
// =============================================================================

/**
 * Create a new menu item.
 *
 * Automatically assigns the next sort_order value within the category.
 *
 * @param restaurantId - The restaurant ID
 * @param categoryId - The category ID for the item
 * @param name - Item name
 * @param price - Item price in euros (will be converted to cents for storage)
 * @param ...other fields - Optional item configuration
 * @returns The created item
 */
export const createItem = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    categoryId: v.id("categories"),
    name: v.string(),
    description: v.optional(v.string()),
    price: v.number(), // Accepts euros, converted to cents for storage
    vatRate: v.optional(v.number()), // VAT %, 0-100; falls back to the restaurant default
    imageUrl: v.optional(v.string()),
    sortOrder: v.optional(v.number()),
    itemType: v.optional(v.string()),
    allergens: v.optional(v.array(v.string())),
    nutritionalInfo: v.optional(v.any()),
    preparationTime: v.optional(v.number()),
    dietaryRestrictions: v.optional(v.array(v.string())),
    spiceLevel: v.optional(v.number()),
    calories: v.optional(v.number()),
    isMenuOnly: v.optional(v.boolean()),
    isAvailable: v.optional(v.boolean()),
    isPopular: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    // Check plan limit for products
    const { canAdd, currentCount, limit, tier } = await checkResourceLimit(
      ctx,
      args.restaurantId,
      "products"
    );
    if (!canAdd) {
      throw new ConvexError({
        code: "PLAN_LIMIT_EXCEEDED",
        message: `Has alcanzado el límite de productos (${currentCount}/${limit}). Actualiza a Pro para productos ilimitados.`,
        currentCount,
        limit,
        tier,
        upgradeRequired: true,
      });
    }

    // Verify the category belongs to this restaurant
    const category = await ctx.db.get(args.categoryId);
    if (!category || category.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Category not found",
      });
    }

    const now = Date.now();
    const nextSortOrder = args.sortOrder ?? await getNextSortOrder(ctx, "items", "category_id", args.categoryId);

    // Convert price from euros to cents for storage
    const priceInCents = eurosToCents(args.price);

    const itemId = await ctx.db.insert("items", {
      restaurant_id: args.restaurantId,
      category_id: args.categoryId,
      name: args.name,
      description: args.description,
      price: priceInCents,
      vat_rate: args.vatRate,
      image_url: args.imageUrl,
      sort_order: nextSortOrder,
      item_type: args.itemType,
      allergens: args.allergens,
      nutritional_info: args.nutritionalInfo,
      preparation_time: args.preparationTime,
      dietary_restrictions: args.dietaryRestrictions,
      spice_level: args.spiceLevel,
      calories: args.calories,
      is_menu_only: args.isMenuOnly ?? false,
      is_available: args.isAvailable ?? true,
      is_popular: args.isPopular ?? false,
      created_at: now,
      updated_at: now,
    });

    // Try to complete the "create_first_item" or "menu_items" onboarding card
    await tryCompleteItemCard(ctx, args.restaurantId);

    return await ctx.db.get(itemId);
  },
});

/**
 * Update a menu item.
 *
 * @param restaurantId - The restaurant ID (for access control)
 * @param id - The item ID to update
 * @param price - Item price in euros (will be converted to cents for storage)
 * @param ...fields - Fields to update
 * @returns The updated item
 */
export const updateItem = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    id: v.id("items"),
    categoryId: v.optional(v.id("categories")),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    price: v.optional(v.number()), // Accepts euros, converted to cents for storage
    vatRate: v.optional(v.number()), // VAT %, 0-100; falls back to the restaurant default
    imageUrl: v.optional(v.string()),
    sortOrder: v.optional(v.number()),
    isAvailable: v.optional(v.boolean()),
    isPopular: v.optional(v.boolean()),
    isMenuOnly: v.optional(v.boolean()),
    itemType: v.optional(v.string()),
    allergens: v.optional(v.array(v.string())),
    nutritionalInfo: v.optional(v.any()),
    preparationTime: v.optional(v.number()),
    dietaryRestrictions: v.optional(v.array(v.string())),
    calories: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { user } = await requirePermission(ctx, args.restaurantId, "menu");

    const item = await ctx.db.get(args.id);
    if (!item || item.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Item not found",
      });
    }

    const updateData: Record<string, unknown> = {
      updated_at: Date.now(),
    };

    if (args.categoryId !== undefined) updateData.category_id = args.categoryId;
    if (args.name !== undefined) updateData.name = args.name;
    if (args.description !== undefined) updateData.description = args.description;
    if (args.price !== undefined) updateData.price = eurosToCents(args.price);
    if (args.vatRate !== undefined) {
      if (args.vatRate < 0 || args.vatRate > 100) {
        throw new ConvexError({ code: "BAD_REQUEST", message: "vatRate must be between 0 and 100" });
      }
      updateData.vat_rate = args.vatRate;
    }
    if (args.imageUrl !== undefined) updateData.image_url = args.imageUrl;
    if (args.sortOrder !== undefined) updateData.sort_order = args.sortOrder;
    if (args.isPopular !== undefined) updateData.is_popular = args.isPopular;
    if (args.isMenuOnly !== undefined) updateData.is_menu_only = args.isMenuOnly;
    if (args.itemType !== undefined) updateData.item_type = args.itemType;
    if (args.allergens !== undefined) updateData.allergens = args.allergens;
    if (args.nutritionalInfo !== undefined) updateData.nutritional_info = args.nutritionalInfo;
    if (args.preparationTime !== undefined) updateData.preparation_time = args.preparationTime;
    if (args.dietaryRestrictions !== undefined) updateData.dietary_restrictions = args.dietaryRestrictions;
    if (args.calories !== undefined) updateData.calories = args.calories;

    await ctx.db.patch(args.id, updateData);

    if (
      (args.price !== undefined && updateData.price !== item.price) ||
      (args.vatRate !== undefined && args.vatRate !== item.vat_rate)
    ) {
      // Stored cost margin is recomputed by the Menu policy on this fact.
      await emit(ctx, {
        aggregateType: "item",
        aggregateId: args.id,
        restaurantId: args.restaurantId,
        actor: { kind: "user", userId: user._id },
        fact: "ItemPriceChanged",
        payload: {
          previousPriceCents: item.price,
          newPriceCents: updateData.price ?? item.price,
          previousVatRate: item.vat_rate,
          newVatRate: args.vatRate ?? item.vat_rate,
        },
      });
    }

    // Availability has one writer (Menu service): a manual change wins over
    // and clears any auto-86 state.
    if (args.isAvailable !== undefined) {
      await setItemAvailability(ctx, {
        itemId: args.id,
        available: args.isAvailable,
        source: "manual",
        actor: { kind: "user", userId: user._id },
      });
    }

    return await ctx.db.get(args.id);
  },
});

/**
 * Delete a menu item.
 *
 * Also reorders remaining items in the category to fill the gap.
 *
 * @param restaurantId - The restaurant ID (for access control)
 * @param id - The item ID to delete
 * @returns Success indicator
 */
export const deleteItem = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    id: v.id("items"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const item = await ctx.db.get(args.id);
    if (!item || item.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Item not found",
      });
    }

    const deletedSortOrder = item.sort_order;
    const categoryId = item.category_id;

    // Delete all translations for this item
    const translations = await ctx.db
      .query("items_translations")
      .withIndex("by_item_id", (q) => q.eq("item_id", args.id))
      .collect();

    for (const translation of translations) {
      await ctx.db.delete(translation._id);
    }

    // Delete all option groups and their options for this item
    const optionGroups = await ctx.db
      .query("item_option_groups")
      .withIndex("by_item_id", (q) => q.eq("item_id", args.id))
      .collect();

    // Links, recipes and option recipes go with the item (spec 6.3 ItemDeleted).
    // Runs before the options are removed, as it reads them.
    await deleteItemCatalogDependents(ctx, args.id, optionGroups.map((group) => group._id));

    for (const group of optionGroups) {
      // Delete options for this group
      const options = await ctx.db
        .query("item_options")
        .withIndex("by_option_group_id", (q) => q.eq("option_group_id", group._id))
        .collect();

      for (const option of options) {
        // Delete option translations
        const optionTranslations = await ctx.db
          .query("item_options_translations")
          .withIndex("by_option_id", (q) => q.eq("option_id", option._id))
          .collect();
        for (const t of optionTranslations) {
          await ctx.db.delete(t._id);
        }
        await ctx.db.delete(option._id);
      }

      // Delete group translations
      const groupTranslations = await ctx.db
        .query("item_option_groups_translations")
        .withIndex("by_option_group_id", (q) => q.eq("option_group_id", group._id))
        .collect();
      for (const t of groupTranslations) {
        await ctx.db.delete(t._id);
      }

      await ctx.db.delete(group._id);
    }

    // Delete menu course items referencing this item
    const menuCourseItems = await ctx.db
      .query("menu_course_items")
      .withIndex("by_item_id", (q) => q.eq("item_id", args.id))
      .collect();

    for (const courseItem of menuCourseItems) {
      await ctx.db.delete(courseItem._id);
    }

    // Delete the item
    await ctx.db.delete(args.id);

    // Reorder remaining items in the category
    const itemsToReorder = await ctx.db
      .query("items")
      .withIndex("by_category_id", (q) => q.eq("category_id", categoryId))
      .filter((q) => q.gt(q.field("sort_order"), deletedSortOrder))
      .collect();

    for (const itemToReorder of itemsToReorder) {
      await ctx.db.patch(itemToReorder._id, {
        sort_order: itemToReorder.sort_order - 1,
        updated_at: Date.now(),
      });
    }

    return { success: true };
  },
});

/**
 * Reorder items within a category.
 *
 * @param restaurantId - The restaurant ID
 * @param categoryId - The category ID
 * @param orderedItemIds - Array of item IDs in new order
 * @returns Success indicator
 */
export const reorderItems = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    categoryId: v.id("categories"),
    orderedItemIds: v.array(v.id("items")),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const now = Date.now();

    for (let i = 0; i < args.orderedItemIds.length; i++) {
      const itemId = args.orderedItemIds[i];
      const item = await ctx.db.get(itemId);

      if (item && item.category_id === args.categoryId) {
        await ctx.db.patch(itemId, {
          sort_order: i,
          updated_at: now,
        });
      }
    }

    return { success: true };
  },
});

/**
 * Duplicate an item with its option groups and options.
 *
 * Creates a copy of the item with all its option groups and options.
 * Does NOT copy the image or translations.
 *
 * @param itemId - The item to duplicate
 * @param restaurantId - The restaurant ID
 * @param categoryId - The target category ID
 * @param newName - Name for the duplicated item
 * @returns The duplicated item
 */
export const duplicateItemWithOptions = mutation({
  args: {
    itemId: v.id("items"),
    restaurantId: v.id("restaurants"),
    categoryId: v.id("categories"),
    newName: v.string(),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const originalItem = await ctx.db.get(args.itemId);
    if (!originalItem || originalItem.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Item not found",
      });
    }

    const now = Date.now();
    const nextSortOrder = await getNextSortOrder(ctx, "items", "category_id", args.categoryId);

    // Create the duplicated item (without image)
    const duplicatedItemId = await ctx.db.insert("items", {
      restaurant_id: args.restaurantId,
      category_id: args.categoryId,
      name: args.newName,
      description: originalItem.description,
      price: originalItem.price,
      // Don't duplicate the image
      sort_order: nextSortOrder,
      is_available: originalItem.is_available,
      is_popular: false, // Reset popularity
      is_menu_only: originalItem.is_menu_only,
      item_type: originalItem.item_type,
      allergens: originalItem.allergens,
      dietary_restrictions: originalItem.dietary_restrictions,
      nutritional_info: originalItem.nutritional_info,
      preparation_time: originalItem.preparation_time,
      calories: originalItem.calories,
      spice_level: originalItem.spice_level,
      created_at: now,
      updated_at: now,
    });

    // Get and duplicate option groups
    const optionGroups = await ctx.db
      .query("item_option_groups")
      .withIndex("by_item_id", (q) => q.eq("item_id", args.itemId))
      .collect();

    for (const group of optionGroups) {
      const duplicatedGroupId = await ctx.db.insert("item_option_groups", {
        item_id: duplicatedItemId,
        restaurant_id: args.restaurantId,
        name: group.name,
        description: group.description,
        min_selections: group.min_selections,
        max_selections: group.max_selections,
        sort_order: group.sort_order,
        is_active: group.is_active,
        created_at: now,
        updated_at: now,
      });

      // Duplicate options within this group
      const options = await ctx.db
        .query("item_options")
        .withIndex("by_option_group_id", (q) => q.eq("option_group_id", group._id))
        .collect();

      for (const option of options) {
        await ctx.db.insert("item_options", {
          option_group_id: duplicatedGroupId,
          name: option.name,
          description: option.description,
          price_adjustment: option.price_adjustment,
          is_default: option.is_default,
          is_available: option.is_available,
          sort_order: option.sort_order,
          max_quantity: option.max_quantity,
          created_at: now,
          updated_at: now,
        });
      }
    }

    return await ctx.db.get(duplicatedItemId);
  },
});


import { ConvexError, v } from "convex/values";
import { mutation } from "../lib/server";
import { requirePermission } from "./permissions";
import { preparationTypeValidator } from "../schema";
import { tryCompleteCategoryCard } from "../actionCards";
import { getNextSortOrder } from "./menuCore";

// =============================================================================
// CATEGORY MUTATIONS
// =============================================================================

/**
 * Create a new category.
 *
 * Automatically assigns the next sort_order value.
 *
 * @param restaurantId - The restaurant ID
 * @param name - Category name
 * @param description - Optional category description
 * @param imageUrl - Optional image URL
 * @param preparationType - Optional: 'bar' or 'kitchen'
 * @param isActive - Whether the category is active (default: true)
 * @returns The created category
 */
export const createCategory = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    name: v.string(),
    description: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    sortOrder: v.optional(v.number()),
    preparationType: v.optional(preparationTypeValidator), // DEPRECATED: Use preparationZoneId instead
    preparationZoneId: v.optional(v.id("preparation_zones")),
    parentCategoryId: v.optional(v.id("categories")),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    // Validate preparation_zone_id belongs to this restaurant if provided
    if (args.preparationZoneId) {
      const zone = await ctx.db.get(args.preparationZoneId);
      if (!zone || zone.restaurant_id !== args.restaurantId) {
        throw new ConvexError({
          code: "INVALID_ARGUMENT",
          message: "Invalid preparation zone",
        });
      }
    }

    // Validate parent category if provided
    if (args.parentCategoryId) {
      const parentCategory = await ctx.db.get(args.parentCategoryId);
      if (!parentCategory || parentCategory.restaurant_id !== args.restaurantId) {
        throw new ConvexError({
          code: "INVALID_ARGUMENT",
          message: "Parent category not found or belongs to a different restaurant",
        });
      }
      // Prevent nesting beyond 1 level: parent must be a top-level category
      if (parentCategory.parent_category_id) {
        throw new ConvexError({
          code: "INVALID_ARGUMENT",
          message: "Cannot nest subcategories more than one level deep",
        });
      }
    }

    const now = Date.now();

    // Sort order scoped: subcategories sort within their parent, top-level among top-level
    let nextSortOrder: number;
    if (args.sortOrder !== undefined) {
      nextSortOrder = args.sortOrder;
    } else if (args.parentCategoryId) {
      // Get next sort order among siblings (subcategories of same parent)
      const siblings = await ctx.db
        .query("categories")
        .withIndex("by_parent_category", (q) => q.eq("parent_category_id", args.parentCategoryId!))
        .collect();
      nextSortOrder = siblings.reduce((max, cat) => Math.max(max, cat.sort_order ?? 0), -1) + 1;
    } else {
      nextSortOrder = await getNextSortOrder(ctx, "categories", "restaurant_id", args.restaurantId);
    }

    const categoryId = await ctx.db.insert("categories", {
      restaurant_id: args.restaurantId,
      parent_category_id: args.parentCategoryId,
      name: args.name,
      description: args.description,
      image_url: args.imageUrl,
      sort_order: nextSortOrder,
      preparation_type: args.preparationType,
      preparation_zone_id: args.preparationZoneId,
      is_active: args.isActive ?? true,
      created_at: now,
      updated_at: now,
    });

    // Try to complete the "create_category" onboarding card
    await tryCompleteCategoryCard(ctx, args.restaurantId);

    return await ctx.db.get(categoryId);
  },
});

/**
 * Update a category.
 *
 * @param restaurantId - The restaurant ID (for access control)
 * @param id - The category ID to update
 * @param ...fields - Fields to update
 * @returns The updated category
 */
export const updateCategory = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    id: v.id("categories"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    sortOrder: v.optional(v.number()),
    isActive: v.optional(v.boolean()),
    preparationType: v.optional(v.union(preparationTypeValidator, v.null())), // DEPRECATED: Use preparationZoneId
    preparationZoneId: v.optional(v.union(v.id("preparation_zones"), v.null())),
    parentCategoryId: v.optional(v.union(v.id("categories"), v.null())),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const category = await ctx.db.get(args.id);
    if (!category || category.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Category not found",
      });
    }

    // Validate preparation_zone_id belongs to this restaurant if provided
    if (args.preparationZoneId !== undefined && args.preparationZoneId !== null) {
      const zone = await ctx.db.get(args.preparationZoneId);
      if (!zone || zone.restaurant_id !== args.restaurantId) {
        throw new ConvexError({
          code: "INVALID_ARGUMENT",
          message: "Invalid preparation zone",
        });
      }
    }

    // Validate parent category change
    if (args.parentCategoryId !== undefined) {
      if (args.parentCategoryId !== null) {
        const parentCategory = await ctx.db.get(args.parentCategoryId);
        if (!parentCategory || parentCategory.restaurant_id !== args.restaurantId) {
          throw new ConvexError({
            code: "INVALID_ARGUMENT",
            message: "Parent category not found or belongs to a different restaurant",
          });
        }
        // Prevent nesting beyond 1 level
        if (parentCategory.parent_category_id) {
          throw new ConvexError({
            code: "INVALID_ARGUMENT",
            message: "Cannot nest subcategories more than one level deep",
          });
        }
        // Prevent setting self as parent
        if (args.parentCategoryId === args.id) {
          throw new ConvexError({
            code: "INVALID_ARGUMENT",
            message: "A category cannot be its own parent",
          });
        }
      }

      // If making this a subcategory, check it has no subcategories of its own
      if (args.parentCategoryId !== null) {
        const existingSubcategories = await ctx.db
          .query("categories")
          .withIndex("by_parent_category", (q) => q.eq("parent_category_id", args.id))
          .first();
        if (existingSubcategories) {
          throw new ConvexError({
            code: "INVALID_ARGUMENT",
            message: "Cannot make this a subcategory because it already has subcategories",
          });
        }
      }
    }

    const updateData: Record<string, unknown> = {
      updated_at: Date.now(),
    };

    if (args.name !== undefined) updateData.name = args.name;
    if (args.description !== undefined) updateData.description = args.description;
    if (args.imageUrl !== undefined) updateData.image_url = args.imageUrl;
    if (args.sortOrder !== undefined) updateData.sort_order = args.sortOrder;
    if (args.isActive !== undefined) updateData.is_active = args.isActive;
    if (args.preparationType !== undefined) updateData.preparation_type = args.preparationType;
    if (args.preparationZoneId !== undefined) updateData.preparation_zone_id = args.preparationZoneId;
    if (args.parentCategoryId !== undefined) updateData.parent_category_id = args.parentCategoryId ?? undefined;

    await ctx.db.patch(args.id, updateData);

    return await ctx.db.get(args.id);
  },
});

/**
 * Delete a category.
 *
 * Also reorders remaining categories to fill the gap.
 *
 * @param restaurantId - The restaurant ID (for access control)
 * @param id - The category ID to delete
 * @returns Success indicator
 */
export const deleteCategory = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    id: v.id("categories"),
    /** Where the category's items go; without it a non-empty category is refused. */
    moveItemsToCategoryId: v.optional(v.id("categories")),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const category = await ctx.db.get(args.id);
    if (!category || category.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Category not found",
      });
    }

    // Check if this top-level category has subcategories
    const subcategories = await ctx.db
      .query("categories")
      .withIndex("by_parent_category", (q) => q.eq("parent_category_id", args.id))
      .collect();

    if (subcategories.length > 0) {
      throw new ConvexError({
        code: "INVALID_ARGUMENT",
        message: "Cannot delete a category that has subcategories. Delete or move subcategories first.",
      });
    }

    // Items never get orphaned (spec 6.3 CategoryDeleted).
    const items = await ctx.db
      .query("items")
      .withIndex("by_category_id", (q) => q.eq("category_id", args.id))
      .collect();
    if (items.length > 0) {
      if (!args.moveItemsToCategoryId) {
        throw new ConvexError({
          code: "INVALID_ARGUMENT",
          message: "Cannot delete a category that still has " + items.length + " item(s). Move them first or pass moveItemsToCategoryId.",
        });
      }
      const target = await ctx.db.get(args.moveItemsToCategoryId);
      if (!target || target.restaurant_id !== args.restaurantId || target._id === args.id) {
        throw new ConvexError({ code: "NOT_FOUND", message: "Target category not found" });
      }
      const now = Date.now();
      for (const item of items) {
        await ctx.db.patch(item._id, { category_id: target._id, updated_at: now });
      }
    }
    const deletedSortOrder = category.sort_order;
    const parentCategoryId = category.parent_category_id;

    // Delete all translations for this category
    const translations = await ctx.db
      .query("categories_translations")
      .withIndex("by_category_id", (q) => q.eq("category_id", args.id))
      .collect();

    for (const translation of translations) {
      await ctx.db.delete(translation._id);
    }

    // Delete the category
    await ctx.db.delete(args.id);

    // Reorder remaining sibling categories (same parent level)
    let categoriesToReorder;
    if (parentCategoryId) {
      // Reorder subcategories within the same parent
      categoriesToReorder = await ctx.db
        .query("categories")
        .withIndex("by_parent_category", (q) => q.eq("parent_category_id", parentCategoryId))
        .filter((q) => q.gt(q.field("sort_order"), deletedSortOrder))
        .collect();
    } else {
      // Reorder top-level categories
      categoriesToReorder = await ctx.db
        .query("categories")
        .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
        .filter((q) =>
          q.and(
            q.gt(q.field("sort_order"), deletedSortOrder),
            q.eq(q.field("parent_category_id"), undefined)
          )
        )
        .collect();
    }

    for (const cat of categoriesToReorder) {
      await ctx.db.patch(cat._id, {
        sort_order: cat.sort_order - 1,
        updated_at: Date.now(),
      });
    }

    return { success: true };
  },
});

/**
 * Reorder categories.
 *
 * @param restaurantId - The restaurant ID
 * @param orderedCategoryIds - Array of category IDs in new order
 * @returns Success indicator
 */
export const reorderCategories = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    orderedCategoryIds: v.array(v.id("categories")),
    parentCategoryId: v.optional(v.id("categories")),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const now = Date.now();

    for (let i = 0; i < args.orderedCategoryIds.length; i++) {
      const categoryId = args.orderedCategoryIds[i];
      const category = await ctx.db.get(categoryId);

      if (category && category.restaurant_id === args.restaurantId) {
        await ctx.db.patch(categoryId, {
          sort_order: i,
          updated_at: now,
        });
      }
    }

    return { success: true };
  },
});

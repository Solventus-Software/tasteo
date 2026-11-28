import { ConvexError, v } from "convex/values";
import { mutation } from "../lib/server";
import { requirePermission } from "./permissions";
import { structuredMenuKindValidator } from "../schema";
import { checkResourceLimit, getRestaurantPlanTier } from "./featureGates";
import { getPlanLimits } from "./planLimits";
import { eurosToCents } from "./currency";
import { tryCompleteStructuredMenuCard } from "../actionCards";
import { getNextSortOrder } from "./menuCore";

// =============================================================================
// STRUCTURED MENU MUTATIONS
// =============================================================================

/**
 * Create a new structured menu.
 *
 * @param restaurantId - The restaurant ID
 * @param name - Menu name
 * @param price - Menu price
 * @param kind - 'fixed' or 'selection'
 * @param isActive - Whether the menu is active
 * @param ...other fields - Optional configuration
 * @returns The created structured menu
 */
export const createStructuredMenu = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    name: v.string(),
    description: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    price: v.number(), // Price in euros from the form, will be converted to cents
    kind: structuredMenuKindValidator,
    isActive: v.boolean(),
    sortOrder: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    // Check Pro-only feature: structured menus
    const tier = await getRestaurantPlanTier(ctx, args.restaurantId);
    const limits = getPlanLimits(tier);
    if (!limits.canCreateStructuredMenus) {
      throw new ConvexError({
        code: "PRO_FEATURE_REQUIRED",
        message: "Los menús estructurados requieren una suscripción Pro.",
        featureName: "structured_menus",
        upgradeRequired: true,
      });
    }

    // Check plan limit for menus (structured menus)
    const { canAdd, currentCount, limit } = await checkResourceLimit(
      ctx,
      args.restaurantId,
      "menus"
    );
    if (!canAdd) {
      throw new ConvexError({
        code: "PLAN_LIMIT_EXCEEDED",
        message: `Has alcanzado el límite de menús (${currentCount}/${limit}). Actualiza a Pro para menús ilimitados.`,
        currentCount,
        limit,
        tier,
        upgradeRequired: true,
      });
    }

    const now = Date.now();
    const nextSortOrder = args.sortOrder ?? await getNextSortOrder(ctx, "structured_menus", "restaurant_id", args.restaurantId);

    // Convert price from euros to cents for storage
    const priceInCents = eurosToCents(args.price);

    const menuId = await ctx.db.insert("structured_menus", {
      restaurant_id: args.restaurantId,
      name: args.name,
      description: args.description,
      image_url: args.imageUrl,
      price: priceInCents,
      kind: args.kind,
      is_active: args.isActive,
      sort_order: nextSortOrder,
      created_at: now,
      updated_at: now,
    });

    // Try to complete the "create_structured_menu" onboarding card
    await tryCompleteStructuredMenuCard(ctx, args.restaurantId);

    return await ctx.db.get(menuId);
  },
});

/**
 * Update a structured menu.
 *
 * @param restaurantId - The restaurant ID
 * @param id - The structured menu ID
 * @param ...fields - Fields to update
 * @returns The updated structured menu
 */
export const updateStructuredMenu = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    id: v.id("structured_menus"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    price: v.optional(v.number()), // Price in euros from the form, will be converted to cents
    kind: v.optional(structuredMenuKindValidator),
    isActive: v.optional(v.boolean()),
    sortOrder: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const menu = await ctx.db.get(args.id);
    if (!menu || menu.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Structured menu not found",
      });
    }

    const updateData: Record<string, unknown> = {
      updated_at: Date.now(),
    };

    if (args.name !== undefined) updateData.name = args.name;
    if (args.description !== undefined) updateData.description = args.description;
    if (args.imageUrl !== undefined) updateData.image_url = args.imageUrl;
    // Convert price from euros to cents for storage
    if (args.price !== undefined) updateData.price = eurosToCents(args.price);
    if (args.kind !== undefined) updateData.kind = args.kind;
    if (args.isActive !== undefined) updateData.is_active = args.isActive;
    if (args.sortOrder !== undefined) updateData.sort_order = args.sortOrder;

    await ctx.db.patch(args.id, updateData);

    return await ctx.db.get(args.id);
  },
});

/**
 * Delete a structured menu.
 *
 * Also deletes all courses, course items, and translations.
 *
 * @param restaurantId - The restaurant ID
 * @param id - The structured menu ID
 * @returns Success indicator
 */
export const deleteStructuredMenu = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    id: v.id("structured_menus"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const menu = await ctx.db.get(args.id);
    if (!menu || menu.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Structured menu not found",
      });
    }

    const deletedSortOrder = menu.sort_order;

    // Get all courses for this menu
    const courses = await ctx.db
      .query("menu_courses")
      .withIndex("by_structured_menu_id", (q) => q.eq("structured_menu_id", args.id))
      .collect();

    for (const course of courses) {
      // Delete course items
      const courseItems = await ctx.db
        .query("menu_course_items")
        .withIndex("by_course_id", (q) => q.eq("course_id", course._id))
        .collect();

      for (const courseItem of courseItems) {
        await ctx.db.delete(courseItem._id);
      }

      // Delete course translations
      const courseTranslations = await ctx.db
        .query("menu_courses_translations")
        .withIndex("by_menu_course_id", (q) => q.eq("menu_course_id", course._id))
        .collect();

      for (const t of courseTranslations) {
        await ctx.db.delete(t._id);
      }

      // Delete the course
      await ctx.db.delete(course._id);
    }

    // Delete menu translations
    const menuTranslations = await ctx.db
      .query("structured_menus_translations")
      .withIndex("by_structured_menu_id", (q) => q.eq("structured_menu_id", args.id))
      .collect();

    for (const t of menuTranslations) {
      await ctx.db.delete(t._id);
    }

    // Delete the menu
    await ctx.db.delete(args.id);

    // Reorder remaining menus
    const menusToReorder = await ctx.db
      .query("structured_menus")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .filter((q) => q.gt(q.field("sort_order"), deletedSortOrder))
      .collect();

    for (const menuToReorder of menusToReorder) {
      await ctx.db.patch(menuToReorder._id, {
        sort_order: menuToReorder.sort_order - 1,
        updated_at: Date.now(),
      });
    }

    return { success: true };
  },
});

/**
 * Reorder structured menus.
 *
 * @param restaurantId - The restaurant ID
 * @param orderedMenuIds - Array of menu IDs in new order
 * @returns Success indicator
 */
export const reorderStructuredMenus = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    orderedMenuIds: v.array(v.id("structured_menus")),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const now = Date.now();

    for (let i = 0; i < args.orderedMenuIds.length; i++) {
      const menuId = args.orderedMenuIds[i];
      const menu = await ctx.db.get(menuId);

      if (menu && menu.restaurant_id === args.restaurantId) {
        await ctx.db.patch(menuId, {
          sort_order: i,
          updated_at: now,
        });
      }
    }

    return { success: true };
  },
});

/**
 * Duplicate a structured menu with its courses and course items.
 *
 * @param menuId - The menu to duplicate
 * @param restaurantId - The restaurant ID
 * @param newName - Name for the duplicated menu
 * @returns The duplicated menu
 */
export const duplicateStructuredMenuWithCourses = mutation({
  args: {
    menuId: v.id("structured_menus"),
    restaurantId: v.id("restaurants"),
    newName: v.string(),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const originalMenu = await ctx.db.get(args.menuId);
    if (!originalMenu || originalMenu.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Structured menu not found",
      });
    }

    const now = Date.now();
    const nextSortOrder = await getNextSortOrder(ctx, "structured_menus", "restaurant_id", args.restaurantId);

    // Create the duplicated menu (without image)
    const duplicatedMenuId = await ctx.db.insert("structured_menus", {
      restaurant_id: args.restaurantId,
      name: args.newName,
      description: originalMenu.description,
      price: originalMenu.price,
      kind: originalMenu.kind,
      is_active: originalMenu.is_active,
      sort_order: nextSortOrder,
      created_at: now,
      updated_at: now,
    });

    // Get and duplicate courses
    const courses = await ctx.db
      .query("menu_courses")
      .withIndex("by_structured_menu_id", (q) => q.eq("structured_menu_id", args.menuId))
      .collect();

    for (const course of courses) {
      const duplicatedCourseId = await ctx.db.insert("menu_courses", {
        structured_menu_id: duplicatedMenuId,
        name: course.name,
        description: course.description,
        course_type: course.course_type,
        course_order: course.course_order,
        is_required: course.is_required,
        min_selections: course.min_selections,
        max_selections: course.max_selections,
        created_at: now,
        updated_at: now,
      });

      // Duplicate course items
      const courseItems = await ctx.db
        .query("menu_course_items")
        .withIndex("by_course_id", (q) => q.eq("course_id", course._id))
        .collect();

      for (const courseItem of courseItems) {
        await ctx.db.insert("menu_course_items", {
          course_id: duplicatedCourseId,
          item_id: courseItem.item_id,
          sort_order: courseItem.sort_order,
          created_at: now,
          updated_at: now,
        });
      }
    }

    return await ctx.db.get(duplicatedMenuId);
  },
});


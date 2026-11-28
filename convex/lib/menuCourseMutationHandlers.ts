import { ConvexError, v } from "convex/values";
import { mutation } from "../lib/server";
import { requirePermission } from "./permissions";

// =============================================================================
// MENU COURSE MUTATIONS
// =============================================================================

/**
 * Create a new menu course.
 *
 * @param restaurantId - The restaurant ID
 * @param structuredMenuId - The structured menu ID
 * @param name - Course name
 * @param courseType - Course type (e.g., 'appetizer', 'main', 'dessert')
 * @param courseOrder - Position in the menu
 * @param ...other fields - Optional configuration
 * @returns The created course
 */
export const createMenuCourse = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    structuredMenuId: v.id("structured_menus"),
    name: v.string(),
    description: v.optional(v.string()),
    courseType: v.string(),
    courseOrder: v.number(),
    isRequired: v.optional(v.boolean()),
    minSelections: v.optional(v.number()),
    maxSelections: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    // Verify the menu belongs to this restaurant
    const menu = await ctx.db.get(args.structuredMenuId);
    if (!menu || menu.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Structured menu not found",
      });
    }

    const now = Date.now();

    const courseId = await ctx.db.insert("menu_courses", {
      structured_menu_id: args.structuredMenuId,
      name: args.name,
      description: args.description,
      course_type: args.courseType,
      course_order: args.courseOrder,
      is_required: args.isRequired,
      min_selections: args.minSelections,
      max_selections: args.maxSelections,
      created_at: now,
      updated_at: now,
    });

    return await ctx.db.get(courseId);
  },
});

/**
 * Update a menu course.
 *
 * @param restaurantId - The restaurant ID
 * @param id - The course ID
 * @param ...fields - Fields to update
 * @returns The updated course
 */
export const updateMenuCourse = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    id: v.id("menu_courses"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    courseType: v.optional(v.string()),
    courseOrder: v.optional(v.number()),
    isRequired: v.optional(v.boolean()),
    minSelections: v.optional(v.number()),
    maxSelections: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const course = await ctx.db.get(args.id);
    if (!course) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Menu course not found",
      });
    }

    // Verify the course belongs to a menu in this restaurant
    const menu = await ctx.db.get(course.structured_menu_id);
    if (!menu || menu.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Menu course not found",
      });
    }

    const updateData: Record<string, unknown> = {
      updated_at: Date.now(),
    };

    if (args.name !== undefined) updateData.name = args.name;
    if (args.description !== undefined) updateData.description = args.description;
    if (args.courseType !== undefined) updateData.course_type = args.courseType;
    if (args.courseOrder !== undefined) updateData.course_order = args.courseOrder;
    if (args.isRequired !== undefined) updateData.is_required = args.isRequired;
    if (args.minSelections !== undefined) updateData.min_selections = args.minSelections;
    if (args.maxSelections !== undefined) updateData.max_selections = args.maxSelections;

    await ctx.db.patch(args.id, updateData);

    return await ctx.db.get(args.id);
  },
});

/**
 * Delete a menu course.
 *
 * Also deletes all course items and translations.
 *
 * @param restaurantId - The restaurant ID
 * @param id - The course ID
 * @returns Success indicator
 */
export const deleteMenuCourse = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    id: v.id("menu_courses"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const course = await ctx.db.get(args.id);
    if (!course) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Menu course not found",
      });
    }

    // Verify the course belongs to a menu in this restaurant
    const menu = await ctx.db.get(course.structured_menu_id);
    if (!menu || menu.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Menu course not found",
      });
    }

    // Delete course items
    const courseItems = await ctx.db
      .query("menu_course_items")
      .withIndex("by_course_id", (q) => q.eq("course_id", args.id))
      .collect();

    for (const courseItem of courseItems) {
      await ctx.db.delete(courseItem._id);
    }

    // Delete course translations
    const translations = await ctx.db
      .query("menu_courses_translations")
      .withIndex("by_menu_course_id", (q) => q.eq("menu_course_id", args.id))
      .collect();

    for (const t of translations) {
      await ctx.db.delete(t._id);
    }

    // Delete the course
    await ctx.db.delete(args.id);

    return { success: true };
  },
});

/**
 * Reorder courses within a structured menu.
 *
 * @param restaurantId - The restaurant ID
 * @param structuredMenuId - The structured menu ID
 * @param orderedCourseIds - Array of course IDs in new order
 * @returns Success indicator
 */
export const reorderMenuCourses = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    structuredMenuId: v.id("structured_menus"),
    orderedCourseIds: v.array(v.id("menu_courses")),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const now = Date.now();

    for (let i = 0; i < args.orderedCourseIds.length; i++) {
      const courseId = args.orderedCourseIds[i];
      const course = await ctx.db.get(courseId);

      if (course && course.structured_menu_id === args.structuredMenuId) {
        await ctx.db.patch(courseId, {
          course_order: i,
          updated_at: now,
        });
      }
    }

    return { success: true };
  },
});

/**
 * Add an item to a course.
 *
 * @param restaurantId - The restaurant ID
 * @param courseId - The course ID
 * @param itemId - The item ID to add
 * @param sortOrder - Optional position
 * @returns The created course item
 */
export const addItemToCourse = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    courseId: v.id("menu_courses"),
    itemId: v.id("items"),
    sortOrder: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const course = await ctx.db.get(args.courseId);
    if (!course) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Menu course not found",
      });
    }

    // Verify the course belongs to a menu in this restaurant
    const menu = await ctx.db.get(course.structured_menu_id);
    if (!menu || menu.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Menu course not found",
      });
    }

    const now = Date.now();

    const courseItemId = await ctx.db.insert("menu_course_items", {
      course_id: args.courseId,
      item_id: args.itemId,
      sort_order: args.sortOrder,
      created_at: now,
      updated_at: now,
    });

    return await ctx.db.get(courseItemId);
  },
});

/**
 * Remove an item from a course.
 *
 * @param restaurantId - The restaurant ID
 * @param courseItemId - The course item ID to remove
 * @returns Success indicator
 */
export const removeItemFromCourse = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    courseItemId: v.id("menu_course_items"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const courseItem = await ctx.db.get(args.courseItemId);
    if (!courseItem) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Course item not found",
      });
    }

    // Verify the course belongs to a menu in this restaurant
    const course = await ctx.db.get(courseItem.course_id);
    if (!course) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Menu course not found",
      });
    }

    const menu = await ctx.db.get(course.structured_menu_id);
    if (!menu || menu.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Menu course not found",
      });
    }

    await ctx.db.delete(args.courseItemId);

    return { success: true };
  },
});

/**
 * Reorder items within a course.
 *
 * @param restaurantId - The restaurant ID
 * @param courseId - The course ID
 * @param orderedCourseItemIds - Array of course item IDs in new order
 * @returns Success indicator
 */
export const reorderCourseItems = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    courseId: v.id("menu_courses"),
    orderedCourseItemIds: v.array(v.id("menu_course_items")),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    for (let i = 0; i < args.orderedCourseItemIds.length; i++) {
      const courseItemId = args.orderedCourseItemIds[i];
      const courseItem = await ctx.db.get(courseItemId);

      if (courseItem && courseItem.course_id === args.courseId) {
        await ctx.db.patch(courseItemId, {
          sort_order: i,
        });
      }
    }

    return { success: true };
  },
});

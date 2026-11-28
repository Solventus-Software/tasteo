import { ConvexError, v } from "convex/values";
import { mutation } from "../lib/server";
import { requirePermission } from "./permissions";
import { languageCodeValidator } from "../schema";

// =============================================================================
// TRANSLATION MUTATIONS
// =============================================================================

/**
 * Create a translation for a category.
 *
 * @param restaurantId - The restaurant ID (for access control)
 * @param categoryId - The category to translate
 * @param languageCode - The language code (es, en, fr, etc.)
 * @param name - Translated name
 * @param description - Optional translated description
 * @returns The created translation
 */
export const createCategoryTranslation = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    categoryId: v.id("categories"),
    languageCode: languageCodeValidator,
    name: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    // Verify category belongs to this restaurant
    const category = await ctx.db.get(args.categoryId);
    if (!category || category.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Category not found",
      });
    }

    // Check if translation already exists
    const existing = await ctx.db
      .query("categories_translations")
      .withIndex("by_category_and_language", (q) =>
        q.eq("category_id", args.categoryId).eq("language_code", args.languageCode)
      )
      .unique();

    if (existing) {
      throw new ConvexError({
        code: "CONFLICT",
        message: `Translation for ${args.languageCode} already exists`,
      });
    }

    const now = Date.now();

    const translationId = await ctx.db.insert("categories_translations", {
      category_id: args.categoryId,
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
 * Update a category translation.
 *
 * @param restaurantId - The restaurant ID (for access control)
 * @param id - The translation ID
 * @param categoryId - The category ID (for verification)
 * @param name - Optional new translated name
 * @param description - Optional new translated description
 * @returns The updated translation
 */
export const updateCategoryTranslation = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    id: v.id("categories_translations"),
    categoryId: v.id("categories"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    // Verify category belongs to this restaurant
    const category = await ctx.db.get(args.categoryId);
    if (!category || category.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Category not found",
      });
    }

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
 * Delete a category translation.
 *
 * @param restaurantId - The restaurant ID (for access control)
 * @param id - The translation ID
 * @param categoryId - The category ID (for verification)
 * @returns Success indicator
 */
export const deleteCategoryTranslation = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    id: v.id("categories_translations"),
    categoryId: v.id("categories"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    // Verify category belongs to this restaurant
    const category = await ctx.db.get(args.categoryId);
    if (!category || category.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Category not found",
      });
    }

    await ctx.db.delete(args.id);

    return { success: true };
  },
});

/**
 * Batch update translations for a category.
 *
 * Creates or updates translations for multiple languages at once.
 *
 * @param restaurantId - The restaurant ID
 * @param categoryId - The category to translate
 * @param translations - Array of {language_code, name, description}
 * @returns Object with translations array and success indicator
 */
export const batchUpdateCategoryTranslations = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    categoryId: v.id("categories"),
    translations: v.array(
      v.object({
        language_code: languageCodeValidator,
        name: v.string(),
        description: v.optional(v.string()),
      })
    ),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    // Verify category belongs to this restaurant
    const category = await ctx.db.get(args.categoryId);
    if (!category || category.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Category not found",
      });
    }

    const now = Date.now();
    const results = [];

    for (const translation of args.translations) {
      // Check if translation exists
      const existing = await ctx.db
        .query("categories_translations")
        .withIndex("by_category_and_language", (q) =>
          q.eq("category_id", args.categoryId).eq("language_code", translation.language_code)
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
        const id = await ctx.db.insert("categories_translations", {
          category_id: args.categoryId,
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
 * Create a translation for an item.
 */
export const createItemTranslation = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    itemId: v.id("items"),
    languageCode: languageCodeValidator,
    name: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const item = await ctx.db.get(args.itemId);
    if (!item || item.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Item not found",
      });
    }

    const existing = await ctx.db
      .query("items_translations")
      .withIndex("by_item_and_language", (q) =>
        q.eq("item_id", args.itemId).eq("language_code", args.languageCode)
      )
      .unique();

    if (existing) {
      throw new ConvexError({
        code: "CONFLICT",
        message: `Translation for ${args.languageCode} already exists`,
      });
    }

    const now = Date.now();

    const translationId = await ctx.db.insert("items_translations", {
      item_id: args.itemId,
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
 * Update an item translation.
 */
export const updateItemTranslation = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    id: v.id("items_translations"),
    itemId: v.id("items"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const item = await ctx.db.get(args.itemId);
    if (!item || item.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Item not found",
      });
    }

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
 * Delete an item translation.
 */
export const deleteItemTranslation = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    id: v.id("items_translations"),
    itemId: v.id("items"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const item = await ctx.db.get(args.itemId);
    if (!item || item.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Item not found",
      });
    }

    await ctx.db.delete(args.id);

    return { success: true };
  },
});

/**
 * Batch update translations for an item.
 */
export const batchUpdateItemTranslations = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    itemId: v.id("items"),
    translations: v.array(
      v.object({
        language_code: languageCodeValidator,
        name: v.string(),
        description: v.optional(v.string()),
      })
    ),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const item = await ctx.db.get(args.itemId);
    if (!item || item.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Item not found",
      });
    }

    const now = Date.now();
    const results = [];

    for (const translation of args.translations) {
      const existing = await ctx.db
        .query("items_translations")
        .withIndex("by_item_and_language", (q) =>
          q.eq("item_id", args.itemId).eq("language_code", translation.language_code)
        )
        .unique();

      if (existing) {
        await ctx.db.patch(existing._id, {
          name: translation.name,
          description: translation.description,
          updated_at: now,
        });
        results.push(await ctx.db.get(existing._id));
      } else {
        const id = await ctx.db.insert("items_translations", {
          item_id: args.itemId,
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
 * Create a translation for a structured menu.
 */
export const createStructuredMenuTranslation = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    structuredMenuId: v.id("structured_menus"),
    languageCode: languageCodeValidator,
    name: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const menu = await ctx.db.get(args.structuredMenuId);
    if (!menu || menu.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Structured menu not found",
      });
    }

    const existing = await ctx.db
      .query("structured_menus_translations")
      .withIndex("by_structured_menu_and_language", (q) =>
        q.eq("structured_menu_id", args.structuredMenuId).eq("language_code", args.languageCode)
      )
      .unique();

    if (existing) {
      throw new ConvexError({
        code: "CONFLICT",
        message: `Translation for ${args.languageCode} already exists`,
      });
    }

    const now = Date.now();

    const translationId = await ctx.db.insert("structured_menus_translations", {
      structured_menu_id: args.structuredMenuId,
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
 * Update a structured menu translation.
 */
export const updateStructuredMenuTranslation = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    id: v.id("structured_menus_translations"),
    structuredMenuId: v.id("structured_menus"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const menu = await ctx.db.get(args.structuredMenuId);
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

    await ctx.db.patch(args.id, updateData);

    return await ctx.db.get(args.id);
  },
});

/**
 * Delete a structured menu translation.
 */
export const deleteStructuredMenuTranslation = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    id: v.id("structured_menus_translations"),
    structuredMenuId: v.id("structured_menus"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const menu = await ctx.db.get(args.structuredMenuId);
    if (!menu || menu.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Structured menu not found",
      });
    }

    await ctx.db.delete(args.id);

    return { success: true };
  },
});

/**
 * Batch update translations for a structured menu.
 */
export const batchUpdateStructuredMenuTranslations = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    structuredMenuId: v.id("structured_menus"),
    translations: v.array(
      v.object({
        language_code: languageCodeValidator,
        name: v.string(),
        description: v.optional(v.string()),
      })
    ),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    const menu = await ctx.db.get(args.structuredMenuId);
    if (!menu || menu.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Structured menu not found",
      });
    }

    const now = Date.now();
    const results = [];

    for (const translation of args.translations) {
      const existing = await ctx.db
        .query("structured_menus_translations")
        .withIndex("by_structured_menu_and_language", (q) =>
          q.eq("structured_menu_id", args.structuredMenuId).eq("language_code", translation.language_code)
        )
        .unique();

      if (existing) {
        await ctx.db.patch(existing._id, {
          name: translation.name,
          description: translation.description,
          updated_at: now,
        });
        results.push(await ctx.db.get(existing._id));
      } else {
        const id = await ctx.db.insert("structured_menus_translations", {
          structured_menu_id: args.structuredMenuId,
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
 * Create a translation for a menu course.
 */
export const createMenuCourseTranslation = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    menuCourseId: v.id("menu_courses"),
    languageCode: languageCodeValidator,
    name: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    // Verify the course belongs to a menu in this restaurant
    const course = await ctx.db.get(args.menuCourseId);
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

    const existing = await ctx.db
      .query("menu_courses_translations")
      .withIndex("by_menu_course_and_language", (q) =>
        q.eq("menu_course_id", args.menuCourseId).eq("language_code", args.languageCode)
      )
      .unique();

    if (existing) {
      throw new ConvexError({
        code: "CONFLICT",
        message: `Translation for ${args.languageCode} already exists`,
      });
    }

    const now = Date.now();

    const translationId = await ctx.db.insert("menu_courses_translations", {
      menu_course_id: args.menuCourseId,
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
 * Update a menu course translation.
 */
export const updateMenuCourseTranslation = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    id: v.id("menu_courses_translations"),
    menuCourseId: v.id("menu_courses"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    // Verify the course belongs to a menu in this restaurant
    const course = await ctx.db.get(args.menuCourseId);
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
 * Delete a menu course translation.
 */
export const deleteMenuCourseTranslation = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    id: v.id("menu_courses_translations"),
    menuCourseId: v.id("menu_courses"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    // Verify the course belongs to a menu in this restaurant
    const course = await ctx.db.get(args.menuCourseId);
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

    await ctx.db.delete(args.id);

    return { success: true };
  },
});

/**
 * Batch update translations for a menu course.
 */
export const batchUpdateMenuCourseTranslations = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    menuCourseId: v.id("menu_courses"),
    translations: v.array(
      v.object({
        language_code: languageCodeValidator,
        name: v.string(),
        description: v.optional(v.string()),
      })
    ),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "menu");

    // Verify the course belongs to a menu in this restaurant
    const course = await ctx.db.get(args.menuCourseId);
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

    const now = Date.now();
    const results = [];

    for (const translation of args.translations) {
      const existing = await ctx.db
        .query("menu_courses_translations")
        .withIndex("by_menu_course_and_language", (q) =>
          q.eq("menu_course_id", args.menuCourseId).eq("language_code", translation.language_code)
        )
        .unique();

      if (existing) {
        await ctx.db.patch(existing._id, {
          name: translation.name,
          description: translation.description,
          updated_at: now,
        });
        results.push(await ctx.db.get(existing._id));
      } else {
        const id = await ctx.db.insert("menu_courses_translations", {
          menu_course_id: args.menuCourseId,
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


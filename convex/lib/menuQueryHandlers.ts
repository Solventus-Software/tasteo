import { ConvexError, v } from "convex/values";
import { query } from "../lib/server";
import { Doc } from "../_generated/dataModel";
import { requireRestaurantAccess } from "./permissions";
import {
  getCategoryTranslations,
  getItemTranslations,
  getItemsForCategory,
  getMenuCourseItemsForItem,
  type Category,
  type StructuredMenu,
} from "./menuCore";

// =============================================================================
// QUERIES
// =============================================================================

/**
 * Get complete menu structure for a restaurant.
 *
 * Returns categories with nested items and structured menus with courses.
 * This is the primary query for the menu editor.
 *
 * @param restaurantId - The restaurant ID
 * @returns Object with categories and structuredMenus arrays
 */
export const getCompleteMenu = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    // Fetch all active categories with translations
    const allCategories = await ctx.db
      .query("categories")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .filter((q) => q.eq(q.field("is_active"), true))
      .collect();

    // Separate top-level and subcategories
    const topLevel = allCategories.filter((c) => !c.parent_category_id);
    const subsMap = new Map<string, typeof allCategories>();
    for (const cat of allCategories) {
      if (cat.parent_category_id) {
        if (!subsMap.has(cat.parent_category_id)) {
          subsMap.set(cat.parent_category_id, []);
        }
        subsMap.get(cat.parent_category_id)!.push(cat);
      }
    }

    // Helper to build category with items
    async function buildCategoryWithItems(category: Doc<"categories">): Promise<Category> {
      const items = await getItemsForCategory(ctx, category._id);
      const categoryTranslations = await getCategoryTranslations(ctx, category._id);

      const itemsWithDetails = await Promise.all(
        items.map(async (item) => {
          const menuCourseItems = await getMenuCourseItemsForItem(ctx, item._id);
          return { ...item, menu_course_items: menuCourseItems };
        })
      );

      return {
        ...category,
        items: itemsWithDetails,
        translations: categoryTranslations,
      };
    }

    // Fetch items and translations for each top-level category + subcategories
    const categoriesWithItems: Category[] = await Promise.all(
      topLevel.map(async (category) => {
        const built = await buildCategoryWithItems(category);

        // Build subcategories
        const subs = subsMap.get(category._id) || [];
        const subcategoriesWithItems = await Promise.all(subs.map(buildCategoryWithItems));
        subcategoriesWithItems.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

        return { ...built, subcategories: subcategoriesWithItems };
      })
    );

    // Sort categories by sort_order
    categoriesWithItems.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

    // Fetch structured menus with courses
    const structuredMenus = await ctx.db
      .query("structured_menus")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();

    // Fetch courses and course items for each structured menu
    const structuredMenusWithCourses: StructuredMenu[] = await Promise.all(
      structuredMenus.map(async (menu) => {
        const courses = await ctx.db
          .query("menu_courses")
          .withIndex("by_structured_menu_id", (q) => q.eq("structured_menu_id", menu._id))
          .collect();

        // Sort courses by course_order
        courses.sort((a, b) => (a.course_order ?? 0) - (b.course_order ?? 0));

        // Fetch course items and their items for each course
        const coursesWithItems = await Promise.all(
          courses.map(async (course) => {
            const courseItems = await ctx.db
              .query("menu_course_items")
              .withIndex("by_course_id", (q) => q.eq("course_id", course._id))
              .collect();

            // Sort by sort_order
            courseItems.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

            // Fetch the actual items and their categories
            const courseItemsWithDetails = await Promise.all(
              courseItems.map(async (courseItem) => {
                const item = await ctx.db.get(courseItem.item_id);
                if (!item) return null;

                const category = await ctx.db.get(item.category_id);
                return {
                  _id: courseItem._id,
                  sort_order: courseItem.sort_order,
                  item: {
                    ...item,
                    category: category
                      ? { _id: category._id, name: category.name }
                      : undefined,
                  },
                };
              })
            );

            const courseTranslations = await ctx.db
              .query("menu_courses_translations")
              .withIndex("by_menu_course_id", (q) => q.eq("menu_course_id", course._id))
              .collect();

            return {
              ...course,
              translations: courseTranslations,
              menu_course_items: courseItemsWithDetails.filter(
                (item): item is NonNullable<typeof item> => item !== null
              ),
            };
          })
        );

        const menuTranslations = await ctx.db
          .query("structured_menus_translations")
          .withIndex("by_structured_menu_id", (q) => q.eq("structured_menu_id", menu._id))
          .collect();

        return {
          ...menu,
          translations: menuTranslations,
          menu_courses: coursesWithItems,
        };
      })
    );

    // Sort structured menus by sort_order
    structuredMenusWithCourses.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

    return {
      categories: categoriesWithItems,
      structuredMenus: structuredMenusWithCourses,
    };
  },
});

/**
 * Get only categories and items (lighter query for basic menu management).
 *
 * @param restaurantId - The restaurant ID
 * @returns Array of categories with nested items and translations
 */
export const getCategoriesAndItems = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    // Return all categories (including inactive) for dashboard management
    const allCategories = await ctx.db
      .query("categories")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();

    // Check configurable options per-item using:
    // 1) item-level option groups (by_item_id)
    // 2) linked category/subcategory shared options (item_option_links by_item_id)
    //
    // NOTE: We cannot rely on by_restaurant_id for item-level option groups because
    // restaurant_id was not historically set on all records.
    const withOptionGroupFlag = async (items: Doc<"items">[]) =>
      Promise.all(
        items.map(async (item) => {
          const hasGroup = await ctx.db
            .query("item_option_groups")
            .withIndex("by_item_id", (q) => q.eq("item_id", item._id))
            .first();

          if (hasGroup) {
            return {
              ...item,
              has_option_groups: true,
            };
          }

          const hasLinkedCategoryOption = await ctx.db
            .query("item_option_links")
            .withIndex("by_item_id", (q) => q.eq("item_id", item._id))
            .first();

          return {
            ...item,
            has_option_groups: !!hasLinkedCategoryOption,
          };
        })
      );

    // Separate top-level categories and subcategories
    const topLevelCategories = allCategories.filter((c) => !c.parent_category_id);
    const subcategoriesMap = new Map<string, typeof allCategories>();
    for (const cat of allCategories) {
      if (cat.parent_category_id) {
        const parentId = cat.parent_category_id;
        if (!subcategoriesMap.has(parentId)) {
          subcategoriesMap.set(parentId, []);
        }
        subcategoriesMap.get(parentId)!.push(cat);
      }
    }

    const categoriesWithItems = await Promise.all(
      topLevelCategories.map(async (category) => {
        const items = await withOptionGroupFlag(await getItemsForCategory(ctx, category._id));
        const translations = await getCategoryTranslations(ctx, category._id);

        // Get subcategories with their items and translations
        const subs = subcategoriesMap.get(category._id) || [];
        const subcategoriesWithItems = await Promise.all(
          subs.map(async (sub) => {
            const subItems = await withOptionGroupFlag(await getItemsForCategory(ctx, sub._id));
            const subTranslations = await getCategoryTranslations(ctx, sub._id);
            return {
              ...sub,
              items: subItems,
              translations: subTranslations,
            };
          })
        );

        subcategoriesWithItems.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

        return {
          ...category,
          items,
          translations,
          subcategories: subcategoriesWithItems,
        };
      })
    );

    // Sort by sort_order
    return categoriesWithItems.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  },
});

/**
 * Get only structured menus (for course-based menu management).
 *
 * @param restaurantId - The restaurant ID
 * @returns Array of structured menus with courses, items, and translations
 */
export const getStructuredMenus = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const menus = await ctx.db
      .query("structured_menus")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();

    const menusWithDetails = await Promise.all(
      menus.map(async (menu) => {
        const menuTranslations = await ctx.db
          .query("structured_menus_translations")
          .withIndex("by_structured_menu_id", (q) => q.eq("structured_menu_id", menu._id))
          .collect();

        const courses = await ctx.db
          .query("menu_courses")
          .withIndex("by_structured_menu_id", (q) => q.eq("structured_menu_id", menu._id))
          .collect();

        courses.sort((a, b) => (a.course_order ?? 0) - (b.course_order ?? 0));

        const coursesWithItems = await Promise.all(
          courses.map(async (course) => {
            const courseTranslations = await ctx.db
              .query("menu_courses_translations")
              .withIndex("by_menu_course_id", (q) => q.eq("menu_course_id", course._id))
              .collect();

            const courseItems = await ctx.db
              .query("menu_course_items")
              .withIndex("by_course_id", (q) => q.eq("course_id", course._id))
              .collect();

            courseItems.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

            const courseItemsWithDetails = await Promise.all(
              courseItems.map(async (courseItem) => {
                const item = await ctx.db.get(courseItem.item_id);
                if (!item) return null;

                const category = await ctx.db.get(item.category_id);
                return {
                  ...courseItem,
                  item: {
                    ...item,
                    category: category
                      ? { _id: category._id, name: category.name }
                      : undefined,
                  },
                };
              })
            );

            return {
              ...course,
              course_translations: courseTranslations,
              menu_course_items: courseItemsWithDetails.filter(
                (item): item is NonNullable<typeof item> => item !== null
              ),
            };
          })
        );

        return {
          ...menu,
          translations: menuTranslations,
          menu_courses: coursesWithItems,
        };
      })
    );

    return menusWithDetails.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  },
});

/**
 * Set menus the register can sell: active ones with at least one dish, without
 * translations. Sold-out dishes are included so staff sees they are missing.
 */
export const getRegisterMenus = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const menus = await ctx.db
      .query("structured_menus")
      .withIndex("by_restaurant_and_active", (q) =>
        q.eq("restaurant_id", args.restaurantId).eq("is_active", true)
      )
      .collect();

    const withCourses = await Promise.all(
      menus.map(async (menu) => {
        const courses = await ctx.db
          .query("menu_courses")
          .withIndex("by_structured_menu_and_order", (q) => q.eq("structured_menu_id", menu._id))
          .collect();
        return {
          _id: menu._id,
          name: menu.name,
          description: menu.description,
          image_url: menu.image_url,
          price: menu.price,
          kind: menu.kind,
          sort_order: menu.sort_order,
          courses: await Promise.all(
            courses.map(async (course) => {
              const courseItems = await ctx.db
                .query("menu_course_items")
                .withIndex("by_course_id", (q) => q.eq("course_id", course._id))
                .collect();
              courseItems.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
              const dishes = await Promise.all(
                courseItems.map(async (courseItem) => {
                  const item = await ctx.db.get(courseItem.item_id);
                  if (!item) return null;
                  const ownGroup = await ctx.db
                    .query("item_option_groups")
                    .withIndex("by_item_id", (q) => q.eq("item_id", item._id))
                    .first();
                  const linkedOption =
                    ownGroup ??
                    (await ctx.db
                      .query("item_option_links")
                      .withIndex("by_item_id", (q) => q.eq("item_id", item._id))
                      .first());
                  return {
                    _id: item._id,
                    name: item.name,
                    is_available: item.is_available,
                    has_option_groups: linkedOption !== null,
                  };
                })
              );
              return {
                _id: course._id,
                name: course.name,
                is_required: course.is_required,
                min_selections: course.min_selections,
                max_selections: course.max_selections,
                dishes: dishes.filter((dish) => dish !== null),
              };
            })
          ),
        };
      })
    );

    return withCourses
      .filter((menu) => menu.courses.some((course) => course.dishes.length > 0))
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  },
});

/**
 * Get a category with all its translations.
 *
 * @param categoryId - The category ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Category with translations array
 */
export const getCategoryWithTranslations = query({
  args: {
    categoryId: v.id("categories"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const category = await ctx.db.get(args.categoryId);
    if (!category || category.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Category not found",
      });
    }

    const translations = await getCategoryTranslations(ctx, args.categoryId);

    return {
      ...category,
      translations,
    };
  },
});

/**
 * Get an item with all its translations.
 *
 * @param itemId - The item ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Item with translations array
 */
export const getItemWithTranslations = query({
  args: {
    itemId: v.id("items"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const item = await ctx.db.get(args.itemId);
    if (!item || item.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Item not found",
      });
    }

    const translations = await getItemTranslations(ctx, args.itemId);

    return {
      ...item,
      translations,
    };
  },
});

/**
 * Get a structured menu with all its translations.
 *
 * @param structuredMenuId - The structured menu ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Structured menu with translations array
 */
export const getStructuredMenuWithTranslations = query({
  args: {
    structuredMenuId: v.id("structured_menus"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const menu = await ctx.db.get(args.structuredMenuId);
    if (!menu || menu.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Structured menu not found",
      });
    }

    const translations = await ctx.db
      .query("structured_menus_translations")
      .withIndex("by_structured_menu_id", (q) => q.eq("structured_menu_id", args.structuredMenuId))
      .collect();

    return {
      ...menu,
      translations,
    };
  },
});

/**
 * Get a menu course with all its translations.
 *
 * @param menuCourseId - The menu course ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Menu course with translations array
 */
export const getMenuCourseWithTranslations = query({
  args: {
    menuCourseId: v.id("menu_courses"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const course = await ctx.db.get(args.menuCourseId);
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

    const translations = await ctx.db
      .query("menu_courses_translations")
      .withIndex("by_menu_course_id", (q) => q.eq("menu_course_id", args.menuCourseId))
      .collect();

    return {
      ...course,
      translations,
    };
  },
});

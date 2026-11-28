import { Doc, Id } from "../_generated/dataModel";
import { MutationCtx, QueryCtx } from "../lib/server";

// =============================================================================
// Helper Types
// =============================================================================

export type Category = Doc<"categories"> & {
  items?: (Doc<"items"> & {
    translations?: Doc<"items_translations">[];
    menu_course_items?: Array<{
      _id: Id<"menu_course_items">;
      sort_order?: number;
      course?: {
        _id: Id<"menu_courses">;
        name: string;
        description?: string;
        course_type: string;
        course_order: number;
        is_required?: boolean;
        min_selections?: number;
        max_selections?: number;
        structured_menu?: {
          _id: Id<"structured_menus">;
          name: string;
          description?: string;
          price: number;
          kind: "fixed" | "selection";
          is_active: boolean;
          sort_order: number;
        };
      };
    }>;
  })[];
  translations?: Doc<"categories_translations">[];
  subcategories?: Category[];
};

export type StructuredMenu = Doc<"structured_menus"> & {
  menu_courses?: (Doc<"menu_courses"> & {
    translations?: Doc<"menu_courses_translations">[];
    menu_course_items?: Array<{
      _id: Id<"menu_course_items">;
      sort_order?: number;
      item?: Doc<"items"> & {
        category?: {
          _id: Id<"categories">;
          name: string;
        };
      };
    }>;
  })[];
  translations?: Doc<"structured_menus_translations">[];
};

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Get all items for a category with optional translations and menu course items.
 * Includes has_option_groups boolean to indicate if item has configurable options.
 */
export async function getItemsForCategory(
  ctx: QueryCtx,
  categoryId: Id<"categories">,
  options?: { includeTranslations?: boolean; includeMenuCourseItems?: boolean; includeOptionGroupCheck?: boolean }
): Promise<(Doc<"items"> & { has_option_groups?: boolean })[]> {
  const items = await ctx.db
    .query("items")
    .withIndex("by_category_id", (q) => q.eq("category_id", categoryId))
    .collect();

  // Sort by sort_order
  const sorted = items.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

  if (options?.includeOptionGroupCheck) {
    return Promise.all(
      sorted.map(async (item) => {
        const optionGroups = await ctx.db
          .query("item_option_groups")
          .withIndex("by_item_id", (q) => q.eq("item_id", item._id))
          .first();

        if (optionGroups) {
          return { ...item, has_option_groups: true };
        }

        const linkedCategoryOptions = await ctx.db
          .query("item_option_links")
          .withIndex("by_item_id", (q) => q.eq("item_id", item._id))
          .first();

        return { ...item, has_option_groups: linkedCategoryOptions !== null };
      })
    );
  }

  return sorted;
}

/**
 * Get all translations for an item
 */
export async function getItemTranslations(
  ctx: QueryCtx,
  itemId: Id<"items">
): Promise<Doc<"items_translations">[]> {
  return ctx.db
    .query("items_translations")
    .withIndex("by_item_id", (q) => q.eq("item_id", itemId))
    .collect();
}

/**
 * Get all translations for a category
 */
export async function getCategoryTranslations(
  ctx: QueryCtx,
  categoryId: Id<"categories">
): Promise<Doc<"categories_translations">[]> {
  return ctx.db
    .query("categories_translations")
    .withIndex("by_category_id", (q) => q.eq("category_id", categoryId))
    .collect();
}

/**
 * Get all menu course items for an item
 */
export async function getMenuCourseItemsForItem(
  ctx: QueryCtx,
  itemId: Id<"items">
) {
  const courseItems = await ctx.db
    .query("menu_course_items")
    .withIndex("by_item_id", (q) => q.eq("item_id", itemId))
    .collect();

  // Fetch related courses and structured menus
  return Promise.all(
    courseItems.map(async (courseItem) => {
      const course = await ctx.db.get(courseItem.course_id);
      if (!course) return { ...courseItem, course: undefined };

      const structuredMenu = await ctx.db.get(course.structured_menu_id);
      return {
        _id: courseItem._id,
        sort_order: courseItem.sort_order,
        course: {
          _id: course._id,
          name: course.name,
          description: course.description,
          course_type: course.course_type,
          course_order: course.course_order,
          is_required: course.is_required,
          min_selections: course.min_selections,
          max_selections: course.max_selections,
          structured_menu: structuredMenu
            ? {
                _id: structuredMenu._id,
                name: structuredMenu.name,
                description: structuredMenu.description,
                price: structuredMenu.price,
                kind: structuredMenu.kind,
                is_active: structuredMenu.is_active,
                sort_order: structuredMenu.sort_order,
              }
            : undefined,
        },
      };
    })
  );
}

/**
 * Get next sort order for a table with restaurant or category filter
 */
export async function getNextSortOrder(
  ctx: QueryCtx | MutationCtx,
  table: "categories" | "items" | "structured_menus" | "menu_courses" | "item_option_groups" | "item_options",
  filterField: string,
  filterId: Id<"restaurants"> | Id<"categories"> | Id<"structured_menus"> | Id<"items"> | Id<"item_option_groups">
): Promise<number> {
  // This is a simplified version - in practice, we query with the appropriate index
  let items: { sort_order?: number; course_order?: number }[] = [];

  if (table === "categories") {
    items = await ctx.db
      .query("categories")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", filterId as Id<"restaurants">))
      .collect();
  } else if (table === "items") {
    items = await ctx.db
      .query("items")
      .withIndex("by_category_id", (q) => q.eq("category_id", filterId as Id<"categories">))
      .collect();
  } else if (table === "structured_menus") {
    items = await ctx.db
      .query("structured_menus")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", filterId as Id<"restaurants">))
      .collect();
  } else if (table === "menu_courses") {
    items = await ctx.db
      .query("menu_courses")
      .withIndex("by_structured_menu_id", (q) => q.eq("structured_menu_id", filterId as Id<"structured_menus">))
      .collect();
    // Menu courses use course_order, not sort_order
    const maxOrder = items.reduce((max, item) => Math.max(max, item.course_order ?? 0), -1);
    return maxOrder + 1;
  } else if (table === "item_option_groups") {
    items = await ctx.db
      .query("item_option_groups")
      .withIndex("by_item_id", (q) => q.eq("item_id", filterId as Id<"items">))
      .collect();
  } else if (table === "item_options") {
    items = await ctx.db
      .query("item_options")
      .withIndex("by_option_group_id", (q) => q.eq("option_group_id", filterId as Id<"item_option_groups">))
      .collect();
  }

  const maxOrder = items.reduce((max, item) => Math.max(max, item.sort_order ?? 0), -1);
  return maxOrder + 1;
}

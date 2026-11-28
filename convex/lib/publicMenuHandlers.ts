import { ConvexError } from "convex/values";
import { Id } from "../_generated/dataModel";
import { QueryCtx } from "../lib/server";

type LanguageCode = "es" | "en" | "fr" | "it" | "de" | "pt";

export async function getStructuredMenusHandler(
  ctx: QueryCtx,
  args: {
    restaurantSlug: string;
    languageCode?: string;
  }
) {
  const languageCode = (args.languageCode || "es") as LanguageCode;

  const restaurant = await ctx.db
    .query("restaurants")
    .withIndex("by_slug", (q) => q.eq("slug", args.restaurantSlug))
    .first();

  if (!restaurant || !restaurant.is_active) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Restaurant not found or inactive",
    });
  }

  const menus = await ctx.db
    .query("structured_menus")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurant._id))
    .collect();

  const activeMenus = menus
    .filter((menu) => menu.is_active)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

  const structuredMenus = await Promise.all(
    activeMenus.map(async (menu) => {
      const menuTranslations = await ctx.db
        .query("structured_menus_translations")
        .withIndex("by_structured_menu_and_language", (q) =>
          q.eq("structured_menu_id", menu._id).eq("language_code", languageCode)
        )
        .collect();

      const menuTranslation = menuTranslations[0];

      const courses = await ctx.db
        .query("menu_courses")
        .withIndex("by_structured_menu_id", (q) => q.eq("structured_menu_id", menu._id))
        .collect();

      const sortedCourses = courses.sort((a, b) => (a.course_order ?? 0) - (b.course_order ?? 0));

      const coursesWithItems = await Promise.all(
        sortedCourses.map(async (course) => {
          const courseTranslations = await ctx.db
            .query("menu_courses_translations")
            .withIndex("by_menu_course_and_language", (q) =>
              q.eq("menu_course_id", course._id).eq("language_code", languageCode)
            )
            .collect();

          const courseTranslation = courseTranslations[0];

          const courseItems = await ctx.db
            .query("menu_course_items")
            .withIndex("by_course_id", (q) => q.eq("course_id", course._id))
            .collect();

          const itemsWithDetails = await Promise.all(
            courseItems
              .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
              .map(async (courseItem) => {
                const item = await ctx.db.get(courseItem.item_id);
                if (!item || !item.is_available) return null;

                const itemTranslations = await ctx.db
                  .query("items_translations")
                  .withIndex("by_item_and_language", (q) =>
                    q.eq("item_id", item._id).eq("language_code", languageCode)
                  )
                  .collect();

                const itemTranslation = itemTranslations[0];

                const category = await ctx.db.get(item.category_id);

                let catTranslation = null;
                if (category) {
                  const catTranslations = await ctx.db
                    .query("categories_translations")
                    .withIndex("by_category_and_language", (q) =>
                      q.eq("category_id", category._id).eq("language_code", languageCode)
                    )
                    .collect();
                  catTranslation = catTranslations[0];
                }

                return {
                  id: courseItem._id,
                  sort_order: courseItem.sort_order,
                  item: {
                    id: item._id,
                    name: itemTranslation?.name || item.name,
                    description: itemTranslation?.description || item.description,
                    price: item.price,
                    image_url: item.image_url,
                    is_available: item.is_available,
                    is_popular: item.is_popular,
                    is_menu_only: item.is_menu_only,
                    preparation_time: item.preparation_time,
                    allergens: item.allergens || [],
                    category: category
                      ? {
                          id: category._id,
                          name: catTranslation?.name || category.name,
                          description: catTranslation?.description || category.description,
                        }
                      : null,
                  },
                };
              })
          );

          const validItems = itemsWithDetails.filter((item) => item !== null);

          return {
            id: course._id,
            name: courseTranslation?.name || course.name,
            description: courseTranslation?.description || course.description,
            course_type: course.course_type,
            course_order: course.course_order,
            is_required: course.is_required,
            min_selections: course.min_selections,
            max_selections: course.max_selections,
            menu_course_items: validItems,
          };
        })
      );

      return {
        id: menu._id,
        name: menuTranslation?.name || menu.name,
        description: menuTranslation?.description || menu.description,
        price: menu.price,
        kind: menu.kind,
        is_active: menu.is_active,
        sort_order: menu.sort_order,
        menu_courses: coursesWithItems,
      };
    })
  );

  return structuredMenus;
}

export async function getItemOptionsHandler(
  ctx: QueryCtx,
  args: {
    restaurantSlug: string;
    itemId: Id<"items">;
    languageCode?: string;
  }
) {
  const languageCode = (args.languageCode || "es") as LanguageCode;

  const restaurant = await ctx.db
    .query("restaurants")
    .withIndex("by_slug", (q) => q.eq("slug", args.restaurantSlug))
    .first();

  if (!restaurant || !restaurant.is_active) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Restaurant not found or inactive",
    });
  }

  const item = await ctx.db.get(args.itemId);
  if (!item) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Menu item not found",
    });
  }

  const category = await ctx.db.get(item.category_id);
  if (!category || category.restaurant_id !== restaurant._id) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Menu item not found",
    });
  }

  const itemSpecificGroups = await ctx.db
    .query("item_option_groups")
    .withIndex("by_item_id", (q) => q.eq("item_id", args.itemId))
    .collect();

  const activeItemGroups = itemSpecificGroups.filter((group) => group.is_active);

  const itemGroupsWithOptions = await Promise.all(
    activeItemGroups.map(async (group) => {
      const groupTranslations = await ctx.db
        .query("item_option_groups_translations")
        .withIndex("by_option_group_and_language", (q) =>
          q.eq("option_group_id", group._id).eq("language_code", languageCode)
        )
        .collect();

      const groupTranslation = groupTranslations[0];

      const options = await ctx.db
        .query("item_options")
        .withIndex("by_option_group_id", (q) => q.eq("option_group_id", group._id))
        .collect();

      const availableOptions = options
        .filter((option) => option.is_available)
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

      const optionsWithTranslations = await Promise.all(
        availableOptions.map(async (option) => {
          const optionTranslations = await ctx.db
            .query("item_options_translations")
            .withIndex("by_option_and_language", (q) =>
              q.eq("option_id", option._id).eq("language_code", languageCode)
            )
            .collect();

          const optionTranslation = optionTranslations[0];

          return {
            id: option._id,
            option_group_id: option.option_group_id,
            name: optionTranslation?.name || option.name,
            description: optionTranslation?.description || option.description,
            price_adjustment: option.price_adjustment,
            is_default: option.is_default,
            is_available: option.is_available,
            sort_order: option.sort_order,
            max_quantity: option.max_quantity,
          };
        })
      );

      return {
        id: group._id,
        item_id: group.item_id,
        name: groupTranslation?.name || group.name,
        description: groupTranslation?.description || group.description,
        min_selections: group.min_selections,
        max_selections: group.max_selections,
        sort_order: group.sort_order,
        is_active: group.is_active,
        is_category_group: false,
        options: optionsWithTranslations,
      };
    })
  );

  const optionLinks = await ctx.db
    .query("item_option_links")
    .withIndex("by_item_id", (q) => q.eq("item_id", args.itemId))
    .collect();

  type OptionDoc = NonNullable<Awaited<ReturnType<typeof ctx.db.get<"item_options">>>>;
  type GroupDoc = NonNullable<Awaited<ReturnType<typeof ctx.db.get<"item_option_groups">>>>;
  type LinkDoc = (typeof optionLinks)[number];

  const categoryGroupsMap = new Map<
    Id<"item_option_groups">,
    {
      group: GroupDoc;
      linkedOptions: Array<{
        option: OptionDoc;
        link: LinkDoc;
      }>;
    }
  >();

  for (const link of optionLinks) {
    const option = await ctx.db.get(link.item_option_id);
    if (!option) continue;

    if (!option.is_available) continue;

    const group = await ctx.db.get(option.option_group_id);
    if (!group) continue;

    if (!group.category_id) continue;

    if (!group.is_active) continue;

    if (!categoryGroupsMap.has(group._id)) {
      categoryGroupsMap.set(group._id, {
        group,
        linkedOptions: [],
      });
    }

    categoryGroupsMap.get(group._id)!.linkedOptions.push({ option, link });
  }

  const categoryGroupsWithOptions = await Promise.all(
    Array.from(categoryGroupsMap.values()).map(async ({ group, linkedOptions }) => {
      const groupTranslations = await ctx.db
        .query("item_option_groups_translations")
        .withIndex("by_option_group_and_language", (q) =>
          q.eq("option_group_id", group._id).eq("language_code", languageCode)
        )
        .collect();

      const groupTranslation = groupTranslations[0];

      const optionsWithOverrides = await Promise.all(
        linkedOptions.map(async ({ option, link }) => {
          const optionTranslations = await ctx.db
            .query("item_options_translations")
            .withIndex("by_option_and_language", (q) =>
              q.eq("option_id", option._id).eq("language_code", languageCode)
            )
            .collect();

          const optionTranslation = optionTranslations[0];

          const effectivePriceAdjustment = link.price_adjustment_override ?? option.price_adjustment;
          const effectiveIsDefault = link.is_default_override ?? option.is_default;
          const effectiveMaxQuantity = link.max_quantity_override ?? option.max_quantity;
          const effectiveSortOrder = link.sort_order_override ?? option.sort_order;

          return {
            id: option._id,
            option_group_id: option.option_group_id,
            name: optionTranslation?.name || option.name,
            description: optionTranslation?.description || option.description,
            price_adjustment: effectivePriceAdjustment,
            is_default: effectiveIsDefault,
            is_available: option.is_available,
            sort_order: effectiveSortOrder,
            max_quantity: effectiveMaxQuantity,
          };
        })
      );

      optionsWithOverrides.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

      return {
        id: group._id,
        item_id: group.item_id,
        category_id: group.category_id,
        name: groupTranslation?.name || group.name,
        description: groupTranslation?.description || group.description,
        min_selections: group.min_selections,
        max_selections: group.max_selections,
        sort_order: group.sort_order,
        is_active: group.is_active,
        is_category_group: true,
        options: optionsWithOverrides,
      };
    })
  );

  const allGroups = [...itemGroupsWithOptions, ...categoryGroupsWithOptions];

  allGroups.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

  return allGroups;
}

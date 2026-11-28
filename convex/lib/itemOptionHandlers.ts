import { ConvexError } from "convex/values";
import { Doc, Id } from "../_generated/dataModel";
import { QueryCtx } from "../lib/server";

export async function getOptionGroupsHandler(
  ctx: QueryCtx,
  args: {
    itemId: Id<"items">;
    includeUnavailable?: boolean;
  }
) {
  const item = await ctx.db.get(args.itemId);
  if (!item) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Item not found",
    });
  }

  const itemSpecificGroups = await ctx.db
    .query("item_option_groups")
    .withIndex("by_item_id", (q) => q.eq("item_id", args.itemId))
    .collect();

  const itemGroupsWithDetails = await Promise.all(
    itemSpecificGroups.map(async (group) => {
      const translations = await ctx.db
        .query("item_option_groups_translations")
        .withIndex("by_option_group_id", (q) => q.eq("option_group_id", group._id))
        .collect();

      const options = await ctx.db
        .query("item_options")
        .withIndex("by_option_group_id", (q) => q.eq("option_group_id", group._id))
        .collect();

      const filteredOptions = options
        .filter((option) => args.includeUnavailable || option.is_available)
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

      const optionsWithTranslations = await Promise.all(
        filteredOptions.map(async (option) => {
          const optionTranslations = await ctx.db
            .query("item_options_translations")
            .withIndex("by_option_id", (q) => q.eq("option_id", option._id))
            .collect();

          return {
            ...option,
            translations: optionTranslations,
          };
        })
      );

      return {
        ...group,
        translations,
        options: optionsWithTranslations,
        is_category_group: false,
      };
    })
  );

  const optionLinks = await ctx.db
    .query("item_option_links")
    .withIndex("by_item_id", (q) => q.eq("item_id", args.itemId))
    .collect();

  const categoryGroupsMap = new Map<
    Id<"item_option_groups">,
    {
      group: Doc<"item_option_groups">;
      linkedOptions: Array<{
        option: Doc<"item_options">;
        link: Doc<"item_option_links">;
      }>;
    }
  >();

  for (const link of optionLinks) {
    const option = await ctx.db.get(link.item_option_id);
    if (!option) continue;

    if (!args.includeUnavailable && !option.is_available) continue;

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

  const categoryGroupsWithDetails = await Promise.all(
    Array.from(categoryGroupsMap.values()).map(async ({ group, linkedOptions }) => {
      const translations = await ctx.db
        .query("item_option_groups_translations")
        .withIndex("by_option_group_id", (q) => q.eq("option_group_id", group._id))
        .collect();

      const optionsWithOverrides = await Promise.all(
        linkedOptions.map(async ({ option, link }) => {
          const optionTranslations = await ctx.db
            .query("item_options_translations")
            .withIndex("by_option_id", (q) => q.eq("option_id", option._id))
            .collect();

          const effectivePriceAdjustment =
            link.price_adjustment_override ?? option.price_adjustment;
          const effectiveIsDefault = link.is_default_override ?? option.is_default;
          const effectiveMaxQuantity = link.max_quantity_override ?? option.max_quantity;
          const effectiveSortOrder = link.sort_order_override ?? option.sort_order;

          return {
            ...option,
            translations: optionTranslations,
            effective_price_adjustment: effectivePriceAdjustment,
            effective_is_default: effectiveIsDefault,
            effective_max_quantity: effectiveMaxQuantity,
            effective_sort_order: effectiveSortOrder,
          };
        })
      );

      optionsWithOverrides.sort(
        (a, b) => (a.effective_sort_order ?? 0) - (b.effective_sort_order ?? 0)
      );

      return {
        ...group,
        translations,
        options: optionsWithOverrides,
        is_category_group: true,
      };
    })
  );

  const allGroups = [...itemGroupsWithDetails, ...categoryGroupsWithDetails];
  allGroups.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

  return allGroups;
}

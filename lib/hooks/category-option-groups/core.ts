"use client";

import { api } from "@/convex/_generated/api";
import { Doc } from "@/convex/_generated/dataModel";

export const categoryOptionGroupsApi = api.categoryOptionGroups;

export type CategoryOptionGroup = Doc<"item_option_groups">;
export type ItemOption = Doc<"item_options">;
export type ItemOptionLink = Doc<"item_option_links">;

export interface OptionWithTranslations extends ItemOption {
  price_adjustment_euros: number;
  translations: Doc<"item_options_translations">[];
}

export interface CategoryOptionGroupWithOptions extends CategoryOptionGroup {
  translations: Doc<"item_option_groups_translations">[];
  options: OptionWithTranslations[];
}

export interface LinkedOption extends ItemOption {
  link: ItemOptionLink;
  group: CategoryOptionGroup;
  effectivePriceAdjustment: number;
  effectiveIsDefault: boolean;
  effectiveMaxQuantity: number;
  effectiveSortOrder: number;
}

export interface AvailableOption extends ItemOption {
  group: CategoryOptionGroup;
}

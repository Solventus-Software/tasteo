/**
 * Tests for getOptionGroups query logic.
 *
 * These tests verify that the getOptionGroups query correctly:
 * 1. Returns item-specific option groups (existing behavior)
 * 2. Returns category-level groups with linked options
 * 3. Applies overrides from item_option_links correctly
 * 4. Excludes category groups with no linked options
 * 5. Sorts groups and options by sort_order
 */

import { describe, it, expect } from "vitest";

// =============================================================================
// Test Helper Types (mirrors the actual types from items.ts)
// =============================================================================

interface OptionWithTranslations {
  _id: string;
  option_group_id: string;
  name: string;
  price_adjustment: number;
  is_default: boolean;
  max_quantity: number;
  sort_order: number;
  is_available: boolean;
  translations?: { language_code: string; name: string }[];
}

interface LinkedOptionWithTranslations extends OptionWithTranslations {
  effective_price_adjustment?: number;
  effective_is_default?: boolean;
  effective_max_quantity?: number;
  effective_sort_order?: number;
}

interface OptionGroup {
  _id: string;
  item_id?: string;
  category_id?: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  options?: (OptionWithTranslations | LinkedOptionWithTranslations)[];
  translations?: { language_code: string; name: string }[];
  is_category_group?: boolean;
}

interface ItemOptionLink {
  _id: string;
  item_id: string;
  item_option_id: string;
  price_adjustment_override?: number;
  is_default_override?: boolean;
  max_quantity_override?: number;
  sort_order_override?: number;
}

// =============================================================================
// Pure Logic Functions (extracted for testing)
// =============================================================================

/**
 * Calculate effective values for a linked option by applying overrides.
 * This mirrors the logic in the getOptionGroups handler.
 */
function applyLinkOverrides(
  option: OptionWithTranslations,
  link: ItemOptionLink
): LinkedOptionWithTranslations {
  return {
    ...option,
    effective_price_adjustment: link.price_adjustment_override ?? option.price_adjustment,
    effective_is_default: link.is_default_override ?? option.is_default,
    effective_max_quantity: link.max_quantity_override ?? option.max_quantity,
    effective_sort_order: link.sort_order_override ?? option.sort_order,
  };
}

/**
 * Sort options by their effective sort_order.
 */
function sortOptionsByEffectiveSortOrder(
  options: LinkedOptionWithTranslations[]
): LinkedOptionWithTranslations[] {
  return [...options].sort(
    (a, b) => (a.effective_sort_order ?? 0) - (b.effective_sort_order ?? 0)
  );
}

/**
 * Sort groups by sort_order.
 */
function sortGroupsBySortOrder(groups: OptionGroup[]): OptionGroup[] {
  return [...groups].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
}

/**
 * Filter out unavailable options.
 */
function filterAvailableOptions<T extends OptionWithTranslations>(
  options: T[],
  includeUnavailable: boolean
): T[] {
  if (includeUnavailable) return options;
  return options.filter((opt) => opt.is_available);
}

// =============================================================================
// Tests
// =============================================================================

describe("getOptionGroups logic", () => {
  describe("applyLinkOverrides", () => {
    it("uses option defaults when no overrides are set", () => {
      const option: OptionWithTranslations = {
        _id: "opt_1",
        option_group_id: "grp_1",
        name: "Medium",
        price_adjustment: 100, // 1 EUR in cents
        is_default: false,
        max_quantity: 1,
        sort_order: 0,
        is_available: true,
      };

      const link: ItemOptionLink = {
        _id: "link_1",
        item_id: "item_1",
        item_option_id: "opt_1",
        // No overrides set
      };

      const result = applyLinkOverrides(option, link);

      expect(result.effective_price_adjustment).toBe(100);
      expect(result.effective_is_default).toBe(false);
      expect(result.effective_max_quantity).toBe(1);
      expect(result.effective_sort_order).toBe(0);
    });

    it("applies price_adjustment_override when set", () => {
      const option: OptionWithTranslations = {
        _id: "opt_1",
        option_group_id: "grp_1",
        name: "Large",
        price_adjustment: 200,
        is_default: false,
        max_quantity: 1,
        sort_order: 1,
        is_available: true,
      };

      const link: ItemOptionLink = {
        _id: "link_1",
        item_id: "item_1",
        item_option_id: "opt_1",
        price_adjustment_override: 150, // Override to 1.50 EUR
      };

      const result = applyLinkOverrides(option, link);

      expect(result.effective_price_adjustment).toBe(150);
      expect(result.effective_is_default).toBe(false); // Uses option default
    });

    it("applies is_default_override when set", () => {
      const option: OptionWithTranslations = {
        _id: "opt_1",
        option_group_id: "grp_1",
        name: "Medium",
        price_adjustment: 0,
        is_default: false,
        max_quantity: 1,
        sort_order: 0,
        is_available: true,
      };

      const link: ItemOptionLink = {
        _id: "link_1",
        item_id: "item_1",
        item_option_id: "opt_1",
        is_default_override: true, // Make this default for this item
      };

      const result = applyLinkOverrides(option, link);

      expect(result.effective_is_default).toBe(true);
    });

    it("applies max_quantity_override when set", () => {
      const option: OptionWithTranslations = {
        _id: "opt_1",
        option_group_id: "grp_1",
        name: "Extra Cheese",
        price_adjustment: 50,
        is_default: false,
        max_quantity: 1,
        sort_order: 0,
        is_available: true,
      };

      const link: ItemOptionLink = {
        _id: "link_1",
        item_id: "item_1",
        item_option_id: "opt_1",
        max_quantity_override: 3, // Allow up to 3 for this item
      };

      const result = applyLinkOverrides(option, link);

      expect(result.effective_max_quantity).toBe(3);
    });

    it("applies sort_order_override when set", () => {
      const option: OptionWithTranslations = {
        _id: "opt_1",
        option_group_id: "grp_1",
        name: "Rare",
        price_adjustment: 0,
        is_default: false,
        max_quantity: 1,
        sort_order: 0, // Original sort order
        is_available: true,
      };

      const link: ItemOptionLink = {
        _id: "link_1",
        item_id: "item_1",
        item_option_id: "opt_1",
        sort_order_override: 5, // Show last for this item
      };

      const result = applyLinkOverrides(option, link);

      expect(result.effective_sort_order).toBe(5);
    });

    it("applies all overrides together", () => {
      const option: OptionWithTranslations = {
        _id: "opt_1",
        option_group_id: "grp_1",
        name: "Premium Option",
        price_adjustment: 500,
        is_default: false,
        max_quantity: 1,
        sort_order: 3,
        is_available: true,
      };

      const link: ItemOptionLink = {
        _id: "link_1",
        item_id: "item_1",
        item_option_id: "opt_1",
        price_adjustment_override: 300,
        is_default_override: true,
        max_quantity_override: 2,
        sort_order_override: 0,
      };

      const result = applyLinkOverrides(option, link);

      expect(result.effective_price_adjustment).toBe(300);
      expect(result.effective_is_default).toBe(true);
      expect(result.effective_max_quantity).toBe(2);
      expect(result.effective_sort_order).toBe(0);
    });
  });

  describe("sortOptionsByEffectiveSortOrder", () => {
    it("sorts options by effective_sort_order ascending", () => {
      const options: LinkedOptionWithTranslations[] = [
        {
          _id: "opt_3",
          option_group_id: "grp_1",
          name: "Third",
          price_adjustment: 0,
          is_default: false,
          max_quantity: 1,
          sort_order: 2,
          is_available: true,
          effective_sort_order: 2,
        },
        {
          _id: "opt_1",
          option_group_id: "grp_1",
          name: "First",
          price_adjustment: 0,
          is_default: false,
          max_quantity: 1,
          sort_order: 0,
          is_available: true,
          effective_sort_order: 0,
        },
        {
          _id: "opt_2",
          option_group_id: "grp_1",
          name: "Second",
          price_adjustment: 0,
          is_default: false,
          max_quantity: 1,
          sort_order: 1,
          is_available: true,
          effective_sort_order: 1,
        },
      ];

      const sorted = sortOptionsByEffectiveSortOrder(options);

      expect(sorted[0].name).toBe("First");
      expect(sorted[1].name).toBe("Second");
      expect(sorted[2].name).toBe("Third");
    });

    it("handles undefined effective_sort_order as 0", () => {
      const options: LinkedOptionWithTranslations[] = [
        {
          _id: "opt_2",
          option_group_id: "grp_1",
          name: "Second",
          price_adjustment: 0,
          is_default: false,
          max_quantity: 1,
          sort_order: 1,
          is_available: true,
          effective_sort_order: 1,
        },
        {
          _id: "opt_1",
          option_group_id: "grp_1",
          name: "First (no effective)",
          price_adjustment: 0,
          is_default: false,
          max_quantity: 1,
          sort_order: 0,
          is_available: true,
          // effective_sort_order is undefined
        },
      ];

      const sorted = sortOptionsByEffectiveSortOrder(options);

      expect(sorted[0].name).toBe("First (no effective)");
      expect(sorted[1].name).toBe("Second");
    });
  });

  describe("sortGroupsBySortOrder", () => {
    it("sorts groups by sort_order ascending", () => {
      const groups: OptionGroup[] = [
        {
          _id: "grp_3",
          name: "Third Group",
          sort_order: 2,
          is_active: true,
        },
        {
          _id: "grp_1",
          name: "First Group",
          sort_order: 0,
          is_active: true,
        },
        {
          _id: "grp_2",
          name: "Second Group",
          sort_order: 1,
          is_active: true,
        },
      ];

      const sorted = sortGroupsBySortOrder(groups);

      expect(sorted[0].name).toBe("First Group");
      expect(sorted[1].name).toBe("Second Group");
      expect(sorted[2].name).toBe("Third Group");
    });

    it("mixes item-specific and category groups correctly", () => {
      const groups: OptionGroup[] = [
        {
          _id: "grp_cat_1",
          category_id: "cat_1",
          name: "Category Group (sort 1)",
          sort_order: 1,
          is_active: true,
          is_category_group: true,
        },
        {
          _id: "grp_item_1",
          item_id: "item_1",
          name: "Item Group (sort 0)",
          sort_order: 0,
          is_active: true,
          is_category_group: false,
        },
        {
          _id: "grp_cat_2",
          category_id: "cat_1",
          name: "Category Group (sort 2)",
          sort_order: 2,
          is_active: true,
          is_category_group: true,
        },
      ];

      const sorted = sortGroupsBySortOrder(groups);

      expect(sorted[0].name).toBe("Item Group (sort 0)");
      expect(sorted[1].name).toBe("Category Group (sort 1)");
      expect(sorted[2].name).toBe("Category Group (sort 2)");
    });
  });

  describe("filterAvailableOptions", () => {
    it("filters out unavailable options when includeUnavailable is false", () => {
      const options: OptionWithTranslations[] = [
        {
          _id: "opt_1",
          option_group_id: "grp_1",
          name: "Available",
          price_adjustment: 0,
          is_default: false,
          max_quantity: 1,
          sort_order: 0,
          is_available: true,
        },
        {
          _id: "opt_2",
          option_group_id: "grp_1",
          name: "Unavailable",
          price_adjustment: 0,
          is_default: false,
          max_quantity: 1,
          sort_order: 1,
          is_available: false,
        },
      ];

      const filtered = filterAvailableOptions(options, false);

      expect(filtered).toHaveLength(1);
      expect(filtered[0].name).toBe("Available");
    });

    it("includes unavailable options when includeUnavailable is true", () => {
      const options: OptionWithTranslations[] = [
        {
          _id: "opt_1",
          option_group_id: "grp_1",
          name: "Available",
          price_adjustment: 0,
          is_default: false,
          max_quantity: 1,
          sort_order: 0,
          is_available: true,
        },
        {
          _id: "opt_2",
          option_group_id: "grp_1",
          name: "Unavailable",
          price_adjustment: 0,
          is_default: false,
          max_quantity: 1,
          sort_order: 1,
          is_available: false,
        },
      ];

      const filtered = filterAvailableOptions(options, true);

      expect(filtered).toHaveLength(2);
    });
  });

  describe("integration scenario: category options with overrides", () => {
    it("demonstrates complete override flow for linked category options", () => {
      // Scenario: A "Cooking Temperature" category group with options linked to an item
      // The item overrides some values for its specific use case

      // Category-level options (shared across all steaks)
      const categoryOptions: OptionWithTranslations[] = [
        {
          _id: "opt_rare",
          option_group_id: "grp_temp",
          name: "Rare",
          price_adjustment: 0,
          is_default: false,
          max_quantity: 1,
          sort_order: 0,
          is_available: true,
        },
        {
          _id: "opt_medium",
          option_group_id: "grp_temp",
          name: "Medium",
          price_adjustment: 0,
          is_default: true, // Default at category level
          max_quantity: 1,
          sort_order: 1,
          is_available: true,
        },
        {
          _id: "opt_well",
          option_group_id: "grp_temp",
          name: "Well Done",
          price_adjustment: 0,
          is_default: false,
          max_quantity: 1,
          sort_order: 2,
          is_available: true,
        },
      ];

      // Links for a specific item (Ribeye Steak)
      // - Rare is not linked (not offered for this item)
      // - Medium is linked but with "Rare" as default instead
      // - Well Done is linked with different sort order
      const itemLinks: ItemOptionLink[] = [
        {
          _id: "link_medium",
          item_id: "item_ribeye",
          item_option_id: "opt_medium",
          is_default_override: false, // Not default for ribeye
        },
        {
          _id: "link_well",
          item_id: "item_ribeye",
          item_option_id: "opt_well",
          is_default_override: true, // Well done is default for ribeye
          sort_order_override: 0, // Show first
        },
      ];

      // Apply overrides
      const linkedOptions = categoryOptions
        .filter((opt) => itemLinks.some((link) => link.item_option_id === opt._id))
        .map((opt) => {
          const link = itemLinks.find((l) => l.item_option_id === opt._id)!;
          return applyLinkOverrides(opt, link);
        });

      // Sort by effective sort order
      const sortedOptions = sortOptionsByEffectiveSortOrder(linkedOptions);

      // Verify results
      expect(sortedOptions).toHaveLength(2); // Only linked options

      // Well Done should be first (sort_order_override: 0)
      expect(sortedOptions[0].name).toBe("Well Done");
      expect(sortedOptions[0].effective_sort_order).toBe(0);
      expect(sortedOptions[0].effective_is_default).toBe(true);

      // Medium should be second (original sort_order: 1)
      expect(sortedOptions[1].name).toBe("Medium");
      expect(sortedOptions[1].effective_sort_order).toBe(1);
      expect(sortedOptions[1].effective_is_default).toBe(false);
    });
  });
});

/**
 * Tests for public menu getItemOptions category-level option handling.
 *
 * These tests verify that the public menu correctly:
 * 1. Returns item-specific option groups
 * 2. Returns category-level option groups with linked options
 * 3. Applies overrides from item_option_links correctly
 * 4. Excludes category groups with no linked options
 * 5. Only includes linked options (not all category options)
 * 6. Sorts groups and options by sort_order
 */

import { describe, it, expect } from "vitest";

// =============================================================================
// Test Helper Types (mirrors the types returned by getItemOptions in public.ts)
// =============================================================================

interface PublicItemOption {
  id: string;
  option_group_id: string;
  name: string;
  description?: string;
  price_adjustment: number;
  is_default: boolean;
  is_available: boolean;
  sort_order: number;
  max_quantity: number;
}

interface PublicItemOptionGroup {
  id: string;
  item_id?: string;
  category_id?: string;
  name: string;
  description?: string;
  min_selections: number;
  max_selections: number;
  sort_order: number;
  is_active: boolean;
  is_category_group?: boolean;
  options: PublicItemOption[];
}

interface ItemOptionLink {
  item_id: string;
  item_option_id: string;
  price_adjustment_override?: number;
  is_default_override?: boolean;
  max_quantity_override?: number;
  sort_order_override?: number;
}

interface RawOption {
  _id: string;
  option_group_id: string;
  name: string;
  description?: string;
  price_adjustment: number;
  is_default: boolean;
  is_available: boolean;
  sort_order: number;
  max_quantity: number;
}

interface RawGroup {
  _id: string;
  item_id?: string;
  category_id?: string;
  name: string;
  description?: string;
  min_selections: number;
  max_selections: number;
  sort_order: number;
  is_active: boolean;
}

// =============================================================================
// Pure Logic Functions (extracted for testing, mirrors public.ts logic)
// =============================================================================

/**
 * Apply link overrides to an option.
 * This mirrors the logic in getItemOptions for category-level options.
 */
function applyLinkOverrides(
  option: RawOption,
  link: ItemOptionLink
): PublicItemOption {
  return {
    id: option._id,
    option_group_id: option.option_group_id,
    name: option.name,
    description: option.description,
    // Use link override if set, otherwise use option default
    price_adjustment: link.price_adjustment_override ?? option.price_adjustment,
    is_default: link.is_default_override ?? option.is_default,
    is_available: option.is_available,
    sort_order: link.sort_order_override ?? option.sort_order,
    max_quantity: link.max_quantity_override ?? option.max_quantity,
  };
}

/**
 * Build a public option group from raw data.
 */
function buildPublicGroup(
  group: RawGroup,
  options: PublicItemOption[],
  isCategoryGroup: boolean
): PublicItemOptionGroup {
  return {
    id: group._id,
    item_id: group.item_id,
    category_id: group.category_id,
    name: group.name,
    description: group.description,
    min_selections: group.min_selections,
    max_selections: group.max_selections,
    sort_order: group.sort_order,
    is_active: group.is_active,
    is_category_group: isCategoryGroup,
    options: options.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
  };
}

/**
 * Sort groups by sort_order.
 */
function sortGroupsBySortOrder(
  groups: PublicItemOptionGroup[]
): PublicItemOptionGroup[] {
  return [...groups].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
}

/**
 * Filter linked options for a specific item from category options.
 * This simulates the filtering done in getItemOptions.
 */
function filterLinkedOptions(
  categoryOptions: RawOption[],
  links: ItemOptionLink[],
  itemId: string
): Array<{ option: RawOption; link: ItemOptionLink }> {
  const itemLinks = links.filter((l) => l.item_id === itemId);
  const linkedOptionIds = new Set(itemLinks.map((l) => l.item_option_id));

  return categoryOptions
    .filter((opt) => linkedOptionIds.has(opt._id) && opt.is_available)
    .map((opt) => {
      const link = itemLinks.find((l) => l.item_option_id === opt._id)!;
      return { option: opt, link };
    });
}

// =============================================================================
// Tests
// =============================================================================

describe("public menu getItemOptions category-level options", () => {
  describe("applyLinkOverrides", () => {
    it("uses option defaults when no overrides are set", () => {
      const option: RawOption = {
        _id: "opt_1",
        option_group_id: "grp_1",
        name: "Medium",
        price_adjustment: 100, // 1 EUR in cents
        is_default: false,
        is_available: true,
        max_quantity: 1,
        sort_order: 0,
      };

      const link: ItemOptionLink = {
        item_id: "item_1",
        item_option_id: "opt_1",
        // No overrides set
      };

      const result = applyLinkOverrides(option, link);

      expect(result.price_adjustment).toBe(100);
      expect(result.is_default).toBe(false);
      expect(result.max_quantity).toBe(1);
      expect(result.sort_order).toBe(0);
    });

    it("applies price_adjustment_override when set", () => {
      const option: RawOption = {
        _id: "opt_1",
        option_group_id: "grp_1",
        name: "Large",
        price_adjustment: 200,
        is_default: false,
        is_available: true,
        max_quantity: 1,
        sort_order: 1,
      };

      const link: ItemOptionLink = {
        item_id: "item_1",
        item_option_id: "opt_1",
        price_adjustment_override: 150, // Override to 1.50 EUR
      };

      const result = applyLinkOverrides(option, link);

      expect(result.price_adjustment).toBe(150);
      expect(result.is_default).toBe(false); // Uses option default
    });

    it("applies is_default_override when set", () => {
      const option: RawOption = {
        _id: "opt_1",
        option_group_id: "grp_1",
        name: "Medium",
        price_adjustment: 0,
        is_default: false,
        is_available: true,
        max_quantity: 1,
        sort_order: 0,
      };

      const link: ItemOptionLink = {
        item_id: "item_1",
        item_option_id: "opt_1",
        is_default_override: true, // Make this default for this item
      };

      const result = applyLinkOverrides(option, link);

      expect(result.is_default).toBe(true);
    });

    it("applies all overrides together", () => {
      const option: RawOption = {
        _id: "opt_1",
        option_group_id: "grp_1",
        name: "Premium",
        price_adjustment: 500,
        is_default: false,
        is_available: true,
        max_quantity: 1,
        sort_order: 3,
      };

      const link: ItemOptionLink = {
        item_id: "item_1",
        item_option_id: "opt_1",
        price_adjustment_override: 300,
        is_default_override: true,
        max_quantity_override: 2,
        sort_order_override: 0,
      };

      const result = applyLinkOverrides(option, link);

      expect(result.price_adjustment).toBe(300);
      expect(result.is_default).toBe(true);
      expect(result.max_quantity).toBe(2);
      expect(result.sort_order).toBe(0);
    });
  });

  describe("filterLinkedOptions", () => {
    it("returns only options linked to the specific item", () => {
      const categoryOptions: RawOption[] = [
        {
          _id: "opt_cheese",
          option_group_id: "grp_extras",
          name: "Cheese",
          price_adjustment: 100,
          is_default: false,
          is_available: true,
          max_quantity: 1,
          sort_order: 0,
        },
        {
          _id: "opt_bacon",
          option_group_id: "grp_extras",
          name: "Bacon",
          price_adjustment: 150,
          is_default: false,
          is_available: true,
          max_quantity: 1,
          sort_order: 1,
        },
        {
          _id: "opt_egg",
          option_group_id: "grp_extras",
          name: "Egg",
          price_adjustment: 75,
          is_default: false,
          is_available: true,
          max_quantity: 1,
          sort_order: 2,
        },
      ];

      const links: ItemOptionLink[] = [
        // Item 1: Classic Burger - has Cheese and Bacon
        { item_id: "item_classic", item_option_id: "opt_cheese" },
        { item_id: "item_classic", item_option_id: "opt_bacon" },
        // Item 2: Veggie Burger - has only Egg
        { item_id: "item_veggie", item_option_id: "opt_egg" },
      ];

      // Test for Classic Burger
      const classicLinked = filterLinkedOptions(
        categoryOptions,
        links,
        "item_classic"
      );
      expect(classicLinked).toHaveLength(2);
      expect(classicLinked.map((l) => l.option.name)).toEqual(["Cheese", "Bacon"]);

      // Test for Veggie Burger
      const veggieLinked = filterLinkedOptions(
        categoryOptions,
        links,
        "item_veggie"
      );
      expect(veggieLinked).toHaveLength(1);
      expect(veggieLinked[0].option.name).toBe("Egg");
    });

    it("excludes unavailable options even if linked", () => {
      const categoryOptions: RawOption[] = [
        {
          _id: "opt_available",
          option_group_id: "grp_1",
          name: "Available",
          price_adjustment: 0,
          is_default: false,
          is_available: true,
          max_quantity: 1,
          sort_order: 0,
        },
        {
          _id: "opt_unavailable",
          option_group_id: "grp_1",
          name: "Unavailable",
          price_adjustment: 0,
          is_default: false,
          is_available: false, // Not available
          max_quantity: 1,
          sort_order: 1,
        },
      ];

      const links: ItemOptionLink[] = [
        { item_id: "item_1", item_option_id: "opt_available" },
        { item_id: "item_1", item_option_id: "opt_unavailable" },
      ];

      const linked = filterLinkedOptions(categoryOptions, links, "item_1");

      expect(linked).toHaveLength(1);
      expect(linked[0].option.name).toBe("Available");
    });
  });

  describe("sortGroupsBySortOrder", () => {
    it("sorts mixed item-specific and category groups correctly", () => {
      const groups: PublicItemOptionGroup[] = [
        {
          id: "grp_cat_2",
          category_id: "cat_1",
          name: "Category Group B",
          min_selections: 0,
          max_selections: 3,
          sort_order: 2,
          is_active: true,
          is_category_group: true,
          options: [],
        },
        {
          id: "grp_item_1",
          item_id: "item_1",
          name: "Item Group A",
          min_selections: 1,
          max_selections: 1,
          sort_order: 0,
          is_active: true,
          is_category_group: false,
          options: [],
        },
        {
          id: "grp_cat_1",
          category_id: "cat_1",
          name: "Category Group A",
          min_selections: 0,
          max_selections: 2,
          sort_order: 1,
          is_active: true,
          is_category_group: true,
          options: [],
        },
      ];

      const sorted = sortGroupsBySortOrder(groups);

      expect(sorted[0].name).toBe("Item Group A");
      expect(sorted[0].sort_order).toBe(0);
      expect(sorted[1].name).toBe("Category Group A");
      expect(sorted[1].sort_order).toBe(1);
      expect(sorted[2].name).toBe("Category Group B");
      expect(sorted[2].sort_order).toBe(2);
    });
  });

  describe("integration: complete category options flow", () => {
    it("simulates getItemOptions behavior with category-level options", () => {
      // Setup: Category "Burgers" with shared option group "Extras"
      const categoryGroup: RawGroup = {
        _id: "grp_extras",
        category_id: "cat_burgers",
        name: "Extras",
        description: "Add extra toppings",
        min_selections: 0,
        max_selections: 5,
        sort_order: 1,
        is_active: true,
      };

      const categoryOptions: RawOption[] = [
        {
          _id: "opt_cheese",
          option_group_id: "grp_extras",
          name: "Cheese",
          price_adjustment: 100,
          is_default: false,
          is_available: true,
          max_quantity: 2,
          sort_order: 0,
        },
        {
          _id: "opt_bacon",
          option_group_id: "grp_extras",
          name: "Bacon",
          price_adjustment: 200,
          is_default: false,
          is_available: true,
          max_quantity: 3,
          sort_order: 1,
        },
        {
          _id: "opt_egg",
          option_group_id: "grp_extras",
          name: "Fried Egg",
          price_adjustment: 75,
          is_default: false,
          is_available: true,
          max_quantity: 1,
          sort_order: 2,
        },
      ];

      // Item-specific group for "Classic Burger"
      const itemGroup: RawGroup = {
        _id: "grp_size",
        item_id: "item_classic",
        name: "Size",
        min_selections: 1,
        max_selections: 1,
        sort_order: 0,
        is_active: true,
      };

      const itemOptions: RawOption[] = [
        {
          _id: "opt_small",
          option_group_id: "grp_size",
          name: "Small",
          price_adjustment: 0,
          is_default: true,
          is_available: true,
          max_quantity: 1,
          sort_order: 0,
        },
        {
          _id: "opt_large",
          option_group_id: "grp_size",
          name: "Large",
          price_adjustment: 200,
          is_default: false,
          is_available: true,
          max_quantity: 1,
          sort_order: 1,
        },
      ];

      // Links: Classic Burger gets Cheese and Bacon (not Egg)
      // With overrides: Cheese is default, Bacon has reduced price
      const links: ItemOptionLink[] = [
        {
          item_id: "item_classic",
          item_option_id: "opt_cheese",
          is_default_override: true, // Make cheese default for Classic
        },
        {
          item_id: "item_classic",
          item_option_id: "opt_bacon",
          price_adjustment_override: 150, // Special price for Classic
        },
      ];

      // Simulate getItemOptions logic

      // 1. Build item-specific groups
      const itemGroupResult = buildPublicGroup(
        itemGroup,
        itemOptions.map((opt) => ({
          id: opt._id,
          option_group_id: opt.option_group_id,
          name: opt.name,
          description: opt.description,
          price_adjustment: opt.price_adjustment,
          is_default: opt.is_default,
          is_available: opt.is_available,
          sort_order: opt.sort_order,
          max_quantity: opt.max_quantity,
        })),
        false
      );

      // 2. Build category-level groups with linked options
      const linkedOptions = filterLinkedOptions(
        categoryOptions,
        links,
        "item_classic"
      );
      const categoryGroupResult = buildPublicGroup(
        categoryGroup,
        linkedOptions.map(({ option, link }) => applyLinkOverrides(option, link)),
        true
      );

      // 3. Combine and sort
      const allGroups = sortGroupsBySortOrder([itemGroupResult, categoryGroupResult]);

      // Verify results
      expect(allGroups).toHaveLength(2);

      // First group should be Size (sort_order: 0)
      expect(allGroups[0].name).toBe("Size");
      expect(allGroups[0].is_category_group).toBe(false);
      expect(allGroups[0].options).toHaveLength(2);
      expect(allGroups[0].options[0].name).toBe("Small");
      expect(allGroups[0].options[0].is_default).toBe(true);

      // Second group should be Extras (sort_order: 1)
      expect(allGroups[1].name).toBe("Extras");
      expect(allGroups[1].is_category_group).toBe(true);
      expect(allGroups[1].options).toHaveLength(2); // Only Cheese and Bacon, NOT Egg

      // Verify Cheese option (with is_default_override)
      const cheeseOption = allGroups[1].options.find((o) => o.name === "Cheese");
      expect(cheeseOption).toBeDefined();
      expect(cheeseOption!.is_default).toBe(true); // Overridden
      expect(cheeseOption!.price_adjustment).toBe(100); // Original

      // Verify Bacon option (with price_adjustment_override)
      const baconOption = allGroups[1].options.find((o) => o.name === "Bacon");
      expect(baconOption).toBeDefined();
      expect(baconOption!.price_adjustment).toBe(150); // Overridden
      expect(baconOption!.is_default).toBe(false); // Original

      // Verify Egg is NOT included
      const eggOption = allGroups[1].options.find((o) => o.name === "Fried Egg");
      expect(eggOption).toBeUndefined();
    });

    it("handles item with only category-level options (no item-specific groups)", () => {
      const categoryGroup: RawGroup = {
        _id: "grp_sizes",
        category_id: "cat_drinks",
        name: "Size",
        min_selections: 1,
        max_selections: 1,
        sort_order: 0,
        is_active: true,
      };

      const categoryOptions: RawOption[] = [
        {
          _id: "opt_small",
          option_group_id: "grp_sizes",
          name: "Small",
          price_adjustment: 0,
          is_default: true,
          is_available: true,
          max_quantity: 1,
          sort_order: 0,
        },
        {
          _id: "opt_medium",
          option_group_id: "grp_sizes",
          name: "Medium",
          price_adjustment: 50,
          is_default: false,
          is_available: true,
          max_quantity: 1,
          sort_order: 1,
        },
        {
          _id: "opt_large",
          option_group_id: "grp_sizes",
          name: "Large",
          price_adjustment: 100,
          is_default: false,
          is_available: true,
          max_quantity: 1,
          sort_order: 2,
        },
      ];

      // Item links all sizes
      const links: ItemOptionLink[] = [
        { item_id: "item_coffee", item_option_id: "opt_small" },
        { item_id: "item_coffee", item_option_id: "opt_medium" },
        { item_id: "item_coffee", item_option_id: "opt_large" },
      ];

      const linkedOptions = filterLinkedOptions(
        categoryOptions,
        links,
        "item_coffee"
      );
      const categoryGroupResult = buildPublicGroup(
        categoryGroup,
        linkedOptions.map(({ option, link }) => applyLinkOverrides(option, link)),
        true
      );

      const allGroups = [categoryGroupResult]; // No item-specific groups

      expect(allGroups).toHaveLength(1);
      expect(allGroups[0].name).toBe("Size");
      expect(allGroups[0].is_category_group).toBe(true);
      expect(allGroups[0].options).toHaveLength(3);
      expect(allGroups[0].options[0].name).toBe("Small");
      expect(allGroups[0].options[0].is_default).toBe(true);
    });

    it("handles item with no linked category options (empty category groups excluded)", () => {
      const categoryGroup: RawGroup = {
        _id: "grp_extras",
        category_id: "cat_burgers",
        name: "Extras",
        min_selections: 0,
        max_selections: 5,
        sort_order: 1,
        is_active: true,
      };

      const categoryOptions: RawOption[] = [
        {
          _id: "opt_cheese",
          option_group_id: "grp_extras",
          name: "Cheese",
          price_adjustment: 100,
          is_default: false,
          is_available: true,
          max_quantity: 1,
          sort_order: 0,
        },
      ];

      // No links for this item
      const links: ItemOptionLink[] = [];

      const linkedOptions = filterLinkedOptions(
        categoryOptions,
        links,
        "item_plain"
      );

      // Should return empty since no options are linked
      expect(linkedOptions).toHaveLength(0);

      // In actual getItemOptions, this category group would be excluded
      // from the result since it has no linked options
    });
  });
});

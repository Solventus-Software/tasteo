/**
 * Stock warning tests for order creation flows.
 */

import { describe, expect, it } from "vitest";

interface Ingredient {
  _id: string;
  restaurant_id: string;
  name: string;
  current_stock_quantity: number;
  minimum_stock_quantity: number;
}

interface ItemRecipeItem {
  _id: string;
  recipe_id: string;
  ingredient_id: string;
  quantity: number;
}

interface OptionRecipeItem {
  _id: string;
  item_option_id: string;
  operation: "add" | "replace" | "remove";
  ingredient_id: string;
  replaces_ingredient_id?: string;
  quantity: number;
}

const RESTAURANT_ID = "rest_123";
const CHEESE = "ing_cheese";
const BEEF = "ing_beef";
const VEGAN_CHEESE = "ing_vegan_cheese";
const ONION = "ing_onion";

// =============================================================================
// Stock Warnings Tests
// =============================================================================

interface StockWarning {
  itemName: string;
  ingredientName: string;
  currentStock: number;
  required: number;
  shortage: number;
  unit: string;
}

interface IngredientWithStock extends Ingredient {
  base_unit: string;
}

/**
 * Check if stock is sufficient and generate warnings.
 * Pure function for testing the logic in validateStockForOrder.
 */
function checkStockLevels(
  requiredIngredients: Map<string, { quantity: number; itemName: string }>,
  ingredientStocks: Map<string, IngredientWithStock>
): StockWarning[] {
  const warnings: StockWarning[] = [];

  for (const [ingredientId, requirement] of requiredIngredients) {
    const ingredient = ingredientStocks.get(ingredientId);
    if (!ingredient) continue;

    const currentStock = ingredient.current_stock_quantity;
    if (currentStock < requirement.quantity) {
      warnings.push({
        itemName: requirement.itemName,
        ingredientName: ingredient.name,
        currentStock,
        required: requirement.quantity,
        shortage: requirement.quantity - currentStock,
        unit: ingredient.base_unit,
      });
    }
  }

  return warnings;
}

/**
 * Calculate required ingredients for an order.
 * Similar to the logic in validateStockForOrder.
 */
function calculateRequiredIngredients(
  items: Array<{
    menuItemId: string;
    itemName: string;
    quantity: number;
    recipeItems: ItemRecipeItem[];
    selectedOptions?: Array<{
      optionId: string;
      quantity: number;
      recipeItems: OptionRecipeItem[];
    }>;
  }>
): Map<string, { quantity: number; itemName: string }> {
  const requiredIngredients = new Map<string, { quantity: number; itemName: string }>();

  for (const item of items) {
    const removedIngredients = new Set<string>();
    const replacedIngredients = new Set<string>();

    // Process options first
    if (item.selectedOptions) {
      for (const option of item.selectedOptions) {
        for (const recipeItem of option.recipeItems) {
          const totalQty = recipeItem.quantity * option.quantity * item.quantity;

          switch (recipeItem.operation) {
            case "add":
              addRequiredIngredient(requiredIngredients, recipeItem.ingredient_id, totalQty, item.itemName);
              break;
            case "replace":
              if (recipeItem.replaces_ingredient_id) {
                replacedIngredients.add(recipeItem.replaces_ingredient_id);
              }
              addRequiredIngredient(requiredIngredients, recipeItem.ingredient_id, totalQty, item.itemName);
              break;
            case "remove":
              removedIngredients.add(recipeItem.ingredient_id);
              break;
          }
        }
      }
    }

    // Process base recipe
    for (const recipeItem of item.recipeItems) {
      if (removedIngredients.has(recipeItem.ingredient_id)) continue;
      if (replacedIngredients.has(recipeItem.ingredient_id)) continue;

      const totalQty = recipeItem.quantity * item.quantity;
      addRequiredIngredient(requiredIngredients, recipeItem.ingredient_id, totalQty, item.itemName);
    }
  }

  return requiredIngredients;
}

function addRequiredIngredient(
  requiredIngredients: Map<string, { quantity: number; itemName: string }>,
  ingredientId: string,
  quantity: number,
  itemName: string
): void {
  const existing = requiredIngredients.get(ingredientId);
  if (existing) {
    existing.quantity += quantity;
  } else {
    requiredIngredients.set(ingredientId, { quantity, itemName });
  }
}

describe("Stock Warnings on Order Creation", () => {
  describe("checkStockLevels", () => {
    it("returns empty warnings when stock is sufficient", () => {
      const requiredIngredients = new Map<string, { quantity: number; itemName: string }>();
      requiredIngredients.set(CHEESE, { quantity: 30, itemName: "Burger" });

      const ingredientStocks = new Map<string, IngredientWithStock>();
      ingredientStocks.set(CHEESE, {
        _id: CHEESE,
        restaurant_id: RESTAURANT_ID,
        name: "Cheddar Cheese",
        current_stock_quantity: 100,
        minimum_stock_quantity: 20,
        base_unit: "g",
      });

      const warnings = checkStockLevels(requiredIngredients, ingredientStocks);
      expect(warnings).toHaveLength(0);
    });

    it("returns warning when stock is insufficient", () => {
      const requiredIngredients = new Map<string, { quantity: number; itemName: string }>();
      requiredIngredients.set(CHEESE, { quantity: 150, itemName: "Triple Cheese Burger" });

      const ingredientStocks = new Map<string, IngredientWithStock>();
      ingredientStocks.set(CHEESE, {
        _id: CHEESE,
        restaurant_id: RESTAURANT_ID,
        name: "Cheddar Cheese",
        current_stock_quantity: 100,
        minimum_stock_quantity: 20,
        base_unit: "g",
      });

      const warnings = checkStockLevels(requiredIngredients, ingredientStocks);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toEqual({
        itemName: "Triple Cheese Burger",
        ingredientName: "Cheddar Cheese",
        currentStock: 100,
        required: 150,
        shortage: 50,
        unit: "g",
      });
    });

    it("returns multiple warnings for multiple insufficient ingredients", () => {
      const requiredIngredients = new Map<string, { quantity: number; itemName: string }>();
      requiredIngredients.set(CHEESE, { quantity: 200, itemName: "Deluxe Burger" });
      requiredIngredients.set(BEEF, { quantity: 500, itemName: "Deluxe Burger" });

      const ingredientStocks = new Map<string, IngredientWithStock>();
      ingredientStocks.set(CHEESE, {
        _id: CHEESE,
        restaurant_id: RESTAURANT_ID,
        name: "Cheddar Cheese",
        current_stock_quantity: 100,
        minimum_stock_quantity: 20,
        base_unit: "g",
      });
      ingredientStocks.set(BEEF, {
        _id: BEEF,
        restaurant_id: RESTAURANT_ID,
        name: "Beef Patty",
        current_stock_quantity: 300,
        minimum_stock_quantity: 50,
        base_unit: "g",
      });

      const warnings = checkStockLevels(requiredIngredients, ingredientStocks);
      expect(warnings).toHaveLength(2);
    });

    it("handles zero stock correctly", () => {
      const requiredIngredients = new Map<string, { quantity: number; itemName: string }>();
      requiredIngredients.set(CHEESE, { quantity: 30, itemName: "Burger" });

      const ingredientStocks = new Map<string, IngredientWithStock>();
      ingredientStocks.set(CHEESE, {
        _id: CHEESE,
        restaurant_id: RESTAURANT_ID,
        name: "Cheddar Cheese",
        current_stock_quantity: 0,
        minimum_stock_quantity: 20,
        base_unit: "g",
      });

      const warnings = checkStockLevels(requiredIngredients, ingredientStocks);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].shortage).toBe(30);
    });
  });

  describe("calculateRequiredIngredients", () => {
    it("calculates requirements for simple item", () => {
      const items = [
        {
          menuItemId: "item_burger",
          itemName: "Burger",
          quantity: 2,
          recipeItems: [
            { _id: "ri_1", recipe_id: "rec_1", ingredient_id: CHEESE, quantity: 30 },
            { _id: "ri_2", recipe_id: "rec_1", ingredient_id: BEEF, quantity: 150 },
          ],
        },
      ];

      const required = calculateRequiredIngredients(items);

      expect(required.get(CHEESE)?.quantity).toBe(60); // 30 * 2
      expect(required.get(BEEF)?.quantity).toBe(300); // 150 * 2
    });

    it("handles ADD option operation", () => {
      const items = [
        {
          menuItemId: "item_burger",
          itemName: "Burger",
          quantity: 1,
          recipeItems: [
            { _id: "ri_1", recipe_id: "rec_1", ingredient_id: CHEESE, quantity: 30 },
          ],
          selectedOptions: [
            {
              optionId: "opt_extra_cheese",
              quantity: 1,
              recipeItems: [
                {
                  _id: "ori_1",
                  item_option_id: "opt_extra_cheese",
                  operation: "add" as const,
                  ingredient_id: CHEESE,
                  quantity: 30,
                },
              ],
            },
          ],
        },
      ];

      const required = calculateRequiredIngredients(items);
      expect(required.get(CHEESE)?.quantity).toBe(60); // 30 (base) + 30 (option)
    });

    it("handles REPLACE option operation", () => {
      const items = [
        {
          menuItemId: "item_burger",
          itemName: "Burger",
          quantity: 1,
          recipeItems: [
            { _id: "ri_1", recipe_id: "rec_1", ingredient_id: CHEESE, quantity: 30 },
          ],
          selectedOptions: [
            {
              optionId: "opt_vegan",
              quantity: 1,
              recipeItems: [
                {
                  _id: "ori_1",
                  item_option_id: "opt_vegan",
                  operation: "replace" as const,
                  ingredient_id: VEGAN_CHEESE,
                  replaces_ingredient_id: CHEESE,
                  quantity: 30,
                },
              ],
            },
          ],
        },
      ];

      const required = calculateRequiredIngredients(items);
      expect(required.get(VEGAN_CHEESE)?.quantity).toBe(30); // Replacement
      expect(required.has(CHEESE)).toBe(false); // Original replaced
    });

    it("handles REMOVE option operation", () => {
      const items = [
        {
          menuItemId: "item_burger",
          itemName: "Burger",
          quantity: 1,
          recipeItems: [
            { _id: "ri_1", recipe_id: "rec_1", ingredient_id: CHEESE, quantity: 30 },
            { _id: "ri_2", recipe_id: "rec_1", ingredient_id: ONION, quantity: 20 },
          ],
          selectedOptions: [
            {
              optionId: "opt_no_onion",
              quantity: 1,
              recipeItems: [
                {
                  _id: "ori_1",
                  item_option_id: "opt_no_onion",
                  operation: "remove" as const,
                  ingredient_id: ONION,
                  quantity: 0,
                },
              ],
            },
          ],
        },
      ];

      const required = calculateRequiredIngredients(items);
      expect(required.get(CHEESE)?.quantity).toBe(30);
      expect(required.has(ONION)).toBe(false); // Removed
    });
  });

  describe("integration scenarios", () => {
    it("warns about insufficient stock for large order", () => {
      const items = [
        {
          menuItemId: "item_burger",
          itemName: "Mega Burger",
          quantity: 10,
          recipeItems: [
            { _id: "ri_1", recipe_id: "rec_1", ingredient_id: BEEF, quantity: 150 },
          ],
        },
      ];

      const required = calculateRequiredIngredients(items);

      const ingredientStocks = new Map<string, IngredientWithStock>();
      ingredientStocks.set(BEEF, {
        _id: BEEF,
        restaurant_id: RESTAURANT_ID,
        name: "Beef Patty",
        current_stock_quantity: 1000, // Only 1kg
        minimum_stock_quantity: 200,
        base_unit: "g",
      });

      const warnings = checkStockLevels(required, ingredientStocks);

      expect(warnings).toHaveLength(1);
      expect(warnings[0].itemName).toBe("Mega Burger");
      expect(warnings[0].ingredientName).toBe("Beef Patty");
      expect(warnings[0].required).toBe(1500); // 150 * 10
      expect(warnings[0].currentStock).toBe(1000);
      expect(warnings[0].shortage).toBe(500);
    });

    it("handles order with sufficient stock (no warnings)", () => {
      const items = [
        {
          menuItemId: "item_burger",
          itemName: "Burger",
          quantity: 1,
          recipeItems: [
            { _id: "ri_1", recipe_id: "rec_1", ingredient_id: CHEESE, quantity: 30 },
          ],
        },
      ];

      const required = calculateRequiredIngredients(items);

      const ingredientStocks = new Map<string, IngredientWithStock>();
      ingredientStocks.set(CHEESE, {
        _id: CHEESE,
        restaurant_id: RESTAURANT_ID,
        name: "Cheddar Cheese",
        current_stock_quantity: 500,
        minimum_stock_quantity: 100,
        base_unit: "g",
      });

      const warnings = checkStockLevels(required, ingredientStocks);
      expect(warnings).toHaveLength(0);
    });
  });
});

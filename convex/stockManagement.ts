/**
 * Stock queries used by the register cart.
 *
 * Everything else that used to live here (bulkAdjust, deductForOrder,
 * internalDeductForOrder, recount, recordWaste, receiveStock, getStockLevels,
 * getLowStockIngredients, getStockMovements, handleAuto86) had no caller and
 * duplicated logic that now lives in convex/lib/domain/inventory/. Removed in
 * migration step 2 of the domain rewrite.
 */
import { query } from "./lib/server";
import { v } from "convex/values";
import {
  checkCartItemStockHandler,
  validateCartStockHandler,
  type CartItemStockShortage,
  type CartStockValidationResult,
} from "./lib/stockManagementHandlers";

/**
 * Check stock availability for adding an item to cart.
 *
 * This query calculates the total ingredient requirements for:
 * 1. The item being added (with its quantity and options)
 * 2. Existing cart items that use the same ingredients
 *
 * Returns shortage information if there isn't enough stock.
 *
 * @param restaurantId - The restaurant ID
 * @param itemId - The menu item being added
 * @param quantity - Quantity being added
 * @param selectedOptions - Options selected for this item
 * @param existingCartItems - Other items in the cart that need the same ingredients
 */
export const checkCartItemStock = query({
  args: {
    restaurantId: v.id("restaurants"),
    itemId: v.id("items"),
    quantity: v.number(),
    selectedOptions: v.optional(
      v.array(
        v.object({
          optionId: v.id("item_options"),
          quantity: v.number(),
        })
      )
    ),
    existingCartItems: v.optional(
      v.array(
        v.object({
          itemId: v.id("items"),
          quantity: v.number(),
          selectedOptions: v.optional(
            v.array(
              v.object({
                optionId: v.id("item_options"),
                quantity: v.number(),
              })
            )
          ),
        })
      )
    ),
  },
  handler: async (ctx, args): Promise<CartStockValidationResult> =>
    checkCartItemStockHandler(ctx, args),
});

/**
 * Validate stock for entire cart.
 *
 * Used when incrementing quantities in the cart to check if the total
 * cart requirements exceed available stock.
 */
export const validateCartStock = query({
  args: {
    restaurantId: v.id("restaurants"),
    cartItems: v.array(
      v.object({
        itemId: v.id("items"),
        quantity: v.number(),
        selectedOptions: v.optional(
          v.array(
            v.object({
              optionId: v.id("item_options"),
              quantity: v.number(),
            })
          )
        ),
      })
    ),
  },
  handler: async (ctx, args): Promise<{
    hasShortage: boolean;
    shortages: CartItemStockShortage[];
  }> => validateCartStockHandler(ctx, args),
});

import { v } from "convex/values";
import { mutation, query } from "../lib/server";
import { requirePermission, requireRestaurantAccess } from "./permissions";

// =============================================================================
// WILDCARD ITEM (Custom Price for POS)
// =============================================================================

/**
 * Ensure a wildcard item exists for a restaurant (idempotent).
 * Creates a hidden category and wildcard item if they don't exist.
 * Returns the wildcard item ID.
 */
export const ensureWildcardItem = mutation({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "orders");

    // Check if wildcard item already exists
    const items = await ctx.db
      .query("items")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .collect();

    const existingWildcard = items.find(
      (item) => item.item_type === "wildcard"
    );
    if (existingWildcard) {
      return existingWildcard._id;
    }

    const now = Date.now();

    // Create hidden category for wildcard items
    const categoryId = await ctx.db.insert("categories", {
      restaurant_id: args.restaurantId,
      name: "Artículos Personalizados",
      sort_order: 99999,
      is_active: false,
      created_at: now,
      updated_at: now,
    });

    // Create the wildcard item
    const itemId = await ctx.db.insert("items", {
      restaurant_id: args.restaurantId,
      category_id: categoryId,
      name: "Artículo Personalizado",
      price: 0,
      sort_order: 0,
      is_available: true,
      is_popular: false,
      is_menu_only: false,
      item_type: "wildcard",
      created_at: now,
      updated_at: now,
    });

    return itemId;
  },
});

/**
 * Get the wildcard item for a restaurant, if it exists.
 */
export const getWildcardItem = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const items = await ctx.db
      .query("items")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .collect();

    return items.find((item) => item.item_type === "wildcard") ?? null;
  },
});

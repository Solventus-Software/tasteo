/**
 * Convex Public Menu Queries
 *
 * This module provides all public-facing menu operations for the Tasteo platform.
 * All queries in this module work WITHOUT authentication - they're meant for
 * customers viewing menus via QR codes or direct links.
 *
 * Features:
 * - Restaurant lookup by slug
 * - Menu with categories and items
 * - Structured menus (fixed-price menus with courses)
 * - Item options for customization
 * - Translation support (language-aware queries)
 *
 * Security:
 * - No authentication required (public access)
 * - Only active restaurants/items are returned
 * - No sensitive data exposed
 */

import { restaurantHasFeature } from "./lib/featureGates";
import { computeOrderDueCents } from "./lib/domain";
import { query, mutation } from "./lib/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { verifyGuestToken } from "./lib/guestTokens";
import { getCurrentUser } from "./lib/auth";
import { cardPaymentAccount, guestChoosesPayment } from "./lib/guestPayments";
import { hashSecurityKey } from "./lib/securityControls";
import {
  getItemOptionsHandler,
  getStructuredMenusHandler,
} from "./lib/publicMenuHandlers";

// =============================================================================
// PUBLIC QUERIES (No auth required)
// =============================================================================

/**
 * Get all items for a specific restaurant (public).
 * Used for basic item listing.
 */
export const getAllItems = query({
  args: {
    restaurantSlug: v.string(),
  },
  handler: async (ctx, args) => {
    // Find restaurant by slug
    const restaurant = await ctx.db
      .query("restaurants")
      .withIndex("by_slug", (q) => q.eq("slug", args.restaurantSlug))
      .first();

    if (!restaurant || !restaurant.is_active) {
      return [];
    }

    const items = await ctx.db
      .query("items")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurant._id))
      .collect();

    return items.filter((item) => item.is_available && item.item_type !== "wildcard");
  },
});

/**
 * Get restaurant by slug (public).
 * Returns public restaurant info with optional translation.
 */
export const getRestaurant = query({
  args: {
    slug: v.string(),
    languageCode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Find restaurant by slug
    const restaurant = await ctx.db
      .query("restaurants")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .first();

    if (!restaurant || !restaurant.is_active) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found or inactive",
      });
    }

    // Ordering and paying from the phone need a plan with ordering.
    const ordering = await restaurantHasFeature(ctx, restaurant._id, "ordering");

    // Restaurant doesn't have translations table - return base fields
    return {
      id: restaurant._id,
      name: restaurant.name,
      slug: restaurant.slug,
      description: restaurant.description || "",
      address: restaurant.address || "",
      phone: restaurant.phone || "",
      logo_url: restaurant.logo_url || "",
      cover_image_url: restaurant.cover_image_url || undefined,
      brand_color: restaurant.brand_color ?? null,
      can_order: ordering && (restaurant.can_order ?? false),
      can_pay_cash: ordering && (restaurant.can_pay_cash ?? false),
      can_pay_card: ordering && Boolean(cardPaymentAccount(restaurant)),
      can_pay_table: ordering && guestChoosesPayment(restaurant),
      supported_languages: restaurant.supported_languages || ["es"],
      google_place_id: restaurant.google_place_id || undefined,
    };
  },
});

/** The colour a restaurant picked for its public pages, or null. */
export const getBrandColor = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const restaurant = await ctx.db
      .query("restaurants")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .first();
    return restaurant?.is_active ? (restaurant.brand_color ?? null) : null;
  },
});

/**
 * Get menu by restaurant slug (public).
 * Returns categories with items and translations.
 */
// Type for language codes to match schema
type LanguageCode = "es" | "en" | "fr" | "it" | "de" | "pt";

export const getMenu = query({
  args: {
    restaurantSlug: v.string(),
    languageCode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const languageCode = (args.languageCode || "es") as LanguageCode;

    // Get restaurant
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

    // Get active categories
    const allCategories = await ctx.db
      .query("categories")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", restaurant._id)
      )
      .collect();

    const activeCategories = allCategories
      .filter((cat) => cat.is_active)
      .sort((a, b) => a.sort_order - b.sort_order);

    // Separate top-level and subcategories
    const topLevelCategories = activeCategories.filter((c) => !c.parent_category_id);
    const subcategoriesMap = new Map<string, typeof activeCategories>();
    for (const cat of activeCategories) {
      if (cat.parent_category_id) {
        if (!subcategoriesMap.has(cat.parent_category_id)) {
          subcategoriesMap.set(cat.parent_category_id, []);
        }
        subcategoriesMap.get(cat.parent_category_id)!.push(cat);
      }
    }

    // Helper to build items with translations for a category
    async function buildItemsForCategory(categoryId: Id<"categories">) {
      const items = await ctx.db
        .query("items")
        .withIndex("by_category_id", (q) => q.eq("category_id", categoryId))
        .collect();

      const availableItems = items
        .filter((item) => item.is_available && !item.is_menu_only && item.item_type !== "wildcard")
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

      return Promise.all(
        availableItems.map(async (item) => {
          const itemTranslations = await ctx.db
            .query("items_translations")
            .withIndex("by_item_and_language", (q) =>
              q.eq("item_id", item._id).eq("language_code", languageCode)
            )
            .collect();

          const itemTranslation = itemTranslations[0];

          return {
            id: item._id,
            name: itemTranslation?.name || item.name,
            description: itemTranslation?.description || item.description,
            price: item.price,
            image_url: item.image_url,
            sort_order: item.sort_order,
            is_available: item.is_available,
            is_popular: item.is_popular,
            is_menu_only: item.is_menu_only,
            preparation_time: item.preparation_time,
            allergens: item.allergens || [],
            dietary_restrictions: item.dietary_restrictions || [],
            restaurant_id: item.restaurant_id,
            category_id: item.category_id,
          };
        })
      );
    }

    // Build menu with items, translations, and subcategories
    const menuCategories = await Promise.all(
      topLevelCategories.map(async (category) => {
        // Get category translation
        const categoryTranslations = await ctx.db
          .query("categories_translations")
          .withIndex("by_category_and_language", (q) =>
            q.eq("category_id", category._id).eq("language_code", languageCode)
          )
          .collect();

        const catTranslation = categoryTranslations[0];

        // Get direct items for this category
        const itemsWithTranslations = await buildItemsForCategory(category._id);

        // Build subcategories with their items
        const subs = subcategoriesMap.get(category._id) || [];
        const subcategoriesWithItems = await Promise.all(
          subs.map(async (sub) => {
            const subTranslations = await ctx.db
              .query("categories_translations")
              .withIndex("by_category_and_language", (q) =>
                q.eq("category_id", sub._id).eq("language_code", languageCode)
              )
              .collect();

            const subTranslation = subTranslations[0];
            const subItems = await buildItemsForCategory(sub._id);

            return {
              id: sub._id,
              name: subTranslation?.name || sub.name,
              description: subTranslation?.description || sub.description,
              sort_order: sub.sort_order,
              items: subItems,
            };
          })
        );

        // Filter out subcategories with no items
        const activeSubcategories = subcategoriesWithItems.filter((s) => s.items.length > 0);

        return {
          id: category._id,
          name: catTranslation?.name || category.name,
          description: catTranslation?.description || category.description,
          is_active: category.is_active,
          sort_order: category.sort_order,
          restaurant_id: category.restaurant_id,
          items: itemsWithTranslations,
          subcategories: activeSubcategories,
        };
      })
    );

    // Filter out categories with no items AND no subcategories with items
    return menuCategories.filter((cat) => cat.items.length > 0 || cat.subcategories.length > 0);
  },
});

/**
 * Get categories for a restaurant (public).
 */
export const getCategories = query({
  args: {
    restaurantSlug: v.string(),
  },
  handler: async (ctx, args) => {
    // Get restaurant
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

    // Get active top-level categories only (for tab navigation)
    const categories = await ctx.db
      .query("categories")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", restaurant._id)
      )
      .collect();

    return categories
      .filter((cat) => cat.is_active && !cat.parent_category_id)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((cat) => ({
        id: cat._id,
        name: cat.name,
        description: cat.description,
        is_active: cat.is_active,
        sort_order: cat.sort_order,
      }));
  },
});

/**
 * Get items for a category (public).
 */
export const getCategoryItems = query({
  args: {
    restaurantSlug: v.string(),
    categoryId: v.id("categories"),
  },
  handler: async (ctx, args) => {
    // Verify restaurant exists and is active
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

    // Get category and verify it belongs to the restaurant
    const category = await ctx.db.get(args.categoryId);
    if (!category || category.restaurant_id !== restaurant._id) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Category not found",
      });
    }

    // Get available items
    const items = await ctx.db
      .query("items")
      .withIndex("by_category_id", (q) => q.eq("category_id", args.categoryId))
      .collect();

    return items
      .filter((item) => item.is_available && !item.is_menu_only)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((item) => ({
        id: item._id,
        name: item.name,
        description: item.description,
        price: item.price,
        image_url: item.image_url,
        sort_order: item.sort_order,
        is_available: item.is_available,
        is_popular: item.is_popular,
        is_menu_only: item.is_menu_only,
        preparation_time: item.preparation_time,
        allergens: item.allergens || [],
      }));
  },
});

/**
 * Get single menu item (public).
 */
export const getMenuItem = query({
  args: {
    restaurantSlug: v.string(),
    itemId: v.id("items"),
    languageCode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const languageCode = (args.languageCode || "es") as LanguageCode;

    // Verify restaurant exists and is active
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

    // Get item
    const item = await ctx.db.get(args.itemId);
    if (!item || !item.is_available || item.is_menu_only) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Menu item not found or not available",
      });
    }

    // Verify item belongs to restaurant via category
    const category = await ctx.db.get(item.category_id);
    if (!category || category.restaurant_id !== restaurant._id) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Menu item not found",
      });
    }

    // Get translation
    const translations = await ctx.db
      .query("items_translations")
      .withIndex("by_item_and_language", (q) =>
        q.eq("item_id", item._id).eq("language_code", languageCode)
      )
      .collect();

    const translation = translations[0];

    return {
      id: item._id,
      name: translation?.name || item.name,
      description: translation?.description || item.description,
      price: item.price,
      image_url: item.image_url,
      is_available: item.is_available,
      is_popular: item.is_popular,
      is_menu_only: item.is_menu_only,
      preparation_time: item.preparation_time,
      allergens: item.allergens || [],
      dietary_restrictions: item.dietary_restrictions || [],
      category: {
        id: category._id,
        name: category.name,
      },
    };
  },
});

/**
 * Get structured menus (fixed-price menus) for a restaurant (public).
 */
export const getStructuredMenus = query({
  args: {
    restaurantSlug: v.string(),
    languageCode: v.optional(v.string()),
  },
  handler: getStructuredMenusHandler,
});

/**
 * Get item options (option groups with options) for a menu item (public).
 *
 * Returns both:
 * 1. Item-specific option groups (existing behavior)
 * 2. Category-level option groups where the item has linked options
 *
 * For category-level groups, only options that are linked to this item are included,
 * and any overrides from item_option_links are applied.
 */
export const getItemOptions = query({
  args: {
    restaurantSlug: v.string(),
    itemId: v.id("items"),
    languageCode: v.optional(v.string()),
  },
  handler: getItemOptionsHandler,
});

// =============================================================================
// PAYMENT VALIDATION QUERIES (Public, for server-side payment validation)
// =============================================================================

/**
 * Get payment details for a single order.
 * Used by the payment intent API route to validate amounts server-side
 * instead of trusting client-provided values.
 *
 * Returns the order's total_amount and the restaurant's stripe_connect_account_id
 * so the API route can verify the client hasn't tampered with the payment amount.
 */
export const getOrderPaymentDetails = query({
  args: {
    orderId: v.string(),
    guestToken: v.string(),
  },
  handler: async (ctx, args) => {
    const sessionData = await verifyGuestToken(args.guestToken);
    if (!sessionData.table_session_id) return null;

    let order;
    try {
      order = await ctx.db.get(args.orderId as Id<"orders">);
    } catch {
      return null;
    }
    if (!order) return null;
    if (order.restaurant_id !== sessionData.restaurant_id) return null;
    if (!order.table_session_id) return null;
    if (
      order.table_session_id &&
      sessionData.table_session_id &&
      order.table_session_id !== sessionData.table_session_id
    ) {
      return null;
    }

    if (order.payment_status !== "pending" || order.status === "cancelled") return null;
    const dueCents = await computeOrderDueCents(ctx, order);
    if (dueCents <= 0) return null;

    const restaurant = await ctx.db.get(order.restaurant_id);
    if (!restaurant) return null;

    return {
      totalAmount: dueCents,
      restaurantId: order.restaurant_id,
      stripeConnectAccountId: cardPaymentAccount(restaurant),
      restaurantSlug: restaurant.slug,
    };
  },
});

/**
 * Get payment details for multiple orders.
 * Used by the multi-order payment intent API route to validate amounts server-side.
 *
 * Returns the sum of all order total_amounts and the restaurant's stripe_connect_account_id.
 * All orders must belong to the same restaurant.
 */
export const getOrdersPaymentDetails = query({
  args: {
    orderIds: v.array(v.string()),
    guestToken: v.string(),
  },
  handler: async (ctx, args) => {
    const sessionData = await verifyGuestToken(args.guestToken);
    if (!sessionData.table_session_id) return null;
    if (args.orderIds.length === 0) return null;

    let totalAmount = 0;
    const amounts: number[] = [];
    let restaurantId: Id<"restaurants"> | null = null;
    let stripeConnectAccountId: string | undefined;
    let restaurantSlug: string | undefined;

    // A repeated id would be charged twice.
    if (new Set(args.orderIds).size !== args.orderIds.length) return null;
    for (const orderId of args.orderIds) {
      let order;
      try {
        order = await ctx.db.get(orderId as Id<"orders">);
      } catch {
        return null;
      }
      if (!order) return null;
      if (order.restaurant_id !== sessionData.restaurant_id) return null;
      if (!order.table_session_id) return null;
      if (
        order.table_session_id &&
        sessionData.table_session_id &&
        order.table_session_id !== sessionData.table_session_id
      ) {
        return null;
      }

      if (order.payment_status !== "pending" || order.status === "cancelled") return null;
      const dueCents = await computeOrderDueCents(ctx, order);
      if (dueCents <= 0) return null;
      amounts.push(dueCents);

      // Verify all orders belong to the same restaurant
      if (restaurantId === null) {
        restaurantId = order.restaurant_id;
        const restaurant = await ctx.db.get(order.restaurant_id);
        if (!restaurant) return null;
        stripeConnectAccountId = cardPaymentAccount(restaurant);
        restaurantSlug = restaurant.slug;
      } else if (order.restaurant_id !== restaurantId) {
        return null; // Orders from different restaurants
      }

      totalAmount += dueCents;
    }

    return {
      totalAmount,
      amounts,
      restaurantId: restaurantId!,
      stripeConnectAccountId,
      restaurantSlug,
    };
  },
});

// =============================================================================
// PUBLIC MUTATIONS
// =============================================================================

/**
 * Record user/guest tracking consent decisions (analytics + session replay).
 * Public mutation to support consent banner flows before authentication.
 */
export const recordTrackingConsent = mutation({
  args: {
    consentType: v.union(
      v.literal("analytics_tracking"),
      v.literal("session_replay")
    ),
    status: v.union(
      v.literal("granted"),
      v.literal("denied"),
      v.literal("withdrawn")
    ),
    policyVersion: v.string(),
    locale: v.string(),
    sourceFlow: v.string(),
    legalTextChecksum: v.string(),
    restaurantSlug: v.optional(v.string()),
    guestToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    const guestTokenHash = args.guestToken
      ? await hashSecurityKey(args.guestToken)
      : undefined;

    await ctx.db.insert("privacy_consent_events", {
      consent_type: args.consentType,
      status: args.status,
      policy_version: args.policyVersion,
      locale: args.locale,
      source_flow: args.sourceFlow,
      legal_text_checksum: args.legalTextChecksum,
      restaurant_slug: args.restaurantSlug,
      user_id: user?._id,
      guest_token_hash: guestTokenHash,
      created_at: Date.now(),
    });

    return { success: true };
  },
});


// =============================================================================
// QR TOKEN QUERIES (Public, for initial page load)
// =============================================================================

/**
 * Validate QR token and get table/restaurant info.
 * Used when customer scans QR code to validate the token server-side.
 */
export const validateQRToken = query({
  args: {
    token: v.string(),
    expectedSlug: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Find table by QR token
    const table = await ctx.db
      .query("restaurant_tables")
      .withIndex("by_qr_token_uuid", (q) => q.eq("qr_token_uuid", args.token))
      .first();

    if (!table || !table.is_active) {
      return { valid: false, error: "Invalid token" };
    }

    // Get restaurant
    const restaurant = await ctx.db.get(table.restaurant_id);
    if (!restaurant || !restaurant.is_active) {
      return { valid: false, error: "Restaurant not active" };
    }

    // If an expected slug was provided, verify it matches
    if (args.expectedSlug && restaurant.slug !== args.expectedSlug) {
      return { valid: false, error: "Token does not match this restaurant" };
    }

    return {
      valid: true,
      tableId: table._id,
      tableNumber: table.table_number,
      capacity: table.capacity,
      restaurant: {
        id: restaurant._id,
        name: restaurant.name,
        slug: restaurant.slug,
        isActive: restaurant.is_active,
      },
    };
  },
});

/**
 * Get table by QR token for redirect.
 * Used by QR entry page to determine redirect path.
 */
export const getTableByQRToken = query({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => {
    // Find table by QR token
    const table = await ctx.db
      .query("restaurant_tables")
      .withIndex("by_qr_token_uuid", (q) => q.eq("qr_token_uuid", args.token))
      .first();

    if (!table || !table.is_active) {
      return null;
    }

    // Get restaurant
    const restaurant = await ctx.db.get(table.restaurant_id);
    if (!restaurant || !restaurant.is_active) {
      return null;
    }

    return {
      tableId: table._id,
      tableNumber: table.table_number,
      capacity: table.capacity,
      restaurantSlug: restaurant.slug,
      restaurantName: restaurant.name,
    };
  },
});

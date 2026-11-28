/**
 * Convex Restaurant Settings Queries and Mutations
 *
 * This module provides all restaurant settings operations for the Tasteo platform.
 * Handles general settings, operating hours, payment settings, and personalization.
 *
 * Features:
 * - General settings (name, address, contact info, languages)
 * - Operating hours (business hours by day of week)
 * - Payment settings (ordering, cash, card, table payment)
 * - Personalization settings (logo, cover image)
 *
 * Security:
 * - All operations require authentication
 * - Access control enforced via requireRestaurantAccess
 * - Write operations require 'settings' permission
 */

import { normalizeBrandColor } from "./lib/brand/palette";
import { assertInvoicingEnabled } from "./lib/serviceConfig";
import { isValidSpanishNif } from "./lib/spanishNif";
import { DEFAULT_BUSINESS_DAY_START_HOUR } from "./lib/timezone";
import { query, mutation } from "./lib/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { requireFeature, requireRestaurantAccess, requirePermission } from "./lib/permissions";
import { Doc } from "./_generated/dataModel";
import {
  tryCompleteRestaurantInfoCard,
  tryCompletePersonalizationCard,
  tryCompleteFiscalDataCard,
} from "./actionCards";

// =============================================================================
// QUERIES
// =============================================================================

/**
 * Get restaurant general settings.
 * Returns restaurant info and operating hours.
 */
export const getRestaurantGeneralSettings = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const restaurant = await ctx.db.get(args.restaurantId);
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    // Get operating hours
    const operatingHours = await ctx.db
      .query("restaurant_operating_hours")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .collect();

    // Sort by day of week
    operatingHours.sort((a, b) => a.day_of_week - b.day_of_week);

    return {
      restaurant: {
        name: restaurant.name,
        slug: restaurant.slug,
        description: restaurant.description,
        address: restaurant.address,
        city: restaurant.city,
        province: restaurant.province,
        postal_code: restaurant.postal_code,
        country: restaurant.country,
        phone: restaurant.phone,
        email: restaurant.email,
        website: restaurant.website,
        can_order: restaurant.can_order,
        can_pay_table: restaurant.can_pay_table,
        supported_languages: restaurant.supported_languages,
        default_language: restaurant.default_language,
      },
      operatingHours: operatingHours.map((hour) => ({
        id: hour._id,
        day_of_week: hour.day_of_week,
        open_time: hour.open_time,
        close_time: hour.close_time,
        is_closed: hour.is_closed,
        is_24_hours: hour.is_24_hours,
      })),
    };
  },
});

/**
 * Get restaurant personalization settings.
 * Returns logo and cover image URLs.
 */
export const getRestaurantPersonalizationSettings = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const restaurant = await ctx.db.get(args.restaurantId);
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    return {
      restaurant: {
        logo_url: restaurant.logo_url,
        cover_image_url: restaurant.cover_image_url,
        brand_color: restaurant.brand_color,
      },
    };
  },
});

/**
 * Get restaurant payment settings.
 * Returns payment-related flags.
 */
export const getRestaurantPaymentSettings = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const restaurant = await ctx.db.get(args.restaurantId);
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    return {
      restaurant: {
        can_order: restaurant.can_order ?? false,
        can_pay_cash: restaurant.can_pay_cash ?? false,
        can_pay_card: restaurant.can_pay_card ?? false,
        can_pay_table: restaurant.can_pay_table ?? false,
        skip_delivered_step: restaurant.skip_delivered_step ?? true,
        auto_send_orders_without_confirmation:
          restaurant.auto_send_orders_without_confirmation ?? false,
        table_session_bill_mode:
          restaurant.table_session_bill_mode ?? "separate_orders",
      },
    };
  },
});

/**
 * Get restaurant inventory settings.
 * Returns inventory feature flags.
 */
export const getInventorySettings = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const restaurant = await ctx.db.get(args.restaurantId);
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    return {
      inventory_enabled: restaurant.inventory_enabled ?? false,
      inventory_auto_deduct: restaurant.inventory_auto_deduct ?? false,
      inventory_low_stock_alerts: restaurant.inventory_low_stock_alerts ?? false,
      inventory_auto_86: restaurant.inventory_auto_86 ?? false,
    };
  },
});

/**
 * Get restaurant fiscal settings.
 * Returns fiscal data required for Spanish invoicing.
 */
export const getFiscalSettings = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const restaurant = await ctx.db.get(args.restaurantId);
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    return {
      nif: restaurant.nif,
      legal_name: restaurant.legal_name,
      fiscal_address: restaurant.fiscal_address,
      fiscal_city: restaurant.fiscal_city,
      fiscal_postal_code: restaurant.fiscal_postal_code,
      fiscal_province: restaurant.fiscal_province,
      invoicing_enabled: restaurant.invoicing_enabled,
      default_vat_rate: restaurant.default_vat_rate,
      business_day_start_hour: restaurant.business_day_start_hour ?? DEFAULT_BUSINESS_DAY_START_HOUR,
    };
  },
});

/**
 * Get operating hours for a restaurant.
 */
export const getOperatingHours = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);

    const operatingHours = await ctx.db
      .query("restaurant_operating_hours")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .collect();

    // Sort by day of week
    operatingHours.sort((a, b) => a.day_of_week - b.day_of_week);

    return operatingHours.map((hour) => ({
      id: hour._id,
      day_of_week: hour.day_of_week,
      open_time: hour.open_time,
      close_time: hour.close_time,
      is_closed: hour.is_closed,
      is_24_hours: hour.is_24_hours,
    }));
  },
});

// =============================================================================
// MUTATIONS
// =============================================================================

/**
 * Update restaurant general settings.
 */
export const updateRestaurantGeneralSettings = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    name: v.optional(v.string()),
    slug: v.optional(v.string()),
    description: v.optional(v.string()),
    address: v.optional(v.string()),
    city: v.optional(v.string()),
    province: v.optional(v.string()),
    postal_code: v.optional(v.string()),
    country: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    website: v.optional(v.string()),
    google_place_id: v.optional(v.string()),
    can_order: v.optional(v.boolean()),
    can_pay_table: v.optional(v.boolean()),
    supported_languages: v.optional(v.array(v.string())),
    default_language: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "settings");

    const { restaurantId, ...updateData } = args;

    // Verify restaurant exists
    const restaurant = await ctx.db.get(restaurantId);
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    // Build update object
    const update: Partial<Doc<"restaurants">> = {
      updated_at: Date.now(),
    };

    if (updateData.name !== undefined) update.name = updateData.name;
    if (updateData.slug !== undefined) update.slug = updateData.slug;
    if (updateData.description !== undefined) update.description = updateData.description;
    if (updateData.address !== undefined) update.address = updateData.address;
    if (updateData.city !== undefined) update.city = updateData.city;
    if (updateData.province !== undefined) update.province = updateData.province;
    if (updateData.postal_code !== undefined) update.postal_code = updateData.postal_code;
    if (updateData.country !== undefined) update.country = updateData.country;
    if (updateData.phone !== undefined) update.phone = updateData.phone;
    if (updateData.email !== undefined) update.email = updateData.email;
    if (updateData.website !== undefined) update.website = updateData.website;
    if (updateData.google_place_id !== undefined) update.google_place_id = updateData.google_place_id;
    if (updateData.can_order !== undefined) update.can_order = updateData.can_order;
    if (updateData.can_pay_table !== undefined) update.can_pay_table = updateData.can_pay_table;
    if (updateData.supported_languages !== undefined) update.supported_languages = updateData.supported_languages;
    if (updateData.default_language !== undefined) update.default_language = updateData.default_language;

    await ctx.db.patch(restaurantId, update);

    // Check if restaurant_info card should be completed
    // (when address, city, and phone are all filled)
    const hasInfoFieldUpdated =
      updateData.address !== undefined ||
      updateData.city !== undefined ||
      updateData.phone !== undefined;

    if (hasInfoFieldUpdated) {
      await tryCompleteRestaurantInfoCard(ctx, restaurantId);
    }

    return await ctx.db.get(restaurantId);
  },
});

/**
 * Update restaurant personalization settings.
 */
export const updatePersonalizationSettings = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    logo_url: v.optional(v.string()),
    cover_image_url: v.optional(v.string()),
    /** "#rrggbb", or null to go back to the Tasteo colours. */
    brand_color: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "settings");

    const { restaurantId, ...updateData } = args;

    // Verify restaurant exists
    const restaurant = await ctx.db.get(restaurantId);
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    // Build update object
    const update: Partial<Doc<"restaurants">> = {
      updated_at: Date.now(),
    };

    if (updateData.logo_url !== undefined) update.logo_url = updateData.logo_url;
    if (updateData.cover_image_url !== undefined) update.cover_image_url = updateData.cover_image_url;
    if (updateData.brand_color !== undefined) {
      const brandColor = normalizeBrandColor(updateData.brand_color);
      if (updateData.brand_color !== null && !brandColor) {
        throw new ConvexError({ code: "BAD_REQUEST", message: "brand_color must be a #rrggbb colour" });
      }
      update.brand_color = brandColor ?? undefined;
    }

    await ctx.db.patch(restaurantId, update);

    // Check if personalization card should be completed
    // (when logo_url and cover_image_url are both filled)
    const hasPersonalizationFieldUpdated =
      updateData.logo_url !== undefined ||
      updateData.cover_image_url !== undefined;

    if (hasPersonalizationFieldUpdated) {
      await tryCompletePersonalizationCard(ctx, restaurantId);
    }

    const updated = await ctx.db.get(restaurantId);

    return {
      logo_url: updated?.logo_url,
      cover_image_url: updated?.cover_image_url,
      brand_color: updated?.brand_color,
    };
  },
});

/**
 * Update restaurant payment settings.
 */
export const updatePaymentSettings = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    can_order: v.optional(v.boolean()),
    can_pay_cash: v.optional(v.boolean()),
    can_pay_card: v.optional(v.boolean()),
    can_pay_table: v.optional(v.boolean()),
    skip_delivered_step: v.optional(v.boolean()),
    auto_send_orders_without_confirmation: v.optional(v.boolean()),
    table_session_bill_mode: v.optional(
      v.union(v.literal("separate_orders"), v.literal("combined_bill"))
    ),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "settings");
    await requireFeature(ctx, args.restaurantId, "ordering");

    const { restaurantId, ...updateData } = args;

    // Verify restaurant exists
    const restaurant = await ctx.db.get(restaurantId);
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    // Build update object
    const update: Partial<Doc<"restaurants">> = {
      updated_at: Date.now(),
    };

    if (updateData.can_order !== undefined) update.can_order = updateData.can_order;
    if (updateData.can_pay_cash !== undefined) update.can_pay_cash = updateData.can_pay_cash;
    if (updateData.can_pay_card !== undefined) update.can_pay_card = updateData.can_pay_card;
    if (updateData.can_pay_table !== undefined) update.can_pay_table = updateData.can_pay_table;
    if (updateData.skip_delivered_step !== undefined) update.skip_delivered_step = updateData.skip_delivered_step;
    if (updateData.auto_send_orders_without_confirmation !== undefined) {
      update.auto_send_orders_without_confirmation =
        updateData.auto_send_orders_without_confirmation;
    }
    if (updateData.table_session_bill_mode !== undefined) {
      update.table_session_bill_mode = updateData.table_session_bill_mode;
    }

    await ctx.db.patch(restaurantId, update);

    const updated = await ctx.db.get(restaurantId);

    return {
      restaurant: {
        can_order: updated?.can_order ?? false,
        can_pay_cash: updated?.can_pay_cash ?? false,
        can_pay_card: updated?.can_pay_card ?? false,
        can_pay_table: updated?.can_pay_table ?? false,
        skip_delivered_step: updated?.skip_delivered_step ?? true,
        auto_send_orders_without_confirmation:
          updated?.auto_send_orders_without_confirmation ?? false,
        table_session_bill_mode:
          updated?.table_session_bill_mode ?? "separate_orders",
      },
    };
  },
});

/**
 * Update operating hours.
 * Replaces all operating hours for the restaurant.
 */
export const updateOperatingHours = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    hours: v.array(
      v.object({
        day_of_week: v.number(),
        open_time: v.optional(v.string()),
        close_time: v.optional(v.string()),
        is_closed: v.boolean(),
        is_24_hours: v.boolean(),
      })
    ),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "settings");

    // Verify restaurant exists
    const restaurant = await ctx.db.get(args.restaurantId);
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    // Delete existing operating hours
    const existingHours = await ctx.db
      .query("restaurant_operating_hours")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .collect();

    for (const hour of existingHours) {
      await ctx.db.delete(hour._id);
    }

    const now = Date.now();

    // Insert new operating hours
    const insertedHours = await Promise.all(
      args.hours.map(async (hour) => {
        const id = await ctx.db.insert("restaurant_operating_hours", {
          restaurant_id: args.restaurantId,
          day_of_week: hour.day_of_week,
          open_time: hour.open_time,
          close_time: hour.close_time,
          is_closed: hour.is_closed,
          is_24_hours: hour.is_24_hours,
          created_at: now,
          updated_at: now,
        });

        return await ctx.db.get(id);
      })
    );

    return insertedHours.map((hour) => ({
      id: hour?._id,
      day_of_week: hour?.day_of_week,
      open_time: hour?.open_time,
      close_time: hour?.close_time,
      is_closed: hour?.is_closed,
      is_24_hours: hour?.is_24_hours,
    }));
  },
});

/**
 * Update restaurant inventory settings.
 * Used for enabling/disabling inventory features.
 */
export const updateInventorySettings = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    inventory_enabled: v.optional(v.boolean()),
    inventory_auto_deduct: v.optional(v.boolean()),
    inventory_low_stock_alerts: v.optional(v.boolean()),
    inventory_auto_86: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "settings");
    await requireFeature(ctx, args.restaurantId, "inventory");

    const { restaurantId, ...updateData } = args;

    // Verify restaurant exists
    const restaurant = await ctx.db.get(restaurantId);
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    // Build update object
    const update: Partial<Doc<"restaurants">> = {
      updated_at: Date.now(),
    };

    if (updateData.inventory_enabled !== undefined) {
      update.inventory_enabled = updateData.inventory_enabled;
      // If disabling inventory, also disable dependent features
      if (!updateData.inventory_enabled) {
        update.inventory_auto_deduct = false;
        update.inventory_low_stock_alerts = false;
        update.inventory_auto_86 = false;
      }
    }
    if (updateData.inventory_auto_deduct !== undefined) update.inventory_auto_deduct = updateData.inventory_auto_deduct;
    if (updateData.inventory_low_stock_alerts !== undefined) update.inventory_low_stock_alerts = updateData.inventory_low_stock_alerts;
    if (updateData.inventory_auto_86 !== undefined) update.inventory_auto_86 = updateData.inventory_auto_86;

    await ctx.db.patch(restaurantId, update);

    const updated = await ctx.db.get(restaurantId);

    return {
      inventory_enabled: updated?.inventory_enabled ?? false,
      inventory_auto_deduct: updated?.inventory_auto_deduct ?? false,
      inventory_low_stock_alerts: updated?.inventory_low_stock_alerts ?? false,
      inventory_auto_86: updated?.inventory_auto_86 ?? false,
    };
  },
});

/**
 * Update restaurant fiscal settings.
 * Used for the restaurant fiscal data shown on invoices.
 */
export const updateFiscalSettings = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    nif: v.optional(v.string()),
    legal_name: v.optional(v.string()),
    fiscal_address: v.optional(v.string()),
    fiscal_city: v.optional(v.string()),
    fiscal_postal_code: v.optional(v.string()),
    fiscal_province: v.optional(v.string()),
    invoicing_enabled: v.optional(v.boolean()),
    default_vat_rate: v.optional(v.number()),
    business_day_start_hour: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "settings");
    await requireFeature(ctx, args.restaurantId, "invoicing");

    const { restaurantId, ...updateData } = args;

    // Verify restaurant exists
    const restaurant = await ctx.db.get(restaurantId);
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    // Build update object
    const update: Partial<Doc<"restaurants">> = {
      updated_at: Date.now(),
    };

    if (updateData.nif !== undefined) {
      const nif = updateData.nif.trim().toUpperCase();
      // It is printed on every invoice. An unchanged value may predate the check.
      if (nif && nif !== restaurant.nif && !isValidSpanishNif(nif)) {
        throw new ConvexError({ code: "BAD_REQUEST", message: "El NIF/CIF no es válido. Revisa la letra o el dígito de control" });
      }
      update.nif = nif;
    }
    if (updateData.legal_name !== undefined) update.legal_name = updateData.legal_name;
    if (updateData.fiscal_address !== undefined) update.fiscal_address = updateData.fiscal_address;
    if (updateData.fiscal_city !== undefined) update.fiscal_city = updateData.fiscal_city;
    if (updateData.fiscal_postal_code !== undefined) update.fiscal_postal_code = updateData.fiscal_postal_code;
    if (updateData.fiscal_province !== undefined) update.fiscal_province = updateData.fiscal_province;
    if (updateData.invoicing_enabled !== undefined) {
      // Switching invoicing on needs the installation to allow it.
      if (updateData.invoicing_enabled && !restaurant.invoicing_enabled) assertInvoicingEnabled();
      update.invoicing_enabled = updateData.invoicing_enabled;
    }
    if (updateData.default_vat_rate !== undefined) update.default_vat_rate = updateData.default_vat_rate;
    if (updateData.business_day_start_hour !== undefined) {
      const hour = updateData.business_day_start_hour;
      if (!Number.isInteger(hour) || hour < 0 || hour > 12) {
        throw new ConvexError({ code: "BAD_REQUEST", message: "The business day must start between 0:00 and 12:00" });
      }
      update.business_day_start_hour = hour;
    }

    await ctx.db.patch(restaurantId, update);

    // Try to complete the fiscal_data action card
    await tryCompleteFiscalDataCard(ctx, restaurantId);

    const updated = await ctx.db.get(restaurantId);

    return {
      nif: updated?.nif,
      legal_name: updated?.legal_name,
      fiscal_address: updated?.fiscal_address,
      fiscal_city: updated?.fiscal_city,
      fiscal_postal_code: updated?.fiscal_postal_code,
      fiscal_province: updated?.fiscal_province,
      invoicing_enabled: updated?.invoicing_enabled,
      default_vat_rate: updated?.default_vat_rate,
    };
  },
});

/**
 * Update single day operating hours.
 * Creates or updates hours for a specific day of the week.
 */
export const updateDayOperatingHours = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    day_of_week: v.number(),
    open_time: v.optional(v.string()),
    close_time: v.optional(v.string()),
    is_closed: v.boolean(),
    is_24_hours: v.boolean(),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "settings");

    // Verify restaurant exists
    const restaurant = await ctx.db.get(args.restaurantId);
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    const now = Date.now();

    // Check if hours exist for this day
    const existingHours = await ctx.db
      .query("restaurant_operating_hours")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .filter((q) => q.eq(q.field("day_of_week"), args.day_of_week))
      .first();

    if (existingHours) {
      // Update existing
      await ctx.db.patch(existingHours._id, {
        open_time: args.open_time,
        close_time: args.close_time,
        is_closed: args.is_closed,
        is_24_hours: args.is_24_hours,
        updated_at: now,
      });

      return await ctx.db.get(existingHours._id);
    } else {
      // Insert new
      const id = await ctx.db.insert("restaurant_operating_hours", {
        restaurant_id: args.restaurantId,
        day_of_week: args.day_of_week,
        open_time: args.open_time,
        close_time: args.close_time,
        is_closed: args.is_closed,
        is_24_hours: args.is_24_hours,
        created_at: now,
        updated_at: now,
      });

      return await ctx.db.get(id);
    }
  },
});

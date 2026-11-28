/**
 * Convex Restaurant Queries and Mutations
 *
 * This module provides all restaurant-related operations for the Tasteo platform.
 *
 * Security:
 * - All operations require authentication via requireCurrentUser
 * - Access control enforced via requireRestaurantAccess and requireOwner helpers
 * - Multi-tenant isolation via restaurant_staff table membership
 */

import { query, mutation } from "./lib/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { requireCurrentUser } from "./lib/auth";
import {
  getCurrentUserRestaurantStaff,
  requireRestaurantAccess,
  requireOwner,
  requireFeature,
} from "./lib/permissions";
import { Id } from "./_generated/dataModel";
import { tenancy } from "./lib/domain";
import {
  tryCompleteRestaurantInfoCard,
  tryCompletePersonalizationCard,
} from "./actionCards";

// =============================================================================
// CONSTANTS: Default Preparation Zones
// =============================================================================

/**
 * Default preparation zones created for new restaurants.
 * These ensure restaurants start with Bar and Cocina zones for order routing.
 */
const DEFAULT_PREPARATION_ZONES = [
  {
    name: "Bar",
    color: "#8B5CF6", // Purple
    icon: "wine",
    sort_order: 0,
  },
  {
    name: "Cocina",
    color: "#F97316", // Orange
    icon: "chef-hat",
    sort_order: 1,
  },
] as const;

// =============================================================================
// HELPER: Default Action Cards for New Restaurants
// =============================================================================

const DEFAULT_ACTION_CARDS = [
  {
    card_type: "restaurant_info",
    title: "Completa la información del restaurante",
    description: "Añade dirección, teléfono y descripción para tu restaurante.",
    action_text: "Completar",
    action_url: "/dashboard/settings#restaurant?section=info",
    priority: 1,
    group_key: "restaurant_data",
  },
  {
    card_type: "fiscal_data",
    title: "Configura los datos fiscales",
    description: "Añade el NIF/CIF, razón social y dirección fiscal para poder emitir facturas.",
    action_text: "Configurar",
    action_url: "/dashboard/settings#restaurant?section=fiscal",
    priority: 2,
    group_key: "restaurant_data",
  },
  {
    card_type: "restaurant_personalization",
    title: "Personaliza tu restaurante",
    description: "Añade el logo y la imagen de portada de tu restaurante.",
    action_text: "Personalizar",
    action_url: "/dashboard/settings#personalization",
    priority: 3,
    group_key: "restaurant_data",
  },
  {
    card_type: "create_category",
    title: "Crea tu primera categoría",
    description: "Organiza tu menú creando categorías como Entrantes, Platos Principales, etc.",
    action_text: "Crear categoría",
    action_url: "/dashboard/categories?action=create",
    priority: 4,
    group_key: "build_menu",
  },
  {
    card_type: "create_first_item",
    title: "Añade tu primer plato",
    description: "Añade un plato a tu menú con nombre, descripción y precio.",
    action_text: "Añadir plato",
    action_url: "/dashboard/items",
    priority: 5,
    group_key: "build_menu",
  },
  {
    card_type: "tables_setup",
    title: "Configura tus mesas",
    description: "Añade las mesas de tu restaurante para gestionar pedidos.",
    action_text: "Configurar mesas",
    action_url: "/dashboard/tables",
    priority: 6,
    group_key: "configure_services",
  },
  // NOTE: Stripe configuration temporarily disabled
  // {
  //   card_type: "configure_stripe",
  //   title: "Configura pagos con Stripe",
  //   description: "Conecta tu cuenta de Stripe para recibir pagos online.",
  //   action_text: "Conectar Stripe",
  //   action_url: "/dashboard/settings?tab=billing",
  //   priority: 6,
  //   group_key: "go_live",
  // },
];

const DEFAULT_ACTION_CARDS_EN: Record<string, { title: string; description: string; action_text: string }> = {
  restaurant_info: {
    title: "Complete restaurant information",
    description: "Add address, phone, and description for your restaurant.",
    action_text: "Complete",
  },
  fiscal_data: {
    title: "Configure fiscal data",
    description: "Add your Tax ID, legal name, and fiscal address to issue invoices.",
    action_text: "Configure",
  },
  restaurant_personalization: {
    title: "Personalize your restaurant",
    description: "Add your restaurant logo and cover image.",
    action_text: "Personalize",
  },
  create_category: {
    title: "Create your first category",
    description: "Organize your menu by creating categories like Starters, Main Courses, etc.",
    action_text: "Create category",
  },
  create_first_item: {
    title: "Add your first dish",
    description: "Add a dish to your menu with name, description, and price.",
    action_text: "Add dish",
  },
  tables_setup: {
    title: "Set up your tables",
    description: "Add your restaurant tables to manage orders.",
    action_text: "Set up tables",
  },
  // NOTE: Stripe configuration temporarily disabled
  // configure_stripe: {
  //   title: "Configure Stripe payments",
  //   description: "Connect your Stripe account to receive online payments.",
  //   action_text: "Connect Stripe",
  // },
};

/**
 * Create default action cards for a new restaurant.
 */
async function createDefaultActionCards(
  db: any,
  restaurantId: Id<"restaurants">,
  now: number
): Promise<void> {
  for (const cardData of DEFAULT_ACTION_CARDS) {
    const cardId = await db.insert("restaurant_action_cards", {
      restaurant_id: restaurantId,
      card_type: cardData.card_type,
      title: cardData.title,
      description: cardData.description,
      action_text: cardData.action_text,
      action_url: cardData.action_url,
      priority: cardData.priority,
      group_key: cardData.group_key,
      status: "pending",
      created_at: now,
      updated_at: now,
    });

    // Add English translation
    const enTranslation = DEFAULT_ACTION_CARDS_EN[cardData.card_type];
    if (enTranslation) {
      await db.insert("action_card_translations", {
        action_card_id: cardId,
        language_code: "en",
        title: enTranslation.title,
        description: enTranslation.description,
        action_text: enTranslation.action_text,
        created_at: now,
        updated_at: now,
      });
    }
  }
}

/**
 * Create default preparation zones for a new restaurant.
 * Creates "Bar" and "Cocina" zones marked as is_default: true.
 *
 * @param db - Database context
 * @param restaurantId - The restaurant to create zones for
 * @param now - Current timestamp
 * @returns Array of created zone IDs
 */
async function createDefaultPreparationZones(
  db: any,
  restaurantId: Id<"restaurants">,
  now: number
): Promise<Id<"preparation_zones">[]> {
  const createdZoneIds: Id<"preparation_zones">[] = [];

  for (const zone of DEFAULT_PREPARATION_ZONES) {
    const zoneId = await db.insert("preparation_zones", {
      restaurant_id: restaurantId,
      name: zone.name,
      color: zone.color,
      icon: zone.icon,
      sort_order: zone.sort_order,
      is_default: true,
      is_active: true,
      created_at: now,
      updated_at: now,
    });

    createdZoneIds.push(zoneId);
  }

  return createdZoneIds;
}

/**
 * Get all restaurants for the current authenticated user.
 *
 * Returns restaurants where the user has an active staff membership.
 * Results are ordered by name.
 *
 * @returns Array of restaurant documents
 */
export const getAll = query({
  args: {},
  handler: async (ctx) => {
    // Get all staff records for the current user
    const staffRecords = await getCurrentUserRestaurantStaff(ctx);

    if (staffRecords.length === 0) {
      return [];
    }

    // Get all restaurant IDs from staff records
    const restaurantIds = staffRecords.map((staff) => staff.restaurant_id);

    // Fetch all restaurants the user has access to
    const restaurants = await Promise.all(
      restaurantIds.map((id) => ctx.db.get(id))
    );

    // Filter out any null values (in case of deleted restaurants) and sort by name
    return restaurants
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

/**
 * Get a specific restaurant by ID.
 *
 * Requires the user to have staff access to the restaurant.
 *
 * @param restaurantId - The Convex ID of the restaurant
 * @returns The restaurant document
 * @throws ConvexError if access denied or restaurant not found
 */
export const getById = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    // Verify user has access to this restaurant
    await requireRestaurantAccess(ctx, args.restaurantId);

    const restaurant = await ctx.db.get(args.restaurantId);

    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    return restaurant;
  },
});

/**
 * Create a new restaurant.
 *
 * Automatically:
 * - Generates a slug from the restaurant name if not provided
 * - Sets the current user as the owner
 * - Creates a restaurant_staff entry with full permissions
 *
 * @param name - Restaurant name (required)
 * @param ...other fields - Optional restaurant configuration
 * @returns The newly created restaurant document
 */
export const create = mutation({
  args: {
    name: v.string(),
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
    logo_url: v.optional(v.string()),
    cover_image_url: v.optional(v.string()),
    timezone: v.optional(v.string()),
    currency: v.optional(v.string()),
    tax_rate: v.optional(v.number()),
    service_fee: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);
    await tenancy.assertCanCreateRestaurant(ctx, user, await ctx.auth.getUserIdentity());

    const now = Date.now();

    // Generate slug from name if not provided
    const slug =
      args.slug ||
      args.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") +
        "-" +
        Math.random().toString(36).substring(2, 8);

    // Create the restaurant
    const restaurantId = await ctx.db.insert("restaurants", {
      owner_id: user._id,
      name: args.name,
      slug,
      description: args.description,
      address: args.address,
      city: args.city,
      province: args.province,
      postal_code: args.postal_code,
      country: args.country,
      phone: args.phone,
      email: args.email,
      website: args.website,
      logo_url: args.logo_url,
      cover_image_url: args.cover_image_url,
      timezone: args.timezone ?? "Europe/Madrid",
      currency: args.currency ?? "EUR",
      tax_rate: args.tax_rate ?? 0,
      service_fee: args.service_fee ?? 0,
      is_active: true,
      can_order: false, // Default to false for security
      can_pay_cash: true,
      can_pay_card: true,
      can_pay_table: true,
      auto_send_orders_without_confirmation: false,
      db_transaction_logging_enabled: false,
      supported_languages: ["es", "en"],
      default_language: "es",
      created_at: now,
      updated_at: now,
    });

    // Add user as restaurant owner with full permissions
    await ctx.db.insert("restaurant_staff", {
      user_id: user._id,
      restaurant_id: restaurantId,
      role: "restaurant_owner",
      permissions: {
        dashboard: true,
        register: true,
        menu: true,
        orders: true,
        tables: true,
        analytics: true,
        staff: true,
        settings: true,
        inventory: true,
      },
      is_active: true,
      created_at: now,
      updated_at: now,
    });

    // Create default action cards for onboarding
    await createDefaultActionCards(ctx.db, restaurantId, now);

    // Create default preparation zones (Bar, Cocina)
    const zoneIds = await createDefaultPreparationZones(ctx.db, restaurantId, now);

    // Return the created restaurant
    const restaurant = await ctx.db.get(restaurantId);
    return restaurant;
  },
});

/**
 * Update a restaurant's basic information.
 *
 * Requires restaurant access (any staff member with settings permission).
 *
 * @param restaurantId - The restaurant to update
 * @param ...fields - Fields to update
 * @returns The updated restaurant document
 */
export const update = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    address: v.optional(v.string()),
    city: v.optional(v.string()),
    province: v.optional(v.string()),
    postal_code: v.optional(v.string()),
    country: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    website: v.optional(v.string()),
    logo_url: v.optional(v.string()),
    cover_image_url: v.optional(v.string()),
    timezone: v.optional(v.string()),
    currency: v.optional(v.string()),
    tax_rate: v.optional(v.number()),
    service_fee: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    // Verify user has access to this restaurant
    await requireRestaurantAccess(ctx, args.restaurantId);

    const { restaurantId, ...updates } = args;

    // Build update object with only provided fields
    const updateFields: Record<string, unknown> = {
      updated_at: Date.now(),
    };

    // Add only non-undefined fields
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) {
        updateFields[key] = value;
      }
    }

    await ctx.db.patch(restaurantId, updateFields);

    // Check if restaurant_info card should be completed
    // (when address, city, and phone are all filled)
    const hasInfoFieldUpdated =
      updates.address !== undefined ||
      updates.city !== undefined ||
      updates.phone !== undefined;

    if (hasInfoFieldUpdated) {
      await tryCompleteRestaurantInfoCard(ctx, restaurantId);
    }

    // Check if personalization card should be completed
    // (when logo_url and cover_image_url are both filled)
    const hasPersonalizationFieldUpdated =
      updates.logo_url !== undefined ||
      updates.cover_image_url !== undefined;

    if (hasPersonalizationFieldUpdated) {
      await tryCompletePersonalizationCard(ctx, restaurantId);
    }

    return await ctx.db.get(restaurantId);
  },
});

/**
 * Toggle ordering functionality for a restaurant.
 *
 * Only restaurant owners can modify ordering settings.
 *
 * @param restaurantId - The restaurant to update
 * @param canOrder - Whether ordering should be enabled
 * @returns Object with restaurant ID, name, and new ordering status
 */
export const toggleOrdering = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    canOrder: v.boolean(),
  },
  handler: async (ctx, args) => {
    // Verify user is restaurant owner
    await requireOwner(ctx, args.restaurantId);
    await requireFeature(ctx, args.restaurantId, "ordering");

    await ctx.db.patch(args.restaurantId, {
      can_order: args.canOrder,
      updated_at: Date.now(),
    });

    const restaurant = await ctx.db.get(args.restaurantId);

    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    return {
      restaurantId: restaurant._id,
      restaurantName: restaurant.name,
      canOrder: restaurant.can_order,
    };
  },
});

/**
 * Get ordering status for a restaurant.
 *
 * Requires staff access to the restaurant.
 *
 * @param restaurantId - The restaurant to check
 * @returns Object with restaurant ID, name, and ordering status
 */
export const getOrderingStatus = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    // Verify user has access to this restaurant
    await requireRestaurantAccess(ctx, args.restaurantId);

    const restaurant = await ctx.db.get(args.restaurantId);

    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    return {
      restaurantId: restaurant._id,
      restaurantName: restaurant.name,
      canOrder: restaurant.can_order,
    };
  },
});

/**
 * Get a restaurant by its slug.
 *
 * This is a public query that doesn't require authentication.
 * Used for public menu pages accessed via QR codes.
 *
 * @param slug - The restaurant's URL slug
 * @returns The restaurant document or null if not found
 */
export const getBySlug = query({
  args: {
    slug: v.string(),
  },
  handler: async (ctx, args) => {
    const restaurant = await ctx.db
      .query("restaurants")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .unique();

    return restaurant;
  },
});

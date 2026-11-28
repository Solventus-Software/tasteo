/**
 * Convex Preparation Zones Queries and Mutations
 *
 * This module provides all preparation zone-related operations for the Tasteo platform.
 * Preparation zones are logical destinations where orders are prepared
 * (e.g., "Cocina", "Bar", "Cold Prep") and are used for order routing.
 *
 * Features:
 * - Zone CRUD operations
 * - Unique name validation per restaurant
 * - Category usage validation on delete
 * - Reordering support
 * - Default zone seeding (Bar, Cocina)
 * - Real-time updates via Convex reactivity
 *
 * Security:
 * - All operations require authentication
 * - Access control enforced via requireRestaurantAccess/requirePermission
 * - Multi-tenant isolation via restaurant_id
 */

import { query, mutation, internalMutation } from "./lib/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { requireFeature, requirePermission } from "./lib/permissions";
import { Doc, Id } from "./_generated/dataModel";
import { getRestaurantPlanTier } from "./lib/featureGates";
import { getPlanLimits } from "./lib/planLimits";

// =============================================================================
// CONSTANTS
// =============================================================================

/**
 * Default zones created for new restaurants
 */
const DEFAULT_ZONES = [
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
// QUERIES
// =============================================================================

/**
 * Get all active preparation zones for a restaurant.
 *
 * @param restaurantId - The restaurant ID
 * @returns Active zones sorted by sort_order
 */
export const getByRestaurant = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    try {
      await requireFeature(ctx, args.restaurantId, "kitchen");
    } catch (error) {
      // Log the error for debugging but return empty array instead of throwing
      // This prevents the UI from breaking when access check fails
      console.error("Access check failed for preparationZones:getByRestaurant:", error);
      return [];
    }

    const zones = await ctx.db
      .query("preparation_zones")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .filter((q) => q.eq(q.field("is_active"), true))
      .collect();

    // Sort by sort_order, then by name
    zones.sort((a, b) => {
      if (a.sort_order !== b.sort_order) {
        return a.sort_order - b.sort_order;
      }
      return a.name.localeCompare(b.name);
    });

    return zones;
  },
});

/**
 * Get all preparation zones for a restaurant (including inactive).
 * Used by admin interfaces.
 *
 * @param restaurantId - The restaurant ID
 * @returns All zones sorted by sort_order
 */
export const getAllByRestaurant = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    try {
      await requireFeature(ctx, args.restaurantId, "kitchen");
    } catch (error) {
      console.error("Access check failed for preparationZones:getAllByRestaurant:", error);
      return [];
    }

    const zones = await ctx.db
      .query("preparation_zones")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .collect();

    // Sort by sort_order, then by name
    zones.sort((a, b) => {
      if (a.sort_order !== b.sort_order) {
        return a.sort_order - b.sort_order;
      }
      return a.name.localeCompare(b.name);
    });

    return zones;
  },
});

/**
 * Get a specific preparation zone by ID.
 *
 * @param id - The zone ID
 * @returns The zone document
 * @throws NOT_FOUND if zone doesn't exist
 */
export const getById = query({
  args: {
    id: v.id("preparation_zones"),
  },
  handler: async (ctx, args) => {
    const zone = await ctx.db.get(args.id);
    if (!zone) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Preparation zone not found",
      });
    }

    await requireFeature(ctx, zone.restaurant_id, "kitchen");

    return zone;
  },
});

/**
 * Get zones with category counts (how many categories use each zone).
 * Note: This is for future use when categories reference preparation_zone_id.
 * Currently categories use preparation_type (bar/kitchen) strings.
 *
 * @param restaurantId - The restaurant ID
 * @returns Zones with categoryCount field
 */
export const getWithCategoryCounts = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    try {
      await requireFeature(ctx, args.restaurantId, "kitchen");
    } catch (error) {
      console.error("Access check failed for preparationZones:getWithCategoryCounts:", error);
      return [];
    }

    const zones = await ctx.db
      .query("preparation_zones")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .filter((q) => q.eq(q.field("is_active"), true))
      .collect();

    // Get all categories for this restaurant
    const categories = await ctx.db
      .query("categories")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .collect();

    // Map zone names to the legacy preparation_type values for backwards compatibility
    const zoneNameToPreparationType: Record<string, string> = {
      Bar: "bar",
      Cocina: "kitchen",
    };

    // Count categories per zone
    // Primary: count categories with preparation_zone_id pointing to this zone
    // Fallback: for categories without preparation_zone_id, match via legacy preparation_type
    const zonesWithCounts = zones.map((zone) => {
      const legacyType = zoneNameToPreparationType[zone.name];
      const categoryCount = categories.filter((cat) => {
        if (cat.preparation_zone_id) {
          return cat.preparation_zone_id === zone._id;
        }
        return legacyType ? cat.preparation_type === legacyType : false;
      }).length;

      return {
        ...zone,
        categoryCount,
      };
    });

    // Sort by sort_order
    zonesWithCounts.sort((a, b) => a.sort_order - b.sort_order);

    return zonesWithCounts;
  },
});

/**
 * Get categories for zone assignment UI.
 * Returns lightweight category data needed for the checkbox list.
 *
 * @param restaurantId - The restaurant ID
 * @returns Active categories with id, name, preparation_zone_id, preparation_type
 */
export const getCategoriesForZoneAssignment = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "kitchen");

    const categories = await ctx.db
      .query("categories")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .filter((q) => q.eq(q.field("is_active"), true))
      .collect();

    return categories
      .map((cat) => ({
        _id: cat._id,
        name: cat.name,
        preparation_zone_id: cat.preparation_zone_id ?? null,
        preparation_type: cat.preparation_type ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

// =============================================================================
// MUTATIONS
// =============================================================================

/**
 * Update which categories are assigned to a preparation zone.
 * Computes a diff from the current state and patches only changed categories.
 *
 * @param restaurantId - Restaurant ID (for access control)
 * @param zoneId - The zone to assign categories to
 * @param categoryIds - The desired final set of category IDs for this zone
 */
export const updateZoneCategoryAssignments = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    zoneId: v.id("preparation_zones"),
    categoryIds: v.array(v.id("categories")),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "tables");

    // Verify zone exists and belongs to this restaurant
    const zone = await ctx.db.get(args.zoneId);
    if (!zone || zone.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Preparation zone not found",
      });
    }

    const allCategories = await ctx.db
      .query("categories")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .filter((q) => q.eq(q.field("is_active"), true))
      .collect();

    const desiredSet = new Set(args.categoryIds.map((id) => id.toString()));

    for (const cat of allCategories) {
      const isCurrentlyAssigned = cat.preparation_zone_id === args.zoneId;
      const shouldBeAssigned = desiredSet.has(cat._id.toString());

      if (shouldBeAssigned && !isCurrentlyAssigned) {
        // Assign to this zone
        await ctx.db.patch(cat._id, { preparation_zone_id: args.zoneId });
      } else if (!shouldBeAssigned && isCurrentlyAssigned) {
        // Unassign from this zone
        await ctx.db.patch(cat._id, { preparation_zone_id: undefined });
      }
    }

    return { success: true };
  },
});

/**
 * Create a new preparation zone.
 *
 * @param restaurantId - The restaurant to create the zone for
 * @param name - Zone name (must be unique within restaurant)
 * @param color - Optional color (hex code)
 * @param icon - Optional icon identifier
 * @param sortOrder - Optional sort order (defaults to next available)
 * @returns The created zone
 * @throws CONFLICT if name already exists
 */
export const create = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    name: v.string(),
    color: v.optional(v.string()),
    icon: v.optional(v.string()),
    sortOrder: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    // Require 'tables' permission for managing zones
    await requirePermission(ctx, args.restaurantId, "tables");

    // Check Pro-only feature: preparation zones
    const tier = await getRestaurantPlanTier(ctx, args.restaurantId);
    const limits = getPlanLimits(tier);
    if (!limits.canCreatePreparationZones) {
      throw new ConvexError({
        code: "PRO_FEATURE_REQUIRED",
        message: "Las zonas de preparación requieren una suscripción Pro.",
        featureName: "preparation_zones",
        upgradeRequired: true,
      });
    }

    // Validate name
    const trimmedName = args.name.trim();
    if (trimmedName.length === 0) {
      throw new ConvexError({
        code: "INVALID_INPUT",
        message: "Zone name is required",
      });
    }

    if (trimmedName.length > 50) {
      throw new ConvexError({
        code: "INVALID_INPUT",
        message: "Zone name must be 50 characters or less",
      });
    }

    // Check for duplicate name within restaurant
    const existingZones = await ctx.db
      .query("preparation_zones")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .filter((q) => q.eq(q.field("is_active"), true))
      .collect();

    const nameExists = existingZones.some(
      (z) => z.name.toLowerCase() === trimmedName.toLowerCase()
    );

    if (nameExists) {
      throw new ConvexError({
        code: "CONFLICT",
        message: `A preparation zone named "${trimmedName}" already exists`,
      });
    }

    // Validate color format if provided
    if (args.color && !/^#[0-9A-Fa-f]{6}$/.test(args.color)) {
      throw new ConvexError({
        code: "INVALID_INPUT",
        message: "Color must be a valid hex code (e.g., #FF5733)",
      });
    }

    // Get next sort order if not provided
    let sortOrder = args.sortOrder;
    if (sortOrder === undefined) {
      const maxSortOrder = existingZones.reduce(
        (max, z) => Math.max(max, z.sort_order),
        -1
      );
      sortOrder = maxSortOrder + 1;
    }

    const now = Date.now();

    const zoneId = await ctx.db.insert("preparation_zones", {
      restaurant_id: args.restaurantId,
      name: trimmedName,
      color: args.color,
      icon: args.icon,
      sort_order: sortOrder,
      is_default: false,
      is_active: true,
      created_at: now,
      updated_at: now,
    });

    return await ctx.db.get(zoneId);
  },
});

/**
 * Update a preparation zone.
 *
 * @param id - Zone ID to update
 * @param name - New name (optional)
 * @param color - New color (optional)
 * @param icon - New icon (optional)
 * @param sortOrder - New sort order (optional)
 * @param isActive - New active status (optional)
 * @returns The updated zone
 */
export const update = mutation({
  args: {
    id: v.id("preparation_zones"),
    name: v.optional(v.string()),
    color: v.optional(v.string()),
    icon: v.optional(v.string()),
    sortOrder: v.optional(v.number()),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const zone = await ctx.db.get(args.id);
    if (!zone) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Preparation zone not found",
      });
    }

    await requirePermission(ctx, zone.restaurant_id, "tables");

    // Build update object
    const updateData: Partial<Doc<"preparation_zones">> = {
      updated_at: Date.now(),
    };

    // Validate and set name if provided
    if (args.name !== undefined) {
      const trimmedName = args.name.trim();
      if (trimmedName.length === 0) {
        throw new ConvexError({
          code: "INVALID_INPUT",
          message: "Zone name is required",
        });
      }

      if (trimmedName.length > 50) {
        throw new ConvexError({
          code: "INVALID_INPUT",
          message: "Zone name must be 50 characters or less",
        });
      }

      // Check for duplicate name (excluding current zone)
      const existingZones = await ctx.db
        .query("preparation_zones")
        .withIndex("by_restaurant_id", (q) =>
          q.eq("restaurant_id", zone.restaurant_id)
        )
        .filter((q) => q.eq(q.field("is_active"), true))
        .collect();

      const nameExists = existingZones.some(
        (z) =>
          z._id !== args.id &&
          z.name.toLowerCase() === trimmedName.toLowerCase()
      );

      if (nameExists) {
        throw new ConvexError({
          code: "CONFLICT",
          message: `A preparation zone named "${trimmedName}" already exists`,
        });
      }

      updateData.name = trimmedName;
    }

    // Validate color if provided
    if (args.color !== undefined) {
      if (args.color && !/^#[0-9A-Fa-f]{6}$/.test(args.color)) {
        throw new ConvexError({
          code: "INVALID_INPUT",
          message: "Color must be a valid hex code (e.g., #FF5733)",
        });
      }
      updateData.color = args.color;
    }

    if (args.icon !== undefined) updateData.icon = args.icon;
    if (args.sortOrder !== undefined) updateData.sort_order = args.sortOrder;
    if (args.isActive !== undefined) updateData.is_active = args.isActive;

    await ctx.db.patch(args.id, updateData);

    return await ctx.db.get(args.id);
  },
});

/**
 * Delete (soft-delete) a preparation zone.
 *
 * If the zone is used by categories, deletion is prevented unless force is true.
 * When force is true, the zone is deactivated instead of truly deleted
 * (preserves referential integrity for historical data).
 *
 * @param id - Zone ID to delete
 * @param force - If true, deactivate even if categories use this zone
 * @returns Success result with warning if categories were affected
 */
export const deleteZone = mutation({
  args: {
    id: v.id("preparation_zones"),
    force: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const zone = await ctx.db.get(args.id);
    if (!zone) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Preparation zone not found",
      });
    }

    try {
      await requirePermission(ctx, zone.restaurant_id, "tables");
    } catch (error) {
      console.error("Permission check failed for deleteZone:", error);
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "You don't have permission to delete preparation zones",
      });
    }

    // Check if zone is a default zone
    if (zone.is_default && !args.force) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message:
          "Cannot delete default zones. Use force=true to deactivate instead.",
      });
    }

    // Check for categories using this zone
    const zoneNameToPreparationType: Record<string, string> = {
      Bar: "bar",
      Cocina: "kitchen",
    };

    const categories = await ctx.db
      .query("categories")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", zone.restaurant_id)
      )
      .collect();

    const legacyType = zoneNameToPreparationType[zone.name];
    const categoryCount = categories.filter((cat) => {
      if (cat.preparation_zone_id) {
        return cat.preparation_zone_id === args.id;
      }
      return legacyType ? cat.preparation_type === legacyType : false;
    }).length;

    if (categoryCount > 0 && !args.force) {
      throw new ConvexError({
        code: "CONFLICT",
        message: `Cannot delete zone: ${categoryCount} category(ies) use this zone. Remove the zone from all categories first, or use force=true to deactivate.`,
      });
    }

    // Soft-delete by setting is_active to false
    await ctx.db.patch(args.id, {
      is_active: false,
      updated_at: Date.now(),
    });

    return {
      success: true,
      deactivated: true,
      affectedCategories: categoryCount,
      message:
        categoryCount > 0
          ? `Zone deactivated. ${categoryCount} category(ies) were using this zone.`
          : "Zone deleted successfully.",
    };
  },
});

/**
 * Permanently delete a preparation zone.
 * Only allowed if no categories reference this zone.
 *
 * @param id - Zone ID to permanently delete
 * @returns Success result
 */
export const permanentlyDelete = mutation({
  args: {
    id: v.id("preparation_zones"),
  },
  handler: async (ctx, args) => {
    const zone = await ctx.db.get(args.id);
    if (!zone) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Preparation zone not found",
      });
    }

    await requirePermission(ctx, zone.restaurant_id, "tables");

    // Check for categories using this zone
    const zoneNameToPreparationType: Record<string, string> = {
      Bar: "bar",
      Cocina: "kitchen",
    };

    const categories = await ctx.db
      .query("categories")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", zone.restaurant_id)
      )
      .collect();

    const legacyType = zoneNameToPreparationType[zone.name];
    const usedByCount = categories.filter((cat) => {
      if (cat.preparation_zone_id) {
        return cat.preparation_zone_id === args.id;
      }
      return legacyType ? cat.preparation_type === legacyType : false;
    }).length;

    if (usedByCount > 0) {
      throw new ConvexError({
        code: "CONFLICT",
        message: `Cannot permanently delete zone: ${usedByCount} category(ies) still use this zone.`,
      });
    }

    // Permanently delete
    await ctx.db.delete(args.id);

    return { success: true, deleted: true };
  },
});

/**
 * Reorder preparation zones.
 *
 * @param restaurantId - Restaurant ID
 * @param zoneIds - Array of zone IDs in desired order
 * @returns Success result
 */
export const reorder = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    zoneIds: v.array(v.id("preparation_zones")),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "tables");

    const now = Date.now();

    // Update sort_order for each zone
    for (let i = 0; i < args.zoneIds.length; i++) {
      const zone = await ctx.db.get(args.zoneIds[i]);

      // Only update if zone exists and belongs to this restaurant
      if (zone && zone.restaurant_id === args.restaurantId) {
        await ctx.db.patch(args.zoneIds[i], {
          sort_order: i,
          updated_at: now,
        });
      }
    }

    return { success: true };
  },
});

// =============================================================================
// INTERNAL MUTATIONS
// =============================================================================

/**
 * Seed default preparation zones for a restaurant.
 * Creates "Bar" and "Cocina" zones marked as is_default: true.
 *
 * This is an internal mutation called during restaurant creation.
 *
 * @param restaurantId - Restaurant ID to seed zones for
 * @returns Array of created zone IDs
 */
export const seedDefaultZones = internalMutation({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const createdZoneIds: Id<"preparation_zones">[] = [];

    // Check if zones already exist for this restaurant
    const existingZones = await ctx.db
      .query("preparation_zones")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .collect();

    if (existingZones.length > 0) {
      // Zones already exist, don't create duplicates
      return existingZones.map((z) => z._id);
    }

    // Create default zones
    for (const defaultZone of DEFAULT_ZONES) {
      const zoneId = await ctx.db.insert("preparation_zones", {
        restaurant_id: args.restaurantId,
        name: defaultZone.name,
        color: defaultZone.color,
        icon: defaultZone.icon,
        sort_order: defaultZone.sort_order,
        is_default: true,
        is_active: true,
        created_at: now,
        updated_at: now,
      });

      createdZoneIds.push(zoneId);
    }

    return createdZoneIds;
  },
});

/**
 * Ensure default zones exist for a restaurant.
 * If no zones exist, creates the defaults.
 * Called when accessing zones for the first time or during migration.
 *
 * This is a public mutation that can be called from the frontend
 * to ensure zones exist before showing the management UI.
 *
 * @param restaurantId - Restaurant ID
 * @returns Object with zones array and wasCreated flag
 */
export const ensureDefaultZones = mutation({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "kitchen");

    const existingZones = await ctx.db
      .query("preparation_zones")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .filter((q) => q.eq(q.field("is_active"), true))
      .collect();

    if (existingZones.length > 0) {
      return { zones: existingZones, wasCreated: false };
    }

    // Create default zones
    const now = Date.now();
    const createdZones: Doc<"preparation_zones">[] = [];

    for (const defaultZone of DEFAULT_ZONES) {
      const zoneId = await ctx.db.insert("preparation_zones", {
        restaurant_id: args.restaurantId,
        name: defaultZone.name,
        color: defaultZone.color,
        icon: defaultZone.icon,
        sort_order: defaultZone.sort_order,
        is_default: true,
        is_active: true,
        created_at: now,
        updated_at: now,
      });

      const zone = await ctx.db.get(zoneId);
      if (zone) {
        createdZones.push(zone);
      }
    }

    return { zones: createdZones, wasCreated: true };
  },
});

/**
 * Convex Sections Queries and Mutations
 *
 * This module provides all section-related operations for the Tasteo platform.
 * Sections are used to organize tables on the floor plan (e.g., "Terrace", "Main Hall", "Bar Area").
 *
 * Features:
 * - Section CRUD operations
 * - Reordering support
 * - Real-time updates via Convex reactivity
 *
 * Security:
 * - All operations require authentication
 * - Access control enforced via requireRestaurantAccess
 * - Multi-tenant isolation via restaurant_id
 */

import { query, mutation } from "./lib/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { requireFeature } from "./lib/permissions";
import { Doc } from "./_generated/dataModel";

// =============================================================================
// QUERIES
// =============================================================================

/**
 * Get all sections for a restaurant.
 *
 * @param restaurantId - The restaurant ID
 * @returns Sections sorted by sort_order, then name
 */
export const getAll = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "tables");

    const sections = await ctx.db
      .query("restaurant_sections")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();

    // Sort by sort_order, then by name
    sections.sort((a, b) => {
      if (a.sort_order !== b.sort_order) {
        return a.sort_order - b.sort_order;
      }
      return a.name.localeCompare(b.name);
    });

    return sections;
  },
});

/**
 * Get a specific section by ID.
 */
export const getById = query({
  args: {
    id: v.id("restaurant_sections"),
  },
  handler: async (ctx, args) => {
    const section = await ctx.db.get(args.id);
    if (!section) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Section not found",
      });
    }

    await requireFeature(ctx, section.restaurant_id, "tables");

    return section;
  },
});

/**
 * Get sections with table counts.
 */
export const getAllWithTableCounts = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "tables");

    const sections = await ctx.db
      .query("restaurant_sections")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();

    // Get table counts for each section
    const sectionsWithCounts = await Promise.all(
      sections.map(async (section) => {
        const tables = await ctx.db
          .query("restaurant_tables")
          .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
          .filter((q) => q.eq(q.field("section_id"), section._id))
          .collect();

        return {
          ...section,
          tableCount: tables.length,
        };
      })
    );

    // Sort by sort_order, then by name
    sectionsWithCounts.sort((a, b) => {
      if (a.sort_order !== b.sort_order) {
        return a.sort_order - b.sort_order;
      }
      return a.name.localeCompare(b.name);
    });

    return sectionsWithCounts;
  },
});

// =============================================================================
// MUTATIONS
// =============================================================================

/**
 * Create a new section.
 */
export const create = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    name: v.string(),
    sortOrder: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "tables");

    if (!args.name || args.name.trim().length === 0) {
      throw new ConvexError({
        code: "INVALID_INPUT",
        message: "Section name is required",
      });
    }

    // Get the next sort order if not provided
    let sortOrder = args.sortOrder;
    if (sortOrder === undefined) {
      const existingSections = await ctx.db
        .query("restaurant_sections")
        .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
        .collect();

      const maxSortOrder = existingSections.reduce(
        (max, s) => Math.max(max, s.sort_order),
        -1
      );
      sortOrder = maxSortOrder + 1;
    }

    const now = Date.now();

    const sectionId = await ctx.db.insert("restaurant_sections", {
      restaurant_id: args.restaurantId,
      name: args.name.trim(),
      sort_order: sortOrder,
      created_at: now,
      updated_at: now,
    });

    return await ctx.db.get(sectionId);
  },
});

/**
 * Update a section.
 */
export const update = mutation({
  args: {
    id: v.id("restaurant_sections"),
    name: v.optional(v.string()),
    sortOrder: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const section = await ctx.db.get(args.id);
    if (!section) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Section not found",
      });
    }

    await requireFeature(ctx, section.restaurant_id, "tables");

    // Validate name if provided
    if (args.name !== undefined && args.name.trim().length === 0) {
      throw new ConvexError({
        code: "INVALID_INPUT",
        message: "Section name is required",
      });
    }

    // Build update data
    const updateData: Partial<Doc<"restaurant_sections">> = {
      updated_at: Date.now(),
    };

    if (args.name !== undefined) updateData.name = args.name.trim();
    if (args.sortOrder !== undefined) updateData.sort_order = args.sortOrder;

    await ctx.db.patch(args.id, updateData);

    return await ctx.db.get(args.id);
  },
});

/**
 * Delete a section.
 * Tables in this section will be unassigned (section_id set to null).
 */
export const deleteSection = mutation({
  args: {
    id: v.id("restaurant_sections"),
  },
  handler: async (ctx, args) => {
    const section = await ctx.db.get(args.id);
    if (!section) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Section not found",
      });
    }

    await requireFeature(ctx, section.restaurant_id, "tables");

    // Unassign all tables from this section
    const tables = await ctx.db
      .query("restaurant_tables")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", section.restaurant_id))
      .filter((q) => q.eq(q.field("section_id"), args.id))
      .collect();

    const now = Date.now();
    for (const table of tables) {
      await ctx.db.patch(table._id, {
        section_id: undefined,
        updated_at: now,
      });
    }

    // Delete the section
    await ctx.db.delete(args.id);

    return { success: true, unassignedTables: tables.length };
  },
});

/**
 * Reorder sections.
 */
export const reorder = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    sectionIds: v.array(v.id("restaurant_sections")),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "tables");

    const now = Date.now();

    // Update sort_order for each section
    for (let i = 0; i < args.sectionIds.length; i++) {
      const section = await ctx.db.get(args.sectionIds[i]);
      if (section && section.restaurant_id === args.restaurantId) {
        await ctx.db.patch(args.sectionIds[i], {
          sort_order: i,
          updated_at: now,
        });
      }
    }

    return { success: true };
  },
});

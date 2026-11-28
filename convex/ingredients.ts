/**
 * Convex Ingredients Queries and Mutations
 *
 * This module provides all ingredient-related operations for the Tasteo inventory system.
 * Part of Phase 1 of the inventory management feature.
 *
 * Features:
 * - CRUD operations for ingredients
 * - Stock level tracking with low-stock alerts
 * - Cost tracking with historical records
 * - Inventory adjustments with audit trail
 *
 * Security:
 * - All operations require authentication
 * - Access control enforced via requirePermission for mutations (inventory permission)
 * - Multi-tenant isolation via restaurant_id
 */

import { query, mutation } from "./lib/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { requirePermission, requireFeature } from "./lib/permissions";
import {
  ingredientUnitValidator,
  costChangeReasonValidator,
} from "./schema";
import { Id, Doc } from "./_generated/dataModel";
import { QueryCtx, MutationCtx } from "./lib/server";
import { checkResourceLimit } from "./lib/featureGates";
import { isUnlimited } from "./lib/planLimits";
import { inventoryAdjustmentTypeValidator, inventoryReferenceTypeValidator } from "./lib/schemaValidators";
import { getAllAdjustmentsHandler } from "./lib/ingredientAdjustmentHandlers";
import { adjustStock, assertUnitCost, changeIngredientCost } from "./lib/domain";

// =============================================================================
// Constants
// =============================================================================

/**
 * Default shrinkage rate for new ingredients (5%)
 */
const DEFAULT_SHRINKAGE_RATE = 0.05;

/** Server-side rules for the fields a person types. */
function validateIngredientFields(fields: {
  name?: string;
  category?: string;
  currentStockQuantity?: number;
  minimumStockQuantity?: number;
  defaultShrinkageRate?: number;
}): void {
  const reject = (message: string) => {
    throw new ConvexError({ code: "BAD_REQUEST", message });
  };
  const notNegative = (value: number | undefined) =>
    value === undefined || (Number.isFinite(value) && value >= 0);
  if (fields.name !== undefined && !fields.name.trim()) reject("Name is required");
  if (fields.category !== undefined && !fields.category.trim()) reject("Category is required");
  if (!notNegative(fields.currentStockQuantity)) reject("Stock cannot be negative");
  if (!notNegative(fields.minimumStockQuantity)) reject("Minimum stock cannot be negative");
  if (
    fields.defaultShrinkageRate !== undefined &&
    !(fields.defaultShrinkageRate >= 0 && fields.defaultShrinkageRate < 1)
  ) {
    reject("Shrinkage must be between 0% and 100%");
  }
}

/**
 * Default minimum stock quantity for new ingredients
 */
const DEFAULT_MINIMUM_STOCK = 0;

// =============================================================================
// Helper Types
// =============================================================================

type Ingredient = Doc<"ingredients">;

// =============================================================================
// TYPES
// =============================================================================

/**
 * Severity level for low stock items.
 * - critical: Stock is at 0 or negative (completely out)
 * - high: Stock is less than 25% of minimum
 * - medium: Stock is less than 50% of minimum
 * - low: Stock is below minimum but above 50%
 */
export type LowStockSeverity = "critical" | "high" | "medium" | "low";

/**
 * Low stock ingredient with calculated shortage and severity.
 */
export interface LowStockIngredient {
  _id: string;
  name: string;
  category: string;
  base_unit: string;
  current_stock_quantity: number;
  minimum_stock_quantity: number;
  shortage_amount: number;
  suggested_reorder_quantity: number;
  severity: LowStockSeverity;
  severity_percent: number;
}

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Verify ingredient exists and belongs to the restaurant.
 */
async function getIngredientWithAccess(
  ctx: QueryCtx | MutationCtx,
  ingredientId: Id<"ingredients">,
  restaurantId: Id<"restaurants">
): Promise<Ingredient> {
  const ingredient = await ctx.db.get(ingredientId);

  if (!ingredient) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Ingredient not found",
    });
  }

  if (ingredient.restaurant_id !== restaurantId) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Ingredient not found",
    });
  }

  return ingredient;
}

// =============================================================================
// QUERIES
// =============================================================================

/**
 * Get all ingredients for a restaurant with optional filters.
 *
 * @param restaurantId - The restaurant ID
 * @param category - Optional category filter
 * @param search - Optional search term for name/description
 * @param lowStockOnly - If true, only returns ingredients where current_stock < minimum_stock
 * @param isActive - If provided, filters by active status
 * @returns Array of ingredients matching the filters
 */
export const getAll = query({
  args: {
    restaurantId: v.id("restaurants"),
    category: v.optional(v.string()),
    search: v.optional(v.string()),
    lowStockOnly: v.optional(v.boolean()),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "inventory");

    // Build query based on filters
    let ingredients: Ingredient[];

    if (args.category) {
      // Use category index
      ingredients = await ctx.db
        .query("ingredients")
        .withIndex("by_restaurant_and_category", (q) =>
          q.eq("restaurant_id", args.restaurantId).eq("category", args.category!)
        )
        .collect();
    } else if (args.isActive !== undefined) {
      // Use active index
      ingredients = await ctx.db
        .query("ingredients")
        .withIndex("by_restaurant_and_active", (q) =>
          q.eq("restaurant_id", args.restaurantId).eq("is_active", args.isActive!)
        )
        .collect();
    } else {
      // Get all for restaurant
      ingredients = await ctx.db
        .query("ingredients")
        .withIndex("by_restaurant_id", (q) =>
          q.eq("restaurant_id", args.restaurantId)
        )
        .collect();
    }

    // Apply additional filters in memory
    let filtered = ingredients;

    // Filter by isActive if category filter was used (since we couldn't use both indexes)
    if (args.category && args.isActive !== undefined) {
      filtered = filtered.filter((i) => i.is_active === args.isActive);
    }

    // Filter by search term
    if (args.search) {
      const searchLower = args.search.toLowerCase();
      filtered = filtered.filter(
        (i) =>
          i.name.toLowerCase().includes(searchLower) ||
          (i.description && i.description.toLowerCase().includes(searchLower))
      );
    }

    // Filter low stock only
    if (args.lowStockOnly) {
      filtered = filtered.filter(
        (i) => i.current_stock_quantity < i.minimum_stock_quantity
      );
    }

    // Sort by name
    filtered.sort((a, b) => a.name.localeCompare(b.name));

    return filtered;
  },
});

/**
 * Get a single ingredient by ID with validation.
 *
 * @param ingredientId - The ingredient ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns The ingredient document
 */
export const getById = query({
  args: {
    ingredientId: v.id("ingredients"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "inventory");

    const ingredient = await getIngredientWithAccess(
      ctx,
      args.ingredientId,
      args.restaurantId
    );

    return ingredient;
  },
});

/**
 * Get ingredients where current_stock < minimum_stock.
 *
 * This query returns all ingredients that are below their minimum stock level,
 * useful for generating low stock alerts and reorder notifications.
 *
 * @param restaurantId - The restaurant ID
 * @returns Array of ingredients with low stock
 */
export const getLowStockAlerts = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "inventory");

    // Get all active ingredients for the restaurant
    const ingredients = await ctx.db
      .query("ingredients")
      .withIndex("by_restaurant_and_active", (q) =>
        q.eq("restaurant_id", args.restaurantId).eq("is_active", true)
      )
      .collect();

    // Filter to those with low stock
    const lowStock = ingredients.filter(
      (i) => i.current_stock_quantity < i.minimum_stock_quantity
    );

    // Sort by how far below minimum (most critical first)
    lowStock.sort((a, b) => {
      const aDeficit = a.minimum_stock_quantity - a.current_stock_quantity;
      const bDeficit = b.minimum_stock_quantity - b.current_stock_quantity;
      return bDeficit - aDeficit;
    });

    return lowStock;
  },
});

/**
 * Get all ingredients with stock below minimum for a restaurant.
 *
 * Returns ingredients sorted by severity (most critical first).
 * Respects the inventory_low_stock_alerts setting - returns empty array if disabled.
 *
 * Severity calculation:
 * - critical: current_stock <= 0
 * - high: current_stock < minimum * 0.25
 * - medium: current_stock < minimum * 0.50
 * - low: current_stock < minimum
 */
export const getLowStockIngredients = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args): Promise<LowStockIngredient[]> => {
    await requireFeature(ctx, args.restaurantId, "inventory");

    // Check if restaurant has low stock alerts enabled
    const restaurant = await ctx.db.get(args.restaurantId);
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    // If inventory system or low stock alerts are disabled, return empty
    if (!restaurant.inventory_enabled || !restaurant.inventory_low_stock_alerts) {
      return [];
    }

    // Get all active ingredients for the restaurant
    const ingredients = await ctx.db
      .query("ingredients")
      .withIndex("by_restaurant_and_active", (q) =>
        q.eq("restaurant_id", args.restaurantId).eq("is_active", true)
      )
      .collect();

    // Filter to only ingredients below minimum stock
    const lowStockIngredients = ingredients.filter(
      (ing) => ing.current_stock_quantity < ing.minimum_stock_quantity
    );

    // Calculate severity and shortage for each ingredient
    const enrichedIngredients: LowStockIngredient[] = lowStockIngredients.map((ing) => {
      const shortage = ing.minimum_stock_quantity - ing.current_stock_quantity;
      const suggestedReorder = shortage * 2; // Reorder double the shortage

      // Calculate severity based on how far below minimum
      let severity: LowStockSeverity;
      let severityPercent: number;

      if (ing.current_stock_quantity <= 0) {
        severity = "critical";
        severityPercent = 100;
      } else {
        const percentOfMinimum = (ing.current_stock_quantity / ing.minimum_stock_quantity) * 100;
        severityPercent = 100 - percentOfMinimum;

        if (percentOfMinimum < 25) {
          severity = "high";
        } else if (percentOfMinimum < 50) {
          severity = "medium";
        } else {
          severity = "low";
        }
      }

      return {
        _id: ing._id,
        name: ing.name,
        category: ing.category,
        base_unit: ing.base_unit,
        current_stock_quantity: ing.current_stock_quantity,
        minimum_stock_quantity: ing.minimum_stock_quantity,
        shortage_amount: shortage,
        suggested_reorder_quantity: suggestedReorder,
        severity,
        severity_percent: Math.round(severityPercent),
      };
    });

    // Sort by severity (critical first, then high, medium, low)
    const severityOrder: Record<LowStockSeverity, number> = {
      critical: 0,
      high: 1,
      medium: 2,
      low: 3,
    };

    return enrichedIngredients.sort((a, b) => {
      // First sort by severity
      const severityDiff = severityOrder[a.severity] - severityOrder[b.severity];
      if (severityDiff !== 0) return severityDiff;

      // Then by shortage percent (higher percent = more urgent)
      return b.severity_percent - a.severity_percent;
    });
  },
});

/**
 * Get cost history for an ingredient.
 *
 * Returns the history of cost changes for an ingredient, sorted by
 * effective date descending (most recent first).
 *
 * @param ingredientId - The ingredient ID
 * @param restaurantId - The restaurant ID (for access control)
 * @param limit - Optional limit on number of records to return
 * @returns Array of cost history entries
 */
export const getCostHistory = query({
  args: {
    ingredientId: v.id("ingredients"),
    restaurantId: v.id("restaurants"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "inventory");

    // Verify ingredient access
    await getIngredientWithAccess(ctx, args.ingredientId, args.restaurantId);

    // Get cost history
    const history = await ctx.db
      .query("ingredient_cost_history")
      .withIndex("by_ingredient_and_date", (q) =>
        q.eq("ingredient_id", args.ingredientId)
      )
      .order("desc")
      .take(Math.min(Math.max(args.limit ?? 100, 1), 500));
    return history;
  },
});

// =============================================================================
// MUTATIONS
// =============================================================================

/**
 * Create a new ingredient with initial cost history entry.
 *
 * Creates the ingredient record and logs the initial cost as the first
 * cost history entry with reason "initial_creation".
 *
 * @param restaurantId - The restaurant ID
 * @param name - Ingredient name
 * @param category - Category for organization
 * @param baseUnit - Unit of measurement
 * @param currentCostPerUnit - Current cost per unit in cents
 * @param currentStockQuantity - Initial stock quantity
 * @param minimumStockQuantity - Minimum stock level for alerts
 * @param description - Optional description
 * @param defaultShrinkageRate - Optional shrinkage rate (default 0.05)
 * @param sku - Optional SKU code
 * @param barcode - Optional barcode
 * @returns The created ingredient
 */
export const create = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    name: v.string(),
    category: v.string(),
    baseUnit: ingredientUnitValidator,
    currentCostPerUnit: v.number(),
    currentStockQuantity: v.optional(v.number()),
    minimumStockQuantity: v.optional(v.number()),
    description: v.optional(v.string()),
    defaultShrinkageRate: v.optional(v.number()),
    sku: v.optional(v.string()),
    barcode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requirePermission(ctx, args.restaurantId, "inventory");
    assertUnitCost(args.currentCostPerUnit);
    validateIngredientFields(args);

    // Check subscription limit for ingredients
    const { canAdd, currentCount, limit, tier } = await checkResourceLimit(
      ctx,
      args.restaurantId,
      "ingredients"
    );

    if (!canAdd) {
      throw new ConvexError({
        code: "PLAN_LIMIT_EXCEEDED",
        message: `Ingredient limit reached. Your ${tier} plan allows ${isUnlimited(limit) ? "unlimited" : limit} ingredients. Current: ${currentCount}`,
        upgradeRequired: true,
        currentCount,
        limit: isUnlimited(limit) ? -1 : limit, // -1 indicates unlimited for serialization
        tier,
      });
    }

    const now = Date.now();


    // Create the ingredient
    const ingredientId = await ctx.db.insert("ingredients", {
      restaurant_id: args.restaurantId,
      name: args.name.trim(),
      description: args.description,
      category: args.category.trim(),
      base_unit: args.baseUnit,
      current_cost_per_unit: args.currentCostPerUnit,
      current_stock_quantity: args.currentStockQuantity ?? 0,
      minimum_stock_quantity: args.minimumStockQuantity ?? DEFAULT_MINIMUM_STOCK,
      default_shrinkage_rate: args.defaultShrinkageRate ?? DEFAULT_SHRINKAGE_RATE,
      sku: args.sku,
      barcode: args.barcode,
      is_active: true,
      created_at: now,
      updated_at: now,
    });

    // Create initial cost history entry
    await ctx.db.insert("ingredient_cost_history", {
      restaurant_id: args.restaurantId,
      ingredient_id: ingredientId,
      old_cost_per_unit: 0,
      new_cost_per_unit: args.currentCostPerUnit,
      cost_change_percent: 0, // N/A for initial creation
      change_reason: "initial_creation",
      changed_by: user._id,
      effective_date: now,
      created_at: now,
    });

    return await ctx.db.get(ingredientId);
  },
});

/**
 * Update an ingredient. Creates cost history if cost changed.
 *
 * If the cost per unit is changed, a new cost history entry is created
 * to track the change with the reason "manual_update".
 *
 * @param ingredientId - The ingredient ID
 * @param restaurantId - The restaurant ID (for access control)
 * @param ...fields - Optional fields to update
 * @returns The updated ingredient
 */
export const update = mutation({
  args: {
    ingredientId: v.id("ingredients"),
    restaurantId: v.id("restaurants"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    category: v.optional(v.string()),
    baseUnit: v.optional(ingredientUnitValidator),
    currentCostPerUnit: v.optional(v.number()),
    minimumStockQuantity: v.optional(v.number()),
    defaultShrinkageRate: v.optional(v.number()),
    sku: v.optional(v.string()),
    barcode: v.optional(v.string()),
    costChangeReason: v.optional(costChangeReasonValidator),
    costChangeNotes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requirePermission(ctx, args.restaurantId, "inventory");

    const ingredient = await getIngredientWithAccess(
      ctx,
      args.ingredientId,
      args.restaurantId
    );

    validateIngredientFields(args);
    const now = Date.now();

    // Build update object
    const updateData: Record<string, unknown> = {
      updated_at: now,
    };

    if (args.name !== undefined) updateData.name = args.name.trim();
    if (args.description !== undefined) updateData.description = args.description;
    if (args.category !== undefined) updateData.category = args.category;
    if (args.baseUnit !== undefined && args.baseUnit !== ingredient.base_unit) {
      // The unit is the meaning of every stock and recipe quantity; once any
      // exists it cannot change (spec 8, Quantities). Create a new ingredient.
      const usedInRecipe = await ctx.db
        .query("item_recipe_items")
        .withIndex("by_ingredient_id", (q) => q.eq("ingredient_id", args.ingredientId))
        .first();
      const usedInOptionRecipe = await ctx.db
        .query("option_recipe_items")
        .withIndex("by_ingredient_id", (q) => q.eq("ingredient_id", args.ingredientId))
        .first();
      const hasLedger = await ctx.db
        .query("inventory_adjustments")
        .withIndex("by_ingredient_id", (q) => q.eq("ingredient_id", args.ingredientId))
        .first();
      if (usedInRecipe || usedInOptionRecipe || hasLedger || ingredient.current_stock_quantity !== 0) {
        throw new ConvexError({
          code: "INVALID_OPERATION",
          message: "Base unit cannot change once the ingredient has stock, movements or recipes. Create a new ingredient instead.",
        });
      }
      updateData.base_unit = args.baseUnit;
    }
    if (args.minimumStockQuantity !== undefined) {
      updateData.minimum_stock_quantity = args.minimumStockQuantity;
    }
    if (args.defaultShrinkageRate !== undefined) {
      updateData.default_shrinkage_rate = args.defaultShrinkageRate;
    }
    if (args.sku !== undefined) updateData.sku = args.sku;
    if (args.barcode !== undefined) updateData.barcode = args.barcode;

    await ctx.db.patch(args.ingredientId, updateData);
    if (args.currentCostPerUnit !== undefined) {
      await changeIngredientCost(ctx, {
        ingredient,
        newCost: args.currentCostPerUnit,
        reason: args.costChangeReason ?? "manual_update",
        userId: user._id,
        notes: args.costChangeNotes,
      });
    }
    return await ctx.db.get(args.ingredientId);
  },
});

/**
 * Adjust stock quantity and create inventory adjustment record.
 *
 * This mutation updates the ingredient's current stock and creates an
 * audit trail entry in the inventory_adjustments table.
 *
 * @param ingredientId - The ingredient ID
 * @param restaurantId - The restaurant ID (for access control)
 * @param quantityChange - Signed number: positive for adding, negative for removing
 * @param adjustmentType - Type of adjustment (stock_in, waste, correction, etc.)
 * @param referenceType - What triggered the adjustment (manual, order, etc.)
 * @param referenceId - Optional ID of related entity
 * @param notes - Optional notes about the adjustment
 * @returns The updated ingredient and adjustment record
 */
export const updateStock = mutation({
  args: {
    ingredientId: v.id("ingredients"),
    restaurantId: v.id("restaurants"),
    quantityChange: v.number(),
    // Only what a person can do by hand: order deductions and consumption are
    // written by their own policies, so the audit trail cannot be forged.
    adjustmentType: v.union(
      v.literal("stock_in"),
      v.literal("waste"),
      v.literal("correction"),
      v.literal("transfer"),
      v.literal("return")
    ),
    referenceType: v.union(
      v.literal("manual"),
      v.literal("supplier_delivery"),
      v.literal("stocktake")
    ),
    referenceId: v.optional(v.string()),
    notes: v.optional(v.string()),
    unitCost: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { user } = await requirePermission(ctx, args.restaurantId, "inventory");

    await getIngredientWithAccess(ctx, args.ingredientId, args.restaurantId);

    // Inventory service: ledger row + stock patch + StockAdjusted fact
    // (auto-86 reacts). Manual adjustments may not take stock below zero.
    const { adjustmentId } = await adjustStock(ctx, {
      restaurantId: args.restaurantId,
      ingredientId: args.ingredientId,
      quantityChange: args.quantityChange,
      adjustmentType: args.adjustmentType,
      referenceType: args.referenceType,
      referenceId: args.referenceId,
      notes: args.notes,
      unitCost: args.unitCost,
      actor: { kind: "user", userId: user._id },
      allowNegative: false,
    });

    const updatedIngredient = await ctx.db.get(args.ingredientId);
    const adjustment = await ctx.db.get(adjustmentId);

    return {
      ingredient: updatedIngredient,
      adjustment,
    };
  },
});

/**
 * Soft delete an ingredient (sets is_active = false).
 *
 * This preserves the ingredient record for historical reporting while
 * removing it from active inventory management.
 *
 * @param ingredientId - The ingredient ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Success indicator
 */
export const deleteIngredient = mutation({
  args: {
    ingredientId: v.id("ingredients"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");

    // Verify ingredient exists and belongs to restaurant
    await getIngredientWithAccess(ctx, args.ingredientId, args.restaurantId);
    // An ingredient in an active recipe keeps being deducted; refuse until the
    // recipes drop it (spec 6.5 IngredientDeactivated).
    const recipeLines = await ctx.db
      .query("item_recipe_items")
      .withIndex("by_ingredient_id", (q) => q.eq("ingredient_id", args.ingredientId))
      .collect();
    const activeRecipes = (
      await Promise.all(recipeLines.map((line) => ctx.db.get(line.recipe_id)))
    ).filter((r) => r?.is_active);
    const optionLines = await ctx.db
      .query("option_recipe_items")
      .withIndex("by_ingredient_id", (q) => q.eq("ingredient_id", args.ingredientId))
      .first();
    if (activeRecipes.length > 0 || optionLines) {
      throw new ConvexError({
        code: "INVALID_OPERATION",
        message: "Ingredient is used by " + activeRecipes.length + " active recipe(s)" + (optionLines ? " and option recipes" : "") + ". Remove it from them first.",
      });
    }

    const now = Date.now();

    // Soft delete by setting is_active to false
    await ctx.db.patch(args.ingredientId, {
      is_active: false,
      updated_at: now,
    });

    return { success: true };
  },
});

/**
 * Reactivate a soft-deleted ingredient.
 *
 * @param ingredientId - The ingredient ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns The reactivated ingredient
 */
export const reactivate = mutation({
  args: {
    ingredientId: v.id("ingredients"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");

    const ingredient = await ctx.db.get(args.ingredientId);

    if (!ingredient) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Ingredient not found",
      });
    }

    if (ingredient.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Ingredient not found",
      });
    }

    if (ingredient.is_active) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Ingredient is already active",
      });
    }

    const now = Date.now();

    await ctx.db.patch(args.ingredientId, {
      is_active: true,
      updated_at: now,
    });

    return await ctx.db.get(args.ingredientId);
  },
});

/**
 * Get inventory adjustments for an ingredient.
 *
 * Returns the history of stock changes for an ingredient, sorted by
 * created_at descending (most recent first).
 *
 * @param ingredientId - The ingredient ID
 * @param restaurantId - The restaurant ID (for access control)
 * @param limit - Optional limit on number of records to return
 * @returns Array of inventory adjustment entries
 */
export const getAdjustmentHistory = query({
  args: {
    ingredientId: v.id("ingredients"),
    restaurantId: v.id("restaurants"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "inventory");

    // Verify ingredient access
    await getIngredientWithAccess(ctx, args.ingredientId, args.restaurantId);

    // Get adjustment history
    const adjustments = await ctx.db
      .query("inventory_adjustments")
      .withIndex("by_ingredient_and_date", (q) =>
        q.eq("ingredient_id", args.ingredientId)
      )
      .order("desc")
      .take(Math.min(Math.max(args.limit ?? 100, 1), 500));
    return adjustments;
  },
});

/**
 * Get all inventory adjustments for a restaurant with optional filters.
 *
 * Supports filtering by:
 * - Date range (startDate, endDate as Unix timestamps)
 * - Adjustment type (stock_in, order_deduction, waste, correction, transfer, return)
 * - Reference type (order, manual, supplier_delivery, stocktake, system)
 * - Ingredient ID
 *
 * Returns adjustments with their related ingredient data for display purposes.
 *
 * @param restaurantId - The restaurant ID
 * @param startDate - Optional start date filter (Unix timestamp in milliseconds)
 * @param endDate - Optional end date filter (Unix timestamp in milliseconds)
 * @param adjustmentType - Optional adjustment type filter
 * @param referenceType - Optional reference type filter
 * @param ingredientId - Optional ingredient ID filter
 * @param limit - Optional limit on number of records (default 100)
 * @param cursor - Optional cursor for pagination
 * @returns Array of inventory adjustments with ingredient details
 */
export const getAllAdjustments = query({
  args: {
    restaurantId: v.id("restaurants"),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
    adjustmentType: v.optional(inventoryAdjustmentTypeValidator),
    referenceType: v.optional(inventoryReferenceTypeValidator),
    ingredientId: v.optional(v.id("ingredients")),
    limit: v.optional(v.number()),
    cursor: v.optional(v.string()),
  },
  handler: getAllAdjustmentsHandler,
});

/**
 * Get unique categories for a restaurant's ingredients.
 *
 * Useful for populating category filter dropdowns in the UI.
 *
 * @param restaurantId - The restaurant ID
 * @returns Array of unique category strings
 */
export const getCategories = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "inventory");

    const ingredients = await ctx.db
      .query("ingredients")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .collect();

    // Extract unique categories
    const categories = [...new Set(ingredients.map((i) => i.category))];

    // Sort alphabetically
    categories.sort((a, b) => a.localeCompare(b));

    return categories;
  },
});

/**
 * Convex Suppliers Queries and Mutations
 *
 * This module provides all supplier-related operations for the Tasteo inventory system.
 * Part of Phase 6 of the inventory management feature.
 *
 * Features:
 * - CRUD operations for suppliers
 * - Ingredient-supplier relationship management
 * - Preferred supplier designation
 * - Supplier search and filtering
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
import { applyPreferredSupplierPrice, setSupplierLinksAvailable } from "./lib/domain";
import { Id, Doc } from "./_generated/dataModel";
import { QueryCtx, MutationCtx } from "./lib/server";
import {
  clearPreferredHandler,
  recordOrderHandler,
} from "./lib/supplierMutationHandlers";
import { getSuppliersByIngredientHandler } from "./lib/supplierQueryHandlers";

// =============================================================================
// Helper Types
// =============================================================================

type Supplier = Doc<"suppliers">;
type IngredientSupplier = Doc<"ingredient_suppliers">;

/**
 * Supplier with linked ingredients count
 */
export interface SupplierSummary {
  _id: Id<"suppliers">;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  taxId: string | null;
  paymentTerms: string | null;
  accountNumber: string | null;
  website: string | null;
  isActive: boolean;
  isPreferred: boolean;
  notes: string | null;
  linkedIngredientsCount: number;
  createdAt: number;
  updatedAt: number;
}

/**
 * Supplier with full linked ingredients details
 */
export interface SupplierWithIngredients {
  _id: Id<"suppliers">;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  taxId: string | null;
  paymentTerms: string | null;
  accountNumber: string | null;
  website: string | null;
  isActive: boolean;
  isPreferred: boolean;
  notes: string | null;
  ingredients: Array<{
    linkId: Id<"ingredient_suppliers">;
    ingredientId: Id<"ingredients">;
    ingredientName: string;
    ingredientUnit: string;
    costPerUnit: number;
    packageSize: number | null;
    packageUnit: string | null;
    packageCost: number | null;
    supplierSku: string | null;
    supplierProductName: string | null;
    isPreferred: boolean;
    isAvailable: boolean;
    leadTimeDays: number | null;
    minimumOrderQuantity: number | null;
    lastOrderedAt: number | null;
  }>;
  createdAt: number;
  updatedAt: number;
}

/**
 * Supplier info for an ingredient
 */
export interface IngredientSupplierInfo {
  linkId: Id<"ingredient_suppliers">;
  supplierId: Id<"suppliers">;
  supplierName: string;
  supplierIsActive: boolean;
  costPerUnit: number;
  packageSize: number | null;
  packageUnit: string | null;
  packageCost: number | null;
  supplierSku: string | null;
  supplierProductName: string | null;
  isPreferred: boolean;
  isAvailable: boolean;
  leadTimeDays: number | null;
  minimumOrderQuantity: number | null;
  lastOrderedAt: number | null;
}

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Verify supplier exists and belongs to the restaurant.
 */
async function getSupplierWithAccess(
  ctx: QueryCtx | MutationCtx,
  supplierId: Id<"suppliers">,
  restaurantId: Id<"restaurants">
): Promise<Supplier> {
  const supplier = await ctx.db.get(supplierId);

  if (!supplier) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Supplier not found",
    });
  }

  if (supplier.restaurant_id !== restaurantId) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Supplier not found",
    });
  }

  return supplier;
}

/**
 * Verify ingredient exists and belongs to the restaurant.
 */
async function getIngredientWithAccess(
  ctx: QueryCtx | MutationCtx,
  ingredientId: Id<"ingredients">,
  restaurantId: Id<"restaurants">
): Promise<Doc<"ingredients">> {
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

/**
 * Get the ingredient_supplier link record between an ingredient and supplier.
 */
async function getIngredientSupplierLink(
  ctx: QueryCtx | MutationCtx,
  ingredientId: Id<"ingredients">,
  supplierId: Id<"suppliers">
): Promise<IngredientSupplier | null> {
  const links = await ctx.db
    .query("ingredient_suppliers")
    .withIndex("by_ingredient_id", (q) => q.eq("ingredient_id", ingredientId))
    .collect();

  return links.find((link) => link.supplier_id === supplierId) ?? null;
}

// =============================================================================
// QUERIES
// =============================================================================

/**
 * Get all suppliers for a restaurant with optional filters.
 *
 * @param restaurantId - The restaurant ID
 * @param search - Optional search term for name/contact
 * @param isActive - If provided, filters by active status
 * @param activeOnly - If true, only returns active suppliers
 * @returns Array of suppliers matching the filters
 */
export const getAll = query({
  args: {
    restaurantId: v.id("restaurants"),
    search: v.optional(v.string()),
    isActive: v.optional(v.boolean()),
    activeOnly: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "inventory");

    // Build query based on filters
    let suppliers: Supplier[];
    const filterActive = args.isActive ?? (args.activeOnly === true ? true : undefined);

    if (filterActive !== undefined) {
      // Use active index
      suppliers = await ctx.db
        .query("suppliers")
        .withIndex("by_restaurant_and_active", (q) =>
          q.eq("restaurant_id", args.restaurantId).eq("is_active", filterActive)
        )
        .collect();
    } else {
      // Get all for restaurant
      suppliers = await ctx.db
        .query("suppliers")
        .withIndex("by_restaurant_id", (q) =>
          q.eq("restaurant_id", args.restaurantId)
        )
        .collect();
    }

    // Apply search filter in memory
    let filtered = suppliers;

    if (args.search) {
      const searchLower = args.search.toLowerCase();
      filtered = filtered.filter(
        (s) =>
          s.name.toLowerCase().includes(searchLower) ||
          (s.contact_name && s.contact_name.toLowerCase().includes(searchLower)) ||
          (s.email && s.email.toLowerCase().includes(searchLower))
      );
    }

    // Sort by name
    filtered.sort((a, b) => a.name.localeCompare(b.name));

    // Get linked ingredient counts for each supplier
    const suppliersWithCounts = await Promise.all(
      filtered.map(async (supplier) => {
        const links = await ctx.db
          .query("ingredient_suppliers")
          .withIndex("by_supplier_id", (q) => q.eq("supplier_id", supplier._id))
          .collect();
        return {
          ...supplier,
          linkedIngredientsCount: links.length,
          // Also provide SupplierSummary format fields
          contactName: supplier.contact_name ?? null,
          taxId: supplier.tax_id ?? null,
          paymentTerms: supplier.payment_terms ?? null,
          accountNumber: supplier.account_number ?? null,
          isActive: supplier.is_active,
          isPreferred: supplier.is_preferred,
          createdAt: supplier.created_at,
          updatedAt: supplier.updated_at,
        };
      })
    );

    return suppliersWithCounts;
  },
});

/**
 * Get a single supplier by ID with linked ingredients.
 *
 * Returns the supplier along with all ingredients linked to this supplier
 * with their pricing information from ingredient_suppliers.
 *
 * @param supplierId - The supplier ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns The supplier document with linked ingredients
 */
export const getById = query({
  args: {
    supplierId: v.id("suppliers"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "inventory");

    const supplier = await getSupplierWithAccess(
      ctx,
      args.supplierId,
      args.restaurantId
    );

    // Get all ingredient_supplier links for this supplier
    const links = await ctx.db
      .query("ingredient_suppliers")
      .withIndex("by_supplier_id", (q) => q.eq("supplier_id", args.supplierId))
      .collect();

    // Fetch ingredient details for each link
    const linkedIngredients = await Promise.all(
      links.map(async (link) => {
        const ingredient = await ctx.db.get(link.ingredient_id);
        return {
          link,
          ingredient,
        };
      })
    );

    // Filter out any null ingredients (shouldn't happen but be safe)
    const validLinkedIngredients = linkedIngredients.filter(
      (li) => li.ingredient !== null
    );

    // Sort by ingredient name
    validLinkedIngredients.sort((a, b) =>
      a.ingredient!.name.localeCompare(b.ingredient!.name)
    );

    return {
      ...supplier,
      // SupplierWithIngredients format
      contactName: supplier.contact_name ?? null,
      taxId: supplier.tax_id ?? null,
      paymentTerms: supplier.payment_terms ?? null,
      accountNumber: supplier.account_number ?? null,
      isActive: supplier.is_active,
      isPreferred: supplier.is_preferred,
      createdAt: supplier.created_at,
      updatedAt: supplier.updated_at,
      // Linked ingredients in both formats
      linkedIngredients: validLinkedIngredients.map((li) => ({
        ingredient: {
          _id: li.ingredient!._id,
          name: li.ingredient!.name,
          category: li.ingredient!.category,
          base_unit: li.ingredient!.base_unit,
        },
        // Pricing and availability from ingredient_suppliers
        cost_per_unit: li.link.cost_per_unit,
        package_size: li.link.package_size,
        package_unit: li.link.package_unit,
        package_cost: li.link.package_cost,
        supplier_sku: li.link.supplier_sku,
        supplier_product_name: li.link.supplier_product_name,
        is_preferred: li.link.is_preferred,
        is_available: li.link.is_available,
        lead_time_days: li.link.lead_time_days,
        minimum_order_quantity: li.link.minimum_order_quantity,
        notes: li.link.notes,
        last_ordered_at: li.link.last_ordered_at,
      })),
      ingredients: validLinkedIngredients.map((li) => ({
        linkId: li.link._id,
        ingredientId: li.link.ingredient_id,
        ingredientName: li.ingredient!.name,
        ingredientUnit: li.ingredient!.base_unit,
        costPerUnit: li.link.cost_per_unit,
        packageSize: li.link.package_size ?? null,
        packageUnit: li.link.package_unit ?? null,
        packageCost: li.link.package_cost ?? null,
        supplierSku: li.link.supplier_sku ?? null,
        supplierProductName: li.link.supplier_product_name ?? null,
        isPreferred: li.link.is_preferred,
        isAvailable: li.link.is_available,
        leadTimeDays: li.link.lead_time_days ?? null,
        minimumOrderQuantity: li.link.minimum_order_quantity ?? null,
        lastOrderedAt: li.link.last_ordered_at ?? null,
      })),
    };
  },
});

/**
 * Get all suppliers for a specific ingredient.
 *
 * Returns suppliers with their pricing information for the ingredient
 * from the ingredient_suppliers table.
 *
 * @param ingredientId - The ingredient ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Array of suppliers with their pricing for this ingredient
 */
export const getSuppliersByIngredient = query({
  args: {
    ingredientId: v.id("ingredients"),
    restaurantId: v.id("restaurants"),
  },
  handler: getSuppliersByIngredientHandler,
});

// =============================================================================
// MUTATIONS
// =============================================================================

/**
 * Create a new supplier.
 *
 * @param restaurantId - The restaurant ID
 * @param name - Supplier/vendor company name
 * @param contactName - Optional primary contact person name
 * @param email - Optional contact email address
 * @param phone - Optional contact phone number
 * @param address - Optional supplier address
 * @param taxId - Optional tax identification number
 * @param paymentTerms - Optional payment terms
 * @param accountNumber - Optional supplier account number
 * @param website - Optional supplier website URL
 * @param isPreferred - Whether this is a preferred supplier
 * @param notes - Optional additional notes
 * @returns The created supplier
 */
export const create = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    name: v.string(),
    contactName: v.optional(v.string()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    address: v.optional(v.string()),
    taxId: v.optional(v.string()),
    paymentTerms: v.optional(v.string()),
    accountNumber: v.optional(v.string()),
    website: v.optional(v.string()),
    isPreferred: v.optional(v.boolean()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");

    // Validate name is not empty
    if (!args.name.trim()) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Supplier name is required",
      });
    }

    const now = Date.now();

    // Create the supplier
    const supplierId = await ctx.db.insert("suppliers", {
      restaurant_id: args.restaurantId,
      name: args.name.trim(),
      contact_name: args.contactName?.trim(),
      email: args.email?.trim(),
      phone: args.phone?.trim(),
      address: args.address?.trim(),
      tax_id: args.taxId?.trim(),
      payment_terms: args.paymentTerms?.trim(),
      account_number: args.accountNumber?.trim(),
      website: args.website?.trim(),
      is_active: true,
      is_preferred: args.isPreferred ?? false,
      notes: args.notes?.trim(),
      created_at: now,
      updated_at: now,
    });

    return await ctx.db.get(supplierId);
  },
});

/**
 * Update a supplier.
 *
 * @param supplierId - The supplier ID
 * @param restaurantId - The restaurant ID (for access control)
 * @param ...fields - Optional fields to update
 * @returns The updated supplier
 */
export const update = mutation({
  args: {
    supplierId: v.id("suppliers"),
    restaurantId: v.id("restaurants"),
    name: v.optional(v.string()),
    contactName: v.optional(v.string()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    address: v.optional(v.string()),
    taxId: v.optional(v.string()),
    paymentTerms: v.optional(v.string()),
    accountNumber: v.optional(v.string()),
    website: v.optional(v.string()),
    isActive: v.optional(v.boolean()),
    isPreferred: v.optional(v.boolean()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");

    // Verify supplier access
    await getSupplierWithAccess(ctx, args.supplierId, args.restaurantId);

    // Validate name if provided
    if (args.name !== undefined && !args.name.trim()) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Supplier name cannot be empty",
      });
    }

    const now = Date.now();

    // Build update object
    const updateData: Record<string, unknown> = {
      updated_at: now,
    };

    if (args.name !== undefined) updateData.name = args.name.trim();
    if (args.contactName !== undefined) updateData.contact_name = args.contactName?.trim();
    if (args.email !== undefined) updateData.email = args.email?.trim();
    if (args.phone !== undefined) updateData.phone = args.phone?.trim();
    if (args.address !== undefined) updateData.address = args.address?.trim();
    if (args.taxId !== undefined) updateData.tax_id = args.taxId?.trim();
    if (args.paymentTerms !== undefined) updateData.payment_terms = args.paymentTerms?.trim();
    if (args.accountNumber !== undefined) updateData.account_number = args.accountNumber?.trim();
    if (args.website !== undefined) updateData.website = args.website?.trim();
    if (args.isActive !== undefined) updateData.is_active = args.isActive;
    if (args.isPreferred !== undefined) updateData.is_preferred = args.isPreferred;
    if (args.notes !== undefined) updateData.notes = args.notes?.trim();

    await ctx.db.patch(args.supplierId, updateData);

    return await ctx.db.get(args.supplierId);
  },
});

/**
 * Soft delete a supplier (sets is_active = false).
 *
 * This preserves the supplier record for historical reporting while
 * removing it from active supplier management. It also marks all
 * ingredient_supplier links as unavailable.
 *
 * @param supplierId - The supplier ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Success indicator
 */
export const deleteSupplier = mutation({
  args: {
    supplierId: v.id("suppliers"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");

    // Verify supplier exists and belongs to restaurant
    await getSupplierWithAccess(ctx, args.supplierId, args.restaurantId);

    const now = Date.now();

    // Soft delete by setting is_active to false
    await ctx.db.patch(args.supplierId, {
      is_active: false,
      updated_at: now,
    });

    await setSupplierLinksAvailable(ctx, args.supplierId, false);

    return { success: true };
  },
});

/**
 * Reactivate a soft-deleted supplier.
 *
 * @param supplierId - The supplier ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns The reactivated supplier
 */
export const reactivate = mutation({
  args: {
    supplierId: v.id("suppliers"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");

    const supplier = await ctx.db.get(args.supplierId);

    if (!supplier) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Supplier not found",
      });
    }

    if (supplier.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Supplier not found",
      });
    }

    if (supplier.is_active) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Supplier is already active",
      });
    }

    const now = Date.now();

    await ctx.db.patch(args.supplierId, {
      is_active: true,
      updated_at: now,
    });

    // Deactivation closed every link; a supplier without links is unusable.
    await setSupplierLinksAvailable(ctx, args.supplierId, true);

    return await ctx.db.get(args.supplierId);
  },
});

/**
 * Link an ingredient to a supplier with pricing information.
 *
 * Creates an ingredient_supplier record connecting the ingredient
 * and supplier with cost and availability data.
 *
 * @param ingredientId - The ingredient to link
 * @param supplierId - The supplier to link
 * @param restaurantId - The restaurant ID (for access control)
 * @param costPerUnit - Cost per unit in the ingredient's base unit (in cents)
 * @param packageSize - Optional number of units in supplier's package
 * @param packageUnit - Optional package unit type
 * @param packageCost - Optional cost per package (in cents)
 * @param supplierSku - Optional supplier's SKU
 * @param supplierProductName - Optional supplier's product name
 * @param isPreferred - Whether this is the preferred supplier for this ingredient
 * @param isAvailable - Whether currently available from this supplier
 * @param leadTimeDays - Optional days from order to delivery
 * @param minimumOrderQuantity - Optional minimum order quantity
 * @param notes - Optional notes
 * @returns The created ingredient_supplier record
 */
export const linkIngredient = mutation({
  args: {
    ingredientId: v.id("ingredients"),
    supplierId: v.id("suppliers"),
    restaurantId: v.id("restaurants"),
    costPerUnit: v.number(),
    packageSize: v.optional(v.number()),
    packageUnit: v.optional(v.string()),
    packageCost: v.optional(v.number()),
    supplierSku: v.optional(v.string()),
    supplierProductName: v.optional(v.string()),
    isPreferred: v.optional(v.boolean()),
    isAvailable: v.optional(v.boolean()),
    leadTimeDays: v.optional(v.number()),
    minimumOrderQuantity: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requirePermission(ctx, args.restaurantId, "inventory");

    // Verify ingredient and supplier access
    await getIngredientWithAccess(ctx, args.ingredientId, args.restaurantId);
    const supplier = await getSupplierWithAccess(ctx, args.supplierId, args.restaurantId);
    if (!supplier.is_active) {
      throw new ConvexError({ code: "INVALID_OPERATION", message: "Reactivate the supplier before linking ingredients" });
    }

    // Check if link already exists
    const existingLink = await getIngredientSupplierLink(
      ctx,
      args.ingredientId,
      args.supplierId
    );

    if (existingLink) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "This ingredient is already linked to this supplier",
      });
    }

    // Validate cost is non-negative
    if (args.costPerUnit < 0) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Cost per unit cannot be negative",
      });
    }

    const now = Date.now();
    const isPreferred = args.isPreferred ?? false;

    // If marking as preferred, unmark any existing preferred supplier for this ingredient
    if (isPreferred) {
      const existingPreferred = await ctx.db
        .query("ingredient_suppliers")
        .withIndex("by_ingredient_and_preferred", (q) =>
          q.eq("ingredient_id", args.ingredientId).eq("is_preferred", true)
        )
        .collect();

      for (const link of existingPreferred) {
        await ctx.db.patch(link._id, {
          is_preferred: false,
          updated_at: now,
        });
      }
    }

    // Create the ingredient_supplier link
    const linkId = await ctx.db.insert("ingredient_suppliers", {
      ingredient_id: args.ingredientId,
      supplier_id: args.supplierId,
      cost_per_unit: args.costPerUnit,
      package_size: args.packageSize,
      package_unit: args.packageUnit?.trim(),
      package_cost: args.packageCost,
      supplier_sku: args.supplierSku?.trim(),
      supplier_product_name: args.supplierProductName?.trim(),
      is_preferred: isPreferred,
      is_available: args.isAvailable ?? true,
      lead_time_days: args.leadTimeDays,
      minimum_order_quantity: args.minimumOrderQuantity,
      notes: args.notes?.trim(),
      created_at: now,
      updated_at: now,
    });

    const link = (await ctx.db.get(linkId))!;
    await applyPreferredSupplierPrice(ctx, link, user._id);
    return link;
  },
});

/**
 * Update an ingredient-supplier link with new pricing/availability.
 *
 * @param linkId - The ingredient_supplier link ID
 * @param restaurantId - The restaurant ID (for access control)
 * @param ...fields - Optional fields to update
 * @returns The updated ingredient_supplier record
 */
export const updateIngredientLink = mutation({
  args: {
    linkId: v.id("ingredient_suppliers"),
    restaurantId: v.id("restaurants"),
    costPerUnit: v.optional(v.number()),
    packageSize: v.optional(v.number()),
    packageUnit: v.optional(v.string()),
    packageCost: v.optional(v.number()),
    supplierSku: v.optional(v.string()),
    supplierProductName: v.optional(v.string()),
    isAvailable: v.optional(v.boolean()),
    leadTimeDays: v.optional(v.number()),
    minimumOrderQuantity: v.optional(v.number()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requirePermission(ctx, args.restaurantId, "inventory");

    const link = await ctx.db.get(args.linkId);
    if (!link) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Ingredient-supplier link not found",
      });
    }

    // Verify ingredient belongs to restaurant
    await getIngredientWithAccess(ctx, link.ingredient_id, args.restaurantId);

    // Validate cost if provided
    if (args.costPerUnit !== undefined && args.costPerUnit < 0) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Cost per unit cannot be negative",
      });
    }

    const now = Date.now();

    // Build update object
    const updateData: Record<string, unknown> = {
      updated_at: now,
    };

    if (args.costPerUnit !== undefined) updateData.cost_per_unit = args.costPerUnit;
    if (args.packageSize !== undefined) updateData.package_size = args.packageSize;
    if (args.packageUnit !== undefined) updateData.package_unit = args.packageUnit?.trim();
    if (args.packageCost !== undefined) updateData.package_cost = args.packageCost;
    if (args.supplierSku !== undefined) updateData.supplier_sku = args.supplierSku?.trim();
    if (args.supplierProductName !== undefined) updateData.supplier_product_name = args.supplierProductName?.trim();
    if (args.isAvailable !== undefined) updateData.is_available = args.isAvailable;
    if (args.leadTimeDays !== undefined) updateData.lead_time_days = args.leadTimeDays;
    if (args.minimumOrderQuantity !== undefined) updateData.minimum_order_quantity = args.minimumOrderQuantity;
    if (args.notes !== undefined) updateData.notes = args.notes?.trim();

    await ctx.db.patch(args.linkId, updateData);

    const updated = (await ctx.db.get(args.linkId))!;
    // Editing a note must not overwrite the average cost of received stock.
    if (updated.cost_per_unit !== link.cost_per_unit || updated.is_available !== link.is_available) {
      await applyPreferredSupplierPrice(ctx, updated, user._id);
    }
    return updated;
  },
});

/**
 * Unlink an ingredient from a supplier.
 *
 * Removes the ingredient_supplier record. This is a hard delete
 * since the link is just a relationship, not historical data.
 *
 * @param ingredientId - The ingredient ID (optional, for old API)
 * @param supplierId - The supplier ID (optional, for old API)
 * @param linkId - The ingredient_suppliers record ID (preferred)
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Success indicator
 */
export const unlinkIngredient = mutation({
  args: {
    ingredientId: v.optional(v.id("ingredients")),
    supplierId: v.optional(v.id("suppliers")),
    linkId: v.optional(v.id("ingredient_suppliers")),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "inventory");

    let link: IngredientSupplier | null = null;

    if (args.linkId) {
      // New API: use linkId directly
      link = await ctx.db.get(args.linkId);
    } else if (args.ingredientId && args.supplierId) {
      // Old API: find link by ingredient and supplier
      await getIngredientWithAccess(ctx, args.ingredientId, args.restaurantId);
      await getSupplierWithAccess(ctx, args.supplierId, args.restaurantId);
      link = await getIngredientSupplierLink(ctx, args.ingredientId, args.supplierId);
    }

    if (!link) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Ingredient-supplier link not found",
      });
    }

    // Verify ingredient belongs to restaurant
    const ingredient = await ctx.db.get(link.ingredient_id);
    if (!ingredient || ingredient.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Ingredient-supplier link not found",
      });
    }

    // Delete the link
    await ctx.db.delete(link._id);

    return { success: true };
  },
});

/**
 * Set a supplier as preferred for an ingredient.
 *
 * This will unmark any other supplier as preferred for this ingredient.
 *
 * @param ingredientId - The ingredient ID (optional, for old API)
 * @param supplierId - The supplier ID (optional, for old API)
 * @param linkId - The ingredient_suppliers record ID (preferred)
 * @param restaurantId - The restaurant ID (for access control)
 * @returns The updated ingredient_supplier record
 */
export const setPreferred = mutation({
  args: {
    ingredientId: v.optional(v.id("ingredients")),
    supplierId: v.optional(v.id("suppliers")),
    linkId: v.optional(v.id("ingredient_suppliers")),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    const { user } = await requirePermission(ctx, args.restaurantId, "inventory");

    let link: IngredientSupplier | null = null;

    if (args.linkId) {
      // New API: use linkId directly
      link = await ctx.db.get(args.linkId);
    } else if (args.ingredientId && args.supplierId) {
      // Old API: find link by ingredient and supplier
      await getIngredientWithAccess(ctx, args.ingredientId, args.restaurantId);
      await getSupplierWithAccess(ctx, args.supplierId, args.restaurantId);
      link = await getIngredientSupplierLink(ctx, args.ingredientId, args.supplierId);
    }

    if (!link) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Ingredient-supplier link not found. Link the ingredient to the supplier first.",
      });
    }

    // Verify ingredient belongs to restaurant
    const ingredient = await ctx.db.get(link.ingredient_id);
    if (!ingredient || ingredient.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Ingredient-supplier link not found",
      });
    }

    const now = Date.now();

    // Unmark any existing preferred supplier for this ingredient
    const existingPreferred = await ctx.db
      .query("ingredient_suppliers")
      .withIndex("by_ingredient_and_preferred", (q) =>
        q.eq("ingredient_id", link!.ingredient_id).eq("is_preferred", true)
      )
      .collect();

    for (const existingLink of existingPreferred) {
      if (existingLink._id !== link._id) {
        await ctx.db.patch(existingLink._id, {
          is_preferred: false,
          updated_at: now,
        });
      }
    }

    // Mark this supplier as preferred
    await ctx.db.patch(link._id, {
      is_preferred: true,
      updated_at: now,
    });

    const preferred = (await ctx.db.get(link._id))!;
    await applyPreferredSupplierPrice(ctx, preferred, user._id);
    return preferred;
  },
});

/**
 * Clear preferred status for all suppliers of an ingredient.
 *
 * @param ingredientId - The ingredient ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Success indicator
 */
export const clearPreferred = mutation({
  args: {
    ingredientId: v.id("ingredients"),
    restaurantId: v.id("restaurants"),
  },
  handler: clearPreferredHandler,
});

/**
 * Record that an order was placed with a supplier for an ingredient.
 *
 * Updates the last_ordered_at timestamp.
 *
 * @param linkId - The ingredient_suppliers record ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns The updated link
 */
export const recordOrder = mutation({
  args: {
    linkId: v.id("ingredient_suppliers"),
    restaurantId: v.id("restaurants"),
  },
  handler: recordOrderHandler,
});

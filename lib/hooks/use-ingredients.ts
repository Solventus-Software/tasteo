/**
 * React hooks for ingredients data fetching
 *
 * This module provides hooks that wrap the Convex ingredients queries and mutations
 * for use in React components. Part of Phase 1 of the inventory system.
 *
 * Features:
 * - Query hooks for fetching ingredients with filters
 * - Single ingredient fetching
 * - Low stock alerts
 * - Cost history tracking
 * - CRUD mutation hooks with loading/error states
 *
 * All hooks follow the established patterns in the codebase:
 * - Query hooks return { data, isLoading, error }
 * - Mutation hooks return { mutate, mutateAsync } with toast notifications
 */

import { msg } from "@/lib/i18n/msg";
import { useQuery, useMutation } from "convex/react";
import { useConvexAuth } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id, Doc } from "@/convex/_generated/dataModel";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/hooks/convex-mutation-helpers";

// =============================================================================
// Types
// =============================================================================

/**
 * Ingredient document type from Convex schema
 */
export type Ingredient = Doc<"ingredients">;

/**
 * Cost history entry type from Convex schema
 */
export type CostHistoryEntry = Doc<"ingredient_cost_history">;

/**
 * Inventory adjustment type from Convex schema
 */
export type InventoryAdjustment = Doc<"inventory_adjustments">;

/**
 * Valid ingredient units (matches convex/schema.ts ingredientUnitValidator)
 */
export type IngredientUnit =
  | "g"
  | "kg"
  | "ml"
  | "l"
  | "unit"
  | "portion"
  | "oz"
  | "lb"
  | "fl_oz";

/**
 * Valid adjustment types for stock updates (matches inventoryAdjustmentTypeValidator)
 */
export type AdjustmentType =
  | "stock_in"
  | "order_deduction"
  | "order_cancellation"
  | "internal_consumption"
  | "waste"
  | "correction"
  | "transfer"
  | "return";

/** Every adjustment type, in filter order. */
export const ADJUSTMENT_TYPES: AdjustmentType[] = [
  "stock_in",
  "order_deduction",
  "order_cancellation",
  "internal_consumption",
  "waste",
  "correction",
  "transfer",
  "return",
];

/** What a person can record by hand (matches ingredients.updateStock). */
export type ManualAdjustmentType = "stock_in" | "waste" | "correction" | "transfer" | "return";
export type ManualReferenceType = "manual" | "supplier_delivery" | "stocktake";

/**
 * Valid reference types for tracking what triggered an adjustment (matches inventoryReferenceTypeValidator)
 */
export type ReferenceType =
  | "order"
  | "internal_consumption"
  | "manual"
  | "supplier_delivery"
  | "stocktake"
  | "system";

/**
 * Valid cost change reasons (matches costChangeReasonValidator)
 */
export type CostChangeReason =
  | "purchase_order"
  | "manual_update"
  | "supplier_change"
  | "initial_creation";

/**
 * Filter options for useIngredients hook
 */
export interface IngredientsFilterOptions {
  category?: string;
  search?: string;
  lowStockOnly?: boolean;
  isActive?: boolean;
}

/**
 * Low stock severity levels for alerts
 */
export type LowStockSeverity = "critical" | "high" | "medium" | "low";

/**
 * Low stock ingredient with severity information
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
// Query Hooks
// =============================================================================

/**
 * Fetch all ingredients for a restaurant with optional filters.
 *
 * @param restaurantId - The restaurant ID
 * @param options - Optional filter options (category, search, lowStockOnly, isActive)
 * @returns { ingredients, isLoading, error }
 *
 * @example
 * ```tsx
 * const { ingredients, isLoading } = useIngredients(restaurantId, {
 *   category: "produce",
 *   lowStockOnly: true,
 * });
 * ```
 */
export function useIngredients(
  restaurantId: string | undefined,
  options?: IngredientsFilterOptions
) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.ingredients.getAll,
    isAuthenticated && restaurantId
      ? {
          restaurantId: restaurantId as Id<"restaurants">,
          category: options?.category,
          search: options?.search,
          lowStockOnly: options?.lowStockOnly,
          isActive: options?.isActive,
        }
      : "skip"
  );

  return {
    ingredients: data ?? [],
    isLoading: data === undefined && !!restaurantId && isAuthenticated,
    error: null,
  };
}

/**
 * Get all ingredients below minimum stock for low stock alerts.
 *
 * Returns an empty array if:
 * - restaurantId is not provided
 * - inventory system is disabled
 * - low stock alerts are disabled
 *
 * @param restaurantId - The restaurant ID to fetch low stock ingredients for
 * @returns Low stock ingredients sorted by severity (most critical first)
 */
export function useLowStockIngredients(restaurantId: string | undefined) {
  const data = useQuery(
    api.ingredients.getLowStockIngredients,
    restaurantId
      ? { restaurantId: restaurantId as Id<"restaurants"> }
      : "skip"
  );

  return {
    ingredients: (data ?? []) as LowStockIngredient[],
    isLoading: data === undefined && !!restaurantId,
    count: (data ?? []).length,
  };
}

/**
 * Filter options for useStockAdjustments hook
 */
export interface StockAdjustmentsFilterOptions {
  startDate?: number;
  endDate?: number;
  adjustmentType?: AdjustmentType;
  referenceType?: ReferenceType;
  ingredientId?: string;
  limit?: number;
  cursor?: string;
}

/**
 * Stock adjustment with ingredient and user details
 */
export interface StockAdjustmentWithDetails extends InventoryAdjustment {
  ingredient: {
    _id: string;
    name: string;
    base_unit: string;
    category: string;
  } | null;
  performedByUser: {
    _id: string;
    name: string;
  } | null;
}

/**
 * Fetch all inventory adjustments for a restaurant with optional filters.
 *
 * Supports filtering by date range, adjustment type, reference type, and ingredient.
 * Returns adjustments with their related ingredient and user data for display.
 *
 * @param restaurantId - The restaurant ID
 * @param options - Optional filter options
 * @returns { adjustments, pagination, isLoading, error }
 *
 * @example
 * ```tsx
 * const { adjustments, pagination, isLoading } = useStockAdjustments(
 *   restaurantId,
 *   {
 *     startDate: Date.now() - 7 * 24 * 60 * 60 * 1000, // Last 7 days
 *     adjustmentType: 'waste',
 *     limit: 50,
 *   }
 * );
 * ```
 */
export function useStockAdjustments(
  restaurantId: string | undefined,
  options?: StockAdjustmentsFilterOptions
) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.ingredients.getAllAdjustments,
    isAuthenticated && restaurantId
      ? {
          restaurantId: restaurantId as Id<"restaurants">,
          startDate: options?.startDate,
          endDate: options?.endDate,
          adjustmentType: options?.adjustmentType,
          referenceType: options?.referenceType,
          ingredientId: options?.ingredientId
            ? (options.ingredientId as Id<"ingredients">)
            : undefined,
          limit: options?.limit,
          cursor: options?.cursor,
        }
      : "skip"
  );

  return {
    adjustments: (data?.data ?? []) as StockAdjustmentWithDetails[],
    pagination: data?.pagination ?? { totalCount: 0, hasMore: false },
    isLoading: data === undefined && !!restaurantId && isAuthenticated,
    error: null,
  };
}

// =============================================================================
// Mutation Hooks
// =============================================================================

/**
 * Create a new ingredient.
 *
 * @returns { mutate, mutateAsync }
 *
 * @example
 * ```tsx
 * const { mutate, mutateAsync } = useCreateIngredient();
 *
 * // With toast notifications
 * await mutate({
 *   restaurantId: "...",
 *   name: "Tomatoes",
 *   category: "produce",
 *   baseUnit: "kg",
 *   currentCostPerUnit: 250, // cents
 * });
 *
 * // Without toast (handle errors yourself)
 * const result = await mutateAsync({ ... });
 * ```
 */
export function useCreateIngredient() {
  const createIngredient = useMutation(api.ingredients.create);

  return {
    mutate: async (input: {
      restaurantId: string;
      name: string;
      category: string;
      baseUnit: IngredientUnit;
      currentCostPerUnit: number;
      currentStockQuantity?: number;
      minimumStockQuantity?: number;
      description?: string;
      defaultShrinkageRate?: number;
      sku?: string;
      barcode?: string;
    }) => {
      try {
        const result = await createIngredient({
          restaurantId: input.restaurantId as Id<"restaurants">,
          name: input.name,
          category: input.category,
          baseUnit: input.baseUnit,
          currentCostPerUnit: input.currentCostPerUnit,
          currentStockQuantity: input.currentStockQuantity,
          minimumStockQuantity: input.minimumStockQuantity,
          description: input.description,
          defaultShrinkageRate: input.defaultShrinkageRate,
          sku: input.sku,
          barcode: input.barcode,
        });
        toast.success(msg("Ingrediente creado exitosamente"));
        return result;
      } catch (error) {
        const message =
          getErrorMessage(error);
        toast.error(msg("Error al crear ingrediente: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      restaurantId: string;
      name: string;
      category: string;
      baseUnit: IngredientUnit;
      currentCostPerUnit: number;
      currentStockQuantity?: number;
      minimumStockQuantity?: number;
      description?: string;
      defaultShrinkageRate?: number;
      sku?: string;
      barcode?: string;
    }) => {
      const result = await createIngredient({
        restaurantId: input.restaurantId as Id<"restaurants">,
        name: input.name,
        category: input.category,
        baseUnit: input.baseUnit,
        currentCostPerUnit: input.currentCostPerUnit,
        currentStockQuantity: input.currentStockQuantity,
        minimumStockQuantity: input.minimumStockQuantity,
        description: input.description,
        defaultShrinkageRate: input.defaultShrinkageRate,
        sku: input.sku,
        barcode: input.barcode,
      });
      return result;
    },
  };
}

/**
 * Update an existing ingredient.
 *
 * If cost is changed, automatically creates a cost history entry.
 *
 * @returns { mutate, mutateAsync }
 *
 * @example
 * ```tsx
 * const { mutate } = useUpdateIngredient();
 *
 * await mutate({
 *   ingredientId: "...",
 *   restaurantId: "...",
 *   name: "Updated Name",
 *   currentCostPerUnit: 300,
 *   costChangeReason: "supplier_price_change",
 * });
 * ```
 */
export function useUpdateIngredient() {
  const updateIngredient = useMutation(api.ingredients.update);

  return {
    mutate: async (input: {
      ingredientId: string;
      restaurantId: string;
      name?: string;
      description?: string;
      category?: string;
      baseUnit?: IngredientUnit;
      currentCostPerUnit?: number;
      minimumStockQuantity?: number;
      defaultShrinkageRate?: number;
      sku?: string;
      barcode?: string;
      costChangeReason?: CostChangeReason;
      costChangeNotes?: string;
    }) => {
      try {
        const result = await updateIngredient({
          ingredientId: input.ingredientId as Id<"ingredients">,
          restaurantId: input.restaurantId as Id<"restaurants">,
          name: input.name,
          description: input.description,
          category: input.category,
          baseUnit: input.baseUnit,
          currentCostPerUnit: input.currentCostPerUnit,
          minimumStockQuantity: input.minimumStockQuantity,
          defaultShrinkageRate: input.defaultShrinkageRate,
          sku: input.sku,
          barcode: input.barcode,
          costChangeReason: input.costChangeReason,
          costChangeNotes: input.costChangeNotes,
        });
        toast.success(msg("Ingrediente actualizado exitosamente"));
        return result;
      } catch (error) {
        const message =
          getErrorMessage(error);
        toast.error(msg("Error al actualizar ingrediente: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      ingredientId: string;
      restaurantId: string;
      name?: string;
      description?: string;
      category?: string;
      baseUnit?: IngredientUnit;
      currentCostPerUnit?: number;
      minimumStockQuantity?: number;
      defaultShrinkageRate?: number;
      sku?: string;
      barcode?: string;
      costChangeReason?: CostChangeReason;
      costChangeNotes?: string;
    }) => {
      const result = await updateIngredient({
        ingredientId: input.ingredientId as Id<"ingredients">,
        restaurantId: input.restaurantId as Id<"restaurants">,
        name: input.name,
        description: input.description,
        category: input.category,
        baseUnit: input.baseUnit,
        currentCostPerUnit: input.currentCostPerUnit,
        minimumStockQuantity: input.minimumStockQuantity,
        defaultShrinkageRate: input.defaultShrinkageRate,
        sku: input.sku,
        barcode: input.barcode,
        costChangeReason: input.costChangeReason,
        costChangeNotes: input.costChangeNotes,
      });
      return result;
    },
  };
}

/**
 * Update stock quantity for an ingredient.
 *
 * Creates an inventory adjustment record for audit trail.
 *
 * @returns { mutate, mutateAsync }
 *
 * @example
 * ```tsx
 * const { mutate } = useUpdateIngredientStock();
 *
 * // Add 50 kg of tomatoes
 * await mutate({
 *   ingredientId: "...",
 *   restaurantId: "...",
 *   quantityChange: 50, // Positive for adding
 *   adjustmentType: "stock_in",
 *   referenceType: "manual",
 *   notes: "Delivery received",
 * });
 *
 * // Remove 5 kg due to waste
 * await mutate({
 *   ingredientId: "...",
 *   restaurantId: "...",
 *   quantityChange: -5, // Negative for removing
 *   adjustmentType: "waste",
 *   referenceType: "manual",
 *   notes: "Spoiled produce",
 * });
 * ```
 */
export function useUpdateIngredientStock() {
  const updateStock = useMutation(api.ingredients.updateStock);

  return {
    mutate: async (input: {
      ingredientId: string;
      restaurantId: string;
      quantityChange: number;
      adjustmentType: ManualAdjustmentType;
      referenceType: ManualReferenceType;
      referenceId?: string;
      notes?: string;
      unitCost?: number;
    }) => {
      try {
        const result = await updateStock({
          ingredientId: input.ingredientId as Id<"ingredients">,
          restaurantId: input.restaurantId as Id<"restaurants">,
          quantityChange: input.quantityChange,
          adjustmentType: input.adjustmentType,
          referenceType: input.referenceType,
          referenceId: input.referenceId,
          notes: input.notes,
          unitCost: input.unitCost,
        });
        toast.success(
          input.quantityChange >= 0
            ? msg("Stock añadido al inventario")
            : msg("Stock retirado del inventario")
        );
        return result;
      } catch (error) {
        const message =
          getErrorMessage(error);
        toast.error(msg("Error al actualizar stock: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      ingredientId: string;
      restaurantId: string;
      quantityChange: number;
      adjustmentType: ManualAdjustmentType;
      referenceType: ManualReferenceType;
      referenceId?: string;
      notes?: string;
      unitCost?: number;
    }) => {
      const result = await updateStock({
        ingredientId: input.ingredientId as Id<"ingredients">,
        restaurantId: input.restaurantId as Id<"restaurants">,
        quantityChange: input.quantityChange,
        adjustmentType: input.adjustmentType,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        notes: input.notes,
        unitCost: input.unitCost,
      });
      return result;
    },
  };
}

/**
 * Soft delete an ingredient (sets is_active = false).
 *
 * Preserves the ingredient record for historical reporting.
 *
 * @returns { mutate, mutateAsync }
 *
 * @example
 * ```tsx
 * const { mutate } = useDeleteIngredient();
 *
 * await mutate({
 *   ingredientId: "...",
 *   restaurantId: "...",
 * });
 * ```
 */
export function useDeleteIngredient() {
  const deleteIngredient = useMutation(api.ingredients.deleteIngredient);

  return {
    mutate: async (input: { ingredientId: string; restaurantId: string }) => {
      try {
        const result = await deleteIngredient({
          ingredientId: input.ingredientId as Id<"ingredients">,
          restaurantId: input.restaurantId as Id<"restaurants">,
        });
        toast.success(msg("Ingrediente eliminado exitosamente"));
        return result;
      } catch (error) {
        const message =
          getErrorMessage(error);
        toast.error(msg("Error al eliminar ingrediente: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      ingredientId: string;
      restaurantId: string;
    }) => {
      const result = await deleteIngredient({
        ingredientId: input.ingredientId as Id<"ingredients">,
        restaurantId: input.restaurantId as Id<"restaurants">,
      });
      return result;
    },
  };
}

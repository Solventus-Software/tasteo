/**
 * React hooks for suppliers data fetching
 *
 * This module provides hooks that wrap the Convex suppliers queries and mutations
 * for use in React components. Part of Phase 6 of the inventory system.
 *
 * Features:
 * - Query hooks for fetching suppliers with filters
 * - Single supplier fetching with linked ingredients
 * - CRUD mutation hooks with loading/error states
 *
 * All hooks follow the established patterns in the codebase:
 * - Query hooks return { data, isLoading, error }
 * - Mutation hooks return { mutate, mutateAsync } with toast notifications
 */

import { getErrorMessage } from "@/lib/hooks/convex-mutation-helpers"
import { msg } from "@/lib/i18n/msg"
import { useQuery, useMutation } from "convex/react"
import { useConvexAuth } from "convex/react"
import { api } from "@/convex/_generated/api"
import { Id, Doc } from "@/convex/_generated/dataModel"
import { toast } from "sonner"

// =============================================================================
// Types
// =============================================================================

/**
 * Supplier document type from Convex schema
 */
export type Supplier = Doc<"suppliers">

/**
 * Ingredient supplier link type from Convex schema
 */
export type IngredientSupplier = Doc<"ingredient_suppliers">

/**
 * Filter options for useSuppliers hook
 */
export interface SuppliersFilterOptions {
  search?: string
  isActive?: boolean
}

/**
 * Supplier with linked ingredients count for list view
 */
export interface SupplierWithCount extends Supplier {
  linkedIngredientsCount: number
}

/**
 * Linked ingredient details returned by getById
 */
export interface LinkedIngredient {
  ingredient: {
    _id: string
    name: string
    category: string
    base_unit: string
  }
  cost_per_unit: number
  package_size?: number
  package_unit?: string
  package_cost?: number
  supplier_sku?: string
  supplier_product_name?: string
  is_preferred: boolean
  is_available: boolean
  lead_time_days?: number
  minimum_order_quantity?: number
  notes?: string
  last_ordered_at?: number
}

/**
 * Supplier with full linked ingredient details
 */
export interface SupplierWithDetails extends Supplier {
  linkedIngredients: LinkedIngredient[]
}

// =============================================================================
// Query Hooks
// =============================================================================

/**
 * Fetch all suppliers for a restaurant with optional filters.
 *
 * @param restaurantId - The restaurant ID
 * @param options - Optional filter options (search, isActive)
 * @returns { suppliers, isLoading, error }
 *
 * @example
 * ```tsx
 * const { suppliers, isLoading } = useSuppliers(restaurantId, {
 *   search: "acme",
 *   isActive: true,
 * });
 * ```
 */
export function useSuppliers(
  restaurantId: string | undefined,
  options?: SuppliersFilterOptions
) {
  const { isAuthenticated } = useConvexAuth()

  const data = useQuery(
    api.suppliers.getAll,
    isAuthenticated && restaurantId
      ? {
          restaurantId: restaurantId as Id<"restaurants">,
          search: options?.search,
          isActive: options?.isActive,
        }
      : "skip"
  )

  return {
    suppliers: (data ?? []) as SupplierWithCount[],
    isLoading: data === undefined && !!restaurantId && isAuthenticated,
    error: null,
  }
}

/**
 * Fetch all suppliers for a specific ingredient.
 *
 * Returns suppliers with their pricing information for the ingredient.
 *
 * @param ingredientId - The ingredient ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns { suppliers, isLoading, error }
 */
export function useSuppliersByIngredient(
  ingredientId: string | undefined,
  restaurantId: string | undefined
) {
  const { isAuthenticated } = useConvexAuth()

  const data = useQuery(
    api.suppliers.getSuppliersByIngredient,
    isAuthenticated && ingredientId && restaurantId
      ? {
          ingredientId: ingredientId as Id<"ingredients">,
          restaurantId: restaurantId as Id<"restaurants">,
        }
      : "skip"
  )

  return {
    suppliers: data ?? [],
    isLoading:
      data === undefined &&
      !!ingredientId &&
      !!restaurantId &&
      isAuthenticated,
    error: null,
  }
}

// =============================================================================
// Mutation Hooks
// =============================================================================

/**
 * Create a new supplier.
 *
 * @returns { mutate, mutateAsync }
 *
 * @example
 * ```tsx
 * const { mutate } = useCreateSupplier();
 *
 * await mutate({
 *   restaurantId: "...",
 *   name: "Acme Foods",
 *   contactName: "John Doe",
 *   email: "john@acme.com",
 * });
 * ```
 */
export function useCreateSupplier() {
  const createSupplier = useMutation(api.suppliers.create)

  return {
    mutate: async (input: {
      restaurantId: string
      name: string
      contactName?: string
      email?: string
      phone?: string
      address?: string
      taxId?: string
      paymentTerms?: string
      accountNumber?: string
      website?: string
      isPreferred?: boolean
      notes?: string
    }) => {
      try {
        const result = await createSupplier({
          restaurantId: input.restaurantId as Id<"restaurants">,
          name: input.name,
          contactName: input.contactName,
          email: input.email,
          phone: input.phone,
          address: input.address,
          taxId: input.taxId,
          paymentTerms: input.paymentTerms,
          accountNumber: input.accountNumber,
          website: input.website,
          isPreferred: input.isPreferred,
          notes: input.notes,
        })
        toast.success(msg("Proveedor creado exitosamente"))
        return result
      } catch (error) {
        const message =
          getErrorMessage(error)
        toast.error(msg("Error al crear proveedor: {message}", { message }))
        throw error
      }
    },
    mutateAsync: async (input: {
      restaurantId: string
      name: string
      contactName?: string
      email?: string
      phone?: string
      address?: string
      taxId?: string
      paymentTerms?: string
      accountNumber?: string
      website?: string
      isPreferred?: boolean
      notes?: string
    }) => {
      const result = await createSupplier({
        restaurantId: input.restaurantId as Id<"restaurants">,
        name: input.name,
        contactName: input.contactName,
        email: input.email,
        phone: input.phone,
        address: input.address,
        taxId: input.taxId,
        paymentTerms: input.paymentTerms,
        accountNumber: input.accountNumber,
        website: input.website,
        isPreferred: input.isPreferred,
        notes: input.notes,
      })
      return result
    },
  }
}

/**
 * Update an existing supplier.
 *
 * @returns { mutate, mutateAsync }
 */
export function useUpdateSupplier() {
  const updateSupplier = useMutation(api.suppliers.update)

  return {
    mutate: async (input: {
      supplierId: string
      restaurantId: string
      name?: string
      contactName?: string
      email?: string
      phone?: string
      address?: string
      taxId?: string
      paymentTerms?: string
      accountNumber?: string
      website?: string
      isPreferred?: boolean
      notes?: string
    }) => {
      try {
        const result = await updateSupplier({
          supplierId: input.supplierId as Id<"suppliers">,
          restaurantId: input.restaurantId as Id<"restaurants">,
          name: input.name,
          contactName: input.contactName,
          email: input.email,
          phone: input.phone,
          address: input.address,
          taxId: input.taxId,
          paymentTerms: input.paymentTerms,
          accountNumber: input.accountNumber,
          website: input.website,
          isPreferred: input.isPreferred,
          notes: input.notes,
        })
        toast.success(msg("Proveedor actualizado exitosamente"))
        return result
      } catch (error) {
        const message =
          getErrorMessage(error)
        toast.error(msg("Error al actualizar proveedor: {message}", { message }))
        throw error
      }
    },
    mutateAsync: async (input: {
      supplierId: string
      restaurantId: string
      name?: string
      contactName?: string
      email?: string
      phone?: string
      address?: string
      taxId?: string
      paymentTerms?: string
      accountNumber?: string
      website?: string
      isPreferred?: boolean
      notes?: string
    }) => {
      const result = await updateSupplier({
        supplierId: input.supplierId as Id<"suppliers">,
        restaurantId: input.restaurantId as Id<"restaurants">,
        name: input.name,
        contactName: input.contactName,
        email: input.email,
        phone: input.phone,
        address: input.address,
        taxId: input.taxId,
        paymentTerms: input.paymentTerms,
        accountNumber: input.accountNumber,
        website: input.website,
        isPreferred: input.isPreferred,
        notes: input.notes,
      })
      return result
    },
  }
}

/**
 * Soft delete a supplier (sets is_active = false).
 *
 * @returns { mutate, mutateAsync }
 */
export function useDeleteSupplier() {
  const deleteSupplier = useMutation(api.suppliers.deleteSupplier)

  return {
    mutate: async (input: { supplierId: string; restaurantId: string }) => {
      try {
        const result = await deleteSupplier({
          supplierId: input.supplierId as Id<"suppliers">,
          restaurantId: input.restaurantId as Id<"restaurants">,
        })
        toast.success(msg("Proveedor eliminado exitosamente"))
        return result
      } catch (error) {
        const message =
          getErrorMessage(error)
        toast.error(msg("Error al eliminar proveedor: {message}", { message }))
        throw error
      }
    },
    mutateAsync: async (input: {
      supplierId: string
      restaurantId: string
    }) => {
      const result = await deleteSupplier({
        supplierId: input.supplierId as Id<"suppliers">,
        restaurantId: input.restaurantId as Id<"restaurants">,
      })
      return result
    },
  }
}

// =============================================================================
// Ingredient-Supplier Link Mutation Hooks
// =============================================================================

/**
 * Link ingredient input type
 */
export interface LinkIngredientInput {
  ingredientId: string
  supplierId: string
  restaurantId: string
  costPerUnit: number
  packageSize?: number
  packageUnit?: string
  packageCost?: number
  supplierSku?: string
  supplierProductName?: string
  isPreferred?: boolean
  isAvailable?: boolean
  leadTimeDays?: number
  minimumOrderQuantity?: number
  notes?: string
}

/**
 * Update ingredient link input type
 */
export interface UpdateIngredientLinkInput {
  linkId: string
  restaurantId: string
  costPerUnit?: number
  packageSize?: number
  packageUnit?: string
  packageCost?: number
  supplierSku?: string
  supplierProductName?: string
  isAvailable?: boolean
  leadTimeDays?: number
  minimumOrderQuantity?: number
  notes?: string
}

/**
 * Link an ingredient to a supplier with pricing information.
 *
 * @returns { mutate, mutateAsync }
 */
export function useLinkIngredient() {
  const linkIngredient = useMutation(api.suppliers.linkIngredient)

  return {
    mutate: async (input: LinkIngredientInput) => {
      try {
        const result = await linkIngredient({
          ingredientId: input.ingredientId as Id<"ingredients">,
          supplierId: input.supplierId as Id<"suppliers">,
          restaurantId: input.restaurantId as Id<"restaurants">,
          costPerUnit: input.costPerUnit,
          packageSize: input.packageSize,
          packageUnit: input.packageUnit,
          packageCost: input.packageCost,
          supplierSku: input.supplierSku,
          supplierProductName: input.supplierProductName,
          isPreferred: input.isPreferred,
          isAvailable: input.isAvailable,
          leadTimeDays: input.leadTimeDays,
          minimumOrderQuantity: input.minimumOrderQuantity,
          notes: input.notes,
        })
        toast.success(msg("Proveedor vinculado exitosamente"))
        return result
      } catch (error) {
        const message =
          getErrorMessage(error)
        toast.error(msg("Error al vincular proveedor: {message}", { message }))
        throw error
      }
    },
    mutateAsync: async (input: LinkIngredientInput) => {
      const result = await linkIngredient({
        ingredientId: input.ingredientId as Id<"ingredients">,
        supplierId: input.supplierId as Id<"suppliers">,
        restaurantId: input.restaurantId as Id<"restaurants">,
        costPerUnit: input.costPerUnit,
        packageSize: input.packageSize,
        packageUnit: input.packageUnit,
        packageCost: input.packageCost,
        supplierSku: input.supplierSku,
        supplierProductName: input.supplierProductName,
        isPreferred: input.isPreferred,
        isAvailable: input.isAvailable,
        leadTimeDays: input.leadTimeDays,
        minimumOrderQuantity: input.minimumOrderQuantity,
        notes: input.notes,
      })
      return result
    },
  }
}

/**
 * Update an ingredient-supplier link with new pricing/availability.
 *
 * @returns { mutate, mutateAsync }
 */
export function useUpdateIngredientLink() {
  const updateIngredientLink = useMutation(api.suppliers.updateIngredientLink)

  return {
    mutate: async (input: UpdateIngredientLinkInput) => {
      try {
        const result = await updateIngredientLink({
          linkId: input.linkId as Id<"ingredient_suppliers">,
          restaurantId: input.restaurantId as Id<"restaurants">,
          costPerUnit: input.costPerUnit,
          packageSize: input.packageSize,
          packageUnit: input.packageUnit,
          packageCost: input.packageCost,
          supplierSku: input.supplierSku,
          supplierProductName: input.supplierProductName,
          isAvailable: input.isAvailable,
          leadTimeDays: input.leadTimeDays,
          minimumOrderQuantity: input.minimumOrderQuantity,
          notes: input.notes,
        })
        toast.success(msg("Vínculo actualizado exitosamente"))
        return result
      } catch (error) {
        const message =
          getErrorMessage(error)
        toast.error(msg("Error al actualizar vínculo: {message}", { message }))
        throw error
      }
    },
    mutateAsync: async (input: UpdateIngredientLinkInput) => {
      const result = await updateIngredientLink({
        linkId: input.linkId as Id<"ingredient_suppliers">,
        restaurantId: input.restaurantId as Id<"restaurants">,
        costPerUnit: input.costPerUnit,
        packageSize: input.packageSize,
        packageUnit: input.packageUnit,
        packageCost: input.packageCost,
        supplierSku: input.supplierSku,
        supplierProductName: input.supplierProductName,
        isAvailable: input.isAvailable,
        leadTimeDays: input.leadTimeDays,
        minimumOrderQuantity: input.minimumOrderQuantity,
        notes: input.notes,
      })
      return result
    },
  }
}

/**
 * Unlink an ingredient from a supplier.
 *
 * @returns { mutate, mutateAsync }
 */
export function useUnlinkIngredient() {
  const unlinkIngredient = useMutation(api.suppliers.unlinkIngredient)

  return {
    mutate: async (input: { linkId: string; restaurantId: string }) => {
      try {
        const result = await unlinkIngredient({
          linkId: input.linkId as Id<"ingredient_suppliers">,
          restaurantId: input.restaurantId as Id<"restaurants">,
        })
        toast.success(msg("Proveedor desvinculado exitosamente"))
        return result
      } catch (error) {
        const message =
          getErrorMessage(error)
        toast.error(msg("Error al desvincular proveedor: {message}", { message }))
        throw error
      }
    },
    mutateAsync: async (input: { linkId: string; restaurantId: string }) => {
      const result = await unlinkIngredient({
        linkId: input.linkId as Id<"ingredient_suppliers">,
        restaurantId: input.restaurantId as Id<"restaurants">,
      })
      return result
    },
  }
}

/**
 * Set a supplier as preferred for an ingredient.
 *
 * @returns { mutate, mutateAsync }
 */
export function useSetPreferredSupplier() {
  const setPreferred = useMutation(api.suppliers.setPreferred)

  return {
    mutate: async (input: { linkId: string; restaurantId: string }) => {
      try {
        const result = await setPreferred({
          linkId: input.linkId as Id<"ingredient_suppliers">,
          restaurantId: input.restaurantId as Id<"restaurants">,
        })
        toast.success(msg("Proveedor preferido actualizado"))
        return result
      } catch (error) {
        const message =
          getErrorMessage(error)
        toast.error(msg("Error al actualizar proveedor preferido: {message}", { message }))
        throw error
      }
    },
    mutateAsync: async (input: { linkId: string; restaurantId: string }) => {
      const result = await setPreferred({
        linkId: input.linkId as Id<"ingredient_suppliers">,
        restaurantId: input.restaurantId as Id<"restaurants">,
      })
      return result
    },
  }
}

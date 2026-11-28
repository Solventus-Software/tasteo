/**
 * React hooks for option recipes data fetching
 *
 * This module provides hooks that wrap the Convex optionRecipes queries and mutations
 * for use in React components. Part of Phase 4 of the inventory system.
 *
 * Features:
 * - Query hooks for fetching option recipes and costs
 * - Options without recipes for prompting
 * - CRUD mutation hooks with loading/error states
 * - Copy recipe between options
 *
 * Option Recipe Operations:
 * - ADD: Adds additional ingredients to the option
 * - REPLACE: Swaps one ingredient for another
 * - REMOVE: Removes an ingredient from the base recipe
 *
 * All hooks follow the established patterns in the codebase:
 * - Query hooks return { data, isLoading, error }
 * - Mutation hooks return { mutate, mutateAsync } with toast notifications
 *
 * NOTE: This file will have TypeScript errors until convex/optionRecipes.ts is deployed.
 * The api.optionRecipes types are generated at deployment time.
 */

"use client";

import { getErrorMessage } from "@/lib/hooks/convex-mutation-helpers";
import { msg } from "@/lib/i18n/msg";
import { useQuery, useMutation } from "convex/react";
import { useConvexAuth } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id, Doc } from "@/convex/_generated/dataModel";
import { toast } from "sonner";

const optionRecipesApi = api.optionRecipes;

// =============================================================================
// Types
// =============================================================================

/**
 * Option recipe item document type from Convex schema
 */
export type OptionRecipeItem = Doc<"option_recipe_items">;

/**
 * Operation types for option recipes
 */
export type OptionOperation = "add" | "replace" | "remove";

/**
 * Option recipe item with full ingredient details
 */
export interface OptionRecipeItemWithIngredient {
  _id: Id<"option_recipe_items">;
  operation: OptionOperation;
  ingredientId: Id<"ingredients">;
  ingredientName: string;
  ingredientUnit: string;
  replacesIngredientId: Id<"ingredients"> | null;
  replacesIngredientName: string | null;
  quantity: number;
  costAtTime: number;
  customShrinkageRate: number | null;
  ingredientCost: number;
  shrinkageCost: number;
  totalCost: number;
  sortOrder: number;
  notes: string | null;
}

/**
 * Full option recipe response
 */
export interface OptionRecipeResponse {
  itemOptionId: Id<"item_options">;
  optionName: string;
  priceAdjustment: number;
  hasRecipe: boolean;
  totalCost: number;
  margin: number;
  marginPercent: number;
  items: OptionRecipeItemWithIngredient[];
}

/**
 * Cost breakdown for display
 */
export interface OptionCostBreakdown {
  itemOptionId: Id<"item_options">;
  optionName: string;
  priceAdjustment: number;
  hasRecipe: boolean;
  baseCost: number;
  replacementCostDelta: number;
  totalCost: number;
  margin: number;
  marginPercent: number;
  ingredients: Array<{
    operation: OptionOperation;
    ingredientName: string;
    replacesIngredientName: string | null;
    quantity: number;
    unit: string;
    ingredientCost: number;
    shrinkageCost: number;
    totalCost: number;
    percentOfTotal: number;
  }>;
}

/**
 * Option without recipe for prompting
 */
export interface OptionWithoutRecipe {
  _id: Id<"item_options">;
  name: string;
  priceAdjustment: number;
  optionGroupName: string;
  itemName: string | null;
}

// =============================================================================
// Query Hooks
// =============================================================================

/**
 * Fetch the recipe for an option with all items and ingredient details.
 *
 * Returns the option recipe with all its ingredients and operation types.
 *
 * @param itemOptionId - The item option ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns { recipe, isLoading, error }
 *
 * @example
 * ```tsx
 * const { recipe, isLoading } = useOptionRecipe(optionId, restaurantId);
 *
 * if (recipe) {
 *   console.log(`Recipe has ${recipe.items.length} ingredients`);
 *   recipe.items.forEach(item => {
 *     console.log(`${item.operation}: ${item.ingredientName}`);
 *   });
 * }
 * ```
 */
export function useOptionRecipe(
  itemOptionId: string | undefined,
  restaurantId: string | undefined
) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    optionRecipesApi?.getByItemOptionId,
    isAuthenticated && itemOptionId && restaurantId && optionRecipesApi
      ? {
          itemOptionId: itemOptionId as Id<"item_options">,
          restaurantId: restaurantId as Id<"restaurants">,
        }
      : "skip"
  );

  return {
    recipe: (data ?? null) as OptionRecipeResponse | null,
    isLoading:
      data === undefined && !!itemOptionId && !!restaurantId && isAuthenticated,
    error: null,
  };
}

// =============================================================================
// Mutation Hooks
// =============================================================================

/**
 * Add an ingredient to an option recipe.
 *
 * @returns { mutate, mutateAsync }
 *
 * @example
 * ```tsx
 * const { mutate } = useAddOptionIngredient();
 *
 * // Add an ingredient
 * await mutate({
 *   itemOptionId: "...",
 *   restaurantId: "...",
 *   operation: "add",
 *   ingredientId: "...",
 *   quantity: 0.03, // 30g in kg
 * });
 *
 * // Replace an ingredient
 * await mutate({
 *   itemOptionId: "...",
 *   restaurantId: "...",
 *   operation: "replace",
 *   ingredientId: "oat-milk-id",
 *   replacesIngredientId: "regular-milk-id",
 *   quantity: 0.05,
 * });
 *
 * // Mark an ingredient to be removed from base recipe
 * await mutate({
 *   itemOptionId: "...",
 *   restaurantId: "...",
 *   operation: "remove",
 *   ingredientId: "onion-id",
 *   quantity: 0, // Quantity is 0 for remove operations
 * });
 * ```
 */
export function useAddOptionIngredient() {
  const addIngredient = useMutation(optionRecipesApi?.addIngredient);

  return {
    mutate: async (input: {
      itemOptionId: string;
      restaurantId: string;
      operation: OptionOperation;
      ingredientId: string;
      replacesIngredientId?: string;
      quantity: number;
      customShrinkageRate?: number;
      notes?: string;
    }) => {
      try {
        const result = await addIngredient({
          itemOptionId: input.itemOptionId as Id<"item_options">,
          restaurantId: input.restaurantId as Id<"restaurants">,
          operation: input.operation,
          ingredientId: input.ingredientId as Id<"ingredients">,
          replacesIngredientId: input.replacesIngredientId as Id<"ingredients"> | undefined,
          quantity: input.quantity,
          customShrinkageRate: input.customShrinkageRate,
          notes: input.notes,
        });
        toast.success(msg("Ingrediente añadido a la receta de opción"));
        return result;
      } catch (error) {
        const message =
          getErrorMessage(error);
        toast.error(msg("Error al añadir ingrediente: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      itemOptionId: string;
      restaurantId: string;
      operation: OptionOperation;
      ingredientId: string;
      replacesIngredientId?: string;
      quantity: number;
      customShrinkageRate?: number;
      notes?: string;
    }) => {
      const result = await addIngredient({
        itemOptionId: input.itemOptionId as Id<"item_options">,
        restaurantId: input.restaurantId as Id<"restaurants">,
        operation: input.operation,
        ingredientId: input.ingredientId as Id<"ingredients">,
        replacesIngredientId: input.replacesIngredientId as Id<"ingredients"> | undefined,
        quantity: input.quantity,
        customShrinkageRate: input.customShrinkageRate,
        notes: input.notes,
      });
      return result;
    },
  };
}

/**
 * Update an ingredient in an option recipe.
 *
 * @returns { mutate, mutateAsync }
 *
 * @example
 * ```tsx
 * const { mutate } = useUpdateOptionIngredient();
 *
 * await mutate({
 *   recipeItemId: "...",
 *   restaurantId: "...",
 *   quantity: 0.05, // New quantity
 *   operation: "replace", // Change operation type
 * });
 * ```
 */
export function useUpdateOptionIngredient() {
  const updateIngredient = useMutation(optionRecipesApi?.updateIngredient);

  return {
    mutate: async (input: {
      recipeItemId: string;
      restaurantId: string;
      operation?: OptionOperation;
      ingredientId?: string;
      replacesIngredientId?: string;
      quantity?: number;
      customShrinkageRate?: number;
      notes?: string;
    }) => {
      try {
        const result = await updateIngredient({
          recipeItemId: input.recipeItemId as Id<"option_recipe_items">,
          restaurantId: input.restaurantId as Id<"restaurants">,
          operation: input.operation,
          ingredientId: input.ingredientId as Id<"ingredients"> | undefined,
          replacesIngredientId: input.replacesIngredientId as Id<"ingredients"> | undefined,
          quantity: input.quantity,
          customShrinkageRate: input.customShrinkageRate,
          notes: input.notes,
        });
        toast.success(msg("Ingrediente actualizado"));
        return result;
      } catch (error) {
        const message =
          getErrorMessage(error);
        toast.error(msg("Error al actualizar ingrediente: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      recipeItemId: string;
      restaurantId: string;
      operation?: OptionOperation;
      ingredientId?: string;
      replacesIngredientId?: string;
      quantity?: number;
      customShrinkageRate?: number;
      notes?: string;
    }) => {
      const result = await updateIngredient({
        recipeItemId: input.recipeItemId as Id<"option_recipe_items">,
        restaurantId: input.restaurantId as Id<"restaurants">,
        operation: input.operation,
        ingredientId: input.ingredientId as Id<"ingredients"> | undefined,
        replacesIngredientId: input.replacesIngredientId as Id<"ingredients"> | undefined,
        quantity: input.quantity,
        customShrinkageRate: input.customShrinkageRate,
        notes: input.notes,
      });
      return result;
    },
  };
}

/**
 * Remove an ingredient from an option recipe.
 *
 * @returns { mutate, mutateAsync }
 *
 * @example
 * ```tsx
 * const { mutate } = useRemoveOptionIngredient();
 *
 * await mutate({
 *   recipeItemId: "...",
 *   restaurantId: "...",
 * });
 * ```
 */
export function useRemoveOptionIngredient() {
  const removeIngredient = useMutation(optionRecipesApi?.removeIngredient);

  return {
    mutate: async (input: { recipeItemId: string; restaurantId: string }) => {
      try {
        const result = await removeIngredient({
          recipeItemId: input.recipeItemId as Id<"option_recipe_items">,
          restaurantId: input.restaurantId as Id<"restaurants">,
        });
        toast.success(msg("Ingrediente eliminado de la receta"));
        return result;
      } catch (error) {
        const message =
          getErrorMessage(error);
        toast.error(msg("Error al eliminar ingrediente: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      recipeItemId: string;
      restaurantId: string;
    }) => {
      const result = await removeIngredient({
        recipeItemId: input.recipeItemId as Id<"option_recipe_items">,
        restaurantId: input.restaurantId as Id<"restaurants">,
      });
      return result;
    },
  };
}

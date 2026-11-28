/**
 * React hooks for item recipes data fetching
 *
 * This module provides hooks that wrap the Convex itemRecipes queries and mutations
 * for use in React components. Part of Phase 2 of the inventory system.
 *
 * Features:
 * - Query hooks for fetching recipes by item or ID
 * - Cost breakdown and analysis
 * - Items without recipes for prompting
 * - CRUD mutation hooks with loading/error states
 *
 * All hooks follow the established patterns in the codebase:
 * - Query hooks return { data, isLoading, error }
 * - Mutation hooks return { mutate, mutateAsync } with toast notifications
 */

"use client";

import { usePlanAccess } from "@/lib/hooks/use-plan-access";
import { getErrorMessage } from "@/lib/hooks/convex-mutation-helpers";
import { msg } from "@/lib/i18n/msg";
import { useQuery, useMutation } from "convex/react";
import { useConvexAuth } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id, Doc } from "@/convex/_generated/dataModel";
import { toast } from "sonner";

// =============================================================================
// Types
// =============================================================================

/**
 * Item recipe document type from Convex schema
 */
export type ItemRecipe = Doc<"item_recipes">;

/**
 * Item recipe item document type from Convex schema
 */
export type ItemRecipeItem = Doc<"item_recipe_items">;

/**
 * Valid recipe yield units (matches convex/schema.ts recipeYieldUnitValidator)
 */
export type RecipeYieldUnit =
  | "portion"
  | "unit"
  | "g"
  | "kg"
  | "ml"
  | "l"
  | "oz"
  | "lb";

/**
 * Ingredient summary in a recipe item (legacy - for reference only)
 */
export interface RecipeIngredientSummary {
  _id: Id<"ingredients">;
  name: string;
  base_unit: string;
  category: string;
  current_cost_per_unit: number;
}

/**
 * Recipe item with ingredient details (matches Convex API response)
 * Note: Uses camelCase field names from transformRecipeToResponse
 */
export interface RecipeItemWithIngredient {
  _id: Id<"item_recipe_items">;
  ingredientId: Id<"ingredients">;
  ingredientName: string;
  ingredientUnit: string;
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
 * Recipe with its items and ingredient details (matches Convex API response)
 */
export interface RecipeWithItems {
  _id: Id<"item_recipes">;
  restaurantId: Id<"restaurants">;
  itemId: Id<"items">;
  name: string;
  description: string | null;
  yieldQuantity: number;
  yieldUnit: string;
  baseCost: number;
  shrinkageCost: number;
  totalCost: number;
  costPerUnit: number;
  version: number;
  isActive: boolean;
  items: RecipeItemWithIngredient[];
  createdAt: number;
  updatedAt: number;
}

/**
 * Recipe list item with item name (from getAll query)
 */
export interface RecipeWithItemName {
  _id: Id<"item_recipes">;
  name: string;
  itemId: Id<"items">;
  itemName: string;
  itemPrice: number;
  totalCost: number;
  costPerUnit: number;
  yieldQuantity: number;
  yieldUnit: string;
  isActive: boolean;
  version: number;
  updatedAt: number;
}

/**
 * Ingredient cost breakdown in a recipe
 */
export interface IngredientCostBreakdown {
  ingredientId: Id<"ingredients">;
  ingredientName: string;
  unit: string;
  quantity: number;
  costPerUnit: number;
  ingredientCost: number;
  shrinkageRate: number;
  shrinkageCost: number;
  totalCost: number;
}

/**
 * Complete cost breakdown for a recipe
 */
export interface RecipeCostBreakdown {
  recipeId: Id<"item_recipes">;
  recipeName: string;
  yieldQuantity: number;
  yieldUnit: string;
  baseCost: number;
  shrinkageCost: number;
  totalCost: number;
  costPerUnit: number;
  itemPrice: number;
  margin: number;
  marginPercent: number;
  ingredients: IngredientCostBreakdown[];
}

// =============================================================================
// Query Hooks
// =============================================================================

/**
 * Fetch the active recipe for an item.
 *
 * Returns the recipe with all its ingredients and their details.
 *
 * @param itemId - The item ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns { recipe, isLoading, error }
 *
 * @example
 * ```tsx
 * const { recipe, isLoading } = useItemRecipe(itemId, restaurantId);
 *
 * if (recipe) {
 *   console.log(`Recipe has ${recipe.items.length} ingredients`);
 * }
 * ```
 */
export function useItemRecipe(
  itemId: string | undefined,
  restaurantId: string | undefined
) {
  const { isAuthenticated } = useConvexAuth();
  // Recipes belong to inventory, which the free menu tier does not include.
  const inventory = usePlanAccess(restaurantId).has('inventory');

  const data = useQuery(
    api.itemRecipes.getByItemId,
    isAuthenticated && inventory && itemId && restaurantId
      ? {
          itemId: itemId as Id<"items">,
          restaurantId: restaurantId as Id<"restaurants">,
        }
      : "skip"
  );

  return {
    recipe: (data ?? null) as RecipeWithItems | null,
    isLoading:
      data === undefined && !!itemId && !!restaurantId && isAuthenticated && inventory,
    error: null,
  };
}

/**
 * Fetch items that don't have an active recipe.
 *
 * Useful for prompting staff to add recipes to items.
 *
 * @param restaurantId - The restaurant ID
 * @returns { items, isLoading, error }
 *
 * @example
 * ```tsx
 * const { items, isLoading } = useItemsWithoutRecipes(restaurantId);
 *
 * if (items.length > 0) {
 *   console.log(`${items.length} items need recipes`);
 * }
 * ```
 */
/**
 * Simplified item info for items without recipes
 */
export interface ItemWithoutRecipe {
  _id: Id<"items">;
  name: string;
  price: number;
  categoryId: Id<"categories">;
}

// =============================================================================
// Mutation Hooks
// =============================================================================

/**
 * Create a new recipe for an item.
 *
 * @returns { mutate, mutateAsync }
 *
 * @example
 * ```tsx
 * const { mutate } = useCreateRecipe();
 *
 * await mutate({
 *   restaurantId: "...",
 *   itemId: "...",
 *   name: "Hamburguesa Clásica",
 *   yieldQuantity: 1,
 *   yieldUnit: "unit",
 * });
 * ```
 */
export function useCreateRecipe() {
  const createRecipe = useMutation(api.itemRecipes.create);

  return {
    mutate: async (input: {
      restaurantId: string;
      itemId: string;
      name: string;
      description?: string;
      yieldQuantity: number;
      yieldUnit: RecipeYieldUnit;
      items?: Array<{ ingredientId: string; quantity: number; customShrinkageRate?: number }>;
    }) => {
      try {
        const result = await createRecipe({
          restaurantId: input.restaurantId as Id<"restaurants">,
          itemId: input.itemId as Id<"items">,
          name: input.name,
          description: input.description,
          yieldQuantity: input.yieldQuantity,
          yieldUnit: input.yieldUnit,
          items: input.items?.map((line) => ({
            ingredientId: line.ingredientId as Id<"ingredients">,
            quantity: line.quantity,
            customShrinkageRate: line.customShrinkageRate,
          })),
        });
        toast.success(msg("Receta creada exitosamente"));
        return result;
      } catch (error) {
        const message =
          getErrorMessage(error);
        toast.error(msg("Error al crear receta: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      restaurantId: string;
      itemId: string;
      name: string;
      description?: string;
      yieldQuantity: number;
      yieldUnit: RecipeYieldUnit;
      items?: Array<{ ingredientId: string; quantity: number; customShrinkageRate?: number }>;
    }) => {
      const result = await createRecipe({
        restaurantId: input.restaurantId as Id<"restaurants">,
        itemId: input.itemId as Id<"items">,
        name: input.name,
        description: input.description,
        yieldQuantity: input.yieldQuantity,
        yieldUnit: input.yieldUnit,
        items: input.items?.map((line) => ({
          ingredientId: line.ingredientId as Id<"ingredients">,
          quantity: line.quantity,
          customShrinkageRate: line.customShrinkageRate,
        })),
      });
      return result;
    },
  };
}

/**
 * Add an ingredient to a recipe.
 *
 * @returns { mutate, mutateAsync }
 *
 * @example
 * ```tsx
 * const { mutate } = useAddRecipeIngredient();
 *
 * await mutate({
 *   recipeId: "...",
 *   restaurantId: "...",
 *   ingredientId: "...",
 *   quantity: 0.15, // 150g in kg
 *   notes: "Picado fino",
 * });
 * ```
 */
export function useAddRecipeIngredient() {
  const addIngredient = useMutation(api.itemRecipes.addIngredient);

  return {
    mutate: async (input: {
      recipeId: string;
      restaurantId: string;
      ingredientId: string;
      quantity: number;
      customShrinkageRate?: number;
      notes?: string;
    }) => {
      try {
        const result = await addIngredient({
          recipeId: input.recipeId as Id<"item_recipes">,
          restaurantId: input.restaurantId as Id<"restaurants">,
          ingredientId: input.ingredientId as Id<"ingredients">,
          quantity: input.quantity,
          customShrinkageRate: input.customShrinkageRate,
          notes: input.notes,
        });
        toast.success(msg("Ingrediente añadido a la receta"));
        return result;
      } catch (error) {
        const message =
          getErrorMessage(error);
        toast.error(msg("Error al añadir ingrediente: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      recipeId: string;
      restaurantId: string;
      ingredientId: string;
      quantity: number;
      customShrinkageRate?: number;
      notes?: string;
    }) => {
      const result = await addIngredient({
        recipeId: input.recipeId as Id<"item_recipes">,
        restaurantId: input.restaurantId as Id<"restaurants">,
        ingredientId: input.ingredientId as Id<"ingredients">,
        quantity: input.quantity,
        customShrinkageRate: input.customShrinkageRate,
        notes: input.notes,
      });
      return result;
    },
  };
}

/**
 * Update an ingredient in a recipe.
 *
 * @returns { mutate, mutateAsync }
 *
 * @example
 * ```tsx
 * const { mutate } = useUpdateRecipeIngredient();
 *
 * await mutate({
 *   recipeItemId: "...",
 *   restaurantId: "...",
 *   quantity: 0.2,
 * });
 * ```
 */
export function useUpdateRecipeIngredient() {
  const updateIngredient = useMutation(api.itemRecipes.updateIngredient);

  return {
    mutate: async (input: {
      recipeItemId: string;
      restaurantId: string;
      quantity?: number;
      customShrinkageRate?: number;
      notes?: string;
    }) => {
      try {
        const result = await updateIngredient({
          recipeItemId: input.recipeItemId as Id<"item_recipe_items">,
          restaurantId: input.restaurantId as Id<"restaurants">,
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
      quantity?: number;
      customShrinkageRate?: number;
      notes?: string;
    }) => {
      const result = await updateIngredient({
        recipeItemId: input.recipeItemId as Id<"item_recipe_items">,
        restaurantId: input.restaurantId as Id<"restaurants">,
        quantity: input.quantity,
        customShrinkageRate: input.customShrinkageRate,
        notes: input.notes,
      });
      return result;
    },
  };
}

/**
 * Remove an ingredient from a recipe.
 *
 * @returns { mutate, mutateAsync }
 *
 * @example
 * ```tsx
 * const { mutate } = useRemoveRecipeIngredient();
 *
 * await mutate({
 *   recipeId: "...",
 *   recipeItemId: "...",
 *   restaurantId: "...",
 * });
 * ```
 */
export function useRemoveRecipeIngredient() {
  const removeIngredient = useMutation(api.itemRecipes.removeIngredient);

  return {
    mutate: async (input: { recipeId: string; recipeItemId: string; restaurantId: string }) => {
      try {
        const result = await removeIngredient({
          recipeId: input.recipeId as Id<"item_recipes">,
          recipeItemId: input.recipeItemId as Id<"item_recipe_items">,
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
      recipeId: string;
      recipeItemId: string;
      restaurantId: string;
    }) => {
      const result = await removeIngredient({
        recipeId: input.recipeId as Id<"item_recipes">,
        recipeItemId: input.recipeItemId as Id<"item_recipe_items">,
        restaurantId: input.restaurantId as Id<"restaurants">,
      });
      return result;
    },
  };
}

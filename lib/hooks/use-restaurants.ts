import { useMemo } from "react";
import { useQuery, useMutation, useConvexAuth } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Doc, Id } from '@/convex/_generated/dataModel';
import { Restaurant } from '@/lib/store/restaurant-store';
import { useTrackConvexQueryDiagnostics } from '@/lib/diagnostics/convex-query-diagnostics';

// Type aliases for menu data
type Category = Doc<"categories"> & {
  items?: Doc<"items">[];
};

type StructuredMenu = Doc<"structured_menus"> & {
  menu_courses?: Doc<"menu_courses">[];
};

const EMPTY_RESTAURANTS: Restaurant[] = [];
const EMPTY_CATEGORIES: Category[] = [];
const EMPTY_STRUCTURED_MENUS: StructuredMenu[] = [];
const EMPTY_OPTION_GROUPS: never[] = [];
const EMPTY_REGISTER_MENUS: never[] = [];

// =============================================================================
// CONVEX HOOKS (preferred - use these for new code)
// =============================================================================

/**
 * Get all restaurants for the current user using Convex.
 *
 * This is the preferred hook for fetching restaurants. It:
 * - Uses Convex's reactive queries (automatically updates when data changes)
 * - Returns Restaurant documents directly from Convex (Doc<'restaurants'>)
 * - Only queries when the user is authenticated
 *
 * @returns Object with restaurants array, loading state, and error
 */
export function useRestaurants() {
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();

  const data = useQuery(
    api.restaurants.getAll,
    isAuthenticated ? {} : "skip"
  );

  // Convex returns Restaurant documents directly with _id field
  const restaurants: Restaurant[] = (data ?? EMPTY_RESTAURANTS) as Restaurant[];

  return {
    restaurants,
    isLoading: authLoading || data === undefined,
    error: null, // Convex throws errors, doesn't return them
    refetch: () => {}, // Convex queries are reactive, no manual refetch needed
  };
}

/**
 * Create a new restaurant using Convex.
 *
 * Returns a mutation function that creates a restaurant and automatically
 * adds the current user as the owner with full permissions.
 *
 * @returns Convex mutation function
 */
export function useCreateRestaurant() {
  const createRestaurant = useMutation(api.restaurants.create);

  return {
    mutate: createRestaurant,
    mutateAsync: createRestaurant,
    // Provide a compatible interface for existing code
    isPending: false,
    isLoading: false,
  };
}

/**
 * Get only categories and items (lighter query) using Convex.
 *
 * @param restaurantId - The restaurant ID
 * @returns Object with categories, loading state
 */
export function useCategoriesAndItemsConvex(restaurantId: string) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && restaurantId
        ? { restaurantId: restaurantId as Id<"restaurants"> }
        : "skip",
    [isAuthenticated, restaurantId]
  );

  const data = useQuery(
    api.menus.getCategoriesAndItems,
    queryArgs
  );
  const isSubscribed = queryArgs !== "skip";
  const isLoading = data === undefined && !!restaurantId;

  useTrackConvexQueryDiagnostics({
    scope: "register",
    queryName: "menus.getCategoriesAndItems",
    args: queryArgs,
    data,
    isLoading,
    isSubscribed,
  });

  return {
    categories: (data ?? EMPTY_CATEGORIES) as unknown as Category[],
    isLoading,
    error: null,
    refetch: () => {},
  };
}

/**
 * Get only structured menus using Convex.
 *
 * @param restaurantId - The restaurant ID
 * @returns Object with structuredMenus, loading state
 */
export function useStructuredMenusConvex(restaurantId: string) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.menus.getStructuredMenus,
    isAuthenticated && restaurantId
      ? { restaurantId: restaurantId as Id<"restaurants"> }
      : "skip"
  );

  return {
    structuredMenus: (data ?? EMPTY_STRUCTURED_MENUS) as unknown as StructuredMenu[],
    isLoading: data === undefined && !!restaurantId,
    error: null,
    refetch: () => {},
  };
}

/** Set menus the register can sell. */
export function useRegisterMenusConvex(restaurantId: string) {
  const { isAuthenticated } = useConvexAuth();
  const data = useQuery(
    api.menus.getRegisterMenus,
    isAuthenticated && restaurantId ? { restaurantId: restaurantId as Id<"restaurants"> } : "skip"
  );
  return data ?? EMPTY_REGISTER_MENUS;
}

/**
 * Create a new category using Convex.
 *
 * @returns Convex mutation function
 */
export function useCreateCategoryConvex() {
  const createCategory = useMutation(api.menus.createCategory);

  return {
    mutate: createCategory,
    mutateAsync: createCategory,
    isPending: false,
    isLoading: false,
  };
}

/**
 * Update a category using Convex.
 *
 * @returns Convex mutation function
 */
export function useUpdateCategoryConvex() {
  const updateCategory = useMutation(api.menus.updateCategory);

  return {
    mutate: updateCategory,
    mutateAsync: updateCategory,
  };
}

/**
 * Delete a category using Convex.
 *
 * @returns Convex mutation function
 */
export function useDeleteCategoryConvex() {
  const deleteCategory = useMutation(api.menus.deleteCategory);

  return {
    mutate: deleteCategory,
    mutateAsync: deleteCategory,
  };
}

/**
 * Reorder categories using Convex.
 *
 * @returns Convex mutation function
 */
export function useReorderCategoriesConvex() {
  const reorderCategories = useMutation(api.menus.reorderCategories);

  return {
    mutate: reorderCategories,
    mutateAsync: reorderCategories,
  };
}

/**
 * Create a new item using Convex.
 *
 * @returns Convex mutation function
 */
export function useCreateItemConvex() {
  const createItem = useMutation(api.menus.createItem);

  return {
    mutate: createItem,
    mutateAsync: createItem,
    isPending: false,
    isLoading: false,
  };
}

/**
 * Update an item using Convex.
 *
 * @returns Convex mutation function
 */
export function useUpdateItemConvex() {
  const updateItem = useMutation(api.menus.updateItem);

  return {
    mutate: updateItem,
    mutateAsync: updateItem,
  };
}

/**
 * Delete an item using Convex.
 *
 * @returns Convex mutation function
 */
export function useDeleteItemConvex() {
  const deleteItem = useMutation(api.menus.deleteItem);

  return {
    mutate: deleteItem,
    mutateAsync: deleteItem,
  };
}

/**
 * Reorder items within a category using Convex.
 *
 * @returns Convex mutation function
 */
export function useReorderItemsConvex() {
  const reorderItems = useMutation(api.menus.reorderItems);

  return {
    mutate: reorderItems,
    mutateAsync: reorderItems,
  };
}

/**
 * Duplicate an item with options using Convex.
 *
 * @returns Convex mutation function
 */
export function useDuplicateItemWithOptionsConvex() {
  const duplicateItem = useMutation(api.menus.duplicateItemWithOptions);

  return {
    mutate: duplicateItem,
    mutateAsync: duplicateItem,
  };
}

/**
 * Create a new structured menu using Convex.
 *
 * @returns Convex mutation function
 */
export function useCreateStructuredMenuConvex() {
  const createStructuredMenu = useMutation(api.menus.createStructuredMenu);

  return {
    mutate: createStructuredMenu,
    mutateAsync: createStructuredMenu,
    isPending: false,
    isLoading: false,
  };
}

/**
 * Update a structured menu using Convex.
 *
 * @returns Convex mutation function
 */
export function useUpdateStructuredMenuConvex() {
  const updateStructuredMenu = useMutation(api.menus.updateStructuredMenu);

  return {
    mutate: updateStructuredMenu,
    mutateAsync: updateStructuredMenu,
  };
}

/**
 * Delete a structured menu using Convex.
 *
 * @returns Convex mutation function
 */
export function useDeleteStructuredMenuConvex() {
  const deleteStructuredMenu = useMutation(api.menus.deleteStructuredMenu);

  return {
    mutate: deleteStructuredMenu,
    mutateAsync: deleteStructuredMenu,
  };
}

/**
 * Reorder structured menus using Convex.
 *
 * @returns Convex mutation function
 */
export function useReorderStructuredMenusConvex() {
  const reorderMenus = useMutation(api.menus.reorderStructuredMenus);

  return {
    mutate: reorderMenus,
    mutateAsync: reorderMenus,
  };
}

/**
 * Duplicate a structured menu with courses using Convex.
 *
 * @returns Convex mutation function
 */
export function useDuplicateStructuredMenuWithCoursesConvex() {
  const duplicateMenu = useMutation(api.menus.duplicateStructuredMenuWithCourses);

  return {
    mutate: duplicateMenu,
    mutateAsync: duplicateMenu,
  };
}

/**
 * Create a new menu course using Convex.
 *
 * @returns Convex mutation function
 */
export function useCreateMenuCourseConvex() {
  const createCourse = useMutation(api.menus.createMenuCourse);

  return {
    mutate: createCourse,
    mutateAsync: createCourse,
  };
}

/**
 * Update a menu course using Convex.
 *
 * @returns Convex mutation function
 */
export function useUpdateMenuCourseConvex() {
  const updateCourse = useMutation(api.menus.updateMenuCourse);

  return {
    mutate: updateCourse,
    mutateAsync: updateCourse,
  };
}

/**
 * Delete a menu course using Convex.
 *
 * @returns Convex mutation function
 */
export function useDeleteMenuCourseConvex() {
  const deleteCourse = useMutation(api.menus.deleteMenuCourse);

  return {
    mutate: deleteCourse,
    mutateAsync: deleteCourse,
  };
}

/**
 * Reorder menu courses using Convex.
 *
 * @returns Convex mutation function
 */
export function useReorderMenuCoursesConvex() {
  const reorderCourses = useMutation(api.menus.reorderMenuCourses);

  return {
    mutate: reorderCourses,
    mutateAsync: reorderCourses,
  };
}

/**
 * Add an item to a course using Convex.
 *
 * @returns Convex mutation function
 */
export function useAddItemToCourseConvex() {
  const addItem = useMutation(api.menus.addItemToCourse);

  return {
    mutate: addItem,
    mutateAsync: addItem,
  };
}

/**
 * Remove an item from a course using Convex.
 *
 * @returns Convex mutation function
 */
export function useRemoveItemFromCourseConvex() {
  const removeItem = useMutation(api.menus.removeItemFromCourse);

  return {
    mutate: removeItem,
    mutateAsync: removeItem,
  };
}

/**
 * Reorder items within a course using Convex.
 *
 * @returns Convex mutation function
 */
export function useReorderCourseItemsConvex() {
  const reorderItems = useMutation(api.menus.reorderCourseItems);

  return {
    mutate: reorderItems,
    mutateAsync: reorderItems,
  };
}

// =============================================================================
// CONVEX ITEM OPTIONS HOOKS (preferred - use these for new code)
// =============================================================================

/**
 * Get all option groups for an item using Convex.
 *
 * This is the preferred hook for fetching item option groups. It:
 * - Uses Convex's reactive queries (automatically updates when data changes)
 * - Returns option groups with nested options and translations
 *
 * @param itemId - The item ID
 * @returns Object with optionGroups, loading state
 */
export function useItemOptionGroupsConvex(
  itemId: string,
  options?: { includeUnavailable?: boolean }
) {
  const queryArgs = useMemo(
    () =>
      itemId
        ? {
            itemId: itemId as Id<"items">,
            includeUnavailable: options?.includeUnavailable,
          }
        : "skip",
    [itemId, options?.includeUnavailable]
  );
  const data = useQuery(
    api.items.getOptionGroups,
    queryArgs
  );
  const isSubscribed = queryArgs !== "skip";
  const isLoading = data === undefined && !!itemId;

  useTrackConvexQueryDiagnostics({
    scope: "register",
    queryName: "items.getOptionGroups",
    args: queryArgs,
    data,
    isLoading,
    isSubscribed,
  });

  return {
    optionGroups: data ?? EMPTY_OPTION_GROUPS,
    isLoading,
    error: null,
    refetch: () => {}, // Convex queries are reactive
  };
}

/**
 * Get an option group with translations using Convex.
 *
 * @param optionGroupId - The option group ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Object with option group and translations
 */
export function useOptionGroupWithTranslationsConvex(
  optionGroupId: string,
  restaurantId: string
) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.items.getOptionGroupWithTranslations,
    isAuthenticated && optionGroupId && restaurantId
      ? {
          optionGroupId: optionGroupId as Id<"item_option_groups">,
          restaurantId: restaurantId as Id<"restaurants">,
        }
      : "skip"
  );

  return {
    optionGroup: data ?? null,
    isLoading: data === undefined && !!optionGroupId,
    error: null,
  };
}

/**
 * Get an option with translations using Convex.
 *
 * @param optionId - The option ID
 * @param restaurantId - The restaurant ID (for access control)
 * @returns Object with option and translations
 */
export function useOptionWithTranslationsConvex(
  optionId: string,
  restaurantId: string
) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.items.getOptionWithTranslations,
    isAuthenticated && optionId && restaurantId
      ? {
          optionId: optionId as Id<"item_options">,
          restaurantId: restaurantId as Id<"restaurants">,
        }
      : "skip"
  );

  return {
    option: data ?? null,
    isLoading: data === undefined && !!optionId,
    error: null,
  };
}

/**
 * Create a new option group using Convex.
 *
 * @returns Convex mutation function
 */
export function useCreateOptionGroupConvex() {
  const createOptionGroup = useMutation(api.items.createOptionGroup);

  return {
    mutate: createOptionGroup,
    mutateAsync: createOptionGroup,
    isPending: false,
    isLoading: false,
  };
}

/**
 * Update an option group using Convex.
 *
 * @returns Convex mutation function
 */
export function useUpdateOptionGroupConvex() {
  const updateOptionGroup = useMutation(api.items.updateOptionGroup);

  return {
    mutate: updateOptionGroup,
    mutateAsync: updateOptionGroup,
  };
}

/**
 * Delete an option group using Convex.
 *
 * @returns Convex mutation function
 */
export function useDeleteOptionGroupConvex() {
  const deleteOptionGroup = useMutation(api.items.deleteOptionGroup);

  return {
    mutate: deleteOptionGroup,
    mutateAsync: deleteOptionGroup,
  };
}

/**
 * Reorder option groups within an item using Convex.
 *
 * @returns Convex mutation function
 */
export function useReorderOptionGroupsConvex() {
  const reorderOptionGroups = useMutation(api.items.reorderOptionGroups);

  return {
    mutate: reorderOptionGroups,
    mutateAsync: reorderOptionGroups,
  };
}

/**
 * Create a new option using Convex.
 *
 * @returns Convex mutation function
 */
export function useCreateOptionConvex() {
  const createOption = useMutation(api.items.createOption);

  return {
    mutate: createOption,
    mutateAsync: createOption,
    isPending: false,
    isLoading: false,
  };
}

/**
 * Update an option using Convex.
 *
 * @returns Convex mutation function
 */
export function useUpdateOptionConvex() {
  const updateOption = useMutation(api.items.updateOption);

  return {
    mutate: updateOption,
    mutateAsync: updateOption,
  };
}

/**
 * Delete an option using Convex.
 *
 * @returns Convex mutation function
 */
export function useDeleteOptionConvex() {
  const deleteOption = useMutation(api.items.deleteOption);

  return {
    mutate: deleteOption,
    mutateAsync: deleteOption,
  };
}

/**
 * Reorder options within a group using Convex.
 *
 * @returns Convex mutation function
 */
export function useReorderOptionsConvex() {
  const reorderOptions = useMutation(api.items.reorderOptions);

  return {
    mutate: reorderOptions,
    mutateAsync: reorderOptions,
  };
}

/**
 * Batch update option group translations using Convex.
 *
 * @returns Convex mutation function
 */
export function useBatchUpdateOptionGroupTranslationsConvex() {
  const batchUpdate = useMutation(api.items.batchUpdateOptionGroupTranslations);

  return {
    mutate: batchUpdate,
    mutateAsync: batchUpdate,
  };
}

/**
 * Batch update option translations using Convex.
 *
 * @returns Convex mutation function
 */
export function useBatchUpdateOptionTranslationsConvex() {
  const batchUpdate = useMutation(api.items.batchUpdateOptionTranslations);

  return {
    mutate: batchUpdate,
    mutateAsync: batchUpdate,
  };
}

// =============================================================================
// WILDCARD ITEM HOOKS
// =============================================================================

/**
 * Get the wildcard item for a restaurant using Convex.
 */
export function useWildcardItemConvex(restaurantId: string) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && restaurantId
        ? { restaurantId: restaurantId as Id<"restaurants"> }
        : "skip",
    [isAuthenticated, restaurantId]
  );

  const data = useQuery(
    api.menus.getWildcardItem,
    queryArgs
  );
  const isSubscribed = queryArgs !== "skip";
  const isLoading = data === undefined;

  useTrackConvexQueryDiagnostics({
    scope: "register",
    queryName: "menus.getWildcardItem",
    args: queryArgs,
    data,
    isLoading,
    isSubscribed,
  });

  return {
    wildcardItem: data ?? null,
    isLoading,
  };
}

/**
 * Ensure a wildcard item exists for a restaurant using Convex.
 */
export function useEnsureWildcardItemConvex() {
  const ensureWildcardItem = useMutation(api.menus.ensureWildcardItem);

  return {
    mutate: ensureWildcardItem,
    mutateAsync: ensureWildcardItem,
  };
}

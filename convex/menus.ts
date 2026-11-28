/**
 * Convex Menu Queries and Mutations
 *
 * Split into focused handler modules to keep this entrypoint manageable.
 */

import {
  getCompleteMenu as getCompleteMenuQuery,
  getCategoriesAndItems as getCategoriesAndItemsQuery,
  getRegisterMenus as getRegisterMenusQuery,
  getStructuredMenus as getStructuredMenusQuery,
  getCategoryWithTranslations as getCategoryWithTranslationsQuery,
  getItemWithTranslations as getItemWithTranslationsQuery,
  getStructuredMenuWithTranslations as getStructuredMenuWithTranslationsQuery,
  getMenuCourseWithTranslations as getMenuCourseWithTranslationsQuery,
} from "./lib/menuQueryHandlers";
import {
  createCategory as createCategoryMutation,
  updateCategory as updateCategoryMutation,
  deleteCategory as deleteCategoryMutation,
  reorderCategories as reorderCategoriesMutation,
} from "./lib/menuCategoryMutationHandlers";
import {
  createItem as createItemMutation,
  updateItem as updateItemMutation,
  deleteItem as deleteItemMutation,
  reorderItems as reorderItemsMutation,
  duplicateItemWithOptions as duplicateItemWithOptionsMutation,
} from "./lib/menuItemMutationHandlers";
import {
  createStructuredMenu as createStructuredMenuMutation,
  updateStructuredMenu as updateStructuredMenuMutation,
  deleteStructuredMenu as deleteStructuredMenuMutation,
  reorderStructuredMenus as reorderStructuredMenusMutation,
  duplicateStructuredMenuWithCourses as duplicateStructuredMenuWithCoursesMutation,
} from "./lib/menuStructuredMenuMutationHandlers";
import {
  createMenuCourse as createMenuCourseMutation,
  updateMenuCourse as updateMenuCourseMutation,
  deleteMenuCourse as deleteMenuCourseMutation,
  reorderMenuCourses as reorderMenuCoursesMutation,
  addItemToCourse as addItemToCourseMutation,
  removeItemFromCourse as removeItemFromCourseMutation,
  reorderCourseItems as reorderCourseItemsMutation,
} from "./lib/menuCourseMutationHandlers";
import {
  createCategoryTranslation as createCategoryTranslationMutation,
  updateCategoryTranslation as updateCategoryTranslationMutation,
  deleteCategoryTranslation as deleteCategoryTranslationMutation,
  batchUpdateCategoryTranslations as batchUpdateCategoryTranslationsMutation,
  createItemTranslation as createItemTranslationMutation,
  updateItemTranslation as updateItemTranslationMutation,
  deleteItemTranslation as deleteItemTranslationMutation,
  batchUpdateItemTranslations as batchUpdateItemTranslationsMutation,
  createStructuredMenuTranslation as createStructuredMenuTranslationMutation,
  updateStructuredMenuTranslation as updateStructuredMenuTranslationMutation,
  deleteStructuredMenuTranslation as deleteStructuredMenuTranslationMutation,
  batchUpdateStructuredMenuTranslations as batchUpdateStructuredMenuTranslationsMutation,
  createMenuCourseTranslation as createMenuCourseTranslationMutation,
  updateMenuCourseTranslation as updateMenuCourseTranslationMutation,
  deleteMenuCourseTranslation as deleteMenuCourseTranslationMutation,
  batchUpdateMenuCourseTranslations as batchUpdateMenuCourseTranslationsMutation,
} from "./lib/menuTranslationMutationHandlers";
import {
  ensureWildcardItem as ensureWildcardItemMutation,
  getWildcardItem as getWildcardItemQuery,
} from "./lib/menuWildcardHandlers";

export const getCompleteMenu = getCompleteMenuQuery;
export const getCategoriesAndItems = getCategoriesAndItemsQuery;
export const getRegisterMenus = getRegisterMenusQuery;
export const getStructuredMenus = getStructuredMenusQuery;
export const getCategoryWithTranslations = getCategoryWithTranslationsQuery;
export const getItemWithTranslations = getItemWithTranslationsQuery;
export const getStructuredMenuWithTranslations = getStructuredMenuWithTranslationsQuery;
export const getMenuCourseWithTranslations = getMenuCourseWithTranslationsQuery;

export const createCategory = createCategoryMutation;
export const updateCategory = updateCategoryMutation;
export const deleteCategory = deleteCategoryMutation;
export const reorderCategories = reorderCategoriesMutation;
export const createItem = createItemMutation;
export const updateItem = updateItemMutation;
export const deleteItem = deleteItemMutation;
export const reorderItems = reorderItemsMutation;
export const duplicateItemWithOptions = duplicateItemWithOptionsMutation;

export const createStructuredMenu = createStructuredMenuMutation;
export const updateStructuredMenu = updateStructuredMenuMutation;
export const deleteStructuredMenu = deleteStructuredMenuMutation;
export const reorderStructuredMenus = reorderStructuredMenusMutation;
export const duplicateStructuredMenuWithCourses = duplicateStructuredMenuWithCoursesMutation;

export const createMenuCourse = createMenuCourseMutation;
export const updateMenuCourse = updateMenuCourseMutation;
export const deleteMenuCourse = deleteMenuCourseMutation;
export const reorderMenuCourses = reorderMenuCoursesMutation;
export const addItemToCourse = addItemToCourseMutation;
export const removeItemFromCourse = removeItemFromCourseMutation;
export const reorderCourseItems = reorderCourseItemsMutation;

export const createCategoryTranslation = createCategoryTranslationMutation;
export const updateCategoryTranslation = updateCategoryTranslationMutation;
export const deleteCategoryTranslation = deleteCategoryTranslationMutation;
export const batchUpdateCategoryTranslations = batchUpdateCategoryTranslationsMutation;
export const createItemTranslation = createItemTranslationMutation;
export const updateItemTranslation = updateItemTranslationMutation;
export const deleteItemTranslation = deleteItemTranslationMutation;
export const batchUpdateItemTranslations = batchUpdateItemTranslationsMutation;
export const createStructuredMenuTranslation = createStructuredMenuTranslationMutation;
export const updateStructuredMenuTranslation = updateStructuredMenuTranslationMutation;
export const deleteStructuredMenuTranslation = deleteStructuredMenuTranslationMutation;
export const batchUpdateStructuredMenuTranslations = batchUpdateStructuredMenuTranslationsMutation;
export const createMenuCourseTranslation = createMenuCourseTranslationMutation;
export const updateMenuCourseTranslation = updateMenuCourseTranslationMutation;
export const deleteMenuCourseTranslation = deleteMenuCourseTranslationMutation;
export const batchUpdateMenuCourseTranslations = batchUpdateMenuCourseTranslationsMutation;

export const ensureWildcardItem = ensureWildcardItemMutation;
export const getWildcardItem = getWildcardItemQuery;

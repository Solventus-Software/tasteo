/**
 * Menu Form Types
 *
 * For document types, use Convex's generated types directly:
 * - Doc<"categories">, Doc<"items">, etc. from @/convex/_generated/dataModel
 * - FunctionReturnType<typeof api.query> for query return types
 *
 * These form interfaces are for frontend form handling only (camelCase fields).
 */

// Re-export document types from pos/types for backward compatibility
export type {
  MenuItem,
  Category,
  ItemOption,
  ItemOptionGroup,
  StructuredMenu,
  MenuCourse,
} from "@/components/pos/types";

// =============================================================================
// Form Data Types (frontend form handling - camelCase)
// =============================================================================

export interface CategoryFormData {
  name: string;
  description?: string;
  imageUrl?: string;
  sortOrder?: number;
  /** @deprecated Use preparationZoneId instead */
  preparationType?: "bar" | "kitchen";
  /** Reference to the preparation zone - replaces preparationType */
  preparationZoneId?: string;
  /** Parent category ID for subcategories (undefined = top-level) */
  parentCategoryId?: string;
  isActive: boolean;
  translations?: TranslationFormData[];
}

export interface ItemFormData {
  name: string;
  description?: string;
  price: number;
  categoryId: string;
  imageUrl?: string;
  preparationTime?: number;
  isAvailable?: boolean;
  isPopular?: boolean;
  isMenuOnly?: boolean;
  allergens: string[];
  dietaryRestrictions: string[];
  calories?: number;
  translations?: TranslationFormData[];
}

export interface StructuredMenuFormData {
  name: string;
  description?: string;
  price: number;
  imageUrl?: string;
  kind: "fixed" | "selection";
  isActive: boolean;
  translations?: TranslationFormData[];
}

export interface MenuCourseFormData {
  name: string;
  description?: string;
  courseType: string;
  isRequired?: boolean;
  minSelections?: number;
  maxSelections?: number;
  translations?: TranslationFormData[];
}

export interface TranslationFormData {
  language_code: string;
  name: string;
  description?: string;
}

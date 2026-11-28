/**
 * Public types for API responses
 *
 * These types match the exact structure returned by Convex public queries.
 * Use these throughout the public-facing components for type safety.
 */

import { Id } from "@/convex/_generated/dataModel";

// Public restaurant type for API responses
export type PublicRestaurant = {
  id: Id<"restaurants">;
  name: string;
  slug: string;
  description: string;
  address: string;
  phone: string;
  logo_url: string;
  cover_image_url?: string;
  can_order: boolean;
  can_pay_cash: boolean;
  can_pay_card: boolean;
  can_pay_table: boolean;
  supported_languages: string[];
};

// Public menu item type - matches getMenu query output
export type PublicMenuItem = {
  id: Id<"items">;
  name: string;
  description: string | undefined;
  price: number;
  image_url: string | undefined;
  sort_order: number | null;
  is_available: boolean;
  is_popular: boolean | undefined;
  is_menu_only: boolean | undefined;
  preparation_time: number | undefined;
  allergens: string[];
  dietary_restrictions: string[];
  restaurant_id: Id<"restaurants">;
  category_id: Id<"categories">;
};

// Public category type - matches getMenu query output
export type PublicCategory = {
  id: Id<"categories">;
  name: string;
  description: string | undefined;
  is_active: boolean;
  sort_order: number;
  restaurant_id: Id<"restaurants">;
  items: PublicMenuItem[];
};

// Item option for public queries
export type PublicItemOption = {
  id: Id<"item_options">;
  name: string;
  price_adjustment: number;
  sort_order: number;
  is_available: boolean;
};

// Item option group for public queries
export type PublicItemOptionGroup = {
  id: Id<"item_option_groups">;
  name: string;
  description: string | undefined;
  min_selections: number;
  max_selections: number;
  is_active: boolean;
  sort_order: number;
  options: PublicItemOption[];
};

// Structured menu course item
export type PublicMenuCourseItem = {
  id: Id<"menu_course_items">;
  sort_order: number | undefined;
  item: {
    id: Id<"items">;
    name: string;
    description: string | undefined;
    price: number;
    image_url: string | undefined;
    is_available: boolean;
    is_popular: boolean | undefined;
    allergens: string[];
    dietary_restrictions: string[];
    category: {
      id: Id<"categories">;
      name: string;
      description: string | undefined;
    } | null;
  };
};

// Structured menu course
export type PublicMenuCourse = {
  id: Id<"menu_courses">;
  name: string;
  description: string | undefined;
  course_type: string;
  course_order: number;
  is_required: boolean | undefined;
  min_selections: number | undefined;
  max_selections: number | undefined;
  menu_course_items: PublicMenuCourseItem[];
};

// Structured menu (fixed-price menu)
export type PublicStructuredMenu = {
  id: Id<"structured_menus">;
  name: string;
  description: string | undefined;
  price: number;
  kind: "fixed" | "selection";
  is_active: boolean;
  sort_order: number;
  menu_courses: PublicMenuCourse[];
};

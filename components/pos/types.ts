import { Doc, Id } from "@/convex/_generated/dataModel"

// =============================================================================
// Convex Document Types with Nested Relationships
// =============================================================================
// These types extend Convex Doc<> types with nested relationships populated
// by queries. Use Doc<"table_name"> directly when you only need the base fields.

/**
 * MenuItem with optional nested option groups and options
 * Base: Doc<"items">
 */
type MenuItem = Doc<"items"> & {
  option_groups?: (Doc<"item_option_groups"> & {
    options?: Doc<"item_options">[];
  })[];
};

/**
 * Category with optional nested items and subcategories
 * Base: Doc<"categories">
 */
type Category = Doc<"categories"> & {
  items?: MenuItem[];
  subcategories?: Category[];
};

/**
 * ItemOption - direct Doc type
 * Base: Doc<"item_options">
 */
type ItemOption = Doc<"item_options">;

/**
 * ItemOptionGroup with optional nested options
 * Base: Doc<"item_option_groups">
 */
type ItemOptionGroup = Doc<"item_option_groups"> & {
  options?: ItemOption[];
};

/**
 * MenuCourseItem - junction record with nested item
 * Base: Doc<"menu_course_items">
 */
type MenuCourseItem = Doc<"menu_course_items"> & {
  item: MenuItem;
};

/**
 * MenuCourse with optional nested items
 * Base: Doc<"menu_courses">
 */
type MenuCourse = Doc<"menu_courses"> & {
  items?: Doc<"items">[];
  menu_course_items?: MenuCourseItem[];
};

/**
 * StructuredMenu with optional nested courses
 * Base: Doc<"structured_menus">
 */
type StructuredMenu = Doc<"structured_menus"> & {
  courses?: MenuCourse[];
  menu_courses?: MenuCourse[];
};

// =============================================================================
// Zone Preparation Status
// =============================================================================

export interface ZoneStatus {
  zone_id: string;
  preparing: boolean;
  ready: boolean;
}

// =============================================================================
// Order System Types - Pure Convex with nested relationships
// =============================================================================

/**
 * Nested table info included in order queries
 */
interface OrderTable {
  _id: Id<"restaurant_tables">;
  table_number: string;
  section_id?: Id<"restaurant_sections">;
}

/**
 * RestaurantTable - base Doc with POS-specific computed fields
 * Base: Doc<"restaurant_tables">
 */
export type RestaurantTable = Doc<"restaurant_tables">;

/**
 * Order with all nested relationships populated
 * Base: Doc<"orders">
 */
export interface Order {
  _id: Id<"orders">;
  restaurant_id: Id<"restaurants">;
  table_id?: Id<"restaurant_tables"> | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  customer_email?: string | null;
  status: "pending" | "accepted" | "preparing" | "ready" | "delivered" | "cancelled" | "completed";
  order_type: "dine_in" | "takeaway" | "delivery";
  subtotal: number;
  tax_amount: number;
  service_fee: number;
  discount_amount: number;
  total_amount: number;
  payment_status: "pending" | "paid" | "refunded" | "cancelled";
  payment_method?: "cash" | "card" | "digital" | null;
  notes?: string | null;
  estimated_ready_at?: number | null;
  completed_at?: number | null;
  created_by?: Id<"users"> | null;
  created_at: number;
  updated_at: number;
  user_id?: string | null;
  session_id?: Id<"table_sessions"> | null;
  device_fingerprint_hash?: string | null;
  stripe_payment_intent_id?: string | null;
  cart_snapshot?: Record<string, unknown>;
  order_source?: string;
  code?: string;
  bar_preparing?: boolean;
  kitchen_preparing?: boolean;
  bar_ready?: boolean;
  kitchen_ready?: boolean;
  zone_statuses?: ZoneStatus[];
  // Nested relationships
  order_items?: OrderItem[];
  order_structured_menus?: OrderStructuredMenu[];
  table?: OrderTable | null;
  table_session_id?: Id<"table_sessions">;
}

/**
 * LightweightOrder - minimal fields for list views
 * Used for performance-optimized queries
 */
export interface LightweightOrder {
  _id: Id<"orders">;
  status: "pending" | "accepted" | "preparing" | "ready" | "delivered" | "cancelled" | "completed";
  payment_status: "pending" | "paid" | "refunded" | "cancelled";
  total_amount: number;
  discount_amount?: number;
  table_id?: Id<"restaurant_tables"> | null;
  order_type: "dine_in" | "takeaway" | "delivery";
  created_at: number;
  code?: string;
  bar_preparing?: boolean;
  kitchen_preparing?: boolean;
  bar_ready?: boolean;
  kitchen_ready?: boolean;
  zone_statuses?: ZoneStatus[];
  item_count?: number;
  paid_amount?: number;
  has_partial_payments?: boolean;
  table?: OrderTable | OrderTable[] | null;
}

/**
 * OrderItem with nested menu item and options
 * Base: Doc<"order_items">
 */
export interface OrderItem {
  _id: Id<"order_items">;
  order_id: Id<"orders">;
  menu_item_id: Id<"items">;
  quantity: number;
  unit_price: number;
  total_price: number;
  special_instructions?: string | null;
  created_at: number;
  updated_at: number;
  // Item-level payment tracking (for partial payments)
  payment_status?: "pending" | "paid";
  paid_quantity?: number;
  internal_consumption_quantity?: number;
  paid_at?: number;
  payment_method?: "cash" | "card" | "digital";
  partial_payment_id?: string;
  // Nested relationships
  menu_item?: MenuItem;
  order_item_options?: OrderItemOption[];
}

/**
 * OrderItemOption with nested option and option group
 * Base: Doc<"order_item_options">
 */
export interface OrderItemOption {
  _id: Id<"order_item_options">;
  order_item_id: Id<"order_items">;
  option_id: Id<"item_options">;
  quantity: number;
  price_adjustment: number;
  created_at: number;
  updated_at: number;
  // Nested relationships
  option?: ItemOption & {
    option_group?: ItemOptionGroup | null;
  };
}

/**
 * OrderStructuredMenu with nested menu and selections
 * Base: Doc<"order_structured_menus">
 */
export interface OrderStructuredMenu {
  _id: Id<"order_structured_menus">;
  order_id: Id<"orders">;
  structured_menu_id: Id<"structured_menus">;
  quantity: number;
  unit_price: number;
  total_price: number;
  special_instructions?: string | null;
  created_at: number;
  updated_at: number;
  // Nested relationships
  structured_menu?: StructuredMenu | null;
  order_structured_menu_selections?: OrderStructuredMenuSelection[];
}

/**
 * OrderStructuredMenuSelection with nested course and order item
 * Base: Doc<"order_structured_menu_selections">
 */
export interface OrderStructuredMenuSelection {
  _id: Id<"order_structured_menu_selections">;
  order_structured_menu_id: Id<"order_structured_menus">;
  course_id: Id<"menu_courses">;
  order_item_id: Id<"order_items">;
  created_at: number;
  updated_at: number;
  // Nested relationships
  course?: MenuCourse | null;
  order_item?: OrderItem | null;
}

// =============================================================================
// POS-Specific Interfaces (UI state, not database records)
// =============================================================================

/**
 * POSTable - RestaurantTable with computed POS fields
 * Used in POS view to track table state with current orders
 */
export interface POSTable extends RestaurantTable {
  currentOrders: Order[];
  totalUnpaid: number;
}

/**
 * CartItem - item in the POS cart before being submitted as an order
 */
export interface CartItem {
  menuItem: MenuItem;
  quantity: number;
  selectedOptions: { [optionGroupId: string]: string[] };
  totalPrice: number;
  notes?: string;
}

/**
 * CartStructuredMenu - structured menu in cart with course selections
 */
export interface CartStructuredMenu {
  structuredMenu: StructuredMenu;
  quantity: number;
  courseSelections: {
    courseId: string;
    course: MenuCourse;
    selectedItems: {
      menuItem: MenuItem;
      selectedOptions: { [optionGroupId: string]: string[] };
    }[];
  }[];
  totalPrice: number;
  notes?: string;
}

/**
 * POSState - complete POS application state
 */
export interface POSState {
  tables: POSTable[];
  menuItems: MenuItem[];
  categories: Category[];
  structuredMenus: StructuredMenu[];
  selectedTable: POSTable | null;
  selectedOrder: Order | null;
  cart: CartItem[];
  cartStructuredMenus: CartStructuredMenu[];
}

// =============================================================================
// Type Exports
// =============================================================================
export type { MenuItem, Category, ItemOption, ItemOptionGroup, StructuredMenu, MenuCourse, MenuCourseItem };

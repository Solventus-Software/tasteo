/* eslint-disable @typescript-eslint/no-unused-vars */
import { defineTable } from "convex/server";
import { v } from "convex/values";
import * as validators from "./schemaValidators";

const {
  notificationPreferencesValidator,
  staffPermissionsValidator,
  staffRoleValidator,
  platformRoleValidator,
  themePreferenceValidator,
  languagePreferenceValidator,
  languageCodeValidator,
  preparationTypeValidator,
  nutritionalInfoValidator,
  orderTypeValidator,
  orderStatusValidator,
  paymentStatusValidator,
  paymentMethodValidator,
  tableSessionBillModeValidator,
  itemPaymentStatusValidator,
} = validators;

export const schemaTablesPart1 = {
  users: defineTable({
    // Authentication
    clerk_id: v.string(),

    // Profile information
    email: v.string(),
    first_name: v.string(),
    last_name: v.string(),
    avatar_url: v.optional(v.string()),
    phone: v.optional(v.string()),
    role: v.string(),
    platform_role: v.optional(platformRoleValidator),
    is_active: v.boolean(),
    archived_at: v.optional(v.number()),
    archived_by: v.optional(v.id("users")),
    archive_reason: v.optional(v.string()),

    // Preferences
    theme_preference: v.optional(themePreferenceValidator),
    language_preference: v.optional(languagePreferenceValidator),
    timezone_preference: v.optional(v.string()),
    currency_preference: v.optional(v.string()),
    notification_preferences: v.optional(notificationPreferencesValidator),

    // Timestamps
    created_at: v.number(), // Unix timestamp in milliseconds
    updated_at: v.number(),
  })
    .index("by_clerk_id", ["clerk_id"])
    .index("by_email", ["email"]),

  /**
   * Restaurants table - stores restaurant configuration and settings
   *
   * Primary lookup: slug (for public URLs), owner_id (for owner queries)
   * Contains general info, location, payment settings, and internationalization config
   */
  restaurants: defineTable({
    // Ownership
    owner_id: v.id("users"),

    // Stripe integration
    stripe_customer_id: v.optional(v.string()),
    stripe_subscription_id: v.optional(v.string()),

    // Stripe Connect (for payment processing)
    stripe_connect_account_id: v.optional(v.string()),
    stripe_connect_country: v.optional(v.string()),
    stripe_connect_default_currency: v.optional(v.string()),
    stripe_connect_onboarding_complete: v.optional(v.boolean()),
    stripe_connect_charges_enabled: v.optional(v.boolean()),
    stripe_connect_payouts_enabled: v.optional(v.boolean()),
    stripe_connect_details_submitted: v.optional(v.boolean()),
    stripe_connect_requirements_currently_due: v.optional(v.array(v.string())),
    stripe_connect_requirements_eventually_due: v.optional(v.array(v.string())),
    stripe_connect_updated_at: v.optional(v.number()),

    // Basic information
    name: v.string(),
    slug: v.string(),
    description: v.optional(v.string()),

    // Location
    address: v.optional(v.string()),
    city: v.optional(v.string()),
    province: v.optional(v.string()),
    postal_code: v.optional(v.string()),
    country: v.optional(v.string()),

    // Contact
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    website: v.optional(v.string()),

    // External links
    google_place_id: v.optional(v.string()), // Google Place ID for review button (e.g., "ChIJ...")

    // Branding
    logo_url: v.optional(v.string()),
    cover_image_url: v.optional(v.string()),
    brand_color: v.optional(v.string()), // "#rrggbb" as picked; the menu refines it (lib/brand/palette.ts)

    // Configuration
    timezone: v.string(), // Default: 'Europe/Madrid'
    currency: v.string(), // Default: 'EUR'
    tax_rate: v.number(), // Default: 0
    service_fee: v.number(), // Default: 0
    table_session_bill_mode: v.optional(tableSessionBillModeValidator),
    auto_send_orders_without_confirmation: v.optional(v.boolean()),
    db_transaction_logging_enabled: v.optional(v.boolean()),

    // Fiscal data for invoicing (Spanish invoices)
    nif: v.optional(v.string()), // Spanish tax ID (NIF/CIF)
    legal_name: v.optional(v.string()), // Official business name for invoices
    fiscal_address: v.optional(v.string()), // Fiscal address (may differ from location)
    fiscal_city: v.optional(v.string()),
    fiscal_postal_code: v.optional(v.string()),
    fiscal_province: v.optional(v.string()),
    invoicing_enabled: v.optional(v.boolean()), // Flag to activate invoicing system
    business_day_start_hour: v.optional(v.number()), // 0-12, local time; sales before it belong to the previous day
    default_vat_rate: v.optional(v.number()), // Default VAT rate (e.g., 10 for hospitality in Spain)

    // Inventory settings (feature flags for inventory system)
    inventory_enabled: v.optional(v.boolean()), // Flag to activate inventory tracking for this restaurant
    inventory_auto_deduct: v.optional(v.boolean()), // Automatically deduct stock when orders are placed
    inventory_low_stock_alerts: v.optional(v.boolean()), // Enable low stock alert notifications
    inventory_auto_86: v.optional(v.boolean()), // Auto-disable items when ingredient stock depletes

    // Order flow settings
    skip_delivered_step: v.optional(v.boolean()), // Skip "delivered" step in register (ready → completed/payment)

    // Status
    is_active: v.boolean(), // Default: true
    archived_at: v.optional(v.number()),
    archived_by: v.optional(v.id("users")),
    archive_reason: v.optional(v.string()),

    // Access projection written by the Tenancy service from the subscription
    // state (spec 5.7): allowed | grace (past_due, 7 days) | blocked. Absent
    // means never subscribed; the client onboarding guard handles that case.
    access_state: v.optional(v.union(v.literal("allowed"), v.literal("grace"), v.literal("blocked"))),
    access_state_reason: v.optional(v.string()), // the subscription status behind the state
    access_grace_until: v.optional(v.number()),
    access_state_changed_at: v.optional(v.number()),

    // Early access granted by a platform admin: every feature without a
    // subscription, whatever FREE_TIER says (convex/lib/featureGates.ts).
    early_access_granted_at: v.optional(v.number()),
    early_access_granted_by: v.optional(v.id("users")),

    // Suspension bookkeeping (spec 5.8): which memberships suspension turned
    // off, so reactivation restores only those.
    suspended_at: v.optional(v.number()),
    suspension_reason: v.optional(v.string()),
    suspended_membership_ids: v.optional(v.array(v.id("restaurant_staff"))),

    // Onboarding
    onboarding_complete: v.optional(v.boolean()), // Flag set true when all action cards completed

    // Ordering capabilities
    can_order: v.boolean(), // Default: false
    can_pay_cash: v.boolean(),
    can_pay_card: v.boolean(),
    can_pay_table: v.boolean(),

    // Internationalization
    supported_languages: v.array(v.string()),
    default_language: v.string(),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_owner_id", ["owner_id"])
    .index("by_slug", ["slug"])
    .index("by_stripe_customer_id", ["stripe_customer_id"])
    .index("by_stripe_connect_account_id", ["stripe_connect_account_id"]),

  /**
   * Restaurant Staff table - links users to restaurants with roles and permissions
   *
   * This is the core multi-tenancy table. All data access should be gated
   * by checking if the user has an active staff record for the restaurant.
   *
   * Primary lookups: user_id (to find user's restaurants), restaurant_id (to find staff)
   */
  restaurant_staff: defineTable({
    // Foreign keys
    user_id: v.id("users"),
    restaurant_id: v.id("restaurants"),

    // Role and permissions
    role: staffRoleValidator,
    permissions: staffPermissionsValidator,

    // Status
    is_active: v.boolean(),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_user_id", ["user_id"])
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_user_and_restaurant", ["user_id", "restaurant_id"]),

  // ===========================================================================
  // Menu System Tables
  // ===========================================================================

  /**
   * Categories table - organizes menu items into groups
   *
   * Primary lookups: restaurant_id (to list all categories for a restaurant)
   * Supports ordering via sort_order field
   */
  categories: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),
    parent_category_id: v.optional(v.id("categories")), // Self-referencing: subcategory → parent category (one level deep)

    // Basic information
    name: v.string(),
    description: v.optional(v.string()),
    image_url: v.optional(v.string()),

    // Ordering and organization
    sort_order: v.number(),
    preparation_type: v.optional(preparationTypeValidator), // DEPRECATED: Use preparation_zone_id instead
    preparation_zone_id: v.optional(v.id("preparation_zones")), // Reference to dynamic preparation zone

    // Status
    is_active: v.boolean(),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_sort", ["restaurant_id", "sort_order"])
    .index("by_parent_category", ["parent_category_id"])
    .index("by_restaurant_and_parent", ["restaurant_id", "parent_category_id"]),

  /**
   * Categories translations table - i18n support for category names/descriptions
   *
   * Primary lookups: category_id (to get all translations), category+language (specific translation)
   */
  categories_translations: defineTable({
    // Foreign keys
    category_id: v.id("categories"),

    // Translation data
    language_code: languageCodeValidator,
    name: v.string(),
    description: v.optional(v.string()),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_category_id", ["category_id"])
    .index("by_category_and_language", ["category_id", "language_code"]),

  /**
   * Items table - individual menu items
   *
   * Primary lookups: restaurant_id (all items), category_id (items in category)
   * Contains pricing, availability, dietary info, and preparation details
   */
  items: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),
    category_id: v.id("categories"),

    // Basic information
    name: v.string(),
    description: v.optional(v.string()),
    price: v.number(), // Stored in cents (e.g., 1250 = €12.50). Use eurosToCents() when saving, formatCurrency() when displaying.
    vat_rate: v.optional(v.number()), // VAT % for this item (10 food, 21 alcohol); falls back to restaurants.default_vat_rate
    image_url: v.optional(v.string()),

    // Ordering
    sort_order: v.number(),

    // Availability and status
    is_available: v.boolean(),
    auto_disabled_reason: v.optional(v.string()), // Reason if auto-disabled by inventory system (e.g., "Out of stock: Cheese")
    is_popular: v.boolean(),
    is_menu_only: v.boolean(), // Only available in structured menus

    // Classification
    item_type: v.optional(v.string()),

    // Dietary information (stored as JSON arrays)
    allergens: v.optional(v.array(v.string())),
    dietary_restrictions: v.optional(v.array(v.string())),
    nutritional_info: v.optional(nutritionalInfoValidator),

    // Preparation details
    preparation_time: v.optional(v.number()), // Minutes
    calories: v.optional(v.number()),
    spice_level: v.optional(v.number()), // 0-5 scale

    // Recipe and cost tracking (Phase 2 inventory system)
    has_recipe: v.optional(v.boolean()), // Whether this item has an associated recipe
    calculated_cost: v.optional(v.number()), // Calculated cost based on recipe ingredients (in cents)
    cost_margin: v.optional(v.number()), // Profit margin percentage: ((price - cost) / price) * 100

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_category_id", ["category_id"])
    .index("by_restaurant_and_category", ["restaurant_id", "category_id"]),

  /**
   * Items translations table - i18n support for item names/descriptions
   *
   * Primary lookups: item_id (all translations), item+language (specific translation)
   */
  items_translations: defineTable({
    // Foreign keys
    item_id: v.id("items"),

    // Translation data
    language_code: languageCodeValidator,
    name: v.string(),
    description: v.optional(v.string()),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_item_id", ["item_id"])
    .index("by_item_and_language", ["item_id", "language_code"]),

  /**
   * Item Option Groups table - groups of options for customizing items
   *
   * Examples: "Choose your size", "Extra toppings", "Cooking preference"
   * min_selections/max_selections control required vs optional choices
   *
   * PHASE 3 EXTENSION: Supports both item-level and category-level option groups.
   * - item_id: For item-specific option groups (original behavior)
   * - category_id: For category-level shared option groups
   * - restaurant_id: Required for category-level groups (denormalized for efficient queries)
   *
   * Category-level option groups allow defining shared options across all items
   * in a category (e.g., "Cooking Temperature" for all steaks). Items then
   * link to specific options via item_option_links table.
   *
   * MIGRATION PLAN for restaurant_id backfill (task-157):
   * 1. Deploy this schema with restaurant_id as OPTIONAL
   * 2. Run backfill migration: For each existing item_option_group:
   *    - Get item via item_id
   *    - Set restaurant_id = item.restaurant_id
   * 3. After backfill completes and verifies, update schema to make restaurant_id REQUIRED
   *    (This step would be a future schema update once all data is backfilled)
   *
   */
  item_option_groups: defineTable({
    // Foreign keys
    item_id: v.optional(v.id("items")), // For item-specific option groups (optional for category-level groups)
    category_id: v.optional(v.id("categories")), // For category-level shared option groups
    restaurant_id: v.optional(v.id("restaurants")), // Required for category-level groups; optional during backfill for existing item groups

    // Basic information
    name: v.string(),
    description: v.optional(v.string()),

    // Selection constraints
    min_selections: v.number(), // 0 = optional, >0 = required
    max_selections: v.number(), // 1 = single choice, >1 = multi-choice

    // Ordering
    sort_order: v.number(),

    // Status
    is_active: v.boolean(),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_item_id", ["item_id"])
    .index("by_item_and_sort", ["item_id", "sort_order"])
    .index("by_category_id", ["category_id"])
    .index("by_restaurant_id", ["restaurant_id"]),

  /**
   * Item Option Groups translations table - i18n support for option group names
   */
  item_option_groups_translations: defineTable({
    // Foreign keys
    option_group_id: v.id("item_option_groups"),

    // Translation data
    language_code: languageCodeValidator,
    name: v.string(),
    description: v.optional(v.string()),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_option_group_id", ["option_group_id"])
    .index("by_option_group_and_language", ["option_group_id", "language_code"]),

  /**
   * Item Options table - individual options within an option group
   *
   * Examples: "Small", "Medium", "Large" or "Cheese", "Bacon", "Mushrooms"
   * price_adjustment adds to or subtracts from base item price
   */
  item_options: defineTable({
    // Foreign keys
    option_group_id: v.id("item_option_groups"),

    // Basic information
    name: v.string(),
    description: v.optional(v.string()),

    // Pricing (in cents - multiply by 100 when saving, divide by 100 when displaying)
    price_adjustment: v.number(), // Added to base price in cents (can be negative)

    // Behavior
    is_default: v.boolean(), // Pre-selected when option group is shown
    is_available: v.boolean(),
    max_quantity: v.number(), // Max times this option can be selected (default: 1)

    // Ordering
    sort_order: v.number(),

    // Recipe tracking (Phase 4 inventory system)
    has_recipe: v.optional(v.boolean()), // Whether this option has an associated recipe in option_recipe_items
    calculated_cost: v.optional(v.number()), // Calculated cost from recipe in cents (sum of option_recipe_items costs)

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_option_group_id", ["option_group_id"])
    .index("by_option_group_and_sort", ["option_group_id", "sort_order"]),

  /**
   * Item Options translations table - i18n support for option names
   */
  item_options_translations: defineTable({
    // Foreign keys
    option_id: v.id("item_options"),

    // Translation data
    language_code: languageCodeValidator,
    name: v.string(),
    description: v.optional(v.string()),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_option_id", ["option_id"])
    .index("by_option_and_language", ["option_id", "language_code"]),

  /**
   * Item Option Links table - per-item control over category-level options
   *
   * When option groups are defined at the category level (shared across multiple items),
   * this table allows individual items to opt-in to specific options and optionally
   * override default values like price, default selection, or max quantity.
   *
   * This supports the "category-level options with per-item customization" pattern:
   * - Category defines shared option groups (e.g., "Cooking Temperature" with options)
   * - Each item in the category can link to specific options they support
   * - Items can override price_adjustment, is_default, or max_quantity per-item
   *
   * If a link exists, the option is available for that item with the
   * specified overrides (or original values if override is null).
   *
   * Primary lookups: item_id (all options for an item), item_option_id (all items using an option),
   * item+option (specific link/uniqueness check)
   */
  item_option_links: defineTable({
    // Foreign keys
    item_id: v.id("items"), // The item that is linking to a category-level option
    item_option_id: v.id("item_options"), // The category-level option being linked

    // Optional overrides - if not set, use the values from item_options table
    price_adjustment_override: v.optional(v.number()), // Override price in cents (can differ from option's default)
    is_default_override: v.optional(v.boolean()), // Override whether this option is pre-selected for this item
    max_quantity_override: v.optional(v.number()), // Override max times this option can be selected for this item
    sort_order_override: v.optional(v.number()), // Override display order within the group for this item

    // Timestamps
    created_at: v.number(), // Unix timestamp in milliseconds
  })
    .index("by_item_id", ["item_id"])
    .index("by_item_option_id", ["item_option_id"])
    .index("by_item_and_option", ["item_id", "item_option_id"]),

  // ===========================================================================
  // Structured Menus (Multi-Course Meals) Tables
  // ===========================================================================

  /**
   * Structured Menus table - multi-course meals or meal deals
   *
   * Examples: "Business Lunch", "Tasting Menu", "Weekend Brunch"
   * kind: "fixed" = all courses predetermined, "selection" = guest chooses from options
   */
  structured_menus: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),

    // Basic information
    name: v.string(),
    description: v.optional(v.string()),
    image_url: v.optional(v.string()),

    // Pricing (in cents - multiply by 100 when saving, divide by 100 when displaying)
    price: v.number(), // Total price for the full menu in cents (e.g., 1500 = €15.00). Use eurosToCents() when saving, formatCurrency() when displaying.

    // Type: fixed (predetermined) or selection (guest chooses)
    kind: v.union(v.literal("fixed"), v.literal("selection")),

    // Ordering and status
    sort_order: v.number(),
    is_active: v.boolean(),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_sort", ["restaurant_id", "sort_order"])
    .index("by_restaurant_and_active", ["restaurant_id", "is_active"]),

  /**
   * Structured Menus translations table - i18n support for menu names/descriptions
   */
  structured_menus_translations: defineTable({
    // Foreign keys
    structured_menu_id: v.id("structured_menus"),

    // Translation data
    language_code: languageCodeValidator,
    name: v.string(),
    description: v.optional(v.string()),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_structured_menu_id", ["structured_menu_id"])
    .index("by_structured_menu_and_language", [
      "structured_menu_id",
      "language_code",
    ]),

  /**
   * Menu Courses table - individual courses within a structured menu
   *
   * Examples: "Appetizer", "Main Course", "Dessert", "Beverage"
   * course_order determines display sequence
   * min_selections/max_selections control how many items guest can pick (for "selection" menus)
   */
  menu_courses: defineTable({
    // Foreign keys
    structured_menu_id: v.id("structured_menus"),

    // Basic information
    name: v.string(),
    description: v.optional(v.string()),

    // Course classification
    course_type: v.string(), // e.g., "appetizer", "main", "dessert", "beverage"
    course_order: v.number(), // Display order within the menu

    // Selection rules (for "selection" type menus)
    is_required: v.optional(v.boolean()), // Must guest select from this course?
    min_selections: v.optional(v.number()), // Minimum items to select (0 = optional)
    max_selections: v.optional(v.number()), // Maximum items to select

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_structured_menu_id", ["structured_menu_id"])
    .index("by_structured_menu_and_order", ["structured_menu_id", "course_order"]),

  /**
   * Menu Courses translations table - i18n support for course names/descriptions
   */
  menu_courses_translations: defineTable({
    // Foreign keys
    menu_course_id: v.id("menu_courses"),

    // Translation data
    language_code: languageCodeValidator,
    name: v.string(),
    description: v.optional(v.string()),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_menu_course_id", ["menu_course_id"])
    .index("by_menu_course_and_language", ["menu_course_id", "language_code"]),

  /**
   * Menu Course Items table - links items to courses
   *
   * This is a junction table connecting menu_courses to items
   * Allows the same item to appear in multiple courses/menus
   */
  menu_course_items: defineTable({
    // Foreign keys
    course_id: v.id("menu_courses"),
    item_id: v.id("items"),

    // Ordering within the course
    sort_order: v.optional(v.number()),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_course_id", ["course_id"])
    .index("by_course_and_sort", ["course_id", "sort_order"])
    .index("by_item_id", ["item_id"])
    .index("by_course_and_item", ["course_id", "item_id"]),

  // ===========================================================================
  // Order System Tables
  // ===========================================================================

  /**
   * Orders table - main order records
   *
   * Primary lookups: restaurant_id (all orders), status (active orders), created_at (date ranges)
   * Contains customer info, pricing, payment details, and status tracking
   */
  orders: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),
    table_id: v.optional(v.id("restaurant_tables")), // Defined in task-007
    table_session_id: v.optional(v.id("table_sessions")), // Defined in task-007

    // Customer information
    customer_name: v.optional(v.string()),
    customer_phone: v.optional(v.string()),
    customer_email: v.optional(v.string()),

    // Order type and status
    order_type: orderTypeValidator,
    status: orderStatusValidator,
    payment_status: paymentStatusValidator,
    payment_method: v.optional(paymentMethodValidator),
    cash_amount: v.optional(v.number()), // Amount paid in cash (cents) - for split payments
    card_amount: v.optional(v.number()), // Amount paid by card (cents) - for split payments

    // Pricing (all in cents/minor currency units for precision)
    subtotal: v.number(), // Sum of all items before tax/fees
    tax_amount: v.number(),
    service_fee: v.number(),
    discount_amount: v.number(),
    total_amount: v.number(), // Final amount: subtotal + tax + service_fee - discount

    // Stripe integration
    stripe_payment_intent_id: v.optional(v.string()),
    stripe_refund_id: v.optional(v.string()),

    // Order details
    code: v.optional(v.string()), // Short order code for display (e.g., "0042")
    notes: v.optional(v.string()),
    estimated_ready_at: v.optional(v.number()), // Unix timestamp

    // Zone preparation tracking (for split kitchen/bar workflows)
    bar_preparing: v.optional(v.boolean()), // DEPRECATED: Use zone_statuses
    kitchen_preparing: v.optional(v.boolean()), // DEPRECATED: Use zone_statuses
    bar_ready: v.optional(v.boolean()), // DEPRECATED: Use zone_statuses
    kitchen_ready: v.optional(v.boolean()), // DEPRECATED: Use zone_statuses

    // Dynamic zone preparation tracking (replaces bar/kitchen booleans)
    zone_statuses: v.optional(v.array(v.object({
      zone_id: v.id("preparation_zones"),
      preparing: v.boolean(),
      ready: v.boolean(),
    }))),

    // Audit fields
    idempotency_key: v.optional(v.string()), // Guest checkout retry key
    created_by: v.optional(v.id("users")), // Staff member who created the order
    updated_by: v.optional(v.id("users")), // Staff member who last updated

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
    paid_at: v.optional(v.number()), // When payment was completed
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_status", ["restaurant_id", "status"])
    .index("by_created_at", ["created_at"])
    .index("by_restaurant_and_created_at", ["restaurant_id", "created_at"])
    .index("by_restaurant_and_payment_status", ["restaurant_id", "payment_status"])
    .index("by_table_id", ["table_id"])
    .index("by_table_and_status", ["table_id", "status"])
    .index("by_table_and_payment_status", ["table_id", "payment_status"])
    .index("by_table_session_id", ["table_session_id"])
    .index("by_restaurant_and_idempotency_key", ["restaurant_id", "idempotency_key"])
    .index("by_stripe_payment_intent_id", ["stripe_payment_intent_id"]),

  /**
   * Order Items table - individual line items in an order
   *
   * Primary lookups: order_id (get all items for an order)
   * Contains quantity, pricing, special instructions, and item-level payment tracking
   */
  order_items: defineTable({
    // Foreign keys
    order_id: v.id("orders"),
    menu_item_id: v.id("items"), // Reference to the menu item

    // Quantity and pricing (all amounts in cents for precision)
    quantity: v.number(),
    unit_price: v.number(), // Price per unit in cents (including option adjustments). Use formatCurrency() when displaying.
    vat_rate: v.optional(v.number()), // Snapshot of the item's VAT % at order time; invoices read this first
    total_price: v.number(), // unit_price * quantity in cents. Use formatCurrency() when displaying.

    // Instructions
    special_instructions: v.optional(v.string()),

    // Zone override (for wildcard items that don't inherit from category)
    preparation_zone_id: v.optional(v.id("preparation_zones")),

    // Item-level payment tracking (for partial payments)
    payment_status: v.optional(itemPaymentStatusValidator), // 'pending' | 'paid'
    paid_quantity: v.optional(v.number()), // Number of units paid (for partial quantity payments)
    internal_consumption_quantity: v.optional(v.number()), // Number of units settled as internal consumption
    paid_at: v.optional(v.number()), // Unix timestamp when item was paid
    payment_method: v.optional(paymentMethodValidator), // 'cash' | 'card' | 'digital'
    partial_payment_id: v.optional(v.string()), // Groups items paid together in same transaction

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_order_id", ["order_id"])
    .index("by_menu_item_id", ["menu_item_id"])
    .index("by_partial_payment_id", ["partial_payment_id"]),

  /**
   * Order Item Options table - selected options for each order item
   *
   * Primary lookups: order_item_id (get all options for an item)
   * Tracks which options were selected and their price impact
   */
  order_item_options: defineTable({
    // Foreign keys
    order_item_id: v.id("order_items"),
    option_id: v.id("item_options"), // Reference to the item option

    // Selection details (prices in cents for precision)
    quantity: v.number(), // How many times this option was added
    price_adjustment: v.number(), // Price impact in cents at time of order (for historical accuracy). Use formatCurrency() when displaying.

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_order_item_id", ["order_item_id"])
    .index("by_option_id", ["option_id"]),

  /**
   * Order Structured Menus table - structured menus added to an order
   *
   * When a customer orders a structured menu (multi-course meal),
   * this tracks the menu ordered and links to course selections
   */
  order_structured_menus: defineTable({
    // Foreign keys
    order_id: v.id("orders"),
    structured_menu_id: v.id("structured_menus"), // Reference to the structured menu

    // Quantity and pricing (all amounts in cents for precision)
    quantity: v.number(),
    unit_price: v.number(), // Price per menu in cents at time of order. Use formatCurrency() when displaying.
    total_price: v.number(), // unit_price * quantity in cents. Use formatCurrency() when displaying.

    // Instructions
    special_instructions: v.optional(v.string()),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_order_id", ["order_id"])
    .index("by_structured_menu_id", ["structured_menu_id"]),

  /**
   * Order Structured Menu Selections table - course selections within a structured menu order
   *
   * For "selection" type menus, tracks which items the customer chose for each course.
   * Links the order_structured_menu to the actual order_item created for that selection.
   */
  order_structured_menu_selections: defineTable({
    // Foreign keys
    order_structured_menu_id: v.id("order_structured_menus"),
    course_id: v.id("menu_courses"), // Which course this selection is for
    order_item_id: v.id("order_items"), // The order item created for this selection

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_order_structured_menu_id", ["order_structured_menu_id"])
    .index("by_course_id", ["course_id"])
    .index("by_order_item_id", ["order_item_id"]),

  /**
   * Order History table - audit trail for order state changes
   *
   * Tracks status changes, payment status changes, and other significant events.
   * Used for audit purposes and displaying order timeline to staff.
   */
  order_history: defineTable({
    // Foreign keys
    order_id: v.id("orders"),
    changed_by: v.optional(v.id("users")), // Staff member who made the change (null for system changes)

    // Status tracking
    status: v.optional(orderStatusValidator), // New status (if changed)
    previous_status: v.optional(orderStatusValidator), // Previous status (if changed)
    payment_status: v.optional(paymentStatusValidator), // New payment status (if changed)
    previous_payment_status: v.optional(paymentStatusValidator), // Previous payment status (if changed)

    // Details
    notes: v.optional(v.string()), // Description of what changed
    metadata: v.optional(v.any()), // Additional data (e.g., refund amount, Stripe IDs)

    // Timestamp
    changed_at: v.number(), // When the change occurred
  })
    .index("by_order_id", ["order_id"])
    .index("by_order_and_changed_at", ["order_id", "changed_at"])
    .index("by_changed_by", ["changed_by"]),

  // ===========================================================================
  // Table and Session System Tables
  // ===========================================================================

  /**
   * Restaurant Sections table - floor plan organization
   *
   * Sections organize tables into logical groups (e.g., "Terrace", "Main Floor", "Bar Area")
   * Used for floor plan visualization and table filtering
   */
} as const;

/* eslint-disable @typescript-eslint/no-unused-vars */
import { defineTable } from "convex/server";
import { v } from "convex/values";
import * as validators from "./schemaValidators";

const {
  paymentMethodValidator,
  tableStatusValidator,
  tableSessionStatusValidator,
  sessionCloseReasonValidator,
  sessionSplitModeValidator,
  sessionSplitPlanStatusValidator,
  sessionPaymentModeValidator,
  sessionPaymentAllocationSourceValidator,
  deviceTypeValidator,
  subscriptionIntervalValidator,
  subscriptionStatusValidator,
  invoiceStatusValidator,
  invoiceSeriesTypeValidator,
  invoiceDocumentTypeValidator,
  rectificationTypeValidator,
  hashAlgorithmValidator,
  invoiceAuditEventTypeValidator,
  ingredientUnitValidator,
  recipeYieldUnitValidator,
} = validators;

export const schemaTablesPart2 = {
  restaurant_sections: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),

    // Basic information
    name: v.string(),

    // Ordering
    sort_order: v.number(),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_sort", ["restaurant_id", "sort_order"]),

  /**
   * Preparation Zones table - logical destinations for order routing
   *
   * Different from restaurant_sections (physical floor areas), preparation zones
   * are logical destinations where orders are prepared (kitchen line, bar, cold prep, etc).
   * Restaurants can customize these zones instead of using hardcoded 'bar'/'kitchen' values.
   *
   * Primary lookups: restaurant_id (all zones), restaurant+sort (ordered retrieval)
   */
  preparation_zones: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),

    // Basic information
    name: v.string(), // Display name (e.g., "Cocina", "Bar", "Cold Prep")
    color: v.optional(v.string()), // UI display color (hex code like "#FF5733")
    icon: v.optional(v.string()), // Icon identifier for UI (e.g., "chef-hat", "wine-glass")

    // Ordering
    sort_order: v.number(), // Display order in UI

    // Flags
    is_default: v.boolean(), // True for zones created on restaurant setup (Bar, Cocina)
    is_active: v.boolean(), // Whether zone is active and can receive orders

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_sort", ["restaurant_id", "sort_order"]),

  /**
   * Restaurant Tables table - physical tables in the restaurant
   *
   * Primary lookups: restaurant_id (all tables), qr_token_uuid (for QR code scanning)
   * Contains position data for floor plan editor and QR code token for customer scanning
   */
  restaurant_tables: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),
    section_id: v.optional(v.id("restaurant_sections")), // Optional section assignment

    // Basic information
    table_number: v.string(), // Display name/number (e.g., "1", "A1", "Terrace 3")
    capacity: v.number(), // Seating capacity
    shape: v.optional(v.string()), // Floor plan shape: "rectangle", "diamond", "circle"

    // Status
    status: tableStatusValidator, // available, occupied, reserved, maintenance
    is_active: v.boolean(), // Whether table is active in the system

    // Floor plan position (for drag-and-drop editor)
    position_x: v.number(), // X coordinate on floor plan
    position_y: v.number(), // Y coordinate on floor plan

    // QR code tokens for customer scanning
    qr_token_uuid: v.string(), // Rotatable UUID token for security
    qr_static_id: v.optional(v.string()), // Optional static identifier for backwards compatibility

    // Notes
    notes: v.optional(v.string()),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_status", ["restaurant_id", "status"])
    .index("by_restaurant_and_number", ["restaurant_id", "table_number"])
    .index("by_section_id", ["section_id"])
    .index("by_qr_token_uuid", ["qr_token_uuid"])
    .index("by_qr_static_id", ["qr_static_id"]),

  /**
   * Table Sessions table - dining sessions at a table
   *
   * A table session represents a group of customers dining at a table.
   * Sessions can have multiple orders and members. Only ONE active session per table
   * (enforced at application level).
   */
  table_sessions: defineTable({
    // Foreign keys
    table_id: v.id("restaurant_tables"),
    restaurant_id: v.id("restaurants"), // Denormalized for efficient queries

    // Session identification
    session_code: v.string(), // 4-digit PIN for joining session (e.g., "1234")

    // Status
    status: tableSessionStatusValidator, // active, closed, expired

    // Timing
    started_at: v.number(), // Unix timestamp when session started
    last_activity_at: v.number(), // Unix timestamp of last activity (for timeout detection)
    closed_at: v.optional(v.number()), // Unix timestamp when session was closed
    close_reason: v.optional(sessionCloseReasonValidator), // Why session was closed

    // Table joining - allows multiple tables to share a single session
    linked_tables: v.optional(v.array(v.id("restaurant_tables"))), // IDs of additional tables joined to this session
    primary_session_id: v.optional(v.id("table_sessions")), // For linked tables, points to the primary session

    // Guest count (set by staff when opening table)
    expected_guests: v.optional(v.number()), // Number of guests expected at the table

    // Precomputed financial summary for fast staff/grid reads
    summary_order_count: v.optional(v.number()),
    summary_total_amount: v.optional(v.number()),
    summary_paid_amount: v.optional(v.number()),
    summary_total_discount: v.optional(v.number()),
    summary_has_unpaid_orders: v.optional(v.boolean()),
    summary_updated_at: v.optional(v.number()),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_table_id", ["table_id"])
    .index("by_table_and_status", ["table_id", "status"])
    .index("by_status_and_last_activity", ["status", "last_activity_at"])
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_status", ["restaurant_id", "status"])
    .index("by_session_code", ["session_code"])
    .index("by_primary_session", ["primary_session_id"]),

  /**
   * Session Members table - members of a table session
   *
   * Tracks individual guests in a session. Each member has a display name
   * and can be linked to a device_session for authentication.
   */
  session_members: defineTable({
    // Foreign keys
    table_session_id: v.id("table_sessions"),
    device_session_id: v.optional(v.id("device_sessions")), // Link to device

    // Member information
    display_name: v.optional(v.string()), // Guest-provided name for their orders
    is_host: v.boolean(), // Whether this member started the session

    // Status
    is_active: v.boolean(), // Whether member is still in session

    // Timing
    joined_at: v.number(), // Unix timestamp when member joined
    left_at: v.optional(v.number()), // Unix timestamp when member left

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_table_session_id", ["table_session_id"])
    .index("by_device_session_id", ["device_session_id"])
    .index("by_table_session_and_active", ["table_session_id", "is_active"]),

  /**
   * Session Split Plans table - tracks active split strategies per session.
   */
  session_split_plans: defineTable({
    table_session_id: v.id("table_sessions"),
    scope_order_id: v.optional(v.id("orders")),
    mode: sessionSplitModeValidator,
    status: sessionSplitPlanStatusValidator,
    created_by: v.optional(v.id("users")),
    updated_by: v.optional(v.id("users")),
    created_by_member_id: v.optional(v.id("session_members")),
    version: v.optional(v.number()),
    next_share_snapshot: v.optional(v.number()),
    remaining_due_snapshot: v.optional(v.number()),
    remaining_people_count: v.optional(v.number()),
    paid_people_count: v.optional(v.number()),
    last_quote_hash: v.optional(v.string()),
    completed_at: v.optional(v.number()),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_table_session_id", ["table_session_id"])
    .index("by_table_session_and_status", ["table_session_id", "status"]),

  /**
   * Session Payment Transactions table - immutable payment intents/settlements.
   */
  session_payment_transactions: defineTable({
    restaurant_id: v.optional(v.id("restaurants")),
    // Optional since migration step 3: standalone (quick-sale) payments have no session.
    table_session_id: v.optional(v.id("table_sessions")),
    // Primary order for a standalone payment / refund / reversal.
    order_id: v.optional(v.id("orders")),
    scope_order_id: v.optional(v.id("orders")),
    // "payment" (default), "refund" (negative amounts), "reversal" (mark unpaid).
    kind: v.optional(v.string()),
    // Register shift open when the money moved; Register folds the ledger by it.
    shift_id: v.optional(v.id("register_shifts")),
    // Settlement instant (UTC ms). Attribution uses this, never created_at.
    paid_at: v.optional(v.number()),
    // Invoice issued for this row (policy on PaymentRecorded), when eligible.
    invoice_id: v.optional(v.id("invoices")),
    split_plan_id: v.optional(v.id("session_split_plans")),
    mode: v.optional(sessionPaymentModeValidator),
    payment_mode: v.optional(v.string()),
    amount_total: v.optional(v.number()),
    charged_amount: v.optional(v.number()),
    gross_allocated_amount: v.optional(v.number()),
    discount_amount: v.optional(v.number()),
    person_sequence: v.optional(v.number()),
    currency: v.optional(v.string()),
    status: v.optional(v.string()),
    payment_method: v.optional(v.string()),
    provider_reference: v.optional(v.string()),
    created_by: v.optional(v.id("users")),
    metadata: v.optional(v.any()),
    created_at: v.number(),
    updated_at: v.optional(v.number()),
  })
    .index("by_table_session_id", ["table_session_id"])
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_split_plan_id", ["split_plan_id"])
    .index("by_order_id", ["order_id"])
    .index("by_shift_id", ["shift_id"])
    .index("by_restaurant_and_paid_at", ["restaurant_id", "paid_at"])
    .index("by_restaurant_and_created_at", ["restaurant_id", "created_at"]),

  /**
   * Session Payment Allocations table - per-item/member breakdown of a transaction.
   */
  session_payment_allocations: defineTable({
    transaction_id: v.optional(v.id("session_payment_transactions")),
    payment_transaction_id: v.optional(v.id("session_payment_transactions")),
    source_type: sessionPaymentAllocationSourceValidator,
    source_id: v.optional(v.string()),
    member_id: v.optional(v.id("session_members")),
    order_item_id: v.optional(v.id("order_items")),
    order_id: v.optional(v.id("orders")),
    amount: v.optional(v.number()),
    allocated_amount: v.optional(v.number()),
    description: v.optional(v.string()),
    sort_order: v.optional(v.number()),
    metadata: v.optional(v.any()),
    created_at: v.number(),
  })
    .index("by_transaction_id", ["transaction_id"])
    .index("by_member_id", ["member_id"]),

  /**
   * Device Sessions table - guest device tracking
   *
   * When a guest scans a QR code, a device session is created to track
   * their browser session. This is used for authentication and to link
   * orders to specific devices.
   */
  device_sessions: defineTable({
    // Foreign keys
    table_id: v.id("restaurant_tables"),
    table_session_id: v.optional(v.id("table_sessions")), // Link to dining session

    // Session timing
    started_at: v.number(), // Unix timestamp when session started
    expires_at: v.number(), // Unix timestamp when session expires
    last_activity_at: v.number(), // Unix timestamp of last activity

    // Device information (for analytics and debugging)
    user_agent: v.optional(v.string()),
    device_type: v.optional(deviceTypeValidator), // mobile, tablet, desktop
    screen_resolution: v.optional(v.string()), // e.g., "1920x1080"

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_table_id", ["table_id"])
    .index("by_table_session_id", ["table_session_id"])
    .index("by_expires_at", ["expires_at"]),

  // ===========================================================================
  // Subscription and Billing Tables
  // ===========================================================================

  /**
   * Subscription Plans table - available subscription tiers
   *
   * Static lookup data for subscription pricing. Synced from Stripe products/prices.
   * Used on pricing page and for plan selection during checkout.
   */
  subscription_plans: defineTable({
    // Basic information
    name: v.string(), // Display name (e.g., "Basic Monthly", "Pro Annual")
    description: v.optional(v.string()),

    // Stripe integration
    stripe_price_id: v.string(), // Stripe Price ID (e.g., "price_1234...")
    stripe_product_id: v.string(), // Stripe Product ID (e.g., "prod_1234...")

    // Pricing
    unit_amount: v.number(), // Price in cents/minor currency units (e.g., 6900 = €69.00)
    currency: v.string(), // Currency code (e.g., "EUR", "USD")

    // Billing interval
    interval: subscriptionIntervalValidator, // "month" or "year"

    // Display ordering and status
    sort_order: v.number(), // Order on pricing page
    is_active: v.boolean(), // Whether plan is available for new subscriptions

    // Feature limits (optional - for future use)
    features: v.optional(v.any()), // JSON object with plan features/limits

    // Transaction fee structure (platform fees charged per payment)
    transaction_fee_percentage: v.optional(v.number()), // Decimal (e.g., 0.026 for 2.6%)
    transaction_fee_fixed_cents: v.optional(v.number()), // Fixed fee in cents (e.g., 30 for €0.30)

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_stripe_price_id", ["stripe_price_id"])
    .index("by_stripe_product_id", ["stripe_product_id"])
    .index("by_is_active", ["is_active"])
    .index("by_active_and_sort", ["is_active", "sort_order"]),

  /**
   * Restaurant Subscriptions table - tracks restaurant subscription status
   *
   * Links restaurants to their subscription plans. One restaurant can have multiple
   * subscription records (historical), but only one should be active/trialing at a time.
   * Status synced from Stripe via webhooks.
   */
  restaurant_subscriptions: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),
    subscription_plan_id: v.id("subscription_plans"),

    // Stripe integration
    stripe_subscription_id: v.string(), // Stripe Subscription ID
    stripe_customer_id: v.string(), // Stripe Customer ID (denormalized from restaurants)

    // Subscription status
    status: subscriptionStatusValidator, // active, trialing, past_due, canceled, etc.

    // Billing period
    current_period_start: v.optional(v.string()), // ISO timestamp
    current_period_end: v.optional(v.string()), // ISO timestamp

    // Trial period (if applicable)
    trial_start: v.optional(v.string()), // ISO timestamp
    trial_end: v.optional(v.string()), // ISO timestamp

    // Cancellation tracking
    canceled_at: v.optional(v.string()), // ISO timestamp when canceled

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_status", ["restaurant_id", "status"])
    .index("by_stripe_subscription_id", ["stripe_subscription_id"])
    .index("by_stripe_customer_id", ["stripe_customer_id"])
    .index("by_status", ["status"]),

  /**
   * Subscription Invoices table - billing history
   *
   * Records all invoices generated by Stripe for subscription billing.
   * Updated via webhooks on invoice.created, invoice.paid, invoice.payment_failed events.
   */
  subscription_invoices: defineTable({
    // Foreign keys
    restaurant_subscription_id: v.id("restaurant_subscriptions"),

    // Stripe integration
    stripe_invoice_id: v.string(), // Stripe Invoice ID (unique constraint via index)

    // Invoice amounts (in minor currency units)
    amount_due: v.number(), // Amount to be paid
    amount_paid: v.number(), // Amount actually paid
    starting_balance: v.optional(v.number()), // Customer balance at invoice time (for credits)
    currency: v.string(), // Currency code (e.g., "EUR")

    // Invoice status
    status: invoiceStatusValidator, // draft, open, paid, uncollectible, void

    // URLs for customer access
    invoice_pdf: v.optional(v.string()), // PDF download URL
    hosted_invoice_url: v.optional(v.string()), // Stripe-hosted invoice page

    // Invoice details
    invoice_number: v.optional(v.string()), // Human-readable invoice number

    // Billing period covered
    billing_period_start: v.optional(v.string()), // ISO timestamp
    billing_period_end: v.optional(v.string()), // ISO timestamp

    // Payment timing
    due_date: v.optional(v.string()), // ISO timestamp
    paid_at: v.optional(v.string()), // ISO timestamp when paid

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_restaurant_subscription_id", ["restaurant_subscription_id"])
    .index("by_stripe_invoice_id", ["stripe_invoice_id"])
    .index("by_created_at", ["created_at"])
    .index("by_subscription_and_created", ["restaurant_subscription_id", "created_at"])
    .index("by_status", ["status"]),

  // ===========================================================================
  // Spanish Invoicing System Tables
  // ===========================================================================

  /**
   * Invoice Series table - tracks invoice numbering series (one per type and year)
   *
   * Spanish invoicing law requires correlative numbering within each series.
   * Each restaurant needs separate series for simplified invoices (FS) and rectificative invoices (FR).
   * The series tracks the last number issued and the last hash for chain linking.
   */
  invoice_series: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),

    // Series identification
    series_code: v.string(), // e.g., 'FS', 'FR'
    series_name: v.string(), // e.g., 'Factura Simplificada', 'Factura Rectificativa'
    series_type: invoiceSeriesTypeValidator, // 'simplified' | 'rectificative'

    // Numbering control
    last_number: v.number(), // Last invoice number issued in this series
    number_padding: v.number(), // Padding for number display (e.g., 6 for '000001')

    // Hash chain tracking (tamper evidence; not a certified VeriFactu record)
    last_invoice_hash: v.optional(v.string()), // SHA-256 hash of last invoice for chain linking
    fiscal_year: v.optional(v.number()), // Since step 4: counter + hash chain are per fiscal year (restaurant tz); legacy rows adopted by first issuing year

    // Status
    is_active: v.boolean(), // Whether series is active for new invoices

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_series_code", ["restaurant_id", "series_code"])
    .index("by_restaurant_series_and_year", ["restaurant_id", "series_code", "fiscal_year"]),

  /**
   * Invoices table - stores issued invoices
   *
   * Invoices are APPEND-ONLY (no updates/deletes allowed per Spanish law).
   * Each invoice includes:
   * - Full issuer data snapshot at time of creation
   * - Hash for integrity verification and chain linking
   * - Reference to original invoice for rectificatives
   *
   * Primary lookups: restaurant_id (all invoices), order_id (invoice for order),
   * invoice_hash (chain verification)
   */
  invoices: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),
    series_id: v.id("invoice_series"),
    order_id: v.optional(v.id("orders")), // Optional - rectificatives may not have an order
    order_ids: v.optional(v.array(v.id("orders"))), // All orders covered by this invoice (for multi-order partial payments)
    rectifies_invoice_id: v.optional(v.id("invoices")), // For rectificatives, points to original

    // Invoice numbering
    invoice_number: v.string(), // Full formatted number: FS2026-000001
    series_code: v.string(), // Denormalized: 'FS', 'FR'
    sequence_number: v.number(), // Sequential number within series
    fiscal_year: v.number(), // Year for grouping: 2026

    // Document type
    document_type: invoiceDocumentTypeValidator, // 'simplified' | 'rectificative'

    // Issue date and time (stored in multiple formats for flexibility)
    issue_date: v.number(), // Unix timestamp in milliseconds
    issue_date_string: v.string(), // 'YYYY-MM-DD' format for display/search
    issue_time_string: v.string(), // 'HH:MM:SS' format for display

    // Issuer snapshot (copied from restaurant at time of invoice creation)
    issuer_nif: v.string(), // Restaurant NIF/CIF at time of invoice
    issuer_name: v.string(), // Restaurant legal name at time of invoice
    issuer_address: v.string(), // Fiscal address at time of invoice
    issuer_city: v.string(),
    issuer_postal_code: v.string(),
    issuer_province: v.string(),

    // Customer data (optional - simplified invoices don't require customer ID for small amounts)
    customer_nif: v.optional(v.string()),
    customer_name: v.optional(v.string()),
    customer_address: v.optional(v.string()),

    // Totals (all amounts in cents for precision)
    subtotal: v.number(), // Base amount before tax
    tax_rate: v.number(), // VAT rate applied (e.g., 10 for 10%)
    tax_amount: v.number(), // VAT amount
    total_amount: v.number(), // Final amount: subtotal + tax_amount
    discount_amount: v.optional(v.number()), // Applied discount

    // Payment
    payment_method: v.optional(paymentMethodValidator), // 'cash' | 'card' | 'digital'

    // Hash chain for integrity verification (not certified)
    previous_invoice_hash: v.string(), // Hash of previous invoice in chain (or GENESIS_HASH)
    invoice_hash: v.string(), // SHA-256 hash of this invoice
    hash_algorithm: hashAlgorithmValidator, // Currently always 'SHA-256'

    // Rectificative-specific fields
    rectification_reason: v.optional(v.string()), // Why the original invoice is being rectified
    rectification_type: v.optional(rectificationTypeValidator), // 'full_cancellation' | 'correction'

    // Partial payment linking
    partial_payment_id: v.optional(v.string()), // Legacy (pre step 4) link to a partial payment id
    transaction_id: v.optional(v.id("session_payment_transactions")), // The ledger row this invoice documents
    tax_breakdown: v.optional(
      v.array(v.object({ rate: v.number(), base: v.number(), tax: v.number(), total: v.number() }))
    ), // Per-VAT-rate totals in cents when lines carry different rates

    // Control fields
    notes: v.optional(v.string()), // Internal notes
    printed_at: v.optional(v.number()), // First print timestamp
    printed_count: v.optional(v.number()), // Number of times printed

    // Audit
    created_by: v.optional(v.id("users")), // Staff member who created the invoice (optional for system-generated invoices like Stripe webhooks)
    created_at: v.number(), // Unix timestamp
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_date", ["restaurant_id", "issue_date"])
    .index("by_order_id", ["order_id"])
    .index("by_rectifies_invoice", ["rectifies_invoice_id"])
    .index("by_invoice_hash", ["invoice_hash"])
    .index("by_partial_payment_id", ["partial_payment_id"])
    .index("by_transaction_id", ["transaction_id"]),

  /**
   * Invoice Items table - line items within an invoice
   *
   * Each invoice has multiple line items representing products/services sold.
   * Items store description, quantities, prices (in cents for precision), and VAT breakdown.
   * Items are IMMUTABLE once created (part of invoice immutability).
   */
  invoice_items: defineTable({
    // Foreign keys
    invoice_id: v.id("invoices"),
    order_item_id: v.optional(v.id("order_items")), // Reference to original order item (if applicable)

    // Item description
    description: v.string(), // Item name/description as it appears on invoice
    quantity: v.number(), // Number of units
    unit: v.optional(v.string()), // Unit of measure (e.g., 'ud', 'kg', 'l')

    // Pricing (all amounts in cents for precision)
    unit_price: v.number(), // Price per unit in cents
    subtotal: v.number(), // unit_price * quantity (before tax)
    tax_rate: v.number(), // VAT rate for this item (e.g., 10 for 10%)
    tax_amount: v.number(), // VAT amount for this item
    total: v.number(), // subtotal + tax_amount

    // Discounts (optional)
    discount_amount: v.optional(v.number()), // Discount in cents
    discount_percent: v.optional(v.number()), // Discount percentage applied

    // Ordering
    sort_order: v.number(), // Display order within invoice

    // Timestamp
    created_at: v.number(), // Unix timestamp
  })
    .index("by_invoice_id", ["invoice_id"]),

  /**
   * Invoice Audit Log table - audit trail for invoicing operations
   *
   * Records every invoicing operation.
   * This log records every event: invoice creation, printing, rectification, exports,
   * validation checks, etc. This log is NEVER deleted and provides evidence for tax inspections.
   *
   * Primary lookups: restaurant_id + created_at (date range queries), invoice_id (invoice history)
   */
  invoice_audit_log: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),
    invoice_id: v.optional(v.id("invoices")), // Optional - some events don't relate to specific invoice
    user_id: v.optional(v.id("users")), // Optional - system events may not have a user

    // Event classification
    event_type: invoiceAuditEventTypeValidator, // Type of audit event

    // Event details
    description: v.string(), // Human-readable description of what happened
    metadata: v.optional(v.any()), // Additional structured data about the event

    // Request context (for tracing)
    ip_address: v.optional(v.string()), // Client IP address
    user_agent: v.optional(v.string()), // Browser/client user agent

    // Timestamp
    created_at: v.number(), // Unix timestamp - IMMUTABLE once written
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_date", ["restaurant_id", "created_at"])
    .index("by_invoice_id", ["invoice_id"]),

  // ===========================================================================
  // Inventory System Tables
  // ===========================================================================

  /**
   * Ingredients table - raw materials/components used in recipes
   *
   * Part of the inventory management system. Each ingredient belongs to a restaurant
   * and tracks stock levels, costs, and shrinkage rates. All monetary values are
   * stored in cents for precision.
   *
   * Primary lookups: restaurant_id (all ingredients), restaurant+category (filtered lists),
   * sku (barcode/inventory lookups)
   */
  ingredients: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),

    // Basic information
    name: v.string(), // Display name (e.g., "Tomatoes", "Olive Oil")
    description: v.optional(v.string()), // Optional detailed description

    // Classification
    category: v.string(), // Category for organization (e.g., "Vegetables", "Dairy", "Spices")

    // Measurement
    base_unit: ingredientUnitValidator, // Unit of measurement for stock tracking

    // Cost tracking (in cents for precision)
    current_cost_per_unit: v.number(), // Current cost per base unit in cents (e.g., 150 = €1.50/kg)

    // Stock levels
    current_stock_quantity: v.number(), // Current quantity in base units
    minimum_stock_quantity: v.number(), // Minimum before low stock alert

    // Shrinkage tracking
    default_shrinkage_rate: v.number(), // Expected loss rate as decimal (e.g., 0.05 = 5%)

    // Inventory identification
    sku: v.optional(v.string()), // Stock keeping unit code
    barcode: v.optional(v.string()), // Barcode number (EAN, UPC, etc.)

    // Status
    is_active: v.boolean(), // Whether ingredient is active in the system

    // Timestamps
    created_at: v.number(), // Unix timestamp in milliseconds
    updated_at: v.number(), // Unix timestamp in milliseconds
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_category", ["restaurant_id", "category"])
    .index("by_restaurant_and_active", ["restaurant_id", "is_active"])
    .index("by_sku", ["sku"]),

  /**
   * Suppliers table - vendor/supplier information for ingredient sourcing
   *
   * Part of the inventory management system. Stores information about suppliers
   * who provide ingredients to the restaurant. Each supplier can provide multiple
   * ingredients with different pricing (tracked in ingredient_suppliers table).
   *
   * Primary lookups: restaurant_id (all suppliers), restaurant + active status
   */
  suppliers: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),

    // Basic information
    name: v.string(), // Supplier/vendor company name
    contact_name: v.optional(v.string()), // Primary contact person name
    email: v.optional(v.string()), // Contact email address
    phone: v.optional(v.string()), // Contact phone number
    address: v.optional(v.string()), // Supplier address

    // Business details
    tax_id: v.optional(v.string()), // Tax identification number (CIF/NIF in Spain)
    payment_terms: v.optional(v.string()), // Payment terms (e.g., "Net 30", "COD")
    account_number: v.optional(v.string()), // Supplier account/customer number
    website: v.optional(v.string()), // Supplier website URL

    // Status flags
    is_active: v.boolean(), // Whether supplier is currently active
    is_preferred: v.boolean(), // Whether this is a preferred supplier

    // Additional info
    notes: v.optional(v.string()), // Additional notes about the supplier

    // Timestamps
    created_at: v.number(), // Unix timestamp in milliseconds
    updated_at: v.number(), // Unix timestamp in milliseconds
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_active", ["restaurant_id", "is_active"]),

  /**
   * Ingredient Suppliers table - pricing and availability from suppliers
   *
   * Part of the inventory management system. Links ingredients to their suppliers
   * with specific pricing, packaging, and availability information. An ingredient
   * can have multiple suppliers, and one can be marked as preferred.
   *
   * Cost fields (all in cents for precision):
   * - cost_per_unit: Price per unit in the ingredient's base unit
   * - package_cost: Total cost for one package from supplier
   *
   * Primary lookups: ingredient_id (all suppliers for ingredient),
   * supplier_id (all ingredients from supplier), ingredient + preferred
   */
  ingredient_suppliers: defineTable({
    // Foreign keys
    ingredient_id: v.id("ingredients"), // Reference to the ingredient
    supplier_id: v.id("suppliers"), // Reference to the supplier

    // Pricing (all costs in cents for precision)
    cost_per_unit: v.number(), // Cost per unit in ingredient's base unit (in cents)
    package_size: v.optional(v.number()), // Number of units in supplier's package
    package_unit: v.optional(v.string()), // Package unit (e.g., "case", "box", "bag")
    package_cost: v.optional(v.number()), // Cost per package (in cents)

    // Supplier's product info
    supplier_sku: v.optional(v.string()), // Supplier's SKU/product code
    supplier_product_name: v.optional(v.string()), // Supplier's name for this product

    // Status and preferences
    is_preferred: v.boolean(), // Whether this is the preferred supplier for this ingredient
    is_available: v.boolean(), // Whether currently available from this supplier

    // Ordering details
    lead_time_days: v.optional(v.number()), // Days from order to delivery
    minimum_order_quantity: v.optional(v.number()), // Minimum order quantity

    // Additional info
    notes: v.optional(v.string()), // Notes about this supplier relationship

    // Tracking
    last_ordered_at: v.optional(v.number()), // Last order timestamp

    // Timestamps
    created_at: v.number(), // Unix timestamp in milliseconds
    updated_at: v.number(), // Unix timestamp in milliseconds
  })
    .index("by_ingredient_id", ["ingredient_id"])
    .index("by_supplier_id", ["supplier_id"])
    .index("by_ingredient_and_preferred", ["ingredient_id", "is_preferred"]),

  /**
   * Item Recipes table - links menu items to their ingredient composition (Escandallo)
   *
   * Part of the inventory management system. Each recipe defines the ingredient
   * breakdown for a menu item, including yield quantity and cost calculations.
   * A menu item can have multiple recipes (for versioning), but only one can be active.
   *
   * Cost fields (all in cents for precision):
   * - base_cost: Sum of all ingredient costs at their current prices
   * - shrinkage_cost: Additional cost due to expected ingredient waste
   * - total_cost: base_cost + shrinkage_cost
   *
   * Primary lookups: item_id (get recipe for item), restaurant_id (all recipes)
   */
  item_recipes: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),
    item_id: v.id("items"), // Reference to the menu item

    // Recipe identification
    name: v.string(), // Recipe name (often same as item name, but can differ for variations)
    description: v.optional(v.string()), // Preparation notes or description

    // Yield information (how much does this recipe produce?)
    yield_quantity: v.number(), // Number of servings/units this recipe makes
    yield_unit: recipeYieldUnitValidator, // Unit of measurement for yield

    // Cost calculations (all in cents for precision)
    base_cost: v.number(), // Sum of ingredient costs (in cents)
    shrinkage_cost: v.number(), // Additional cost due to waste (in cents)
    total_cost: v.number(), // base_cost + shrinkage_cost (in cents)

    // Versioning
    version: v.number(), // Recipe version number (incremented on significant changes)
    is_active: v.boolean(), // Only one recipe per item should be active

    // Timestamps
    created_at: v.number(), // Unix timestamp in milliseconds
    updated_at: v.number(), // Unix timestamp in milliseconds
  })
    .index("by_item_id", ["item_id"])
    .index("by_item_and_active", ["item_id", "is_active"])
    .index("by_restaurant_id", ["restaurant_id"]),

  /**
   * Item Recipe Items table - individual ingredients within a recipe
   *
   * Each entry represents one ingredient in a recipe with its quantity and cost.
   * The cost_at_time field captures the ingredient cost when added, allowing
   * for historical cost analysis and recipe cost recalculation.
   *
   * Cost fields (all in cents for precision):
   * - cost_at_time: Ingredient cost per unit when this entry was created/updated
   * - ingredient_cost: cost_at_time * quantity (raw ingredient cost)
   * - shrinkage_cost: ingredient_cost * shrinkage_rate (waste cost)
   * - total_cost: ingredient_cost + shrinkage_cost
   *
   * Primary lookups: recipe_id (all ingredients for a recipe),
   * ingredient_id (all recipes using an ingredient)
   */
  item_recipe_items: defineTable({
    // Foreign keys
    recipe_id: v.id("item_recipes"), // Reference to parent recipe
    ingredient_id: v.id("ingredients"), // Reference to the ingredient used

    // Quantity used (in the ingredient's base_unit)
    quantity: v.number(), // Amount of ingredient needed

    // Cost tracking (all in cents for precision)
    cost_at_time: v.number(), // Ingredient cost per unit when added (in cents)
    custom_shrinkage_rate: v.optional(v.number()), // Override ingredient's default shrinkage (decimal, e.g., 0.10 = 10%)

    // Calculated costs (all in cents for precision)
    ingredient_cost: v.number(), // cost_at_time * quantity (in cents)
    shrinkage_cost: v.number(), // ingredient_cost * shrinkage_rate (in cents)
    total_cost: v.number(), // ingredient_cost + shrinkage_cost (in cents)

    // Ordering
    sort_order: v.number(), // Display order within recipe

    // Notes
    notes: v.optional(v.string()), // Preparation notes for this ingredient

    // Timestamps
    created_at: v.number(), // Unix timestamp in milliseconds
    updated_at: v.number(), // Unix timestamp in milliseconds
  })
    .index("by_recipe_id", ["recipe_id"])
    .index("by_ingredient_id", ["ingredient_id"]),

  /**
   * Option Recipe Items table - links item options to their ingredient modifications
   *
   * Part of the inventory management system (Escandallo de Opciones). Each entry defines
   * how an item option modifies the base recipe's ingredients. Options can ADD extra
   * ingredients, REPLACE existing ingredients, or REMOVE ingredients from the recipe.
   *
   * Examples:
   * - ADD: "Extra cheese" option adds 50g mozzarella
   * - REPLACE: "Oat milk" option replaces regular milk with oat milk
   * - REMOVE: "No onions" option removes onions (quantity=0, tracks cost savings)
   *
   * Cost fields (all in cents for precision):
   * - cost_at_time: Ingredient cost per unit when this entry was created/updated
   * - ingredient_cost: cost_at_time * quantity (raw ingredient cost)
   * - shrinkage_cost: ingredient_cost * shrinkage_rate (waste cost)
   * - total_cost: ingredient_cost + shrinkage_cost
   *
   * Primary lookups: item_option_id (all ingredients for an option),
   * ingredient_id (all options using an ingredient), restaurant_id (all option recipes)
   */
} as const;

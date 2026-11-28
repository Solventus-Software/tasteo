import { v } from "convex/values";

/**
 * Convex Schema for Tasteo Platform
 *
 * Multi-tenant isolation is enforced at the application level via
 * restaurant_staff membership checks in convex/lib/permissions.ts.
 */

// =============================================================================
// Validators for reusable field types
// =============================================================================

/**
 * Notification preferences object stored as JSON in users table
 */
export const notificationPreferencesValidator = v.object({
  push: v.boolean(),
  email: v.boolean(),
});

/**
 * Staff permissions object - controls access to different features
 */
export const staffPermissionsValidator = v.object({
  dashboard: v.boolean(),
  register: v.boolean(),
  menu: v.boolean(),
  orders: v.boolean(),
  tables: v.boolean(),
  analytics: v.boolean(),
  staff: v.boolean(),
  settings: v.boolean(),
  inventory: v.optional(v.boolean()), // Optional for backward compatibility with existing staff records
});

/**
 * Staff role enum values
 */
export const staffRoleValidator = v.union(
  v.literal("admin"),
  v.literal("restaurant_owner"),
  v.literal("manager"),
  v.literal("employee")
);

/**
 * Platform role enum values for backoffice authorization.
 */
export const platformRoleValidator = v.union(
  v.literal("member"),
  v.literal("platform_admin")
);

/**
 * Theme preference enum values
 */
export const themePreferenceValidator = v.union(
  v.literal("light"),
  v.literal("dark")
);

/**
 * Language preference enum values
 */
export const languagePreferenceValidator = v.union(
  v.literal("es"),
  v.literal("en"),
  v.literal("fr"),
  v.literal("it")
);

/**
 * Language code enum for translations (all supported languages)
 */
export const languageCodeValidator = v.union(
  v.literal("es"),
  v.literal("en"),
  v.literal("fr"),
  v.literal("de"),
  v.literal("it"),
  v.literal("pt")
);

/**
 * Preparation type for categories (kitchen or bar)
 */
export const preparationTypeValidator = v.union(
  v.literal("bar"),
  v.literal("kitchen")
);

/**
 * Nutritional information object for menu items
 */
export const nutritionalInfoValidator = v.object({
  calories: v.optional(v.number()),
  protein: v.optional(v.number()),
  carbohydrates: v.optional(v.number()),
  fat: v.optional(v.number()),
  fiber: v.optional(v.number()),
  sodium: v.optional(v.number()),
});

/**
 * Structured menu kind: fixed (all courses predetermined) or selection (guest chooses)
 */
export const structuredMenuKindValidator = v.union(
  v.literal("fixed"),
  v.literal("selection")
);

// =============================================================================
// Order System Validators
// =============================================================================

/**
 * Order type: dine_in, takeaway, or delivery
 */
export const orderTypeValidator = v.union(
  v.literal("dine_in"),
  v.literal("takeaway"),
  v.literal("delivery")
);

/**
 * Order status enum values
 */
export const orderStatusValidator = v.union(
  v.literal("pending"),
  v.literal("accepted"),
  v.literal("preparing"),
  v.literal("ready"),
  v.literal("delivered"),
  v.literal("cancelled"),
  v.literal("completed")
);

/**
 * Payment status enum values
 */
export const paymentStatusValidator = v.union(
  v.literal("pending"),
  v.literal("paid"),
  v.literal("refunded"),
  v.literal("cancelled")
);

/**
 * Payment method enum values
 */
export const paymentMethodValidator = v.union(
  v.literal("cash"),
  v.literal("card"),
  v.literal("digital")
);

/**
 * Table session bill display mode
 * - separate_orders: show each order as a separate bill block (current behavior)
 * - combined_bill: show all session orders as one combined bill
 */
export const tableSessionBillModeValidator = v.union(
  v.literal("separate_orders"),
  v.literal("combined_bill")
);

/**
 * Item-level payment status enum values (simpler than order-level)
 * Used for tracking partial payments on individual order items
 */
export const itemPaymentStatusValidator = v.union(
  v.literal("pending"),
  v.literal("paid")
);

// =============================================================================
// Table and Session System Validators
// =============================================================================

/**
 * Table status enum values
 */
export const tableStatusValidator = v.union(
  v.literal("available"),
  v.literal("occupied"),
  v.literal("reserved"),
  v.literal("maintenance")
);

/**
 * Table session status enum values
 */
export const tableSessionStatusValidator = v.union(
  v.literal("active"),
  v.literal("closed"),
  v.literal("expired")
);

/**
 * Session close reason enum values
 */
export const sessionCloseReasonValidator = v.union(
  v.literal("manual_new_session"),
  v.literal("all_paid_auto_closed"),
  v.literal("timeout"),
  v.literal("staff_closed"),
  v.literal("payment_completed"),
  v.literal("suspended")
);

/**
 * Split plan mode for table-session payments
 */
export const sessionSplitModeValidator = v.union(
  v.literal("people"),
  v.literal("items")
);

/**
 * Split plan lifecycle status
 */
export const sessionSplitPlanStatusValidator = v.union(
  v.literal("active"),
  v.literal("completed"),
  v.literal("cancelled")
);

/**
 * Session payment mode for audit trails
 */
export const sessionPaymentModeValidator = v.union(
  v.literal("all"),
  v.literal("items"),
  v.literal("people")
);

/**
 * Session payment allocation line type
 */
export const sessionPaymentAllocationSourceValidator = v.union(
  v.literal("item"),
  v.literal("adjustment"),
  v.literal("fee")
);

/**
 * Device type for device sessions
 */
export const deviceTypeValidator = v.union(
  v.literal("mobile"),
  v.literal("tablet"),
  v.literal("desktop")
);

// =============================================================================
// Subscription System Validators
// =============================================================================

/**
 * Subscription billing interval
 */
export const subscriptionIntervalValidator = v.union(
  v.literal("month"),
  v.literal("year")
);

/**
 * Subscription status (matches Stripe subscription statuses)
 */
export const subscriptionStatusValidator = v.union(
  v.literal("active"),
  v.literal("trialing"),
  v.literal("past_due"),
  v.literal("canceled"),
  v.literal("unpaid"),
  v.literal("incomplete"),
  v.literal("incomplete_expired"),
  v.literal("paused")
);

/**
 * Invoice status (matches Stripe invoice statuses)
 */
export const invoiceStatusValidator = v.union(
  v.literal("draft"),
  v.literal("open"),
  v.literal("paid"),
  v.literal("uncollectible"),
  v.literal("void")
);

// =============================================================================
// Spanish Invoicing System Validators
// =============================================================================

/**
 * Invoice series type - Spanish invoicing requires separate series for different document types
 * - simplified: Standard simplified invoices (Factura Simplificada - FS)
 * - rectificative: Correction/cancellation invoices (Factura Rectificativa - FR)
 */
export const invoiceSeriesTypeValidator = v.union(
  v.literal("simplified"),
  v.literal("full"),
  v.literal("rectificative")
);

/**
 * Invoice document type - type of invoice document (simplified, full, rectifying)
 * - simplified: Factura Simplificada (FS) - standard invoice for most transactions
 * - full: Factura completa (FC) - issued with the customer's fiscal data
 * - rectificative: Factura Rectificativa (FR) - correction/cancellation of previous invoice
 */
export const invoiceDocumentTypeValidator = v.union(
  v.literal("simplified"),
  v.literal("full"),
  v.literal("rectificative")
);

/**
 * Rectification type - how a rectificative invoice modifies the original
 * - full_cancellation: Complete cancellation of original invoice (negative amounts)
 * - correction: Partial correction of specific items or amounts
 */
export const rectificationTypeValidator = v.union(
  v.literal("full_cancellation"),
  v.literal("correction")
);

/**
 * Hash algorithm used for invoice chain verification
 * Currently only SHA-256 is supported (the algorithm VeriFactu record chaining uses; this is not a certified implementation)
 */
export const hashAlgorithmValidator = v.literal("SHA-256");

/**
 * Invoice audit event types - all invoicing events that are recorded
 * This log is NEVER deleted and provides evidence for tax inspections
 */
export const invoiceAuditEventTypeValidator = v.union(
  v.literal("invoice_created"), // New invoice issued
  v.literal("invoice_printed"), // Invoice printed/reprinted
  v.literal("invoice_rectified"), // Rectificative invoice created for this invoice
  v.literal("invoice_exported"), // Invoice included in an export
  v.literal("series_created"), // New invoice series created
  v.literal("fiscal_data_updated"), // Restaurant fiscal data changed
  v.literal("chain_validated"), // Hash chain validation passed
  v.literal("chain_validation_failed"), // Hash chain validation detected tampering
  v.literal("export_generated"), // Audit export generated for tax authorities
  v.literal("customer_data_added") // Customer NIF/name/address added to existing invoice
);

// =============================================================================
// Inventory System Validators
// =============================================================================

/**
 * Unit of measurement for ingredients in inventory system
 * Base units used for tracking stock levels and calculating costs
 */
export const ingredientUnitValidator = v.union(
  v.literal("g"), // Grams
  v.literal("kg"), // Kilograms
  v.literal("ml"), // Milliliters
  v.literal("l"), // Liters
  v.literal("unit"), // Individual units/pieces
  v.literal("portion"), // Portions (chef-defined)
  v.literal("oz"), // Ounces
  v.literal("lb"), // Pounds
  v.literal("fl_oz") // Fluid ounces
);

/**
 * Inventory adjustment type - categorizes the reason for stock change
 * - stock_in: Receiving new inventory from suppliers
 * - order_deduction: Automatic deduction when order is placed
 * - order_cancellation: Stock restoration when order is cancelled
 * - internal_consumption: Staff internal consumptions (e.g. employee meals)
 * - waste: Spoilage, damage, or other loss
 * - correction: Manual adjustment to correct inventory counts
 * - transfer: Moving stock between locations (future use)
 * - return: Items returned to inventory (e.g., order cancelled before prep)
 */
export const inventoryAdjustmentTypeValidator = v.union(
  v.literal("stock_in"),
  v.literal("order_deduction"),
  v.literal("order_cancellation"),
  v.literal("internal_consumption"),
  v.literal("waste"),
  v.literal("correction"),
  v.literal("transfer"),
  v.literal("return")
);

/**
 * Inventory reference type - what triggered the adjustment
 * - order: Adjustment linked to an order (deduction or return)
 * - internal_consumption: Adjustment linked to staff internal consumption
 * - manual: Staff manually adjusted inventory
 * - supplier_delivery: Stock received from supplier
 * - stocktake: Adjustment from physical inventory count
 * - system: Automatic system adjustment
 */
export const inventoryReferenceTypeValidator = v.union(
  v.literal("order"),
  v.literal("internal_consumption"),
  v.literal("manual"),
  v.literal("supplier_delivery"),
  v.literal("stocktake"),
  v.literal("system")
);

// =============================================================================
// Notification, Action Card, and Supporting System Validators
// =============================================================================

/**
 * Notification type enum values
 */
export const notificationTypeValidator = v.union(
  v.literal("order"),
  v.literal("system"),
  v.literal("warning"),
  v.literal("info"),
  v.literal("success"),
  v.literal("error")
);

/**
 * Notification priority enum values
 */
export const notificationPriorityValidator = v.union(
  v.literal("low"),
  v.literal("medium"),
  v.literal("high"),
  v.literal("urgent")
);

/**
 * Action card type enum values - types of onboarding/setup tasks
 */
export const actionCardTypeValidator = v.union(
  v.literal("stripe_onboarding"),
  v.literal("restaurant_info"),
  v.literal("restaurant_personalization"),
  v.literal("menu_items"),
  v.literal("tables_setup"),
  v.literal("custom"),
  v.literal("create_category"),
  v.literal("create_first_item"),
  v.literal("create_structured_menu"),
  v.literal("configure_stripe"),
  v.literal("add_multiple_tables"),
  v.literal("fiscal_data")
);

/**
 * Action card status enum values
 */
export const actionCardStatusValidator = v.union(
  v.literal("pending"),
  v.literal("in_progress"),
  v.literal("completed")
);

/**
 * Customer type enum values
 */
export const customerTypeValidator = v.union(
  v.literal("comensal"),
  v.literal("restaurant")
);

/**
 * Staff invitation status enum values
 */
export const invitationStatusValidator = v.union(
  v.literal("pending"),
  v.literal("accepted"),
  v.literal("expired"),
  v.literal("cancelled")
);

/**
 * Telemetry source type values.
 */
export const telemetrySourceValidator = v.union(
  v.literal("next_api"),
  v.literal("convex_query"),
  v.literal("browser")
);

/**
 * Web vitals metric names tracked by platform telemetry.
 */
export const webVitalMetricValidator = v.union(
  v.literal("lcp"),
  v.literal("inp"),
  v.literal("cls"),
  v.literal("fcp"),
  v.literal("ttfb")
);

/**
 * Provider cost connector names.
 */
export const providerCostSourceValidator = v.union(
  v.literal("stripe"),
  v.literal("vercel"),
  v.literal("convex")
);

/**
 * Provider connector status values.
 */
export const providerCostStatusValidator = v.union(
  v.literal("ok"),
  v.literal("error"),
  v.literal("unavailable")
);

/**
 * Restaurant support request categories.
 */
export const supportRequestCategoryValidator = v.union(
  v.literal("bug"),
  v.literal("question"),
  v.literal("feature")
);

/**
 * Restaurant support request statuses.
 */
export const supportRequestStatusValidator = v.union(
  v.literal("open"),
  v.literal("triaged"),
  v.literal("planned"),
  v.literal("in_progress"),
  v.literal("resolved"),
  v.literal("closed")
);

/**
 * Restaurant support request priority values.
 */
export const supportRequestPriorityValidator = v.union(
  v.literal("low"),
  v.literal("normal"),
  v.literal("high"),
  v.literal("urgent")
);

/**
 * Support request event types.
 */
export const supportRequestEventTypeValidator = v.union(
  v.literal("created"),
  v.literal("comment"),
  v.literal("admin_reply"),
  v.literal("status_changed"),
  v.literal("priority_changed")
);

/**
 * Support request actor types.
 */
export const supportRequestActorTypeValidator = v.union(
  v.literal("restaurant_user"),
  v.literal("platform_admin"),
  v.literal("system")
);

/**
 * Support request event visibility values.
 */
export const supportRequestEventVisibilityValidator = v.union(
  v.literal("restaurant"),
  v.literal("internal")
);

/**
 * Security rate limit status values.
 */
export const securityRateLimitStatusValidator = v.union(
  v.literal("active"),
  v.literal("blocked")
);

/**
 * Privacy consent types collected for tracking controls.
 */
export const privacyConsentTypeValidator = v.union(
  v.literal("analytics_tracking"),
  v.literal("session_replay")
);

/**
 * Privacy consent status values.
 */
export const privacyConsentStatusValidator = v.union(
  v.literal("granted"),
  v.literal("denied"),
  v.literal("withdrawn")
);

/**
 * Legal acceptance event types.
 */
export const legalAcceptanceTypeValidator = v.union(
  v.literal("terms_and_privacy")
);

/**
 * Data subject request right types.
 */
export const dataSubjectRequestTypeValidator = v.union(
  v.literal("access"),
  v.literal("rectification"),
  v.literal("erasure"),
  v.literal("portability"),
  v.literal("restriction"),
  v.literal("objection")
);

/**
 * Data subject request lifecycle statuses.
 */
export const dataSubjectRequestStatusValidator = v.union(
  v.literal("received"),
  v.literal("identity_verification_required"),
  v.literal("in_progress"),
  v.literal("completed"),
  v.literal("rejected")
);

/**
 * Retention action values.
 */
export const retentionActionValidator = v.union(
  v.literal("delete"),
  v.literal("anonymize")
);

/**
 * Retention execution mode values.
 */
export const retentionJobModeValidator = v.union(
  v.literal("dry_run"),
  v.literal("execute")
);

/**
 * Retention execution result statuses.
 */
export const retentionJobStatusValidator = v.union(
  v.literal("completed"),
  v.literal("failed")
);

/**
 * Supported webhook providers.
 */
export const webhookProviderValidator = v.union(
  v.literal("stripe"),
  v.literal("clerk")
);

/**
 * Webhook processing status values.
 */
export const webhookProcessingStatusValidator = v.union(
  v.literal("processing"),
  v.literal("processed"),
  v.literal("failed"),
  v.literal("ignored")
);

// =============================================================================
// Inventory System Validators
// =============================================================================

/**
 * Unit of measure for inventory items
 * Used for tracking ingredient quantities consistently
 */
export const unitOfMeasureValidator = v.union(
  v.literal("ml"), // Milliliters (liquids)
  v.literal("l"), // Liters (liquids)
  v.literal("g"), // Grams (solids)
  v.literal("kg"), // Kilograms (solids)
  v.literal("oz"), // Ounces
  v.literal("lb"), // Pounds
  v.literal("unit") // Individual units (e.g., eggs, lemons)
);

/**
 * Category classification for inventory ingredients
 * Helps organize ingredients and enables category-specific reporting
 */
export const ingredientCategoryValidator = v.union(
  v.literal("alcohol"), // Spirits, wine, beer
  v.literal("mixer"), // Sodas, juices, tonic
  v.literal("garnish"), // Limes, olives, cherries
  v.literal("produce"), // Fresh fruits and vegetables
  v.literal("meat"), // Beef, pork, poultry
  v.literal("seafood"), // Fish, shellfish
  v.literal("dairy"), // Milk, cheese, cream
  v.literal("bread"), // Bread, buns, tortillas
  v.literal("dry_goods"), // Pasta, rice, flour
  v.literal("spices"), // Seasonings, herbs
  v.literal("sauces"), // Ketchup, mayo, dressings
  v.literal("frozen"), // Frozen items
  v.literal("other") // Miscellaneous
);

/**
 * Type of inventory adjustment
 * Tracks how and why inventory levels changed
 */
export const adjustmentTypeValidator = v.union(
  v.literal("order_deduction"), // Automatic deduction from order fulfillment
  v.literal("order_cancellation"), // Stock restoration when order is cancelled
  v.literal("manual_adjustment"), // Manual staff adjustment
  v.literal("stock_in"), // New inventory received
  v.literal("waste"), // Prepared but not sold (expired prep, mistakes)
  v.literal("spoilage"), // Inventory that went bad before use
  v.literal("theft"), // Suspected or confirmed theft
  v.literal("recount"), // Physical inventory count correction
  v.literal("transfer"), // Transfer between locations/stations
  v.literal("other") // Other adjustments
);

/**
 * Reason for ingredient cost changes
 * Audit trail for cost tracking and supplier management
 */
export const costChangeReasonValidator = v.union(
  v.literal("purchase_order"), // Cost updated from purchase order
  v.literal("manual_update"), // Staff manually updated cost
  v.literal("supplier_change"), // Changed to different supplier
  v.literal("initial_creation") // First cost entry on ingredient creation
);

/**
 * Operation type for item options in recipes
 * Defines how an option affects the base ingredient usage
 */
export const optionOperationValidator = v.union(
  v.literal("add"), // Add additional ingredient (e.g., extra cheese)
  v.literal("replace"), // Replace base ingredient (e.g., substitute oat milk)
  v.literal("remove") // Remove ingredient from recipe (e.g., no onions)
);

/**
 * Unit of measurement for recipe yields
 * Used for specifying how much a recipe produces (e.g., "makes 4 portions")
 */
export const recipeYieldUnitValidator = v.union(
  v.literal("portion"), // Individual servings
  v.literal("unit"), // Individual units (e.g., cookies, burgers)
  v.literal("g"), // Grams
  v.literal("kg"), // Kilograms
  v.literal("ml"), // Milliliters
  v.literal("l"), // Liters
  v.literal("oz"), // Ounces
  v.literal("lb"), // Pounds
  v.literal("fl_oz") // Fluid ounces
);

// =============================================================================
// Register Closing System Validators
// =============================================================================

/**
 * Register shift status enum values
 */
export const registerShiftStatusValidator = v.union(
  v.literal("open"),
  v.literal("closed")
);

/**
 * Register report type enum values
 */
export const registerReportTypeValidator = v.union(
  v.literal("x"),
  v.literal("z")
);

/**
 * Cash denomination breakdown for register closings (Euro bills and coins)
 * Stores the count of each denomination during cash counting (arqueo de caja)
 */
export const cashDenominationBreakdownValidator = v.object({
  bill_500: v.number(),
  bill_200: v.number(),
  bill_100: v.number(),
  bill_50: v.number(),
  bill_20: v.number(),
  bill_10: v.number(),
  bill_5: v.number(),
  coin_2: v.number(),
  coin_1: v.number(),
  coin_050: v.number(),
  coin_020: v.number(),
  coin_010: v.number(),
  coin_005: v.number(),
  coin_002: v.number(),
  coin_001: v.number(),
});

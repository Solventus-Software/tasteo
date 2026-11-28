/* eslint-disable @typescript-eslint/no-unused-vars */
import { defineTable } from "convex/server";
import { v } from "convex/values";
import * as validators from "./schemaValidators";

const {
  staffPermissionsValidator,
  staffRoleValidator,
  languageCodeValidator,
  inventoryAdjustmentTypeValidator,
  inventoryReferenceTypeValidator,
  notificationTypeValidator,
  notificationPriorityValidator,
  actionCardTypeValidator,
  actionCardStatusValidator,
  customerTypeValidator,
  invitationStatusValidator,
  telemetrySourceValidator,
  webVitalMetricValidator,
  providerCostSourceValidator,
  providerCostStatusValidator,
  supportRequestCategoryValidator,
  supportRequestStatusValidator,
  supportRequestPriorityValidator,
  supportRequestEventTypeValidator,
  supportRequestActorTypeValidator,
  supportRequestEventVisibilityValidator,
  securityRateLimitStatusValidator,
  privacyConsentTypeValidator,
  privacyConsentStatusValidator,
  legalAcceptanceTypeValidator,
  dataSubjectRequestTypeValidator,
  dataSubjectRequestStatusValidator,
  retentionActionValidator,
  retentionJobModeValidator,
  retentionJobStatusValidator,
  webhookProviderValidator,
  webhookProcessingStatusValidator,
  costChangeReasonValidator,
  optionOperationValidator,
  registerShiftStatusValidator,
  registerReportTypeValidator,
  cashDenominationBreakdownValidator,
} = validators;

export const schemaTablesPart2b = {
  option_recipe_items: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"), // Denormalized for efficient queries
    item_option_id: v.id("item_options"), // Reference to the option this modifies

    // Operation type
    operation: optionOperationValidator, // 'add' | 'replace' | 'remove'

    // Ingredient references
    ingredient_id: v.id("ingredients"), // The ingredient being added/used as replacement
    replaces_ingredient_id: v.optional(v.id("ingredients")), // For 'replace' operation: the ingredient being replaced

    // Quantity used (in the ingredient's base_unit)
    quantity: v.number(), // Amount of ingredient needed (0 for 'remove' operations)

    // Cost tracking (all in cents for precision)
    cost_at_time: v.number(), // Ingredient cost per unit when added (in cents)
    custom_shrinkage_rate: v.optional(v.number()), // Override ingredient's default shrinkage (decimal, e.g., 0.10 = 10%)

    // Calculated costs (all in cents for precision)
    ingredient_cost: v.number(), // cost_at_time * quantity (in cents)
    shrinkage_cost: v.number(), // ingredient_cost * shrinkage_rate (in cents)
    total_cost: v.number(), // ingredient_cost + shrinkage_cost (in cents)

    // Ordering
    sort_order: v.number(), // Display order within option recipe

    // Notes
    notes: v.optional(v.string()), // Preparation notes for this ingredient modification

    // Timestamps
    created_at: v.number(), // Unix timestamp in milliseconds
    updated_at: v.number(), // Unix timestamp in milliseconds
  })
    .index("by_item_option_id", ["item_option_id"])
    .index("by_ingredient_id", ["ingredient_id"])
    .index("by_restaurant_id", ["restaurant_id"]),

  /**
   * Ingredient Cost History table - tracks cost changes over time for ingredients
   *
   * This table enables cost trend analysis and historical reporting for inventory management.
   * Each entry records a cost change event with the old and new values, providing
   * a complete audit trail of ingredient pricing.
   *
   * Primary lookups: ingredient_id (all history for an ingredient),
   * ingredient_id + effective_date (history within date range)
   */
  ingredient_cost_history: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"), // Denormalized for efficient queries
    ingredient_id: v.id("ingredients"), // Reference to the ingredient

    // Cost change tracking (all amounts in cents for precision)
    old_cost_per_unit: v.number(), // Previous cost per unit in cents
    new_cost_per_unit: v.number(), // New cost per unit in cents
    cost_change_percent: v.number(), // Percentage change: ((new - old) / old) * 100

    // Change metadata
    change_reason: costChangeReasonValidator, // 'purchase_order' | 'manual_update' | 'supplier_change' | 'initial_creation'
    changed_by: v.optional(v.id("users")), // Staff member who made the change (optional for system changes)
    notes: v.optional(v.string()), // Additional context about the change

    // Timing
    effective_date: v.number(), // Unix timestamp when the new cost became effective

    // Timestamps
    created_at: v.number(),
  })
    .index("by_ingredient_id", ["ingredient_id"])
    .index("by_ingredient_and_date", ["ingredient_id", "effective_date"]),

  // ===========================================================================
  // Notification, Action Card, and Supporting System Tables
  // ===========================================================================

  /**
   * Restaurant Notifications table - in-app notifications for restaurant staff
   *
   * Primary lookups: restaurant_id + is_read (unread notifications), created_at (pagination)
   * Contains notification content, type, priority, and read status
   */
  restaurant_notifications: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),
    user_id: v.optional(v.id("users")), // Optional: for user-targeted notifications

    // Notification content
    title: v.string(),
    message: v.string(),

    // Classification
    notification_type: notificationTypeValidator, // order, system, warning, info, success, error
    priority: notificationPriorityValidator, // low, medium, high, urgent

    // Read status
    is_read: v.boolean(), // Default: false
    read_at: v.optional(v.number()), // Unix timestamp when marked as read

    // Action links (optional)
    action_url: v.optional(v.string()), // URL to navigate to when clicked
    action_text: v.optional(v.string()), // Button/link text

    // Additional data
    metadata: v.optional(v.any()), // JSON object with contextual data (orderId, tableId, amount, etc.)

    // Expiration and deduplication
    expires_at: v.optional(v.number()), // Unix timestamp for auto-cleanup
    idempotency_key: v.optional(v.string()), // For duplicate prevention

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_read", ["restaurant_id", "is_read"])
    .index("by_restaurant_and_created", ["restaurant_id", "created_at"])
    .index("by_user_id", ["user_id"])
    .index("by_expires_at", ["expires_at"])
    .index("by_idempotency_key", ["idempotency_key"]),

  /**
   * Restaurant Action Cards table - onboarding and setup task tracking
   *
   * Tracks setup tasks/action cards that guide restaurant owners through initial configuration.
   * Supports parent-child relationships for sub-tasks and workflow grouping.
   */
  restaurant_action_cards: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),

    // Card identification
    card_type: actionCardTypeValidator, // Type of setup task

    // Status tracking
    status: actionCardStatusValidator, // pending, in_progress, completed
    priority: v.number(), // Sort order priority (lower = higher priority)

    // Content (base language, translations in separate table)
    title: v.string(),
    description: v.string(),

    // Action configuration
    action_url: v.optional(v.string()), // URL to navigate to
    action_text: v.string(), // Button/link text

    // Additional data
    metadata: v.optional(v.any()), // JSON object for additional configuration

    // Completion tracking
    completed_at: v.optional(v.number()), // Unix timestamp when completed

    // Sub-task support
    is_sub_task: v.optional(v.boolean()), // Whether this is a sub-task
    parent_id: v.optional(v.id("restaurant_action_cards")), // Parent card for sub-tasks
    step_order: v.optional(v.number()), // Order within parent (for sub-tasks)
    group_key: v.optional(v.string()), // Workflow grouping key

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_status", ["restaurant_id", "status"])
    .index("by_restaurant_status_priority", ["restaurant_id", "status", "priority"])
    .index("by_parent_id", ["parent_id"])
    .index("by_group_key", ["group_key"])
    .index("by_card_type", ["card_type"]),

  /**
   * Action Card Translations table - i18n support for action card content
   *
   * Stores translated title, description, and action text for multi-language support.
   */
  action_card_translations: defineTable({
    // Foreign keys
    action_card_id: v.id("restaurant_action_cards"),

    // Translation data
    language_code: languageCodeValidator, // es, en, fr, de, it, pt
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    action_text: v.optional(v.string()),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_action_card_id", ["action_card_id"])
    .index("by_action_card_and_language", ["action_card_id", "language_code"]),

  /**
   * Customers table - guest customer records for order tracking
   *
   * Stores basic customer information for guests who place orders.
   * Email is the unique identifier for customer deduplication.
   */
  customers: defineTable({
    // Tenant. Optional until legacy rows are backfilled; every new row has it.
    restaurant_id: v.optional(v.id("restaurants")),
    // Customer identification
    email: v.string(), // Lowercase normalized, unique per restaurant

    // Customer type
    customer_type: customerTypeValidator, // comensal (diner) or restaurant

    // Timestamps
    created_at: v.number(),
  })
    .index("by_email", ["email"])
    .index("by_customer_type", ["customer_type"])
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_email", ["restaurant_id", "email"]),

  /**
   * Restaurant Operating Hours table - business hours configuration
   *
   * Stores operating hours for each day of the week.
   * One entry per restaurant per day (0-6, Sunday-Saturday).
   */
  restaurant_operating_hours: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),

    // Day configuration
    day_of_week: v.number(), // 0 = Sunday, 1 = Monday, ..., 6 = Saturday

    // Hours (HH:MM format as strings)
    open_time: v.optional(v.string()), // e.g., "09:00"
    close_time: v.optional(v.string()), // e.g., "22:00"

    // Special flags
    is_closed: v.boolean(), // Whether restaurant is closed this day
    is_24_hours: v.boolean(), // Whether restaurant is open 24 hours

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_day", ["restaurant_id", "day_of_week"]),

  /**
   * Staff Invitations table - pending staff invitation tracking
   *
   * Tracks invitations sent to potential staff members before they accept.
   * Token is used for secure invitation acceptance.
   */
  staff_invitations: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),
    invited_by: v.id("users"), // Staff member who sent the invitation

    // Invitation details
    email: v.string(), // Lowercase normalized
    role: staffRoleValidator, // admin, restaurant_owner, manager, employee
    permissions: staffPermissionsValidator, // Permission flags

    // Acceptance token
    token: v.string(), // Hash of the emailed token
    link_seed: v.optional(v.string()), // Derives the copyable link; cleared to revoke it

    // Status tracking
    status: invitationStatusValidator, // pending, accepted, expired, cancelled

    // Timing
    expires_at: v.number(), // Unix timestamp when invitation expires
    accepted_at: v.optional(v.number()), // Unix timestamp when accepted

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_token", ["token"])
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_status", ["restaurant_id", "status"])
    .index("by_restaurant_and_email", ["restaurant_id", "email"])
    .index("by_email", ["email"])
    .index("by_expires_at", ["expires_at"])
    .index("by_invited_by", ["invited_by"]),

  /**
   * Invitation Exchange Tokens table - one-time short-lived tokens.
   *
   * Used to exchange long-lived invitation URL tokens for ephemeral tokens
   * consumed by the acceptance flow.
   */
  invitation_exchange_tokens: defineTable({
    invitation_id: v.id("staff_invitations"),
    token_hash: v.string(),
    expires_at: v.number(),
    consumed_at: v.optional(v.number()),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_invitation_id", ["invitation_id"])
    .index("by_token_hash", ["token_hash"])
    .index("by_expires_at", ["expires_at"]),

  /**
   * Platform admin audit logs table.
   */
  platform_admin_audit_logs: defineTable({
    actor_user_id: v.id("users"),
    action: v.string(),
    target_type: v.string(),
    target_id: v.optional(v.string()),
    reason: v.optional(v.string()),
    before: v.optional(v.any()),
    after: v.optional(v.any()),
    metadata: v.optional(v.any()),
    created_at: v.number(),
  })
    .index("by_actor_user_id", ["actor_user_id"])
    .index("by_created_at", ["created_at"]),

  /**
   * Client owner invites table - onboarding invites managed by platform admins.
   */
  client_owner_invites: defineTable({
    email: v.string(),
    invited_by: v.id("users"),
    restaurant_name: v.string(),
    notes: v.optional(v.string()),
    locale: v.optional(v.string()),
    token: v.string(),
    link_seed: v.optional(v.string()),
    status: invitationStatusValidator,
    expires_at: v.number(),
    accepted_at: v.optional(v.number()),
    accepted_user_id: v.optional(v.id("users")),
    created_restaurant_id: v.optional(v.id("restaurants")),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_token", ["token"])
    .index("by_email", ["email"])
    .index("by_status", ["status"])
    .index("by_invited_by", ["invited_by"])
    .index("by_created_restaurant_id", ["created_restaurant_id"])
    .index("by_expires_at", ["expires_at"]),

  /**
   * Client invitation exchange tokens table - short-lived invite exchange tokens.
   */
  client_invitation_exchange_tokens: defineTable({
    invite_id: v.string(),
    token_hash: v.string(),
    expires_at: v.number(),
    consumed_at: v.optional(v.number()),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_invite_id", ["invite_id"])
    .index("by_token_hash", ["token_hash"])
    .index("by_expires_at", ["expires_at"]),

  /**
   * Aggregated request telemetry by minute and identity dimensions.
   */
  platform_request_minute_metrics: defineTable({
    restaurant_id: v.optional(v.id("restaurants")),
    source: telemetrySourceValidator,
    route_key: v.string(),
    method: v.string(),
    identity_key: v.string(),
    minute_bucket: v.number(),
    request_count: v.number(),
    error_count: v.number(),
    client_error_count: v.number(),
    server_error_count: v.number(),
    slow_count: v.number(),
    total_duration_ms: v.number(),
    latency_lt_100_count: v.number(),
    latency_100_300_count: v.number(),
    latency_300_1000_count: v.number(),
    latency_1000_3000_count: v.number(),
    latency_gte_3000_count: v.number(),
    latency_histogram: v.optional(v.any()),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_bucket_identity", ["minute_bucket", "identity_key"])
    .index("by_restaurant_and_minute", ["restaurant_id", "minute_bucket"])
    .index("by_minute_bucket", ["minute_bucket"]),

  /**
   * Web-vital measurements emitted by browser clients.
   */
  platform_web_vital_events: defineTable({
    restaurant_id: v.optional(v.id("restaurants")),
    metric: webVitalMetricValidator,
    value: v.number(),
    source: v.optional(telemetrySourceValidator),
    user_id: v.optional(v.id("users")),
    rating: v.optional(v.string()),
    route_key: v.optional(v.string()),
    metadata: v.optional(v.any()),
    created_at: v.number(),
  })
    .index("by_restaurant_and_created", ["restaurant_id", "created_at"])
    .index("by_created_at", ["created_at"]),

  /**
   * Client runtime errors captured from browser telemetry.
   */
  platform_client_error_events: defineTable({
    restaurant_id: v.optional(v.id("restaurants")),
    fingerprint: v.optional(v.string()),
    source: v.optional(telemetrySourceValidator),
    user_id: v.optional(v.id("users")),
    severity: v.optional(v.string()),
    route_key: v.optional(v.string()),
    message: v.string(),
    stack: v.optional(v.string()),
    metadata: v.optional(v.any()),
    created_at: v.number(),
  })
    .index("by_restaurant_and_created", ["restaurant_id", "created_at"])
    .index("by_fingerprint_and_created", ["fingerprint", "created_at"])
    .index("by_created_at", ["created_at"]),

  /**
   * Provider cost snapshots captured from billing backends.
   */
  platform_provider_cost_snapshots: defineTable({
    provider: providerCostSourceValidator,
    status: providerCostStatusValidator,
    from: v.optional(v.number()),
    to: v.optional(v.number()),
    period_start: v.optional(v.number()),
    period_end: v.optional(v.number()),
    currency: v.optional(v.string()),
    cost_cents: v.optional(v.number()),
    projected_month_end_cents: v.optional(v.number()),
    gross_volume_cents: v.optional(v.number()),
    refunds_cents: v.optional(v.number()),
    stripe_fees_cents: v.optional(v.number()),
    net_volume_cents: v.optional(v.number()),
    transaction_count: v.optional(v.number()),
    error_message: v.optional(v.string()),
    metadata: v.optional(v.any()),
    created_at: v.number(),
    updated_at: v.optional(v.number()),
  })
    .index("by_provider_and_created", ["provider", "created_at"])
    .index("by_created_at", ["created_at"]),

  /**
   * Restaurant support requests table.
   */
  restaurant_support_requests: defineTable({
    restaurant_id: v.id("restaurants"),
    requester_user_id: v.id("users"),
    category: supportRequestCategoryValidator,
    status: supportRequestStatusValidator,
    priority: supportRequestPriorityValidator,
    subject: v.string(),
    body: v.optional(v.string()),
    metadata: v.optional(v.any()),
    assigned_to_user_id: v.optional(v.id("users")),
    first_response_at: v.optional(v.number()),
    resolved_at: v.optional(v.number()),
    last_event_at: v.number(),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_status", ["status"])
    .index("by_priority", ["priority"])
    .index("by_last_event_at", ["last_event_at"])
    .index("by_created_at", ["created_at"]),

  /**
   * Support request event log.
   */
  restaurant_support_request_events: defineTable({
    request_id: v.id("restaurant_support_requests"),
    actor_user_id: v.optional(v.id("users")),
    actor_type: supportRequestActorTypeValidator,
    event_type: supportRequestEventTypeValidator,
    visibility: supportRequestEventVisibilityValidator,
    body: v.optional(v.string()),
    metadata: v.optional(v.any()),
    created_at: v.number(),
  })
    .index("by_request_and_created", ["request_id", "created_at"])
    .index("by_created_at", ["created_at"]),

  /**
   * Security Rate Limits table - persistent counters for abuse controls.
   *
   * Tracks request buckets by scope and hashed key to enforce server-side
   * throttling on abuse-prone public endpoints.
   */
  security_rate_limits: defineTable({
    scope: v.string(), // Logical limiter scope (e.g., "users.checkEmailExists")
    key_hash: v.string(), // HMAC-hashed identifier (email/IP/device/global key)
    status: securityRateLimitStatusValidator, // active | blocked

    // Window and threshold configuration captured per bucket for auditability
    window_ms: v.number(),
    max_attempts: v.number(),
    count: v.number(),

    // Timing
    window_started_at: v.number(),
    last_seen_at: v.number(),
    blocked_until: v.optional(v.number()),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_scope_and_key", ["scope", "key_hash"])
    .index("by_last_seen_at", ["last_seen_at"])
    .index("by_blocked_until", ["blocked_until"]),

  /**
   * Security Events table - append-only abuse/security telemetry.
   */
  security_events: defineTable({
    event_type: v.string(),
    scope: v.optional(v.string()),
    key_hash: v.optional(v.string()),
    metadata: v.optional(v.any()),
    created_at: v.number(),
  })
    .index("by_event_type", ["event_type"])
    .index("by_created_at", ["created_at"])
    .index("by_scope_and_created", ["scope", "created_at"]),

  /**
   * Privacy Consent Events table - auditable tracking consent records.
   */
  privacy_consent_events: defineTable({
    consent_type: privacyConsentTypeValidator, // analytics_tracking | session_replay
    status: privacyConsentStatusValidator, // granted | denied | withdrawn
    policy_version: v.string(),
    locale: v.string(),
    source_flow: v.string(),
    legal_text_checksum: v.string(),

    // Optional correlation
    restaurant_slug: v.optional(v.string()),
    user_id: v.optional(v.id("users")),
    guest_token_hash: v.optional(v.string()),

    // Timestamp (append-only)
    created_at: v.number(),
  })
    .index("by_user_id", ["user_id"])
    .index("by_guest_token_hash", ["guest_token_hash"])
    .index("by_restaurant_slug", ["restaurant_slug"])
    .index("by_created_at", ["created_at"]),

  /**
   * Legal Acceptance Events table - proof of terms/privacy acceptance.
   */
  legal_acceptance_events: defineTable({
    email: v.string(), // Lowercase normalized
    user_id: v.optional(v.id("users")),
    acceptance_type: legalAcceptanceTypeValidator, // terms_and_privacy
    accepted: v.boolean(),
    policy_version: v.string(),
    locale: v.string(),
    source_flow: v.string(),
    legal_text_checksum: v.string(),
    accepted_at: v.number(),
    metadata: v.optional(v.any()),
    created_at: v.number(),
  })
    .index("by_email", ["email"])
    .index("by_user_id", ["user_id"])
    .index("by_type_and_created", ["acceptance_type", "created_at"]),

  /**
   * Data Subject Requests table - GDPR/LOPDGDD rights workflow.
   */
  data_subject_requests: defineTable({
    request_reference: v.string(), // Public-safe tracking reference
    request_type: dataSubjectRequestTypeValidator,
    status: dataSubjectRequestStatusValidator,

    // Subject identification
    email: v.string(), // Lowercase normalized
    user_id: v.optional(v.id("users")),
    restaurant_id: v.optional(v.id("restaurants")),
    locale: v.optional(v.string()),

    // Request content
    details: v.optional(v.string()),
    response_summary: v.optional(v.string()),
    rejection_reason: v.optional(v.string()),

    // Verification + legal hold
    identity_verified_at: v.optional(v.number()),
    verification_method: v.optional(v.string()),
    legal_hold_active: v.optional(v.boolean()),

    // SLA timing
    due_at: v.number(),
    completed_at: v.optional(v.number()),

    // Timestamps
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_reference", ["request_reference"])
    .index("by_email", ["email"])
    .index("by_user_id", ["user_id"])
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_status", ["status"])
    .index("by_due_at", ["due_at"]),

  /**
   * Data Subject Request Events table - immutable DSAR audit trail.
   */
  data_subject_request_events: defineTable({
    request_id: v.id("data_subject_requests"),
    actor_user_id: v.optional(v.id("users")),
    event_type: v.string(),
    notes: v.optional(v.string()),
    metadata: v.optional(v.any()),
    created_at: v.number(),
  })
    .index("by_request_id", ["request_id"])
    .index("by_request_and_created", ["request_id", "created_at"]),

  /**
   * Retention Policies table - table/purpose-based retention configuration.
   */
  retention_policies: defineTable({
    restaurant_id: v.optional(v.id("restaurants")),
    table_name: v.string(),
    purpose: v.string(),
    retention_days: v.number(),
    action: retentionActionValidator, // delete | anonymize
    is_active: v.boolean(),
    legal_hold_exempt: v.optional(v.boolean()),
    created_by: v.optional(v.id("users")),
    updated_by: v.optional(v.id("users")),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_table_name", ["table_name"])
    .index("by_restaurant_and_table", ["restaurant_id", "table_name"]),

  /**
   * Retention Job Runs table - execution evidence for retention controls.
   */
  retention_job_runs: defineTable({
    restaurant_id: v.optional(v.id("restaurants")),
    policy_id: v.optional(v.id("retention_policies")),
    mode: retentionJobModeValidator, // dry_run | execute
    status: retentionJobStatusValidator, // completed | failed
    summary: v.optional(v.any()),
    error: v.optional(v.string()),
    triggered_by: v.optional(v.id("users")),
    created_at: v.number(),
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_policy_id", ["policy_id"])
    .index("by_created_at", ["created_at"]),

  /**
   * Processed Webhook Events table - provider event dedupe and replay defense.
   */
  processed_webhook_events: defineTable({
    provider: webhookProviderValidator, // stripe | clerk
    event_id: v.string(),
    event_type: v.string(),
    status: webhookProcessingStatusValidator,
    delivery_count: v.number(),
    first_seen_at: v.number(),
    last_seen_at: v.number(),
    processed_at: v.optional(v.number()),
    last_error: v.optional(v.string()),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_provider_and_event_id", ["provider", "event_id"])
    .index("by_status", ["status"])
    .index("by_provider_and_last_seen", ["provider", "last_seen_at"]),

  /**
   * Activity Logs table - audit trail for restaurant actions
   *
   * Records significant actions taken by staff members for audit purposes.
   * Used for activity feeds and debugging/support.
   */
  activity_logs: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),
    user_id: v.id("users"), // Staff member who performed the action

    // Action details
    action: v.string(), // Action type (e.g., "staff_added", "menu_updated", "order_created")
    resource_type: v.string(), // Type of affected resource (e.g., "staff_member", "menu_item", "order")
    resource_id: v.optional(v.string()), // ID of the affected resource (as string for flexibility)

    // Additional context
    details: v.optional(v.any()), // JSON object with additional context

    // Timestamp
    created_at: v.number(),
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_created", ["restaurant_id", "created_at"])
    .index("by_user_id", ["user_id"])
    .index("by_user_and_created", ["user_id", "created_at"])
    .index("by_resource", ["resource_type", "resource_id"])
    .index("by_action", ["action"]),

  /**
   * Restaurant DB Transaction Logs table - low-level write audit trail.
   *
   * Captures database writes (insert, patch, replace, delete) executed inside
   * Convex mutations for restaurant-scoped data. This table is append-only and
   * intended for forensic debugging (for example, tracing when a table record
   * was modified or deleted).
   */
  restaurant_db_transaction_logs: defineTable({
    // Ownership scope
    restaurant_id: v.id("restaurants"),

    // Operation context
    mutation_source: v.union(v.literal("public"), v.literal("internal")),
    transaction_id: v.string(), // Groups all writes performed in one mutation execution
    operation_index: v.number(), // Sequential index within the transaction
    operation: v.union(
      v.literal("insert"),
      v.literal("patch"),
      v.literal("replace"),
      v.literal("delete")
    ),

    // Target document metadata
    table_name: v.string(),
    document_id: v.optional(v.string()),

    // Actor metadata (if authenticated)
    actor_user_id: v.optional(v.id("users")),
    actor_subject: v.optional(v.string()), // Clerk subject / token identity

    // Change snapshots
    payload: v.optional(v.any()), // Incoming write payload
    before: v.optional(v.any()), // Document snapshot before mutation write
    after: v.optional(v.any()), // Document snapshot after mutation write

    // Timestamp
    created_at: v.number(),
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_created", ["restaurant_id", "created_at"])
    .index("by_restaurant_and_table", ["restaurant_id", "table_name"])
    .index("by_restaurant_and_document", ["restaurant_id", "document_id"])
    .index("by_transaction_id", ["transaction_id"]),

  // ===========================================================================
  // Inventory System Tables
  // ===========================================================================

  /**
   * Inventory Adjustments table - audit log for all stock changes
   *
   * This table is an APPEND-ONLY audit log. Records are NEVER deleted to maintain
   * complete audit trail for compliance purposes. All stock changes (increases
   * and decreases) are recorded here, including:
   * - stock_in: Receiving new inventory
   * - order_deduction: When items are used for orders
   * - internal_consumption: Staff internal consumptions
   * - waste: Spoilage or damaged goods
   * - correction: Manual inventory adjustments
   * - transfer: Moving stock between locations
   * - return: Items returned to inventory
   *
   * quantity_change is a SIGNED NUMBER:
   * - Positive values indicate stock increase (stock_in, return)
   * - Negative values indicate stock decrease (order_deduction, internal_consumption, waste)
   *
   * Primary lookups: restaurant_id (all adjustments), ingredient_id (ingredient history),
   * restaurant + date range (reporting), reference type + id (order tracing)
   */
  inventory_adjustments: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),
    ingredient_id: v.id("ingredients"), // Reference to ingredient being adjusted (ingredients table to be created in future task)

    // Adjustment classification
    adjustment_type: inventoryAdjustmentTypeValidator, // stock_in, order_deduction, internal_consumption, waste, correction, transfer, return

    // Quantity tracking (SIGNED - positive for increases, negative for decreases)
    quantity_change: v.number(), // Signed number: +10 for adding, -5 for removing
    previous_quantity: v.number(), // Stock level before adjustment
    new_quantity: v.number(), // Stock level after adjustment (previous + change)

    // Reference to what triggered the adjustment
    reference_type: inventoryReferenceTypeValidator, // order, internal_consumption, manual, supplier_delivery, stocktake, system
    reference_id: v.optional(v.string()), // ID of the related entity (order ID, delivery ID, etc.)

    // Details
    notes: v.optional(v.string()), // Additional notes about the adjustment

    // Audit
    performed_by: v.optional(v.id("users")), // Staff member who made the adjustment (optional for system adjustments)

    // Timestamp (IMMUTABLE - this is an audit log)
    created_at: v.number(), // Unix timestamp in milliseconds
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_ingredient_id", ["ingredient_id"])
    .index("by_created_at", ["created_at"])
    .index("by_restaurant_and_date", ["restaurant_id", "created_at"])
    .index("by_restaurant_type_and_date", ["restaurant_id", "adjustment_type", "created_at"])
    .index("by_ingredient_and_date", ["ingredient_id", "created_at"])
    .index("by_reference", ["reference_type", "reference_id"]),

  // ===========================================================================
  // Register Closing System Tables
  // ===========================================================================

  /**
   * Register Shifts table - tracks cash register open/close cycles
   *
   * Each shift represents a period where the register is open for business.
   * At most one shift can be open per restaurant at any time.
   * Orders are associated to shifts by timestamp range (opened_at to closed_at).
   */
  register_shifts: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),

    // Shift identification
    shift_number: v.number(), // Sequential per restaurant

    // Status
    status: registerShiftStatusValidator,

    // Opening
    opening_cash: v.number(), // Fondo de caja in cents
    opened_by: v.id("users"),
    opened_at: v.number(), // Unix timestamp in milliseconds

    // Closing (populated when shift is closed)
    closing_cash_counted: v.optional(v.number()), // Counted cash in cents
    closing_cash_expected: v.optional(v.number()), // Expected cash in cents
    closing_difference: v.optional(v.number()), // Difference (counted - expected) in cents
    closing_card_counted: v.optional(v.number()), // Counted card total in cents (from terminal)
    closing_card_expected: v.optional(v.number()), // Expected card total in cents (system)
    closing_card_difference: v.optional(v.number()), // Difference (counted - expected) in cents
    closed_by: v.optional(v.id("users")),
    closed_at: v.optional(v.number()), // Unix timestamp in milliseconds

    // Cash denomination breakdown (Z close only)
    cash_denomination_breakdown: v.optional(cashDenominationBreakdownValidator),

    // Snapshot totals (populated on close)
    subtotal: v.optional(v.number()), // Gross sales before discounts in cents
    total_sales: v.optional(v.number()), // Net total sales in cents (subtotal - discounts)
    total_orders: v.optional(v.number()),
    sales_cash: v.optional(v.number()), // Net cash sales in cents (after discounts on cash orders)
    sales_card: v.optional(v.number()), // Net card sales in cents (after discounts on card orders)
    card_tips_total: v.optional(v.number()), // Card tips collected in cents
    sales_digital: v.optional(v.number()), // Net digital sales in cents
    cash_exits_total: v.optional(v.number()), // Manual cash exits in cents
    cash_entries_total: v.optional(v.number()), // Manual cash entries in cents
    refunds_total: v.optional(v.number()), // Total refunds in cents
    refunds_cash: v.optional(v.number()), // Cash refunds in cents
    refunds_card: v.optional(v.number()), // Card refunds in cents (reduce expected card)
    discount_total: v.optional(v.number()), // Total discounts in cents
    discount_cash: v.optional(v.number()), // Discounts applied to cash orders
    discount_card: v.optional(v.number()), // Discounts applied to card orders
    total_tax: v.optional(v.number()), // Total tax in cents
    internal_consumption_total_cost: v.optional(v.number()), // Internal consumption COGS in cents
    internal_consumption_total_value: v.optional(v.number()), // Internal consumption nominal value in cents
    internal_consumption_paid_value_total: v.optional(v.number()), // Internal consumption value actually paid by staff in cents
    internal_consumption_unpaid_value_total: v.optional(v.number()), // Internal consumption value not charged to staff in cents
    internal_consumption_count: v.optional(v.number()), // Number of internal consumption records
    internal_consumption_paid_count: v.optional(v.number()), // Number of paid internal consumption records
    internal_consumption_unpaid_count: v.optional(v.number()), // Number of unpaid internal consumption records
    summary_source: v.optional(v.string()), // "ledger" (step 5+) or "legacy" (created_at window)
    force_close_reason: v.optional(v.string()), // Set when closed despite open sessions / unpaid orders

    // Notes
    notes: v.optional(v.string()),
  })
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_restaurant_and_status", ["restaurant_id", "status"])
    .index("by_restaurant_and_opened_at", ["restaurant_id", "opened_at"]),

  /**
   * Register Reports table - X and Z report snapshots
   *
   * X reports are non-destructive snapshots taken during a shift.
   * Z reports are generated when a shift is closed.
   */
  register_reports: defineTable({
    // Foreign keys
    restaurant_id: v.id("restaurants"),
    shift_id: v.id("register_shifts"),

    // Report type
    report_type: registerReportTypeValidator,

    // Audit
    generated_by: v.id("users"),
    generated_at: v.number(), // Unix timestamp in milliseconds

    // Sales snapshot
    subtotal: v.optional(v.number()), // Gross sales before discounts in cents
    total_sales: v.number(), // Net total sales in cents (subtotal - discounts)
    total_orders: v.number(),
    sales_cash: v.number(), // Net cash sales in cents (after discounts on cash orders)
    sales_card: v.number(), // Net card sales in cents (after discounts on card orders)
    sales_digital: v.number(), // Net digital sales in cents
    cash_exits_total: v.optional(v.number()), // Manual cash exits in cents
    cash_entries_total: v.optional(v.number()), // Manual cash entries in cents
    refunds_total: v.number(), // Total refunds in cents
    refunds_cash: v.number(), // Cash refunds in cents
    refunds_card: v.optional(v.number()), // Card refunds in cents
    discount_total: v.number(), // Total discounts in cents
    discount_cash: v.optional(v.number()), // Discounts applied to cash orders
    discount_card: v.optional(v.number()), // Discounts applied to card orders
    total_tax: v.number(), // Total tax in cents
    internal_consumption_total_cost: v.optional(v.number()), // Internal consumption COGS in cents
    internal_consumption_total_value: v.optional(v.number()), // Internal consumption nominal value in cents
    internal_consumption_paid_value_total: v.optional(v.number()), // Internal consumption value actually paid by staff in cents
    internal_consumption_unpaid_value_total: v.optional(v.number()), // Internal consumption value not charged to staff in cents
    internal_consumption_count: v.optional(v.number()), // Number of internal consumption records
    internal_consumption_paid_count: v.optional(v.number()), // Number of paid internal consumption records
    internal_consumption_unpaid_count: v.optional(v.number()), // Number of unpaid internal consumption records

    // Cash reconciliation
    opening_cash: v.number(), // Opening cash in cents
    expected_cash: v.number(), // Expected cash = opening + cash sales - cash refunds
    counted_cash: v.optional(v.number()), // Counted cash (Z reports only)
    difference: v.optional(v.number()), // Difference (counted - expected, Z reports only)
    expected_card: v.optional(v.number()), // Expected card total (sales_card + card tips)
    counted_card: v.optional(v.number()), // Counted card total from terminal (Z reports only)
    card_difference: v.optional(v.number()), // Difference (counted - expected, Z reports only)
    card_tips_total: v.optional(v.number()), // Card tips collected in cents

    // Cash denomination breakdown (Z reports only)
    cash_denomination_breakdown: v.optional(cashDenominationBreakdownValidator),

    // Metrics
    average_ticket: v.number(), // Average ticket in cents
    summary_source: v.optional(v.string()), // "ledger" or "legacy"

    // Notes
    notes: v.optional(v.string()),
  })
    .index("by_shift_id", ["shift_id"])
    .index("by_shift_and_type", ["shift_id", "report_type"])
    .index("by_restaurant_and_generated_at", ["restaurant_id", "generated_at"]),

  /**
   * Register cash exits table - manual cash outflows during a shift.
   */
  register_cash_exits: defineTable({
    restaurant_id: v.id("restaurants"),
    shift_id: v.id("register_shifts"),
    amount: v.number(),
    description: v.string(),
    notes: v.optional(v.string()),
    created_by: v.id("users"),
    created_at: v.number(),
  })
    .index("by_shift_id", ["shift_id"])
    .index("by_created_at", ["created_at"])
    .index("by_restaurant_and_created_at", ["restaurant_id", "created_at"]),

  /**
   * Register cash entries table - manual cash inflows during a shift.
   * Examples: change from bank, transfers between registers, external deposits.
   */
  register_cash_entries: defineTable({
    restaurant_id: v.id("restaurants"),
    shift_id: v.id("register_shifts"),
    amount: v.number(),
    description: v.string(),
    notes: v.optional(v.string()),
    created_by: v.id("users"),
    created_at: v.number(),
  })
    .index("by_shift_id", ["shift_id"])
    .index("by_created_at", ["created_at"])
    .index("by_restaurant_and_created_at", ["restaurant_id", "created_at"]),

  /**
   * Register internal consumptions table - staff internal consumptions during a shift.
   *
   * Tracks internal staff consumption (e.g. coffee, sandwich) with optional cost/price
   * overrides and keeps shift-level accounting aligned with stock deductions.
   */
  register_internal_consumptions: defineTable({
    restaurant_id: v.id("restaurants"),
    shift_id: v.id("register_shifts"),
    item_id: v.id("items"),
    item_name: v.string(), // Snapshot at time of record
    consumed_by_user_id: v.optional(v.id("users")), // Employee who consumed
    consumed_by_name: v.optional(v.string()), // Employee name snapshot
    is_paid_by_employee: v.optional(v.boolean()), // Whether this consumption was charged to employee
    quantity: v.number(), // Units consumed
    unit_cost: v.number(), // Cost per unit in cents (can be overridden)
    unit_price: v.number(), // Nominal sale price per unit in cents (can be overridden)
    total_cost: v.number(), // unit_cost * quantity in cents
    total_value: v.number(), // unit_price * quantity in cents
    cost_overridden: v.boolean(),
    price_overridden: v.boolean(),
    notes: v.optional(v.string()),
    created_by: v.id("users"),
    created_at: v.number(),
  })
    .index("by_shift_id", ["shift_id"])
    .index("by_restaurant_and_created_at", ["restaurant_id", "created_at"])
    .index("by_item_id", ["item_id"]),

  /**
   * Files table - tracks uploaded files in Convex storage
   *
   * Stores metadata about uploaded files including images for menus,
   * avatars, and restaurant personalization.
   * Links to Convex storage via storage_id.
   */
} as const;

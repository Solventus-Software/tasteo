import { defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * Domain event infrastructure tables (docs/domain/DOMAIN_SPEC.md section 2).
 *
 * `domain_events` is the append-only record of every business fact the
 * application services emit. Ledgers such as `inventory_adjustments`,
 * `order_history` and `invoice_audit_log` stay as context-specific views; this
 * table is the cross-context audit trail and the replay source for projections.
 *
 * `policy_failures` records asynchronous policies that threw, so an unsent
 * email or a missed low-stock alert is visible and replayable instead of
 * disappearing inside a scheduled function.
 *
 * Neither table is read by any POS screen. Client bundles and subscriptions are
 * unaffected (spec section 12, client budget).
 */

export const domainActorValidator = v.union(
  v.object({ kind: v.literal("user"), userId: v.id("users") }),
  v.object({ kind: v.literal("guest"), sessionId: v.id("table_sessions") }),
  v.object({ kind: v.literal("system"), source: v.string() })
);

export const policyFailureStatusValidator = v.union(
  v.literal("pending"),
  v.literal("retrying"),
  v.literal("dead"),
  v.literal("resolved")
);

export const schemaTablesDomain = {
  domain_events: defineTable({
    // Tenant. Platform-level facts (user signup, platform admin actions) have none.
    restaurant_id: v.optional(v.id("restaurants")),

    // Aggregate the fact belongs to, e.g. ("order", "<orders id>").
    aggregate_type: v.string(),
    aggregate_id: v.string(),

    // Past-tense fact name, e.g. "OrderPaid". See spec section 6.
    fact: v.string(),

    // Fact payload. Shape is owned by the emitting context and versioned.
    payload: v.any(),
    payload_version: v.number(),

    // Who caused it. Never null.
    actor: domainActorValidator,

    // When it happened (UTC epoch ms) and what request it belongs to.
    occurred_at: v.number(),
    correlation_id: v.optional(v.string()),

    // Open register shift at the time, when one exists. Lets Register fold the
    // ledger by shift instead of by wall-clock window.
    shift_id: v.optional(v.id("register_shifts")),

    // Natural idempotency key, e.g. "order:<id>:committed". A second emit with
    // the same key is a no-op.
    event_key: v.optional(v.string()),
  })
    .index("by_restaurant_and_time", ["restaurant_id", "occurred_at"])
    .index("by_restaurant_fact_and_time", ["restaurant_id", "fact", "occurred_at"])
    .index("by_aggregate", ["aggregate_type", "aggregate_id"])
    .index("by_event_key", ["event_key"])
    .index("by_shift", ["shift_id"]),

  policy_failures: defineTable({
    event_id: v.id("domain_events"),
    restaurant_id: v.optional(v.id("restaurants")),
    fact: v.string(),
    policy: v.string(),

    status: policyFailureStatusValidator,
    attempts: v.number(),
    last_error: v.string(),

    first_failed_at: v.number(),
    last_failed_at: v.number(),
    next_attempt_at: v.optional(v.number()),
    resolved_at: v.optional(v.number()),
  })
    .index("by_status_and_next_attempt", ["status", "next_attempt_at"])
    .index("by_event_and_policy", ["event_id", "policy"])
    .index("by_restaurant_and_time", ["restaurant_id", "last_failed_at"]),

  /**
   * Daily per-ingredient usage (spec step 9): one row per restaurant ×
   * ingredient × calendar day in the restaurant timezone, folded from
   * `inventory_adjustments` by the `inventory.fold-daily-usage` policy.
   * Analytics read this instead of the ledger.
   */
  inventory_daily_usage: defineTable({
    restaurant_id: v.id("restaurants"),
    ingredient_id: v.id("ingredients"),
    day: v.string(), // YYYY-MM-DD in the restaurant timezone
    day_start: v.number(), // ms, start of that day

    deducted_quantity: v.number(), // order_deduction + internal_consumption (positive)
    restored_quantity: v.number(), // order_cancellation
    received_quantity: v.number(), // stock_in + return
    waste_quantity: v.number(),
    waste_cost_cents: v.number(), // at the ingredient cost when folded
    waste_count: v.number(),
    correction_quantity: v.number(), // correction + transfer, signed net
    adjustment_count: v.number(),

    updated_at: v.number(),
  })
    .index("by_restaurant_and_day", ["restaurant_id", "day"])
    .index("by_restaurant_ingredient_and_day", ["restaurant_id", "ingredient_id", "day"]),

  /**
   * Early-access waiting list: a restaurant on the free menu tier asked for a
   * locked feature. One row per restaurant and feature; `current_tool` is the
   * optional answer to "What do you use today to take orders?".
   */
  feature_interest: defineTable({
    restaurant_id: v.id("restaurants"),
    user_id: v.id("users"),
    feature: v.union(
      v.literal("ordering"),
      v.literal("tables"),
      v.literal("kitchen"),
      v.literal("payments"),
      v.literal("invoicing"),
      v.literal("staff"),
      v.literal("inventory"),
      v.literal("analytics")
    ),
    current_tool: v.optional(v.string()),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_restaurant_and_feature", ["restaurant_id", "feature"])
    .index("by_created_at", ["created_at"]),
};

/**
 * Domain event runtime functions.
 *
 * `runAsyncPolicy` executes one asynchronous policy for one stored event. It is
 * scheduled by `emit` (convex/lib/domain/events.ts) and by its own retry path.
 * Failures are recorded in `policy_failures` and retried with exponential
 * backoff; after MAX_ATTEMPTS the row is marked `dead` and stays visible until
 * someone resolves it with `retryPolicyFailure`.
 *
 * Spec: docs/domain/DOMAIN_SPEC.md section 2 (decision 4).
 */
import { v } from "convex/values";
import { internalMutation, mutation, query, type MutationCtx } from "./lib/server";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { requirePlatformAdmin } from "./lib/platformAdmin";
import { getAsyncPolicy } from "./lib/domain";

const MAX_ATTEMPTS = 5;
const BACKOFF_MS = [0, 30_000, 120_000, 600_000, 3_600_000];

export const runAsyncPolicy = internalMutation({
  args: {
    eventId: v.id("domain_events"),
    policy: v.string(),
    attempt: v.number(),
  },
  handler: async (ctx, args) => {
    const event = await ctx.db.get(args.eventId);
    if (!event) {
      console.error(`[domain] runAsyncPolicy: event ${args.eventId} not found`);
      return { status: "missing_event" as const };
    }

    const handler = getAsyncPolicy(event.fact, args.policy);
    if (!handler) {
      console.error(`[domain] runAsyncPolicy: no policy "${args.policy}" for ${event.fact}`);
      return { status: "missing_policy" as const };
    }

    const existingFailure = await ctx.db
      .query("policy_failures")
      .withIndex("by_event_and_policy", (q) =>
        q.eq("event_id", args.eventId).eq("policy", args.policy)
      )
      .unique();

    try {
      await handler(ctx, event, { attempt: args.attempt });
      if (existingFailure && existingFailure.status !== "resolved") {
        await ctx.db.patch(existingFailure._id, {
          status: "resolved",
          resolved_at: Date.now(),
          next_attempt_at: undefined,
        });
      }
      return { status: "ok" as const };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(
        `[domain] policy "${args.policy}" failed for ${event.fact} (${args.eventId}) attempt ${args.attempt}/${MAX_ATTEMPTS}: ${message}`
      );
      return recordPolicyFailure(ctx, {
        eventId: args.eventId,
        restaurantId: event.restaurant_id,
        fact: event.fact,
        policy: args.policy,
        attempt: args.attempt,
        message,
      });
    }
  },
});

/**
 * Record one failed attempt of a policy and schedule the next one with
 * backoff, or mark the failure dead. Shared by the mutation runner above and
 * by actions that a policy delegated to (emails), through
 * `recordAsyncPolicyFailure`.
 */
async function recordPolicyFailure(
  ctx: MutationCtx,
  args: {
    eventId: Id<"domain_events">;
    restaurantId?: Id<"restaurants">;
    fact: string;
    policy: string;
    attempt: number;
    message: string;
    /** No retry can help (missing configuration, invalid recipient). */
    fatal?: boolean;
  }
): Promise<{ status: "dead" | "retrying" }> {
  const now = Date.now();
  const attempts = args.attempt;
  const exhausted = args.fatal === true || attempts >= MAX_ATTEMPTS;
  const nextAttemptAt = exhausted ? undefined : now + BACKOFF_MS[Math.min(attempts, BACKOFF_MS.length - 1)];

  const existingFailure = await ctx.db
    .query("policy_failures")
    .withIndex("by_event_and_policy", (q) => q.eq("event_id", args.eventId).eq("policy", args.policy))
    .unique();

  if (existingFailure) {
    await ctx.db.patch(existingFailure._id, {
      status: exhausted ? "dead" : "retrying",
      attempts,
      last_error: args.message,
      last_failed_at: now,
      next_attempt_at: nextAttemptAt,
    });
  } else {
    await ctx.db.insert("policy_failures", {
      event_id: args.eventId,
      restaurant_id: args.restaurantId,
      fact: args.fact,
      policy: args.policy,
      status: exhausted ? "dead" : "retrying",
      attempts,
      last_error: args.message,
      first_failed_at: now,
      last_failed_at: now,
      next_attempt_at: nextAttemptAt,
    });
  }

  if (!exhausted && nextAttemptAt !== undefined) {
    await ctx.scheduler.runAt(nextAttemptAt, internal.domain.runAsyncPolicy, {
      eventId: args.eventId,
      policy: args.policy,
      attempt: attempts + 1,
    });
  }

  return { status: exhausted ? "dead" : "retrying" };
}

/**
 * Called by an action that a policy scheduled (e.g. an email send) when it
 * fails, so the failure lands in `policy_failures` and retries through the
 * same path as an in-mutation failure.
 */
export const recordAsyncPolicyFailure = internalMutation({
  args: {
    eventId: v.id("domain_events"),
    policy: v.string(),
    attempt: v.number(),
    error: v.string(),
    fatal: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const event = await ctx.db.get(args.eventId);
    if (!event) return { status: "missing_event" as const };
    console.error(`[domain] action for policy "${args.policy}" failed (${event.fact}, attempt ${args.attempt}): ${args.error}`);
    return recordPolicyFailure(ctx, {
      eventId: args.eventId,
      restaurantId: event.restaurant_id,
      fact: event.fact,
      policy: args.policy,
      attempt: args.attempt,
      message: args.error,
      fatal: args.fatal,
    });
  },
});

/**
 * Platform admin: re-run a dead or retrying policy immediately.
 */
export const retryPolicyFailure = mutation({
  args: { failureId: v.id("policy_failures") },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);
    const failure = await ctx.db.get(args.failureId);
    if (!failure) return { scheduled: false };
    await ctx.db.patch(failure._id, { status: "retrying", next_attempt_at: Date.now() });
    await ctx.scheduler.runAfter(0, internal.domain.runAsyncPolicy, {
      eventId: failure.event_id,
      policy: failure.policy,
      attempt: 1,
    });
    return { scheduled: true };
  },
});

/** Platform admin: policies that failed and are waiting for a retry or a person. */
export const listPolicyFailures = query({
  args: {},
  handler: async (ctx) => {
    await requirePlatformAdmin(ctx);
    const rows = (
      await Promise.all(
        (["dead", "retrying"] as const).map((status) =>
          ctx.db
            .query("policy_failures")
            .withIndex("by_status_and_next_attempt", (q) => q.eq("status", status))
            .order("desc")
            .take(100)
        )
      )
    ).flat();
    return Promise.all(
      rows.map(async (row) => ({
        _id: row._id,
        status: row.status,
        fact: row.fact,
        policy: row.policy,
        attempts: row.attempts,
        lastError: row.last_error,
        lastFailedAt: row.last_failed_at,
        nextAttemptAt: row.next_attempt_at,
        restaurantName: row.restaurant_id ? (await ctx.db.get(row.restaurant_id))?.name : undefined,
      }))
    );
  },
});

/** Platform admin: rebuild a restaurant's inventory aggregate from its ledger. */
export const rebuildInventoryUsage = mutation({
  args: { restaurantId: v.id("restaurants") },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);
    await ctx.scheduler.runAfter(0, internal.inventoryAnalytics.rebuildDailyUsageInternal, {
      restaurantId: args.restaurantId,
    });
    return { scheduled: true };
  },
});

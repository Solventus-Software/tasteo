/**
 * Retention sweep (spec 6.7 RetentionRun): bounded, indexed deletes per table.
 * Scheduled from `convex/retention.ts`; see that file for the cron contract.
 */
import type { MutationCtx } from "../../../_generated/server";

const DAY_MS = 24 * 60 * 60 * 1000;
export const RETENTION_BATCH = 500;

export const RETENTION_DAYS = {
  security_events: 90,
  processed_webhook_events: 90,
  device_sessions_after_expiry: 7,
  notifications_after_expiry: 0,
  exchange_tokens_after_expiry: 1,
  policy_failures_resolved: 30,
  security_rate_limits_idle: 2,
} as const;

type Counts = Record<string, number>;

async function deleteBatch<T extends { _id: { __tableName: string } }>(
  ctx: MutationCtx,
  rows: T[],
  counts: Counts,
  key: string
): Promise<boolean> {
  for (const row of rows) {
    await ctx.db.delete(row._id as never);
  }
  counts[key] = (counts[key] ?? 0) + rows.length;
  return rows.length >= RETENTION_BATCH;
}

export async function runRetentionSweep(ctx: MutationCtx, now = Date.now()): Promise<{ deleted: Counts; more: boolean }> {
  const counts: Counts = {};
  let more = false;

  more =
    (await deleteBatch(
      ctx,
      await ctx.db
        .query("security_events")
        .withIndex("by_created_at", (q) => q.lt("created_at", now - RETENTION_DAYS.security_events * DAY_MS))
        .take(RETENTION_BATCH),
      counts,
      "security_events"
    )) || more;

  for (const provider of ["stripe", "clerk"] as const) {
    more =
      (await deleteBatch(
        ctx,
        await ctx.db
          .query("processed_webhook_events")
          .withIndex("by_provider_and_last_seen", (q) =>
            q.eq("provider", provider).lt("last_seen_at", now - RETENTION_DAYS.processed_webhook_events * DAY_MS)
          )
          .take(RETENTION_BATCH),
        counts,
        `processed_webhook_events.${provider}`
      )) || more;
  }

  more =
    (await deleteBatch(
      ctx,
      await ctx.db
        .query("device_sessions")
        .withIndex("by_expires_at", (q) => q.lt("expires_at", now - RETENTION_DAYS.device_sessions_after_expiry * DAY_MS))
        .take(RETENTION_BATCH),
      counts,
      "device_sessions"
    )) || more;

  more =
    (await deleteBatch(
      ctx,
      await ctx.db
        .query("restaurant_notifications")
        .withIndex("by_expires_at", (q) => q.lt("expires_at", now - RETENTION_DAYS.notifications_after_expiry * DAY_MS))
        .take(RETENTION_BATCH),
      counts,
      "restaurant_notifications"
    )) || more;

  more =
    (await deleteBatch(
      ctx,
      await ctx.db
        .query("invitation_exchange_tokens")
        .withIndex("by_expires_at", (q) => q.lt("expires_at", now - RETENTION_DAYS.exchange_tokens_after_expiry * DAY_MS))
        .take(RETENTION_BATCH),
      counts,
      "invitation_exchange_tokens"
    )) || more;

  more =
    (await deleteBatch(
      ctx,
      await ctx.db
        .query("client_invitation_exchange_tokens")
        .withIndex("by_expires_at", (q) => q.lt("expires_at", now - RETENTION_DAYS.exchange_tokens_after_expiry * DAY_MS))
        .take(RETENTION_BATCH),
      counts,
      "client_invitation_exchange_tokens"
    )) || more;

  // A rate-limit window is at most an hour; an idle row is a fresh start.
  more =
    (await deleteBatch(
      ctx,
      await ctx.db
        .query("security_rate_limits")
        .withIndex("by_last_seen_at", (q) => q.lt("last_seen_at", now - RETENTION_DAYS.security_rate_limits_idle * DAY_MS))
        .take(RETENTION_BATCH),
      counts,
      "security_rate_limits"
    )) || more;

  // Resolved policy failures are noise after a month; dead ones stay visible.
  const resolved = await ctx.db
    .query("policy_failures")
    .withIndex("by_status_and_next_attempt", (q) => q.eq("status", "resolved"))
    .take(RETENTION_BATCH);
  const staleResolved = resolved.filter(
    (row) => (row.resolved_at ?? row.last_failed_at) < now - RETENTION_DAYS.policy_failures_resolved * DAY_MS
  );
  more = (await deleteBatch(ctx, staleResolved, counts, "policy_failures")) || more;

  return { deleted: counts, more };
}

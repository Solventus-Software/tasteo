/**
 * Retention sweep (spec 6.7 RetentionRun).
 *
 * One daily cron walks every table with a time index, deletes rows past their
 * retention in bounded batches, and reschedules itself while any table still
 * had a full batch. Nothing here reads a whole table.
 *
 * Tables deliberately not swept: audit and consent evidence
 * (`platform_admin_audit_logs`, `legal_acceptance_events`, `privacy_consent_events`),
 * `domain_events` (the fact log) and `activity_logs` (staff-visible history).
 */
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./lib/server";
import { runRetentionSweep } from "./lib/domain";

export const runRetentionSweepInternal = internalMutation({
  args: { now: v.optional(v.number()), continuation: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const result = await runRetentionSweep(ctx, args.now);
    const continuation = (args.continuation ?? 0) + 1;
    // A full batch means more rows are waiting; keep going in a fresh
    // mutation instead of one long one. Capped so a bug cannot loop forever.
    if (result.more && continuation < 50) {
      await ctx.scheduler.runAfter(30_000, internal.retention.runRetentionSweepInternal, {
        now: args.now,
        continuation,
      });
    }
    return { ...result, continuation };
  },
});

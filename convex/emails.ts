/**
 * Transactional email actions. Scheduled by policies; never called by the
 * browser. Failures are reported to `internal.domain.recordAsyncPolicyFailure`
 * so they land in `policy_failures` and retry with the policy's backoff. An
 * installation without email skips them: that is a choice, not a failure.
 */
import { v } from "convex/values";
import { internalAction } from "./lib/server";
import type { ActionCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { deliverEmail } from "./lib/email/deliver";
import { platformEmailHtml, staffInvitationHtml, staffInvitationSubject } from "./lib/emailTemplates";
import { staffInvitationUrl } from "./lib/invitationTokens";

const policyArgs = {
  eventId: v.id("domain_events"),
  policy: v.string(),
  attempt: v.number(),
};

async function sendForPolicy(
  ctx: ActionCtx,
  source: { eventId: Id<"domain_events">; policy: string; attempt: number },
  email: { to: string[]; subject: string; html: string }
): Promise<{ sent: boolean }> {
  const delivery = await deliverEmail(ctx, email);
  if (delivery.status === "failed") {
    await ctx.runMutation(internal.domain.recordAsyncPolicyFailure, {
      eventId: source.eventId,
      policy: source.policy,
      attempt: source.attempt,
      error: delivery.error,
      fatal: delivery.fatal,
    });
  }
  return { sent: delivery.status === "sent" };
}

export const sendStaffInvitationEmail = internalAction({
  args: {
    ...policyArgs,
    to: v.string(),
    invitedByName: v.string(),
    restaurantName: v.string(),
    role: v.string(),
    invitationToken: v.string(),
    expiresInDays: v.number(),
  },
  handler: async (ctx, args): Promise<{ sent: boolean }> =>
    sendForPolicy(ctx, args, {
      to: [args.to],
      subject: staffInvitationSubject(args.restaurantName),
      html: staffInvitationHtml({
        invitedByName: args.invitedByName,
        restaurantName: args.restaurantName,
        role: args.role,
        invitationUrl: staffInvitationUrl(args.invitationToken),
        expiresInDays: args.expiresInDays,
      }),
    }),
});

/** Client-owner invitations and support conversations (platform policies). */
export const sendPlatformEmail = internalAction({
  args: {
    ...policyArgs,
    to: v.array(v.string()),
    subject: v.string(),
    heading: v.string(),
    paragraphs: v.array(v.string()),
    action: v.optional(v.object({ label: v.string(), url: v.string() })),
  },
  handler: async (ctx, args): Promise<{ sent: boolean }> =>
    sendForPolicy(ctx, args, { to: args.to, subject: args.subject, html: platformEmailHtml(args) }),
});

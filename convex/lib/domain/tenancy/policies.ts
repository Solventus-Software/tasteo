/**
 * Tenancy policies (spec 6.7).
 *
 *   StaffInvited / StaffInvitationResent → async: mint the token and send the
 *   invitation email from the server. The browser used to do this after the
 *   mutation, with no retry and with the raw token round-tripping through it.
 *
 * The policy runs in a mutation: it patches the token hash, then schedules the
 * email action with the raw token as an argument (scheduler arguments are not
 * our tables and are gone once the action ran). If the action fails it reports
 * through `internal.domain.recordAsyncPolicyFailure`, which retries this
 * policy with backoff; every retry mints a new token, so the mail that finally
 * arrives always carries a live link.
 */
import type { Id } from "../../../_generated/dataModel";
import { internal } from "../../../_generated/api";
import { registerAsyncPolicy } from "../events";
import { INVITATION_TTL_DAYS, issueInvitationToken } from "./service";

const ROLE_DISPLAY: Record<string, string> = {
  admin: "Administrator",
  restaurant_owner: "Restaurant Owner",
  manager: "Manager",
  employee: "Employee",
};

export const SEND_INVITATION_EMAIL_POLICY = "tenancy.send-invitation-email";

async function sendInvitationEmail(
  ctx: Parameters<Parameters<typeof registerAsyncPolicy>[2]>[0],
  event: Parameters<Parameters<typeof registerAsyncPolicy>[2]>[1],
  meta: { attempt: number }
) {
  const invitation = await ctx.db.get(event.aggregate_id as Id<"staff_invitations">);
  // Cancelled or accepted in the meantime: nothing to send.
  if (!invitation || invitation.status !== "pending") return;
  const restaurant = await ctx.db.get(invitation.restaurant_id);
  const invitedBy = await ctx.db.get(invitation.invited_by);
  const { token } = await issueInvitationToken(ctx, invitation._id);
  await ctx.scheduler.runAfter(0, internal.emails.sendStaffInvitationEmail, {
    eventId: event._id,
    policy: SEND_INVITATION_EMAIL_POLICY,
    attempt: meta.attempt,
    to: invitation.email,
    invitedByName: `${invitedBy?.first_name ?? ""} ${invitedBy?.last_name ?? ""}`.trim() || "A team member",
    restaurantName: restaurant?.name ?? "the restaurant",
    role: ROLE_DISPLAY[invitation.role] ?? invitation.role,
    invitationToken: token,
    expiresInDays: INVITATION_TTL_DAYS,
  });
}

registerAsyncPolicy("StaffInvited", SEND_INVITATION_EMAIL_POLICY, sendInvitationEmail);
registerAsyncPolicy("StaffInvitationResent", SEND_INVITATION_EMAIL_POLICY, sendInvitationEmail);

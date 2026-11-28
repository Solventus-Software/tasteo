/**
 * Platform policies: emails to client owners and support conversations. All
 * asynchronous, sent by the server, retried through `policy_failures`.
 *
 *   ClientOwnerInvited       → mint the token and email the invitation
 *   SupportRequestCreated    → notify the support inbox
 *   SupportRequestUpdated    → notify the requester (restaurant-visible only)
 */
import type { Id } from "../../../_generated/dataModel";
import type { MutationCtx } from "../../../_generated/server";
import { internal } from "../../../_generated/api";
import { clientInvitationUrl, generateInvitationToken, hashInvitationToken } from "../../invitationTokens";
import { CLIENT_OWNER_INVITE_TTL_DAYS } from "./service";
import { emit, registerAsyncPolicy, type Actor, type StoredEvent } from "../events";

export interface SupportRequestUpdatedPayload {
  updateType: "status" | "reply";
  status?: string;
  message?: string;
}

export async function recordClientOwnerInvited(ctx: MutationCtx, inviteId: Id<"client_owner_invites">, actor: Actor) {
  await emit(ctx, {
    fact: "ClientOwnerInvited",
    aggregateType: "client_owner_invite",
    aggregateId: inviteId,
    actor,
    payload: {},
  });
}

export async function recordSupportRequest(
  ctx: MutationCtx,
  args: {
    requestId: Id<"restaurant_support_requests">;
    restaurantId: Id<"restaurants">;
    actor: Actor;
    update?: SupportRequestUpdatedPayload;
  }
) {
  await emit(ctx, {
    fact: args.update ? "SupportRequestUpdated" : "SupportRequestCreated",
    aggregateType: "support_request",
    aggregateId: args.requestId,
    restaurantId: args.restaurantId,
    actor: args.actor,
    payload: args.update ?? {},
  });
}

function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || process.env.BASE_URL || "http://localhost:3000";
}

async function scheduleEmail(
  ctx: MutationCtx,
  event: StoredEvent,
  policy: string,
  attempt: number,
  message: {
    to: string[];
    subject: string;
    heading: string;
    paragraphs: string[];
    action?: { label: string; url: string };
  }
) {
  await ctx.scheduler.runAfter(0, internal.emails.sendPlatformEmail, {
    eventId: event._id,
    policy,
    attempt,
    ...message,
  });
}

export const CLIENT_INVITE_EMAIL_POLICY = "platform.send-client-invite";

registerAsyncPolicy("ClientOwnerInvited", CLIENT_INVITE_EMAIL_POLICY, async (ctx, event, meta) => {
  const invite = await ctx.db.get(event.aggregate_id as Id<"client_owner_invites">);
  if (!invite || invite.status !== "pending") return;
  // Every attempt mints a token, so the mail that arrives carries a live link.
  const token = generateInvitationToken();
  const now = Date.now();
  await ctx.db.patch(invite._id, {
    token: await hashInvitationToken(token),
    expires_at: now + CLIENT_OWNER_INVITE_TTL_DAYS * 24 * 60 * 60 * 1000,
    updated_at: now,
  });
  await scheduleEmail(ctx, event, CLIENT_INVITE_EMAIL_POLICY, meta.attempt, {
    to: [invite.email],
    subject: `Owner invitation for ${invite.restaurant_name} on Tasteo`,
    heading: `You're invited to set up ${invite.restaurant_name}`,
    paragraphs: [
      `You have been invited to manage ${invite.restaurant_name} on Tasteo as its owner.`,
      `This link expires in ${CLIENT_OWNER_INVITE_TTL_DAYS} days. If you were not expecting it you can ignore this email.`,
    ],
    action: { label: "Accept invitation", url: clientInvitationUrl(token) },
  });
});

export const SUPPORT_CREATED_EMAIL_POLICY = "platform.notify-support-inbox";

registerAsyncPolicy("SupportRequestCreated", SUPPORT_CREATED_EMAIL_POLICY, async (ctx, event, meta) => {
  const to = (process.env.PLATFORM_SUPPORT_EMAILS ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  const request = await ctx.db.get(event.aggregate_id as Id<"restaurant_support_requests">);
  // No inbox configured: the request still shows in the admin screen.
  if (!request || to.length === 0) return;
  const restaurant = await ctx.db.get(request.restaurant_id);
  const requester = await ctx.db.get(request.requester_user_id);
  await scheduleEmail(ctx, event, SUPPORT_CREATED_EMAIL_POLICY, meta.attempt, {
    to,
    subject: `[Tasteo Support] New request: ${request.subject}`,
    heading: request.subject,
    paragraphs: [
      `${restaurant?.name ?? "A restaurant"} · ${request.category} · ${requester?.email ?? "unknown requester"}`,
      request.body ?? "",
    ],
    action: { label: "Open request", url: `${appUrl()}/admin/support?requestId=${request._id}` },
  });
});

export const SUPPORT_UPDATED_EMAIL_POLICY = "platform.notify-requester";

registerAsyncPolicy("SupportRequestUpdated", SUPPORT_UPDATED_EMAIL_POLICY, async (ctx, event, meta) => {
  const request = await ctx.db.get(event.aggregate_id as Id<"restaurant_support_requests">);
  const requester = request ? await ctx.db.get(request.requester_user_id) : null;
  if (!request || !requester?.email) return;
  const update = event.payload as SupportRequestUpdatedPayload;
  await scheduleEmail(ctx, event, SUPPORT_UPDATED_EMAIL_POLICY, meta.attempt, {
    to: [requester.email],
    subject: `[Tasteo Support] Update: ${request.subject}`,
    heading: request.subject,
    paragraphs: [
      update.updateType === "status"
        ? `Your request is now ${(update.status ?? "").replace(/_/g, " ")}.`
        : "The support team replied to your request.",
      update.message ?? "",
    ],
    action: { label: "View request", url: `${appUrl()}/dashboard/analytics?supportRequestId=${request._id}` },
  });
});

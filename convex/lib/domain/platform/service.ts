import { ConvexError } from "convex/values";
import type { Doc } from "../../../_generated/dataModel";
import type { MutationCtx } from "../../../_generated/server";
import { generateInvitationToken, invitationLinkToken } from "../../invitationTokens";

export const CLIENT_OWNER_INVITE_TTL_DAYS = 7;

/**
 * The copyable link token of a client invite: the same one every time until it
 * is resent. An invite whose time ran out gets a new one and more time.
 */
export async function clientOwnerInviteLink(
  ctx: MutationCtx,
  invite: Doc<"client_owner_invites">
): Promise<{ token: string; expiresAt: number; issued: boolean }> {
  if (invite.status !== "pending" && invite.status !== "expired") {
    throw new ConvexError({ code: "BAD_REQUEST", message: `Invite is ${invite.status}` });
  }
  const now = Date.now();
  const lapsed = invite.status === "expired" || invite.expires_at < now;
  if (invite.link_seed && !lapsed) {
    return {
      token: await invitationLinkToken(invite._id, invite.link_seed),
      expiresAt: invite.expires_at,
      issued: false,
    };
  }
  const seed = generateInvitationToken();
  const expiresAt = lapsed ? now + CLIENT_OWNER_INVITE_TTL_DAYS * 24 * 60 * 60 * 1000 : invite.expires_at;
  await ctx.db.patch(invite._id, { link_seed: seed, status: "pending", expires_at: expiresAt, updated_at: now });
  return { token: await invitationLinkToken(invite._id, seed), expiresAt, issued: true };
}

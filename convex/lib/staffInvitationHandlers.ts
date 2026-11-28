import { ConvexError } from "convex/values";
import { Doc, Id } from "../_generated/dataModel";
import { MutationCtx, QueryCtx } from "../lib/server";
import { checkResourceLimit } from "./featureGates";
import {
  generateInvitationToken,
  hashInvitationToken,
  isValidLinkToken,
  linkTokenInvitationId,
  staffInvitationUrl,
} from "./invitationTokens";
import { type PermissionSet, requirePermission, type StaffRole } from "./permissions";
import { requireCurrentUser } from "./auth";
import { emit } from "./domain";
import { INVITATION_TTL_DAYS, invitationLink } from "./domain/tenancy/service";
import { emailEnabled } from "./serviceConfig";

const INVITATION_EXCHANGE_TTL_MS = 15 * 60 * 1000;

export async function findInvitationByRawToken(
  ctx: QueryCtx | MutationCtx,
  rawToken: string
): Promise<Doc<"staff_invitations"> | null> {
  const normalizedToken = rawToken.trim();
  if (!normalizedToken) {
    return null;
  }

  const linkedId = linkTokenInvitationId(normalizedToken);
  if (linkedId) {
    const id = ctx.db.normalizeId("staff_invitations", linkedId);
    const invitation = id ? await ctx.db.get(id) : null;
    const valid = invitation && (await isValidLinkToken(normalizedToken, invitation._id, invitation.link_seed));
    return valid ? invitation : null;
  }

  const tokenHash = await hashInvitationToken(normalizedToken);
  return await ctx.db
    .query("staff_invitations")
    .withIndex("by_token", (q) => q.eq("token", tokenHash))
    .unique();
}

export async function findInvitationExchangeByToken(
  ctx: QueryCtx | MutationCtx,
  exchangeToken: string
): Promise<Doc<"invitation_exchange_tokens"> | null> {
  const normalizedToken = exchangeToken.trim();
  if (!normalizedToken) {
    return null;
  }

  const tokenHash = await hashInvitationToken(normalizedToken);
  return await ctx.db
    .query("invitation_exchange_tokens")
    .withIndex("by_token_hash", (q) => q.eq("token_hash", tokenHash))
    .unique();
}

export async function formatInvitationForPublicView(
  ctx: QueryCtx | MutationCtx,
  invitation: Doc<"staff_invitations">
) {
  const isExpiredByTime = invitation.expires_at < Date.now();
  const effectiveStatus =
    isExpiredByTime && invitation.status === "pending" ? "expired" : invitation.status;

  if (effectiveStatus === "expired" || effectiveStatus === "cancelled") {
    return {
      _id: invitation._id,
      status: effectiveStatus as "expired" | "cancelled",
    };
  }

  const restaurant = await ctx.db.get(invitation.restaurant_id);

  return {
    _id: invitation._id,
    email: invitation.email,
    role: invitation.role,
    permissions: invitation.permissions,
    status: effectiveStatus,
    expires_at: invitation.expires_at,
    restaurant: restaurant
      ? {
          _id: restaurant._id,
          name: restaurant.name,
          logo_url: restaurant.logo_url,
        }
      : null,
  };
}

export async function canModifyStaff(
  ctx: { db: { get: (id: Id<"restaurants">) => Promise<Doc<"restaurants"> | null> } },
  restaurantId: Id<"restaurants">,
  targetUserId: Id<"users">,
  targetRole: StaffRole,
  currentUserId: Id<"users">
): Promise<{ allowed: boolean; reason?: string }> {
  const restaurant = await ctx.db.get(restaurantId);
  if (!restaurant) {
    return { allowed: false, reason: "Restaurant not found" };
  }

  const targetIsActualOwner = restaurant.owner_id === targetUserId;
  const targetHasOwnerRole = targetRole === "restaurant_owner";
  const currentUserIsActualOwner = restaurant.owner_id === currentUserId;

  if (targetIsActualOwner && !currentUserIsActualOwner) {
    return { allowed: false, reason: "Cannot modify the restaurant owner" };
  }

  if (targetHasOwnerRole && !currentUserIsActualOwner) {
    return {
      allowed: false,
      reason: "Only the restaurant owner can modify users with restaurant_owner role",
    };
  }

  return { allowed: true };
}

async function acceptInvitationForUser(
  ctx: MutationCtx,
  invitation: Doc<"staff_invitations">,
  userId: Id<"users">
): Promise<{
  success: true;
  alreadyMember: boolean;
  alreadyAccepted?: boolean;
}> {
  if (invitation.status === "accepted") {
    const existingStaff = await ctx.db
      .query("restaurant_staff")
      .withIndex("by_user_and_restaurant", (q) =>
        q.eq("user_id", userId).eq("restaurant_id", invitation.restaurant_id)
      )
      .unique();

    if (existingStaff) {
      return { success: true, alreadyMember: true, alreadyAccepted: true };
    }

    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "This invitation has already been accepted",
    });
  }

  if (invitation.status !== "pending") {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: `Invitation is not pending (status: ${invitation.status})`,
    });
  }

  if (invitation.expires_at < Date.now()) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Invitation has expired",
    });
  }

  const currentUser = await requireCurrentUser(ctx);
  if (currentUser._id !== userId) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "User ID does not match authenticated user",
    });
  }

  const user = await ctx.db.get(userId);
  if (!user) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "User not found",
    });
  }

  if (user.email.toLowerCase() !== invitation.email.toLowerCase()) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message:
        "This invitation is for a different email address. Please sign in with the correct account.",
    });
  }

  const existingStaff = await ctx.db
    .query("restaurant_staff")
    .withIndex("by_user_and_restaurant", (q) =>
      q.eq("user_id", userId).eq("restaurant_id", invitation.restaurant_id)
    )
    .unique();

  if (existingStaff) {
    await ctx.db.patch(invitation._id, {
      status: "accepted",
      accepted_at: Date.now(),
      updated_at: Date.now(),
    });
    return { success: true, alreadyMember: true };
  }

  const now = Date.now();

  await ctx.db.insert("restaurant_staff", {
    user_id: userId,
    restaurant_id: invitation.restaurant_id,
    role: invitation.role,
    permissions: invitation.permissions as PermissionSet,
    is_active: true,
    created_at: now,
    updated_at: now,
  });

  await ctx.db.patch(invitation._id, {
    status: "accepted",
    accepted_at: now,
    updated_at: now,
  });

  return { success: true, alreadyMember: false };
}

export async function getInvitationByTokenHandler(
  ctx: QueryCtx,
  args: { token: string }
) {
  const invitation = await findInvitationByRawToken(ctx, args.token);

  if (!invitation) {
    return null;
  }

  return await formatInvitationForPublicView(ctx, invitation);
}

export async function getInvitationByExchangeTokenHandler(
  ctx: QueryCtx,
  args: { exchangeToken: string }
) {
  const exchange = await findInvitationExchangeByToken(ctx, args.exchangeToken);
  if (!exchange) {
    return null;
  }

  const now = Date.now();
  if (exchange.consumed_at || exchange.expires_at < now) {
    return null;
  }

  const invitation = await ctx.db.get(exchange.invitation_id);
  if (!invitation) {
    return null;
  }

  return await formatInvitationForPublicView(ctx, invitation);
}

export async function createInvitationExchangeTokenHandler(
  ctx: MutationCtx,
  args: { token: string }
) {
  const invitation = await findInvitationByRawToken(ctx, args.token);
  if (!invitation) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Invitation not found or the link is invalid",
    });
  }

  const now = Date.now();
  const isExpiredByTime = invitation.expires_at < now;
  const effectiveStatus =
    isExpiredByTime && invitation.status === "pending" ? "expired" : invitation.status;

  if (effectiveStatus === "expired" || effectiveStatus === "cancelled") {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: `Invitation is not available (status: ${effectiveStatus})`,
    });
  }

  const existingExchanges = await ctx.db
    .query("invitation_exchange_tokens")
    .withIndex("by_invitation_id", (q) => q.eq("invitation_id", invitation._id))
    .collect();

  for (const existing of existingExchanges) {
    if (!existing.consumed_at && existing.expires_at > now) {
      await ctx.db.patch(existing._id, {
        consumed_at: now,
        updated_at: now,
      });
    }
  }

  const exchangeToken = generateInvitationToken();
  const exchangeTokenHash = await hashInvitationToken(exchangeToken);
  const expiresAt = now + INVITATION_EXCHANGE_TTL_MS;

  await ctx.db.insert("invitation_exchange_tokens", {
    invitation_id: invitation._id,
    token_hash: exchangeTokenHash,
    expires_at: expiresAt,
    created_at: now,
    updated_at: now,
  });

  // The emailed link keeps working until the invitation is accepted, cancelled
  // or expires, so reloading or opening it on another device is not a dead end.
  return {
    exchangeToken,
    expiresAt,
  };
}

export async function createInvitationHandler(
  ctx: MutationCtx,
  args: {
    restaurantId: Id<"restaurants">;
    email: string;
    role: StaffRole;
    permissions: PermissionSet;
  }
) {
  const { user: currentUser } = await requirePermission(ctx, args.restaurantId, "staff");

  const { canAdd, currentCount, limit, tier } = await checkResourceLimit(
    ctx,
    args.restaurantId,
    "staff"
  );
  if (!canAdd) {
    throw new ConvexError({
      code: "PLAN_LIMIT_EXCEEDED",
      message: `Has alcanzado el límite de empleados (${currentCount}/${limit}). Actualiza a Pro para empleados ilimitados.`,
      currentCount,
      limit,
      tier,
      upgradeRequired: true,
    });
  }

  const normalizedEmail = args.email.toLowerCase();

  const existingInvitation = await ctx.db
    .query("staff_invitations")
    .withIndex("by_restaurant_and_email", (q) =>
      q.eq("restaurant_id", args.restaurantId).eq("email", normalizedEmail)
    )
    .filter((q) => q.eq(q.field("status"), "pending"))
    .first();

  if (existingInvitation) {
    throw new ConvexError({
      code: "CONFLICT",
      message: "An invitation has already been sent to this email address",
    });
  }

  const existingUser = await ctx.db
    .query("users")
    .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
    .unique();

  if (existingUser) {
    const existingStaff = await ctx.db
      .query("restaurant_staff")
      .withIndex("by_user_and_restaurant", (q) =>
        q.eq("user_id", existingUser._id).eq("restaurant_id", args.restaurantId)
      )
      .unique();

    if (existingStaff) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "This user is already a staff member",
      });
    }
  }

  // Placeholder hash until the email policy mints the real token; the raw
  // token is generated server-side when the mail is sent and never returned.
  const placeholderHash = await hashInvitationToken(generateInvitationToken());

  const expiryDays = INVITATION_TTL_DAYS;
  const expiresAt = Date.now() + expiryDays * 24 * 60 * 60 * 1000;
  const now = Date.now();

  const invitationId = await ctx.db.insert("staff_invitations", {
    restaurant_id: args.restaurantId,
    invited_by: currentUser._id,
    email: normalizedEmail,
    role: args.role,
    permissions: args.permissions,
    token: placeholderHash,
    status: "pending",
    expires_at: expiresAt,
    created_at: now,
    updated_at: now,
  });

  // The email is an async policy on this fact (spec 6.7 StaffInvited).
  await emit(ctx, {
    aggregateType: "invitation",
    aggregateId: invitationId,
    restaurantId: args.restaurantId,
    actor: { kind: "user", userId: currentUser._id },
    occurredAt: now,
    fact: "StaffInvited",
    payload: { email: normalizedEmail, role: args.role },
  });

  const restaurant = await ctx.db.get(args.restaurantId);

  return {
    _id: invitationId,
    email: normalizedEmail,
    role: args.role,
    permissions: args.permissions,
    status: "pending" as const,
    expires_at: expiresAt,
    expiryDays,
    created_at: now,
    // Without email, the person who invites has to share the link.
    emailed: emailEnabled(),
    invited_by_user: {
      first_name: currentUser.first_name,
      last_name: currentUser.last_name,
    },
    restaurant: restaurant
      ? {
          name: restaurant.name,
        }
      : null,
  };
}

export async function resendInvitationHandler(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants">; invitationId: Id<"staff_invitations"> }
) {
  const { user: currentUser } = await requirePermission(ctx, args.restaurantId, "staff");

  const invitation = await ctx.db.get(args.invitationId);
  if (!invitation || invitation.restaurant_id !== args.restaurantId) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Invitation not found",
    });
  }

  if (invitation.status === "accepted") {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Cannot resend an accepted invitation",
    });
  }

  const expiryDays = INVITATION_TTL_DAYS;
  const now = Date.now();
  // Back to pending (an expired one can be resent); the policy mints the token.
  await ctx.db.patch(args.invitationId, {
    expires_at: now + expiryDays * 24 * 60 * 60 * 1000,
    status: "pending",
    link_seed: undefined,
    updated_at: now,
  });
  await emit(ctx, {
    aggregateType: "invitation",
    aggregateId: args.invitationId,
    restaurantId: args.restaurantId,
    actor: { kind: "user", userId: currentUser._id },
    occurredAt: now,
    fact: "StaffInvitationResent",
    payload: { email: invitation.email, role: invitation.role },
  });

  const restaurant = await ctx.db.get(args.restaurantId);

  return {
    success: true,
    expiryDays,
    email: invitation.email,
    role: invitation.role,
    invited_by_user: {
      first_name: currentUser.first_name,
      last_name: currentUser.last_name,
    },
    restaurant: restaurant
      ? {
          name: restaurant.name,
        }
      : null,
  };
}

/** The link to share by hand, for whoever may invite staff. */
export async function getInvitationLinkHandler(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants">; invitationId: Id<"staff_invitations"> }
) {
  const { user } = await requirePermission(ctx, args.restaurantId, "staff");
  const invitation = await ctx.db.get(args.invitationId);
  if (!invitation || invitation.restaurant_id !== args.restaurantId) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Invitation not found" });
  }
  const { token, expiresAt } = await invitationLink(ctx, invitation, { kind: "user", userId: user._id });
  return { url: staffInvitationUrl(token), expiresAt };
}

export async function cancelInvitationHandler(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants">; invitationId: Id<"staff_invitations"> }
) {
  await requirePermission(ctx, args.restaurantId, "staff");

  const invitation = await ctx.db.get(args.invitationId);
  if (!invitation || invitation.restaurant_id !== args.restaurantId) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Invitation not found",
    });
  }

  await ctx.db.patch(args.invitationId, {
    status: "cancelled",
    updated_at: Date.now(),
  });

  return { success: true };
}

export async function revokeInvitationHandler(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants">; invitationId: Id<"staff_invitations"> }
) {
  const { user: currentUser } = await requirePermission(ctx, args.restaurantId, "staff");

  const invitation = await ctx.db.get(args.invitationId);
  if (!invitation || invitation.restaurant_id !== args.restaurantId) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Invitation not found",
    });
  }

  const user = await ctx.db
    .query("users")
    .withIndex("by_email", (q) => q.eq("email", invitation.email.toLowerCase()))
    .unique();

  if (!user) {
    await ctx.db.patch(args.invitationId, {
      status: "cancelled",
      updated_at: Date.now(),
    });
    return { success: true };
  }

  const staffRecord = await ctx.db
    .query("restaurant_staff")
    .withIndex("by_user_and_restaurant", (q) =>
      q.eq("user_id", user._id).eq("restaurant_id", args.restaurantId)
    )
    .unique();

  if (staffRecord) {
    const canModify = await canModifyStaff(
      ctx,
      args.restaurantId,
      user._id,
      staffRecord.role as StaffRole,
      currentUser._id
    );

    if (!canModify.allowed) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: canModify.reason || "Cannot revoke this invitation",
      });
    }

    await ctx.db.delete(staffRecord._id);
  }

  await ctx.db.patch(args.invitationId, {
    status: "cancelled",
    updated_at: Date.now(),
  });

  return { success: true };
}

export async function deleteUserByEmailHandler(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants">; email: string }
) {
  const { user: currentUser } = await requirePermission(ctx, args.restaurantId, "staff");

  const normalizedEmail = args.email.toLowerCase();

  const user = await ctx.db
    .query("users")
    .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
    .unique();

  if (!user) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "User not found",
    });
  }

  const staffRecord = await ctx.db
    .query("restaurant_staff")
    .withIndex("by_user_and_restaurant", (q) =>
      q.eq("user_id", user._id).eq("restaurant_id", args.restaurantId)
    )
    .unique();

  if (staffRecord) {
    const canModify = await canModifyStaff(
      ctx,
      args.restaurantId,
      user._id,
      staffRecord.role as StaffRole,
      currentUser._id
    );

    if (!canModify.allowed) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: canModify.reason || "Cannot delete this user",
      });
    }

    await ctx.db.delete(staffRecord._id);
  }

  const pendingInvitations = await ctx.db
    .query("staff_invitations")
    .withIndex("by_restaurant_and_email", (q) =>
      q.eq("restaurant_id", args.restaurantId).eq("email", normalizedEmail)
    )
    .collect();

  for (const inv of pendingInvitations) {
    await ctx.db.patch(inv._id, {
      status: "cancelled",
      updated_at: Date.now(),
    });
  }

  return { success: true };
}

export async function acceptInvitationHandler(
  ctx: MutationCtx,
  args: { token: string; userId: Id<"users"> }
) {
  if (!args.token || args.token.trim() === "") {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Invalid invitation token",
    });
  }

  const invitation = await findInvitationByRawToken(ctx, args.token);

  if (!invitation) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message:
        "Invitation not found. The invitation may have already been accepted or the link is invalid.",
    });
  }

  return await acceptInvitationForUser(ctx, invitation, args.userId);
}

export async function acceptInvitationWithExchangeTokenHandler(
  ctx: MutationCtx,
  args: { exchangeToken: string; userId: Id<"users"> }
) {
  const exchange = await findInvitationExchangeByToken(ctx, args.exchangeToken);
  if (!exchange) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Invitation not found or the link is invalid.",
    });
  }

  const now = Date.now();
  if (exchange.consumed_at) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "This invitation link has already been used.",
    });
  }
  if (exchange.expires_at < now) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "This invitation link has expired.",
    });
  }

  const invitation = await ctx.db.get(exchange.invitation_id);
  if (!invitation) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Invitation not found.",
    });
  }

  const result = await acceptInvitationForUser(ctx, invitation, args.userId);

  await ctx.db.patch(exchange._id, {
    consumed_at: now,
    updated_at: now,
  });

  return result;
}

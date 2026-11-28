/* eslint-disable @typescript-eslint/no-explicit-any */

import { MutationCtx, mutation, query } from "../lib/server";
import { ConvexError, v } from "convex/values";
import { Doc, Id } from "../_generated/dataModel";
import { hasPlatformAdminAccess, requirePlatformAdmin } from "./platformAdmin";
import { clientOwnerInviteLink, recordClientOwnerInvited } from "./domain";
import { clientInvitationUrl, generateInvitationToken, hashInvitationToken } from "./invitationTokens";
import { emailEnabled } from "./serviceConfig";
import {
  CLIENT_INVITE_EXCHANGE_TABLE,
  CLIENT_INVITE_EXCHANGE_TTL_MS,
  CLIENT_OWNER_INVITES_TABLE,
  CLIENT_OWNER_INVITE_TTL_DAYS,
  FULL_OWNER_PERMISSIONS,
  PLATFORM_ADMIN_AUDIT_TABLE,
  apiAny,
  type ClientInviteExchangeRow,
  type ClientOwnerInviteRow,
  effectiveInviteStatus,
  findClientInviteByRawToken,
  findClientInviteExchangeByToken,
  formatClientInvitePublicView,
  generateUniqueRestaurantSlug,
  getEffectiveAdminUsers,
  logPlatformAdminAction,
  normalizeEmail,
  type RestaurantRow,
  type UserRow,
} from "./platformAdminCore";

export const transferRestaurantOwnership = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    targetUserId: v.id("users"),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdmin(ctx);

    const restaurant = (await ctx.db.get(args.restaurantId)) as RestaurantRow | null;
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    const targetUser = (await ctx.db.get(args.targetUserId)) as UserRow | null;
    if (!targetUser) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Target user not found",
      });
    }

    if (!targetUser.is_active) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Target user is inactive",
      });
    }

    const previousOwnerId = restaurant.owner_id;

    await ctx.db.patch(args.restaurantId, {
      owner_id: args.targetUserId,
      updated_at: Date.now(),
    } as any);

    const targetMembership = await ctx.db
      .query("restaurant_staff")
      .withIndex("by_user_and_restaurant", (q) =>
        q.eq("user_id", args.targetUserId).eq("restaurant_id", args.restaurantId)
      )
      .unique();

    if (targetMembership) {
      await ctx.db.patch(targetMembership._id, {
        role: "restaurant_owner",
        permissions: FULL_OWNER_PERMISSIONS,
        is_active: true,
        updated_at: Date.now(),
      } as any);
    } else {
      await ctx.db.insert("restaurant_staff", {
        user_id: args.targetUserId,
        restaurant_id: args.restaurantId,
        role: "restaurant_owner",
        permissions: FULL_OWNER_PERMISSIONS,
        is_active: true,
        created_at: Date.now(),
        updated_at: Date.now(),
      } as any);
    }

    if (previousOwnerId !== args.targetUserId) {
      const previousMembership = await ctx.db
        .query("restaurant_staff")
        .withIndex("by_user_and_restaurant", (q) =>
          q.eq("user_id", previousOwnerId).eq("restaurant_id", args.restaurantId)
        )
        .unique();

      if (previousMembership) {
        await ctx.db.patch(previousMembership._id, {
          role: "admin",
          permissions: FULL_OWNER_PERMISSIONS,
          is_active: true,
          updated_at: Date.now(),
        } as any);
      }
    }

    await logPlatformAdminAction(ctx, {
      actorUserId: actor._id,
      action: "restaurant_owner_transferred",
      targetType: "restaurant",
      targetId: String(args.restaurantId),
      reason: args.reason,
      before: {
        owner_id: previousOwnerId,
      },
      after: {
        owner_id: args.targetUserId,
      },
      metadata: {
        previousOwnerId,
        targetUserId: args.targetUserId,
      },
    });

    return {
      success: true,
      restaurantId: args.restaurantId,
      previousOwnerId,
      newOwnerId: args.targetUserId,
    };
  },
});

async function getRestaurantBlockingCounts(ctx: MutationCtx, restaurantId: Id<"restaurants">) {
  const counts = {
    orders: 0,
    invoices: 0,
    invoiceAudit: 0,
    subscriptions: 0,
    registerShifts: 0,
    activityLogs: 0,
    inventoryAdjustments: 0,
  };

  counts.orders = (
    await ctx.db
      .query("orders")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
      .take(1)
  ).length;

  counts.invoices = (
    await ctx.db
      .query("invoices")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
      .take(1)
  ).length;

  counts.invoiceAudit = (
    await ctx.db
      .query("invoice_audit_log")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
      .take(1)
  ).length;

  counts.subscriptions = (
    await ctx.db
      .query("restaurant_subscriptions")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
      .take(1)
  ).length;

  counts.registerShifts = (
    await ctx.db
      .query("register_shifts")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
      .take(1)
  ).length;

  counts.activityLogs = (
    await ctx.db
      .query("activity_logs")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
      .take(1)
  ).length;

  counts.inventoryAdjustments = (
    await ctx.db
      .query("inventory_adjustments")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
      .take(1)
  ).length;

  return counts;
}

export const hardDeleteRestaurantGuarded = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdmin(ctx);

    const restaurant = (await ctx.db.get(args.restaurantId)) as RestaurantRow | null;
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    const blocking = await getRestaurantBlockingCounts(ctx, args.restaurantId);
    const hasBlocking = Object.values(blocking).some((count) => count > 0);
    if (hasBlocking) {
      throw new ConvexError({
        code: "CONFLICT",
        message:
          "Hard delete is blocked because financial/compliance records exist. Archive this restaurant instead.",
        blocking,
      });
    }

    const staff = await ctx.db
      .query("restaurant_staff")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();
    for (const row of staff) {
      await ctx.db.delete(row._id);
    }

    const invitations = await ctx.db
      .query("staff_invitations")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();
    for (const row of invitations) {
      await ctx.db.delete(row._id);
    }

    const operatingHours = await ctx.db
      .query("restaurant_operating_hours")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();
    for (const row of operatingHours) {
      await ctx.db.delete(row._id);
    }

    const actionCards = await ctx.db
      .query("restaurant_action_cards")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();
    for (const row of actionCards) {
      await ctx.db.delete(row._id);
    }

    const notifications = await ctx.db
      .query("restaurant_notifications")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();
    for (const row of notifications) {
      await ctx.db.delete(row._id);
    }

    const preparationZones = await ctx.db
      .query("preparation_zones")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();
    for (const row of preparationZones) {
      await ctx.db.delete(row._id);
    }

    const clientInvites = (await ctx.db
      .query(CLIENT_OWNER_INVITES_TABLE)
      .withIndex("by_created_restaurant_id", (q: any) => q.eq("created_restaurant_id", args.restaurantId))
      .collect()) as ClientOwnerInviteRow[];
    for (const row of clientInvites) {
      await ctx.db.patch(row._id as any, {
        status: "cancelled",
        updated_at: Date.now(),
      });
    }

    await ctx.db.delete(args.restaurantId);

    await logPlatformAdminAction(ctx, {
      actorUserId: actor._id,
      action: "restaurant_hard_deleted",
      targetType: "restaurant",
      targetId: String(args.restaurantId),
      reason: args.reason,
      before: {
        name: restaurant.name,
        slug: restaurant.slug,
      },
      metadata: {
        blocking,
      },
    });

    return {
      success: true,
      restaurantId: args.restaurantId,
    };
  },
});

export const hardDeleteUserGuarded = mutation({
  args: {
    userId: v.id("users"),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdmin(ctx);

    const user = (await ctx.db.get(args.userId)) as UserRow | null;
    if (!user) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "User not found",
      });
    }

    if (hasPlatformAdminAccess(user)) {
      const effectiveAdmins = await getEffectiveAdminUsers(ctx);
      if (effectiveAdmins.length <= 1) {
        throw new ConvexError({
          code: "FORBIDDEN",
          message: "Cannot delete the last effective platform admin",
        });
      }
    }

    const ownedRestaurants = await ctx.db
      .query("restaurants")
      .withIndex("by_owner_id", (q) => q.eq("owner_id", args.userId))
      .collect();

    const staffMemberships = await ctx.db
      .query("restaurant_staff")
      .withIndex("by_user_id", (q) => q.eq("user_id", args.userId))
      .collect();

    const sentStaffInvitations = await ctx.db
      .query("staff_invitations")
      .withIndex("by_invited_by", (q) => q.eq("invited_by", args.userId))
      .collect();

    const clientOwnerInvites = (await ctx.db
      .query(CLIENT_OWNER_INVITES_TABLE)
      .withIndex("by_invited_by", (q: any) => q.eq("invited_by", args.userId))
      .collect()) as ClientOwnerInviteRow[];

    const adminAudit = (await ctx.db
      .query(PLATFORM_ADMIN_AUDIT_TABLE)
      .withIndex("by_actor_user_id", (q: any) => q.eq("actor_user_id", args.userId))
      .take(1)) as any[];

    if (
      ownedRestaurants.length > 0 ||
      staffMemberships.length > 0 ||
      sentStaffInvitations.length > 0 ||
      clientOwnerInvites.length > 0 ||
      adminAudit.length > 0
    ) {
      throw new ConvexError({
        code: "CONFLICT",
        message:
          "Hard delete is blocked. User still has ownership/membership/audit relationships.",
        blocking: {
          ownedRestaurants: ownedRestaurants.length,
          staffMemberships: staffMemberships.length,
          sentStaffInvitations: sentStaffInvitations.length,
          clientOwnerInvites: clientOwnerInvites.length,
          adminAuditLogs: adminAudit.length,
        },
      });
    }

    await ctx.db.delete(args.userId);

    await logPlatformAdminAction(ctx, {
      actorUserId: actor._id,
      action: "user_hard_deleted",
      targetType: "user",
      targetId: String(args.userId),
      reason: args.reason,
      before: {
        email: user.email,
      },
    });

    return {
      success: true,
      userId: args.userId,
    };
  },
});

export const createClientOwnerInvite = mutation({
  args: {
    email: v.string(),
    restaurantName: v.string(),
    notes: v.optional(v.string()),
    locale: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdmin(ctx);
    const email = normalizeEmail(args.email);

    if (!email) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Email is required",
      });
    }

    const existingPending = (await ctx.db
      .query(CLIENT_OWNER_INVITES_TABLE)
      .withIndex("by_email", (q: any) => q.eq("email", email))
      .collect()) as ClientOwnerInviteRow[];

    if (existingPending.some((row) => effectiveInviteStatus(row) === "pending")) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "A pending client invite already exists for this email",
      });
    }

    // Placeholder: the invitation policy mints the token it emails.
    const tokenHash = await hashInvitationToken(generateInvitationToken());
    const now = Date.now();
    const expiresAt = now + CLIENT_OWNER_INVITE_TTL_DAYS * 24 * 60 * 60 * 1000;

    const inviteId = await ctx.db.insert(CLIENT_OWNER_INVITES_TABLE, {
      email,
      invited_by: actor._id,
      restaurant_name: args.restaurantName.trim(),
      notes: args.notes?.trim() || undefined,
      locale: args.locale,
      token: tokenHash,
      status: "pending",
      expires_at: expiresAt,
      created_at: now,
      updated_at: now,
    } as any);

    await recordClientOwnerInvited(ctx, inviteId as Id<"client_owner_invites">, { kind: "user", userId: actor._id });

    await logPlatformAdminAction(ctx, {
      actorUserId: actor._id,
      action: "client_owner_invite_created",
      targetType: "client_owner_invite",
      targetId: String(inviteId),
      metadata: {
        email,
        restaurantName: args.restaurantName,
      },
    });

    return {
      _id: inviteId,
      email,
      restaurant_name: args.restaurantName.trim(),
      expires_at: expiresAt,
      status: "pending" as const,
      emailed: emailEnabled(),
    };
  },
});

export const resendClientOwnerInvite = mutation({
  args: {
    inviteId: v.string(),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdmin(ctx);

    const invite = (await ctx.db.get(args.inviteId as any)) as ClientOwnerInviteRow | null;
    if (!invite || (invite as any).restaurant_name === undefined) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Invite not found",
      });
    }

    if (effectiveInviteStatus(invite) === "accepted") {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Cannot resend an already accepted invite",
      });
    }

    // Placeholder: the invitation policy mints the token it emails.
    const tokenHash = await hashInvitationToken(generateInvitationToken());
    const expiresAt = Date.now() + CLIENT_OWNER_INVITE_TTL_DAYS * 24 * 60 * 60 * 1000;

    await ctx.db.patch(args.inviteId as any, {
      token: tokenHash,
      link_seed: undefined,
      status: "pending",
      expires_at: expiresAt,
      updated_at: Date.now(),
    } as any);

    await recordClientOwnerInvited(ctx, args.inviteId as Id<"client_owner_invites">, { kind: "user", userId: actor._id });

    await logPlatformAdminAction(ctx, {
      actorUserId: actor._id,
      action: "client_owner_invite_resent",
      targetType: "client_owner_invite",
      targetId: String(args.inviteId),
      metadata: {
        email: invite.email,
      },
    });

    return {
      _id: invite._id,
      email: invite.email,
      restaurant_name: invite.restaurant_name,
      expires_at: expiresAt,
      status: "pending" as const,
    };
  },
});

/** The link to share by hand. Stable until the invite is resent. */
export const getClientOwnerInviteLink = mutation({
  args: {
    inviteId: v.id("client_owner_invites"),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdmin(ctx);
    const invite = await ctx.db.get(args.inviteId);
    if (!invite) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Invite not found" });
    }
    const { token, expiresAt, issued } = await clientOwnerInviteLink(ctx, invite);
    if (issued) {
      await logPlatformAdminAction(ctx, {
        actorUserId: actor._id,
        action: "client_owner_invite_link_issued",
        targetType: "client_owner_invite",
        targetId: String(invite._id),
        metadata: {
          email: invite.email,
        },
      });
    }
    return { url: clientInvitationUrl(token), expiresAt };
  },
});

export const cancelClientOwnerInvite = mutation({
  args: {
    inviteId: v.string(),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdmin(ctx);

    const invite = (await ctx.db.get(args.inviteId as any)) as ClientOwnerInviteRow | null;
    if (!invite || (invite as any).restaurant_name === undefined) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Invite not found",
      });
    }

    await ctx.db.patch(args.inviteId as any, {
      status: "cancelled",
      updated_at: Date.now(),
    } as any);

    await logPlatformAdminAction(ctx, {
      actorUserId: actor._id,
      action: "client_owner_invite_cancelled",
      targetType: "client_owner_invite",
      targetId: String(args.inviteId),
      reason: args.reason,
      metadata: {
        email: invite.email,
      },
    });

    return { success: true };
  },
});

export const createClientInvitationExchangeToken = mutation({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => {
    const invite = await findClientInviteByRawToken(ctx, args.token);
    if (!invite) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Invite not found or invalid",
      });
    }

    const status = effectiveInviteStatus(invite);
    if (status === "expired" || status === "cancelled") {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: `Invite is not available (status: ${status})`,
      });
    }

    const now = Date.now();

    const previousTokens = (await ctx.db
      .query(CLIENT_INVITE_EXCHANGE_TABLE)
      .withIndex("by_invite_id", (q: any) => q.eq("invite_id", invite._id))
      .collect()) as ClientInviteExchangeRow[];

    for (const previous of previousTokens) {
      if (!previous.consumed_at && previous.expires_at > now) {
        await ctx.db.patch(previous._id as any, {
          consumed_at: now,
          updated_at: now,
        } as any);
      }
    }

    const exchangeToken = generateInvitationToken();
    const exchangeHash = await hashInvitationToken(exchangeToken);
    const expiresAt = now + CLIENT_INVITE_EXCHANGE_TTL_MS;

    await ctx.db.insert(CLIENT_INVITE_EXCHANGE_TABLE, {
      invite_id: invite._id,
      token_hash: exchangeHash,
      expires_at: expiresAt,
      created_at: now,
      updated_at: now,
    } as any);

    return {
      exchangeToken,
      expiresAt,
    };
  },
});

export const getClientInviteByExchangeToken = query({
  args: {
    exchangeToken: v.string(),
  },
  handler: async (ctx, args) => {
    const exchange = await findClientInviteExchangeByToken(ctx, args.exchangeToken);
    if (!exchange) {
      return null;
    }

    const now = Date.now();
    if (exchange.consumed_at || exchange.expires_at < now) {
      return null;
    }

    const invite = (await ctx.db.get(exchange.invite_id as any)) as ClientOwnerInviteRow | null;
    if (!invite || (invite as any).restaurant_name === undefined) {
      return null;
    }

    return await formatClientInvitePublicView(ctx, invite);
  },
});

export const acceptClientInviteWithExchangeToken = mutation({
  args: {
    exchangeToken: v.string(),
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const exchange = await findClientInviteExchangeByToken(ctx, args.exchangeToken);
    if (!exchange) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Invite not found or invalid",
      });
    }

    const now = Date.now();
    if (exchange.consumed_at || exchange.expires_at < now) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Invite link expired or already used",
      });
    }

    const invite = (await ctx.db.get(exchange.invite_id as any)) as ClientOwnerInviteRow | null;
    if (!invite || (invite as any).restaurant_name === undefined) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Invite not found",
      });
    }

    const inviteStatus = effectiveInviteStatus(invite);
    if (inviteStatus === "accepted") {
      return {
        success: true,
        restaurantId: invite.created_restaurant_id ?? null,
        alreadyAccepted: true,
      };
    }

    if (inviteStatus !== "pending") {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: `Invite is not pending (status: ${inviteStatus})`,
      });
    }

    const user = (await ctx.db.get(args.userId)) as UserRow | null;
    if (!user) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "User not found",
      });
    }

    const identity = await ctx.auth.getUserIdentity();
    if (identity) {
      const identityEmail = normalizeEmail(identity.email ?? "");
      if (identityEmail && identityEmail !== normalizeEmail(user.email)) {
        throw new ConvexError({
          code: "FORBIDDEN",
          message: "Authenticated user does not match provided user",
        });
      }
    }

    if (normalizeEmail(user.email) !== normalizeEmail(invite.email)) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Invitation email does not match authenticated user email",
      });
    }

    const slug = await generateUniqueRestaurantSlug(ctx, invite.restaurant_name);

    const createdRestaurant = await ctx.runMutation(apiAny.restaurants.create, {
      name: invite.restaurant_name,
      slug,
      description: "",
      address: "",
      city: "",
      province: "",
      postal_code: "",
      country: "ES",
      email: invite.email,
      timezone: "Europe/Madrid",
      currency: "EUR",
      tax_rate: 0,
      service_fee: 0,
    });

    const restaurantId = (createdRestaurant as Doc<"restaurants"> | null)?._id;
    if (!restaurantId) {
      throw new ConvexError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Failed to create restaurant from invite",
      });
    }

    await ctx.db.patch(invite._id as any, {
      status: "accepted",
      accepted_at: now,
      accepted_user_id: args.userId,
      created_restaurant_id: restaurantId,
      updated_at: now,
    } as any);

    await ctx.db.patch(exchange._id as any, {
      consumed_at: now,
      updated_at: now,
    } as any);

    await ctx.db.insert(PLATFORM_ADMIN_AUDIT_TABLE, {
      actor_user_id: invite.invited_by,
      action: "client_owner_invite_accepted",
      target_type: "client_owner_invite",
      target_id: String(invite._id),
      metadata: {
        email: invite.email,
        userId: args.userId,
        restaurantId,
      },
      created_at: now,
    } as any);

    return {
      success: true,
      restaurantId,
      alreadyAccepted: false,
    };
  },
});

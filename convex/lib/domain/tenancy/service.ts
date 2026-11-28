/**
 * Tenancy & Platform application service (spec 5.7, 5.8, 6.7).
 *
 * Owns: memberships (`restaurant_staff`), user deactivation from Clerk,
 * invitation tokens and expiry, the restaurant access projection written from
 * the subscription state, and restaurant suspension / reactivation.
 *
 * Access rule (5.7, D9): `active | trialing → allowed`, `past_due → grace`
 * for PAST_DUE_GRACE_MS then blocked, everything else `→ blocked`. The state is
 * stored on the restaurant document so `requireRestaurantAccess` pays one
 * document read, not a subscription scan, on every call.
 */
import { ConvexError } from "convex/values";
import type { Doc, Id } from "../../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../../_generated/server";
import { generateInvitationToken, hashInvitationToken, invitationLinkToken } from "../../invitationTokens";
import { emit, systemActor, type Actor } from "../events";
import { closeSession } from "../sessions/service";
import { closeShift, computeShiftSummaryFromLedger, expectedTotals, UNCOUNTED_DRAWER } from "../register/service";

export { decideRestaurantAccess, type AccessDecision } from "./access";
export * from "./freeTier";

type DbCtx = QueryCtx | MutationCtx;
type UserActor = Actor & { kind: "user" };

export const PAST_DUE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;
export const INVITATION_TTL_DAYS = 7;

export type AccessState = NonNullable<Doc<"restaurants">["access_state"]>;

// ---------------------------------------------------------------------------
// Access projection (5.7)
// ---------------------------------------------------------------------------

export function accessStateForSubscriptionStatus(status: string | undefined): AccessState {
  switch (status) {
    case "active":
    case "trialing":
      return "allowed";
    case "past_due":
      return "grace";
    default:
      return "blocked";
  }
}

/**
 * Recompute `restaurants.access_state` from the restaurant's subscriptions.
 * Called by the Stripe webhook after every subscription change. Returns the
 * new state, or null when the restaurant never had a subscription (the client
 * onboarding guard owns that case).
 */
export async function applySubscriptionAccess(
  ctx: MutationCtx,
  restaurantId: Id<"restaurants">,
  actor: Actor = systemActor("stripe.webhook")
): Promise<AccessState | null> {
  const restaurant = await ctx.db.get(restaurantId);
  if (!restaurant) return null;

  const subscriptions = await ctx.db
    .query("restaurant_subscriptions")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
    .collect();
  if (subscriptions.length === 0) return null;

  // Same preference as the plan-tier lookup: a live subscription wins over a
  // dead one, then the most recent.
  const byNewest = (a: Doc<"restaurant_subscriptions">, b: Doc<"restaurant_subscriptions">) =>
    (b.created_at ?? 0) - (a.created_at ?? 0);
  const live = subscriptions
    .filter((s) => s.status === "active" || s.status === "trialing" || s.status === "past_due")
    .sort(byNewest)[0];
  const current = live ?? subscriptions.sort(byNewest)[0];

  const next = accessStateForSubscriptionStatus(current.status);
  const previous: AccessState = restaurant.access_state ?? "allowed";
  const now = Date.now();

  const graceUntil =
    next === "grace"
      ? previous === "grace" && restaurant.access_grace_until
        ? restaurant.access_grace_until
        : now + PAST_DUE_GRACE_MS
      : undefined;

  await ctx.db.patch(restaurantId, {
    access_state: next,
    access_state_reason: current.status,
    access_grace_until: graceUntil,
    access_state_changed_at: previous !== next ? now : restaurant.access_state_changed_at,
    updated_at: now,
  });

  if (previous !== next) {
    await emit(ctx, {
      aggregateType: "restaurant",
      aggregateId: restaurantId,
      restaurantId,
      actor,
      fact: "SubscriptionStatusChanged",
      payload: { subscriptionStatus: current.status, from: previous, to: next, graceUntil },
    });
  }
  return next;
}

// ---------------------------------------------------------------------------
// Memberships (6.7 StaffPermissionsChanged / StaffDeactivated / StaffRemoved)
// ---------------------------------------------------------------------------

async function logActivity(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants">; userId: Id<"users">; action: string; resourceId: string; details?: unknown }
) {
  await ctx.db.insert("activity_logs", {
    restaurant_id: args.restaurantId,
    user_id: args.userId,
    action: args.action,
    resource_type: "staff_member",
    resource_id: args.resourceId,
    details: args.details,
    created_at: Date.now(),
  });
}

export interface ChangeMembershipArgs {
  restaurantId: Id<"restaurants">;
  staffId: Id<"restaurant_staff">;
  role?: Doc<"restaurant_staff">["role"];
  permissions?: Doc<"restaurant_staff">["permissions"];
  isActive?: boolean;
  reason?: string;
  actor: UserActor;
}

/**
 * Change role, permissions or active flag of one membership. Emits one fact
 * per kind of change and writes the activity log the audit found missing.
 * Server-side, an inactive membership is refused by `getStaffRecord` on the
 * next call, so no separate session revocation is needed.
 */
export async function changeMembership(ctx: MutationCtx, args: ChangeMembershipArgs): Promise<Doc<"restaurant_staff">> {
  const staff = await ctx.db.get(args.staffId);
  if (!staff || staff.restaurant_id !== args.restaurantId) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Staff member not found" });
  }
  const now = Date.now();
  const patch: Partial<Doc<"restaurant_staff">> = { updated_at: now };
  const roleChanged = args.role !== undefined && args.role !== staff.role;
  const permissionsChanged =
    args.permissions !== undefined && JSON.stringify(args.permissions) !== JSON.stringify(staff.permissions);
  const activeChanged = args.isActive !== undefined && args.isActive !== staff.is_active;
  if (roleChanged) patch.role = args.role;
  if (permissionsChanged) patch.permissions = args.permissions;
  if (activeChanged) patch.is_active = args.isActive;
  await ctx.db.patch(args.staffId, patch);

  const base = {
    aggregateType: "membership",
    aggregateId: args.staffId,
    restaurantId: args.restaurantId,
    actor: args.actor,
    occurredAt: now,
  };
  if (roleChanged || permissionsChanged) {
    await emit(ctx, {
      ...base,
      fact: "StaffPermissionsChanged",
      payload: {
        userId: staff.user_id,
        previousRole: staff.role,
        newRole: args.role ?? staff.role,
        permissionsChanged,
      },
    });
    await logActivity(ctx, {
      restaurantId: args.restaurantId,
      userId: args.actor.userId,
      action: "staff_permissions_changed",
      resourceId: args.staffId,
      details: { userId: staff.user_id, previousRole: staff.role, newRole: args.role ?? staff.role },
    });
  }
  if (activeChanged) {
    await emit(ctx, {
      ...base,
      fact: args.isActive ? "StaffReactivated" : "StaffDeactivated",
      payload: { userId: staff.user_id, reason: args.reason },
    });
    await logActivity(ctx, {
      restaurantId: args.restaurantId,
      userId: args.actor.userId,
      action: args.isActive ? "staff_reactivated" : "staff_deactivated",
      resourceId: args.staffId,
      details: { userId: staff.user_id, reason: args.reason },
    });
  }
  return (await ctx.db.get(args.staffId)) as Doc<"restaurant_staff">;
}

/** Delete the membership, cancel its invitations, emit StaffRemoved. */
export async function removeMembership(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants">; staffId: Id<"restaurant_staff">; actor: UserActor }
): Promise<void> {
  const staff = await ctx.db.get(args.staffId);
  if (!staff || staff.restaurant_id !== args.restaurantId) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Staff member not found" });
  }
  const user = await ctx.db.get(staff.user_id);
  const now = Date.now();
  await ctx.db.delete(args.staffId);
  if (user?.email) {
    const invitations = await ctx.db
      .query("staff_invitations")
      .withIndex("by_restaurant_and_email", (q) =>
        q.eq("restaurant_id", args.restaurantId).eq("email", user.email.toLowerCase())
      )
      .collect();
    for (const invitation of invitations) {
      if (invitation.status === "pending" || invitation.status === "accepted") {
        await ctx.db.patch(invitation._id, { status: "cancelled", updated_at: now });
      }
    }
  }
  await emit(ctx, {
    aggregateType: "membership",
    aggregateId: args.staffId,
    restaurantId: args.restaurantId,
    actor: args.actor,
    occurredAt: now,
    fact: "StaffRemoved",
    payload: { userId: staff.user_id, role: staff.role },
  });
  await logActivity(ctx, {
    restaurantId: args.restaurantId,
    userId: args.actor.userId,
    action: "staff_removed",
    resourceId: args.staffId,
    details: { userId: staff.user_id, role: staff.role },
  });
}

// ---------------------------------------------------------------------------
// Users (6.7 UserDeleted)
// ---------------------------------------------------------------------------

/**
 * Clerk `user.deleted`: keep the row (orders, shifts, invoices and audit rows
 * point at it) but strip PII, mark it inactive and deactivate every
 * membership. Idempotent.
 */
export async function deactivateUser(
  ctx: MutationCtx,
  args: { userId: Id<"users">; reason: string; actor?: Actor }
): Promise<{ membershipsDeactivated: number; alreadyDeactivated: boolean }> {
  const user = await ctx.db.get(args.userId);
  if (!user) throw new ConvexError({ code: "NOT_FOUND", message: "User not found" });
  const actor = args.actor ?? systemActor("clerk.webhook");
  const now = Date.now();
  if (!user.is_active && user.archive_reason === args.reason) {
    return { membershipsDeactivated: 0, alreadyDeactivated: true };
  }

  const memberships = await ctx.db
    .query("restaurant_staff")
    .withIndex("by_user_id", (q) => q.eq("user_id", args.userId))
    .collect();
  let deactivated = 0;
  for (const membership of memberships) {
    if (!membership.is_active) continue;
    await ctx.db.patch(membership._id, { is_active: false, updated_at: now });
    deactivated += 1;
    await emit(ctx, {
      aggregateType: "membership",
      aggregateId: membership._id,
      restaurantId: membership.restaurant_id,
      actor,
      occurredAt: now,
      fact: "StaffDeactivated",
      payload: { userId: args.userId, reason: args.reason },
    });
  }

  await ctx.db.patch(args.userId, {
    // The Clerk id no longer resolves; keep it traceable but never matchable.
    clerk_id: user.clerk_id.startsWith("deleted:") ? user.clerk_id : `deleted:${user.clerk_id}`,
    email: `deleted+${args.userId}@anonymized.invalid`,
    first_name: "Deleted",
    last_name: "User",
    phone: undefined,
    avatar_url: undefined,
    is_active: false,
    archived_at: now,
    archive_reason: args.reason,
    updated_at: now,
  });

  await emit(ctx, {
    aggregateType: "user",
    aggregateId: args.userId,
    actor,
    occurredAt: now,
    fact: "UserDeleted",
    payload: { reason: args.reason, membershipsDeactivated: deactivated },
    eventKey: `user:${args.userId}:deleted`,
  });
  return { membershipsDeactivated: deactivated, alreadyDeactivated: false };
}

// ---------------------------------------------------------------------------
// Invitations (6.7 StaffInvited; 5.8 expired as a persisted transition)
// ---------------------------------------------------------------------------

/**
 * Mint a fresh token for an invitation. The raw token is returned to the
 * caller (the email policy) and never stored or put in an event payload.
 */
export async function issueInvitationToken(
  ctx: MutationCtx,
  invitationId: Id<"staff_invitations">
): Promise<{ token: string; expiresAt: number }> {
  const token = generateInvitationToken();
  const tokenHash = await hashInvitationToken(token);
  const now = Date.now();
  const expiresAt = now + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000;
  await ctx.db.patch(invitationId, { token: tokenHash, expires_at: expiresAt, status: "pending", updated_at: now });
  return { token, expiresAt };
}

/**
 * The copyable link token of an invitation: the same one every time until it
 * is resent. An invitation whose time ran out gets a new one and more time.
 */
export async function invitationLink(
  ctx: MutationCtx,
  invitation: Doc<"staff_invitations">,
  actor: UserActor
): Promise<{ token: string; expiresAt: number }> {
  if (invitation.status !== "pending" && invitation.status !== "expired") {
    throw new ConvexError({ code: "BAD_REQUEST", message: `Invitation is ${invitation.status}` });
  }
  const now = Date.now();
  const lapsed = invitation.status === "expired" || invitation.expires_at < now;
  if (invitation.link_seed && !lapsed) {
    return { token: await invitationLinkToken(invitation._id, invitation.link_seed), expiresAt: invitation.expires_at };
  }
  const seed = generateInvitationToken();
  const expiresAt = lapsed ? now + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000 : invitation.expires_at;
  await ctx.db.patch(invitation._id, { link_seed: seed, expires_at: expiresAt, status: "pending", updated_at: now });
  await emit(ctx, {
    aggregateType: "invitation",
    aggregateId: invitation._id,
    restaurantId: invitation.restaurant_id,
    actor,
    occurredAt: now,
    fact: "StaffInvitationLinkIssued",
    payload: { email: invitation.email, role: invitation.role },
  });
  return { token: await invitationLinkToken(invitation._id, seed), expiresAt };
}

/** Daily sweep: pending invitations past their expiry become `expired`. */
export async function expirePendingInvitations(
  ctx: MutationCtx,
  args: { now?: number; limit?: number } = {}
): Promise<{ expired: number; more: boolean }> {
  const now = args.now ?? Date.now();
  const limit = args.limit ?? 500;
  const candidates = await ctx.db
    .query("staff_invitations")
    .withIndex("by_expires_at", (q) => q.lt("expires_at", now))
    .take(limit * 2);
  let expired = 0;
  for (const invitation of candidates) {
    if (invitation.status !== "pending") continue;
    if (expired >= limit) return { expired, more: true };
    await ctx.db.patch(invitation._id, { status: "expired", updated_at: now });
    await emit(ctx, {
      aggregateType: "invitation",
      aggregateId: invitation._id,
      restaurantId: invitation.restaurant_id,
      actor: systemActor("tenancy.invitation-expiry"),
      occurredAt: now,
      fact: "InvitationExpired",
      payload: { email: invitation.email, expiredAt: invitation.expires_at },
      eventKey: `invitation:${invitation._id}:expired:${invitation.expires_at}`,
    });
    expired += 1;
  }
  return { expired, more: candidates.length === limit * 2 };
}

// ---------------------------------------------------------------------------
// Restaurant suspension (5.8, D11)
// ---------------------------------------------------------------------------

/**
 * Suspend: close open work so nothing dangles (D11), turn the restaurant and
 * its active memberships off, and remember which memberships that was.
 */
export async function suspendRestaurant(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants">; reason?: string; actor: UserActor }
): Promise<{ sessionsClosed: number; sessionsLeftOpen: number; shiftClosed: boolean; membershipsDeactivated: number }> {
  const restaurant = await ctx.db.get(args.restaurantId);
  if (!restaurant) throw new ConvexError({ code: "NOT_FOUND", message: "Restaurant not found" });
  const now = Date.now();
  const reason = args.reason?.trim() || "suspended by platform";

  // Open sessions: same close as staff would do, unpaid unserved orders
  // cancelled. A table with served food that is still unpaid stays open:
  // cancelling it would erase real revenue, and refusing would make a
  // restaurant impossible to suspend. It is still there on reactivation.
  // closeSession checks for served food before writing anything.
  const activeSessions = await ctx.db
    .query("table_sessions")
    .withIndex("by_restaurant_and_status", (q) => q.eq("restaurant_id", args.restaurantId).eq("status", "active"))
    .collect();
  let sessionsClosed = 0;
  let sessionsLeftOpen = 0;
  for (const session of activeSessions) {
    try {
      await closeSession(ctx, { sessionId: session._id, reason: "suspended", cancelUnpaidOrders: true, actor: args.actor });
      sessionsClosed += 1;
    } catch (error) {
      const code = error instanceof ConvexError ? (error.data as { code?: string } | undefined)?.code : undefined;
      if (code !== "SESSION_HAS_SERVED_UNPAID_ORDERS") throw error;
      sessionsLeftOpen += 1;
    }
  }

  // Open shift: forced Z with nothing counted. The report shows the cash as
  // uncounted (difference = −expected) instead of inventing a count.
  const openShift = await ctx.db
    .query("register_shifts")
    .withIndex("by_restaurant_and_status", (q) => q.eq("restaurant_id", args.restaurantId).eq("status", "open"))
    .first();
  let shiftClosed = false;
  if (openShift) {
    const summary = await computeShiftSummaryFromLedger(ctx, openShift);
    if (summary) {
      const { expectedCard } = expectedTotals(openShift, summary);
      await closeShift(ctx, {
        restaurantId: args.restaurantId,
        shiftId: openShift._id,
        summary,
        cashDenominationBreakdown: UNCOUNTED_DRAWER,
        countedCardTotalCents: expectedCard,
        notes: `Closed automatically on suspension (${reason}). Cash was not counted.`,
        force: { reason: `suspended: ${reason}` },
        actor: args.actor,
      });
      shiftClosed = true;
    }
  }

  const memberships = await ctx.db
    .query("restaurant_staff")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
    .collect();
  const deactivatedIds: Id<"restaurant_staff">[] = [];
  for (const membership of memberships) {
    if (!membership.is_active) continue;
    await ctx.db.patch(membership._id, { is_active: false, updated_at: now });
    deactivatedIds.push(membership._id);
  }

  await ctx.db.patch(args.restaurantId, {
    is_active: false,
    suspended_at: now,
    suspension_reason: reason,
    // Keep earlier bookkeeping if suspend runs twice.
    suspended_membership_ids: [...(restaurant.suspended_membership_ids ?? []), ...deactivatedIds],
    updated_at: now,
  });

  await emit(ctx, {
    aggregateType: "restaurant",
    aggregateId: args.restaurantId,
    restaurantId: args.restaurantId,
    actor: args.actor,
    occurredAt: now,
    fact: "RestaurantSuspended",
    payload: { reason, sessionsClosed, sessionsLeftOpen, shiftClosed, membershipsDeactivated: deactivatedIds.length },
  });
  return { sessionsClosed, sessionsLeftOpen, shiftClosed, membershipsDeactivated: deactivatedIds.length };
}

/** Reactivate: restore only the memberships suspension turned off. */
export async function reactivateRestaurant(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants">; reason?: string; actor: UserActor }
): Promise<{ membershipsRestored: number }> {
  const restaurant = await ctx.db.get(args.restaurantId);
  if (!restaurant) throw new ConvexError({ code: "NOT_FOUND", message: "Restaurant not found" });
  const now = Date.now();
  let restored = 0;
  for (const staffId of restaurant.suspended_membership_ids ?? []) {
    const membership = await ctx.db.get(staffId);
    if (!membership || membership.is_active) continue;
    await ctx.db.patch(staffId, { is_active: true, updated_at: now });
    restored += 1;
  }
  await ctx.db.patch(args.restaurantId, {
    is_active: true,
    suspended_at: undefined,
    suspension_reason: undefined,
    suspended_membership_ids: undefined,
    updated_at: now,
  });
  await emit(ctx, {
    aggregateType: "restaurant",
    aggregateId: args.restaurantId,
    restaurantId: args.restaurantId,
    actor: args.actor,
    occurredAt: now,
    fact: "RestaurantReactivated",
    payload: { reason: args.reason, membershipsRestored: restored },
  });
  return { membershipsRestored: restored };
}

/** Read helper shared with permissions: the restaurant document or a NOT_FOUND. */
export async function getRestaurantOrThrow(ctx: DbCtx, restaurantId: Id<"restaurants">): Promise<Doc<"restaurants">> {
  const restaurant = await ctx.db.get(restaurantId);
  if (!restaurant) throw new ConvexError({ code: "NOT_FOUND", message: "Restaurant not found" });
  return restaurant;
}

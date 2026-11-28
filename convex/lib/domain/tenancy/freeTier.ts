/**
 * Free menu tier (FREE_TIER=menu): who may open a free restaurant, the
 * early-access waiting list for the locked features, granting early access,
 * and archiving free restaurants nobody set up.
 *
 * What each tier includes lives in convex/lib/planLimits.ts; the server check
 * is `requireFeature` in convex/lib/permissions.ts.
 */
import { ConvexError } from "convex/values";
import type { Doc, Id } from "../../../_generated/dataModel";
import type { MutationCtx } from "../../../_generated/server";
import type { Feature } from "../../planLimits";
import { enforceRateLimit } from "../../securityControls";
import { freeTier } from "../../serviceConfig";
import { emit, type Actor } from "../events";

export type LockedFeature = Exclude<Feature, "menu">;

/** Restaurants one person may own on the free tier. */
export const MAX_FREE_RESTAURANTS_PER_OWNER = 3;
/** New restaurants per person per day, whatever the tier. */
export const RESTAURANT_CREATES_PER_DAY = 5;
/** A free restaurant with no dishes this long after sign-up is archived. */
export const FREE_IDLE_DAYS_DEFAULT = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Guards a new restaurant against sign-up abuse. Always rate limited; on the
 * free menu tier the email must be verified and one person can own only a
 * few restaurants.
 */
export async function assertCanCreateRestaurant(
  ctx: MutationCtx,
  user: Doc<"users">,
  identity: { emailVerified?: boolean } | null
): Promise<void> {
  await enforceRateLimit(ctx, {
    scope: "restaurants.create",
    key: user._id,
    maxAttempts: RESTAURANT_CREATES_PER_DAY,
    windowMs: DAY_MS,
    blockMs: DAY_MS,
  });
  if (freeTier() !== "menu") return;

  // Clerk puts email_verified in the token; absent means the template does
  // not carry it, and Clerk's own sign-up verification still applies.
  if (identity?.emailVerified === false) {
    throw new ConvexError({ code: "EMAIL_NOT_VERIFIED", message: "Verify your email address before creating a restaurant." });
  }
  const owned = await ctx.db
    .query("restaurants")
    .withIndex("by_owner_id", (q) => q.eq("owner_id", user._id))
    .collect();
  const free = owned.filter((restaurant) => !restaurant.early_access_granted_at && restaurant.is_active);
  if (free.length >= MAX_FREE_RESTAURANTS_PER_OWNER) {
    throw new ConvexError({
      code: "PLAN_LIMIT_EXCEEDED",
      message: `The free plan allows ${MAX_FREE_RESTAURANTS_PER_OWNER} restaurants per person.`,
    });
  }
}

/**
 * Records that a restaurant wants a locked feature. One row per restaurant and
 * feature; asking again only updates the answer.
 */
export async function recordFeatureInterest(
  ctx: MutationCtx,
  args: {
    restaurantId: Id<"restaurants">;
    userId: Id<"users">;
    feature: LockedFeature;
    currentTool?: string;
  }
): Promise<{ created: boolean }> {
  await enforceRateLimit(ctx, {
    scope: "featureInterest.record",
    key: args.userId,
    maxAttempts: 30,
    windowMs: 60 * 60 * 1000,
    blockMs: 60 * 60 * 1000,
  });
  const currentTool = args.currentTool?.trim().slice(0, 200) || undefined;
  const now = Date.now();
  const existing = await ctx.db
    .query("feature_interest")
    .withIndex("by_restaurant_and_feature", (q) => q.eq("restaurant_id", args.restaurantId).eq("feature", args.feature))
    .unique();
  if (existing) {
    if (currentTool && currentTool !== existing.current_tool) {
      await ctx.db.patch(existing._id, { current_tool: currentTool, updated_at: now });
    }
    return { created: false };
  }
  await ctx.db.insert("feature_interest", {
    restaurant_id: args.restaurantId,
    user_id: args.userId,
    feature: args.feature,
    current_tool: currentTool,
    created_at: now,
    updated_at: now,
  });
  await emit(ctx, {
    aggregateType: "restaurant",
    aggregateId: args.restaurantId,
    restaurantId: args.restaurantId,
    actor: { kind: "user", userId: args.userId },
    occurredAt: now,
    fact: "FeatureInterestRecorded",
    payload: { feature: args.feature, currentTool },
  });
  return { created: true };
}

/** Every feature for this restaurant, without a subscription. */
export async function grantEarlyAccess(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants">; actor: Actor & { kind: "user" } }
): Promise<void> {
  const restaurant = await ctx.db.get(args.restaurantId);
  if (!restaurant) throw new ConvexError({ code: "NOT_FOUND", message: "Restaurant not found" });
  if (restaurant.early_access_granted_at) return;
  const now = Date.now();
  await ctx.db.patch(args.restaurantId, {
    early_access_granted_at: now,
    early_access_granted_by: args.actor.userId,
    updated_at: now,
  });
  await emit(ctx, {
    aggregateType: "restaurant",
    aggregateId: args.restaurantId,
    restaurantId: args.restaurantId,
    actor: args.actor,
    occurredAt: now,
    fact: "EarlyAccessGranted",
    payload: {},
  });
}

/** Back to the free tier; data in the locked features is kept. */
export async function revokeEarlyAccess(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants">; actor: Actor & { kind: "user" } }
): Promise<void> {
  const restaurant = await ctx.db.get(args.restaurantId);
  if (!restaurant) throw new ConvexError({ code: "NOT_FOUND", message: "Restaurant not found" });
  if (!restaurant.early_access_granted_at) return;
  const now = Date.now();
  await ctx.db.patch(args.restaurantId, {
    early_access_granted_at: undefined,
    early_access_granted_by: undefined,
    updated_at: now,
  });
  await emit(ctx, {
    aggregateType: "restaurant",
    aggregateId: args.restaurantId,
    restaurantId: args.restaurantId,
    actor: args.actor,
    occurredAt: now,
    fact: "EarlyAccessRevoked",
    payload: {},
  });
}

export function freeIdleDays(): number {
  const raw = Number(process.env.FREE_IDLE_DAYS ?? FREE_IDLE_DAYS_DEFAULT);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : FREE_IDLE_DAYS_DEFAULT;
}

/**
 * Archives free restaurants that never got a single dish, `FREE_IDLE_DAYS`
 * after they were created. Archived, not deleted: a platform admin can bring
 * one back. Only runs on the free menu tier.
 */
export async function archiveIdleFreeRestaurants(
  ctx: MutationCtx,
  args: { now?: number; limit?: number } = {}
): Promise<{ archived: number }> {
  if (freeTier() !== "menu") return { archived: 0 };
  const now = args.now ?? Date.now();
  const cutoff = now - freeIdleDays() * DAY_MS;
  const candidates = await ctx.db
    .query("restaurants")
    .withIndex("by_creation_time", (q) => q.lt("_creationTime", cutoff))
    .order("desc")
    .take(args.limit ?? 200);

  let archived = 0;
  for (const restaurant of candidates) {
    if (!restaurant.is_active || restaurant.archived_at || restaurant.early_access_granted_at) continue;
    const subscription = await ctx.db
      .query("restaurant_subscriptions")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurant._id))
      .first();
    if (subscription) continue;
    const dish = await ctx.db
      .query("items")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurant._id))
      .first();
    if (dish) continue;

    await ctx.db.patch(restaurant._id, {
      is_active: false,
      archived_at: now,
      archive_reason: "free_idle",
      updated_at: now,
    });
    await emit(ctx, {
      aggregateType: "restaurant",
      aggregateId: restaurant._id,
      restaurantId: restaurant._id,
      actor: { kind: "system", source: "free-tier-cleanup" },
      occurredAt: now,
      fact: "RestaurantArchived",
      payload: { reason: "free_idle", idleDays: freeIdleDays() },
    });
    archived += 1;
  }
  return { archived };
}

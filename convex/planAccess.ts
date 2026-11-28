/**
 * What a restaurant's plan includes, and the early-access waiting list for
 * what it does not (free menu tier, FREE_TIER=menu).
 */
import { v } from "convex/values";
import { internalMutation, mutation, query } from "./lib/server";
import { tenancy } from "./lib/domain";
import { getRestaurantFeatures } from "./lib/featureGates";
import { ALL_FEATURES } from "./lib/planLimits";
import { requirePlatformAdmin } from "./lib/platformAdmin";
import { requireRestaurantAccess } from "./lib/permissions";
import { freeTier } from "./lib/serviceConfig";

const lockedFeature = v.union(
  v.literal("ordering"),
  v.literal("tables"),
  v.literal("kitchen"),
  v.literal("payments"),
  v.literal("invoicing"),
  v.literal("staff"),
  v.literal("inventory"),
  v.literal("analytics")
);

/** The tier, which features are on, and which locked ones were already asked for. */
export const get = query({
  args: { restaurantId: v.id("restaurants") },
  handler: async (ctx, args) => {
    await requireRestaurantAccess(ctx, args.restaurantId);
    const restaurant = await ctx.db.get(args.restaurantId);
    const { tier, features } = await getRestaurantFeatures(ctx, args.restaurantId);
    const interests = await ctx.db
      .query("feature_interest")
      .withIndex("by_restaurant_and_feature", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();
    return {
      tier,
      freeTier: freeTier(),
      earlyAccess: Boolean(restaurant?.early_access_granted_at),
      features: Object.fromEntries(ALL_FEATURES.map((feature) => [feature, features.includes(feature)])) as Record<
        (typeof ALL_FEATURES)[number],
        boolean
      >,
      requested: interests.map((interest) => interest.feature),
      currentTool: interests.find((interest) => interest.current_tool)?.current_tool ?? null,
    };
  },
});

/** "Early access" click on a locked feature, with the optional answer. */
export const registerInterest = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    feature: lockedFeature,
    currentTool: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireRestaurantAccess(ctx, args.restaurantId);
    return tenancy.recordFeatureInterest(ctx, {
      restaurantId: args.restaurantId,
      userId: user._id,
      feature: args.feature,
      currentTool: args.currentTool,
    });
  },
});

// ---------------------------------------------------------------------------
// Platform admin
// ---------------------------------------------------------------------------

/** The waiting list, newest first, one entry per restaurant. */
export const listWaitingList = query({
  args: {},
  handler: async (ctx) => {
    await requirePlatformAdmin(ctx);
    const rows = await ctx.db.query("feature_interest").withIndex("by_created_at").order("desc").take(1000);
    const byRestaurant = new Map<string, typeof rows>();
    for (const row of rows) {
      const list = byRestaurant.get(row.restaurant_id) ?? [];
      list.push(row);
      byRestaurant.set(row.restaurant_id, list);
    }
    const entries = [];
    for (const [restaurantId, interests] of byRestaurant) {
      const restaurant = await ctx.db.get(interests[0].restaurant_id);
      if (!restaurant) continue;
      const owner = await ctx.db.get(restaurant.owner_id);
      entries.push({
        restaurantId,
        restaurantName: restaurant.name,
        slug: restaurant.slug,
        ownerEmail: owner?.email ?? null,
        features: interests.map((interest) => interest.feature),
        currentTool: interests.find((interest) => interest.current_tool)?.current_tool ?? null,
        firstAskedAt: Math.min(...interests.map((interest) => interest.created_at)),
        lastAskedAt: Math.max(...interests.map((interest) => interest.updated_at)),
        earlyAccess: Boolean(restaurant.early_access_granted_at),
      });
    }
    return entries;
  },
});

export const grantEarlyAccess = mutation({
  args: { restaurantId: v.id("restaurants") },
  handler: async (ctx, args) => {
    const admin = await requirePlatformAdmin(ctx);
    await tenancy.grantEarlyAccess(ctx, { restaurantId: args.restaurantId, actor: { kind: "user", userId: admin._id } });
  },
});

export const revokeEarlyAccess = mutation({
  args: { restaurantId: v.id("restaurants") },
  handler: async (ctx, args) => {
    const admin = await requirePlatformAdmin(ctx);
    await tenancy.revokeEarlyAccess(ctx, { restaurantId: args.restaurantId, actor: { kind: "user", userId: admin._id } });
  },
});

/** Daily: archive free restaurants that never got a dish. */
export const archiveIdleFreeRestaurants = internalMutation({
  args: {},
  handler: async (ctx) => tenancy.archiveIdleFreeRestaurants(ctx),
});

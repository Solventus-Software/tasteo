/**
 * Feature Gates and Subscription Lookup Helpers
 *
 * This module provides helper functions for checking subscription status and
 * counting resources. Used by mutations to enforce plan limits.
 *
 * @see convex/lib/planLimits.ts for tier limit definitions
 */

import { QueryCtx, MutationCtx } from "../lib/server";
import { Id } from "../_generated/dataModel";
import { type Feature, PlanTier, getPlanLimits, tierAllows, tierFeatures } from "./planLimits";
import { freeTier, subscriptionsEnabled } from "./serviceConfig";

// =============================================================================
// Type Aliases
// =============================================================================

type DbCtx = QueryCtx | MutationCtx;

// =============================================================================
// Plan Tier Constants
// =============================================================================

/**
 * Known Stripe product IDs mapped to plan tier names.
 * Matches the mapping in subscriptions.ts
 */
const PRODUCT_ID_TO_TIER: Record<string, PlanTier> = {
  // Production Stripe product IDs
  "prod_TJokoqsyIXs9WE": "basic",
  "prod_TCCYckUZYXWgW5": "pro",
  // Demo/seed Stripe product IDs
  "prod_basic_demo": "basic",
  "prod_pro_demo": "pro",
};

/**
 * Keywords to identify Basic tier plans by name.
 * Used as fallback when product ID is not recognized.
 */
const BASIC_TIER_KEYWORDS = ["starter", "basic", "básico", "basico"];

// =============================================================================
// Subscription Lookup Functions
// =============================================================================

/**
 * Get the plan tier for a restaurant based on their active subscription.
 *
 * This function:
 * 1. Finds the most recent active/trialing/past_due subscription
 * 2. Gets the associated subscription plan
 * 3. Maps the plan's Stripe product ID to a tier name
 *
 * @param ctx - Convex query or mutation context
 * @param restaurantId - The restaurant to check
 * @returns The plan tier ('none' | 'basic' | 'pro')
 *
 * @example
 * ```typescript
 * const tier = await getRestaurantPlanTier(ctx, args.restaurantId);
 * const limits = getPlanLimits(tier);
 * if (count >= limits.maxProducts) {
 *   throw new ConvexError({ code: 'PLAN_LIMIT_EXCEEDED' });
 * }
 * ```
 */
export async function getRestaurantPlanTier(
  ctx: DbCtx,
  restaurantId: Id<"restaurants">
): Promise<PlanTier> {
  // Granted early access by a platform admin: everything, no subscription.
  const restaurant = await ctx.db.get(restaurantId);
  if (restaurant?.early_access_granted_at) return "pro";
  const subscriptionTier = subscriptionsEnabled() ? await getSubscriptionTier(ctx, restaurantId) : "none";
  if (subscriptionTier !== "none") return subscriptionTier;
  return FREE_TIER_PLAN[freeTier()];
}

const FREE_TIER_PLAN = { none: "none", menu: "menu", full: "pro" } as const satisfies Record<string, PlanTier>;

/** The features this restaurant's tier includes. */
export async function getRestaurantFeatures(ctx: DbCtx, restaurantId: Id<"restaurants">): Promise<{ tier: PlanTier; features: readonly Feature[] }> {
  const tier = await getRestaurantPlanTier(ctx, restaurantId);
  return { tier, features: tierFeatures(tier) };
}

export async function restaurantHasFeature(ctx: DbCtx, restaurantId: Id<"restaurants">, feature: Feature): Promise<boolean> {
  return tierAllows(await getRestaurantPlanTier(ctx, restaurantId), feature);
}

/** The tier from the restaurant's active subscription, or "none". */
async function getSubscriptionTier(ctx: DbCtx, restaurantId: Id<"restaurants">): Promise<PlanTier> {
  try {
    // Get all subscriptions for this restaurant
    const subscriptions = await ctx.db
      .query("restaurant_subscriptions")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
      .collect();

    // Filter for active/trialing/past_due status (same logic as getCurrentSubscription)
    const activeStatuses = ["active", "trialing", "past_due"];
    const activeSubscriptions = subscriptions
      .filter((sub) => sub.status && activeStatuses.includes(sub.status))
      .sort((a, b) => (b.created_at || 0) - (a.created_at || 0));

    const subscription = activeSubscriptions[0];

    if (!subscription) {
      return "none";
    }

    // Validate subscription_plan_id exists before querying
    if (!subscription.subscription_plan_id) {
      console.error("Subscription missing subscription_plan_id:", subscription._id);
      return "none";
    }

    // Get the subscription plan
    const plan = await ctx.db.get(subscription.subscription_plan_id);

    if (!plan) {
      console.error("Subscription plan not found:", subscription.subscription_plan_id);
      return "none";
    }

    // Determine tier from product ID
    if (plan.stripe_product_id) {
      const tierFromProductId = PRODUCT_ID_TO_TIER[plan.stripe_product_id];
      if (tierFromProductId) {
        return tierFromProductId;
      }
    }

    // Fallback: check plan name for Basic keywords
    if (plan.name) {
      const lowerName = plan.name.toLowerCase();
      for (const keyword of BASIC_TIER_KEYWORDS) {
        if (lowerName.includes(keyword)) {
          return "basic";
        }
      }
    }

    // Default to Pro for unknown plans (fail open for paying customers)
    return "pro";
  } catch (error) {
    console.error("Error in getRestaurantPlanTier:", error);
    // Return "none" on error to avoid breaking the app
    return "none";
  }
}

// =============================================================================
// Resource Counting Functions
// =============================================================================

/**
 * Count the number of products (menu items) for a restaurant.
 *
 * This counts all items regardless of active status, since limits should
 * apply to total created items, not just visible ones.
 *
 * @param ctx - Convex query or mutation context
 * @param restaurantId - The restaurant to count products for
 * @returns The total number of items
 */
export async function countProductsByRestaurant(
  ctx: DbCtx,
  restaurantId: Id<"restaurants">
): Promise<number> {
  const items = await ctx.db
    .query("items")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
    .collect();

  return items.filter((item) => item.item_type !== "wildcard").length;
}

/**
 * Count the number of active staff members for a restaurant.
 *
 * This counts only active staff (is_active = true), since deactivated
 * staff don't consume seats.
 *
 * @param ctx - Convex query or mutation context
 * @param restaurantId - The restaurant to count staff for
 * @returns The number of active staff members
 */
export async function countStaffByRestaurant(
  ctx: DbCtx,
  restaurantId: Id<"restaurants">
): Promise<number> {
  const staff = await ctx.db
    .query("restaurant_staff")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
    .filter((q) => q.eq(q.field("is_active"), true))
    .collect();

  return staff.length;
}

/**
 * Count the number of tables for a restaurant.
 *
 * This counts all tables regardless of status (available, occupied, etc.),
 * since limits apply to created tables, not current availability.
 *
 * @param ctx - Convex query or mutation context
 * @param restaurantId - The restaurant to count tables for
 * @returns The total number of tables
 */
export async function countTablesByRestaurant(
  ctx: DbCtx,
  restaurantId: Id<"restaurants">
): Promise<number> {
  const tables = await ctx.db
    .query("restaurant_tables")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
    .collect();

  return tables.length;
}

/**
 * Count the number of structured menus for a restaurant.
 *
 * Structured menus are fixed-price menus like "Menu del día".
 * This counts all menus regardless of active status.
 *
 * @param ctx - Convex query or mutation context
 * @param restaurantId - The restaurant to count menus for
 * @returns The total number of structured menus
 */
export async function countMenusByRestaurant(
  ctx: DbCtx,
  restaurantId: Id<"restaurants">
): Promise<number> {
  const menus = await ctx.db
    .query("structured_menus")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
    .collect();

  return menus.length;
}

/**
 * Count the number of ingredients for a restaurant.
 *
 * This counts all ingredients regardless of active status, since limits should
 * apply to total created ingredients, not just active ones.
 *
 * @param ctx - Convex query or mutation context
 * @param restaurantId - The restaurant to count ingredients for
 * @returns The total number of ingredients
 */
export async function countIngredientsByRestaurant(
  ctx: DbCtx,
  restaurantId: Id<"restaurants">
): Promise<number> {
  const ingredients = await ctx.db
    .query("ingredients")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
    .collect();

  return ingredients.length;
}

// =============================================================================
// Convenience Function for Limit Checking
// =============================================================================

/**
 * Check if a restaurant can add more of a resource.
 *
 * Convenience function that combines tier lookup, counting, and limit checking.
 *
 * @param ctx - Convex query or mutation context
 * @param restaurantId - The restaurant to check
 * @param resource - The resource type to check
 * @returns Object with canAdd boolean, current count, and limit
 *
 * @example
 * ```typescript
 * import { checkResourceLimit } from "./lib/featureGates";
 * import { getPlanLimits } from "./lib/planLimits";
 *
 * const { canAdd, currentCount, limit } = await checkResourceLimit(ctx, restaurantId, "products");
 * if (!canAdd) {
 *   throw new ConvexError({
 *     code: "PLAN_LIMIT_EXCEEDED",
 *     message: `Cannot add more products. Current: ${currentCount}, Limit: ${limit}`,
 *     upgradeRequired: true,
 *   });
 * }
 * ```
 */
export async function checkResourceLimit(
  ctx: DbCtx,
  restaurantId: Id<"restaurants">,
  resource: "products" | "staff" | "tables" | "menus" | "ingredients"
): Promise<{
  canAdd: boolean;
  currentCount: number;
  limit: number;
  tier: PlanTier;
}> {
  const tier = await getRestaurantPlanTier(ctx, restaurantId);
  const limits = getPlanLimits(tier);

  let currentCount: number;
  let limit: number;

  switch (resource) {
    case "products":
      currentCount = await countProductsByRestaurant(ctx, restaurantId);
      limit = limits.maxProducts;
      break;
    case "staff":
      currentCount = await countStaffByRestaurant(ctx, restaurantId);
      limit = limits.maxStaff;
      break;
    case "tables":
      currentCount = await countTablesByRestaurant(ctx, restaurantId);
      limit = limits.maxTables;
      break;
    case "menus":
      currentCount = await countMenusByRestaurant(ctx, restaurantId);
      limit = limits.maxMenus;
      break;
    case "ingredients":
      currentCount = await countIngredientsByRestaurant(ctx, restaurantId);
      limit = limits.maxIngredients;
      break;
  }

  return {
    canAdd: currentCount < limit,
    currentCount,
    limit,
    tier,
  };
}

/**
 * Check if a restaurant can manage inventory based on their subscription tier.
 *
 * @param ctx - Convex query or mutation context
 * @param restaurantId - The restaurant to check
 * @returns Object with canManage boolean and tier info
 */
export async function checkInventoryAccess(
  ctx: DbCtx,
  restaurantId: Id<"restaurants">
): Promise<{
  canManageInventory: boolean;
  tier: PlanTier;
}> {
  const tier = await getRestaurantPlanTier(ctx, restaurantId);
  const limits = getPlanLimits(tier);

  return {
    canManageInventory: limits.canManageInventory,
    tier,
  };
}

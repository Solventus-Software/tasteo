/**
 * Convex Subscriptions Queries, Mutations, and Actions
 *
 * This module provides all subscription-related operations for the Tasteo platform.
 * Handles Stripe billing integration with subscription management.
 *
 * Features:
 * - Plan listing (public)
 * - Current subscription retrieval
 * - Trial eligibility checking
 * - Checkout session creation (via Stripe API)
 * - Portal session creation (via Stripe API)
 * - Subscription updates (upgrade/downgrade)
 * - Invoice history
 *
 * Security:
 * - Public queries for plans listing
 * - Authentication required for subscription operations
 * - Access control enforced via requireRestaurantAccess
 *
 * Architecture:
 * - Queries: Read-only database operations
 * - Mutations: Database writes
 * - Actions: External API calls (Stripe)
 */

import {
  query,
  action,
  internalMutation,
  internalQuery,
  QueryCtx,
  MutationCtx,
} from "./lib/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { checkRestaurantAccess } from "./lib/permissions";
import { getCurrentUser, requireUserIdentity } from "./lib/auth";
import { getRestaurantPlanTier } from "./lib/featureGates";
import { getPlanLimits } from "./lib/planLimits";
import { Id } from "./_generated/dataModel";
import { hasPlatformAdminAccess } from "./lib/platformAdmin";
import { decideRestaurantAccess } from "./lib/domain/tenancy/access";
import {
  createCheckoutSessionHandler,
  createPortalSessionHandler,
  refreshInvoiceUrlsHandler,
  syncSubscriptionHandler,
  syncPlansFromStripeHandler,
  UpdateSubscriptionResult,
  updateSubscriptionHandler,
} from "./lib/subscriptionActionHandlers";

async function requireSubscriptionAccess(
  ctx: QueryCtx | MutationCtx,
  restaurantId: Id<"restaurants">
): Promise<void> {
  const staffAccess = await checkRestaurantAccess(ctx, restaurantId);
  if (staffAccess) {
    return;
  }

  const user = await getCurrentUser(ctx);
  if (hasPlatformAdminAccess(user)) {
    return;
  }

  throw new ConvexError({
    code: "FORBIDDEN",
    message: "Access denied to this restaurant",
  });
}

// =============================================================================
// PUBLIC QUERIES (No auth required)
// =============================================================================

/**
 * Known Stripe product IDs mapped to display names.
 * Includes both production and demo/seed IDs.
 */
const PRODUCT_ID_TO_NAME: Record<string, string> = {
  // Production Stripe product IDs
  "prod_TJokoqsyIXs9WE": "Basic",
  "prod_TCCYckUZYXWgW5": "Pro",
  // Demo/seed Stripe product IDs
  "prod_basic_demo": "Basic",
  "prod_pro_demo": "Pro",
};

/**
 * Keywords to identify Basic tier plans by name.
 * Used as fallback when product ID is not recognized.
 */
const BASIC_TIER_KEYWORDS = ["starter", "basic", "básico", "basico"];

/**
 * Determine the display name for a plan based on its product ID or name.
 */
function getPlanDisplayName(plan: { stripe_product_id: string; name: string }): string {
  // Check by product ID first (most reliable)
  const mappedName = PRODUCT_ID_TO_NAME[plan.stripe_product_id];
  if (mappedName) {
    return mappedName;
  }

  // Fallback to name-based detection (case-insensitive)
  const lowerName = plan.name.toLowerCase();
  for (const keyword of BASIC_TIER_KEYWORDS) {
    if (lowerName.includes(keyword)) {
      return "Basic";
    }
  }

  // Default to Pro if not matched
  return "Pro";
}

/**
 * Get all active subscription plans.
 * Public endpoint for pricing page.
 */
export const getPlans = query({
  args: {},
  handler: async (ctx) => {
    const plans = await ctx.db
      .query("subscription_plans")
      .withIndex("by_is_active", (q) => q.eq("is_active", true))
      .collect();

    // Sort by sort_order
    plans.sort((a, b) => a.sort_order - b.sort_order);

    // Group plans by product ID (Basic vs Pro) and interval (monthly vs annual)
    const groupedPlans = plans.reduce(
      (acc, plan) => {
        const productName = getPlanDisplayName(plan);

        if (!acc[productName]) {
          acc[productName] = { monthly: null, annual: null };
        }
        if (plan.interval === "month") {
          acc[productName].monthly = plan;
        } else if (plan.interval === "year") {
          acc[productName].annual = plan;
        }
        return acc;
      },
      {} as Record<
        string,
        {
          monthly: (typeof plans)[0] | null;
          annual: (typeof plans)[0] | null;
        }
      >
    );

    return {
      plans,
      groupedPlans,
    };
  },
});

// =============================================================================
// AUTHENTICATED QUERIES
// =============================================================================

/**
 * Get current subscription for a restaurant.
 */
export const getCurrentSubscription = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireSubscriptionAccess(ctx, args.restaurantId);

    // Get the active subscription
    const subscriptions = await ctx.db
      .query("restaurant_subscriptions")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .collect();

    // Filter for active/trialing/past_due status
    const activeStatuses = ["active", "trialing", "past_due"];
    const activeSubscriptions = subscriptions
      .filter((sub) => activeStatuses.includes(sub.status))
      .sort((a, b) => b.created_at - a.created_at);

    const subscription = activeSubscriptions[0] || null;

    if (!subscription) {
      return null;
    }

    // Get subscription plan
    const plan = await ctx.db.get(subscription.subscription_plan_id);

    // Invoice history across every subscription this restaurant has had
    const invoices = await Promise.all(
      subscriptions.map((sub) =>
        ctx.db
          .query("subscription_invoices")
          .withIndex("by_restaurant_subscription_id", (q) =>
            q.eq("restaurant_subscription_id", sub._id)
          )
          .collect()
      )
    );
    const restaurantInvoices = invoices
      .flat()
      .sort((a, b) => b.created_at - a.created_at)
      .slice(0, 10);

    // Same rule the server enforces: past-due keeps working during grace.
    const restaurant = await ctx.db.get(args.restaurantId);
    const hasAccess =
      subscription.status !== "past_due" ||
      (restaurant !== null && decideRestaurantAccess(restaurant).allowed);

    return {
      ...subscription,
      id: subscription._id,
      subscription_plan: plan,
      invoices: restaurantInvoices,
      has_access: hasAccess,
    };
  },
});

/**
 * Check if restaurant is eligible for trial.
 * Eligible only if they've never had ANY subscription.
 */
export const checkTrialEligibility = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireSubscriptionAccess(ctx, args.restaurantId);

    // Check if restaurant has ever had ANY subscription
    const anySubscription = await ctx.db
      .query("restaurant_subscriptions")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .first();

    return {
      isEligible: !anySubscription,
    };
  },
});

/**
 * Check subscription access for a restaurant.
 * Returns access status, subscription info, and plan details.
 */
export const checkSubscriptionAccess = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    const staffAccess = await checkRestaurantAccess(ctx, args.restaurantId);
    const currentUser = await getCurrentUser(ctx);
    const hasAccess = Boolean(staffAccess) || hasPlatformAdminAccess(currentUser);

    if (!hasAccess) {
      return {
        hasAccess: false,
        hasActiveSubscription: false,
        plan: null,
        status: null,
        trialEnd: null,
      };
    }

    // Get active subscription
    const subscriptions = await ctx.db
      .query("restaurant_subscriptions")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .collect();

    const activeStatuses = ["active", "trialing"];
    const activeSubscription = subscriptions
      .filter((sub) => activeStatuses.includes(sub.status))
      .sort((a, b) => b.created_at - a.created_at)[0];

    if (!activeSubscription) {
      return {
        hasAccess: true,
        hasActiveSubscription: false,
        plan: null,
        status: null,
        trialEnd: null,
      };
    }

    const plan = await ctx.db.get(activeSubscription.subscription_plan_id);

    return {
      hasAccess: true,
      hasActiveSubscription: true,
      plan,
      status: activeSubscription.status,
      trialEnd: activeSubscription.trial_end || null,
    };
  },
});

/**
 * Get invoices for a restaurant.
 */
export const getInvoices = query({
  args: {
    restaurantId: v.id("restaurants"),
    limit: v.optional(v.number()),
    offset: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireSubscriptionAccess(ctx, args.restaurantId);

    const limit = args.limit || 20;
    const offset = args.offset || 0;

    // Get all subscriptions for this restaurant
    const subscriptions = await ctx.db
      .query("restaurant_subscriptions")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .collect();

    if (subscriptions.length === 0) {
      return {
        invoices: [],
        total: 0,
      };
    }

    const subscriptionIds = subscriptions.map((sub) => sub._id);

    // Get all invoices and filter for this restaurant
    const allInvoices = await ctx.db.query("subscription_invoices").collect();

    const restaurantInvoices = allInvoices
      .filter(
        (inv) =>
          subscriptionIds.includes(inv.restaurant_subscription_id) &&
          inv.status !== "draft"
      )
      .sort((a, b) => b.created_at - a.created_at);

    const total = restaurantInvoices.length;
    const paginatedInvoices = restaurantInvoices.slice(offset, offset + limit);

    return {
      invoices: paginatedInvoices.map((inv) => ({
        ...inv,
        id: inv._id,
      })),
      total,
    };
  },
});

/**
 * Get plan by Stripe price ID.
 */
export const getPlanByPriceId = query({
  args: {
    priceId: v.string(),
  },
  handler: async (ctx, args) => {
    const plan = await ctx.db
      .query("subscription_plans")
      .withIndex("by_stripe_price_id", (q) =>
        q.eq("stripe_price_id", args.priceId)
      )
      .first();

    return plan;
  },
});

// =============================================================================
// ADMIN ACTIONS (Plan synchronization)
// =============================================================================

/**
 * Sync subscription plans from Stripe.
 * This action fetches all active products and prices from Stripe and
 * creates/updates the corresponding subscription_plans records.
 *
 * Run this if the billing page shows no plans (empty subscription_plans table).
 */
export const syncPlansFromStripe = action({
  args: {},
  handler: async (ctx) => syncPlansFromStripeHandler(ctx),
});

// =============================================================================
// INTERNAL MUTATIONS (Called from actions)
// =============================================================================

/**
 * Create a new subscription plan.
 * Internal mutation called from syncPlansFromStripe.
 */
export const createSubscriptionPlan = internalMutation({
  args: {
    name: v.string(),
    description: v.optional(v.string()),
    stripe_product_id: v.string(),
    stripe_price_id: v.string(),
    unit_amount: v.number(),
    currency: v.string(),
    interval: v.union(v.literal("month"), v.literal("year")),
    is_active: v.boolean(),
    features: v.optional(v.any()),
    sort_order: v.number(),
    transaction_fee_percentage: v.optional(v.number()),
    transaction_fee_fixed_cents: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    return await ctx.db.insert("subscription_plans", {
      name: args.name,
      description: args.description,
      stripe_product_id: args.stripe_product_id,
      stripe_price_id: args.stripe_price_id,
      unit_amount: args.unit_amount,
      currency: args.currency,
      interval: args.interval,
      is_active: args.is_active,
      features: args.features,
      sort_order: args.sort_order,
      transaction_fee_percentage: args.transaction_fee_percentage,
      transaction_fee_fixed_cents: args.transaction_fee_fixed_cents,
      created_at: now,
      updated_at: now,
    });
  },
});

/**
 * Update an existing subscription plan.
 * Internal mutation called from syncPlansFromStripe.
 */
export const upsertSubscriptionPlan = internalMutation({
  args: {
    planId: v.id("subscription_plans"),
    data: v.object({
      name: v.string(),
      description: v.optional(v.string()),
      stripe_product_id: v.string(),
      stripe_price_id: v.string(),
      unit_amount: v.number(),
      currency: v.string(),
      interval: v.union(v.literal("month"), v.literal("year")),
      is_active: v.boolean(),
      features: v.optional(v.any()),
      sort_order: v.number(),
      transaction_fee_percentage: v.optional(v.number()),
      transaction_fee_fixed_cents: v.optional(v.number()),
    }),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.planId, {
      ...args.data,
      updated_at: Date.now(),
    });
  },
});

/**
 * Update restaurant's Stripe customer ID.
 * Internal mutation called from actions.
 */
export const updateRestaurantStripeCustomer = internalMutation({
  args: {
    restaurantId: v.id("restaurants"),
    stripeCustomerId: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.restaurantId, {
      stripe_customer_id: args.stripeCustomerId,
      updated_at: Date.now(),
    });
  },
});

/**
 * Update subscription plan in database.
 * Internal mutation called from actions after Stripe update.
 */
export const updateSubscriptionPlan = internalMutation({
  args: {
    subscriptionId: v.id("restaurant_subscriptions"),
    planId: v.id("subscription_plans"),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.subscriptionId, {
      subscription_plan_id: args.planId,
      updated_at: Date.now(),
    });
  },
});

// =============================================================================
// ACTIONS (External API calls - Stripe)
// =============================================================================

/**
 * Create Stripe Checkout session for new subscription.
 *
 * This is an action because it calls the external Stripe API.
 */
export const createCheckoutSession = action({
  args: {
    restaurantId: v.id("restaurants"),
    priceId: v.string(),
    successUrl: v.string(),
    cancelUrl: v.string(),
    withTrial: v.optional(v.boolean()),
    locale: v.optional(v.union(v.literal("en"), v.literal("es"))),
  },
  handler: async (ctx, args) => createCheckoutSessionHandler(ctx, args),
});

/**
 * Refresh a restaurant's subscription from Stripe (used after checkout).
 */
export const syncSubscription = action({
  args: { restaurantId: v.id("restaurants") },
  handler: async (ctx, args) => syncSubscriptionHandler(ctx, args),
});

/**
 * Create Stripe Customer Portal session.
 *
 * This is an action because it calls the external Stripe API.
 */
export const createPortalSession = action({
  args: {
    restaurantId: v.id("restaurants"),
    returnUrl: v.string(),
    targetPriceId: v.optional(v.string()),
    locale: v.optional(v.union(v.literal("en"), v.literal("es"))),
  },
  handler: async (ctx, args) => createPortalSessionHandler(ctx, args),
});

/**
 * Update existing subscription (upgrade/downgrade).
 *
 * This is an action because it calls the external Stripe API.
 */
export const updateSubscription = action({
  args: {
    restaurantId: v.id("restaurants"),
    newPriceId: v.string(),
  },
  handler: async (ctx, args): Promise<UpdateSubscriptionResult> =>
    updateSubscriptionHandler(ctx, args),
});

/**
 * Refresh invoice URLs from Stripe.
 *
 * This is an action because it calls the external Stripe API.
 */
export const refreshInvoiceUrls = action({
  args: {
    restaurantId: v.id("restaurants"),
    invoiceIds: v.array(v.string()),
  },
  handler: async (ctx, args) => refreshInvoiceUrlsHandler(ctx, args),
});

// =============================================================================
// INTERNAL QUERIES (Called from actions)
// =============================================================================

/**
 * Get restaurant for action.
 * Internal query to be called from actions.
 */
export const getRestaurantForAction = internalQuery({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.restaurantId);
  },
});

/**
 * Check access for action.
 * Internal query to verify restaurant access from actions.
 */
export const checkAccessForAction = internalQuery({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    const staffAccess = await checkRestaurantAccess(ctx, args.restaurantId);
    if (staffAccess) {
      return true;
    }

    const currentUser = await getCurrentUser(ctx);
    return hasPlatformAdminAccess(currentUser);
  },
});

/**
 * Get plan by price ID for action.
 * Internal query called from actions.
 */
export const getPlanByPriceIdForAction = internalQuery({
  args: {
    priceId: v.string(),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("subscription_plans")
      .withIndex("by_stripe_price_id", (q) =>
        q.eq("stripe_price_id", args.priceId)
      )
      .first();
  },
});

/**
 * Get active subscription for action.
 * Internal query called from actions.
 */
export const getActiveSubscriptionForAction = internalQuery({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    const subscriptions = await ctx.db
      .query("restaurant_subscriptions")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .collect();

    const activeStatuses = ["active", "trialing", "past_due"];
    const activeSubscription = subscriptions
      .filter((sub) => activeStatuses.includes(sub.status))
      .sort((a, b) => b.created_at - a.created_at)[0];

    if (!activeSubscription) {
      return null;
    }

    // Get plan details
    const plan = await ctx.db.get(activeSubscription.subscription_plan_id);

    return {
      ...activeSubscription,
      _id: activeSubscription._id,
      plan,
    };
  },
});

/**
 * Check if restaurant has any subscription.
 * Internal query called from actions.
 */
export const hasAnySubscriptionForAction = internalQuery({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    const subscription = await ctx.db
      .query("restaurant_subscriptions")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .first();

    return !!subscription;
  },
});

// =============================================================================
// TRANSACTION FEE QUERIES (Public - for payment processing)
// =============================================================================

/**
 * Default transaction fees for restaurants without an active subscription.
 * Uses Basic tier fees as the default.
 */
const DEFAULT_TRANSACTION_FEES = {
  percentage: 0.026, // 2.6%
  fixedCents: 30, // €0.30
};

/**
 * Get transaction fees for a restaurant based on their subscription plan.
 * Public endpoint - no auth required since it's called from guest checkout.
 *
 * Returns:
 * - percentage: Decimal fee percentage (e.g., 0.026 for 2.6%)
 * - fixedCents: Fixed fee in cents (e.g., 30 for €0.30)
 * - planName: The plan name for logging (e.g., "Basic", "Pro")
 */
export const getTransactionFeesForRestaurant = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    // Find active subscription for the restaurant
    const subscriptions = await ctx.db
      .query("restaurant_subscriptions")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .collect();

    // Filter for active/trialing status
    const activeStatuses = ["active", "trialing"];
    const activeSubscription = subscriptions
      .filter((sub) => activeStatuses.includes(sub.status))
      .sort((a, b) => b.created_at - a.created_at)[0];

    if (!activeSubscription) {
      return {
        ...DEFAULT_TRANSACTION_FEES,
        planName: "Default (no subscription)",
      };
    }

    // Get subscription plan
    const plan = await ctx.db.get(activeSubscription.subscription_plan_id);

    if (!plan) {
      return {
        ...DEFAULT_TRANSACTION_FEES,
        planName: "Default (plan not found)",
      };
    }

    // Return plan-specific fees or defaults if not set
    return {
      percentage: plan.transaction_fee_percentage ?? DEFAULT_TRANSACTION_FEES.percentage,
      fixedCents: plan.transaction_fee_fixed_cents ?? DEFAULT_TRANSACTION_FEES.fixedCents,
      planName: getPlanDisplayName(plan),
    };
  },
});

// =============================================================================
// RESOURCE USAGE QUERY
// =============================================================================

/**
 * Get resource usage counts for a restaurant along with plan limits.
 * Used by the useFeatureAccess hook to calculate remaining slots.
 *
 * Returns counts for products, staff, tables, menus, and ingredients, plus the plan limits.
 */
export const getResourceUsage = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireUserIdentity(ctx);

    // Get current tier
    const tier = await getRestaurantPlanTier(ctx, args.restaurantId);
    const limits = getPlanLimits(tier);

    // Count resources in parallel
    const [products, staff, tables, menus, ingredients] = await Promise.all([
      ctx.db
        .query("items")
        .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
        .collect(),
      ctx.db
        .query("restaurant_staff")
        .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
        .filter((q) => q.eq(q.field("is_active"), true))
        .collect(),
      ctx.db
        .query("restaurant_tables")
        .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
        .collect(),
      ctx.db
        .query("structured_menus")
        .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
        .collect(),
      ctx.db
        .query("ingredients")
        .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
        .collect(),
    ]);

    return {
      tier,
      counts: {
        products: products.length,
        staff: staff.length,
        tables: tables.length,
        menus: menus.length,
        ingredients: ingredients.length,
      },
      limits: {
        maxProducts: limits.maxProducts,
        maxStaff: limits.maxStaff,
        maxTables: limits.maxTables,
        maxMenus: limits.maxMenus,
        maxIngredients: limits.maxIngredients,
      },
      features: {
        canAccessDashboard: limits.canAccessDashboard,
        canCreateStructuredMenus: limits.canCreateStructuredMenus,
        canCreatePreparationZones: limits.canCreatePreparationZones,
        canManageInventory: limits.canManageInventory,
        hasAdvancedAnalytics: limits.hasAdvancedAnalytics,
        hasPrioritySupport: limits.hasPrioritySupport,
        dataRetentionDays: limits.dataRetentionDays,
      },
    };
  },
});

// =============================================================================
// Downgrade Validation
// =============================================================================

/**
 * Known Stripe product IDs mapped to plan tiers.
 * Used for downgrade validation to determine target plan limits.
 */
const PRODUCT_ID_TO_TIER: Record<string, "basic" | "pro"> = {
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
const BASIC_TIER_KEYWORDS_FOR_DOWNGRADE = ["starter", "basic", "básico", "basico"];

/**
 * Determine the plan tier from a subscription plan document.
 */
function getPlanTierFromPlan(plan: { stripe_product_id: string; name: string }): "basic" | "pro" {
  // Check by product ID first (most reliable)
  const tierFromProductId = PRODUCT_ID_TO_TIER[plan.stripe_product_id];
  if (tierFromProductId) {
    return tierFromProductId;
  }

  // Fallback to name-based detection
  const lowerName = plan.name.toLowerCase();
  for (const keyword of BASIC_TIER_KEYWORDS_FOR_DOWNGRADE) {
    if (lowerName.includes(keyword)) {
      return "basic";
    }
  }

  // Default to Pro for unknown plans
  return "pro";
}

/**
 * Check if a restaurant can downgrade to a specific plan.
 *
 * Returns detailed information about which resource limits would be exceeded
 * if the downgrade were to proceed. Used by the UI to show helpful messages
 * about what needs to be reduced before downgrading.
 *
 * @returns Object with canDowngrade boolean and details about any violations
 */
export const checkDowngradeEligibility = query({
  args: {
    restaurantId: v.id("restaurants"),
    targetPlanId: v.id("subscription_plans"),
  },
  handler: async (ctx, args) => {
    await requireUserIdentity(ctx);

    // Get the target plan
    const targetPlan = await ctx.db.get(args.targetPlanId);
    if (!targetPlan) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Target plan not found",
      });
    }

    // Determine target plan's tier
    const targetTier = getPlanTierFromPlan(targetPlan);
    const targetLimits = getPlanLimits(targetTier);

    // Count current resources
    const [products, staff, tables, menus] = await Promise.all([
      ctx.db
        .query("items")
        .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
        .collect(),
      ctx.db
        .query("restaurant_staff")
        .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
        .filter((q) => q.eq(q.field("is_active"), true))
        .collect(),
      ctx.db
        .query("restaurant_tables")
        .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
        .collect(),
      ctx.db
        .query("structured_menus")
        .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
        .collect(),
    ]);

    const currentCounts = {
      products: products.length,
      staff: staff.length,
      tables: tables.length,
      menus: menus.length,
    };

    // Check each resource against target plan limits
    const violations: Array<{
      resource: "products" | "staff" | "tables" | "menus";
      current: number;
      limit: number;
      excess: number;
    }> = [];

    if (currentCounts.products > targetLimits.maxProducts && targetLimits.maxProducts !== Infinity) {
      violations.push({
        resource: "products",
        current: currentCounts.products,
        limit: targetLimits.maxProducts,
        excess: currentCounts.products - targetLimits.maxProducts,
      });
    }

    if (currentCounts.staff > targetLimits.maxStaff && targetLimits.maxStaff !== Infinity) {
      violations.push({
        resource: "staff",
        current: currentCounts.staff,
        limit: targetLimits.maxStaff,
        excess: currentCounts.staff - targetLimits.maxStaff,
      });
    }

    if (currentCounts.tables > targetLimits.maxTables && targetLimits.maxTables !== Infinity) {
      violations.push({
        resource: "tables",
        current: currentCounts.tables,
        limit: targetLimits.maxTables,
        excess: currentCounts.tables - targetLimits.maxTables,
      });
    }

    if (currentCounts.menus > targetLimits.maxMenus && targetLimits.maxMenus !== Infinity) {
      violations.push({
        resource: "menus",
        current: currentCounts.menus,
        limit: targetLimits.maxMenus,
        excess: currentCounts.menus - targetLimits.maxMenus,
      });
    }

    return {
      canDowngrade: violations.length === 0,
      targetTier,
      targetLimits: {
        maxProducts: targetLimits.maxProducts,
        maxStaff: targetLimits.maxStaff,
        maxTables: targetLimits.maxTables,
        maxMenus: targetLimits.maxMenus,
      },
      currentCounts,
      violations,
    };
  },
});

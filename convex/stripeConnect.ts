/**
 * Convex Stripe Connect Module
 *
 * Handles Stripe Connect account operations:
 * - Create connected account
 * - Get account status
 * - Create onboarding session
 * - Create dashboard login link
 *
 * Uses Convex actions for external Stripe API calls.
 */

import { restaurantHasFeature } from "./lib/featureGates";
import { featureLocked } from "./lib/permissions";
import { v } from "convex/values";
import { action, internalQuery, internalMutation } from "./lib/server";
import { internal } from "./_generated/api";
import Stripe from "stripe";

// =============================================================================
// Constants
// =============================================================================

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

// =============================================================================
// Internal Queries (for actions to verify access)
// =============================================================================

/**
 * Get user by Clerk ID (internal, for actions)
 */
export const getUserByClerkId = internalQuery({
  args: { clerkId: v.string() },
  handler: async (ctx, { clerkId }) => {
    return await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerk_id", clerkId))
      .first();
  },
});

/**
 * Get restaurant by ID (internal, for actions)
 */
export const getRestaurantById = internalQuery({
  args: { restaurantId: v.id("restaurants") },
  handler: async (ctx, { restaurantId }) => {
    return await ctx.db.get(restaurantId);
  },
});

/**
 * Get restaurant by Stripe account ID (internal, for actions)
 */
export const getRestaurantByStripeAccountId = internalQuery({
  args: { stripeAccountId: v.string() },
  handler: async (ctx, { stripeAccountId }) => {
    return await ctx.db
      .query("restaurants")
      .withIndex("by_stripe_connect_account_id", (q) =>
        q.eq("stripe_connect_account_id", stripeAccountId)
      )
      .first();
  },
});

/**
 * Check if user has access to restaurant (internal, for actions)
 */
export const checkUserRestaurantAccess = internalQuery({
  args: {
    userId: v.id("users"),
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, { userId, restaurantId }) => {
    const restaurant = await ctx.db.get(restaurantId);
    if (!restaurant) return { hasAccess: false, isOwner: false };
    // Online card payments are not part of the free menu tier.
    if (!(await restaurantHasFeature(ctx, restaurantId, "payments"))) throw featureLocked("payments");

    const isOwner = restaurant.owner_id === userId;
    if (isOwner) return { hasAccess: true, isOwner: true };

    // Check staff membership
    const staffRecord = await ctx.db
      .query("restaurant_staff")
      .withIndex("by_user_and_restaurant", (q) =>
        q.eq("user_id", userId).eq("restaurant_id", restaurantId)
      )
      .first();

    return {
      hasAccess: !!staffRecord,
      isOwner: false,
    };
  },
});

// =============================================================================
// Internal Mutations (for actions to update database)
// =============================================================================

/**
 * Update restaurant with Stripe Connect account ID
 */
export const updateRestaurantStripeAccount = internalMutation({
  args: {
    restaurantId: v.id("restaurants"),
    stripeConnectAccountId: v.string(),
    stripeConnectCountry: v.string(),
    stripeConnectDefaultCurrency: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.restaurantId, {
      stripe_connect_account_id: args.stripeConnectAccountId,
      stripe_connect_country: args.stripeConnectCountry,
      stripe_connect_default_currency: args.stripeConnectDefaultCurrency,
      // A new account cannot charge until Stripe says so.
      stripe_connect_charges_enabled: false,
      stripe_connect_updated_at: Date.now(),
    });
  },
});

/**
 * Update restaurant Stripe Connect status
 */
export const updateRestaurantStripeStatus = internalMutation({
  args: {
    restaurantId: v.id("restaurants"),
    onboardingComplete: v.boolean(),
    chargesEnabled: v.boolean(),
    payoutsEnabled: v.boolean(),
    detailsSubmitted: v.boolean(),
    requirementsCurrentlyDue: v.array(v.string()),
    requirementsEventuallyDue: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.restaurantId, {
      stripe_connect_onboarding_complete: args.onboardingComplete,
      stripe_connect_charges_enabled: args.chargesEnabled,
      stripe_connect_payouts_enabled: args.payoutsEnabled,
      stripe_connect_details_submitted: args.detailsSubmitted,
      stripe_connect_requirements_currently_due: args.requirementsCurrentlyDue,
      stripe_connect_requirements_eventually_due: args.requirementsEventuallyDue,
      stripe_connect_updated_at: Date.now(),
    });
  },
});

/**
 * Stripe `account.updated`: what the account may do now.
 */
export const handleAccountUpdated = internalMutation({
  args: {
    accountId: v.string(),
    chargesEnabled: v.boolean(),
    payoutsEnabled: v.boolean(),
    detailsSubmitted: v.boolean(),
    requirementsCurrentlyDue: v.array(v.string()),
    requirementsEventuallyDue: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const restaurants = await ctx.db
      .query("restaurants")
      .withIndex("by_stripe_connect_account_id", (q) => q.eq("stripe_connect_account_id", args.accountId))
      .collect();
    for (const restaurant of restaurants) {
      await ctx.db.patch(restaurant._id, {
        stripe_connect_onboarding_complete: args.detailsSubmitted && args.chargesEnabled,
        stripe_connect_charges_enabled: args.chargesEnabled,
        stripe_connect_payouts_enabled: args.payoutsEnabled,
        stripe_connect_details_submitted: args.detailsSubmitted,
        stripe_connect_requirements_currently_due: args.requirementsCurrentlyDue,
        stripe_connect_requirements_eventually_due: args.requirementsEventuallyDue,
        stripe_connect_updated_at: Date.now(),
      });
    }
  },
});

// =============================================================================
// Actions (External Stripe API calls)
// =============================================================================

// Return types for actions to avoid excessive type inference depth
type CreateConnectResult =
  | { success: true; accountId: string }
  | { success: false; error: string };

type AccountStatus = {
  onboardingComplete: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  requirementsCurrentlyDue: string[];
  requirementsEventuallyDue: string[];
};

type AccountStatusResult =
  | { success: true; hasAccount: true; accountId: string; accountStatus: AccountStatus }
  | { success: true; hasAccount: false; accountStatus: null }
  | { success: false; error: string };

type OnboardingResult =
  | { success: true; url?: string; clientSecret?: string; accountId: string }
  | { success: false; error: string };

type DashboardResult =
  | { success: true; url: string; accountType?: string }
  | { success: false; error: string };

/**
 * Create a new Stripe Connect account for a restaurant
 */
export const createConnectAccount = action({
  args: {
    restaurantId: v.id("restaurants"),
    country: v.optional(v.string()),
    email: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<CreateConnectResult> => {
    // Verify authentication
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      return { success: false, error: "Unauthorized" };
    }

    // Get user from database
    const user = await ctx.runQuery(internal.stripeConnect.getUserByClerkId, {
      clerkId: identity.subject,
    });
    if (!user) {
      return { success: false, error: "User not found" };
    }

    // Get restaurant
    const restaurant = await ctx.runQuery(internal.stripeConnect.getRestaurantById, {
      restaurantId: args.restaurantId,
    });
    if (!restaurant) {
      return { success: false, error: "Restaurant not found" };
    }

    // Verify access
    const access = await ctx.runQuery(internal.stripeConnect.checkUserRestaurantAccess, {
      userId: user._id,
      restaurantId: args.restaurantId,
    });
    if (!access.hasAccess) {
      return { success: false, error: "Access denied to this restaurant" };
    }

    // Check if already has account
    if (restaurant.stripe_connect_account_id) {
      return { success: false, error: "Restaurant already has a Stripe account" };
    }

    // Initialize Stripe
    const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeSecretKey) {
      return { success: false, error: "Stripe not configured" };
    }

    const stripe = new Stripe(stripeSecretKey, {
      apiVersion: "2025-08-27.basil",
    });

    const country = (args.country || "ES").toUpperCase();

    try {
      // Create Stripe Connect account
      const account = await stripe.accounts.create({
        type: "express",
        country,
        email: args.email || restaurant.email || undefined,
        business_profile: {
          name: restaurant.name,
          support_address: restaurant.address
            ? {
                line1: restaurant.address,
                city: restaurant.city || undefined,
                state: restaurant.province || undefined,
                postal_code: restaurant.postal_code || undefined,
                country,
              }
            : undefined,
        },
        metadata: {
          restaurant_id: args.restaurantId,
          restaurant_name: restaurant.name,
        },
      });

      // Update restaurant with Stripe account ID
      await ctx.runMutation(internal.stripeConnect.updateRestaurantStripeAccount, {
        restaurantId: args.restaurantId,
        stripeConnectAccountId: account.id,
        stripeConnectCountry: country,
        stripeConnectDefaultCurrency: restaurant.currency || "EUR",
      });

      return {
        success: true,
        accountId: account.id,
      };
    } catch (error) {
      console.error("Stripe Connect account creation error:", error);
      return {
        success: false,
        error: "Failed to create Stripe Connect account",
      };
    }
  },
});

/**
 * Get Stripe Connect account status for a restaurant
 */
export const getConnectAccountStatus = action({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args): Promise<AccountStatusResult> => {
    // Verify authentication
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      return { success: false, error: "Unauthorized" };
    }

    // Get user from database
    const user = await ctx.runQuery(internal.stripeConnect.getUserByClerkId, {
      clerkId: identity.subject,
    });
    if (!user) {
      return { success: false, error: "User not found" };
    }

    // Get restaurant
    const restaurant = await ctx.runQuery(internal.stripeConnect.getRestaurantById, {
      restaurantId: args.restaurantId,
    });
    if (!restaurant) {
      return { success: false, error: "Restaurant not found" };
    }

    // Verify access
    const access = await ctx.runQuery(internal.stripeConnect.checkUserRestaurantAccess, {
      userId: user._id,
      restaurantId: args.restaurantId,
    });
    if (!access.hasAccess) {
      return { success: false, error: "Access denied to this restaurant" };
    }

    if (!restaurant.stripe_connect_account_id) {
      return {
        success: true,
        hasAccount: false,
        accountStatus: null,
      };
    }

    // Initialize Stripe
    const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeSecretKey) {
      return { success: false, error: "Stripe not configured" };
    }

    const stripe = new Stripe(stripeSecretKey, {
      apiVersion: "2025-08-27.basil",
    });

    try {
      // Get fresh account data from Stripe
      const account = await stripe.accounts.retrieve(
        restaurant.stripe_connect_account_id
      );

      // Update local database with fresh data
      await ctx.runMutation(internal.stripeConnect.updateRestaurantStripeStatus, {
        restaurantId: args.restaurantId,
        onboardingComplete: account.details_submitted && account.charges_enabled,
        chargesEnabled: account.charges_enabled,
        payoutsEnabled: account.payouts_enabled,
        detailsSubmitted: account.details_submitted,
        requirementsCurrentlyDue: account.requirements?.currently_due || [],
        requirementsEventuallyDue: account.requirements?.eventually_due || [],
      });

      return {
        success: true,
        hasAccount: true,
        accountId: account.id,
        accountStatus: {
          onboardingComplete: account.details_submitted && account.charges_enabled,
          chargesEnabled: account.charges_enabled,
          payoutsEnabled: account.payouts_enabled,
          detailsSubmitted: account.details_submitted,
          requirementsCurrentlyDue: account.requirements?.currently_due || [],
          requirementsEventuallyDue: account.requirements?.eventually_due || [],
        },
      };
    } catch (error) {
      console.error("Stripe Connect account fetch error:", error);
      return {
        success: false,
        error: "Failed to fetch Stripe Connect account",
      };
    }
  },
});

/**
 * Create onboarding session for Stripe Connect
 */
export const createOnboardingSession = action({
  args: {
    accountId: v.string(),
    type: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<OnboardingResult> => {
    // Verify authentication
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      return { success: false, error: "Unauthorized" };
    }

    // Get user from database
    const user = await ctx.runQuery(internal.stripeConnect.getUserByClerkId, {
      clerkId: identity.subject,
    });
    if (!user) {
      return { success: false, error: "User not found" };
    }

    // Get restaurant by Stripe account ID
    const restaurant = await ctx.runQuery(
      internal.stripeConnect.getRestaurantByStripeAccountId,
      { stripeAccountId: args.accountId }
    );
    if (!restaurant) {
      return { success: false, error: "Restaurant not found for this account" };
    }

    // Verify access
    const access = await ctx.runQuery(internal.stripeConnect.checkUserRestaurantAccess, {
      userId: user._id,
      restaurantId: restaurant._id,
    });
    if (!access.hasAccess) {
      return { success: false, error: "Access denied to this restaurant" };
    }

    // Initialize Stripe
    const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeSecretKey) {
      return { success: false, error: "Stripe not configured" };
    }

    const stripe = new Stripe(stripeSecretKey, {
      apiVersion: "2025-08-27.basil",
    });

    const type = args.type || "embedded";

    try {
      if (type === "embedded") {
        // Try embedded component session first
        try {
          const accountSession = await stripe.accountSessions.create({
            account: args.accountId,
            components: {
              account_onboarding: {
                enabled: true,
                features: {
                  external_account_collection: true,
                  disable_stripe_user_authentication: true,
                },
              },
              account_management: { enabled: true },
              payment_details: { enabled: true },
              payouts: { enabled: true },
            },
          });

          return {
            success: true,
            clientSecret: accountSession.client_secret,
            accountId: args.accountId,
          };
        } catch {

          const accountLink = await stripe.accountLinks.create({
            account: args.accountId,
            refresh_url: `${BASE_URL}/dashboard/settings?tab=payments&refresh=true`,
            return_url: `${BASE_URL}/dashboard/settings?tab=payments&success=true`,
            type: "account_onboarding",
          });

          return {
            success: true,
            url: accountLink.url,
            accountId: args.accountId,
          };
        }
      } else {
        // Account Links approach (fallback)
        const accountLink = await stripe.accountLinks.create({
          account: args.accountId,
          refresh_url: `${BASE_URL}/dashboard/settings?tab=payments&refresh=true`,
          return_url: `${BASE_URL}/dashboard/settings?tab=payments&success=true`,
          type: "account_onboarding",
        });

        return {
          success: true,
          url: accountLink.url,
          accountId: args.accountId,
        };
      }
    } catch (error) {
      console.error("Stripe Connect onboarding error:", error);
      return {
        success: false,
        error: "Failed to create onboarding session",
      };
    }
  },
});

/**
 * Create dashboard login link for Stripe Connect
 */
export const createDashboardLink = action({
  args: {
    accountId: v.string(),
  },
  handler: async (ctx, args): Promise<DashboardResult> => {
    // Verify authentication
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      return { success: false, error: "Unauthorized" };
    }

    // Get user from database
    const user = await ctx.runQuery(internal.stripeConnect.getUserByClerkId, {
      clerkId: identity.subject,
    });
    if (!user) {
      return { success: false, error: "User not found" };
    }

    // Get restaurant by Stripe account ID
    const restaurant = await ctx.runQuery(
      internal.stripeConnect.getRestaurantByStripeAccountId,
      { stripeAccountId: args.accountId }
    );
    if (!restaurant) {
      return { success: false, error: "Restaurant not found for this account" };
    }

    // Verify access
    const access = await ctx.runQuery(internal.stripeConnect.checkUserRestaurantAccess, {
      userId: user._id,
      restaurantId: restaurant._id,
    });
    if (!access.hasAccess) {
      return { success: false, error: "Access denied to this restaurant" };
    }

    // Initialize Stripe
    const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeSecretKey) {
      return { success: false, error: "Stripe not configured" };
    }

    const stripe = new Stripe(stripeSecretKey, {
      apiVersion: "2025-08-27.basil",
    });

    try {
      // Check the account type
      const accountInfo = await stripe.accounts.retrieve(args.accountId);

      let dashboardUrl: string;

      if (accountInfo.type === "express") {
        // For Express accounts, use the login link
        const loginLink = await stripe.accounts.createLoginLink(args.accountId);
        dashboardUrl = loginLink.url;
      } else {
        // For Standard/Custom accounts, redirect to Stripe's regular dashboard
        dashboardUrl = `https://dashboard.stripe.com/${args.accountId}`;
      }

      return {
        success: true,
        url: dashboardUrl,
        accountType: accountInfo.type,
      };
    } catch (error) {
      console.error("Stripe dashboard link creation error:", error);
      return {
        success: false,
        error: "Failed to create dashboard link",
      };
    }
  },
});

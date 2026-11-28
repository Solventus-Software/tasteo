/* eslint-disable @typescript-eslint/no-explicit-any */

import { action } from "../lib/server";
import { ConvexError, v } from "convex/values";
import { requirePlatformAdminAction } from "./platformAdmin";
import Stripe from "stripe";
import {
  DAY_MS,
  apiAny,
  getStripeClient,
  internalAny,
} from "./platformAdminCore";

export const getStripeAccountCostSnapshot = action({
  args: {
    from: v.optional(v.number()),
    to: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdminAction(ctx);

    const now = Date.now();
    const to = args.to ?? now;
    const from = args.from ?? to - 30 * DAY_MS;

    if (!Number.isFinite(from) || !Number.isFinite(to) || from > to) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Invalid date range",
      });
    }

    const stripe = await getStripeClient();

    let grossVolumeCents = 0;
    let refundsCents = 0;
    let stripeFeesCents = 0;
    let netVolumeCents = 0;
    let transactionCount = 0;
    let chargeTransactionCount = 0;

    const transactionIterator = stripe.balanceTransactions.list({
      created: {
        gte: Math.floor(from / 1000),
        lte: Math.floor(to / 1000),
      },
      limit: 100,
    });

    for await (const transaction of transactionIterator) {
      transactionCount += 1;
      stripeFeesCents += transaction.fee ?? 0;
      netVolumeCents += transaction.net ?? 0;

      if (transaction.amount > 0) {
        grossVolumeCents += transaction.amount;
      } else if (transaction.amount < 0) {
        refundsCents += Math.abs(transaction.amount);
      }

      if (transaction.type === "charge" || transaction.type === "payment") {
        chargeTransactionCount += 1;
      }
    }

    return {
      from,
      to,
      rangeDays: Math.max(1, Math.ceil((to - from) / DAY_MS)),
      currency: "EUR",
      grossVolumeCents,
      refundsCents,
      stripeFeesCents,
      netVolumeCents,
      transactionCount,
      chargeTransactionCount,
    };
  },
});

export const createRestaurantPortalSession = action({
  args: {
    restaurantId: v.id("restaurants"),
    returnUrl: v.string(),
    targetPriceId: v.optional(v.string()),
    locale: v.optional(v.union(v.literal("en"), v.literal("es"))),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdminAction(ctx);

    const session = await ctx.runAction(apiAny.subscriptions.createPortalSession, {
      restaurantId: args.restaurantId,
      returnUrl: args.returnUrl,
      targetPriceId: args.targetPriceId,
      locale: args.locale,
    });

    await ctx.runMutation(internalAny.platformAdmin.recordAuditLogInternal, {
      actorUserId: actor._id,
      action: "restaurant_billing_portal_opened",
      targetType: "restaurant",
      targetId: String(args.restaurantId),
      metadata: {
        targetPriceId: args.targetPriceId ?? null,
      },
    });

    return session;
  },
});

export const updateRestaurantSubscriptionPlan = action({
  args: {
    restaurantId: v.id("restaurants"),
    newPriceId: v.string(),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdminAction(ctx);

    const result = await ctx.runAction(apiAny.subscriptions.updateSubscription, {
      restaurantId: args.restaurantId,
      newPriceId: args.newPriceId,
    });

    await ctx.runMutation(internalAny.platformAdmin.recordAuditLogInternal, {
      actorUserId: actor._id,
      action: "restaurant_billing_plan_changed",
      targetType: "restaurant",
      targetId: String(args.restaurantId),
      after: {
        newPriceId: args.newPriceId,
      },
      metadata: result,
    });

    return result;
  },
});

export const refreshRestaurantInvoiceUrls = action({
  args: {
    restaurantId: v.id("restaurants"),
    invoiceIds: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdminAction(ctx);

    const refreshed = await ctx.runAction(apiAny.subscriptions.refreshInvoiceUrls, {
      restaurantId: args.restaurantId,
      invoiceIds: args.invoiceIds,
    });

    await ctx.runMutation(internalAny.platformAdmin.recordAuditLogInternal, {
      actorUserId: actor._id,
      action: "restaurant_invoice_urls_refreshed",
      targetType: "restaurant",
      targetId: String(args.restaurantId),
      metadata: {
        invoiceCount: args.invoiceIds.length,
      },
    });

    return refreshed;
  },
});

export const syncPlansFromStripeAdmin = action({
  args: {},
  handler: async (ctx) => {
    const actor = await requirePlatformAdminAction(ctx);
    const result = await ctx.runAction(apiAny.subscriptions.syncPlansFromStripe, {});
    await ctx.runMutation(internalAny.platformAdmin.recordAuditLogInternal, {
      actorUserId: actor._id,
      action: "stripe_plans_synced",
      targetType: "platform",
      metadata: result,
    });
    return result;
  },
});

export const cancelRestaurantSubscription = action({
  args: {
    restaurantId: v.id("restaurants"),
    atPeriodEnd: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdminAction(ctx);

    const subscription = await ctx.runQuery(internalAny.subscriptions.getActiveSubscriptionForAction, {
      restaurantId: args.restaurantId,
    });

    if (!subscription) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "No active subscription found",
      });
    }

    const stripe = await getStripeClient();
    const atPeriodEnd = args.atPeriodEnd ?? true;

    let updated: Stripe.Subscription;
    if (atPeriodEnd) {
      updated = await stripe.subscriptions.update(subscription.stripe_subscription_id, {
        cancel_at_period_end: true,
      });
    } else {
      updated = await stripe.subscriptions.cancel(subscription.stripe_subscription_id);
    }

    const response = {
      success: true,
      stripeSubscriptionId: updated.id,
      status: updated.status,
      cancelAtPeriodEnd: updated.cancel_at_period_end,
    };

    await ctx.runMutation(internalAny.platformAdmin.recordAuditLogInternal, {
      actorUserId: actor._id,
      action: "restaurant_subscription_cancelled",
      targetType: "restaurant",
      targetId: String(args.restaurantId),
      metadata: {
        atPeriodEnd,
        stripeSubscriptionId: updated.id,
      },
      after: response,
    });

    return response;
  },
});

export const resumeRestaurantSubscription = action({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdminAction(ctx);

    const subscription = await ctx.runQuery(internalAny.subscriptions.getActiveSubscriptionForAction, {
      restaurantId: args.restaurantId,
    });

    if (!subscription) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "No active subscription found",
      });
    }

    const stripe = await getStripeClient();
    const updated = await stripe.subscriptions.update(subscription.stripe_subscription_id, {
      cancel_at_period_end: false,
    });

    const response = {
      success: true,
      stripeSubscriptionId: updated.id,
      status: updated.status,
      cancelAtPeriodEnd: updated.cancel_at_period_end,
    };

    await ctx.runMutation(internalAny.platformAdmin.recordAuditLogInternal, {
      actorUserId: actor._id,
      action: "restaurant_subscription_resumed",
      targetType: "restaurant",
      targetId: String(args.restaurantId),
      metadata: {
        stripeSubscriptionId: updated.id,
      },
      after: response,
    });

    return response;
  },
});

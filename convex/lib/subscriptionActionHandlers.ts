import { ConvexError } from "convex/values";
import Stripe from "stripe";
import { api, internal } from "../_generated/api";
import { Id } from "../_generated/dataModel";
import { ActionCtx } from "../lib/server";

export type UpdateSubscriptionResult = {
  success: true;
  isUpgrade: boolean;
  chargeAmount: string | null;
  effectiveDate: string;
  message: string;
};

const getStripeClient = () => {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new ConvexError({
      code: "CONFIGURATION_ERROR",
      message: "Stripe secret key not configured",
    });
  }

  return new Stripe(key, {
    apiVersion: "2025-08-27.basil" as Stripe.LatestApiVersion,
  });
};

function getDefaultFeatures(planName: string): string[] {
  const lowerName = planName.toLowerCase();

  if (lowerName.includes("basic") || lowerName.includes("básico") || lowerName.includes("starter")) {
    return [
      "2.6% + 0.30€ fijo por transacción",
      "Hasta 25 productos",
      "Hasta 8 mesas",
      "Hasta 2 miembros del personal",
      "Menú único",
      "Historial de 14 días",
      "Códigos QR personalizados",
      "Gestión de pedidos básica",
      "Soporte por email",
    ];
  }

  return [
    "2.0% + 0.25€ fijo por transacción",
    "Productos ilimitados",
    "Mesas ilimitadas",
    "Personal ilimitado",
    "Menús ilimitados",
    "Historial completo",
    "Analytics avanzados",
    "Menús estructurados",
    "Zonas de preparación",
    "Soporte prioritario 24/7",
  ];
}

function getPlanSortOrder(planName: string, interval: string): number {
  const lowerName = planName.toLowerCase();
  const isBasic =
    lowerName.includes("basic") || lowerName.includes("básico") || lowerName.includes("starter");

  if (isBasic) {
    return interval === "month" ? 1 : 2;
  }

  return interval === "month" ? 3 : 4;
}

function getTransactionFees(planName: string): { percentage: number; fixedCents: number } {
  const lowerName = planName.toLowerCase();
  const isBasic =
    lowerName.includes("basic") || lowerName.includes("básico") || lowerName.includes("starter");

  if (isBasic) {
    return { percentage: 0.026, fixedCents: 30 };
  }

  return { percentage: 0.02, fixedCents: 25 };
}

export async function syncPlansFromStripeHandler(ctx: ActionCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError({
      code: "UNAUTHORIZED",
      message: "Authentication required to sync plans",
    });
  }

  const stripe = getStripeClient();
  const results: Array<{ priceId: string; name: string; action: string }> = [];

  try {
    const prices = await stripe.prices.list({
      active: true,
      expand: ["data.product"],
      limit: 100,
    });

    for (const price of prices.data) {
      if (price.type !== "recurring") {
        continue;
      }

      const product = price.product as Stripe.Product;

      if (!product.active) {
        continue;
      }

      const features = product.metadata?.features
        ? JSON.parse(product.metadata.features)
        : getDefaultFeatures(product.name);

      const transactionFees = getTransactionFees(product.name);

      const existingPlan = await ctx.runQuery(api.subscriptions.getPlanByPriceId, {
        priceId: price.id,
      });

      if (existingPlan) {
        await ctx.runMutation(internal.subscriptions.upsertSubscriptionPlan, {
          planId: existingPlan._id,
          data: {
            name: product.name,
            description: product.description || undefined,
            stripe_product_id: product.id,
            stripe_price_id: price.id,
            unit_amount: price.unit_amount || 0,
            currency: price.currency.toUpperCase(),
            interval: price.recurring?.interval as "month" | "year",
            is_active: true,
            features,
            sort_order: getPlanSortOrder(product.name, price.recurring?.interval || "month"),
            transaction_fee_percentage: transactionFees.percentage,
            transaction_fee_fixed_cents: transactionFees.fixedCents,
          },
        });

        results.push({ priceId: price.id, name: product.name, action: "updated" });
      } else {
        await ctx.runMutation(internal.subscriptions.createSubscriptionPlan, {
          name: product.name,
          description: product.description || undefined,
          stripe_product_id: product.id,
          stripe_price_id: price.id,
          unit_amount: price.unit_amount || 0,
          currency: price.currency.toUpperCase(),
          interval: price.recurring?.interval as "month" | "year",
          is_active: true,
          features,
          sort_order: getPlanSortOrder(product.name, price.recurring?.interval || "month"),
          transaction_fee_percentage: transactionFees.percentage,
          transaction_fee_fixed_cents: transactionFees.fixedCents,
        });

        results.push({ priceId: price.id, name: product.name, action: "created" });
      }
    }

    return {
      success: true,
      synced: results.length,
      plans: results,
    };
  } catch (error) {
    console.error("Error syncing plans from Stripe:", error);
    throw new ConvexError({
      code: "INTERNAL_SERVER_ERROR",
      message: `Failed to sync plans: ${(error as Error).message}`,
    });
  }
}

export async function createCheckoutSessionHandler(
  ctx: ActionCtx,
  args: {
    restaurantId: Id<"restaurants">;
    priceId: string;
    successUrl: string;
    cancelUrl: string;
    withTrial?: boolean;
    locale?: "en" | "es";
  }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError({
      code: "UNAUTHORIZED",
      message: "Authentication required",
    });
  }

  const userId = identity.subject;
  const stripe = getStripeClient();

  const restaurant = await ctx.runQuery(internal.subscriptions.getRestaurantForAction, {
    restaurantId: args.restaurantId,
  });

  if (!restaurant) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Restaurant not found",
    });
  }

  const hasAccess = await ctx.runQuery(internal.subscriptions.checkAccessForAction, {
    restaurantId: args.restaurantId,
  });

  if (!hasAccess) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Access denied to this restaurant",
    });
  }

  const plan = await ctx.runQuery(internal.subscriptions.getPlanByPriceIdForAction, {
    priceId: args.priceId,
  });

  if (!plan) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Subscription plan not found",
    });
  }

  const existingSubscription = await ctx.runQuery(
    internal.subscriptions.getActiveSubscriptionForAction,
    {
      restaurantId: args.restaurantId,
    }
  );

  const hasAnySubscription = await ctx.runQuery(internal.subscriptions.hasAnySubscriptionForAction, {
    restaurantId: args.restaurantId,
  });

  const isTrialEligible = !hasAnySubscription;

  if (args.withTrial && !isTrialEligible) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "TRIAL_NOT_ELIGIBLE",
    });
  }

  try {
    let customerId = restaurant.stripe_customer_id;

    if (!customerId) {
      const customer = await stripe.customers.create({
        email: restaurant.email || undefined,
        name: restaurant.name,
        metadata: {
          restaurant_id: args.restaurantId,
          user_id: userId,
        },
      });
      customerId = customer.id;

      await ctx.runMutation(internal.subscriptions.updateRestaurantStripeCustomer, {
        restaurantId: args.restaurantId,
        stripeCustomerId: customerId,
      });
    }

    const isUpdate = Boolean(existingSubscription);

    const sessionMetadata: Record<string, string> = {
      restaurant_id: args.restaurantId,
      user_id: userId,
      plan_id: plan._id,
      price_id: args.priceId,
    };

    if (isUpdate && existingSubscription) {
      sessionMetadata.is_update = "true";
      sessionMetadata.existing_subscription_id = existingSubscription.stripe_subscription_id;

      const currentPlan = existingSubscription.plan;
      if (currentPlan) {
        const isUpgrade = plan.unit_amount > currentPlan.unit_amount;
        sessionMetadata.is_upgrade = isUpgrade ? "true" : "false";
      }
    }

    const sessionConfig: Stripe.Checkout.SessionCreateParams = {
      customer: customerId,
      mode: "subscription",
      payment_method_types: ["card"],
      line_items: [
        {
          price: args.priceId,
          quantity: 1,
        },
      ],
      success_url: args.successUrl,
      cancel_url: args.cancelUrl,
      metadata: sessionMetadata,
      allow_promotion_codes: !isUpdate,
      consent_collection: {
        terms_of_service: "required",
      },
    };

    if (args.locale) {
      sessionConfig.locale = args.locale;
    }

    const subscriptionData: Stripe.Checkout.SessionCreateParams.SubscriptionData = {
      metadata: {
        restaurant_id: args.restaurantId,
        plan_id: plan._id,
      },
    };

    if (!isUpdate && args.withTrial) {
      subscriptionData.trial_period_days = 5;
    }

    sessionConfig.subscription_data = subscriptionData;

    const session = await stripe.checkout.sessions.create(sessionConfig);

    return {
      sessionId: session.id,
      url: session.url,
    };
  } catch (error) {
    console.error("Error creating checkout session:", error);
    throw new ConvexError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Failed to create checkout session",
    });
  }
}

/**
 * Read the restaurant's subscriptions from Stripe and store them.
 *
 * Called when the owner comes back from checkout, so access does not depend on
 * the webhook having arrived first (or at all).
 */
export async function syncSubscriptionHandler(
  ctx: ActionCtx,
  args: { restaurantId: Id<"restaurants"> }
): Promise<{ synced: number; isActive: boolean }> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError({ code: "UNAUTHORIZED", message: "Authentication required" });
  }

  const hasAccess: boolean = await ctx.runQuery(internal.subscriptions.checkAccessForAction, {
    restaurantId: args.restaurantId,
  });
  if (!hasAccess) {
    throw new ConvexError({ code: "FORBIDDEN", message: "Access denied to this restaurant" });
  }

  const restaurant: { stripe_customer_id?: string } | null = await ctx.runQuery(
    internal.subscriptions.getRestaurantForAction,
    { restaurantId: args.restaurantId }
  );
  if (!restaurant?.stripe_customer_id) {
    return { synced: 0, isActive: false };
  }

  const subscriptions = await getStripeClient().subscriptions.list({
    customer: restaurant.stripe_customer_id,
    status: "all",
    limit: 10,
  });

  let synced = 0;
  let isActive = false;
  // Oldest first, so the newest one is stored last.
  for (const subscription of subscriptions.data.reverse()) {
    if (subscription.metadata?.restaurant_id !== args.restaurantId) continue;
    const item = subscription.items.data[0];
    const result: { success: boolean } = await ctx.runMutation(
      internal.stripeWebhook.handleSubscriptionCreated,
      {
        subscriptionId: subscription.id,
        customerId: restaurant.stripe_customer_id,
        status: subscription.status,
        metadata: subscription.metadata,
        currentPeriodStart: item?.current_period_start,
        currentPeriodEnd: item?.current_period_end,
        trialStart: subscription.trial_start,
        trialEnd: subscription.trial_end,
        items: subscription.items.data.map((entry) => ({
          current_period_start: entry.current_period_start,
          current_period_end: entry.current_period_end,
        })),
      }
    );
    if (!result.success) continue;
    synced += 1;
    if (subscription.status === "active" || subscription.status === "trialing") isActive = true;
  }

  return { synced, isActive };
}

export async function createPortalSessionHandler(
  ctx: ActionCtx,
  args: {
    restaurantId: Id<"restaurants">;
    returnUrl: string;
    targetPriceId?: string;
    locale?: "en" | "es";
  }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError({
      code: "UNAUTHORIZED",
      message: "Authentication required",
    });
  }

  const stripe = getStripeClient();

  const hasAccess = await ctx.runQuery(internal.subscriptions.checkAccessForAction, {
    restaurantId: args.restaurantId,
  });

  if (!hasAccess) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Access denied to this restaurant",
    });
  }

  const subscription = await ctx.runQuery(internal.subscriptions.getActiveSubscriptionForAction, {
    restaurantId: args.restaurantId,
  });

  if (!subscription || !subscription.stripe_customer_id) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Active subscription or Stripe customer not found",
    });
  }

  try {
    const sessionConfig: Stripe.BillingPortal.SessionCreateParams = {
      customer: subscription.stripe_customer_id,
      return_url: args.returnUrl,
    };

    if (args.locale) {
      sessionConfig.locale = args.locale;
    }

    if (args.targetPriceId && subscription.stripe_subscription_id) {
      const stripeSubscription = await stripe.subscriptions.retrieve(
        subscription.stripe_subscription_id
      );

      const subscriptionItemId = stripeSubscription.items.data[0]?.id;

      if (subscriptionItemId) {
        sessionConfig.flow_data = {
          type: "subscription_update_confirm",
          subscription_update_confirm: {
            subscription: subscription.stripe_subscription_id,
            items: [
              {
                id: subscriptionItemId,
                price: args.targetPriceId,
                quantity: 1,
              },
            ],
          },
          after_completion: {
            type: "redirect",
            redirect: {
              return_url: args.returnUrl,
            },
          },
        };
      }
    }

    const session = await stripe.billingPortal.sessions.create(sessionConfig);

    return {
      url: session.url,
    };
  } catch (error) {
    console.error("[createPortalSession] Error:", error);
    throw new ConvexError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Unable to access billing portal. Please try again.",
    });
  }
}

export async function updateSubscriptionHandler(
  ctx: ActionCtx,
  args: {
    restaurantId: Id<"restaurants">;
    newPriceId: string;
  }
): Promise<UpdateSubscriptionResult> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError({
      code: "UNAUTHORIZED",
      message: "Authentication required",
    });
  }

  const stripe = getStripeClient();

  const hasAccess = await ctx.runQuery(internal.subscriptions.checkAccessForAction, {
    restaurantId: args.restaurantId,
  });

  if (!hasAccess) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Access denied to this restaurant",
    });
  }

  const currentSubscription = await ctx.runQuery(
    internal.subscriptions.getActiveSubscriptionForAction,
    {
      restaurantId: args.restaurantId,
    }
  );

  if (!currentSubscription || !currentSubscription.plan) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "No active subscription found",
    });
  }

  const newPlan = await ctx.runQuery(internal.subscriptions.getPlanByPriceIdForAction, {
    priceId: args.newPriceId,
  });

  if (!newPlan) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "New subscription plan not found",
    });
  }

  try {
    const stripeSubscription = await stripe.subscriptions.retrieve(
      currentSubscription.stripe_subscription_id
    );

    const currentInterval = currentSubscription.plan.interval;
    const newInterval = newPlan.interval;

    const currentAnnualValue =
      currentInterval === "year"
        ? currentSubscription.plan.unit_amount
        : currentSubscription.plan.unit_amount * 12;

    const newAnnualValue =
      newInterval === "year" ? newPlan.unit_amount : newPlan.unit_amount * 12;

    const isUpgrade = newAnnualValue > currentAnnualValue;

    let chargeAmount: string | null = null;
    if (isUpgrade) {
      try {
        const upcomingInvoice = await stripe.invoices.createPreview({
          customer: currentSubscription.stripe_customer_id,
          subscription: currentSubscription.stripe_subscription_id,
          subscription_details: {
            items: [
              {
                id: stripeSubscription.items.data[0].id,
                price: args.newPriceId,
              },
            ],
            proration_behavior: "always_invoice",
          },
        });
        chargeAmount = `${(upcomingInvoice.amount_due / 100).toFixed(2)}€`;
      } catch (previewError) {
        console.warn("Could not retrieve upcoming invoice preview:", previewError);
      }
    }

    const updatedSubscription = await stripe.subscriptions.update(
      currentSubscription.stripe_subscription_id,
      {
        items: [
          {
            id: stripeSubscription.items.data[0].id,
            price: args.newPriceId,
          },
        ],
        metadata: {
          restaurant_id: args.restaurantId,
          plan_id: newPlan._id,
        },
        proration_behavior: "always_invoice",
      }
    );

    const updatedItem = updatedSubscription.items.data[0];
    const periodEnd = updatedItem?.current_period_end;

    if (isUpgrade) {
      await ctx.runMutation(internal.subscriptions.updateSubscriptionPlan, {
        subscriptionId: currentSubscription._id as Id<"restaurant_subscriptions">,
        planId: newPlan._id,
      });
    }

    return {
      success: true,
      isUpgrade,
      chargeAmount,
      effectiveDate: isUpgrade
        ? "immediate"
        : periodEnd
          ? new Date(periodEnd * 1000).toISOString()
          : "end_of_period",
      message: isUpgrade
        ? chargeAmount
          ? `Plan actualizado a ${newPlan.name}. Se ha cargado ${chargeAmount} por el tiempo restante del periodo actual.`
          : `Plan actualizado a ${newPlan.name} inmediatamente. Se ha cargado el monto prorrateado.`
        : periodEnd
          ? `Cambio programado a ${newPlan.name}. Tu plan actual seguirá activo hasta el ${new Date(periodEnd * 1000).toLocaleDateString("es-ES", { year: "numeric", month: "long", day: "numeric" })}.`
          : `Cambio programado a ${newPlan.name}. Tu plan actual seguirá activo hasta el final del periodo.`,
    };
  } catch (error) {
    console.error("Error updating subscription:", error);
    throw new ConvexError({
      code: "INTERNAL_SERVER_ERROR",
      message: `Failed to update subscription: ${(error as Error).message}`,
    });
  }
}

export async function refreshInvoiceUrlsHandler(
  ctx: ActionCtx,
  args: {
    restaurantId: Id<"restaurants">;
    invoiceIds: string[];
  }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError({
      code: "UNAUTHORIZED",
      message: "Authentication required",
    });
  }

  const stripe = getStripeClient();

  const hasAccess = await ctx.runQuery(internal.subscriptions.checkAccessForAction, {
    restaurantId: args.restaurantId,
  });

  if (!hasAccess) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Access denied to this restaurant",
    });
  }

  const refreshedInvoices = await Promise.all(
    args.invoiceIds.map(async (stripeInvoiceId) => {
      try {
        const invoice = await stripe.invoices.retrieve(stripeInvoiceId);
        return {
          stripeInvoiceId,
          hostedInvoiceUrl: invoice.hosted_invoice_url,
          invoicePdf: invoice.invoice_pdf,
        };
      } catch (error) {
        console.error(`Failed to fetch URL for invoice ${stripeInvoiceId}:`, error);
        return {
          stripeInvoiceId,
          hostedInvoiceUrl: null,
          invoicePdf: null,
        };
      }
    })
  );

  return refreshedInvoices;
}

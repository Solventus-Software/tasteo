'use client';

import { getErrorMessage } from '@/lib/hooks/convex-mutation-helpers';
import { msg } from '@/lib/i18n/msg';
import { useCallback } from 'react';
import { useQuery, useAction } from 'convex/react';
import { useConvexAuth } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { useServices } from '@/lib/hooks/use-services';
import { toast } from 'sonner';

// =============================================================================
// CONVEX QUERY HOOKS
// =============================================================================

/**
 * Get all subscription plans (public, no auth required).
 */
export function usePlansConvex() {
  const data = useQuery(api.subscriptions.getPlans);

  return {
    plans: data?.plans ?? [],
    groupedPlans: data?.groupedPlans ?? {},
    isLoading: data === undefined,
  };
}

/**
 * Get current subscription for a restaurant.
 */
export function useCurrentSubscriptionConvex(restaurantId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();
  const services = useServices();

  const data = useQuery(
    api.subscriptions.getCurrentSubscription,
    isAuthenticated && restaurantId
      ? { restaurantId: restaurantId as Id<'restaurants'> }
      : 'skip'
  );

  return {
    subscription: data ?? null,
    plan: data?.subscription_plan ?? null,
    invoices: data?.invoices ?? [],
    isLoading: services.isLoading || (data === undefined && !!restaurantId),
    hasSubscription: !!data,
    /** Active, trialing, or past due within the grace period; always when there are no plans. */
    hasAccess: !services.subscriptions || (data?.has_access ?? false),
    status: data?.status ?? null,
    isTrialing: data?.status === 'trialing',
    isPastDue: data?.status === 'past_due',
  };
}

/**
 * Check trial eligibility for a restaurant.
 */
export function useTrialEligibilityConvex(restaurantId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.subscriptions.checkTrialEligibility,
    isAuthenticated && restaurantId
      ? { restaurantId: restaurantId as Id<'restaurants'> }
      : 'skip'
  );

  return {
    isEligible: data?.isEligible ?? false,
    isLoading: data === undefined && !!restaurantId,
  };
}

/**
 * Get invoices for a restaurant.
 */
export function useInvoicesConvex(
  restaurantId: string | undefined,
  options?: { limit?: number; offset?: number }
) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.subscriptions.getInvoices,
    isAuthenticated && restaurantId
      ? {
          restaurantId: restaurantId as Id<'restaurants'>,
          limit: options?.limit,
          offset: options?.offset,
        }
      : 'skip'
  );

  return {
    invoices: data?.invoices ?? [],
    total: data?.total ?? 0,
    isLoading: data === undefined && !!restaurantId,
  };
}

// =============================================================================
// CONVEX ACTION HOOKS (Stripe API calls)
// =============================================================================

/**
 * Create Stripe Checkout session for new subscription.
 */
export function useCreateCheckoutSessionConvex() {
  const createCheckout = useAction(api.subscriptions.createCheckoutSession);

  return {
    mutate: async (input: {
      restaurantId: string;
      priceId: string;
      successUrl: string;
      cancelUrl: string;
      withTrial?: boolean;
      locale?: 'en' | 'es';
    }) => {
      try {
        const result = await createCheckout({
          restaurantId: input.restaurantId as Id<'restaurants'>,
          priceId: input.priceId,
          successUrl: input.successUrl,
          cancelUrl: input.cancelUrl,
          withTrial: input.withTrial,
          locale: input.locale,
        });
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        if (message === 'TRIAL_NOT_ELIGIBLE') {
          toast.error(msg("Este restaurante ya utilizó su periodo de prueba"));
        } else {
          toast.error(msg("Error al crear sesión de pago: {message}", { message }));
        }
        throw error;
      }
    },
    mutateAsync: async (input: {
      restaurantId: string;
      priceId: string;
      successUrl: string;
      cancelUrl: string;
      withTrial?: boolean;
      locale?: 'en' | 'es';
    }) => {
      return await createCheckout({
        restaurantId: input.restaurantId as Id<'restaurants'>,
        priceId: input.priceId,
        successUrl: input.successUrl,
        cancelUrl: input.cancelUrl,
        withTrial: input.withTrial,
        locale: input.locale,
      });
    },
  };
}

/**
 * Refresh a restaurant's subscription from Stripe (after checkout).
 */
export function useSyncSubscription() {
  const sync = useAction(api.subscriptions.syncSubscription);
  return useCallback(
    (restaurantId: string) => sync({ restaurantId: restaurantId as Id<'restaurants'> }),
    [sync]
  );
}

/**
 * Create Stripe Customer Portal session.
 */
export function useCreatePortalSessionConvex() {
  const createPortal = useAction(api.subscriptions.createPortalSession);

  return {
    mutate: async (input: {
      restaurantId: string;
      returnUrl: string;
      targetPriceId?: string;
      locale?: 'en' | 'es';
    }) => {
      try {
        const result = await createPortal({
          restaurantId: input.restaurantId as Id<'restaurants'>,
          returnUrl: input.returnUrl,
          targetPriceId: input.targetPriceId,
          locale: input.locale,
        });
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al acceder al portal de facturación: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      restaurantId: string;
      returnUrl: string;
      targetPriceId?: string;
      locale?: 'en' | 'es';
    }) => {
      return await createPortal({
        restaurantId: input.restaurantId as Id<'restaurants'>,
        returnUrl: input.returnUrl,
        targetPriceId: input.targetPriceId,
        locale: input.locale,
      });
    },
  };
}

/**
 * Check if a restaurant can downgrade to a specific plan.
 * Returns violations if the restaurant has more resources than the target plan allows.
 */
export function useCheckDowngradeEligibility(
  restaurantId: string | undefined,
  targetPlanId: string | undefined
) {
  const { isAuthenticated } = useConvexAuth();

  const eligibility = useQuery(
    api.subscriptions.checkDowngradeEligibility,
    isAuthenticated && restaurantId && targetPlanId
      ? {
          restaurantId: restaurantId as Id<'restaurants'>,
          targetPlanId: targetPlanId as Id<'subscription_plans'>,
        }
      : 'skip'
  );

  return {
    canDowngrade: eligibility?.canDowngrade ?? true, // Default to true to not block without data
    targetTier: eligibility?.targetTier ?? null,
    targetLimits: eligibility?.targetLimits ?? null,
    currentCounts: eligibility?.currentCounts ?? null,
    violations: eligibility?.violations ?? [],
    isLoading: eligibility === undefined && !!restaurantId && !!targetPlanId,
  };
}

/**
 * Sync subscription plans from Stripe.
 * Useful when the subscription_plans table is empty.
 */
export function useSyncPlansFromStripeConvex() {
  const syncPlans = useAction(api.subscriptions.syncPlansFromStripe);

  return {
    mutate: async () => {
      try {
        const result = await syncPlans({});
        if (result.success) {
          toast.success(msg("Sincronizados {synced} planes desde Stripe", { synced: result.synced }));
        }
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al sincronizar planes: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async () => {
      return await syncPlans({});
    },
  };
}

/**
 * Guest Orders Hooks
 *
 * Convex hooks for guest ordering operations in public ordering flow.
 */

import { useState, useCallback } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";

// =============================================================================
// Query Hooks
// =============================================================================

/**
 * Verify order status (for order success page).
 */
export function useVerifyOrderStatus(
  orderId: string | undefined,
  paymentIntentId: string | undefined,
  guestToken: string | undefined
) {
  return useQuery(
    api.guestOrders.verifyOrderStatus,
    orderId && guestToken
      ? {
          orderId,
          paymentIntentId,
          guestToken,
        }
      : "skip"
  );
}

/**
 * Get order details (for order success page).
 */
export function useOrderDetails(
  orderId: string | undefined,
  guestToken: string | undefined
) {
  return useQuery(
    api.guestOrders.getOrderDetails,
    orderId && guestToken
      ? {
          orderId,
          guestToken,
        }
      : "skip"
  );
}

/**
 * Get orders for current table session.
 */
export function useTableOrders(guestToken: string | undefined) {
  return useQuery(
    api.guestOrders.getTableOrders,
    guestToken
      ? {
          guestToken,
        }
      : "skip"
  );
}

// =============================================================================
// Mutation Hooks
// =============================================================================

/**
 * Create a pending order for Stripe payment.
 */
export function useCreatePendingOrder() {
  const mutation = useMutation(api.guestOrders.createPendingOrder);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const mutateAsync = useCallback(
    async (args: {
      restaurantId: string;
      guestToken: string;
      idempotencyKey: string;
      cartData: {
        items: unknown[];
        total: number;
        tipAmount?: number;
      };
      paymentMethod?: "cash" | "card";
      customerEmail?: string;
    }) => {
      setIsPending(true);
      setError(null);
      try {
        const result = await mutation(args);
        return result;
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e));
        setError(err);
        throw err;
      } finally {
        setIsPending(false);
      }
    },
    [mutation]
  );

  return {
    mutate: mutation,
    mutateAsync,
    isPending,
    isLoading: isPending,
    error,
  };
}

/**
 * Exchange QR token for session.
 */
export function useExchangeToken() {
  const mutation = useMutation(api.guestOrders.exchangeToken);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const mutateAsync = useCallback(
    async (args: {
      token: string;
      user_agent?: string;
      device_type?: "mobile" | "tablet" | "desktop";
      screen_resolution?: string;
      createNew?: boolean;
      joinSessionId?: string;
      sessionCode?: string;
    }) => {
      setIsPending(true);
      setError(null);
      try {
        const result = await mutation(args);
        return result;
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e));
        setError(err);
        throw err;
      } finally {
        setIsPending(false);
      }
    },
    [mutation]
  );

  const mutate = useCallback(
    (
      args: {
        token: string;
        user_agent?: string;
        device_type?: "mobile" | "tablet" | "desktop";
        screen_resolution?: string;
        createNew?: boolean;
        joinSessionId?: string;
        sessionCode?: string;
      },
      options?: {
        onSuccess?: (data: Awaited<ReturnType<typeof mutation>>) => void;
        onError?: (error: Error) => void;
      }
    ) => {
      mutateAsync(args)
        .then((data) => options?.onSuccess?.(data))
        .catch((e) => options?.onError?.(e instanceof Error ? e : new Error(String(e))));
    },
    [mutateAsync]
  );

  return {
    mutate,
    mutateAsync,
    isPending,
    isLoading: isPending,
    error,
  };
}

/**
 * Update order payment method.
 */
export function useUpdateOrderPaymentMethod() {
  const mutation = useMutation(api.guestOrders.updateOrderPaymentMethod);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const mutateAsync = useCallback(
    async (args: {
      orderId: string;
      paymentMethod: "cash" | "card";
      guestToken: string;
      paymentStatus?: string;
    }) => {
      setIsPending(true);
      setError(null);
      try {
        const result = await mutation({
          orderId: args.orderId,
          paymentMethod: args.paymentMethod,
          guestToken: args.guestToken,
        });
        return result;
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e));
        setError(err);
        throw err;
      } finally {
        setIsPending(false);
      }
    },
    [mutation]
  );

  return {
    mutate: mutation,
    mutateAsync,
    isPending,
    isLoading: isPending,
    error,
  };
}

/**
 * Cancel a pending order within the cancellation window.
 * Used when guest clicks cancel during the countdown after sending an order.
 */
export function useCancelOrder() {
  const mutation = useMutation(api.guestOrders.cancelOrder);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const mutateAsync = useCallback(
    async (args: { orderId: string; guestToken: string }) => {
      setIsPending(true);
      setError(null);
      try {
        const result = await mutation(args);
        return result;
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e));
        setError(err);
        throw err;
      } finally {
        setIsPending(false);
      }
    },
    [mutation]
  );

  return {
    mutate: mutation,
    mutateAsync,
    isPending,
    isLoading: isPending,
    error,
  };
}

/**
 * Create order from checkout session (after Stripe redirect).
 */
export function useCreateOrderFromCheckoutSession() {
  const mutation = useMutation(api.guestOrders.createOrderFromCheckoutSession);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const mutateAsync = useCallback(
    async (args: { sessionId: string; guestToken: string }) => {
      setIsPending(true);
      setError(null);
      try {
        const result = await mutation(args);
        return result;
      } catch (e) {
        const err = e instanceof Error ? e : new Error(String(e));
        setError(err);
        throw err;
      } finally {
        setIsPending(false);
      }
    },
    [mutation]
  );

  return {
    mutate: mutation,
    mutateAsync,
    isPending,
    isLoading: isPending,
    error,
  };
}

import { msg } from "@/lib/i18n/msg";
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useConvexAuth } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Id, Doc } from '@/convex/_generated/dataModel';
import { toast } from 'sonner';
import { createMutationHandlers, getErrorMessage } from '@/lib/hooks/convex-mutation-helpers';
import { useTrackConvexQueryDiagnostics } from '@/lib/diagnostics/convex-query-diagnostics';
const EMPTY_ACTIVE_SESSIONS: never[] = [];

export function useSession(restaurantSlug: string) {
    const [guestToken, setGuestToken] = useState<string | null>(null);
    const [isLoading] = useState(false);

    // Function to check localStorage for token
    const checkForToken = useCallback(() => {
        if (typeof window === "undefined") return; // Skip on server

        try {
            const token = localStorage.getItem(`guest_token_${restaurantSlug}`);
            if (token) {
                // Verify token structure (header.payload.signature)
                const parts = token.split(".");
                if (parts.length === 3) {
                    try {
                        // Decode payload with proper padding
                        const payload = JSON.parse(
                            atob(
                                parts[1].replace(/-/g, "+").replace(/_/g, "/") +
                                    "==".slice(
                                        0,
                                        (4 - (parts[1].length % 4)) % 4,
                                    ),
                            ),
                        );

                        // Check expiration using 'exp' field (unix timestamp)
                        const now = Math.floor(Date.now() / 1000);
                        if (payload.exp && payload.exp > now) {
                            setGuestToken(token);
                        } else {
                            localStorage.removeItem(
                                `guest_token_${restaurantSlug}`,
                            );
                        }
                    } catch (decodeError) {
                        console.error(
                            "Failed to decode JWT payload:",
                            decodeError,
                        );
                        localStorage.removeItem(
                            `guest_token_${restaurantSlug}`,
                        );
                    }
                }
            }
        } catch (error) {
            console.error("Error loading guest token:", error);
        }
    }, [restaurantSlug]);

    // Check for guest JWT token in localStorage (client-side only)
    useEffect(() => {
        checkForToken();
    }, [restaurantSlug, checkForToken]); // Run when restaurantSlug changes

    // Listen for localStorage changes (when TokenHandler stores the JWT)
    useEffect(() => {
        const handleStorageChange = (e: StorageEvent) => {
            if (e.key === `guest_token_${restaurantSlug}`) {
                checkForToken();
            }
        };

        // Listen for storage events from other windows/tabs
        window.addEventListener('storage', handleStorageChange);

        // Also listen for custom events from same window (TokenHandler)
        const handleCustomEvent = () => {
            checkForToken();
        };
        window.addEventListener('guestTokenUpdated', handleCustomEvent);

        return () => {
            window.removeEventListener('storage', handleStorageChange);
            window.removeEventListener('guestTokenUpdated', handleCustomEvent);
        };
    }, [restaurantSlug, checkForToken]);

    // JWT-based sessions don't need server polling or activity updates
    // All session logic is handled client-side via JWT expiry

    // Parse guest token info if available
    const guestTokenInfo = useMemo(() => {
        if (!guestToken) return null;
        try {
            const parts = guestToken.split(".");
            if (parts.length === 3) {
                const payload = JSON.parse(
                    atob(
                        parts[1].replace(/-/g, "+").replace(/_/g, "/") +
                            "==".slice(
                                0,
                                (4 - (parts[1].length % 4)) % 4,
                            ),
                    ),
                );
                return payload;
            }
        } catch {
            return null;
        }
        return null;
    }, [guestToken]);

    // Reactive query to check session status on the server
    const tableSessionId = guestTokenInfo?.table_session_id as string | undefined;
    const sessionQueryArgs = useMemo(
      () =>
        tableSessionId && guestToken
          ? {
              sessionId: tableSessionId as Id<"table_sessions">,
              guestToken,
            }
          : "skip",
      [tableSessionId, guestToken]
    );
    const sessionData = useQuery(
        api.sessions.getSessionForGuest,
        sessionQueryArgs
    );

    // Determine if the server session is active
    const sessionStatus = sessionData?.status ?? null;
    const isSessionActive = sessionStatus === "active" || sessionStatus === null;

    // When session is closed server-side, clear the token from localStorage
    useEffect(() => {
        if (sessionStatus && sessionStatus !== "active" && guestToken) {
            localStorage.removeItem(`guest_token_${restaurantSlug}`);
            setGuestToken(null);
        }
    }, [sessionStatus, guestToken, restaurantSlug]);

    const result = {
        guestToken,
        guestTokenInfo,
        isLoading: isLoading,
        hasActiveSession: !!guestToken && guestTokenInfo,
        canOrder:
            !!guestToken &&
            guestTokenInfo &&
            guestTokenInfo.exp > Math.floor(Date.now() / 1000) &&
            isSessionActive,
        sessionStatus,
        // Use table_number (human-readable) if available, fall back to table_id for older tokens
        tableNumber: guestTokenInfo?.table_number ?? guestTokenInfo?.table_id,
        expiresAt: guestTokenInfo?.exp
            ? new Date(guestTokenInfo.exp * 1000).toISOString()
            : null,
        sessionId: guestTokenInfo?.session_id,
    };

    return result;
}

// =============================================================================
// CONVEX HOOKS
// =============================================================================
// The following hooks use Convex for real-time data and mutations.
// They provide session management functionality via Convex's reactive data layer.

// ===== CONVEX QUERY HOOKS =====

/**
 * Check table session status by QR token (Convex) - public.
 */
export function useCheckTableSessionConvex(qrToken: string | undefined) {
  const queryArgs = useMemo(
    () => (qrToken ? { qrToken } : 'skip'),
    [qrToken]
  );
  const data = useQuery(
    api.sessions.checkTableSession,
    queryArgs
  );

  return {
    data: data ?? null,
    isValid: data?.valid ?? false,
    tableId: data?.tableId,
    tableNumber: data?.tableNumber,
    restaurant: data?.restaurant,
    hasActiveSession: data?.hasActiveSession ?? false,
    session: data?.session,
    isLinkedTable: data?.isLinkedTable ?? false,
    primaryTableNumber: data?.primaryTableNumber ?? null,
    isLoading: data === undefined && !!qrToken,
    error: data?.valid === false ? data?.error : null,
  };
}

/**
 * Get all active sessions for a restaurant (Convex) - staff only.
 */
export function useAllActiveSessionsConvex(restaurantId: string) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && restaurantId
        ? { restaurantId: restaurantId as Id<'restaurants'> }
        : 'skip',
    [isAuthenticated, restaurantId]
  );

  const data = useQuery(
    api.sessions.getAllActiveSessions,
    queryArgs
  );
  const isSubscribed = queryArgs !== "skip";
  const isLoading = data === undefined && !!restaurantId;

  useTrackConvexQueryDiagnostics({
    scope: "register",
    queryName: "sessions.getAllActiveSessions",
    args: queryArgs,
    data,
    isLoading,
    isSubscribed,
  });

  return {
    sessions: data ?? EMPTY_ACTIVE_SESSIONS,
    isLoading,
    error: null,
  };
}

/**
 * Get detailed session information (Convex) - staff only.
 */
export function useSessionDetailsConvex(sessionId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && sessionId
        ? { sessionId: sessionId as Id<'table_sessions'> }
        : 'skip',
    [isAuthenticated, sessionId]
  );

  const data = useQuery(
    api.sessions.getSessionDetails,
    queryArgs
  );
  const isSubscribed = queryArgs !== "skip";
  const isLoading = data === undefined && !!sessionId;

  useTrackConvexQueryDiagnostics({
    scope: "register",
    queryName: "sessions.getSessionDetails",
    args: queryArgs,
    data,
    isLoading,
    isSubscribed,
  });

  return {
    session: data ?? null,
    isLoading,
    error: null,
  };
}

// ===== CONVEX MUTATION HOOKS =====

type SessionDeviceType = 'mobile' | 'tablet' | 'desktop';
type SessionPaymentMethod = 'cash' | 'card' | 'digital';

type StartSessionInput = {
  qrToken: string;
  displayName?: string;
  userAgent?: string;
  deviceType?: SessionDeviceType;
};

type CloseSessionInput = {
  sessionId: string;
  /** Staff-selectable reasons; `suspended` is written only by the platform. */
  reason?: Exclude<NonNullable<Doc<'table_sessions'>['close_reason']>, 'suspended'>;
  /** Cancel remaining unpaid orders as part of the close (required by the
   * server when money is still due — prevents orphaned "ghost" tables). */
  cancelUnpaidOrders?: boolean;
};

type CreateStaffSessionInput = {
  tableId: string;
  customerName?: string;
  expectedGuests?: number;
};

type UpdateSessionExpectedGuestsInput = {
  sessionId: string;
  expectedGuests?: number;
};

type MoveSessionToTableInput = {
  sessionId: string;
  targetTableId: string;
};

type MoveOrderToTableInput = {
  orderId: string;
  targetTableId: string;
  targetSessionId?: string;
};


const mapStartSessionInput = (input: StartSessionInput) => ({
  qrToken: input.qrToken,
  displayName: input.displayName,
  userAgent: input.userAgent,
  deviceType: input.deviceType,
});

const mapCloseSessionInput = (input: CloseSessionInput) => ({
  sessionId: input.sessionId as Id<'table_sessions'>,
  reason: input.reason,
  cancelUnpaidOrders: input.cancelUnpaidOrders,
});

const mapCreateStaffSessionInput = (input: CreateStaffSessionInput) => ({
  tableId: input.tableId as Id<'restaurant_tables'>,
  customerName: input.customerName,
  expectedGuests: input.expectedGuests,
});

const mapUpdateSessionExpectedGuestsInput = (input: UpdateSessionExpectedGuestsInput) => ({
  sessionId: input.sessionId as Id<'table_sessions'>,
  expectedGuests: input.expectedGuests,
});

const mapMoveSessionToTableInput = (input: MoveSessionToTableInput) => ({
  sessionId: input.sessionId as Id<'table_sessions'>,
  targetTableId: input.targetTableId as Id<'restaurant_tables'>,
});

const mapMoveOrderToTableInput = (input: MoveOrderToTableInput) => ({
  orderId: input.orderId as Id<'orders'>,
  targetTableId: input.targetTableId as Id<'restaurant_tables'>,
  targetSessionId: input.targetSessionId as Id<'table_sessions'> | undefined,
});


/**
 * Start a new table session (Convex) - public.
 */
export function useStartSessionConvex() {
  const startSession = useMutation(api.sessions.startSession);

  return createMutationHandlers({
    execute: (input: StartSessionInput) => startSession(mapStartSessionInput(input)),
    onSuccess: () => toast.success(msg("Sesión iniciada exitosamente")),
    onError: (error) => toast.error(msg("Error al iniciar sesión: {message}", { message: getErrorMessage(error) })),
  });
}

/**
 * Close session (Convex) - staff only.
 */
export function useCloseSessionConvex() {
  const closeSession = useMutation(api.sessions.closeSession);

  return createMutationHandlers({
    execute: (input: CloseSessionInput) => closeSession(mapCloseSessionInput(input)),
    onSuccess: () => toast.success(msg("Sesión cerrada exitosamente")),
    onError: (error) => toast.error(msg("Error al cerrar sesión: {message}", { message: getErrorMessage(error) })),
  });
}

/**
 * Create staff session (Convex) - staff only.
 */
export function useCreateStaffSessionConvex() {
  const createSession = useMutation(api.sessions.createStaffSession);

  return createMutationHandlers({
    execute: (input: CreateStaffSessionInput) =>
      createSession(mapCreateStaffSessionInput(input)),
    onSuccess: () => toast.success(msg("Sesión creada exitosamente")),
    onError: (error) => toast.error(msg("Error al crear sesión: {message}", { message: getErrorMessage(error) })),
  });
}

/**
 * Update expected guests for an active table session (staff only).
 */
export function useUpdateSessionExpectedGuestsConvex() {
  const updateSessionExpectedGuests = useMutation(
    (api.sessions as unknown as Record<string, unknown>).updateSessionExpectedGuests as never
  );
  const callUpdateSessionExpectedGuests = updateSessionExpectedGuests as unknown as (args: {
    sessionId: Id<'table_sessions'>;
    expectedGuests?: number;
  }) => Promise<unknown>;

  return createMutationHandlers({
    execute: (input: UpdateSessionExpectedGuestsInput) =>
      callUpdateSessionExpectedGuests(mapUpdateSessionExpectedGuestsInput(input)),
    onSuccess: () => toast.success(msg("Comensales actualizados")),
    onError: (error) => toast.error(msg("Error al actualizar comensales: {message}", { message: getErrorMessage(error) })),
  });
}

/**
 * Close a staff-created session if it has no orders and customer ordering is disabled.
 */
export function useCloseEmptySessionIfNoOrdersConvex() {
  const closeEmptySession = useMutation(api.sessions.closeEmptySessionIfNoOrders);

  return createMutationHandlers({
    execute: (input: { sessionId: string }) =>
      closeEmptySession({
        sessionId: input.sessionId as Id<'table_sessions'>,
      }),
    onError: (error) => toast.error(msg("Error al cerrar sesión vacía: {message}", { message: getErrorMessage(error) })),
  });
}

/**
 * Move an entire active session from one table to another.
 */
export function useMoveSessionToTableConvex() {
  const moveSession = useMutation(api.sessions.moveSessionToTable);
  const handlers = createMutationHandlers({
    execute: (input: MoveSessionToTableInput) =>
      moveSession(mapMoveSessionToTableInput(input)),
    onError: (error) => toast.error(msg("Error al mover sesión: {message}", { message: getErrorMessage(error) })),
  });

  return {
    ...handlers,
    mutate: async (input: MoveSessionToTableInput) => {
      const result = await handlers.mutate(input);
      if (result.moved) {
        toast.success(msg("Sesión movida correctamente"));
      }
      return result;
    },
  };
}

/**
 * Move a single order from its current table/session to another table.
 */
export function useMoveOrderToTableConvex() {
  const moveOrder = useMutation(api.sessions.moveOrderToTable);
  const handlers = createMutationHandlers({
    execute: (input: MoveOrderToTableInput) => moveOrder(mapMoveOrderToTableInput(input)),
    onError: (error) => toast.error(msg("Error al mover pedido: {message}", { message: getErrorMessage(error) })),
  });

  return {
    ...handlers,
    mutate: async (input: MoveOrderToTableInput) => {
      const result = await handlers.mutate(input);
      if (result.moved) {
        toast.success(msg("Pedido movido correctamente"));
      }
      return result;
    },
  };
}

/**
 * Invoice info returned from bulk payment
 */
export type BulkPaymentInvoiceInfo = {
  orderId: string;
  invoiceId?: string;
  invoiceNumber?: string;
  success: boolean;
  error?: string;
};

/**
 * Result from bulk payment operation
 */
export type BulkPaymentResult = {
  updatedCount: number;
  updatedItemCount: number;
  invoices: BulkPaymentInvoiceInfo[];
};

/**
 * Apply discount to all unpaid orders in a session before payment.
 */
export function useApplySessionDiscountConvex() {
  const applySessionDiscount = useMutation(
    (api.sessions as unknown as Record<string, unknown>).applySessionDiscount as never
  );
  const callApplySessionDiscount = applySessionDiscount as unknown as (args: {
    sessionId: Id<'table_sessions'>;
    discountAmount: number;
  }) => Promise<unknown>;

  return createMutationHandlers({
    execute: (input: { sessionId: string; discountAmount: number }) =>
      callApplySessionDiscount({
        sessionId: input.sessionId as Id<'table_sessions'>,
        discountAmount: input.discountAmount,
      }),
    onSuccess: () => toast.success(msg("Descuento aplicado a la mesa")),
    onError: (error) => toast.error(msg("Error al aplicar descuento: {message}", { message: getErrorMessage(error) })),
  });
}

// =============================================================================
// PARTIAL PAYMENT HOOKS
// =============================================================================

/**
 * Get all unpaid items for a session (Convex) - staff only.
 *
 * Returns items grouped by order for the partial payment UI.
 * Excludes items that are already paid and items from cancelled orders.
 */
const EMPTY_UNPAID_ORDERS: never[] = [];

export function useUnpaidSessionItems(sessionId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && sessionId
        ? { sessionId: sessionId as Id<'table_sessions'> }
        : 'skip',
    [isAuthenticated, sessionId]
  );

  const data = useQuery(
    api.sessions.getUnpaidSessionItems,
    queryArgs
  );
  const isSubscribed = queryArgs !== "skip";
  const isLoading = data === undefined && !!sessionId;

  useTrackConvexQueryDiagnostics({
    scope: "register",
    queryName: "sessions.getUnpaidSessionItems",
    args: queryArgs,
    data,
    isLoading,
    isSubscribed,
  });

  return {
    orders: data?.orders ?? EMPTY_UNPAID_ORDERS,
    totalUnpaid: data?.totalUnpaid ?? 0,
    itemCount: data?.itemCount ?? 0,
    isLoading,
    error: null,
  };
}

/**
 * Item selection with quantity for partial payment
 */
export type ItemPaymentSelection = {
  orderItemId: string;
  quantityToPay: number;
};

/**
 * Invoice info returned from partial payment
 */
export type PartialPaymentInvoiceInfo = {
  invoiceId: string;
  invoiceNumber: string;
  success: boolean;
  error?: string;
};

/**
 * Result from partial payment operation
 */
export type PartialPaymentResult = {
  totalPaidAmount: number;
  itemsUpdated: number;
  ordersAffected: number;
  partialPaymentId: string;
  ordersFullyPaid: string[];
  invoice?: PartialPaymentInvoiceInfo;
};

export type InternalConsumptionSettlementResult = {
  totalInternalConsumptionCost: number;
  totalInternalConsumptionValue: number;
  itemsUpdated: number;
  ordersAffected: number;
  internalConsumptionBatchId: string;
  ordersFullySettled: string[];
};

/**
 * Pay for selected order items (partial payment) - staff only.
 *
 * Staff can select specific items from one or more orders in a session
 * and mark them as paid. This enables split payments and scenarios where
 * guests pay for their individual items.
 *
 * Supports partial quantity payments - e.g., paying for 2 out of 3 beers.
 */
export function usePartialPayment() {
  const paySelectedItems = useMutation(api.sessions.paySelectedItems);
  const [isPending, setIsPending] = useState(false);
  const [isError, setIsError] = useState(false);

  return {
    mutateAsync: async (input: {
      sessionId: string;
      scopeOrderId?: string;
      items: ItemPaymentSelection[];
      paymentMethod: SessionPaymentMethod;
      discountAmount?: number;
      tipAmount?: number;
    }): Promise<PartialPaymentResult> => {
      setIsPending(true);
      setIsError(false);
      try {
        const result = await paySelectedItems({
          sessionId: input.sessionId as Id<'table_sessions'>,
          scopeOrderId: input.scopeOrderId as Id<'orders'> | undefined,
          items: input.items.map((item) => ({
            orderItemId: item.orderItemId as Id<'order_items'>,
            quantityToPay: item.quantityToPay,
          })),
          paymentMethod: input.paymentMethod,
          discountAmount: input.discountAmount,
          tipAmount: input.tipAmount,
        });

        // Map the result to our exported type
        return {
          totalPaidAmount: result.totalPaidAmount,
          itemsUpdated: result.itemsUpdated,
          ordersAffected: result.ordersAffected,
          partialPaymentId: result.partialPaymentId,
          ordersFullyPaid: result.ordersFullyPaid as string[],
          invoice: result.invoice
            ? {
                invoiceId: result.invoice.invoiceId as string,
                invoiceNumber: result.invoice.invoiceNumber,
                success: result.invoice.success,
                error: result.invoice.error,
              }
            : undefined,
        };
      } catch (error) {
        setIsError(true);
        throw error;
      } finally {
        setIsPending(false);
      }
    },
    isPending,
    isError,
  };
}

export function useConvertSelectedItemsToInternalConsumption() {
  const convertSelectedItemsToInternalConsumption = useMutation(
    (api.sessions as unknown as Record<string, unknown>)
      .convertSelectedItemsToInternalConsumption as never
  );
  const [isPending, setIsPending] = useState(false);
  const [isError, setIsError] = useState(false);

  return {
    mutateAsync: async (input: {
      sessionId: string;
      scopeOrderId?: string;
      items: ItemPaymentSelection[];
    }): Promise<InternalConsumptionSettlementResult> => {
      setIsPending(true);
      setIsError(false);
      try {
        const result = await (
          convertSelectedItemsToInternalConsumption as unknown as (args: {
            sessionId: Id<"table_sessions">;
            scopeOrderId?: Id<"orders">;
            items: Array<{
              orderItemId: Id<"order_items">;
              quantityToPay: number;
            }>;
          }) => Promise<{
            totalInternalConsumptionCost: number;
            totalInternalConsumptionValue: number;
            itemsUpdated: number;
            ordersAffected: number;
            internalConsumptionBatchId: string;
            ordersFullySettled: Id<"orders">[];
          }>
        )({
          sessionId: input.sessionId as Id<"table_sessions">,
          scopeOrderId: input.scopeOrderId as Id<"orders"> | undefined,
          items: input.items.map((item) => ({
            orderItemId: item.orderItemId as Id<"order_items">,
            quantityToPay: item.quantityToPay,
          })),
        });

        return {
          totalInternalConsumptionCost: result.totalInternalConsumptionCost,
          totalInternalConsumptionValue: result.totalInternalConsumptionValue,
          itemsUpdated: result.itemsUpdated,
          ordersAffected: result.ordersAffected,
          internalConsumptionBatchId: result.internalConsumptionBatchId,
          ordersFullySettled: result.ordersFullySettled as string[],
        };
      } catch (error) {
        setIsError(true);
        throw error;
      } finally {
        setIsPending(false);
      }
    },
    isPending,
    isError,
  };
}

// =============================================================================
// SPLIT-BY-PEOPLE HOOKS
// =============================================================================

export type SplitPeoplePlanState = {
  _id: string;
  table_session_id: string;
  scope_order_id?: string;
  mode: 'people' | 'items';
  status: 'active' | 'completed' | 'cancelled';
  remaining_people_count: number;
  paid_people_count: number;
  remaining_due_snapshot: number;
  next_share_snapshot: number;
  version: number;
  last_quote_hash?: string;
};

export type SplitPeopleQuoteResult = {
  splitPlanId: string;
  splitPlanVersion: number;
  quoteHash: string;
  shareAmount: number;
  remainingDue: number;
  remainingPeople: number;
  recommendedTotal: number;
  recommendedItems: Array<{
    orderItemId: string;
    quantityToPay: number;
  }>;
  staleFromSnapshot: boolean;
};

export function useSplitPeoplePlanState(
  sessionId: string | undefined,
  scopeOrderId?: string
) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && sessionId
        ? {
            sessionId: sessionId as Id<'table_sessions'>,
            scopeOrderId: scopeOrderId as Id<'orders'> | undefined,
          }
        : 'skip',
    [isAuthenticated, sessionId, scopeOrderId]
  );
  const data = useQuery(
    api.sessions.getSplitPeoplePlanState,
    queryArgs
  );

  return {
    plan: (data as unknown as SplitPeoplePlanState | null) ?? null,
    isLoading: data === undefined && !!sessionId,
  };
}

export function useUpsertSplitPeoplePlan() {
  const upsertPlan = useMutation(api.sessions.upsertSplitPeoplePlan);

  return {
    mutateAsync: async (input: {
      sessionId: string;
      scopeOrderId?: string;
      remainingPeopleCount: number;
    }) => {
      return await upsertPlan({
        sessionId: input.sessionId as Id<'table_sessions'>,
        scopeOrderId: input.scopeOrderId as Id<'orders'> | undefined,
        remainingPeopleCount: input.remainingPeopleCount,
      });
    },
  };
}

export function useCreateSplitPeopleQuote() {
  const createQuote = useMutation(api.sessions.createSplitPeopleQuote);
  const [isPending, setIsPending] = useState(false);

  return {
    mutateAsync: async (input: {
      sessionId: string;
      scopeOrderId?: string;
      remainingPeopleCountOverride?: number;
    }): Promise<SplitPeopleQuoteResult> => {
      setIsPending(true);
      try {
        const result = await createQuote({
          sessionId: input.sessionId as Id<'table_sessions'>,
          scopeOrderId: input.scopeOrderId as Id<'orders'> | undefined,
          remainingPeopleCountOverride: input.remainingPeopleCountOverride,
        });

        return {
          splitPlanId: result.splitPlanId,
          splitPlanVersion: result.splitPlanVersion ?? 1,
          quoteHash: result.quoteHash,
          shareAmount: result.shareAmount,
          remainingDue: result.remainingDue,
          remainingPeople: result.remainingPeople,
          recommendedTotal: result.recommendedTotal,
          recommendedItems: result.recommendedItems.map((item) => ({
            orderItemId: item.orderItemId,
            quantityToPay: item.quantityToPay,
          })),
          staleFromSnapshot: result.staleFromSnapshot,
        };
      } finally {
        setIsPending(false);
      }
    },
    isPending,
  };
}

export function usePaySplitPeopleQuote() {
  const payQuote = useMutation(api.sessions.paySplitPeopleQuote);
  const [isPending, setIsPending] = useState(false);

  return {
    mutateAsync: async (input: {
      sessionId: string;
      scopeOrderId?: string;
      remainingPeopleCount?: number;
      quoteHash: string;
      paymentMethod: SessionPaymentMethod;
      discountAmount?: number;
      tipAmount?: number;
    }) => {
      setIsPending(true);
      try {
        return await payQuote({
          sessionId: input.sessionId as Id<'table_sessions'>,
          scopeOrderId: input.scopeOrderId as Id<'orders'> | undefined,
          remainingPeopleCount: input.remainingPeopleCount,
          quoteHash: input.quoteHash,
          paymentMethod: input.paymentMethod,
          discountAmount: input.discountAmount,
          tipAmount: input.tipAmount,
        });
      } finally {
        setIsPending(false);
      }
    },
    isPending,
  };
}

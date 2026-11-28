import { msg } from "@/lib/i18n/msg";
import { toast } from 'sonner';
import { useMemo } from "react";
import { useMutation, useQuery, useConvexAuth } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Doc, Id } from '@/convex/_generated/dataModel';
import { createMutationHandlers, getErrorMessage } from '@/lib/hooks/convex-mutation-helpers';
import { debouncedToast } from '@/lib/utils/toast-debounce';
import { useTrackConvexQueryDiagnostics } from '@/lib/diagnostics/convex-query-diagnostics';

type PaymentMethod = 'cash' | 'card' | 'digital';

type OrderOptionSelectionInput = {
  optionGroupId: string;
  optionId: string;
  quantity: number;
};

type StructuredMenuCourseSelectionInput = {
  courseId: string;
  selectedItems: Array<{
    menuItemId: string;
    selectedOptions?: OrderOptionSelectionInput[];
  }>;
};

type CreateOrderItemInput = {
  menuItemId: string;
  quantity: number;
  specialInstructions?: string;
  customPrice?: number;
  preparationZoneId?: string;
  selectedOptions?: OrderOptionSelectionInput[];
};

type StructuredMenuInput = {
  structuredMenuId: string;
  quantity: number;
  specialInstructions?: string;
  courseSelections: StructuredMenuCourseSelectionInput[];
};

type CreateOrderInput = {
  restaurantId: string;
  tableId?: string;
  tableSessionId?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  orderType?: Doc<'orders'>['order_type'];
  notes?: string;
  autoAccept?: boolean;
  items?: CreateOrderItemInput[];
  structuredMenus?: StructuredMenuInput[];
};

type UpdateOrderInput = {
  id: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  status?: Doc<'orders'>['status'];
  paymentStatus?: Doc<'orders'>['payment_status'];
  paymentMethod?: string;
  notes?: string;
  estimatedReadyAt?: number;
  setZonePreparing?: string;
  setZoneReady?: string;
};

const EMPTY_ORDERS: never[] = [];
const EMPTY_ORDER_TIMELINE: never[] = [];
const EMPTY_PAGINATION = { totalCount: 0, returnedCount: 0 };

const mapSelectedOptions = (selectedOptions?: OrderOptionSelectionInput[]) =>
  selectedOptions?.map((option) => ({
    optionGroupId: option.optionGroupId as Id<'item_option_groups'>,
    optionId: option.optionId as Id<'item_options'>,
    quantity: option.quantity,
  }));

const mapCourseSelections = (courseSelections: StructuredMenuCourseSelectionInput[]) =>
  courseSelections.map((courseSelection) => ({
    courseId: courseSelection.courseId as Id<'menu_courses'>,
    selectedItems: courseSelection.selectedItems.map((selectedItem) => ({
      menuItemId: selectedItem.menuItemId as Id<'items'>,
      selectedOptions: mapSelectedOptions(selectedItem.selectedOptions),
    })),
  }));

const mapStructuredMenus = (structuredMenus?: StructuredMenuInput[]) =>
  structuredMenus?.map((structuredMenu) => ({
    structuredMenuId: structuredMenu.structuredMenuId as Id<'structured_menus'>,
    quantity: structuredMenu.quantity,
    specialInstructions: structuredMenu.specialInstructions,
    courseSelections: mapCourseSelections(structuredMenu.courseSelections),
  }));

const mapCreateOrderInput = (input: CreateOrderInput) => ({
  restaurantId: input.restaurantId as Id<'restaurants'>,
  tableId: input.tableId as Id<'restaurant_tables'> | undefined,
  tableSessionId: input.tableSessionId as Id<'table_sessions'> | undefined,
  customerName: input.customerName,
  customerPhone: input.customerPhone,
  customerEmail: input.customerEmail,
  orderType: input.orderType,
  notes: input.notes,
  autoAccept: input.autoAccept,
  items: input.items?.map((item) => ({
    menuItemId: item.menuItemId as Id<'items'>,
    quantity: item.quantity,
    specialInstructions: item.specialInstructions,
    customPrice: item.customPrice,
    preparationZoneId: item.preparationZoneId
      ? (item.preparationZoneId as Id<'preparation_zones'>)
      : undefined,
    selectedOptions: mapSelectedOptions(item.selectedOptions),
  })),
  structuredMenus: mapStructuredMenus(input.structuredMenus),
});

const mapUpdateOrderInput = (input: UpdateOrderInput) => ({
  id: input.id as Id<'orders'>,
  customerName: input.customerName,
  customerPhone: input.customerPhone,
  customerEmail: input.customerEmail,
  status: input.status,
  paymentStatus: input.paymentStatus,
  paymentMethod: input.paymentMethod as PaymentMethod | undefined,
  notes: input.notes,
  estimatedReadyAt: input.estimatedReadyAt,
  setZonePreparing: input.setZonePreparing as Id<'preparation_zones'> | undefined,
  setZoneReady: input.setZoneReady as Id<'preparation_zones'> | undefined,
});

const mapPaymentInput = (input: {
  orderId: string;
  paymentMethod: PaymentMethod;
  amountPaid: number;
  discountAmount?: number;
}) => ({
  orderId: input.orderId as Id<'orders'>,
  paymentMethod: input.paymentMethod,
  amountPaid: Math.round(input.amountPaid),
  discountAmount:
    input.discountAmount === undefined ? undefined : Math.round(input.discountAmount),
});

// =============================================================================
// CONVEX HOOKS
// =============================================================================
// The following hooks use Convex for real-time data and mutations.
// These are the primary hooks for order operations.

// ===== CONVEX QUERY HOOKS =====

/**
 * Get all orders for a restaurant with filters (Convex).
 */
export function useOrdersConvex(
  restaurantId: string,
  filters?: {
    status?: Doc<'orders'>['status'];
    orderType?: Doc<'orders'>['order_type'];
    paymentStatus?: Doc<'orders'>['payment_status'];
    paymentMethod?: 'cash' | 'card' | 'digital';
    tableId?: string;
    noTable?: boolean;
    customerSearch?: string;
    startDate?: number;
    endDate?: number;
    excludeCompletedPaid?: boolean;
    excludeCancelled?: boolean;
    limit?: number;
    skip?: number;
  }
) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && restaurantId
        ? {
            restaurantId: restaurantId as Id<'restaurants'>,
            status: filters?.status,
            orderType: filters?.orderType,
            paymentStatus: filters?.paymentStatus,
            paymentMethod: filters?.paymentMethod,
            tableId: filters?.tableId as Id<'restaurant_tables'> | undefined,
            noTable: filters?.noTable,
            customerSearch: filters?.customerSearch,
            startDate: filters?.startDate,
            endDate: filters?.endDate,
            excludeCompletedPaid: filters?.excludeCompletedPaid,
            excludeCancelled: filters?.excludeCancelled,
            limit: filters?.limit,
            skip: filters?.skip,
          }
        : 'skip',
    [
      filters?.customerSearch,
      filters?.endDate,
      filters?.excludeCancelled,
      filters?.excludeCompletedPaid,
      filters?.limit,
      filters?.noTable,
      filters?.orderType,
      filters?.paymentMethod,
      filters?.paymentStatus,
      filters?.skip,
      filters?.startDate,
      filters?.status,
      filters?.tableId,
      isAuthenticated,
      restaurantId,
    ]
  );

  const data = useQuery(
    api.orders.getAll,
    queryArgs
  );
  const isSubscribed = queryArgs !== "skip";
  const isLoading = data === undefined && !!restaurantId;

  useTrackConvexQueryDiagnostics({
    scope: "register",
    queryName: "orders.getAll",
    args: queryArgs,
    data,
    isLoading,
    isSubscribed,
  });

  return {
    orders: data?.data ?? EMPTY_ORDERS,
    pagination: data?.pagination ?? EMPTY_PAGINATION,
    isLoading,
    error: null,
  };
}

/**
 * Get a specific order by ID with full details (Convex).
 */
export function useOrderByIdConvex(orderId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () => (isAuthenticated && orderId ? { id: orderId as Id<'orders'> } : 'skip'),
    [isAuthenticated, orderId]
  );

  const data = useQuery(
    api.orders.getById,
    queryArgs
  );
  const isSubscribed = queryArgs !== "skip";
  const isLoading = data === undefined && !!orderId;

  useTrackConvexQueryDiagnostics({
    scope: "register",
    queryName: "orders.getById",
    args: queryArgs,
    data,
    isLoading,
    isSubscribed,
  });

  return {
    order: data ?? null,
    isLoading,
    error: null,
  };
}

/**
 * Get order history/timeline (Convex).
 */
export function useOrderHistoryConvex(orderId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.orders.getOrderHistory,
    isAuthenticated && orderId ? { orderId: orderId as Id<'orders'> } : 'skip'
  );

  return {
    order: data?.order ?? null,
    timeline: data?.timeline ?? EMPTY_ORDER_TIMELINE,
    isLoading: data === undefined && !!orderId,
    error: null,
  };
}

// ===== CONVEX MUTATION HOOKS =====

/**
 * Create a new order (Convex).
 */
export function useCreateOrderConvex() {
  const createOrder = useMutation(api.orders.create);

  return createMutationHandlers({
    execute: (input: CreateOrderInput) => createOrder(mapCreateOrderInput(input)),
    onSuccess: () => toast.success(msg("Se ha creado un nuevo pedido exitosamente")),
    onError: (error) => toast.error(msg("Error al crear pedido: {message}", { message: getErrorMessage(error) })),
  });
}

/**
 * Counter sale (Convex): order and payment in one transaction.
 */
export function useQuickSaleConvex() {
  const quickSale = useMutation(api.orders.quickSale);

  return createMutationHandlers({
    execute: (
      input: CreateOrderInput & {
        payment: { method: PaymentMethod; cashReceived?: number; discountAmount?: number };
      }
    ) =>
      quickSale({
        ...mapCreateOrderInput(input),
        payment: {
          method: input.payment.method,
          cashReceived: input.payment.cashReceived,
          discountAmount:
            input.payment.discountAmount === undefined
              ? undefined
              : Math.round(input.payment.discountAmount),
        },
      }),
    onSuccess: () => toast.success(msg("El pago se ha procesado exitosamente")),
    onError: (error) => toast.error(msg("Error al procesar pago: {message}", { message: getErrorMessage(error) })),
  });
}

/**
 * Update an order (Convex).
 */
export function useUpdateOrderConvex() {
  const updateOrder = useMutation(api.orders.update);

  return createMutationHandlers({
    execute: (input: UpdateOrderInput) => updateOrder(mapUpdateOrderInput(input)),
    onSuccess: () =>
      debouncedToast.success('order-update', msg("El pedido se ha actualizado exitosamente")),
    onError: (error) => toast.error(msg("Error al actualizar pedido: {message}", { message: getErrorMessage(error) })),
  });
}

/**
 * Set order discount before payment (Convex).
 */
export function useSetOrderDiscountConvex() {
  const setOrderDiscount = useMutation(
    (api.orders as unknown as Record<string, unknown>).setDiscount as never
  );
  const callSetOrderDiscount = setOrderDiscount as unknown as (args: {
    orderId: Id<'orders'>;
    discountAmount: number;
  }) => Promise<unknown>;

  return createMutationHandlers({
    execute: (input: { orderId: string; discountAmount: number }) =>
      callSetOrderDiscount({
        orderId: input.orderId as Id<'orders'>,
        discountAmount: Math.round(input.discountAmount),
      }),
    onSuccess: () => toast.success(msg("Descuento aplicado al pedido")),
    onError: (error) => toast.error(msg("Error al aplicar descuento: {message}", { message: getErrorMessage(error) })),
  });
}

/**
 * Cancel an order (Convex).
 */
export function useCancelOrderConvex() {
  const cancelOrder = useMutation(api.orders.cancel);

  return {
    ...createMutationHandlers({
      execute: (input: { id: string; reason?: string }) =>
        cancelOrder({
          id: input.id as Id<'orders'>,
          reason: input.reason,
        }),
      onSuccess: () => toast.success(msg("El pedido se ha cancelado exitosamente")),
      onError: (error) => toast.error(msg("Error al cancelar pedido: {message}", { message: getErrorMessage(error) })),
    }),
    isPending: false,
  };
}

/**
 * Delete an order (Convex).
 */
export function useDeleteOrderConvex() {
  const deleteOrder = useMutation(api.orders.deleteOrder);

  return createMutationHandlers({
    execute: (input: { id: string }) =>
      deleteOrder({
        id: input.id as Id<'orders'>,
      }),
    onSuccess: () => toast.success(msg("El pedido se ha eliminado exitosamente")),
    onError: (error) => toast.error(msg("Error al eliminar pedido: {message}", { message: getErrorMessage(error) })),
  });
}

/**
 * Update an order item (Convex).
 */
export function useUpdateOrderItemConvex() {
  const updateItem = useMutation(api.orders.updateItem);

  return createMutationHandlers({
    execute: (input: { id: string; quantity?: number; specialInstructions?: string }) =>
      updateItem({
        id: input.id as Id<'order_items'>,
        quantity: input.quantity,
        specialInstructions: input.specialInstructions,
      }),
    onSuccess: () =>
      debouncedToast.success(
        'order-item-update',
        msg("El item se ha actualizado exitosamente"),
        msg("{count} items se han actualizado")
      ),
    onError: (error) => toast.error(msg("Error al actualizar item: {message}", { message: getErrorMessage(error) })),
  });
}

/**
 * Remove an order item (Convex).
 */
export function useRemoveOrderItemConvex() {
  const removeItem = useMutation(api.orders.removeItem);

  return createMutationHandlers({
    execute: (input: { id: string }) =>
      removeItem({
        id: input.id as Id<'order_items'>,
      }),
    onSuccess: () =>
      debouncedToast.success(
        'order-item-remove',
        msg("Cantidad del item actualizada"),
        msg("Cantidad actualizada en {count} items")
      ),
    onError: (error) => toast.error(msg("Error al eliminar item: {message}", { message: getErrorMessage(error) })),
  });
}

/**
 * Update structured menu quantity (Convex).
 */
export function useUpdateStructuredMenuQuantityConvex() {
  const updateQuantity = useMutation(api.orders.updateStructuredMenuQuantity);

  return createMutationHandlers({
    execute: (input: { id: string; quantity: number }) =>
      updateQuantity({
        id: input.id as Id<'order_structured_menus'>,
        quantity: input.quantity,
      }),
    onSuccess: () => toast.success(msg("La cantidad del menú se ha actualizado exitosamente")),
    onError: (error) => toast.error(msg("Error al actualizar cantidad: {message}", { message: getErrorMessage(error) })),
  });
}

/**
 * Remove a structured menu from an order (Convex).
 */
export function useRemoveStructuredMenuConvex() {
  const removeMenu = useMutation(api.orders.removeStructuredMenu);

  return createMutationHandlers({
    execute: (input: { id: string }) =>
      removeMenu({
        id: input.id as Id<'order_structured_menus'>,
      }),
    onSuccess: () => toast.success(msg("El menú estructurado se ha eliminado del pedido")),
    onError: (error) => toast.error(msg("Error al eliminar menú: {message}", { message: getErrorMessage(error) })),
  });
}

/**
 * Process payment for an order (Convex).
 */
export function useProcessPaymentConvex() {
  const processPayment = useMutation(api.orders.processPayment);

  return createMutationHandlers({
    execute: (input: {
      orderId: string;
      paymentMethod: PaymentMethod;
      amountPaid: number;
      discountAmount?: number;
    }) => processPayment(mapPaymentInput(input)),
    onSuccess: () => toast.success(msg("El pago se ha procesado exitosamente")),
    onError: (error) => toast.error(msg("Error al procesar pago: {message}", { message: getErrorMessage(error) })),
  });
}

/**
 * Refund an order (Convex).
 */
export function useRefundOrderConvex() {
  const refundOrder = useMutation(api.orders.refund);

  return {
    ...createMutationHandlers({
      execute: (input: { orderId: string; reason?: string }) =>
        refundOrder({
          orderId: input.orderId as Id<'orders'>,
          reason: input.reason,
        }),
      onSuccess: () => toast.success(msg("El pedido se ha reembolsado exitosamente")),
      onError: (error) => toast.error(msg("Error al reembolsar pedido: {message}", { message: getErrorMessage(error) })),
    }),
    isPending: false,
  };
}

/**
 * Update payment details on a paid order (change method or record split payment).
 */
function useUpdatePaymentDetailsConvex() {
  const updatePaymentDetails = useMutation(api.orders.updatePaymentDetails);

  return createMutationHandlers({
    execute: (input: {
      orderId: string;
      paymentMethod: 'cash' | 'card';
      cashAmount?: number;
      cardAmount?: number;
    }) =>
      updatePaymentDetails({
        orderId: input.orderId as Id<'orders'>,
        paymentMethod: input.paymentMethod,
        cashAmount: input.cashAmount,
        cardAmount: input.cardAmount,
      }),
    onSuccess: () => toast.success(msg("Método de pago actualizado exitosamente")),
    onError: (error) =>
      toast.error(msg("Error al actualizar método de pago: {message}", { message: getErrorMessage(error) })),
  });
}
export const useCancelOrder = useCancelOrderConvex;
export const useUpdatePaymentDetails = useUpdatePaymentDetailsConvex;

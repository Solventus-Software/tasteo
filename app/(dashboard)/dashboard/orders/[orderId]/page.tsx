'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useTranslations, useLocale } from 'next-intl';
import { ArrowLeft, Printer, Trash2, Phone, Mail, ChevronDown, ChevronUp, RefreshCw, FileText, UserPlus, ExternalLink, Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  useOrderByIdConvex,
  useUpdateOrderConvex,
  useUpdateOrderItemConvex,
  useRemoveOrderItemConvex,
  useUpdateStructuredMenuQuantityConvex,
  useRemoveStructuredMenuConvex,
  useDeleteOrderConvex,
  useCancelOrderConvex,
  useRefundOrderConvex,
} from '@/lib/hooks/use-orders';
import { useInvoicesByOrderId } from '@/lib/hooks/use-invoices';
import type { OrderStructuredMenu } from '@/components/pos/types';
import { OrderTimeline } from '@/components/orders/order-timeline';
import { PaymentDetailsCard } from '@/components/orders/payment-details-card';
import {
  getNextStatusActions,
  OrderStatus,
  statusColors,
} from '@/components/orders/order-detail-constants';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { AddCustomerDataDialog } from '@/components/invoices/add-customer-data-dialog';
import { useRestaurantStore } from '@/lib/store/restaurant-store';
import { isPrinterAvailable, printOrder, PrintOrderData, PrintOrderItem } from '@/lib/printer';
import { toast } from 'sonner';
import { formatCurrency } from '@/lib/utils/currency';
import { dateLocale } from '@/lib/utils/date-fns-locale';
import { useUserRole } from '@/lib/hooks/use-user-role';

/** Price of a set menu with the supplements of its dishes. */
function menuTotal(menu: OrderStructuredMenu): number {
  return (menu.order_structured_menu_selections ?? []).reduce(
    (sum, { order_item: dish }) => sum + (dish?.total_price ?? 0),
    menu.total_price
  );
}

export default function OrderDetailPage() {
  const params = useParams();
  const router = useRouter();
  const orderId = params.orderId as string;
  const t = useTranslations('orders.detail');
  const tInvoice = useTranslations('orders.invoice');
  const locale = useLocale();

  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [showRefundDialog, setShowRefundDialog] = useState(false);
  const [showAddCustomerDataDialog, setShowAddCustomerDataDialog] = useState(false);
  const [isItemsExpanded, setIsItemsExpanded] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [isRefunding, setIsRefunding] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [itemQuantityBusy, setItemQuantityBusy] = useState<Record<string, boolean>>({});
  const [structuredMenuQuantityBusy, setStructuredMenuQuantityBusy] = useState<Record<string, boolean>>({});

  // Skip query when deleting to avoid "NOT_FOUND" error race condition
  const { order, isLoading, error } = useOrderByIdConvex(isDeleting ? undefined : orderId);
  const { invoices, isLoading: invoicesLoading } = useInvoicesByOrderId(isDeleting ? undefined : orderId);
  const updateOrder = useUpdateOrderConvex();
  const updateOrderItem = useUpdateOrderItemConvex();
  const removeOrderItem = useRemoveOrderItemConvex();
  const updateStructuredMenuQuantity = useUpdateStructuredMenuQuantityConvex();
  const removeStructuredMenu = useRemoveStructuredMenuConvex();
  const deleteOrder = useDeleteOrderConvex();
  const cancelOrder = useCancelOrderConvex();
  const refundOrder = useRefundOrderConvex();
  const { role, permissions, isLoading: roleLoading } = useUserRole();

  const selectedRestaurant = useRestaurantStore((state) => state.selectedRestaurant);

  // Show invoice section if invoicing is enabled OR if invoices were found for this order
  const invoicingEnabled = selectedRestaurant?.invoicing_enabled ?? false;
  const showInvoiceSection = invoicingEnabled || invoices.length > 0;
  // Only a simplified invoice that is still in force can get the customer's data.
  const canAddCustomerData = (inv: (typeof invoices)[number]) =>
    inv.document_type === 'simplified' &&
    !inv.customer_nif &&
    !invoices.some((other) => other.rectifies_invoice_id === inv._id);
  const [customerDataInvoiceId, setCustomerDataInvoiceId] = useState<string | null>(null);
  const invoiceForCustomerData = invoices.find((inv) => inv._id === customerDataInvoiceId) ?? null;

  const handleBack = () => {
    router.push('/dashboard/orders');
  };

  // Dishes of a set menu are shown inside it.
  const menuDishIds = new Set(
    (order?.order_structured_menus ?? []).flatMap((menu: OrderStructuredMenu) =>
      (menu.order_structured_menu_selections ?? []).map((selection) => selection.order_item_id)
    )
  );
  const standaloneItems = (order?.order_items ?? []).filter((item) => !menuDishIds.has(item._id));

  const handlePrint = () => {
    // Check if native printer is available (running in Android app)
    if (isPrinterAvailable() && order) {
      // Build print data from order
      const printItems: PrintOrderItem[] = [];

      // Add regular items
      if (standaloneItems.length > 0) {
        for (const item of standaloneItems) {
          printItems.push({
            name: item.menu_item?.name || 'Item',
            quantity: item.quantity,
            unitPrice: item.unit_price,
            totalPrice: item.total_price,
            options: item.order_item_options?.map((opt) => ({
              name: opt.option?.name || '',
            })),
          });
        }
      }

      // Add structured menus
      if (order.order_structured_menus) {
        for (const menu of order.order_structured_menus) {
          printItems.push({
            name: menu.structured_menu?.name || 'Menú',
            quantity: menu.quantity,
            unitPrice: Math.round(menuTotal(menu) / menu.quantity),
            totalPrice: menuTotal(menu),
            options: (menu.order_structured_menu_selections ?? []).flatMap(({ order_item: dish }) =>
              dish
                ? [dish.menu_item?.name || 'Item', ...(dish.order_item_options ?? []).map((o) => o.option?.name || '')]
                : []
            ).filter(Boolean).map((name) => ({ name })),
          });
        }
      }

      // The receipt shows what was charged, so its lines add up to its total.
      const discount = Math.max(0, Math.min(order.discount_amount ?? 0, order.total_amount));
      if (discount > 0) {
        printItems.push({ name: 'Descuento', quantity: 1, unitPrice: -discount, totalPrice: -discount });
      }

      const printData: PrintOrderData = {
        orderCode: order.code || order._id.slice(0, 8),
        orderDate: new Date(order.created_at).toISOString(),
        restaurantName: selectedRestaurant?.name || 'Restaurant',
        restaurantAddress: '', // Address not stored in restaurant store
        items: printItems,
        total: order.total_amount - discount,
        paymentMethod: order.payment_method || 'cash',
      };

      const result = printOrder(printData);

      if (result.success) {
        toast.success(t('printSuccess'));
      } else {
        toast.error(t('printError', { message: result.errorMessage ?? '' }));
      }
    } else {
      // Fallback to browser print
      window.print();
    }
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await deleteOrder.mutateAsync({ id: orderId });
      router.push('/dashboard/orders');
    } catch (err) {
      console.error('Error deleting order:', err);
      setIsDeleting(false);
    }
  };

  const handleStatusChange = async (newStatus: OrderStatus) => {
    setIsUpdating(true);
    try {
      await updateOrder.mutateAsync({
        id: orderId,
        status: newStatus,
      });
    } catch (err) {
      console.error('Error updating order status:', err);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCancel = async () => {
    setIsCancelling(true);
    try {
      await cancelOrder.mutateAsync({ id: orderId });
      setShowCancelDialog(false);
    } catch (err) {
      console.error('Error cancelling order:', err);
    } finally {
      setIsCancelling(false);
    }
  };

  const handleRefund = async () => {
    setIsRefunding(true);
    try {
      await refundOrder.mutateAsync({ orderId: orderId });
      setShowRefundDialog(false);
    } catch (err) {
      console.error('Error refunding order:', err);
    } finally {
      setIsRefunding(false);
    }
  };

  const canRefund = order?.status === 'completed' && order?.payment_status === 'paid';
  const isRefunded = order?.payment_status === 'refunded';
  const isStripePayment = !!order?.stripe_payment_intent_id;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <p className="text-muted-foreground">{t('loading')}</p>
        </div>
      </div>
    );
  }

  // If we're deleting, show a brief loading state while navigating away
  if (isDeleting) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <p className="text-muted-foreground">{t('deleting')}</p>
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <p className="text-destructive mb-4">{t('loadError')}</p>
          <Button variant="outline" onClick={handleBack}>
            {t('backToOrders')}
          </Button>
        </div>
      </div>
    );
  }

  // Route guard already enforces orders access, so default to enabled while
  // permission context hydrates to avoid locking actions on direct deep-links.
  const hasOrdersPermission = permissions?.orders ?? true;
  const canManageLineItems =
    hasOrdersPermission &&
    (role === 'restaurant_owner' || role === 'admin' || role === 'manager');
  const isOrderFinalized = order.status === 'completed' || order.status === 'cancelled';
  const isPaymentFinalized = order.payment_status === 'paid' || order.payment_status === 'refunded';
  const hasPartialItemPayments = (order.order_items || []).some(
    (item) => (item.paid_quantity ?? 0) > 0
  );
  const canEditLineItems =
    canManageLineItems &&
    !isOrderFinalized &&
    !isPaymentFinalized &&
    !hasPartialItemPayments;
  const canManageOrderState = hasOrdersPermission && !isOrderFinalized;
  const canDeleteOrder =
    hasOrdersPermission && order.payment_status !== 'paid' && order.payment_status !== 'refunded';
  const canCancelOrder =
    hasOrdersPermission &&
    order.status !== 'cancelled' &&
    !(order.status === 'completed' && order.payment_status !== 'refunded');
  const nextStatusActions = canManageOrderState
    ? getNextStatusActions(order.status, order.payment_status)
    : [];

  const setItemBusy = (itemId: string, busy: boolean) => {
    setItemQuantityBusy((prev) => ({ ...prev, [itemId]: busy }));
  };

  const setStructuredMenuBusy = (menuId: string, busy: boolean) => {
    setStructuredMenuQuantityBusy((prev) => ({ ...prev, [menuId]: busy }));
  };

  const handleIncreaseItemQuantity = async (itemId: string, currentQuantity: number) => {
    if (!canEditLineItems || currentQuantity < 1 || itemQuantityBusy[itemId]) return;
    setItemBusy(itemId, true);
    try {
      await updateOrderItem.mutateAsync({
        id: itemId,
        quantity: currentQuantity + 1,
      });
    } catch (err) {
      console.error('Error increasing order item quantity:', err);
    } finally {
      setItemBusy(itemId, false);
    }
  };

  const handleDecreaseItemQuantity = async (itemId: string) => {
    if (!canEditLineItems || itemQuantityBusy[itemId]) return;
    setItemBusy(itemId, true);
    try {
      await removeOrderItem.mutateAsync({ id: itemId });
    } catch (err) {
      console.error('Error decreasing order item quantity:', err);
    } finally {
      setItemBusy(itemId, false);
    }
  };

  const handleIncreaseStructuredMenuQuantity = async (
    menuId: string,
    currentQuantity: number
  ) => {
    if (!canEditLineItems || currentQuantity < 1 || structuredMenuQuantityBusy[menuId]) return;
    setStructuredMenuBusy(menuId, true);
    try {
      await updateStructuredMenuQuantity.mutateAsync({
        id: menuId,
        quantity: currentQuantity + 1,
      });
    } catch (err) {
      console.error('Error increasing structured menu quantity:', err);
    } finally {
      setStructuredMenuBusy(menuId, false);
    }
  };

  const handleDecreaseStructuredMenuQuantity = async (
    menuId: string,
    currentQuantity: number
  ) => {
    if (!canEditLineItems || currentQuantity < 1 || structuredMenuQuantityBusy[menuId]) return;
    setStructuredMenuBusy(menuId, true);
    try {
      if (currentQuantity > 1) {
        await updateStructuredMenuQuantity.mutateAsync({
          id: menuId,
          quantity: currentQuantity - 1,
        });
      } else {
        await removeStructuredMenu.mutateAsync({ id: menuId });
      }
    } catch (err) {
      console.error('Error decreasing structured menu quantity:', err);
    } finally {
      setStructuredMenuBusy(menuId, false);
    }
  };

  const itemCount = standaloneItems.length + (order.order_structured_menus?.length || 0);


  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="md" onClick={handleBack}>
            <ArrowLeft className="h-5 w-5 mr-2" />
            {t('back')}
          </Button>
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold text-gray-900 dark:text-foreground">
                {t('orderTitle', { code: order.code ?? '' })}
              </h1>
              <Badge variant={statusColors[order.status]}>
                {t(`statuses.${order.status}`)}
              </Badge>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 pl-14 sm:pl-0">
          <Button variant="outline" size="md" onClick={handlePrint} className="hidden sm:inline-flex px-6">
            <Printer className="h-5 w-5 mr-2" />
            {t('print')}
          </Button>
          {canDeleteOrder && (
            <Button
              variant="outline"
              size="md"
              onClick={() => setShowDeleteDialog(true)}
              className="text-destructive hover:bg-destructive hover:text-destructive-foreground px-6"
              disabled={roleLoading}
            >
              <Trash2 className="h-5 w-5 mr-2" />
              {t('delete')}
            </Button>
          )}
        </div>
      </div>

      {/* Action Buttons for Status Changes */}
      {(nextStatusActions.length > 0 || canCancelOrder) && (
        <div>
          <div className="flex flex-wrap items-center gap-3">
            {nextStatusActions.map((action) => (
              <Button
                key={action.to}
                onClick={() => handleStatusChange(action.to)}
                disabled={isUpdating || isCancelling || roleLoading}
                className={`flex-1 min-w-[180px] ${action.className}`}
                size="md"
              >
                {t(action.labelKey)}
              </Button>
            ))}
            {canCancelOrder && (
              <Button
                variant="outline"
                onClick={() => setShowCancelDialog(true)}
                disabled={isCancelling || isUpdating || roleLoading}
                className="text-destructive px-8"
                size="md"
              >
                {t('cancel')}
              </Button>
            )}
          </div>
          {order.status === 'ready' && order.payment_status !== 'paid' && (
            <p className="mt-3 text-sm text-amber-700 dark:text-amber-400">
              {t('paymentRequiredHint')}
            </p>
          )}
          {canManageLineItems && !canEditLineItems && hasPartialItemPayments && (
            <p className="mt-3 text-sm text-gray-600 dark:text-muted-foreground">
              {t('partialPaymentEditHint')}
            </p>
          )}
        </div>
      )}

      {/* 3-Panel Workspace */}
      <div className="flex flex-col lg:flex-row lg:gap-6 mt-4">
        {/* LEFT PANEL — Customer & Invoice */}
        <div className="lg:w-72 lg:shrink-0 space-y-4 mb-4 lg:mb-0 ">
          {/* Customer */}
          <div className="space-y-3">
            <p className="text-sm font-medium text-gray-500 dark:text-muted-foreground uppercase tracking-wider">{t('customer')}</p>
            <div className="flex items-center gap-3">
              <Avatar className="h-10 w-10">
                <AvatarFallback className="text-sm">
                  {order.customer_name
                    ? order.customer_name
                        .split(' ')
                        .map((n: string) => n[0])
                        .join('')
                        .toUpperCase()
                    : 'C'}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-gray-900 dark:text-foreground truncate">
                  {order.customer_name || t('defaultCustomer')}
                </p>
                {order.table && (
                  <p className="text-xs text-gray-600 dark:text-muted-foreground mt-0.5">
                    {t('table', { number: order.table.table_number })}
                  </p>
                )}
              </div>
            </div>
            {(order.customer_phone || order.customer_email) && (
              <div className="space-y-1.5">
                {order.customer_phone && (
                  <div className="flex items-center gap-2 text-sm">
                    <Phone className="h-3.5 w-3.5 text-gray-500 dark:text-muted-foreground flex-shrink-0" />
                    <span className="text-gray-700 dark:text-foreground truncate">{order.customer_phone}</span>
                  </div>
                )}
                {order.customer_email && (
                  <div className="flex items-center gap-2 text-sm">
                    <Mail className="h-3.5 w-3.5 text-gray-500 dark:text-muted-foreground flex-shrink-0" />
                    <span className="text-gray-700 dark:text-foreground truncate">{order.customer_email}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Invoice Card */}
          {showInvoiceSection && (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg font-semibold text-gray-900 dark:text-foreground flex items-center gap-2">
                  <FileText className="h-5 w-5" />
                  {tInvoice('title')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {invoices.length > 0 ? (
                  <div className="space-y-4">
                    {invoices.map((invoice, index) => (
                      <div key={invoice._id} className="space-y-4">
                        {index > 0 && <Separator />}
                        <div className="space-y-2">
                          <div>
                            <p className="text-sm text-gray-500 dark:text-muted-foreground">{tInvoice('number')}</p>
                            <p className="text-base font-semibold text-gray-900 dark:text-foreground">{invoice.invoice_number}</p>
                          </div>
                          <div>
                            <p className="text-sm text-gray-500 dark:text-muted-foreground">{tInvoice('date')}</p>
                            <p className="text-base font-medium text-gray-900 dark:text-foreground">
                              {new Date(invoice.issue_date).toLocaleDateString(dateLocale(locale), {
                                day: '2-digit',
                                month: '2-digit',
                                year: 'numeric',
                              })}
                            </p>
                          </div>
                          <div>
                            <p className="text-sm text-gray-500 dark:text-muted-foreground">{tInvoice('total')}</p>
                            <p className="text-base font-semibold text-gray-900 dark:text-foreground">
                              {formatCurrency(invoice.total_amount)}
                            </p>
                          </div>
                        </div>

                        {invoice.customer_nif ? (
                          <div className="p-3 bg-gray-50 dark:bg-muted/50 rounded-lg">
                            <p className="text-sm text-gray-500 dark:text-muted-foreground mb-1">{tInvoice('customer')}</p>
                            <p className="text-sm font-medium text-gray-900 dark:text-foreground">
                              {invoice.customer_name} ({invoice.customer_nif})
                            </p>
                            {invoice.customer_address && (
                              <p className="text-sm text-gray-600 dark:text-muted-foreground">
                                {invoice.customer_address}
                              </p>
                            )}
                          </div>
                        ) : canAddCustomerData(invoice) && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setCustomerDataInvoiceId(invoice._id);
                              setShowAddCustomerDataDialog(true);
                            }}
                            className="w-full"
                          >
                            <UserPlus className="h-4 w-4 mr-2" />
                            {tInvoice('addCustomerData')}
                          </Button>
                        )}

                        <Link href={`/dashboard/facturas/${invoice._id}`}>
                          <Button variant="outline" size="lg" className="w-full">
                            <ExternalLink className="h-4 w-4 mr-2" />
                            {tInvoice('viewInvoice')}
                          </Button>
                        </Link>
                      </div>
                    ))}
                  </div>
                ) : invoicesLoading ? (
                  <div className="flex items-center justify-center py-4">
                    <p className="text-sm text-muted-foreground">{t('invoiceLoading')}</p>
                  </div>
                ) : (
                  <div className="text-center py-4">
                    <p className="text-sm text-gray-500 dark:text-muted-foreground">{tInvoice('noInvoice')}</p>
                    <p className="text-xs text-gray-400 dark:text-muted-foreground mt-1">
                      {tInvoice('noInvoiceDescription')}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        {/* CENTER PANEL — Summary, Payment, Notes */}
        <div className="lg:flex-1 lg:min-w-0 space-y-4 mb-4 lg:mb-0 ">
          {/* Summary */}
          <div className="space-y-2">
            <div className="flex justify-between font-bold text-2xl text-gray-900 dark:text-foreground">
              <span>{t('total')}</span>
              <span>{formatCurrency(order.total_amount - (order.discount_amount ?? 0))}</span>
            </div>
            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between text-sm">
                <span className="text-gray-500 dark:text-muted-foreground">{t('subtotal')}</span>
                <span className="text-gray-700 dark:text-foreground">{formatCurrency(order.subtotal)}</span>
              </div>
              {order.tax_amount > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500 dark:text-muted-foreground">{t('tax')}</span>
                  <span className="text-gray-700 dark:text-foreground">{formatCurrency(order.tax_amount)}</span>
                </div>
              )}
              {order.service_fee > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500 dark:text-muted-foreground">{t('serviceFee')}</span>
                  <span className="text-gray-700 dark:text-foreground">{formatCurrency(order.service_fee)}</span>
                </div>
              )}
              {order.discount_amount > 0 && (
                <div className="flex justify-between text-sm text-green-600 dark:text-green-400">
                  <span>{t('discount')}</span>
                  <span>-{formatCurrency(order.discount_amount)}</span>
                </div>
              )}
            </div>

            {/* Partial Payment - Remaining Amount */}
            {(() => {
              if (order.payment_status === 'paid') return null;
              const items = order.order_items || [];
              const paidAmt = items.reduce((s: number, item: { paid_quantity?: number; unit_price?: number }) => {
                const pq = item.paid_quantity ?? 0;
                if (pq <= 0 || !item.unit_price) return s;
                return s + pq * item.unit_price;
              }, 0);
              if (paidAmt <= 0) return null;
              const effectiveTotal = order.total_amount - (order.discount_amount ?? 0);
              const remaining = effectiveTotal - paidAmt;
              return (
                <div className="flex justify-between text-sm font-semibold text-amber-600 dark:text-amber-400 mt-1">
                  <span>{t('pendingPayment')}</span>
                  <span>{formatCurrency(remaining)}</span>
                </div>
              );
            })()}

            {/* Refunded Amount */}
            {isRefunded && (
              <div className="flex justify-between text-sm text-orange-600 dark:text-orange-400 font-medium mt-1">
                <span>{t('refunded')}</span>
                <span>-{formatCurrency((order as typeof order & { refunded_amount?: number }).refunded_amount || order.total_amount)}</span>
              </div>
            )}

            {/* Refund Button */}
            {canRefund && !isRefunded && (
              <Button
                onClick={() => setShowRefundDialog(true)}
                disabled={isRefunding}
                variant="outline"
                size="sm"
                className="w-full mt-2 text-xs border-orange-200 text-orange-700 hover:bg-orange-50 dark:border-orange-800 dark:text-orange-300 dark:hover:bg-orange-900/20"
              >
                {isRefunding ? (
                  <>
                    <RefreshCw className="h-3 w-3 mr-1.5 animate-spin" />
                    {t('refundProcessing')}
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-3 w-3 mr-1.5" />
                    {t('refund')}
                  </>
                )}
              </Button>
            )}
          </div>

          {/* Payment Details Card */}
          <PaymentDetailsCard order={order} canEdit={canManageLineItems} />

          {/* Notes */}
          {order.notes && (
            <div>
              <p className="text-sm font-medium text-gray-500 dark:text-muted-foreground uppercase tracking-wider mb-2">{t('notes')}</p>
              <p className="text-sm bg-yellow-50 dark:bg-yellow-900/20 p-3 rounded-lg text-gray-700 dark:text-foreground whitespace-pre-wrap">
                {order.notes}
              </p>
            </div>
          )}
        </div>

        {/* RIGHT PANEL — Order Items & Timeline */}
        <div className="lg:flex-1 lg:min-w-0 space-y-4 ">
          {/* Order Items */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-gray-500 dark:text-muted-foreground uppercase tracking-wider">{t('orderItems')}</p>
              <span className="text-sm text-gray-500 dark:text-muted-foreground">{itemCount} {itemCount === 1 ? t('itemSingular') : t('itemPlural')}</span>
            </div>
            {!canManageLineItems && hasOrdersPermission && (
              <p className="text-sm text-gray-600 dark:text-muted-foreground">
                {t('editPermissionHint')}
              </p>
            )}
              <div className={`space-y-3 ${!isItemsExpanded ? 'max-h-[400px]' : ''} overflow-y-auto`}>
                {standaloneItems.length > 0 && (
                  <div className="space-y-3">
                    {standaloneItems.map((item) => {
                      const itemId = String(item._id);
                      const isItemBusy = !!itemQuantityBusy[itemId];
                      return (
                    <div key={item._id} className="rounded-lg border border-gray-200 dark:border-[var(--color-border)] p-4 space-y-2">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-base font-semibold text-gray-900 dark:text-foreground">
                              {item.menu_item?.name || t('defaultItem')}
                            </span>
                            {!canEditLineItems ? (
                              <Badge variant="outline" className="font-normal">
                                x{item.quantity}
                              </Badge>
                            ) : (
                              <div className="inline-flex items-center gap-1 rounded-md border border-gray-200 dark:border-[var(--color-border)] px-1 py-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7"
                                  disabled={isItemBusy || isUpdating || isCancelling || roleLoading}
                                  onClick={() => void handleDecreaseItemQuantity(itemId)}
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </Button>
                                <span className="w-8 text-center text-sm font-semibold text-gray-900 dark:text-foreground">
                                  {item.quantity}
                                </span>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7"
                                  disabled={isItemBusy || isUpdating || isCancelling || roleLoading}
                                  onClick={() =>
                                    void handleIncreaseItemQuantity(itemId, item.quantity)
                                  }
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            )}
                            {(() => {
                              const pq = item.paid_quantity ?? 0;
                              if (item.payment_status === 'paid' || pq >= item.quantity) {
                                return (
                                  <Badge className="bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300 text-xs">
                                    {t('paid')}
                                  </Badge>
                                );
                              }
                              if (pq > 0 && pq < item.quantity) {
                                return (
                                  <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 text-xs">
                                    {t('partial', { paid: pq, total: item.quantity })}
                                  </Badge>
                                );
                              }
                              return null;
                            })()}
                          </div>
                          {item.special_instructions && (
                            <p className="text-sm text-gray-600 dark:text-muted-foreground mt-1">
                              {item.special_instructions}
                            </p>
                          )}
                          {item.order_item_options &&
                            item.order_item_options.length > 0 && (
                              <div className="mt-2 space-y-1">
                                {item.order_item_options.map((opt) => (
                                  <div
                                    key={opt._id}
                                    className="text-sm text-gray-600 dark:text-muted-foreground"
                                  >
                                    + {opt.option?.name}
                                    {opt.price_adjustment > 0 &&
                                      ` (+${formatCurrency(opt.price_adjustment)})`}
                                  </div>
                                ))}
                              </div>
                            )}
                        </div>
                        <div className="text-right">
                          {(() => {
                            const pq = item.paid_quantity ?? 0;
                            const isPartial = pq > 0 && pq < item.quantity && item.payment_status !== 'paid';
                            if (isPartial) {
                              const remaining = (item.quantity - pq) * item.unit_price;
                              return (
                                <>
                                  <p className="text-base font-semibold text-amber-700 dark:text-amber-300">
                                    {formatCurrency(remaining)}
                                  </p>
                                  <p className="text-sm text-gray-400 dark:text-muted-foreground line-through">
                                    {formatCurrency(item.total_price)}
                                  </p>
                                </>
                              );
                            }
                            return (
                              <>
                                <p className="text-base font-semibold text-gray-900 dark:text-foreground">
                                  {formatCurrency(item.total_price)}
                                </p>
                                <p className="text-sm text-gray-500 dark:text-muted-foreground">
                                  {t('perUnit', { price: formatCurrency(item.unit_price) })}
                                </p>
                              </>
                            );
                          })()}
                        </div>
                      </div>
                    </div>
                  )})}
                </div>
              )}

              {order.order_structured_menus &&
                order.order_structured_menus.length > 0 && (
                  <div className="space-y-3">
                    {order.order_structured_menus.map((menu: OrderStructuredMenu) => {
                      const menuId = String(menu._id);
                      const isMenuBusy = !!structuredMenuQuantityBusy[menuId];
                      return (
                      <div
                        key={menu._id}
                        className="rounded-lg border border-gray-200 dark:border-[var(--color-border)] p-4 space-y-2 bg-muted/30"
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-base font-semibold text-gray-900 dark:text-foreground">
                                {menu.structured_menu?.name || t('defaultMenu')}
                              </span>
                              {!canEditLineItems ? (
                                <Badge variant="secondary" className="font-normal">
                                  x{menu.quantity}
                                </Badge>
                              ) : (
                                <div className="inline-flex items-center gap-1 rounded-md border border-gray-200 dark:border-[var(--color-border)] bg-background px-1 py-1">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7"
                                    disabled={isMenuBusy || isUpdating || isCancelling || roleLoading}
                                    onClick={() =>
                                      void handleDecreaseStructuredMenuQuantity(
                                        menuId,
                                        menu.quantity
                                      )
                                    }
                                  >
                                    <Minus className="h-3.5 w-3.5" />
                                  </Button>
                                  <span className="w-8 text-center text-sm font-semibold text-gray-900 dark:text-foreground">
                                    {menu.quantity}
                                  </span>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7"
                                    disabled={isMenuBusy || isUpdating || isCancelling || roleLoading}
                                    onClick={() =>
                                      void handleIncreaseStructuredMenuQuantity(
                                        menuId,
                                        menu.quantity
                                      )
                                    }
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              )}
                            </div>
                            {menu.special_instructions && (
                              <p className="text-sm text-gray-600 dark:text-muted-foreground mt-1">
                                {menu.special_instructions}
                              </p>
                            )}
                          </div>
                          <div className="text-right">
                            <p className="text-base font-semibold text-gray-900 dark:text-foreground">
                              {formatCurrency(menuTotal(menu))}
                            </p>
                          </div>
                        </div>
                        <ul className="space-y-0.5 text-sm text-gray-600 dark:text-muted-foreground">
                          {(menu.order_structured_menu_selections ?? []).map(
                            ({ _id, course, order_item: dish }) =>
                              dish && (
                                <li key={_id}>
                                  {course?.name && <span className="font-medium">{course.name}: </span>}
                                  {dish.menu_item?.name}
                                  {dish.order_item_options && dish.order_item_options.length > 0 &&
                                    ` (${dish.order_item_options.map((o) => o.option?.name).join(', ')})`}
                                  {dish.total_price !== 0 && ` +${formatCurrency(dish.total_price)}`}
                                </li>
                              )
                          )}
                        </ul>
                      </div>
                    )})}
                  </div>
                )}

                {!order.order_items?.length &&
                  !order.order_structured_menus?.length && (
                    <p className="text-center text-muted-foreground py-8">
                      {t('noItems')}
                    </p>
                  )}
              </div>

              {/* See More / See Less Button */}
              {itemCount > 3 && (
                <div className="pt-3 border-t border-gray-200 dark:border-[var(--color-border)]">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsItemsExpanded(!isItemsExpanded)}
                    className="w-full"
                  >
                    {isItemsExpanded ? (
                      <>
                        {t('showLess')}
                        <ChevronUp className="ml-2 h-4 w-4" />
                      </>
                    ) : (
                      <>
                        {t('showMore', { count: itemCount })}
                        <ChevronDown className="ml-2 h-4 w-4" />
                      </>
                    )}
                  </Button>
                </div>
              )}
          </div>

          {/* Timeline */}
          <div className="pt-4">
            <OrderTimeline orderId={orderId} />
          </div>
        </div>
      </div>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={showDeleteDialog}
        onOpenChange={setShowDeleteDialog}
        onConfirm={handleDelete}
        title={t('deleteDialog.title')}
        description={t('deleteDialog.description')}
        confirmText={t('deleteDialog.confirm')}
        cancelText={t('deleteDialog.cancel')}
      />

      {/* Cancel Confirmation Dialog */}
      <ConfirmDialog
        open={showCancelDialog}
        onOpenChange={setShowCancelDialog}
        onConfirm={handleCancel}
        title={t('cancelDialog.title')}
        description={
          order.payment_status === 'paid'
            ? t('cancelDialog.descriptionWithRefund', { code: order.code ?? '' })
            : t('cancelDialog.description', { code: order.code ?? '' })
        }
        confirmText={t('cancelDialog.confirm')}
        cancelText={t('cancelDialog.cancel')}
        variant="destructive"
      />

      {/* Refund Confirmation Dialog */}
      <ConfirmDialog
        open={showRefundDialog}
        onOpenChange={setShowRefundDialog}
        onConfirm={handleRefund}
        title={t('refundDialog.title')}
        description={
          isStripePayment
            ? t('refundDialog.descriptionStripe', { code: order.code ?? '' })
            : t('refundDialog.description', { code: order.code ?? '' })
        }
        confirmText={t('refundDialog.confirm')}
        cancelText={t('refundDialog.cancel')}
        variant="destructive"
      />

      {/* Add Customer Data to Invoice Dialog */}
      {invoiceForCustomerData && (
        <AddCustomerDataDialog
          open={showAddCustomerDataDialog}
          onOpenChange={setShowAddCustomerDataDialog}
          invoiceId={invoiceForCustomerData._id}
          invoiceNumber={invoiceForCustomerData.invoice_number}
        />
      )}
    </div>
  );
}

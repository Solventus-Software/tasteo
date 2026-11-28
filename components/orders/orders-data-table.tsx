'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import { useLocale, useTranslations } from 'next-intl';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Eye,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useCancelOrder } from '@/lib/hooks/use-orders';
import { formatCurrency } from '@/lib/utils/currency';
import { dateFnsLocale } from '@/lib/utils/date-fns-locale';

type Order = {
  id?: string;
  _id?: string;
  code?: string;
  customer_name?: string | null;
  customer_phone?: string | null;
  created_at: string | number;
  status: 'pending' | 'accepted' | 'preparing' | 'ready' | 'delivered' | 'cancelled' | 'completed';
  payment_status: 'pending' | 'paid' | 'refunded' | 'cancelled';
  payment_method?: 'cash' | 'card' | 'digital' | null;
  cash_amount?: number | null;
  card_amount?: number | null;
  order_type: 'dine_in' | 'takeaway' | 'delivery';
  total_amount: number;
  discount_amount?: number;
  table_session_id?: string | null;
  table?: {
    _id?: string;
    table_number?: string;
  } | null;
  order_items?: Array<{
    id?: string;
    _id?: string;
    unit_price?: number;
    quantity?: number;
    paid_quantity?: number;
    order_item_options?: Array<{ price_adjustment: number; quantity?: number }>;
  }>;
  order_structured_menus?: Array<{ id?: string; _id?: string }>;
};

// Helper to get order ID (supports both id and _id)
const getOrderId = (order: Order): string => order._id || order.id || '';

type SortColumn = 'created_at' | 'total_amount' | 'customer_name';
type OrdersViewMode = 'orders' | 'unified_accounts';

type OrdersDataTableProps = {
  orders: Order[];
  isLoading: boolean;
  sortBy: SortColumn;
  sortDirection: 'asc' | 'desc';
  onSort: (column: SortColumn) => void;
  viewMode?: OrdersViewMode;
};

const getStatusColor = (status: Order['status']) => {
  switch (status) {
    case "pending":
      return "bg-yellow-100 text-yellow-800 hover:bg-yellow-100";
    case "accepted":
      return "bg-indigo-100 text-indigo-800 hover:bg-indigo-100";
    case "preparing":
      return "bg-tasteo-primary text-tasteo-white hover:bg-tasteo-primary";
    case "ready":
      return "bg-tasteo-secondary text-tasteo-white hover:bg-tasteo-secondary";
    case "delivered":
      return "bg-tasteo-accent text-tasteo-white hover:bg-tasteo-accent";
    case "completed":
      return "bg-green-100 text-green-800 hover:bg-green-100";
    case "cancelled":
      return "bg-red-100 text-red-800 hover:bg-red-100";
    default:
      return "bg-gray-100 text-gray-800 hover:bg-gray-100";
  }
};

const isOrderSplitPayment = (order: Order) =>
  (order.cash_amount ?? 0) > 0 && (order.card_amount ?? 0) > 0;

const getPaymentMethodBadgeClass = (paymentMethod?: Order['payment_method']) => {
  switch (paymentMethod) {
    case 'card':
      return 'bg-blue-100 text-blue-800 border-blue-300 hover:bg-blue-100';
    case 'cash':
      return 'bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-100';
    case 'digital':
      return 'bg-violet-100 text-violet-800 border-violet-300 hover:bg-violet-100';
    default:
      return 'bg-gray-100 text-gray-700 border-gray-300 hover:bg-gray-100';
  }
};

const getOrderPaymentMethodKey = (order: Order) =>
  isOrderSplitPayment(order) ? 'split' : order.payment_method || 'none';

const getOrderPaymentMethodBadgeClass = (order: Order) => {
  if (isOrderSplitPayment(order)) {
    return 'bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-100';
  }
  return getPaymentMethodBadgeClass(order.payment_method);
};

// unit_price already includes option adjustments (per schema)
function getOrderPaidAmount(order: Order): number {
  if (order.payment_status === 'paid') return order.total_amount;
  const items = order.order_items || [];
  return items.reduce((s, item) => {
    const pq = item.paid_quantity ?? 0;
    if (pq <= 0 || !item.unit_price) return s;
    return s + pq * item.unit_price;
  }, 0);
}

function hasPartialPayments(order: Order): boolean {
  const paidAmt = getOrderPaidAmount(order);
  return paidAmt > 0 && order.payment_status !== 'paid';
}

function getOrderCreatedAtTimestamp(order: Order): number {
  return typeof order.created_at === 'number'
    ? order.created_at
    : new Date(order.created_at).getTime();
}

function getOrderEffectiveTotal(order: Order): number {
  return Math.max(0, order.total_amount - (order.discount_amount ?? 0));
}

function getOrderRemainingAmount(order: Order): number {
  return Math.max(0, getOrderEffectiveTotal(order) - getOrderPaidAmount(order));
}

type UnifiedAccountGroup = {
  sessionId: string;
  orders: Order[];
  tableNumbers: Set<string>;
  latestCreatedAt: number;
  totalAmount: number;
  totalRemaining: number;
};

function SortButton({ column, label, sortBy, sortDirection, onSort }: { column: SortColumn; label: string; sortBy: SortColumn; sortDirection: 'asc' | 'desc'; onSort: (column: SortColumn) => void }) {
  const isActive = sortBy === column;
  return (
    <Button
      variant="ghost"
      onClick={() => onSort(column)}
      className="h-8 px-2 hover:bg-muted"
    >
      {label}
      {isActive ? (
        sortDirection === 'asc' ? (
          <ArrowUp className="ml-2 h-4 w-4" />
        ) : (
          <ArrowDown className="ml-2 h-4 w-4" />
        )
      ) : (
        <ArrowUpDown className="ml-2 h-4 w-4 opacity-50" />
      )}
    </Button>
  );
}

export function OrdersDataTable({
  orders,
  isLoading,
  sortBy,
  sortDirection,
  onSort,
  viewMode = 'orders',
}: OrdersDataTableProps) {
  const t = useTranslations('orders');
  const tColumn = useTranslations('orders.table.columns');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const dateOptions = { locale: dateFnsLocale(locale) };
  const router = useRouter();
  const cancelOrder = useCancelOrder();
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [orderToCancel, setOrderToCancel] = useState<Order | null>(null);
  const [expandedSessionIds, setExpandedSessionIds] = useState<Set<string>>(new Set());
  const isUnifiedView = viewMode === 'unified_accounts';

  const unifiedAccounts = useMemo(() => {
    const groupsBySessionId = new Map<string, UnifiedAccountGroup>();

    for (const order of orders) {
      const rawSessionId = order.table_session_id;
      if (!rawSessionId) continue;
      const sessionId = String(rawSessionId);

      const createdAt = getOrderCreatedAtTimestamp(order);
      const effectiveTotal = getOrderEffectiveTotal(order);
      const remaining = getOrderRemainingAmount(order);
      const tableNumber = order.table?.table_number ? String(order.table.table_number) : undefined;

      const existingGroup = groupsBySessionId.get(sessionId);
      if (existingGroup) {
        existingGroup.orders.push(order);
        existingGroup.latestCreatedAt = Math.max(existingGroup.latestCreatedAt, createdAt);
        existingGroup.totalAmount += effectiveTotal;
        existingGroup.totalRemaining += remaining;
        if (tableNumber) {
          existingGroup.tableNumbers.add(tableNumber);
        }
        continue;
      }

      groupsBySessionId.set(sessionId, {
        sessionId,
        orders: [order],
        tableNumbers: new Set(tableNumber ? [tableNumber] : []),
        latestCreatedAt: createdAt,
        totalAmount: effectiveTotal,
        totalRemaining: remaining,
      });
    }

    const result = Array.from(groupsBySessionId.values());
    result.sort((a, b) => b.latestCreatedAt - a.latestCreatedAt);
    for (const group of result) {
      group.orders.sort((a, b) => getOrderCreatedAtTimestamp(b) - getOrderCreatedAtTimestamp(a));
    }
    return result;
  }, [orders]);

  useEffect(() => {
    setExpandedSessionIds((prev) => {
      if (prev.size === 0) return prev;
      const validSessionIds = new Set(unifiedAccounts.map((group) => group.sessionId));
      const next = new Set<string>();
      let changed = false;

      for (const sessionId of prev) {
        if (validSessionIds.has(sessionId)) {
          next.add(sessionId);
        } else {
          changed = true;
        }
      }

      if (!changed && next.size === prev.size) return prev;
      return next;
    });
  }, [unifiedAccounts]);

  const handleRowClick = (orderId: string) => {
    router.push(`/dashboard/orders/${orderId}`);
  };

  const handleCancelClick = (e: React.MouseEvent, order: Order) => {
    e.stopPropagation();
    setOrderToCancel(order);
    setCancelDialogOpen(true);
  };

  const handleConfirmCancel = async () => {
    if (!orderToCancel) return;

    try {
      await cancelOrder.mutateAsync({ id: getOrderId(orderToCancel) });
      setCancelDialogOpen(false);
      setOrderToCancel(null);
    } catch {
      // Error is handled by the hook
    }
  };

  const canCancelOrder = (order: Order) => {
    return order.status !== 'completed' && order.status !== 'cancelled';
  };

  const toggleSessionExpanded = useCallback((sessionId: string) => {
    setExpandedSessionIds((prev) => {
      const next = new Set(prev);
      if (next.has(sessionId)) {
        next.delete(sessionId);
      } else {
        next.add(sessionId);
      }
      return next;
    });
  }, []);

  const renderPaymentBadge = (order: Order) => {
    if (hasPartialPayments(order)) {
      return (
        <Badge
          variant="outline"
          className="bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-100"
        >
          {t('paymentStatuses.partial')}
        </Badge>
      );
    }

    return (
      <Badge
        variant={order.payment_status === 'paid' ? 'default' : 'outline'}
        className={
          order.payment_status === 'paid'
            ? 'bg-green-500 hover:bg-green-600'
            : ''
        }
      >
        {t(`paymentStatuses.${order.payment_status}`)}
      </Badge>
    );
  };

  const renderOrderTotal = (order: Order) => {
    const discount = order.discount_amount ?? 0;
    const effectiveTotal = getOrderEffectiveTotal(order);
    if (hasPartialPayments(order)) {
      const remaining = getOrderRemainingAmount(order);
      return (
        <div>
          <span>{formatCurrency(remaining)}</span>
          <span className="text-xs text-muted-foreground ml-1 line-through">
            {formatCurrency(effectiveTotal)}
          </span>
        </div>
      );
    }
    if (discount > 0) {
      return (
        <div>
          <span>{formatCurrency(effectiveTotal)}</span>
          <span className="text-xs text-muted-foreground ml-1 line-through">
            {formatCurrency(order.total_amount)}
          </span>
        </div>
      );
    }
    return formatCurrency(order.total_amount);
  };

  const renderLoadingTable = (colspan: number, headers: string[]) => (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            {headers.map((header) => (
              <TableHead key={header}>{header}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {[...Array(5)].map((_, i) => (
            <TableRow key={i}>
              <TableCell colSpan={colspan} className="h-16 text-center text-muted-foreground">
                {tCommon('loading.loading')}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );

  if (isLoading) {
    if (isUnifiedView) {
      return renderLoadingTable(6, [
        tColumn('unifiedAccount'),
        tColumn('orders'),
        tColumn('lastOrder'),
        tColumn('total'),
        tColumn('pending'),
        tColumn('paymentStatus'),
      ]);
    }
    return renderLoadingTable(8, [
      tColumn('order'),
      tColumn('customer'),
      tColumn('date'),
      tColumn('total'),
      tColumn('status'),
      tColumn('paymentStatus'),
      tColumn('paymentType'),
      tColumn('actions'),
    ]);
  }

  if (!isUnifiedView && orders.length === 0) {
    return (
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{tColumn('order')}</TableHead>
              <TableHead>{tColumn('customer')}</TableHead>
              <TableHead>{tColumn('date')}</TableHead>
              <TableHead>{tColumn('total')}</TableHead>
              <TableHead>{tColumn('status')}</TableHead>
              <TableHead>{tColumn('paymentStatus')}</TableHead>
              <TableHead>{tColumn('paymentType')}</TableHead>
              <TableHead className="text-right">{tColumn('actions')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                {t('table.empty')}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    );
  }

  if (isUnifiedView && unifiedAccounts.length === 0) {
    return (
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{tColumn('unifiedAccount')}</TableHead>
              <TableHead>{tColumn('orders')}</TableHead>
              <TableHead>{tColumn('lastOrder')}</TableHead>
              <TableHead>{tColumn('total')}</TableHead>
              <TableHead>{tColumn('pending')}</TableHead>
              <TableHead>{tColumn('paymentStatus')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                {t('table.emptyUnified')}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    );
  }

  return (
    <div className="rounded-md border">
      <Table>
        {isUnifiedView ? (
          <>
            <TableHeader>
              <TableRow>
                <TableHead>{tColumn('unifiedAccount')}</TableHead>
                <TableHead>{tColumn('orders')}</TableHead>
                <TableHead>{tColumn('lastOrder')}</TableHead>
                <TableHead>{tColumn('total')}</TableHead>
                <TableHead>{tColumn('pending')}</TableHead>
                <TableHead>{tColumn('paymentStatus')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {unifiedAccounts.map((account) => {
                const isExpanded = expandedSessionIds.has(account.sessionId);
                const tableNumbers = Array.from(account.tableNumbers).sort((a, b) =>
                  a.localeCompare(b, locale, { numeric: true, sensitivity: 'base' })
                );
                const tableLabel =
                  tableNumbers.length === 0
                    ? t('table.noTable')
                    : t('table.tables', {
                        count: tableNumbers.length,
                        numbers: tableNumbers.join(', '),
                      });
                const sessionShortId = account.sessionId.slice(-6).toUpperCase();
                const total = Math.max(0, account.totalAmount);
                const pending = Math.max(0, account.totalRemaining);
                const isPaid = pending <= 0;
                const isPartial = !isPaid && pending < total;

                return [
                  (
                    <TableRow
                      key={account.sessionId}
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() => toggleSessionExpanded(account.sessionId)}
                    >
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          )}
                          <div className="flex flex-col">
                            <span className="font-medium">{tableLabel}</span>
                            <span className="text-xs text-muted-foreground">
                              {t('table.session', { id: sessionShortId })}
                            </span>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>{account.orders.length}</TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <span>
                            {format(new Date(account.latestCreatedAt), 'dd/MM/yyyy', dateOptions)}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {format(new Date(account.latestCreatedAt), 'HH:mm', dateOptions)}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>{formatCurrency(total)}</TableCell>
                      <TableCell>{formatCurrency(pending)}</TableCell>
                      <TableCell>
                        {isPaid ? (
                          <Badge className="bg-green-500 hover:bg-green-600">{t('paymentStatuses.paid')}</Badge>
                        ) : isPartial ? (
                          <Badge
                            variant="outline"
                            className="bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-100"
                          >
                            {t('paymentStatuses.partial')}
                          </Badge>
                        ) : (
                          <Badge variant="outline">{t('paymentStatuses.pending')}</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ),
                  isExpanded ? (
                    <TableRow key={`${account.sessionId}-expanded`}>
                      <TableCell colSpan={6} className="bg-muted/20">
                        <div className="space-y-2 py-1">
                          {account.orders.map((order) => {
                            const orderId = getOrderId(order);
                            return (
                              <div
                                key={orderId}
                                className="rounded-md border bg-background p-3 hover:bg-muted/30 cursor-pointer"
                                onClick={() => handleRowClick(orderId)}
                              >
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                  <div className="flex flex-col gap-1">
                                    <div className="flex items-center gap-2">
                                      <span className="font-semibold">{t('detail.orderTitle', { code: order.code ?? '' })}</span>
                                      <Badge className={getStatusColor(order.status)}>
                                        {t(`detail.statuses.${order.status}`)}
                                      </Badge>
                                      {renderPaymentBadge(order)}
                                    </div>
                                    <div className="text-sm text-muted-foreground">
                                      {order.customer_name || t('table.noName')} ·{' '}
                                      {format(new Date(order.created_at), 'dd/MM/yyyy HH:mm', dateOptions)}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <div className="mr-2 grid w-[220px] grid-cols-[1fr_auto_1fr] items-center tabular-nums">
                                      <div className="pr-5 text-right">
                                        <div className="text-xs text-muted-foreground">{tColumn('total')}</div>
                                        <div className="font-medium">
                                          {formatCurrency(getOrderEffectiveTotal(order))}
                                        </div>
                                      </div>
                                      <div className="h-8 w-px bg-border" />
                                      <div className="pl-3 text-right">
                                        <div className="text-xs text-muted-foreground">{tColumn('pending')}</div>
                                        <div className="font-semibold">
                                          {formatCurrency(getOrderRemainingAmount(order))}
                                        </div>
                                      </div>
                                    </div>
                                    <div className="flex w-[72px] items-center justify-end gap-1">
                                      {canCancelOrder(order) ? (
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          onClick={(e) => handleCancelClick(e, order)}
                                          disabled={cancelOrder.isPending}
                                          className="h-8 w-8 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                                        >
                                          <X className="h-4 w-4" />
                                        </Button>
                                      ) : (
                                        <span className="h-8 w-8" aria-hidden />
                                      )}
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleRowClick(orderId);
                                        }}
                                        className="h-8 w-8 p-0"
                                      >
                                        <Eye className="h-4 w-4" />
                                      </Button>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : null,
                ];
              })}
            </TableBody>
          </>
        ) : (
          <>
            <TableHeader>
              <TableRow>
                <TableHead>{tColumn('order')}</TableHead>
                <TableHead>
                  <SortButton column="customer_name" label={tColumn('customer')} sortBy={sortBy} sortDirection={sortDirection} onSort={onSort} />
                </TableHead>
                <TableHead>
                  <SortButton column="created_at" label={tColumn('date')} sortBy={sortBy} sortDirection={sortDirection} onSort={onSort} />
                </TableHead>
                <TableHead>
                  <SortButton column="total_amount" label={tColumn('total')} sortBy={sortBy} sortDirection={sortDirection} onSort={onSort} />
                </TableHead>
                <TableHead>{tColumn('status')}</TableHead>
                <TableHead>{tColumn('paymentStatus')}</TableHead>
                <TableHead>{tColumn('paymentType')}</TableHead>
                <TableHead className="text-right">{tColumn('actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((order) => {
                return (
                  <TableRow
                    key={getOrderId(order)}
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => handleRowClick(getOrderId(order))}
                  >
                    <TableCell className="font-medium">
                      #{order.code}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-medium">
                          {order.customer_name || t('table.noName')}
                        </span>
                        {order.customer_phone && (
                          <span className="text-xs text-muted-foreground">
                            {order.customer_phone}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span>
                          {format(new Date(order.created_at), 'dd/MM/yyyy', dateOptions)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {format(new Date(order.created_at), 'HH:mm', dateOptions)}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>{renderOrderTotal(order)}</TableCell>
                    <TableCell>
                      <Badge className={getStatusColor(order.status)}>
                        {t(`detail.statuses.${order.status}`)}
                      </Badge>
                    </TableCell>
                    <TableCell>{renderPaymentBadge(order)}</TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={`font-normal whitespace-nowrap ${getOrderPaymentMethodBadgeClass(order)}`}
                      >
                        {t(`paymentMethods.${getOrderPaymentMethodKey(order)}`)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        {canCancelOrder(order) && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => handleCancelClick(e, order)}
                            disabled={cancelOrder.isPending}
                            className="text-destructive hover:text-destructive hover:bg-destructive/10"
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRowClick(getOrderId(order));
                          }}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </>
        )}
      </Table>

      <ConfirmDialog
        open={cancelDialogOpen}
        onOpenChange={setCancelDialogOpen}
        onConfirm={handleConfirmCancel}
        title={t('detail.cancelDialog.title')}
        description={
          orderToCancel?.payment_status === 'paid'
            ? t('detail.cancelDialog.descriptionWithRefund', { code: orderToCancel.code ?? '' })
            : t('detail.cancelDialog.description', { code: orderToCancel?.code ?? '' })
        }
        confirmText={t('detail.cancelDialog.confirm')}
        cancelText={t('detail.cancelDialog.cancel')}
        variant="destructive"
      />
    </div>
  );
}

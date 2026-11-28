'use client';

import { useState, useCallback, useMemo } from 'react';
import { OrdersDataTable } from '@/components/orders/orders-data-table';
import { OrdersFilters } from '@/components/orders/orders-filters';
import { OrdersPagination } from '@/components/orders/orders-pagination';
import { useOrdersConvex } from '@/lib/hooks/use-orders';
import { useRestaurantStore } from '@/lib/store/restaurant-store';
import { startOfDay, subDays, endOfDay } from 'date-fns';
import { useTranslations } from 'next-intl';
import { type DateRangeSelection } from '@/components/dashboard/date-range-selector';
import { Button } from '@/components/ui/button';

const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

type DateRangeOption = 'today' | 'yesterday' | 'last7days' | 'last30days';
type OrdersListMode = 'orders' | 'unified_accounts';

export default function OrdersPage() {
  const { selectedRestaurant } = useRestaurantStore();
  const t = useTranslations();

  // Filter state
  const [customerSearch, setCustomerSearch] = useState('');
  const [paymentType, setPaymentType] = useState<'cash' | 'card' | undefined>();
  const [paymentStatus, setPaymentStatus] = useState<'pending' | 'paid' | 'refunded' | 'cancelled' | undefined>();
  const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery' | undefined>();
  const [dateRange, setDateRange] = useState<DateRangeOption | undefined>();
  const [customDateRange, setCustomDateRange] = useState<DateRangeSelection | undefined>();
  const [listMode, setListMode] = useState<OrdersListMode>('orders');

  // Sorting state
  const [sortBy, setSortBy] = useState<'created_at' | 'total_amount' | 'customer_name'>('created_at');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZE_OPTIONS)[number]>(50);

  // Calculate date range (Convex uses timestamps, not ISO strings)
  const { startTimestamp, endTimestamp } = useMemo(() => {
    if (customDateRange) {
      return {
        startTimestamp: customDateRange.startDate.getTime(),
        endTimestamp: customDateRange.endDate.getTime(),
      };
    }

    if (!dateRange) return { startTimestamp: undefined, endTimestamp: undefined };

    const now = new Date();
    let start: Date;
    let end: Date = endOfDay(now);

    switch (dateRange) {
      case 'today':
        start = startOfDay(now);
        break;
      case 'yesterday':
        start = startOfDay(subDays(now, 1));
        end = endOfDay(subDays(now, 1));
        break;
      case 'last7days':
        start = startOfDay(subDays(now, 7));
        break;
      case 'last30days':
        start = startOfDay(subDays(now, 30));
        break;
      default:
        return { startTimestamp: undefined, endTimestamp: undefined };
    }

    return {
      startTimestamp: start.getTime(),
      endTimestamp: end.getTime(),
    };
  }, [dateRange, customDateRange]);

  // Calculate skip value based on current page
  const skip = (currentPage - 1) * pageSize;

  // Fetch orders using Convex
  const { orders: rawOrders, pagination, isLoading } = useOrdersConvex(
    selectedRestaurant?._id || '',
    {
      customerSearch: customerSearch || undefined,
      paymentMethod: paymentType,
      paymentStatus,
      orderType,
      startDate: startTimestamp,
      endDate: endTimestamp,
      limit: pageSize,
      skip,
    }
  );

  // Apply client-side sorting (Convex returns by created_at desc by default)
  const orders = useMemo(() => {
    const sorted = [...rawOrders];
    sorted.sort((a, b) => {
      let aVal: string | number;
      let bVal: string | number;

      switch (sortBy) {
        case 'customer_name':
          aVal = (a.customer_name || '').toLowerCase();
          bVal = (b.customer_name || '').toLowerCase();
          break;
        case 'total_amount':
          aVal = a.total_amount ?? 0;
          bVal = b.total_amount ?? 0;
          break;
        case 'created_at':
        default:
          aVal = typeof a.created_at === 'number' ? a.created_at : new Date(a.created_at).getTime();
          bVal = typeof b.created_at === 'number' ? b.created_at : new Date(b.created_at).getTime();
          break;
      }

      if (aVal < bVal) return sortDirection === 'asc' ? -1 : 1;
      if (aVal > bVal) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
    return sorted;
  }, [rawOrders, sortBy, sortDirection]);

  // Handlers
  const handleSort = useCallback((column: typeof sortBy) => {
    if (sortBy === column) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(column);
      setSortDirection('desc');
    }
  }, [sortBy]);

  const handlePageChange = useCallback((page: number) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleClearFilters = useCallback(() => {
    setCustomerSearch('');
    setPaymentType(undefined);
    setPaymentStatus(undefined);
    setOrderType(undefined);
    setDateRange(undefined);
    setCustomDateRange(undefined);
    setCurrentPage(1);
  }, []);

  const handleDateRangeChange = useCallback((value?: DateRangeOption) => {
    setDateRange(value);
    setCustomDateRange(undefined);
  }, []);

  const handleCustomDateRangeChange = useCallback((value: DateRangeSelection) => {
    setCustomDateRange(value);
    setDateRange(undefined);
  }, []);

  const handlePageSizeChange = useCallback((newPageSize: number) => {
    if (PAGE_SIZE_OPTIONS.includes(newPageSize as (typeof PAGE_SIZE_OPTIONS)[number])) {
      setPageSize(newPageSize as (typeof PAGE_SIZE_OPTIONS)[number]);
      setCurrentPage(1);
    }
  }, []);

  // Reset to page 1 when filters change
  const filterKey = `${customerSearch}|${paymentType}|${paymentStatus}|${orderType}|${dateRange}|${customDateRange?.startDate?.getTime()}|${customDateRange?.endDate?.getTime()}`;
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey);
  if (filterKey !== prevFilterKey) {
    setPrevFilterKey(filterKey);
    setCurrentPage(1);
  }

  if (!selectedRestaurant) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <p className="text-muted-foreground">
            {t('orders.noRestaurant')}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            {t('orders.pageTitle')}
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            {t('orders.pageDescription')}
          </p>
        </div>
      </div>

      {/* Filters */}
      <OrdersFilters
        customerSearch={customerSearch}
        paymentType={paymentType}
        paymentStatus={paymentStatus}
        orderType={orderType}
        dateRange={dateRange}
        customDateRange={customDateRange}
        onCustomerSearchChange={setCustomerSearch}
        onPaymentTypeChange={setPaymentType}
        onPaymentStatusChange={setPaymentStatus}
        onOrderTypeChange={setOrderType}
        onDateRangeChange={handleDateRangeChange}
        onCustomDateRangeChange={handleCustomDateRangeChange}
        onClearFilters={handleClearFilters}
      />

      {/* Orders Table */}
      <div className="flex items-center justify-between gap-3">
        <div className="text-sm text-muted-foreground">
          {t('orders.view.label')}
        </div>
        <div className="inline-flex items-center rounded-lg border border-gray-200 dark:border-gray-800 p-1">
          <Button
            type="button"
            variant={listMode === 'orders' ? 'default' : 'ghost'}
            size="sm"
            className="h-8"
            onClick={() => setListMode('orders')}
          >
            {t('orders.view.orders')}
          </Button>
          <Button
            type="button"
            variant={listMode === 'unified_accounts' ? 'default' : 'ghost'}
            size="sm"
            className="h-8"
            onClick={() => setListMode('unified_accounts')}
          >
            {t('orders.view.unifiedAccounts')}
          </Button>
        </div>
      </div>

      <OrdersDataTable
        orders={orders}
        isLoading={isLoading}
        sortBy={sortBy}
        sortDirection={sortDirection}
        onSort={handleSort}
        viewMode={listMode}
      />

      {/* Pagination */}
      {pagination && pagination.totalCount > 0 && (
        <OrdersPagination
          currentPage={currentPage}
          totalPages={Math.ceil(pagination.totalCount / pageSize)}
          totalCount={pagination.totalCount}
          pageSize={pageSize}
          pageSizeOptions={PAGE_SIZE_OPTIONS}
          onPageChange={handlePageChange}
          onPageSizeChange={handlePageSizeChange}
        />
      )}
    </div>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Search, X, Calendar, Filter } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import {
  DateRangeSelector,
  type DateRangeSelection,
} from '@/components/dashboard/date-range-selector';

type DateRangeOption = 'today' | 'yesterday' | 'last7days' | 'last30days';
type PaymentType = 'cash' | 'card';

type OrdersFiltersProps = {
  customerSearch: string;
  paymentType?: PaymentType;
  paymentStatus?: 'pending' | 'paid' | 'refunded' | 'cancelled';
  orderType?: 'dine_in' | 'takeaway' | 'delivery';
  dateRange?: DateRangeOption;
  customDateRange?: DateRangeSelection;
  onCustomerSearchChange: (value: string) => void;
  onPaymentTypeChange: (value?: PaymentType) => void;
  onPaymentStatusChange: (value?: 'pending' | 'paid' | 'refunded' | 'cancelled') => void;
  onOrderTypeChange: (value?: 'dine_in' | 'takeaway' | 'delivery') => void;
  onDateRangeChange: (value?: DateRangeOption) => void;
  onCustomDateRangeChange: (value: DateRangeSelection) => void;
  onClearFilters: () => void;
};

export function OrdersFilters({
  customerSearch,
  paymentType,
  paymentStatus,
  orderType,
  dateRange,
  customDateRange,
  onCustomerSearchChange,
  onPaymentTypeChange,
  onPaymentStatusChange,
  onOrderTypeChange,
  onDateRangeChange,
  onCustomDateRangeChange,
  onClearFilters,
}: OrdersFiltersProps) {
  const t = useTranslations('orders.filters');
  const [searchValue, setSearchValue] = useState(customerSearch);
  const [prevCustomerSearch, setPrevCustomerSearch] = useState(customerSearch);
  if (customerSearch !== prevCustomerSearch) {
    setPrevCustomerSearch(customerSearch);
    setSearchValue(customerSearch);
  }

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      if (searchValue !== customerSearch) {
        onCustomerSearchChange(searchValue);
      }
    }, 300);

    return () => window.clearTimeout(timeoutId);
  }, [searchValue, customerSearch, onCustomerSearchChange]);

  const handleSearchChange = (value: string) => {
    setSearchValue(value);
  };

  const handleSearchBlur = () => {
    if (searchValue !== customerSearch) {
      onCustomerSearchChange(searchValue);
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      onCustomerSearchChange(searchValue);
    }
  };

  const activeFiltersCount = [
    customerSearch,
    paymentType,
    paymentStatus,
    orderType,
    dateRange || customDateRange,
  ].filter(Boolean).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder={t('customerSearch')}
            value={searchValue}
            onChange={(e) => handleSearchChange(e.target.value)}
            onBlur={handleSearchBlur}
            onKeyDown={handleSearchKeyDown}
            className="pl-9 pr-9"
          />
          {searchValue && (
            <Button
              variant="ghost"
              size="sm"
              className="absolute right-1 top-1/2 h-7 w-7 -translate-y-1/2 p-0"
              onClick={() => {
                setSearchValue('');
                onCustomerSearchChange('');
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">{t('title')}</span>
          {activeFiltersCount > 0 && (
            <Badge variant="secondary">{activeFiltersCount}</Badge>
          )}
          {activeFiltersCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onClearFilters}
              className="h-8 px-2 text-xs"
            >
              {t('clearFilters')}
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-2">
          <label className="text-sm font-medium">{t('dateRange')}</label>
          <Select
            value={dateRange || 'all'}
            onValueChange={(value) =>
              onDateRangeChange(value === 'all' ? undefined : (value as typeof dateRange))
            }
          >
            <SelectTrigger>
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <SelectValue placeholder={t('dateRanges.all')} />
              </div>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('dateRanges.all')}</SelectItem>
              <SelectItem value="today">{t('dateRanges.today')}</SelectItem>
              <SelectItem value="yesterday">{t('dateRanges.yesterday')}</SelectItem>
              <SelectItem value="last7days">{t('dateRanges.last7days')}</SelectItem>
              <SelectItem value="last30days">{t('dateRanges.last30days')}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">{t('paymentType')}</label>
          <Select
            value={paymentType || 'all'}
            onValueChange={(value) =>
              onPaymentTypeChange(value === 'all' ? undefined : (value as PaymentType))
            }
          >
            <SelectTrigger>
              <SelectValue placeholder={t('paymentTypes.all')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('paymentTypes.all')}</SelectItem>
              <SelectItem value="card">{t('paymentTypes.card')}</SelectItem>
              <SelectItem value="cash">{t('paymentTypes.cash')}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">{t('paymentStatus')}</label>
          <Select
            value={paymentStatus || 'all'}
            onValueChange={(value) =>
              onPaymentStatusChange(value === 'all' ? undefined : (value as typeof paymentStatus))
            }
          >
            <SelectTrigger>
              <SelectValue placeholder={t('paymentStatuses.all')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('paymentStatuses.all')}</SelectItem>
              <SelectItem value="pending">{t('paymentStatuses.pending')}</SelectItem>
              <SelectItem value="paid">{t('paymentStatuses.paid')}</SelectItem>
              <SelectItem value="refunded">{t('paymentStatuses.refunded')}</SelectItem>
              <SelectItem value="cancelled">{t('paymentStatuses.cancelled')}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">{t('orderType')}</label>
          <Select
            value={orderType || 'all'}
            onValueChange={(value) =>
              onOrderTypeChange(value === 'all' ? undefined : (value as typeof orderType))
            }
          >
            <SelectTrigger>
              <SelectValue placeholder={t('orderTypes.all')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('orderTypes.all')}</SelectItem>
              <SelectItem value="dine_in">{t('orderTypes.dine_in')}</SelectItem>
              <SelectItem value="takeaway">{t('orderTypes.takeaway')}</SelectItem>
              <SelectItem value="delivery">{t('orderTypes.delivery')}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">{t('customDateRange')}</label>
          <div className="[&>button]:w-full [&>button]:justify-start">
            <DateRangeSelector
              onApply={onCustomDateRangeChange}
              currentSelection={customDateRange}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

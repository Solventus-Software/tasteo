'use client';

import { useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { format, startOfMonth, endOfDay, startOfDay } from 'date-fns';
import { Eye, Calendar, ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

import { useInvoicesByDateRange } from '@/lib/hooks/use-invoices';
import { useRestaurantStore } from '@/lib/store/restaurant-store';
import { formatCurrency } from '@/lib/utils/currency';
import { exportInvoicesToXlsx } from '@/lib/utils/export-invoices-xlsx';

/** Number of invoices per page */
const INVOICES_PER_PAGE = 20;

/** Document type filter options */
type DocumentTypeFilter = 'all' | 'simplified' | 'full' | 'rectificative';

/**
 * Spanish invoices list page
 *
 * Displays all issued invoices (facturas simplificadas) with filtering by date
 * range and document type. Provides navigation to individual invoice detail pages.
 */
export default function FacturasPage() {
  const { selectedRestaurant } = useRestaurantStore();
  const t = useTranslations('invoices');
  const router = useRouter();

  // Date range filter state - default to current month
  const now = new Date();
  const defaultStartDate = startOfMonth(now);
  const defaultEndDate = endOfDay(now);

  const [startDate, setStartDate] = useState<string>(
    format(defaultStartDate, 'yyyy-MM-dd')
  );
  const [endDate, setEndDate] = useState<string>(
    format(defaultEndDate, 'yyyy-MM-dd')
  );

  // Document type filter
  const [documentType, setDocumentType] = useState<DocumentTypeFilter>('all');

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);

  // Convert date strings to timestamps for the query
  const { startTimestamp, endTimestamp } = useMemo(() => {
    const start = startDate ? startOfDay(new Date(startDate)).getTime() : undefined;
    const end = endDate ? endOfDay(new Date(endDate)).getTime() : undefined;
    return { startTimestamp: start, endTimestamp: end };
  }, [startDate, endDate]);

  // Fetch invoices using the hook
  const { invoices, isLoading } = useInvoicesByDateRange(
    selectedRestaurant?._id,
    startTimestamp,
    endTimestamp,
    {
      documentType: documentType === 'all' ? undefined : documentType,
    }
  );

  // Calculate pagination
  const totalInvoices = invoices.length;
  const totalPages = Math.ceil(totalInvoices / INVOICES_PER_PAGE);
  const startIndex = (currentPage - 1) * INVOICES_PER_PAGE;
  const endIndex = startIndex + INVOICES_PER_PAGE;
  const paginatedInvoices = invoices.slice(startIndex, endIndex);

  // Handlers
  const handleRowClick = useCallback((invoiceId: string) => {
    router.push(`/dashboard/facturas/${invoiceId}`);
  }, [router]);

  const handlePageChange = useCallback((page: number) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Reset to page 1 when filters change
  const handleStartDateChange = useCallback((value: string) => {
    setStartDate(value);
    setCurrentPage(1);
  }, []);

  const handleEndDateChange = useCallback((value: string) => {
    setEndDate(value);
    setCurrentPage(1);
  }, []);

  const handleDocumentTypeChange = useCallback((value: DocumentTypeFilter) => {
    setDocumentType(value);
    setCurrentPage(1);
  }, []);

  const handleExport = useCallback(() => {
    if (invoices.length === 0) {
      toast.warning(t('export.exportEmpty'));
      return;
    }
    const restaurantName = selectedRestaurant?.name?.replace(/\s+/g, '_') ?? 'restaurant';
    const filename = `facturas_${restaurantName}_${startDate}_${endDate}.xlsx`;
    exportInvoicesToXlsx(invoices, filename);
    toast.success(t('export.exportSuccess'));
  }, [invoices, selectedRestaurant?.name, startDate, endDate, t]);

  // No restaurant selected state
  if (!selectedRestaurant) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <p className="text-muted-foreground">
            {t('noRestaurant')}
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
            {t('pageTitle')}
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            {t('pageDescription')}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          {/* Start Date */}
          <div className="space-y-2 flex-1">
            <label className="text-sm font-medium">{t('filters.startDate')}</label>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="date"
                value={startDate}
                onChange={(e) => handleStartDateChange(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          {/* End Date */}
          <div className="space-y-2 flex-1">
            <label className="text-sm font-medium">{t('filters.endDate')}</label>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="date"
                value={endDate}
                onChange={(e) => handleEndDateChange(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          {/* Document Type */}
          <div className="space-y-2 flex-1">
            <label className="text-sm font-medium">{t('filters.documentType')}</label>
            <Select
              value={documentType}
              onValueChange={(value) => handleDocumentTypeChange(value as DocumentTypeFilter)}
            >
              <SelectTrigger>
                <SelectValue placeholder={t('filters.all')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('filters.all')}</SelectItem>
                <SelectItem value="simplified">{t('filters.simplified')}</SelectItem>
                <SelectItem value="full">{t('filters.full')}</SelectItem>
                <SelectItem value="rectificative">{t('filters.rectificative')}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Export */}
          <div className="flex-1">
            <Button
              className="w-full h-16 border border-orange-300 bg-orange-50 text-orange-700 hover:bg-orange-100 dark:border-orange-700 dark:bg-orange-950/30 dark:text-orange-300 dark:hover:bg-orange-950/50"
              onClick={handleExport}
              disabled={isLoading || invoices.length === 0}
            >
              <Download className="h-4 w-4 mr-2" />
              {t('export.exportButton')}
              {!isLoading && invoices.length > 0 && (
                <Badge variant="secondary" className="ml-2 bg-white/20 text-white hover:bg-white/20">
                  {invoices.length}
                </Badge>
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* Desktop Table View */}
      <div className="hidden md:block">
        <InvoicesTable
          invoices={paginatedInvoices}
          isLoading={isLoading}
          onRowClick={handleRowClick}
          t={t}
        />
      </div>

      {/* Mobile Card View */}
      <div className="md:hidden space-y-3">
        {isLoading ? (
          <Card>
            <CardContent className="p-4">
              <p className="text-center text-muted-foreground">{t('table.loading')}</p>
            </CardContent>
          </Card>
        ) : paginatedInvoices.length === 0 ? (
          <Card>
            <CardContent className="p-4">
              <p className="text-center text-muted-foreground">{t('table.empty')}</p>
            </CardContent>
          </Card>
        ) : (
          paginatedInvoices.map((invoice) => (
            <InvoiceMobileCard
              key={invoice._id}
              invoice={invoice}
              onClick={() => handleRowClick(invoice._id)}
              t={t}
            />
          ))
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-2">
          <div className="text-sm text-muted-foreground">
            {t('pagination.showing')} {startIndex + 1}-{Math.min(endIndex, totalInvoices)} {t('pagination.of')} {totalInvoices} {t('pagination.invoices')}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handlePageChange(currentPage - 1)}
              disabled={currentPage === 1}
            >
              <ChevronLeft className="h-4 w-4" />
              {t('pagination.previous')}
            </Button>
            <span className="text-sm">
              {currentPage} / {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handlePageChange(currentPage + 1)}
              disabled={currentPage === totalPages}
            >
              {t('pagination.next')}
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Desktop table view component
 */
type Invoice = {
  _id: string;
  invoice_number: string;
  issue_date: number;
  document_type: 'simplified' | 'full' | 'rectificative';
  customer_name?: string;
  customer_nif?: string;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
};

type InvoicesTableProps = {
  invoices: Invoice[];
  isLoading: boolean;
  onRowClick: (id: string) => void;
  t: ReturnType<typeof useTranslations<'invoices'>>;
};

function InvoicesTable({ invoices, isLoading, onRowClick, t }: InvoicesTableProps) {
  if (isLoading) {
    return (
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('table.columns.number')}</TableHead>
              <TableHead>{t('table.columns.date')}</TableHead>
              <TableHead>{t('table.columns.type')}</TableHead>
              <TableHead>{t('table.columns.customer')}</TableHead>
              <TableHead className="text-right">{t('table.columns.base')}</TableHead>
              <TableHead className="text-right">{t('table.columns.vat')}</TableHead>
              <TableHead className="text-right">{t('table.columns.total')}</TableHead>
              <TableHead className="text-right">{t('table.columns.actions')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {[...Array(5)].map((_, i) => (
              <TableRow key={i}>
                <TableCell colSpan={8} className="h-16 text-center text-muted-foreground">
                  {t('table.loading')}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  }

  if (invoices.length === 0) {
    return (
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('table.columns.number')}</TableHead>
              <TableHead>{t('table.columns.date')}</TableHead>
              <TableHead>{t('table.columns.type')}</TableHead>
              <TableHead>{t('table.columns.customer')}</TableHead>
              <TableHead className="text-right">{t('table.columns.base')}</TableHead>
              <TableHead className="text-right">{t('table.columns.vat')}</TableHead>
              <TableHead className="text-right">{t('table.columns.total')}</TableHead>
              <TableHead className="text-right">{t('table.columns.actions')}</TableHead>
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

  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('table.columns.number')}</TableHead>
            <TableHead>{t('table.columns.date')}</TableHead>
            <TableHead>{t('table.columns.type')}</TableHead>
            <TableHead>{t('table.columns.customer')}</TableHead>
            <TableHead className="text-right">{t('table.columns.base')}</TableHead>
            <TableHead className="text-right">{t('table.columns.vat')}</TableHead>
            <TableHead className="text-right">{t('table.columns.total')}</TableHead>
            <TableHead className="text-right">{t('table.columns.actions')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {invoices.map((invoice) => (
            <TableRow
              key={invoice._id}
              className="cursor-pointer hover:bg-muted/50"
              onClick={() => onRowClick(invoice._id)}
            >
              <TableCell className="font-medium">
                {invoice.invoice_number}
              </TableCell>
              <TableCell>
                <div className="flex flex-col">
                  <span>
                    {format(new Date(invoice.issue_date), 'dd/MM/yyyy')}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {format(new Date(invoice.issue_date), 'HH:mm')}
                  </span>
                </div>
              </TableCell>
              <TableCell>
                <Badge
                  variant={invoice.document_type === 'rectificative' ? 'secondary' : 'default'}
                  className={
                    invoice.document_type !== 'rectificative'
                      ? 'bg-blue-100 text-blue-800 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-300'
                      : 'bg-orange-100 text-orange-800 hover:bg-orange-100 dark:bg-orange-900/30 dark:text-orange-300'
                  }
                >
                  {invoice.document_type === 'simplified'
                    ? t('table.typeSimplified')
                    : invoice.document_type === 'full'
                      ? t('table.typeFull')
                      : t('table.typeRectificative')}
                </Badge>
              </TableCell>
              <TableCell>
                {invoice.customer_name ? (
                  <div className="flex flex-col">
                    <span className="font-medium">{invoice.customer_name}</span>
                    {invoice.customer_nif && (
                      <span className="text-xs text-muted-foreground">
                        {invoice.customer_nif}
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="text-muted-foreground">{t('table.noCustomer')}</span>
                )}
              </TableCell>
              <TableCell className="text-right">
                {formatCurrency(invoice.subtotal)}
              </TableCell>
              <TableCell className="text-right">
                {formatCurrency(invoice.tax_amount)}
              </TableCell>
              <TableCell className="text-right font-medium">
                {formatCurrency(invoice.total_amount)}
              </TableCell>
              <TableCell className="text-right">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRowClick(invoice._id);
                  }}
                >
                  <Eye className="h-4 w-4" />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/**
 * Mobile card view component for a single invoice
 */
type InvoiceMobileCardProps = {
  invoice: Invoice;
  onClick: () => void;
  t: ReturnType<typeof useTranslations<'invoices'>>;
};

function InvoiceMobileCard({ invoice, onClick, t }: InvoiceMobileCardProps) {
  return (
    <Card className="cursor-pointer hover:bg-muted/50" onClick={onClick}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-medium">{invoice.invoice_number}</span>
              <Badge
                variant={invoice.document_type === 'rectificative' ? 'secondary' : 'default'}
                className={
                  invoice.document_type !== 'rectificative'
                    ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300'
                    : 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300'
                }
              >
                {invoice.document_type === 'simplified'
                  ? t('table.typeSimplified')
                  : invoice.document_type === 'full'
                    ? t('table.typeFull')
                    : t('table.typeRectificative')}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              {format(new Date(invoice.issue_date), 'dd/MM/yyyy HH:mm')}
            </p>
            {invoice.customer_name && (
              <p className="text-sm">
                {invoice.customer_name}
                {invoice.customer_nif && ` (${invoice.customer_nif})`}
              </p>
            )}
          </div>
          <div className="text-right">
            <p className="text-lg font-semibold">
              {formatCurrency(invoice.total_amount)}
            </p>
            <p className="text-xs text-muted-foreground">
              {t('table.columns.base')}: {formatCurrency(invoice.subtotal)}
            </p>
            <p className="text-xs text-muted-foreground">
              {t('table.columns.vat')}: {formatCurrency(invoice.tax_amount)}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

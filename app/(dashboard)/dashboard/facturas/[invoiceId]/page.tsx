'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { format } from 'date-fns';
import {
  ArrowLeft,
  Printer,
  FileText,
  Building2,
  User,
  Receipt,
  Hash,
  AlertTriangle,
  Ban,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

import { useInvoiceById, useRecordInvoicePrint } from '@/lib/hooks/use-invoices';
import {
  isPrinterAvailable,
  printInvoice,
  PrintInvoiceData,
  PrintInvoiceItem,
} from '@/lib/printer';
import { AddCustomerDataDialog } from '@/components/invoices/add-customer-data-dialog';
import { RectificationDialog } from '@/components/invoices/rectification-dialog';
import { formatCurrency } from '@/lib/utils/currency';
import { dateLocale } from '@/lib/utils/date-fns-locale';
import { printInvoiceBrowser } from '@/lib/utils/print-invoice-browser';

/**
 * Invoice detail page
 *
 * Displays complete invoice details including:
 * - Issuer information (restaurant fiscal data)
 * - Customer information (if present)
 * - Invoice items with VAT breakdown
 * - Summary with totals
 * - Rectificative relationships (if applicable)
 * - Print and cancel actions
 */
export default function InvoiceDetailPage() {
  const params = useParams();
  const router = useRouter();
  const invoiceId = params.invoiceId as string;
  const t = useTranslations('invoices.detail');
  const locale = useLocale();

  const [showAddCustomerDataDialog, setShowAddCustomerDataDialog] = useState(false);
  const [showRectificationDialog, setShowRectificationDialog] = useState(false);

  const { invoice, isLoading } = useInvoiceById(invoiceId);
  const { mutateAsync: recordPrint } = useRecordInvoicePrint();

  const handleBack = () => {
    router.push('/dashboard/facturas');
  };

  const handlePrint = async () => {
    if (!invoice) return;

    // Prepare print data
    const printItems: PrintInvoiceItem[] = invoice.items.map((item) => ({
      name: item.description,
      quantity: Math.abs(item.quantity), // Use absolute value for display
      unitPrice: item.unit_price,
      totalPrice: Math.abs(item.total), // Use absolute value for display
    }));

    const printData: PrintInvoiceData = {
      invoiceNumber: invoice.invoice_number,
      invoiceDate: invoice.issue_date_string,
      invoiceTime: invoice.issue_time_string,
      documentType: invoice.document_type,
      issuerName: invoice.issuer_name,
      issuerNif: invoice.issuer_nif,
      issuerAddress: invoice.issuer_address,
      issuerCity: invoice.issuer_city,
      issuerPostalCode: invoice.issuer_postal_code,
      // Customer data (optional)
      customerName: invoice.customer_name,
      customerNif: invoice.customer_nif,
      customerAddress: invoice.customer_address,
      items: printItems,
      baseAmount: Math.abs(invoice.subtotal),
      vatRate: invoice.tax_rate / 100, // Convert from percentage to decimal
      vatAmount: Math.abs(invoice.tax_amount),
      totalAmount: Math.abs(invoice.total_amount),
      invoiceHash: invoice.invoice_hash,
      // Rectificative fields
      ...(invoice.document_type === 'rectificative' && invoice.original_invoice
        ? {
            rectifies: invoice.original_invoice.invoice_number,
            rectificationReason: invoice.rectification_reason,
          }
        : {}),
    };

    // Try native printer first
    if (isPrinterAvailable()) {
      const result = printInvoice(printData);
      if (result.success) {
        // Record print in database
        try {
          await recordPrint(invoiceId);
          toast.success(t('printSuccess'));
        } catch {
          // Print succeeded but recording failed - still show success
          toast.success(t('printSuccess'));
        }
      } else {
        toast.error(`${t('printError')}: ${result.errorMessage}`);
        return;
      }
    } else {
      // Fallback to formatted browser print via hidden iframe
      printInvoiceBrowser(invoice);
      // Record print attempt
      try {
        await recordPrint(invoiceId);
      } catch {
        // Ignore recording errors for browser print
      }
    }
  };

  const handleCancel = () => {
    if (!invoice) return;
    setShowRectificationDialog(true);
  };

  // Loading state
  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <p className="text-muted-foreground">{t('loading')}</p>
        </div>
      </div>
    );
  }

  // Not found state
  if (!invoice) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <p className="text-destructive mb-4">{t('notFound')}</p>
          <Button variant="outline" onClick={handleBack}>
            {t('back')}
          </Button>
        </div>
      </div>
    );
  }

  // Determine if this invoice can be cancelled (rectified)
  const canBeCancelled =
    invoice.document_type !== 'rectificative' && !invoice.rectificative_invoice;

  // Check if this invoice has been rectified
  const hasBeenRectified = !!invoice.rectificative_invoice;

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="md" onClick={handleBack}>
            <ArrowLeft className="h-5 w-5 mr-2" />
            {t('back')}
          </Button>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-gray-900 dark:text-foreground">
                {invoice.invoice_number}
              </h1>
              <Badge
                variant={invoice.document_type === 'rectificative' ? 'secondary' : 'default'}
                className={
                  invoice.document_type !== 'rectificative'
                    ? 'bg-blue-100 text-blue-800 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-300'
                    : 'bg-orange-100 text-orange-800 hover:bg-orange-100 dark:bg-orange-900/30 dark:text-orange-300'
                }
              >
                {invoice.document_type === 'simplified'
                  ? t('typeSimplified')
                  : invoice.document_type === 'full'
                    ? t('typeFull')
                    : t('typeRectificative')}
              </Badge>
            </div>
            <p className="text-base text-gray-600 dark:text-muted-foreground mt-1">
              {new Date(invoice.issue_date).toLocaleString(dateLocale(locale), {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="md" onClick={handlePrint} className="px-6">
            <Printer className="h-5 w-5 mr-2" />
            {t('print')}
          </Button>
          {canBeCancelled && (
            <Button
              variant="outline"
              size="md"
              onClick={handleCancel}
              className="text-destructive hover:bg-destructive hover:text-destructive-foreground px-6"
            >
              <Ban className="h-5 w-5 mr-2" />
              {t('cancel')}
            </Button>
          )}
        </div>
      </div>

      {/* Print count indicator */}
      {invoice.printed_count && invoice.printed_count > 0 && (
        <p className="text-sm text-muted-foreground">
          {t('printCount', { count: invoice.printed_count })}
        </p>
      )}

      {/* Warning if invoice has been rectified */}
      {hasBeenRectified && invoice.rectificative_invoice && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>{t('rectifiedWarning')}</AlertTitle>
          <AlertDescription>
            {t('rectifiedBy')}{' '}
            <Link
              href={`/dashboard/facturas/${invoice.rectificative_invoice._id}`}
              className="font-medium underline hover:no-underline"
            >
              {invoice.rectificative_invoice.invoice_number}
            </Link>
          </AlertDescription>
        </Alert>
      )}

      {/* Rectificative reference */}
      {invoice.document_type === 'rectificative' && invoice.original_invoice && (
        <Alert>
          <FileText className="h-4 w-4" />
          <AlertTitle>{t('rectifies')}</AlertTitle>
          <AlertDescription>
            <Link
              href={`/dashboard/facturas/${invoice.original_invoice._id}`}
              className="font-medium underline hover:no-underline"
            >
              {invoice.original_invoice.invoice_number}
            </Link>
            {invoice.rectification_reason && (
              <span className="ml-2 text-muted-foreground">
                - {invoice.rectification_reason}
              </span>
            )}
          </AlertDescription>
        </Alert>
      )}

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Issuer Card */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-semibold text-gray-900 dark:text-foreground flex items-center gap-2">
              <Building2 className="h-5 w-5" />
              {t('issuer')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-base font-semibold text-gray-900 dark:text-foreground">
              {invoice.issuer_name}
            </p>
            <p className="text-sm text-gray-600 dark:text-muted-foreground">
              NIF: {invoice.issuer_nif}
            </p>
            <Separator />
            <p className="text-sm text-gray-600 dark:text-muted-foreground">
              {invoice.issuer_address}
            </p>
            <p className="text-sm text-gray-600 dark:text-muted-foreground">
              {invoice.issuer_postal_code} {invoice.issuer_city}
              {invoice.issuer_province && `, ${invoice.issuer_province}`}
            </p>
          </CardContent>
        </Card>

        {/* Customer Card */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-semibold text-gray-900 dark:text-foreground flex items-center gap-2">
              <User className="h-5 w-5" />
              {t('customer')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {invoice.customer_nif ? (
              <>
                <p className="text-base font-semibold text-gray-900 dark:text-foreground">
                  {invoice.customer_name}
                </p>
                <p className="text-sm text-gray-600 dark:text-muted-foreground">
                  NIF: {invoice.customer_nif}
                </p>
                {invoice.customer_address && (
                  <>
                    <Separator />
                    <p className="text-sm text-gray-600 dark:text-muted-foreground">
                      {invoice.customer_address}
                    </p>
                  </>
                )}
              </>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">{t('noCustomer')}</p>
                {/* A voided receipt cannot become a full invoice. */}
                {invoice.document_type === 'simplified' && !hasBeenRectified && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowAddCustomerDataDialog(true)}
                    className="w-full"
                  >
                    <UserPlus className="h-4 w-4 mr-2" />
                    {t('addCustomerData')}
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Invoice Info Card */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-semibold text-gray-900 dark:text-foreground flex items-center gap-2">
              <Receipt className="h-5 w-5" />
              {t('invoiceInfo')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex justify-between">
              <span className="text-sm text-gray-600 dark:text-muted-foreground">
                {t('number')}
              </span>
              <span className="text-sm font-medium text-gray-900 dark:text-foreground">
                {invoice.invoice_number}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-sm text-gray-600 dark:text-muted-foreground">
                {t('date')}
              </span>
              <span className="text-sm font-medium text-gray-900 dark:text-foreground">
                {format(new Date(invoice.issue_date), 'dd/MM/yyyy')}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-sm text-gray-600 dark:text-muted-foreground">
                {t('time')}
              </span>
              <span className="text-sm font-medium text-gray-900 dark:text-foreground">
                {invoice.issue_time_string.substring(0, 5)}
              </span>
            </div>
            {invoice.linked_orders && invoice.linked_orders.length > 0 && (
              <div className="flex justify-between items-center">
                <span className="text-sm text-gray-600 dark:text-muted-foreground">
                  {invoice.linked_orders.length === 1 ? t('order') : t('orders')}
                </span>
                <div className="flex flex-wrap gap-1 justify-end">
                  {invoice.linked_orders.map((order: { _id: string; code?: string }) => (
                    <Link
                      key={order._id}
                      href={`/dashboard/orders/${order._id}`}
                      className="text-sm font-medium text-primary hover:underline"
                    >
                      #{order.code ?? '—'}
                    </Link>
                  ))}
                </div>
              </div>
            )}
            <Separator />
            <div className="flex items-center gap-2">
              <Hash className="h-4 w-4 text-muted-foreground" />
              <span className="text-xs font-mono text-muted-foreground">
                {invoice.invoice_hash.substring(invoice.invoice_hash.length - 16).toUpperCase()}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Items Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-semibold text-gray-900 dark:text-foreground">
            {t('items')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[50%]">{t('itemDescription')}</TableHead>
                  <TableHead className="text-right">{t('itemQuantity')}</TableHead>
                  <TableHead className="text-right">{t('itemUnitPrice')}</TableHead>
                  <TableHead className="text-right">{t('itemTotal')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoice.items.map((item) => (
                  <TableRow key={item._id}>
                    <TableCell className="font-medium">{item.description}</TableCell>
                    <TableCell className="text-right">{item.quantity}</TableCell>
                    <TableCell className="text-right">
                      {formatCurrency(item.unit_price)}
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      {formatCurrency(item.total)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Summary Card */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-semibold text-gray-900 dark:text-foreground">
            {t('summary')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3 max-w-sm ml-auto">
            <div className="flex justify-between text-base">
              <span className="text-gray-600 dark:text-muted-foreground">
                {t('baseAmount')}
              </span>
              <span className="font-medium text-gray-900 dark:text-foreground">
                {formatCurrency(invoice.subtotal)}
              </span>
            </div>
            <div className="flex justify-between text-base">
              <span className="text-gray-600 dark:text-muted-foreground">
                {t('vatAmount')} ({invoice.tax_rate}%)
              </span>
              <span className="font-medium text-gray-900 dark:text-foreground">
                {formatCurrency(invoice.tax_amount)}
              </span>
            </div>
            {invoice.discount_amount && invoice.discount_amount !== 0 && (
              <div className="flex justify-between text-base text-green-600 dark:text-green-400">
                <span>{t('discount')}</span>
                <span className="font-medium">
                  {formatCurrency(invoice.discount_amount)}
                </span>
              </div>
            )}
            <Separator />
            <div className="flex justify-between text-xl font-bold text-gray-900 dark:text-foreground">
              <span>{t('total')}</span>
              <span>{formatCurrency(invoice.total_amount)}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Notes section if present */}
      {invoice.notes && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-semibold text-gray-900 dark:text-foreground">
              {t('notes')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-gray-700 dark:text-foreground whitespace-pre-wrap bg-muted/30 p-4 rounded-lg">
              {invoice.notes}
            </p>
          </CardContent>
        </Card>
      )}

      {/* Add Customer Data Dialog */}
      <AddCustomerDataDialog
        open={showAddCustomerDataDialog}
        onOpenChange={setShowAddCustomerDataDialog}
        invoiceId={invoice._id}
        invoiceNumber={invoice.invoice_number}
        onSuccess={(newInvoiceId) => router.push(`/dashboard/facturas/${newInvoiceId}`)}
      />

      {/* Rectification (Cancel Invoice) Dialog */}
      <RectificationDialog
        open={showRectificationDialog}
        onOpenChange={setShowRectificationDialog}
        invoiceId={invoice._id}
        invoiceNumber={invoice.invoice_number}
      />
    </div>
  );
}

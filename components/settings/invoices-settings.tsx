"use client"

import { useState } from "react"
import { useTranslations, useLocale } from "next-intl"
import { dateLocale } from "@/lib/utils/date-fns-locale"
import { FileText, ExternalLink, ChevronLeft, ChevronRight, Loader2 } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { useInvoicesConvex } from "@/lib/hooks/use-subscriptions"
import { Skeleton } from "@/components/ui/skeleton"

// Type for invoice from Convex - matches Doc<"subscription_invoices"> with id alias
interface Invoice {
  id: string;
  _id: string;
  _creationTime: number;
  invoice_number?: string;
  created_at: number; // Unix timestamp in milliseconds
  amount_paid: number;
  currency: string;
  status: string;
  hosted_invoice_url?: string;
  starting_balance?: number;
}

const INVOICES_PER_PAGE = 10

export function InvoicesSettings() {
  const t = useTranslations('settings.invoices')
  const locale = useLocale()
  const { selectedRestaurant } = useRestaurantStore()
  const [currentPage, setCurrentPage] = useState(1)

  // Convex is reactive - data updates automatically, no need for refetch options
  const { invoices, total, isLoading } = useInvoicesConvex(
    selectedRestaurant?._id,
    {
      limit: INVOICES_PER_PAGE,
      offset: (currentPage - 1) * INVOICES_PER_PAGE,
    }
  )
  const invoicesData = invoices.length > 0 || total > 0 ? { invoices, total } : null
  const isFetching = isLoading

  const totalPages = Math.ceil((invoicesData?.total || 0) / INVOICES_PER_PAGE)

  const formatDate = (timestamp: number) => {
    return new Date(timestamp).toLocaleDateString(dateLocale(locale), {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    })
  }

  const formatPrice = (amount: number, currency: string) => {
    return `${(amount / 100).toFixed(2)} ${currency.toUpperCase()}`
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'paid':
        return <Badge variant="default" className="bg-green-500 dark:bg-green-600">{t('status.paid')}</Badge>
      case 'open':
        return <Badge variant="secondary">{t('status.open')}</Badge>
      case 'draft':
        return <Badge variant="outline">{t('status.draft')}</Badge>
      case 'void':
        return <Badge variant="destructive">{t('status.void')}</Badge>
      case 'uncollectible':
        return <Badge variant="destructive">{t('status.uncollectible')}</Badge>
      default:
        return <Badge variant="secondary">{status}</Badge>
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-4 w-96 mt-2" />
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-20 w-full" />
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl font-satoshi">{t('title')}</CardTitle>
          <CardDescription>
            {t('description')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!invoicesData || invoicesData.invoices.length === 0 ? (
            <div className="text-center py-12 text-gray-500 dark:text-muted-foreground">
              <FileText className="h-12 w-12 mx-auto mb-4 text-gray-400 dark:text-muted-foreground" />
              <p className="text-lg font-medium">{t('noInvoices.title')}</p>
              <p className="text-sm mt-2">{t('noInvoices.description')}</p>
            </div>
          ) : (
            <>
              {/* Desktop Table View */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full">
                  <thead className="border-b border-gray-200 dark:border-[var(--color-border)]">
                    <tr className="text-left">
                      <th className="pb-3 font-semibold text-gray-700 dark:text-foreground">{t('table.number')}</th>
                      <th className="pb-3 font-semibold text-gray-700 dark:text-foreground">{t('table.date')}</th>
                      <th className="pb-3 font-semibold text-gray-700 dark:text-foreground">{t('table.amount')}</th>
                      <th className="pb-3 font-semibold text-gray-700 dark:text-foreground">{t('table.status')}</th>
                      <th className="pb-3 font-semibold text-gray-700 dark:text-foreground text-right">{t('table.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoicesData.invoices.map((invoice: Invoice) => (
                      <tr key={invoice.id} className="border-b border-gray-200 dark:border-[var(--color-border)] hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] transition-colors">
                        <td className="py-4">
                          <span className="font-medium dark:text-foreground">{invoice.invoice_number || `#${invoice.id.slice(-8)}`}</span>
                        </td>
                        <td className="py-4 text-gray-600 dark:text-muted-foreground">
                          {formatDate(invoice.created_at)}
                        </td>
                        <td className="py-4 font-medium dark:text-foreground">
                          {formatPrice(invoice.amount_paid, invoice.currency)}
                        </td>
                        <td className="py-4">
                          <div className="flex items-center gap-2">
                            {getStatusBadge(invoice.status)} 
                          </div>
                        </td>
                        <td className="py-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {invoice.hosted_invoice_url && (
                              <Button variant="ghost" size="sm" asChild>
                                <a href={invoice.hosted_invoice_url} target="_blank" rel="noopener noreferrer">
                                  <ExternalLink className="h-4 w-4 mr-1" />
                                  {t('table.view')}
                                </a>
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card View */}
              <div className="md:hidden space-y-3">
                {invoicesData.invoices.map((invoice: Invoice) => (
                  <Card key={invoice.id} className="hover:shadow-md transition-shadow">
                    <CardContent className="p-4">
                      <div className="flex justify-between items-start mb-3">
                        <div>
                          <div className="font-semibold text-lg">
                            {invoice.invoice_number || `#${invoice.id.slice(-8)}`}
                          </div>
                          <div className="text-sm text-gray-500 dark:text-muted-foreground">
                            {formatDate(invoice.created_at)}
                          </div>
                        </div>
                        <div className="flex flex-col gap-1 items-end">
                          {getStatusBadge(invoice.status)}
                          {invoice.starting_balance && invoice.starting_balance < 0 && (
                            <Badge variant="secondary" className="bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-xs">
                              {t('mobile.creditApplied')}
                            </Badge>
                          )}
                        </div>
                      </div>
                      <div className="mb-3">
                        <span className="text-xl font-bold dark:text-foreground">
                          {formatPrice(invoice.amount_paid, invoice.currency)}
                        </span>
                      </div>
                      <div className="flex gap-2">
                        {invoice.hosted_invoice_url && (
                          <Button variant="outline" size="sm" className="flex-1" asChild>
                            <a href={invoice.hosted_invoice_url} target="_blank" rel="noopener noreferrer">
                              <ExternalLink className="h-4 w-4 mr-1" />
                              {t('mobile.viewInvoice')}
                            </a>
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-6 pt-6 border-t border-gray-200 dark:border-[var(--color-border)]">
                  <div className="text-sm text-gray-600 dark:text-muted-foreground">
                    {t('pagination.showing', { 
                      start: (currentPage - 1) * INVOICES_PER_PAGE + 1, 
                      end: Math.min(currentPage * INVOICES_PER_PAGE, invoicesData.total),
                      total: invoicesData.total 
                    })}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                      disabled={currentPage === 1 || isFetching}
                    >
                      <ChevronLeft className="h-4 w-4 mr-1" />
                      {t('pagination.previous')}
                    </Button>
                    <div className="text-sm font-medium">
                      {t('pagination.page', { current: currentPage, total: totalPages })}
                      {isFetching && <Loader2 className="h-3 w-3 animate-spin inline ml-2" />}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                      disabled={currentPage === totalPages || isFetching}
                    >
                      {t('pagination.next')}
                      <ChevronRight className="h-4 w-4 ml-1" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}


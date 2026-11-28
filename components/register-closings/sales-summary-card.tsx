"use client"

import { useTranslations } from "next-intl"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/utils/currency"
import {
  IconCash,
  IconCreditCard,
  IconDeviceMobile,
  IconReceipt,
  IconDiscount,
  IconReceiptTax,
} from "@tabler/icons-react"

interface SalesSummaryData {
  subtotal?: number
  total_sales: number
  total_orders: number
  sales_cash: number
  sales_card: number
  card_tips_total?: number
  card_collected_total?: number
  sales_digital: number
  cash_exits_total?: number
  cash_entries_total?: number
  refunds_total: number
  refunds_cash: number
  discount_total: number
  discount_cash?: number
  discount_card?: number
  total_tax: number
  internal_consumption_total_cost?: number
  internal_consumption_total_value?: number
  internal_consumption_paid_value_total?: number
  internal_consumption_unpaid_value_total?: number
  internal_consumption_count?: number
  internal_consumption_paid_count?: number
  internal_consumption_unpaid_count?: number
  average_ticket?: number
}

interface SalesSummaryCardProps {
  data: SalesSummaryData
  className?: string
}

export function SalesSummaryCard({ data, className }: SalesSummaryCardProps) {
  const t = useTranslations("registerClosings.sales")

  const hasDiscounts = data.discount_total > 0
  // If subtotal is available, use it; otherwise estimate from total + discounts
  const subtotal = data.subtotal ?? (data.total_sales + data.discount_total)

  return (
    <div className={cn("space-y-4", className)}>
      {/* Main totals */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-muted/50 p-3">
          <p className="text-xs text-muted-foreground">{t("totalSales")}</p>
          <p className="text-xl font-bold tabular-nums">
            {formatCurrency(data.total_sales)}
          </p>
        </div>
        <div className="rounded-lg bg-muted/50 p-3">
          <p className="text-xs text-muted-foreground">{t("totalOrders")}</p>
          <p className="text-xl font-bold tabular-nums">
            {data.total_orders}
          </p>
        </div>
      </div>

      {/* Subtotal / Discounts / Net breakdown (only when discounts exist) */}
      {hasDiscounts && (
        <div className="space-y-1.5 rounded-lg border p-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">{t("subtotal")}</span>
            <span className="font-medium tabular-nums">
              {formatCurrency(subtotal)}
            </span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <div className="flex items-center gap-2">
              <IconDiscount className="h-4 w-4 text-orange-500" />
              <span className="text-orange-600">{t("discounts")}</span>
            </div>
            <span className="font-medium tabular-nums text-orange-600">
              -{formatCurrency(data.discount_total)}
            </span>
          </div>
          <div className="flex items-center justify-between text-sm pt-1.5 border-t">
            <span className="font-semibold">{t("netTotal")}</span>
            <span className="font-bold tabular-nums">
              {formatCurrency(data.total_sales)}
            </span>
          </div>
        </div>
      )}

      {/* Tax */}
      <div className="flex items-center justify-between text-sm rounded-lg bg-muted/50 px-3 py-2">
        <div className="flex items-center gap-2">
          <IconReceiptTax className="h-4 w-4 text-muted-foreground" />
          <span>{t("tax")}</span>
        </div>
        <span className="font-medium tabular-nums">
          {formatCurrency(data.total_tax)}
        </span>
      </div>

      {/* Payment breakdown */}
      <div>
        <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">
          {t("paymentBreakdown")}
        </h4>
        <div className="space-y-1.5">
          <div className="grid grid-cols-[1fr_auto] items-start gap-3 text-sm">
            <div className="flex items-center gap-2">
              <IconCash className="h-4 w-4 text-green-600" />
              <span>{t("salesCash")}</span>
            </div>
            <div className="min-w-[8.5rem] text-right">
              <span className="font-medium tabular-nums">
                {formatCurrency(data.sales_cash)}
              </span>
              {(data.discount_cash ?? 0) > 0 && (
                <div className="text-xs text-orange-500 mt-0.5">
                  {t("discounts")}: -{formatCurrency(data.discount_cash ?? 0)}
                </div>
              )}
            </div>
          </div>
          <div className="grid grid-cols-[1fr_auto] items-start gap-3 text-sm">
            <div className="flex items-center gap-2">
              <IconCreditCard className="h-4 w-4 text-blue-600" />
              <span>{t("salesCard")}</span>
            </div>
            <div className="min-w-[8.5rem] text-right">
              <span className="font-medium tabular-nums">
                {formatCurrency(data.sales_card)}
              </span>
              {(data.discount_card ?? 0) > 0 && (
                <div className="text-xs text-orange-500 mt-0.5">
                  {t("discounts")}: -{formatCurrency(data.discount_card ?? 0)}
                </div>
              )}
              {(data.card_tips_total ?? 0) > 0 && (
                <div className="text-xs text-green-600 mt-0.5">
                  +{formatCurrency(data.card_tips_total ?? 0)} {t("cardTips")}
                </div>
              )}
              {(data.card_collected_total ?? 0) > data.sales_card && (
                <div className="text-xs text-muted-foreground mt-0.5">
                  {t("cardCollected")}: {formatCurrency(data.card_collected_total ?? 0)}
                </div>
              )}
            </div>
          </div>
          {data.sales_digital > 0 && (
            <div className="grid grid-cols-[1fr_auto] items-start gap-3 text-sm">
              <div className="flex items-center gap-2">
                <IconDeviceMobile className="h-4 w-4 text-purple-600" />
                <span>{t("salesDigital")}</span>
              </div>
              <span className="font-medium tabular-nums">
                {formatCurrency(data.sales_digital)}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Cash entries */}
      {(data.cash_entries_total ?? 0) > 0 && (
        <div className="pt-2 border-t">
          <div className="flex items-center justify-between text-sm">
            <div className="flex items-center gap-2">
              <IconCash className="h-4 w-4 text-green-500" />
              <span>{t("cashEntries")}</span>
            </div>
            <span className="font-medium tabular-nums text-green-600">
              +{formatCurrency(data.cash_entries_total ?? 0)}
            </span>
          </div>
        </div>
      )}

      {/* Refunds */}
      {data.refunds_total > 0 && (
        <div className="pt-2 border-t">
          <div className="flex items-center justify-between text-sm">
            <div className="flex items-center gap-2">
              <IconReceipt className="h-4 w-4 text-red-500" />
              <span>{t("refunds")}</span>
            </div>
            <span className="font-medium tabular-nums text-red-600">
              -{formatCurrency(data.refunds_total)}
            </span>
          </div>
        </div>
      )}

      {/* Cash exits */}
      {(data.cash_exits_total ?? 0) > 0 && (
        <div className="pt-2 border-t">
          <div className="flex items-center justify-between text-sm">
            <div className="flex items-center gap-2">
              <IconCash className="h-4 w-4 text-amber-500" />
              <span>{t("cashExits")}</span>
            </div>
            <span className="font-medium tabular-nums text-amber-600">
              -{formatCurrency(data.cash_exits_total ?? 0)}
            </span>
          </div>
        </div>
      )}

      {/* Internal consumption */}
      {(data.internal_consumption_count ?? 0) > 0 && (
        <div className="pt-2 border-t">
          <div className="flex items-center justify-between text-sm">
            <div className="flex items-center gap-2">
              <IconReceipt className="h-4 w-4 text-rose-500" />
              <span>{t("internalConsumption")}</span>
            </div>
            <div className="text-right">
              <div className="font-medium tabular-nums text-rose-600">
                {t("internalConsumptionCost")}: {formatCurrency(data.internal_consumption_total_cost ?? 0)}
              </div>
              <div className="text-xs text-muted-foreground tabular-nums">
                {t("internalConsumptionValue")}: {formatCurrency(data.internal_consumption_total_value ?? 0)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Average ticket */}
      {data.average_ticket !== undefined && data.total_orders > 0 && (
        <div className="pt-2 border-t">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">{t("averageTicket")}</span>
            <span className="font-semibold tabular-nums">
              {formatCurrency(data.average_ticket)}
            </span>
          </div>
        </div>
      )}
    </div>
  )
}

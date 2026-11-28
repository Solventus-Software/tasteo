"use client"

import { useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/utils/currency"
import { dateLocale } from "@/lib/utils/date-fns-locale"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { SalesSummaryCard } from "./sales-summary-card"
import { IconArrowLeft, IconFileReport, IconFileCheck, IconChevronDown, IconPrinter } from "@tabler/icons-react"
import { useShiftDetail } from "@/lib/hooks/use-register-shifts"
import { printReport } from "./report-print-view"
import { CardRefundsRow } from "./card-refunds-row"

interface ShiftDetailViewProps {
  shiftId: string
  onBack: () => void
}

interface ShiftReport {
  _id: string
  report_type: "x" | "z"
  generated_at: number
  generated_by_name: string
  total_sales: number
  total_orders: number
  subtotal?: number
  sales_cash: number
  sales_card: number
  card_tips_total?: number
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
  opening_cash?: number
  expected_cash?: number
  counted_cash?: number
  difference?: number
  expected_card?: number
  counted_card?: number
  card_difference?: number
  cash_denomination_breakdown?: Record<string, number>
  notes?: string
}

export function ShiftDetailView({ shiftId, onBack }: ShiftDetailViewProps) {
  const t = useTranslations("registerClosings")
  const locale = useLocale()
  const { shift, isLoading } = useShiftDetail(shiftId)
  const [expandedReportId, setExpandedReportId] = useState<string | null>(null)

  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-8">
          <div className="space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-6 bg-muted rounded animate-pulse"
              />
            ))}
          </div>
        </CardContent>
      </Card>
    )
  }

  if (!shift) return null

  const diff = shift.closing_difference ?? 0
  const shiftRecord = shift as unknown as Record<string, unknown>
  const shiftCardTipsTotal = shiftRecord.card_tips_total as number | undefined
  const shiftClosingCardExpected = shiftRecord.closing_card_expected as number | undefined
  const shiftClosingCardCounted = shiftRecord.closing_card_counted as number | undefined
  const shiftClosingCardDifference = shiftRecord.closing_card_difference as number | undefined
  const shiftInternalConsumptionCost = shiftRecord.internal_consumption_total_cost as number | undefined
  const shiftInternalConsumptionValue = shiftRecord.internal_consumption_total_value as number | undefined
  const shiftInternalConsumptionPaidValue = shiftRecord.internal_consumption_paid_value_total as number | undefined
  const shiftInternalConsumptionUnpaidValue = shiftRecord.internal_consumption_unpaid_value_total as number | undefined
  const shiftInternalConsumptionCount = shiftRecord.internal_consumption_count as number | undefined
  const shiftInternalConsumptionPaidCount = shiftRecord.internal_consumption_paid_count as number | undefined
  const shiftInternalConsumptionUnpaidCount = shiftRecord.internal_consumption_unpaid_count as number | undefined

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={onBack}>
        <IconArrowLeft className="h-4 w-4 mr-1" />
        {t("history.title")}
      </Button>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">
              {t("shift.number", { number: shift.shift_number })}
            </CardTitle>
            <Badge variant={shift.status === "open" ? "default" : "secondary"}>
              {shift.status === "open" ? t("shift.currentShift") : t("report.zReport")}
            </Badge>
          </div>
          <div className="space-y-1 text-sm text-muted-foreground">
            <div>
              {t("shift.openedBy")}: {shift.opened_by_name} &mdash;{" "}
              {new Date(shift.opened_at).toLocaleString(dateLocale(locale), {
                day: "2-digit",
                month: "2-digit",
                year: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </div>
            {shift.closed_at && (
              <div>
                {t("shift.closedBy")}: {shift.closed_by_name} &mdash;{" "}
                {new Date(shift.closed_at).toLocaleString(dateLocale(locale), {
                  day: "2-digit",
                  month: "2-digit",
                  year: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Sales summary */}
          {shift.total_sales !== undefined && (
            <SalesSummaryCard
              data={{
                subtotal: shift.subtotal ?? undefined,
                total_sales: shift.total_sales ?? 0,
                total_orders: shift.total_orders ?? 0,
                sales_cash: shift.sales_cash ?? 0,
                sales_card: shift.sales_card ?? 0,
                card_tips_total: shiftCardTipsTotal ?? 0,
                card_collected_total: shiftClosingCardExpected ?? (shift.sales_card ?? 0),
                sales_digital: shift.sales_digital ?? 0,
                cash_exits_total: shift.cash_exits_total ?? 0,
                cash_entries_total: shift.cash_entries_total ?? 0,
                refunds_total: shift.refunds_total ?? 0,
                refunds_cash: shift.refunds_cash ?? 0,
                discount_total: shift.discount_total ?? 0,
                discount_cash: shift.discount_cash ?? undefined,
                discount_card: shift.discount_card ?? undefined,
                total_tax: shift.total_tax ?? 0,
                internal_consumption_total_cost: shiftInternalConsumptionCost,
                internal_consumption_total_value: shiftInternalConsumptionValue,
                internal_consumption_count: shiftInternalConsumptionCount,
                internal_consumption_paid_value_total: shiftInternalConsumptionPaidValue,
                internal_consumption_unpaid_value_total: shiftInternalConsumptionUnpaidValue,
                internal_consumption_paid_count: shiftInternalConsumptionPaidCount,
                internal_consumption_unpaid_count: shiftInternalConsumptionUnpaidCount,
              }}
            />
          )}

          {/* Reconciliation */}
          {shift.closing_cash_expected !== undefined && (
            <div className="rounded-lg border p-4 space-y-2">
              <h4 className="text-sm font-semibold">
                {t("reconciliation.title")}
              </h4>
              <div className="space-y-1.5">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">
                    {t("reconciliation.openingCash")}
                  </span>
                  <span className="font-medium tabular-nums">
                    + {formatCurrency(shift.opening_cash)}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">
                    {t("reconciliation.salesCash")}
                  </span>
                  <span className="font-medium tabular-nums">
                    + {formatCurrency(shift.sales_cash ?? 0)}
                  </span>
                </div>
                {(shift.cash_entries_total ?? 0) > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground text-green-600">
                      {t("reconciliation.cashEntries")}
                    </span>
                    <span className="font-medium tabular-nums text-green-600">
                      + {formatCurrency(shift.cash_entries_total ?? 0)}
                    </span>
                  </div>
                )}
                {(shift.refunds_cash ?? 0) > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground text-red-600">
                      {t("reconciliation.refundsCash")}
                    </span>
                    <span className="font-medium tabular-nums text-red-600">
                      - {formatCurrency(shift.refunds_cash ?? 0)}
                    </span>
                  </div>
                )}
                {(shift.cash_exits_total ?? 0) > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground text-amber-600">
                      {t("reconciliation.cashExits")}
                    </span>
                    <span className="font-medium tabular-nums text-amber-600">
                      - {formatCurrency(shift.cash_exits_total ?? 0)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-3 mt-1 border-t-2 border-foreground/20">
                  <span className="font-bold text-base">
                    {t("reconciliation.expectedCash")}
                  </span>
                  <span className="font-bold text-xl tabular-nums">
                    {formatCurrency(shift.closing_cash_expected ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between text-sm pt-2">
                  <span className="text-muted-foreground">
                    {t("reconciliation.countedCash")}
                  </span>
                  <span className="font-medium tabular-nums">
                    {formatCurrency(shift.closing_cash_counted ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between text-sm pt-2 border-t">
                  <span className="font-semibold">
                    {t("reconciliation.difference")}
                  </span>
                  <span
                    className={cn(
                      "font-bold tabular-nums",
                      diff === 0
                        ? "text-green-600"
                        : diff > 0
                          ? "text-blue-600"
                          : "text-red-600"
                    )}
                  >
                    {diff === 0
                      ? t("reconciliation.balanced")
                      : diff > 0
                        ? `+${formatCurrency(diff)} (${t("reconciliation.surplus")})`
                    : `${formatCurrency(diff)} (${t("reconciliation.shortage")})`}
                  </span>
                </div>

                {shiftClosingCardExpected !== undefined && (
                  <>
                    <div className="pt-3 mt-2 border-t">
                      <h5 className="text-sm font-semibold mb-1.5">
                        {t("reconciliation.cardTitle")}
                      </h5>
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">
                            {t("reconciliation.salesCardSystem")}
                          </span>
                          <span className="font-medium tabular-nums">
                            {formatCurrency(shift.sales_card ?? 0)}
                          </span>
                        </div>
                        {(shiftCardTipsTotal ?? 0) > 0 && (
                          <div className="flex justify-between text-sm">
                            <span className="text-muted-foreground text-green-600">
                              {t("reconciliation.cardTips")}
                            </span>
                            <span className="font-medium tabular-nums text-green-600">
                              + {formatCurrency(shiftCardTipsTotal ?? 0)}
                            </span>
                          </div>
                        )}
                        <CardRefundsRow sales={shift.sales_card ?? 0} tips={shiftCardTipsTotal ?? 0} expected={shiftClosingCardExpected ?? 0} />
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">
                            {t("reconciliation.expectedCard")}
                          </span>
                          <span className="font-medium tabular-nums">
                            {formatCurrency(shiftClosingCardExpected ?? 0)}
                          </span>
                        </div>
                        {shiftClosingCardCounted !== undefined && (
                          <div className="flex justify-between text-sm">
                            <span className="text-muted-foreground">
                              {t("reconciliation.countedCard")}
                            </span>
                            <span className="font-medium tabular-nums">
                              {formatCurrency(shiftClosingCardCounted ?? 0)}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between text-sm pt-2 border-t">
                          <span className="font-semibold">
                            {t("reconciliation.cardDifference")}
                          </span>
                          <span
                            className={cn(
                              "font-bold tabular-nums",
                              (shiftClosingCardDifference ?? 0) === 0
                                ? "text-green-600"
                                : (shiftClosingCardDifference ?? 0) > 0
                                  ? "text-blue-600"
                                  : "text-red-600"
                            )}
                          >
                            {(shiftClosingCardDifference ?? 0) === 0
                              ? t("reconciliation.balanced")
                              : (shiftClosingCardDifference ?? 0) > 0
                                ? `+${formatCurrency(shiftClosingCardDifference ?? 0)} (${t("reconciliation.surplus")})`
                                : `${formatCurrency(shiftClosingCardDifference ?? 0)} (${t("reconciliation.shortage")})`}
                          </span>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Denomination breakdown */}
          {shift.cash_denomination_breakdown && (
            <div className="rounded-lg border p-4 space-y-2">
              <h4 className="text-sm font-semibold">
                {t("denomination.title")}
              </h4>
              <div className="grid grid-cols-2 gap-x-6 gap-y-1">
                {Object.entries(shift.cash_denomination_breakdown)
                  .filter(([, count]) => (count as number) > 0)
                  .map(([key, count]) => (
                    <div
                      key={key}
                      className="flex justify-between text-sm"
                    >
                      <span className="text-muted-foreground">
                        {t(`denomination.${key}`)}
                      </span>
                      <span className="font-medium tabular-nums">
                        x{count as number}
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Notes */}
          {shift.notes && (
            <div className="rounded-lg border p-4">
              <h4 className="text-sm font-semibold mb-1">
                {t("close.notes")}
              </h4>
              <p className="text-sm text-muted-foreground">{shift.notes}</p>
            </div>
          )}

          {/* Reports */}
          {shift.reports && shift.reports.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-sm font-semibold">
                {t("report.reports")}
              </h4>
              {(shift.reports as ShiftReport[]).map((report) => {
                const isExpanded = expandedReportId === report._id
                return (
                  <div key={report._id} className="rounded-lg border overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setExpandedReportId(isExpanded ? null : report._id)}
                      className="flex items-center gap-3 p-3 w-full text-left hover:bg-muted/50 transition-colors"
                    >
                      {report.report_type === "x" ? (
                        <IconFileReport className="h-5 w-5 text-blue-500 shrink-0" />
                      ) : (
                        <IconFileCheck className="h-5 w-5 text-green-500 shrink-0" />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium">
                            {report.report_type === "x"
                              ? t("report.xReport")
                              : t("report.zReport")}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {new Date(report.generated_at).toLocaleString(dateLocale(locale), {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {report.generated_by_name} &mdash;{" "}
                          {formatCurrency(report.total_sales)}
                        </div>
                      </div>
                      <IconChevronDown
                        className={cn(
                          "h-4 w-4 text-muted-foreground shrink-0 transition-transform duration-200",
                          isExpanded && "rotate-180"
                        )}
                      />
                    </button>

                    {isExpanded && (
                      <div className="border-t p-3 space-y-3">
                        {/* Sales Summary */}
                        <SalesSummaryCard
                          data={{
                            subtotal: report.subtotal ?? undefined,
                            total_sales: report.total_sales,
                            total_orders: report.total_orders,
                            sales_cash: report.sales_cash,
                            sales_card: report.sales_card,
                            card_tips_total: report.card_tips_total,
                            card_collected_total: report.expected_card ?? report.sales_card,
                            sales_digital: report.sales_digital,
                            cash_exits_total: report.cash_exits_total ?? 0,
                            cash_entries_total: report.cash_entries_total ?? 0,
                            refunds_total: report.refunds_total,
                            refunds_cash: report.refunds_cash,
                            discount_total: report.discount_total,
                            discount_cash: report.discount_cash,
                            discount_card: report.discount_card,
                            total_tax: report.total_tax,
                            internal_consumption_total_cost: report.internal_consumption_total_cost,
                            internal_consumption_total_value: report.internal_consumption_total_value,
                            internal_consumption_count: report.internal_consumption_count,
                            internal_consumption_paid_value_total: report.internal_consumption_paid_value_total,
                            internal_consumption_unpaid_value_total: report.internal_consumption_unpaid_value_total,
                            internal_consumption_paid_count: report.internal_consumption_paid_count,
                            internal_consumption_unpaid_count: report.internal_consumption_unpaid_count,
                            average_ticket: report.average_ticket,
                          }}
                        />

                        {/* Reconciliation (Z reports) */}
                        {report.expected_cash !== undefined && (
                          <div className="rounded-lg border p-4 space-y-2">
                            <h4 className="text-sm font-semibold">
                              {t("reconciliation.title")}
                            </h4>
                            <div className="space-y-1.5">
                              <div className="flex justify-between text-sm">
                                <span className="text-muted-foreground">
                                  {t("reconciliation.openingCash")}
                                </span>
                                <span className="font-medium tabular-nums">
                                  {formatCurrency(report.opening_cash ?? 0)}
                                </span>
                              </div>
                              <div className="flex justify-between text-sm">
                                <span className="text-muted-foreground">
                                  {t("reconciliation.expectedCash")}
                                </span>
                                <span className="font-medium tabular-nums">
                                  {formatCurrency(report.expected_cash ?? 0)}
                                </span>
                              </div>
                              {(report.cash_exits_total ?? 0) > 0 && (
                                <div className="flex justify-between text-sm">
                                  <span className="text-muted-foreground">
                                    {t("reconciliation.cashExits")}
                                  </span>
                                  <span className="font-medium tabular-nums text-amber-600">
                                    -{formatCurrency(report.cash_exits_total ?? 0)}
                                  </span>
                                </div>
                              )}
                              {report.counted_cash !== undefined && (
                                <div className="flex justify-between text-sm">
                                  <span className="text-muted-foreground">
                                    {t("reconciliation.countedCash")}
                                  </span>
                                  <span className="font-medium tabular-nums">
                                    {formatCurrency(report.counted_cash ?? 0)}
                                  </span>
                                </div>
                              )}
                              {report.difference !== undefined && (
                                <div className="flex justify-between text-sm pt-2 border-t">
                                  <span className="font-semibold">
                                    {t("reconciliation.difference")}
                                  </span>
                                  <span
                                    className={cn(
                                      "font-bold tabular-nums",
                                      report.difference === 0
                                        ? "text-green-600"
                                        : report.difference > 0
                                          ? "text-blue-600"
                                          : "text-red-600"
                                    )}
                                  >
                                    {report.difference === 0
                                      ? t("reconciliation.balanced")
                                      : report.difference > 0
                                        ? `+${formatCurrency(report.difference)} (${t("reconciliation.surplus")})`
                                        : `${formatCurrency(report.difference)} (${t("reconciliation.shortage")})`}
                                  </span>
                                </div>
                              )}

                              {report.expected_card !== undefined && (
                                <>
                                  <div className="pt-3 mt-2 border-t">
                                    <h5 className="text-sm font-semibold mb-1.5">
                                      {t("reconciliation.cardTitle")}
                                    </h5>
                                    <div className="space-y-1.5">
                                      <div className="flex justify-between text-sm">
                                        <span className="text-muted-foreground">
                                          {t("reconciliation.salesCardSystem")}
                                        </span>
                                        <span className="font-medium tabular-nums">
                                          {formatCurrency(report.sales_card)}
                                        </span>
                                      </div>
                                      {(report.card_tips_total ?? 0) > 0 && (
                                        <div className="flex justify-between text-sm">
                                          <span className="text-muted-foreground text-green-600">
                                            {t("reconciliation.cardTips")}
                                          </span>
                                          <span className="font-medium tabular-nums text-green-600">
                                            + {formatCurrency(report.card_tips_total ?? 0)}
                                          </span>
                                        </div>
                                      )}
                                      <CardRefundsRow sales={report.sales_card} tips={report.card_tips_total ?? 0} expected={report.expected_card ?? 0} />
                                      <div className="flex justify-between text-sm">
                                        <span className="text-muted-foreground">
                                          {t("reconciliation.expectedCard")}
                                        </span>
                                        <span className="font-medium tabular-nums">
                                          {formatCurrency(report.expected_card ?? 0)}
                                        </span>
                                      </div>
                                      {report.counted_card !== undefined && (
                                        <div className="flex justify-between text-sm">
                                          <span className="text-muted-foreground">
                                            {t("reconciliation.countedCard")}
                                          </span>
                                          <span className="font-medium tabular-nums">
                                            {formatCurrency(report.counted_card ?? 0)}
                                          </span>
                                        </div>
                                      )}
                                      {report.card_difference !== undefined && (
                                        <div className="flex justify-between text-sm pt-2 border-t">
                                          <span className="font-semibold">
                                            {t("reconciliation.cardDifference")}
                                          </span>
                                          <span
                                            className={cn(
                                              "font-bold tabular-nums",
                                              report.card_difference === 0
                                                ? "text-green-600"
                                                : report.card_difference > 0
                                                  ? "text-blue-600"
                                                  : "text-red-600"
                                            )}
                                          >
                                            {report.card_difference === 0
                                              ? t("reconciliation.balanced")
                                              : report.card_difference > 0
                                                ? `+${formatCurrency(report.card_difference)} (${t("reconciliation.surplus")})`
                                                : `${formatCurrency(report.card_difference)} (${t("reconciliation.shortage")})`}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Denomination breakdown (Z reports) */}
                        {report.cash_denomination_breakdown && (
                          <div className="rounded-lg border p-4 space-y-2">
                            <h4 className="text-sm font-semibold">
                              {t("denomination.title")}
                            </h4>
                            <div className="grid grid-cols-2 gap-x-6 gap-y-1">
                              {Object.entries(report.cash_denomination_breakdown)
                                .filter(([, count]) => (count as number) > 0)
                                .map(([key, count]) => (
                                  <div
                                    key={key}
                                    className="flex justify-between text-sm"
                                  >
                                    <span className="text-muted-foreground">
                                      {t(`denomination.${key}`)}
                                    </span>
                                    <span className="font-medium tabular-nums">
                                      x{count as number}
                                    </span>
                                  </div>
                                ))}
                            </div>
                          </div>
                        )}

                        {/* Notes */}
                        {report.notes && (
                          <div className="rounded-lg border p-4">
                            <h4 className="text-sm font-semibold mb-1">
                              {t("close.notes")}
                            </h4>
                            <p className="text-sm text-muted-foreground">{report.notes}</p>
                          </div>
                        )}

                        {/* Print button */}
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full"
                          onClick={(e) => {
                            e.stopPropagation()
                            printReport(report, shift, {
                              reportType: report.report_type === "x" ? t("report.xReport") : t("report.zReport"),
                              shiftNumber: t("shift.number", { number: shift.shift_number }),
                              generatedBy: t("report.generatedBy"),
                              generatedAt: t("report.generatedAt"),
                              salesSummary: t("sales.salesSummary"),
                              totalSales: t("sales.totalSales"),
                              totalOrders: t("sales.totalOrders"),
                              subtotal: t("sales.subtotal"),
                              discounts: t("sales.discounts"),
                              netTotal: t("sales.netTotal"),
                              paymentBreakdown: t("sales.paymentBreakdown"),
                              salesCash: t("sales.salesCash"),
                              salesCard: t("sales.salesCard"),
                              salesDigital: t("sales.salesDigital"),
                              cashExits: t("sales.cashExits"),
                              internalConsumptionCost: t("sales.internalConsumptionCost"),
                              internalConsumptionValue: t("sales.internalConsumptionValue"),
                              internalConsumptionPaidValue: t("sales.internalConsumptionPaidValue"),
                              internalConsumptionUnpaidValue: t("sales.internalConsumptionUnpaidValue"),
                              refunds: t("sales.refunds"),
                              tax: t("sales.tax"),
                              averageTicket: t("sales.averageTicket"),
                              reconciliation: t("reconciliation.title"),
                              cardReconciliation: t("reconciliation.cardTitle"),
                              salesCardSystem: t("reconciliation.salesCardSystem"),
                              cardTips: t("reconciliation.cardTips"),
                              expectedCard: t("reconciliation.expectedCard"),
                              refundsCard: t("reconciliation.refundsCard"),
                              countedCard: t("reconciliation.countedCard"),
                              cardDifference: t("reconciliation.cardDifference"),
                              openingCash: t("reconciliation.openingCash"),
                              expectedCash: t("reconciliation.expectedCash"),
                              countedCash: t("reconciliation.countedCash"),
                              difference: t("reconciliation.difference"),
                              balanced: t("reconciliation.balanced"),
                              surplus: t("reconciliation.surplus"),
                              shortage: t("reconciliation.shortage"),
                              denominationTitle: t("denomination.title"),
                              notes: t("close.notes"),
                              print: t("report.print"),
                            }, locale)
                          }}
                        >
                          <IconPrinter className="h-4 w-4 mr-1" />
                          {t("report.print")}
                        </Button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

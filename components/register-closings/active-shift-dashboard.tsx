"use client"

import { useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { formatCurrency } from "@/lib/utils/currency"
import { dateLocale } from "@/lib/utils/date-fns-locale"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { IconFileReport, IconDoorExit, IconClock } from "@tabler/icons-react"
import { SalesSummaryCard } from "./sales-summary-card"
import { XReportDialog } from "./x-report-dialog"
import { ZCloseDialog } from "./z-close-dialog"
import { useShiftSalesSummary, useShiftReports } from "@/lib/hooks/use-register-shifts"
import { Doc } from "@/convex/_generated/dataModel"
import { CardRefundsRow } from "./card-refunds-row"

interface ActiveShiftDashboardProps {
  shift: Doc<"register_shifts">
  restaurantId: string
}

function formatDuration(ms: number): string {
  const hours = Math.floor(ms / (1000 * 60 * 60))
  const minutes = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60))
  if (hours > 0) {
    return `${hours}h ${minutes}m`
  }
  return `${minutes}m`
}

export function ActiveShiftDashboard({
  shift,
  restaurantId,
}: ActiveShiftDashboardProps) {
  const t = useTranslations("registerClosings")
  const locale = useLocale()
  const { summary, isLoading } = useShiftSalesSummary(
    restaurantId,
    shift._id
  )
  const { reports } = useShiftReports(shift._id)
  const [xReportOpen, setXReportOpen] = useState(false)
  const [zCloseOpen, setZCloseOpen] = useState(false)

  const xReport = reports.find((r) => r.report_type === "x")
  const hasXReport = !!xReport

  const duration = Date.now() - shift.opened_at
  const salesCash = summary?.sales_cash ?? 0
  const salesCard = summary?.sales_card ?? 0
  const cardTips = summary?.card_tips_total ?? 0
  const cashEntries = summary?.cash_entries_total ?? 0
  const refundsCash = summary?.refunds_cash ?? 0
  const cashExits = summary?.cash_exits_total ?? 0
  const expectedCash =
    shift.opening_cash +
    salesCash +
    cashEntries -
    refundsCash -
    cashExits
  const expectedCard = summary?.card_collected_total ?? (salesCard + cardTips)

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CardTitle className="text-base">
                {t("shift.number", { number: shift.shift_number })}
              </CardTitle>
              <Badge variant="default" className="text-xs">
                {t("shift.currentShift")}
              </Badge>
            </div>
            <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <IconClock className="h-4 w-4" />
              <span>{formatDuration(duration)}</span>
            </div>
          </div>
          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            <span>
              {t("shift.openedAt")}:{" "}
              {new Date(shift.opened_at).toLocaleTimeString(dateLocale(locale), {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
            <span>
              {t("reconciliation.openingCash")}:{" "}
              {formatCurrency(shift.opening_cash)}
            </span>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Live sales summary */}
          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-6 bg-muted rounded animate-pulse"
                />
              ))}
            </div>
          ) : summary ? (
            <SalesSummaryCard data={{ ...summary, average_ticket: summary.average_ticket }} />
          ) : (
            <p className="text-sm text-muted-foreground text-center py-4">
              {t("sales.totalOrders")}: 0
            </p>
          )}

          {/* Expected closing amounts preview */}
          {isLoading ? (
            <div className="rounded-lg border p-4 space-y-2">
              <div className="h-4 w-40 bg-muted rounded animate-pulse" />
              <div className="h-4 w-full bg-muted rounded animate-pulse" />
              <div className="h-4 w-full bg-muted rounded animate-pulse" />
              <div className="h-6 w-36 bg-muted rounded animate-pulse ml-auto" />
            </div>
          ) : (
            <div className="rounded-lg border p-4 space-y-3">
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
                    + {formatCurrency(salesCash)}
                  </span>
                </div>
                {cashEntries > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground text-green-600">
                      {t("reconciliation.cashEntries")}
                    </span>
                    <span className="font-medium tabular-nums text-green-600">
                      + {formatCurrency(cashEntries)}
                    </span>
                  </div>
                )}
                {refundsCash > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground text-red-600">
                      {t("reconciliation.refundsCash")}
                    </span>
                    <span className="font-medium tabular-nums text-red-600">
                      - {formatCurrency(refundsCash)}
                    </span>
                  </div>
                )}
                {cashExits > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground text-amber-600">
                      {t("reconciliation.cashExits")}
                    </span>
                    <span className="font-medium tabular-nums text-amber-600">
                      - {formatCurrency(cashExits)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-3 mt-1 border-t-2 border-foreground/20">
                  <span className="font-bold text-base">
                    {t("reconciliation.expectedCash")}
                  </span>
                  <span className="font-bold text-xl tabular-nums">
                    {formatCurrency(expectedCash)}
                  </span>
                </div>
              </div>

              <div className="pt-3 mt-2 border-t space-y-1.5">
                <h5 className="text-sm font-semibold">
                  {t("reconciliation.cardTitle")}
                </h5>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">
                    {t("reconciliation.salesCardSystem")}
                  </span>
                  <span className="font-medium tabular-nums">
                    {formatCurrency(salesCard)}
                  </span>
                </div>
                {cardTips > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground text-green-600">
                      {t("reconciliation.cardTips")}
                    </span>
                    <span className="font-medium tabular-nums text-green-600">
                      + {formatCurrency(cardTips)}
                    </span>
                  </div>
                )}
                <CardRefundsRow sales={salesCard} tips={cardTips} expected={expectedCard} />
                <div className="flex justify-between items-center pt-3 mt-1 border-t-2 border-foreground/20">
                  <span className="font-bold text-base">
                    {t("reconciliation.expectedCard")}
                  </span>
                  <span className="font-bold text-xl tabular-nums">
                    {formatCurrency(expectedCard)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Last X Report snapshot */}
          {xReport && (
            <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-900/10 p-3 space-y-1">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <IconFileReport className="h-4 w-4 text-blue-500" />
                  <span className="text-sm font-medium">{t("report.lastXReport")}</span>
                </div>
                <span className="text-xs text-muted-foreground">
                  {new Date(xReport.generated_at).toLocaleTimeString(dateLocale(locale), {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div>
                  <span className="text-muted-foreground">{t("sales.totalSales")}</span>
                  <p className="font-medium tabular-nums">{formatCurrency(xReport.total_sales)}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">{t("sales.totalOrders")}</span>
                  <p className="font-medium tabular-nums">{xReport.total_orders}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">{t("sales.salesCash")}</span>
                  <p className="font-medium tabular-nums">{formatCurrency(xReport.sales_cash)}</p>
                </div>
              </div>
            </div>
          )}

          {/* Action buttons */}
          <div className="flex gap-2 pt-2">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => setXReportOpen(true)}
            >
              <IconFileReport className="h-4 w-4 mr-2" />
              {hasXReport ? t("report.updateX") : t("report.generateX")}
            </Button>
            <Button
              variant="destructive"
              className="flex-1"
              onClick={() => setZCloseOpen(true)}
            >
              <IconDoorExit className="h-4 w-4 mr-2" />
              {t("shift.closeShift")}
            </Button>
          </div>
        </CardContent>
      </Card>

      <XReportDialog
        open={xReportOpen}
        onOpenChange={setXReportOpen}
        restaurantId={restaurantId}
        shiftId={shift._id}
        summary={summary}
      />

      <ZCloseDialog
        open={zCloseOpen}
        onOpenChange={setZCloseOpen}
        restaurantId={restaurantId}
        shift={shift}
        summary={summary}
      />
    </>
  )
}

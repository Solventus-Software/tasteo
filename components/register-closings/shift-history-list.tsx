"use client"

import { useLocale, useTranslations } from "next-intl"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/utils/currency"
import { dateLocale } from "@/lib/utils/date-fns-locale"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { IconHistory } from "@tabler/icons-react"

interface ShiftHistoryItem {
  _id: string
  shift_number: number
  opened_at: number
  closed_at?: number
  total_sales?: number
  closing_difference?: number
  closed_by_name?: string
}

interface ShiftHistoryListProps {
  shifts: ShiftHistoryItem[]
  isLoading: boolean
  onSelectShift: (shiftId: string) => void
}

export function ShiftHistoryList({
  shifts,
  isLoading,
  onSelectShift,
}: ShiftHistoryListProps) {
  const t = useTranslations("registerClosings.history")
  const locale = useLocale()

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-16 bg-muted rounded animate-pulse"
              />
            ))}
          </div>
        </CardContent>
      </Card>
    )
  }

  if (shifts.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8">
            <IconHistory className="h-10 w-10 text-muted-foreground mx-auto mb-2" />
            <p className="text-sm font-medium text-muted-foreground">
              {t("noHistory")}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {t("noHistoryDescription")}
            </p>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("title")}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-1">
          {shifts.map((shift) => {
            const diff = shift.closing_difference ?? 0

            return (
              <button
                key={shift._id}
                onClick={() => onSelectShift(shift._id)}
                className="w-full text-left rounded-lg border p-3 hover:bg-muted/50 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-sm font-medium">
                      #{shift.shift_number}
                    </span>
                    <span className="text-sm text-muted-foreground ml-2">
                      {new Date(shift.opened_at).toLocaleDateString(dateLocale(locale), {
                        day: "2-digit",
                        month: "2-digit",
                        year: "2-digit",
                      })}
                    </span>
                  </div>
                  <span className="text-sm font-semibold tabular-nums">
                    {formatCurrency(shift.total_sales ?? 0)}
                  </span>
                </div>
                <div className="flex items-center justify-between mt-1">
                  <span className="text-xs text-muted-foreground">
                    {shift.closed_by_name}
                  </span>
                  <span
                    className={cn(
                      "text-xs font-medium tabular-nums",
                      diff === 0
                        ? "text-green-600"
                        : diff > 0
                          ? "text-blue-600"
                          : "text-red-600"
                    )}
                  >
                    {diff === 0
                      ? "0,00 \u20AC"
                      : diff > 0
                        ? `+${formatCurrency(diff)}`
                        : formatCurrency(diff)}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}

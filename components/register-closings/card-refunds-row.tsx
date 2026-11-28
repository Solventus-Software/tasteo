"use client"

import { useTranslations } from "next-intl"
import { formatCurrency } from "@/lib/utils/currency"

/** Card money given back in the shift: what makes the expected total smaller than sales plus tips. */
export function cardRefunds(sales: number, tips: number, expected: number): number {
  return Math.max(0, sales + tips - expected)
}

export function CardRefundsRow({ sales, tips, expected }: { sales: number; tips: number; expected: number }) {
  const t = useTranslations("registerClosings")
  const refunds = cardRefunds(sales, tips, expected)
  if (refunds === 0) return null
  return (
    <div className="flex justify-between text-sm">
      <span className="text-red-600">{t("reconciliation.refundsCard")}</span>
      <span className="font-medium tabular-nums text-red-600">- {formatCurrency(refunds)}</span>
    </div>
  )
}

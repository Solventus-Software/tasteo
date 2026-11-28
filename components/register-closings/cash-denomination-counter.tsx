"use client"

import { useCallback } from "react"
import { useTranslations } from "next-intl"
import { formatCurrency } from "@/lib/utils/currency"
import { IconMinus, IconPlus } from "@tabler/icons-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

export type CashDenominationBreakdown = {
  bill_500: number
  bill_200: number
  bill_100: number
  bill_50: number
  bill_20: number
  bill_10: number
  bill_5: number
  coin_2: number
  coin_1: number
  coin_050: number
  coin_020: number
  coin_010: number
  coin_005: number
  coin_002: number
  coin_001: number
}

export const EMPTY_BREAKDOWN: CashDenominationBreakdown = {
  bill_500: 0,
  bill_200: 0,
  bill_100: 0,
  bill_50: 0,
  bill_20: 0,
  bill_10: 0,
  bill_5: 0,
  coin_2: 0,
  coin_1: 0,
  coin_050: 0,
  coin_020: 0,
  coin_010: 0,
  coin_005: 0,
  coin_002: 0,
  coin_001: 0,
}

const BILLS: { key: keyof CashDenominationBreakdown; cents: number }[] = [
  { key: "bill_500", cents: 50000 },
  { key: "bill_200", cents: 20000 },
  { key: "bill_100", cents: 10000 },
  { key: "bill_50", cents: 5000 },
  { key: "bill_20", cents: 2000 },
  { key: "bill_10", cents: 1000 },
  { key: "bill_5", cents: 500 },
]

const COINS: { key: keyof CashDenominationBreakdown; cents: number }[] = [
  { key: "coin_2", cents: 200 },
  { key: "coin_1", cents: 100 },
  { key: "coin_050", cents: 50 },
  { key: "coin_020", cents: 20 },
  { key: "coin_010", cents: 10 },
  { key: "coin_005", cents: 5 },
  { key: "coin_002", cents: 2 },
  { key: "coin_001", cents: 1 },
]

export function calculateTotal(breakdown: CashDenominationBreakdown): number {
  let total = 0
  for (const bill of BILLS) {
    total += breakdown[bill.key] * bill.cents
  }
  for (const coin of COINS) {
    total += breakdown[coin.key] * coin.cents
  }
  return total
}

interface CashDenominationCounterProps {
  value: CashDenominationBreakdown
  onChange: (value: CashDenominationBreakdown) => void
  disabled?: boolean
}

export function CashDenominationCounter({
  value,
  onChange,
  disabled = false,
}: CashDenominationCounterProps) {
  const t = useTranslations("registerClosings.denomination")
  const total = calculateTotal(value)

  const handleChange = useCallback(
    (key: keyof CashDenominationBreakdown, delta: number) => {
      const newCount = Math.max(0, value[key] + delta)
      onChange({ ...value, [key]: newCount })
    },
    [value, onChange]
  )

  const handleDirectInput = useCallback(
    (key: keyof CashDenominationBreakdown, rawValue: string) => {
      const parsed = parseInt(rawValue, 10)
      const newCount = isNaN(parsed) ? 0 : Math.max(0, parsed)
      onChange({ ...value, [key]: newCount })
    },
    [value, onChange]
  )

  const renderRow = (
    key: keyof CashDenominationBreakdown,
    cents: number
  ) => {
    const count = value[key]
    const subtotal = count * cents

    return (
      <div
        key={key}
        className="flex items-center gap-1.5"
      >
        <span className="text-sm font-medium w-10 text-right shrink-0">
          {t(key)}
        </span>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-7 w-7 shrink-0"
            disabled={disabled || count === 0}
            onClick={() => handleChange(key, -1)}
          >
            <IconMinus className="h-3 w-3" />
          </Button>
          <Input
            type="number"
            min={0}
            value={count || ""}
            placeholder="0"
            disabled={disabled}
            onChange={(e) => handleDirectInput(key, e.target.value)}
            onFocus={(e) => e.target.select()}
            className="h-7 w-14 text-center text-sm font-mono tabular-nums px-1 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-7 w-7 shrink-0"
            disabled={disabled}
            onClick={() => handleChange(key, 1)}
          >
            <IconPlus className="h-3 w-3" />
          </Button>
        </div>
        <span className="text-xs text-muted-foreground w-16 text-right tabular-nums shrink-0">
          {subtotal > 0 ? formatCurrency(subtotal) : "-"}
        </span>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
        {/* Bills */}
        <div>
          <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1.5">
            {t("bills")}
          </h4>
          <div className="space-y-1">
            {BILLS.map((bill) => renderRow(bill.key, bill.cents))}
          </div>
        </div>

        {/* Coins */}
        <div>
          <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1.5">
            {t("coins")}
          </h4>
          <div className="space-y-1">
            {COINS.map((coin) => renderRow(coin.key, coin.cents))}
          </div>
        </div>
      </div>

      {/* Total */}
      <div className="pt-3 border-t">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold">{t("total")}</span>
          <span className="text-lg font-bold tabular-nums">
            {formatCurrency(total)}
          </span>
        </div>
      </div>
    </div>
  )
}

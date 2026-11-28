"use client"

import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/utils/currency"

/** Cents for "fixed", hundredths of a percent for "percent" */
export const DISCOUNT_PRESETS = {
  fixed: [500, 1000, 2000, 5000],
  percent: [500, 1000, 1500, 2000],
} as const

interface DiscountPresetsProps {
  type: "fixed" | "percent"
  value: number
  onSelect: (value: number) => void
}

/**
 * Discount shortcuts. Round, dashed and with a minus sign, because the cash
 * buttons offer the same amounts (5, 10, 20, 50) as solid rectangles.
 */
export function DiscountPresets({ type, value, onSelect }: DiscountPresetsProps) {
  return DISCOUNT_PRESETS[type].map((preset) => (
    <button
      key={preset}
      type="button"
      onClick={() => onSelect(preset)}
      aria-pressed={value === preset}
      className={cn(
        "min-h-10 px-3.5 rounded-full border-2 border-dashed text-xs md:text-sm font-semibold tabular-nums transition-colors",
        value === preset
          ? "border-solid bg-orange-600 border-orange-600 text-white"
          : "bg-white text-orange-700 border-orange-300 hover:bg-orange-50 dark:bg-[var(--color-card)] dark:text-orange-300 dark:border-orange-700 dark:hover:bg-orange-900/20"
      )}
    >
      −{type === "fixed" ? formatCurrency(preset) : `${preset / 100} %`}
    </button>
  ))
}

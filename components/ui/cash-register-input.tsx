"use client"

import { useState, useCallback, useRef, useEffect } from "react"
import { msg } from "@/lib/i18n/msg"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/utils/currency"
import { Button } from "@/components/ui/button"
import { IconRefresh, IconEqual } from "@tabler/icons-react"

/**
 * Euro denominations in cents
 * Ordered by value descending for natural display
 */
const EURO_BILLS = [
  { cents: 50000, label: "€500" },
  { cents: 20000, label: "€200" },
  { cents: 10000, label: "€100" },
  { cents: 5000, label: "€50" },
  { cents: 2000, label: "€20" },
  { cents: 1000, label: "€10" },
  { cents: 500, label: "€5" },
] as const

const EURO_COINS = [
  { cents: 200, label: "€2" },
  { cents: 100, label: "€1" },
  { cents: 50, label: "50c" },
  { cents: 20, label: "20c" },
  { cents: 10, label: "10c" },
  { cents: 5, label: "5c" },
  { cents: 2, label: "2c" },
  { cents: 1, label: "1c" },
] as const

/**
 * Round-up options in cents
 */
const ROUND_UP_OPTIONS = [
  { cents: 500, label: "€5" },
  { cents: 1000, label: "€10" },
  { cents: 2000, label: "€20" },
  { cents: 5000, label: "€50" },
] as const

/**
 * Breakpoint for switching between 3 and 4 columns
 * Below this width, grids use 3 columns for better button sizing
 */
const COMPACT_WIDTH_THRESHOLD = 320

/**
 * Default labels for the cash register
 */
const getDefaultLabels = () => ({
  totalDue: msg("A pagar"),
  received: msg("Recibido"),
  change: msg("Cambio"),
  clear: msg("Limpiar"),
  exact: msg("Exacto"),
  bills: msg("Billetes"),
  coins: msg("Monedas"),
  tapToAddHoldToSubtract: msg("Toca para sumar, mantén pulsado para restar"),
})

export interface CashRegisterLabels {
  totalDue?: string
  received?: string
  change?: string
  clear?: string
  exact?: string
  bills?: string
  coins?: string
  tapToAddHoldToSubtract?: string
}

interface CashRegisterInputProps {
  /** Total amount due in cents */
  totalDue: number
  /** Callback when the received amount changes (in cents) */
  onAmountChange: (cents: number) => void
  /** Whether the input is disabled */
  disabled?: boolean
  /** Additional class names */
  className?: string
  /** Current received amount in cents (controlled) */
  value?: number
  /** Custom labels for localization */
  labels?: CashRegisterLabels
}

/**
 * CashRegisterInput - A touch-friendly interface for cash payment handling
 *
 * Staff tap bill and coin buttons to count what the customer gave them.
 * Supports quick actions like "Exact" and round-up buttons for common scenarios.
 * Long-press on any denomination to subtract (for corrections).
 *
 * @example
 * ```tsx
 * <CashRegisterInput
 *   totalDue={4150} // 41.50€
 *   onAmountChange={(cents) => setCashReceived(cents)}
 *   value={cashReceived}
 * />
 * ```
 */
export function CashRegisterInput({
  totalDue,
  onAmountChange,
  disabled = false,
  className,
  value,
  labels: customLabels,
}: CashRegisterInputProps) {
  // Merge custom labels with defaults
  const labels = { ...getDefaultLabels(), ...customLabels }

  // Internal state for uncontrolled mode
  const [internalAmount, setInternalAmount] = useState(0)

  // Track container width for responsive grid columns
  const containerRef = useRef<HTMLDivElement>(null)
  const [isCompact, setIsCompact] = useState(false)

  // Observe container width to switch between 3 and 4 column grids
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const width = entry.contentRect.width
        setIsCompact(width < COMPACT_WIDTH_THRESHOLD)
      }
    })

    resizeObserver.observe(container)
    return () => resizeObserver.disconnect()
  }, [])

  // Use controlled value if provided, otherwise use internal state
  const receivedAmount = value !== undefined ? value : internalAmount

  // Long press handling
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isLongPress = useRef(false)

  const updateAmount = useCallback((newAmount: number) => {
    const clampedAmount = Math.max(0, newAmount)
    if (value === undefined) {
      setInternalAmount(clampedAmount)
    }
    onAmountChange(clampedAmount)

    // Trigger haptic feedback if available
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate(10)
    }
  }, [value, onAmountChange])

  const addDenomination = useCallback((cents: number) => {
    updateAmount(receivedAmount + cents)
  }, [receivedAmount, updateAmount])

  const subtractDenomination = useCallback((cents: number) => {
    updateAmount(receivedAmount - cents)
  }, [receivedAmount, updateAmount])

  const handleClear = useCallback(() => {
    updateAmount(0)
  }, [updateAmount])

  const handleExact = useCallback(() => {
    updateAmount(totalDue)
  }, [totalDue, updateAmount])

  const handleRoundUp = useCallback((roundTo: number) => {
    const roundedUp = Math.ceil(totalDue / roundTo) * roundTo
    // Only set if it's actually higher than current total
    if (roundedUp >= totalDue) {
      updateAmount(roundedUp)
    }
  }, [totalDue, updateAmount])

  // Long press handlers for subtracting
  const handleTouchStart = useCallback((cents: number) => {
    isLongPress.current = false
    longPressTimer.current = setTimeout(() => {
      isLongPress.current = true
      subtractDenomination(cents)
      // Stronger haptic for subtract
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        navigator.vibrate(30)
      }
    }, 500) // 500ms for long press
  }, [subtractDenomination])

  const handleTouchEnd = useCallback((cents: number) => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
    // Only add if it wasn't a long press
    if (!isLongPress.current) {
      addDenomination(cents)
    }
    isLongPress.current = false
  }, [addDenomination])

  const handleTouchCancel = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
    isLongPress.current = false
  }, [])

  // Calculate change
  const change = receivedAmount - totalDue
  const hasEnough = change >= 0
  const hasReceived = receivedAmount > 0

  return (
    <div ref={containerRef} className={cn("space-y-3", className)}>
      {/* Received amount and change display */}
      <div className="p-3 sm:p-4 rounded-xl bg-gradient-to-br from-gray-50 to-gray-100 dark:from-[var(--color-muted)] dark:to-[var(--color-muted)] border-2 border-gray-200 dark:border-[var(--color-border)]">
        <div className="flex justify-between items-center mb-2">
          <span className="text-sm text-gray-600 dark:text-muted-foreground">
            {labels.totalDue}:
          </span>
          <span className="text-sm font-medium text-gray-900 dark:text-foreground">
            {formatCurrency(totalDue)}
          </span>
        </div>

        <div className="flex justify-between items-center mb-2">
          <span className="text-sm text-gray-600 dark:text-muted-foreground">
            {labels.received}:
          </span>
          <span className="text-lg font-bold text-gray-900 dark:text-foreground">
            {formatCurrency(receivedAmount)}
          </span>
        </div>

        <div className="flex justify-between items-center pt-2 border-t border-gray-300 dark:border-[var(--color-border)]">
          <span className="text-sm font-medium text-gray-900 dark:text-foreground">
            {labels.change}:
          </span>
          <span className={cn(
            "text-xl font-bold",
            hasEnough ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"
          )}>
            {hasEnough ? formatCurrency(change) : `-${formatCurrency(Math.abs(change))}`}
          </span>
        </div>
      </div>

      {/* Quick action buttons - flex-wrap ensures they don't overflow */}
      <div className="flex gap-2 flex-wrap items-center">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleClear}
          disabled={disabled || !hasReceived}
          className="flex-shrink-0 h-9 px-3"
        >
          <IconRefresh className="h-4 w-4 mr-1.5" />
          <span className="text-sm">{labels.clear}</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleExact}
          disabled={disabled}
          className="flex-shrink-0 h-9 px-3"
        >
          <IconEqual className="h-4 w-4 mr-1.5" />
          <span className="text-sm">{labels.exact}</span>
        </Button>

        {/* Round-up buttons - wrap to new line if needed */}
        <div className="flex gap-1 flex-wrap">
          {ROUND_UP_OPTIONS.map((option) => {
            const roundedUp = Math.ceil(totalDue / option.cents) * option.cents
            // Only show if rounded value is higher than totalDue
            if (roundedUp <= totalDue) return null

            return (
              <Button
                key={option.cents}
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleRoundUp(option.cents)}
                disabled={disabled}
                className="text-xs px-2 h-8"
                title={formatCurrency(roundedUp)}
              >
                ↑{option.label}
              </Button>
            )
          })}
        </div>
      </div>

      {/* Bills - Larger buttons with responsive grid */}
      <div className="space-y-1.5">
        <span className="text-xs font-medium text-gray-500 dark:text-muted-foreground uppercase tracking-wide">
          {labels.bills}
        </span>
        <div className={cn(
          "grid gap-1.5 sm:gap-2",
          isCompact ? "grid-cols-3" : "grid-cols-4"
        )}>
          {EURO_BILLS.map((bill) => (
            <button
              key={bill.cents}
              type="button"
              disabled={disabled}
              onTouchStart={() => handleTouchStart(bill.cents)}
              onTouchEnd={() => handleTouchEnd(bill.cents)}
              onTouchCancel={handleTouchCancel}
              onMouseDown={() => handleTouchStart(bill.cents)}
              onMouseUp={() => handleTouchEnd(bill.cents)}
              onMouseLeave={handleTouchCancel}
              className={cn(
                "h-12 sm:h-14 rounded-lg font-bold text-base sm:text-lg transition-all",
                "bg-green-50 hover:bg-green-100 active:bg-green-200",
                "dark:bg-green-900/20 dark:hover:bg-green-900/30 dark:active:bg-green-900/40",
                "text-green-800 dark:text-green-200",
                "border-2 border-green-200 dark:border-green-700",
                "shadow-sm hover:shadow active:shadow-inner",
                "disabled:opacity-50 disabled:cursor-not-allowed",
                "select-none touch-manipulation",
                // Ensure minimum touch target of 44px
                "min-h-[44px]"
              )}
            >
              {bill.label}
            </button>
          ))}
        </div>
      </div>

      {/* Coins - Responsive grid matching bills */}
      <div className="space-y-1.5">
        <span className="text-xs font-medium text-gray-500 dark:text-muted-foreground uppercase tracking-wide">
          {labels.coins}
        </span>
        <div className={cn(
          "grid gap-1.5 sm:gap-2",
          isCompact ? "grid-cols-3" : "grid-cols-4"
        )}>
          {EURO_COINS.map((coin) => (
            <button
              key={coin.cents}
              type="button"
              disabled={disabled}
              onTouchStart={() => handleTouchStart(coin.cents)}
              onTouchEnd={() => handleTouchEnd(coin.cents)}
              onTouchCancel={handleTouchCancel}
              onMouseDown={() => handleTouchStart(coin.cents)}
              onMouseUp={() => handleTouchEnd(coin.cents)}
              onMouseLeave={handleTouchCancel}
              className={cn(
                "h-10 sm:h-11 rounded-lg font-semibold text-sm sm:text-base transition-all",
                "bg-amber-50 hover:bg-amber-100 active:bg-amber-200",
                "dark:bg-amber-900/20 dark:hover:bg-amber-900/30 dark:active:bg-amber-900/40",
                "text-amber-800 dark:text-amber-200",
                "border-2 border-amber-200 dark:border-amber-700",
                "shadow-sm hover:shadow active:shadow-inner",
                "disabled:opacity-50 disabled:cursor-not-allowed",
                "select-none touch-manipulation",
                // Ensure minimum touch target of 44px
                "min-h-[44px]"
              )}
            >
              {coin.label}
            </button>
          ))}
        </div>
      </div>

      {/* Helper text - uses text-wrap for narrow widths */}
      <p className="text-[11px] sm:text-xs text-gray-400 dark:text-muted-foreground text-center text-balance leading-tight">
        {labels.tapToAddHoldToSubtract}
      </p>
    </div>
  )
}

export default CashRegisterInput

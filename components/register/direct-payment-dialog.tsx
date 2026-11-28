"use client"

import { useEffect, useMemo, useState } from "react"
import { IconBackspace, IconCash, IconChevronDown, IconCreditCard, IconDiscount2 } from "@tabler/icons-react"
import { useTranslations } from "next-intl"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/utils/currency"
import { DiscountPresets } from "./discount-presets"
import { renderUnifiedPaymentModalShell } from "./unified-payment-modal-shell"

interface DirectPaymentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  totalAmount: number
  paymentMethod: "cash" | "card"
  onPaymentMethodChange: (method: "cash" | "card") => void
  cashReceivedCents: number
  onCashReceivedChange: (cents: number) => void
  isPending: boolean
  onConfirm: (discountAmount?: number) => void | Promise<void>
}

/**
 * Direct payment flow for standalone/new-sale orders.
 * Uses the same fullscreen shell as the unified payment modal
 * while keeping order-level processPayment behavior.
 */
export function DirectPaymentDialog({
  open,
  onOpenChange,
  totalAmount,
  paymentMethod,
  onPaymentMethodChange,
  cashReceivedCents,
  onCashReceivedChange,
  isPending,
  onConfirm,
}: DirectPaymentDialogProps) {
  const t = useTranslations("register")
  const tPartial = useTranslations("register.partialPayment")
  const tp = useTranslations("registerPayments")
  const [showDiscount, setShowDiscount] = useState(false)
  const [discountType, setDiscountType] = useState<"fixed" | "percent">("fixed")
  const [discountInputCents, setDiscountInputCents] = useState(0)
  const [showDiscountKeypad, setShowDiscountKeypad] = useState(false)

  useEffect(() => {
    if (!open) return
    setDiscountType("fixed")
    setDiscountInputCents(0)
    setShowDiscountKeypad(false)
  }, [open])

  const discountAmountCents = useMemo(() => {
    if (discountInputCents <= 0 || totalAmount <= 0) return 0
    if (discountType === "fixed") {
      return Math.max(0, Math.min(discountInputCents, totalAmount))
    }
    const percent = Math.min(discountInputCents, 10000)
    return Math.round((totalAmount * percent) / 10000)
  }, [discountInputCents, discountType, totalAmount])

  const totalAfterDiscount = Math.max(0, totalAmount - discountAmountCents)
  const changeCents = cashReceivedCents - totalAfterDiscount
  const isConfirmDisabled = isPending || (paymentMethod === "cash" && changeCents < 0)

  const handleKeypadDigit = (digit: number) => {
    const newValue = cashReceivedCents * 10 + digit
    if (newValue <= 99999999) {
      onCashReceivedChange(newValue)
    }
  }

  const handleKeypadBackspace = () => {
    onCashReceivedChange(Math.floor(cashReceivedCents / 10))
  }

  const handleKeypadClear = () => {
    onCashReceivedChange(0)
  }

  const handleKeypadExact = () => {
    onCashReceivedChange(totalAfterDiscount)
  }

  const handleDiscountKeypadDigit = (digit: number) => {
    if (discountType === "fixed") {
      const newValue = discountInputCents * 10 + digit
      if (newValue <= 9999999) setDiscountInputCents(newValue)
      return
    }

    const currentPercent = Math.floor(discountInputCents / 100)
    const newPercent = currentPercent * 10 + digit
    if (newPercent <= 100) setDiscountInputCents(newPercent * 100)
  }

  const handleDiscountKeypadBackspace = () => {
    if (discountType === "fixed") {
      setDiscountInputCents(Math.floor(discountInputCents / 10))
      return
    }

    const currentPercent = Math.floor(discountInputCents / 100)
    setDiscountInputCents(Math.floor(currentPercent / 10) * 100)
  }

  const discountDisplayValue = discountType === "fixed"
    ? formatCurrency(discountInputCents)
    : `${discountInputCents / 100}%`

  const handleClearDiscount = () => {
    setDiscountInputCents(0)
    setShowDiscountKeypad(false)
  }

  const handleSwitchDiscountType = (type: "fixed" | "percent") => {
    setDiscountType(type)
    setDiscountInputCents(0)
    setShowDiscountKeypad(false)
  }

  const handleConfirmClick = async () => {
    await onConfirm(discountAmountCents > 0 ? discountAmountCents : undefined)
  }

  const quickAmounts = [500, 1000, 2000, 5000]

  const renderDiscountKeypad = () => (
    <div className="space-y-1.5">
      <div className="text-center py-2 bg-orange-50 dark:bg-orange-900/20 rounded-lg border border-orange-200 dark:border-orange-700">
        <span className="text-lg font-bold text-orange-700 dark:text-orange-300">
          {discountInputCents > 0 && "−"}
          {discountDisplayValue}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
          <button
            key={num}
            type="button"
            onClick={() => handleDiscountKeypadDigit(num)}
            className="h-9 rounded-lg font-semibold text-sm bg-orange-50 hover:bg-orange-100 active:bg-orange-200 dark:bg-orange-900/20 dark:hover:bg-orange-900/30 dark:active:bg-orange-900/40 text-orange-900 dark:text-orange-200 transition-colors"
          >
            {num}
          </button>
        ))}
        <button
          type="button"
          onClick={handleClearDiscount}
          className="h-9 rounded-lg font-semibold text-xs bg-gray-200 hover:bg-gray-300 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-300 transition-colors"
        >
          C
        </button>
        <button
          type="button"
          onClick={() => handleDiscountKeypadDigit(0)}
          className="h-9 rounded-lg font-semibold text-sm bg-orange-50 hover:bg-orange-100 active:bg-orange-200 dark:bg-orange-900/20 dark:hover:bg-orange-900/30 dark:active:bg-orange-900/40 text-orange-900 dark:text-orange-200 transition-colors"
        >
          0
        </button>
        <button
          type="button"
          onClick={handleDiscountKeypadBackspace}
          className="h-9 rounded-lg font-semibold text-sm bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400 transition-colors flex items-center justify-center"
        >
          <IconBackspace className="h-4 w-4" />
        </button>
      </div>
    </div>
  )

  const renderDiscountToggle = () => (
    <button
      type="button"
      onClick={() => setShowDiscount((prev) => !prev)}
      aria-expanded={showDiscount}
      className="mt-2 min-h-10 px-3.5 rounded-full inline-flex items-center gap-2 text-sm font-medium border-2 border-dashed border-orange-300 dark:border-orange-700 text-orange-700 dark:text-orange-300 hover:bg-orange-50 dark:hover:bg-orange-900/20"
    >
      <IconDiscount2 className="h-5 w-5" />
      {t("partialPayment.discount.label")}
      {discountAmountCents > 0 && (
        <span className="font-bold tabular-nums">−{formatCurrency(discountAmountCents)}</span>
      )}
      <IconChevronDown className={cn("h-4 w-4 transition-transform", showDiscount && "rotate-180")} />
    </button>
  )

  const renderDiscountPanel = () => (
    <div className="rounded-xl border border-orange-200 dark:border-orange-700 bg-white dark:bg-[var(--color-card)]">
        <div className="p-3 space-y-2.5">
          <div className="flex bg-gray-100 dark:bg-[var(--color-muted)] rounded-lg p-0.5">
            {(["fixed", "percent"] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => handleSwitchDiscountType(type)}
                aria-pressed={discountType === type}
                className={cn(
                  "flex-1 py-1.5 px-3 rounded-md text-xs font-medium transition",
                  discountType === type
                    ? "bg-white dark:bg-[var(--color-card)] text-gray-900 dark:text-foreground shadow-sm"
                    : "text-gray-600 dark:text-muted-foreground"
                )}
              >
                {type === "fixed" ? "€" : "%"} {t(`partialPayment.discount.${type}`)}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            <DiscountPresets
              type={discountType}
              value={showDiscountKeypad ? 0 : discountInputCents}
              onSelect={(value) => {
                setShowDiscountKeypad(false)
                setDiscountInputCents(value)
              }}
            />
            <button
              type="button"
              onClick={() => {
                setShowDiscountKeypad(!showDiscountKeypad)
                if (!showDiscountKeypad) setDiscountInputCents(0)
              }}
              aria-pressed={showDiscountKeypad}
              className={cn(
                "min-h-10 px-3.5 rounded-full text-xs md:text-sm font-semibold transition-colors",
                showDiscountKeypad
                  ? "bg-orange-600 text-white"
                  : "text-orange-700 dark:text-orange-300 hover:bg-orange-50 dark:hover:bg-orange-900/20"
              )}
            >
              {t("partialPayment.discount.other")}
            </button>
            {discountInputCents > 0 && (
              <button
                type="button"
                onClick={handleClearDiscount}
                className="min-h-10 px-3.5 rounded-full text-xs md:text-sm font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
              >
                {t("partialPayment.discount.clear")}
              </button>
            )}
          </div>

          {showDiscountKeypad && renderDiscountKeypad()}
        </div>
    </div>
  )

  const renderNumericKeypad = () => (
    <div className="space-y-3">
      <div className="text-center">
        <p className="mb-1 text-xs font-medium text-gray-500 dark:text-muted-foreground">
          {t("cashRegister.received")}
        </p>
        <div className="text-4xl font-bold text-gray-900 dark:text-foreground py-3 px-2 bg-gray-50 dark:bg-[var(--color-muted)] rounded-xl border-2 border-gray-200 dark:border-[var(--color-border)] min-h-[70px] flex items-center justify-center">
          {formatCurrency(cashReceivedCents)}
        </div>
      </div>

      <div className="grid grid-cols-5 gap-2">
        {quickAmounts.map((cents) => (
          <button
            key={cents}
            type="button"
            onClick={() => onCashReceivedChange(cents)}
            className={cn(
              "py-2.5 rounded-lg font-semibold text-xs transition",
              "bg-green-50 hover:bg-green-100 active:bg-green-200 dark:bg-green-900/20 dark:hover:bg-green-900/30",
              "text-green-800 dark:text-green-300 border-2 border-green-200 dark:border-green-700",
              cashReceivedCents === cents && "ring-2 ring-green-500"
            )}
          >
            {formatCurrency(cents)}
          </button>
        ))}
        <button
          type="button"
          onClick={handleKeypadExact}
          className="py-2.5 rounded-lg font-semibold text-xs bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/20 dark:hover:bg-blue-900/30 text-blue-700 dark:text-blue-300 border-2 border-blue-200 dark:border-blue-700 transition"
        >
          {t("cashRegister.exact")}
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
          <button
            key={num}
            type="button"
            onClick={() => handleKeypadDigit(num)}
            className="h-14 [@media(max-height:820px)]:h-11 rounded-xl font-bold text-xl bg-gray-100 dark:bg-[var(--color-muted)] hover:bg-gray-200 dark:hover:bg-[var(--color-border)] active:bg-gray-300 transition text-gray-900 dark:text-foreground"
          >
            {num}
          </button>
        ))}
        <button
          type="button"
          onClick={handleKeypadClear}
          className="h-14 [@media(max-height:820px)]:h-11 rounded-xl font-semibold text-sm bg-gray-200 hover:bg-gray-300 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-300 transition"
        >
          C
        </button>
        <button
          type="button"
          onClick={() => handleKeypadDigit(0)}
          className="h-14 [@media(max-height:820px)]:h-11 rounded-xl font-bold text-xl bg-gray-100 dark:bg-[var(--color-muted)] hover:bg-gray-200 dark:hover:bg-[var(--color-border)] active:bg-gray-300 transition text-gray-900 dark:text-foreground"
        >
          0
        </button>
        <button
          type="button"
          onClick={handleKeypadBackspace}
          className="h-14 [@media(max-height:820px)]:h-11 rounded-xl font-bold text-lg bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400 transition flex items-center justify-center"
        >
          <IconBackspace className="h-6 w-6" />
        </button>
      </div>

      <div className="p-3 rounded-xl bg-gradient-to-br from-gray-50 to-gray-100 dark:from-[var(--color-muted)] dark:to-[var(--color-muted)] border-2 border-gray-200 dark:border-[var(--color-border)]">
        <div className="flex justify-between items-center">
          <span className="text-sm font-medium text-gray-700 dark:text-foreground">{t("cashRegister.change")}:</span>
          <span className={cn(
            "text-xl font-bold",
            changeCents >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"
          )}>
            {changeCents >= 0
              ? formatCurrency(changeCents)
              : `-${formatCurrency(Math.abs(changeCents))}`
            }
          </span>
        </div>
      </div>
    </div>
  )

  const renderPaymentControls = () => (
    <div className="w-full mx-auto space-y-4 md:max-w-3xl">
      <div className="text-center py-2 md:py-3">
        <div className="text-3xl md:text-5xl font-bold font-mono tabular-nums text-gray-900 dark:text-foreground">
          {formatCurrency(totalAfterDiscount)}
        </div>
        {discountAmountCents > 0 && (
          <p className="mt-1 text-sm text-gray-500 line-through">
            {formatCurrency(totalAmount)}
          </p>
        )}
        <p className="mt-1 text-sm md:text-base text-gray-500 dark:text-muted-foreground">
          {paymentMethod === "card"
            ? tp("common.tapToCharge")
            : tp("common.selectCashReceived")}
        </p>
        {renderDiscountToggle()}
      </div>

      {showDiscount && renderDiscountPanel()}

      <div className="rounded-xl border border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] p-4 space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {[
            { value: "card" as const, label: tPartial("card"), icon: IconCreditCard },
            { value: "cash" as const, label: tPartial("cash"), icon: IconCash },
          ].map((method) => {
            const Icon = method.icon
            return (
              <button
                key={method.value}
                onClick={() => onPaymentMethodChange(method.value)}
                className={cn(
                  "px-3 py-2.5 rounded-xl border-2 transition flex items-center justify-center gap-2 shadow-sm",
                  paymentMethod === method.value
                    ? "bg-primary text-white border-primary shadow-md"
                    : "bg-white dark:bg-[var(--color-card)] text-gray-700 dark:text-foreground hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] border-gray-300 dark:border-[var(--color-border)]"
                )}
              >
                <Icon className={cn(
                  "h-5 w-5",
                  paymentMethod === method.value ? "text-white" : "text-gray-600 dark:text-muted-foreground"
                )} />
                <span className="text-sm font-medium">{method.label}</span>
              </button>
            )
          })}
        </div>

        {paymentMethod === "cash" ? (
          renderNumericKeypad()
        ) : (
          <div className="text-center py-8 text-gray-400 dark:text-muted-foreground">
            <IconCreditCard className="h-12 w-12 mx-auto mb-2 opacity-50" />
            <p className="text-sm">{tp("payment.cardPayment")}</p>
          </div>
        )}
      </div>
    </div>
  )

  const directOrders = useMemo(
    () => [
      {
        orderId: "direct-order",
        orderCode: "DIRECT",
        items: [
          {
            _id: "direct-order-total",
            itemName: tp("payment.orderPayment"),
            unpaidQuantity: 1,
            unpaidTotalPrice: Math.max(totalAfterDiscount, totalAmount, 1),
          },
        ],
      },
    ],
    [totalAfterDiscount, totalAmount, tp]
  )

  const handleOpen = (nextOpen: boolean) => {
    if (!nextOpen) {
      setDiscountType("fixed")
      setDiscountInputCents(0)
      setShowDiscountKeypad(false)
      setShowDiscount(false)
    }
    onOpenChange(nextOpen)
  }

  const noop = () => {}

  return renderUnifiedPaymentModalShell({
    hideSplitToggle: true,
    handleConfirm: handleConfirmClick,
    handleContinueSplitConfig: noop,
    handleOpenChange: handleOpen,
    isConfirmDisabled,
    isCreatingSplitPeopleQuote: false,
    isLoading: false,
    isPending,
    itemCount: 1,
    mode: "all",
    open,
    orders: directOrders,
    paymentMethod,
    paymentSnapshot: null,
    renderPaymentControls,
    renderSplitConfigureStep: () => null,
    renderSplitMethodStep: () => null,
    selectedCount: 1,
    setMode: noop,
    setSelectedQuantities: noop,
    setShowCashCustom: noop,
    setShowDiscountEditor: noop,
    setSplitPeopleQuote: noop,
    setSplitStep: noop,
    setSplitStrategy: noop,
    showReceiptStep: false,
    splitPeopleCount: 1,
    splitStep: "payment",
    splitStrategy: "items",
    t: tPartial,
    tp,
    totalAfterDiscount,
    changeCents,
  })
}

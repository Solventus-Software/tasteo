"use client"

/* eslint-disable @typescript-eslint/no-explicit-any */

import { msg } from "@/lib/i18n/msg"
import type { Dispatch, SetStateAction } from "react"
import { IconMinus, IconPlus, IconBackspace, IconX } from "@tabler/icons-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/utils/currency"
import { DiscountPresets } from "./discount-presets"
import type { MenuDish } from "./menu-lines"
import { renderUnifiedPaymentModalShell } from "./unified-payment-modal-shell"

type UnpaidOrderItem = {
  _id: string
  itemName: string
  unpaidQuantity: number
  unpaidTotalPrice: number
  sourceOrderCode?: string
  menu?: MenuDish
}

type UnpaidOrderGroup = {
  orderId: string
  orderCode: string
  items: UnpaidOrderItem[]
}

interface UnifiedPaymentModalRenderContext {
  cashReceivedCents: number
  combinedItems: UnpaidOrderItem[]
  combinedVisibleDiscountCents: number
  discountDisplayValue: string
  discountInputCents: number
  discountType: "fixed" | "percent"
  existingOrderDiscountCents: number
  handleCashKeypadDigit: (num: number) => void
  handleCashKeypadDot: () => void
  handleTipKeypadDigit: (num: number) => void
  handleTipKeypadDot: () => void
  handleTipKeypadClear: () => void
  handleClearDiscount: () => void
  handleClearSelection: () => void
  handleKeypadClear: () => void
  handleQuantityChange: (itemId: string, maxQuantity: number, delta: number) => void
  handleQuickDiscount: (value: number) => void
  handleTipPreset: (cents: number) => void
  handleSelectAll: () => void
  handleSelectSplitStrategy: (strategy: "items" | "people") => void
  handleSetQuantity: (itemId: string, maxQuantity: number, quantity: number) => void
  handleSwitchDiscountType: (type: "fixed" | "percent") => void
  handleToggleGroupItems: (items: UnpaidOrderItem[]) => void
  handleToggleOrder: (orderId: string) => void
  handleUnifiedBackspace: () => void
  handleUnifiedClear: () => void
  handleUnifiedDigit: (num: number) => void
  handleClearTip: () => void
  isCombinedBillMode: boolean
  isPeoplePaymentStep: boolean
  itemCount: number
  keypadTarget: "cash" | "discount" | "tip"
  mode: "all" | "select"
  onInternalConsumptionClick?: () => void
  orders: UnpaidOrderGroup[]
  paymentMethod: "cash" | "card"
  receiptButtonLabel?: string
  receiptMode?: "payment" | "internal-consumption"
  receiptSummaryLines?: Array<{ label: string; value: string; tone?: string }>
  receiptTitle?: string
  safeDiscountAmountCents: number
  selectedCount: number
  selectedQuantities: Record<string, number>
  setKeypadTarget: Dispatch<SetStateAction<"cash" | "discount" | "tip">>
  setPaymentMethod: Dispatch<SetStateAction<"cash" | "card">>
  setShowCashCustom: Dispatch<SetStateAction<boolean>>
  setShowDiscountEditor: Dispatch<SetStateAction<boolean>>
  setSplitPeopleCount: Dispatch<SetStateAction<number>>
  setSplitPeopleQuote: any
  showCashCustom: boolean
  showDiscountEditor: boolean
  splitPeopleCount: number
  splitPeopleDisplayRemainingDue: number
  splitPeopleDisplayShare: number
  splitStrategy: "items" | "people"
  t: (...args: any[]) => string
  tp: (...args: any[]) => string
  tablePeopleCount?: number | null
  totalToCharge: number
  tipAmountCents: number
  [key: string]: any
}

export function renderUnifiedPaymentModal(ctx: UnifiedPaymentModalRenderContext) {
  const {
    cashReceivedCents,
    combinedItems,
    combinedVisibleDiscountCents,
    discountDisplayValue,
    discountInputCents,
    discountType,
    existingOrderDiscountCents,
    handleCashKeypadDigit,
    handleCashKeypadDot,
    handleTipKeypadDigit,
    handleTipKeypadDot,
    handleTipKeypadClear,
    handleClearDiscount,
    handleClearSelection,
    handleKeypadClear,
    handleQuantityChange,
    handleQuickDiscount,
    handleTipPreset,
    handleSelectAll,
    handleSelectSplitStrategy,
    handleSetQuantity,
    handleSwitchDiscountType,
    handleToggleGroupItems,
    handleToggleOrder,
    handleUnifiedBackspace,
    handleUnifiedClear,
    handleUnifiedDigit,
    handleClearTip,
    isCombinedBillMode,
    isPeoplePaymentStep,
    itemCount,
    keypadTarget,
    mode,
    onInternalConsumptionClick,
    orders,
    paymentMethod,
    safeDiscountAmountCents,
    selectedCount,
    selectedQuantities,
    setKeypadTarget,
    setPaymentMethod,
    setShowCashCustom,
    setShowDiscountEditor,
    setSplitPeopleCount,
    setSplitPeopleQuote,
    showCashCustom,
    showDiscountEditor,
    splitPeopleCount,
    splitPeopleDisplayRemainingDue,
    splitPeopleDisplayShare,
    splitStrategy,
    t,
    tp,
    tablePeopleCount,
    totalToCharge,
    tipAmountCents,
  } = ctx

  // ─── SHARED RENDER: Select bar ───
  const renderSelectBar = () => (
    <div className="flex items-center gap-2 px-3 py-1.5 border-b border-gray-100 dark:border-[var(--color-border)] bg-gray-50/80 dark:bg-[var(--color-muted)] flex-shrink-0">
      <button onClick={handleSelectAll} className="text-xs font-medium text-primary hover:underline">
        {t("selectAll")} ({itemCount})
      </button>
      <span className="text-gray-300 dark:text-gray-600">|</span>
      <button onClick={handleClearSelection} disabled={selectedCount === 0} className="text-xs font-medium text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 disabled:opacity-40">
        {t("clearSelection")}
      </button>
      {selectedCount > 0 && (
        <span className="ml-auto text-xs font-medium text-primary">{tp("payment.selectedCount", { count: selectedCount })}</span>
      )}
    </div>
  )

  // ─── SHARED RENDER: Orders list ───
  const renderOrdersList = () => {
    const groups = isCombinedBillMode
      ? [
          {
            groupId: "combined",
            isCombined: true,
            label: tp("common.tableBill"),
            items: combinedItems,
            total: combinedItems.reduce(
              (sum, item) => sum + item.unpaidTotalPrice,
              0
            ),
          },
        ]
      : orders.map((order) => ({
          groupId: order.orderId,
          isCombined: false,
          label: `${t("orderCode")} ${order.orderCode}`,
          items: order.items,
          total: order.items.reduce((sum, item) => sum + item.unpaidTotalPrice, 0),
        }))

    return (
      <div className="space-y-2">
        {groups.map((group) => {
          const groupAllSelected =
            mode === "select" &&
            group.items.every(
              (item) =>
                (selectedQuantities[item._id] ?? 0) >= item.unpaidQuantity
            )
          const groupSomeSelected =
            mode === "select" &&
            group.items.some((item) => (selectedQuantities[item._id] ?? 0) > 0)

          return (
            <div
              key={group.groupId}
              className={cn(
                "border rounded-lg overflow-hidden transition-colors",
                groupAllSelected
                  ? "border-primary/50 dark:border-primary/40"
                  : "border-gray-200 dark:border-[var(--color-border)]"
              )}
            >
              <div
                onClick={
                  mode === "select"
                    ? () =>
                        group.isCombined
                          ? handleToggleGroupItems(group.items)
                          : handleToggleOrder(group.groupId)
                    : undefined
                }
                className={cn(
                  "h-10 px-3 flex items-center gap-2 border-b transition-colors",
                  mode === "select" &&
                    "cursor-pointer hover:bg-gray-100 dark:hover:bg-[var(--color-border)] active:bg-gray-200",
                  groupAllSelected
                    ? "bg-primary/10 dark:bg-primary/15 border-primary/30"
                    : "bg-gray-50 dark:bg-[var(--color-muted)] border-gray-200 dark:border-[var(--color-border)]"
                )}
              >
                {mode === "select" && (
                  <div
                    className={cn(
                      "h-5 w-5 rounded border-2 flex items-center justify-center transition-colors flex-shrink-0",
                      groupAllSelected
                        ? "bg-primary border-primary"
                        : groupSomeSelected
                          ? "bg-primary/50 border-primary"
                          : "border-gray-300 dark:border-[var(--color-border)]"
                    )}
                  >
                    {(groupAllSelected || groupSomeSelected) && (
                      <svg
                        className="h-3 w-3 text-white"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={3}
                      >
                        {groupAllSelected ? (
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M5 13l4 4L19 7"
                          />
                        ) : (
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M5 12h14"
                          />
                        )}
                      </svg>
                    )}
                  </div>
                )}
                <span className="text-sm font-semibold text-gray-600 dark:text-foreground">
                  {group.label}
                </span>
                <div className="flex-1" />
                <span className="text-sm font-bold font-mono tabular-nums text-gray-700 dark:text-foreground">
                  {formatCurrency(group.total)}
                </span>
              </div>

              <div className="divide-y divide-gray-100 dark:divide-[var(--color-border)]">
                {group.items.map((item) => {
                  const selectedQty = selectedQuantities[item._id] ?? 0
                  const isSelected = selectedQty > 0
                  const isSingleItem = item.unpaidQuantity === 1
                  const canModify = mode === "select"

                  return (
                    <div
                      key={item._id}
                      onClick={
                        canModify && isSingleItem
                          ? () =>
                              handleSetQuantity(
                                item._id,
                                item.unpaidQuantity,
                                isSelected ? 0 : 1
                              )
                          : undefined
                      }
                      className={cn(
                        "flex items-center gap-2 px-3 py-2.5 transition-colors",
                        isSelected && "bg-primary/5 dark:bg-primary/10",
                        canModify &&
                          isSingleItem &&
                          "cursor-pointer hover:bg-gray-50 dark:hover:bg-[var(--color-muted)]"
                      )}
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 dark:text-foreground truncate">
                          {item.unpaidQuantity}x {item.itemName}
                        </p>
                        {item.menu && (
                          <p className="text-[11px] text-violet-700 dark:text-violet-300 truncate">
                            {[item.menu.menuName, item.menu.courseName].filter(Boolean).join(" · ")}
                          </p>
                        )}
                        {group.isCombined &&
                          "sourceOrderCode" in item &&
                          item.sourceOrderCode && (
                            <p className="text-[11px] text-gray-500 dark:text-muted-foreground">
                              {t("orderCode")} {item.sourceOrderCode}
                            </p>
                          )}
                      </div>
                      <span className="text-sm font-semibold font-mono tabular-nums text-gray-900 dark:text-foreground whitespace-nowrap">
                        {formatCurrency(item.unpaidTotalPrice)}
                      </span>
                      {canModify &&
                        (isSingleItem ? (
                          <div
                            className={cn(
                              "h-5 w-5 rounded border-2 flex items-center justify-center transition-colors flex-shrink-0",
                              isSelected
                                ? "bg-primary border-primary"
                                : "border-gray-300 dark:border-[var(--color-border)]"
                            )}
                          >
                            {isSelected && (
                              <svg
                                className="h-3 w-3 text-white"
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                                strokeWidth={3}
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  d="M5 13l4 4L19 7"
                                />
                              </svg>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center gap-0.5">
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                handleQuantityChange(
                                  item._id,
                                  item.unpaidQuantity,
                                  -1
                                )
                              }}
                              disabled={selectedQty === 0}
                              className="h-7 w-7 rounded border border-gray-200 dark:border-[var(--color-border)] flex items-center justify-center hover:bg-gray-100 dark:hover:bg-[var(--color-muted)] disabled:opacity-30 transition-colors"
                            >
                              <IconMinus className="h-3.5 w-3.5" />
                            </button>
                            <span
                              className={cn(
                                "w-6 text-center text-sm font-medium",
                                isSelected ? "text-primary" : "text-gray-400"
                              )}
                            >
                              {selectedQty}
                            </span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                handleQuantityChange(
                                  item._id,
                                  item.unpaidQuantity,
                                  1
                                )
                              }}
                              disabled={selectedQty >= item.unpaidQuantity}
                              className="h-7 w-7 rounded border border-gray-200 dark:border-[var(--color-border)] flex items-center justify-center hover:bg-gray-100 dark:hover:bg-[var(--color-muted)] disabled:opacity-30 transition-colors"
                            >
                              <IconPlus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  const renderSplitMethodStep = () => (
    <div className="flex-1 flex items-center justify-center p-4 md:p-6">
      <div className="w-full max-w-3xl space-y-4">
        <h2 className="text-center text-2xl md:text-3xl font-semibold text-gray-900 dark:text-foreground">
          {tp("split.title")}
        </h2>
        <p className="text-center text-sm md:text-base text-gray-500 dark:text-muted-foreground">
          {tp("split.description")}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
          <button
            type="button"
            onClick={() => handleSelectSplitStrategy("items")}
            className="rounded-xl border border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] p-5 md:p-6 text-left hover:border-blue-300 hover:bg-blue-50/40 dark:hover:bg-blue-900/10 transition-colors"
          >
            <p className="text-lg md:text-xl font-semibold text-gray-900 dark:text-foreground">{tp("split.byItems")}</p>
            <p className="mt-2 text-sm text-gray-500 dark:text-muted-foreground">
              {tp("split.byItemsDescription")}
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleSelectSplitStrategy("people")}
            className="rounded-xl border border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] p-5 md:p-6 text-left hover:border-blue-300 hover:bg-blue-50/40 dark:hover:bg-blue-900/10 transition-colors"
          >
            <p className="text-lg md:text-xl font-semibold text-gray-900 dark:text-foreground">{tp("split.byPeople")}</p>
            <p className="mt-2 text-sm text-gray-500 dark:text-muted-foreground">
              {tp("split.byPeopleDescription")}
            </p>
          </button>
        </div>
      </div>
    </div>
  )

  const renderSplitConfigureStep = () => {
    if (splitStrategy === "people") {
      return (
        <div className="flex-1 flex items-center justify-center p-4 md:p-6">
          <div className="w-full max-w-xl rounded-2xl border border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] p-5 md:p-6 space-y-5">
            <div className="text-center space-y-1.5">
              <p className="text-xl md:text-2xl font-semibold text-gray-900 dark:text-foreground">
                {tp("split.peopleTitle")}
              </p>
              <p className="text-sm text-gray-500 dark:text-muted-foreground">
                {tp("split.peopleDescription")}
              </p>
            </div>

            <div className="flex items-center justify-center gap-3">
              {tablePeopleCount && (
                <button
                  type="button"
                  onClick={() => {
                    setSplitPeopleCount(tablePeopleCount)
                    setSplitPeopleQuote(null)
                    toast.info(msg("Recuento restablecido a {tablePeopleCount} personas", { tablePeopleCount }))
                  }}
                  className={cn(
                    "h-10 px-3 rounded-lg border text-sm font-semibold transition-colors",
                    splitPeopleCount === tablePeopleCount
                      ? "bg-blue-100 text-blue-700 border-blue-300 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-700"
                      : "bg-white text-blue-700 border-blue-300 hover:bg-blue-50 dark:bg-[var(--color-card)] dark:text-blue-300 dark:border-blue-700 dark:hover:bg-blue-900/20"
                  )}
                >
                  {tp("split.resetToTable", { count: tablePeopleCount })}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setSplitPeopleCount((prev) => Math.max(1, prev - 1))
                  setSplitPeopleQuote(null)
                }}
                className="h-10 w-10 rounded-lg border border-gray-200 dark:border-[var(--color-border)] flex items-center justify-center hover:bg-gray-100 dark:hover:bg-[var(--color-muted)] transition-colors"
              >
                <IconMinus className="h-4 w-4" />
              </button>

              <input
                type="number"
                min={1}
                inputMode="numeric"
                value={splitPeopleCount}
                onChange={(e) => {
                  const parsed = Number.parseInt(e.target.value, 10)
                  if (!Number.isFinite(parsed)) return
                  setSplitPeopleCount(Math.max(1, parsed))
                  setSplitPeopleQuote(null)
                }}
                className="w-24 h-10 rounded-lg border border-gray-300 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] text-center text-lg font-semibold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />

              <button
                type="button"
                onClick={() => {
                  setSplitPeopleCount((prev) => prev + 1)
                  setSplitPeopleQuote(null)
                }}
                className="h-10 w-10 rounded-lg border border-gray-200 dark:border-[var(--color-border)] flex items-center justify-center hover:bg-gray-100 dark:hover:bg-[var(--color-muted)] transition-colors"
              >
                <IconPlus className="h-4 w-4" />
              </button>
            </div>

            {tablePeopleCount && (
              <p className="text-center text-xs text-blue-700 dark:text-blue-300">
                {tp("split.resetHint")}
              </p>
            )}

            <div className="rounded-xl border border-blue-200 dark:border-blue-700 bg-blue-50/50 dark:bg-blue-900/10 p-4 text-center">
              <p className="text-sm font-medium text-blue-700 dark:text-blue-300">{tp("split.perPerson")}</p>
              <p className="mt-1 text-3xl font-bold font-mono tabular-nums text-gray-900 dark:text-foreground">
                {formatCurrency(splitPeopleDisplayShare)}
              </p>
              <p className="mt-1 text-xs text-blue-700/80 dark:text-blue-300/80">
                {tp("split.pendingAmount", { amount: formatCurrency(splitPeopleDisplayRemainingDue) })}
              </p>
            </div>
          </div>
        </div>
      )
    }

    return (
      <div className="flex-1 min-h-0 p-3 md:p-4 overflow-hidden">
        <div className="max-w-6xl mx-auto w-full h-full flex flex-col min-h-0">
          {renderSelectBar()}
          <div className="flex-1 min-h-0 overflow-y-auto pt-3">
            {renderOrdersList()}
          </div>
        </div>
      </div>
    )
  }

  // ─── SHARED RENDER: Payment controls ───
  const renderPaymentControls = () => {
    const isCashEditorVisible = paymentMethod === "cash" && showCashCustom
    const isDiscountEditorVisible = showDiscountEditor
    const isTipEditorVisible = paymentMethod === "card" && keypadTarget === "tip"
    const tipBaseAmountCents = Math.max(0, totalToCharge - tipAmountCents)
    const tipPercentagePresets = [5, 10, 15, 20].map((percent) => ({
      percent,
      cents: Math.round((tipBaseAmountCents * percent) / 100),
    }))
    const renderUnifiedKeypad = () => {
      if (keypadTarget === "cash" || keypadTarget === "tip") {
        const onDigit =
          keypadTarget === "cash" ? handleCashKeypadDigit : handleTipKeypadDigit
        const onDot =
          keypadTarget === "cash" ? handleCashKeypadDot : handleTipKeypadDot
        const onClear =
          keypadTarget === "cash" ? handleKeypadClear : handleTipKeypadClear

        return (
          <div className="grid grid-cols-3 gap-1 md:gap-1.5">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => onDigit(num)}
                className="h-11 md:h-14 rounded-lg font-bold text-base md:text-lg transition bg-gray-100 dark:bg-[var(--color-muted)] hover:bg-gray-200 dark:hover:bg-[var(--color-border)] active:bg-gray-300 text-gray-900 dark:text-foreground"
              >
                {num}
              </button>
            ))}
            <button
              type="button"
              onClick={onClear}
              className="h-11 md:h-14 rounded-lg font-semibold text-xs md:text-sm bg-gray-200 hover:bg-gray-300 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-300 transition"
            >
              C
            </button>
            <button
              type="button"
              onClick={() => onDigit(0)}
              className="h-11 md:h-14 rounded-lg font-bold text-base md:text-lg transition bg-gray-100 dark:bg-[var(--color-muted)] hover:bg-gray-200 dark:hover:bg-[var(--color-border)] active:bg-gray-300 text-gray-900 dark:text-foreground"
            >
              0
            </button>
            <button
              type="button"
              onClick={onDot}
              className="h-11 md:h-14 rounded-lg font-bold text-base md:text-lg transition bg-gray-100 dark:bg-[var(--color-muted)] hover:bg-gray-200 dark:hover:bg-[var(--color-border)] active:bg-gray-300 text-gray-900 dark:text-foreground"
            >
              .
            </button>
          </div>
        )
      }

      return (
        <div className="grid grid-cols-3 gap-1 md:gap-1.5">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => handleUnifiedDigit(num)}
              className="h-11 md:h-14 rounded-lg font-bold text-base md:text-lg transition bg-orange-50 dark:bg-orange-900/20 hover:bg-orange-100 dark:hover:bg-orange-900/30 active:bg-orange-200 text-orange-900 dark:text-orange-200"
            >
              {num}
            </button>
          ))}
          <button
            type="button"
            onClick={handleUnifiedClear}
            className="h-11 md:h-14 rounded-lg font-semibold text-xs md:text-sm bg-gray-200 hover:bg-gray-300 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-300 transition"
          >
            C
          </button>
          <button
            type="button"
            onClick={() => handleUnifiedDigit(0)}
            className="h-11 md:h-14 rounded-lg font-bold text-base md:text-lg transition bg-orange-50 dark:bg-orange-900/20 hover:bg-orange-100 dark:hover:bg-orange-900/30 active:bg-orange-200 text-orange-900 dark:text-orange-200"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleUnifiedBackspace}
            className="h-11 md:h-14 rounded-lg font-bold text-base md:text-lg bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400 transition flex items-center justify-center"
          >
            <IconBackspace className="h-5 w-5 md:h-6 md:w-6" />
          </button>
        </div>
      )
    }

    return (
      <div className="w-full mx-auto space-y-3 md:space-y-4 md:max-w-3xl">
        <div className="text-center py-4 md:py-6">
          {isPeoplePaymentStep && (
            <p className="mb-1 text-xs md:text-sm font-semibold text-blue-700 dark:text-blue-300">
              {tp("split.chargePerPerson")}
            </p>
          )}
          <div className="text-3xl md:text-5xl font-bold font-mono tabular-nums text-gray-900 dark:text-foreground">
            {formatCurrency(totalToCharge)}
          </div>
          <p className="mt-1 text-sm md:text-base text-gray-500 dark:text-muted-foreground">
            {isPeoplePaymentStep
              ? tp("split.selectMethod")
              : paymentMethod === "card"
              ? tp("common.tapToCharge")
              : tp("common.selectCashReceived")}
          </p>
          {paymentMethod === "card" && tipAmountCents > 0 && (
            <p className="mt-1 text-xs md:text-sm text-green-700 dark:text-green-300">
              {t("tip.included", { amount: formatCurrency(tipAmountCents) })}
            </p>
          )}
          {isPeoplePaymentStep && (
            <>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                {tablePeopleCount && (
                  <button
                    type="button"
                    onClick={() => {
                      setSplitPeopleCount(tablePeopleCount)
                      setSplitPeopleQuote(null)
                      toast.info(msg("Recuento restablecido a {tablePeopleCount} personas", { tablePeopleCount }))
                    }}
                    className={cn(
                      "h-8 px-2.5 rounded-md border text-xs font-semibold transition-colors",
                      splitPeopleCount === tablePeopleCount
                        ? "bg-blue-100 text-blue-700 border-blue-300 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-700"
                        : "bg-white text-blue-700 border-blue-300 hover:bg-blue-50 dark:bg-[var(--color-card)] dark:text-blue-300 dark:border-blue-700 dark:hover:bg-blue-900/20"
                    )}
                  >
                    {tp("split.tableCount", { count: tablePeopleCount })}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSplitPeopleCount((prev) => Math.max(1, prev - 1))
                    setSplitPeopleQuote(null)
                  }}
                  className="h-8 w-8 rounded-md border border-gray-200 dark:border-[var(--color-border)] flex items-center justify-center hover:bg-gray-100 dark:hover:bg-[var(--color-muted)] transition-colors"
                >
                  <IconMinus className="h-4 w-4" />
                </button>
                <input
                  type="number"
                  min={1}
                  inputMode="numeric"
                  value={splitPeopleCount}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10)
                    if (!Number.isFinite(parsed)) return
                    setSplitPeopleCount(Math.max(1, parsed))
                    setSplitPeopleQuote(null)
                  }}
                  className="w-16 h-8 rounded-md border border-gray-300 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] text-center text-sm font-semibold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSplitPeopleCount((prev) => prev + 1)
                    setSplitPeopleQuote(null)
                  }}
                  className="h-8 w-8 rounded-md border border-gray-200 dark:border-[var(--color-border)] flex items-center justify-center hover:bg-gray-100 dark:hover:bg-[var(--color-muted)] transition-colors"
                >
                  <IconPlus className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-2 text-xs text-gray-500 dark:text-muted-foreground">
                {tp("split.pendingAmount", { amount: formatCurrency(splitPeopleDisplayRemainingDue) })}
              </p>
            </>
          )}
        </div>

        <div className="rounded-xl border border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] divide-y divide-gray-200 dark:divide-[var(--color-border)]">
          <button
            type="button"
            onClick={() => {
              setPaymentMethod("card")
              setShowCashCustom(false)
              setShowDiscountEditor(false)
              setKeypadTarget("discount")
            }}
            className={cn(
              "w-full px-4 py-3.5 flex items-center justify-between text-left transition-colors",
              paymentMethod === "card"
                ? "bg-gradient-to-r from-orange-500 to-red-500 text-white shadow-sm"
                : "hover:bg-gray-50 dark:hover:bg-[var(--color-muted)]"
            )}
          >
            <span
              className={cn(
                "text-sm md:text-base font-medium",
                paymentMethod === "card"
                  ? "text-white"
                  : "text-gray-900 dark:text-foreground"
              )}
            >
              {t("card")}
            </span>
            <span className={cn(
              "text-xs md:text-sm font-semibold",
              paymentMethod === "card"
                ? "text-white/90"
                : "text-gray-400 dark:text-muted-foreground"
            )}>
              {paymentMethod === "card" ? t("selected") : tp("payment.tapToUse")}
            </span>
          </button>

          <div>
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                if (isTipEditorVisible) {
                  setKeypadTarget("discount")
                  return
                }
                setPaymentMethod("card")
                setShowCashCustom(false)
                setShowDiscountEditor(false)
                setKeypadTarget("tip")
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault()
                  if (isTipEditorVisible) {
                    setKeypadTarget("discount")
                    return
                  }
                  setPaymentMethod("card")
                  setShowCashCustom(false)
                  setShowDiscountEditor(false)
                  setKeypadTarget("tip")
                }
              }}
              className={cn(
                "w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer",
                isTipEditorVisible
                  ? "bg-green-50/60 dark:bg-green-900/10"
                  : "hover:bg-gray-50 dark:hover:bg-[var(--color-muted)]"
              )}
            >
              <span className="text-sm md:text-base font-medium text-gray-900 dark:text-foreground whitespace-nowrap">
                {t("tip.label")} ({t("tip.optional")})
              </span>

              <div className="flex items-center gap-1.5 overflow-x-auto">
                {tipPercentagePresets.map(({ percent, cents }) => (
                  <button
                    key={percent}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setPaymentMethod("card")
                      setShowCashCustom(false)
                      setShowDiscountEditor(false)
                      setKeypadTarget("tip")
                      handleTipPreset(cents)
                    }}
                    className={cn(
                      "px-2.5 py-1.5 rounded-md text-xs md:text-sm font-semibold border transition-colors whitespace-nowrap",
                      tipAmountCents === cents && cents > 0
                        ? "bg-green-100 text-green-700 border-green-300 dark:bg-green-900/30 dark:text-green-300 dark:border-green-700"
                        : "bg-white text-green-700 border-green-200 hover:bg-green-50 dark:bg-[var(--color-card)] dark:text-green-300 dark:border-green-700 dark:hover:bg-green-900/20"
                    )}
                  >
                    {percent}%
                  </button>
                ))}
              </div>

              <span className="text-sm md:text-base font-semibold tabular-nums text-gray-700 dark:text-foreground whitespace-nowrap">
                {tipAmountCents > 0 ? `+${formatCurrency(tipAmountCents)}` : t("tip.none")}
              </span>
            </div>

            {isTipEditorVisible && (
              <div className="px-4 py-3.5 border-t border-green-200/70 dark:border-green-700/70">
                <div
                  className={cn(
                    "grid gap-2 md:gap-3",
                    "grid-cols-[minmax(0,1fr)_200px] items-start"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setKeypadTarget("tip")}
                    className="w-full text-center rounded-lg border-2 transition py-2 md:py-3 outline-none focus:outline-none focus-visible:outline-none border-green-500 ring-2 ring-green-200 dark:ring-green-500/30 bg-green-50/70 dark:bg-green-900/20"
                  >
                    <div className="text-[10px] md:text-xs font-medium text-gray-500 dark:text-muted-foreground mb-0.5">
                      {t("tip.label")}
                    </div>
                    <div className="text-2xl md:text-3xl font-bold font-mono tabular-nums text-gray-900 dark:text-foreground">
                      {formatCurrency(tipAmountCents)}
                    </div>
                  </button>

                  <div className="w-[200px] justify-self-end">
                    {renderUnifiedKeypad()}
                  </div>
                </div>

                {tipAmountCents > 0 && (
                  <button
                    type="button"
                    onClick={handleClearTip}
                    className="mt-2 px-2 py-1 text-xs text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                  >
                    {t("discount.clear")}
                  </button>
                )}
              </div>
            )}
          </div>

          <div>
            <button
              type="button"
              onClick={() => {
                if (paymentMethod === "cash" && showCashCustom) {
                  setShowCashCustom(false)
                  setKeypadTarget("discount")
                  return
                }
                setPaymentMethod("cash")
                setShowDiscountEditor(false)
                setShowCashCustom(true)
                setKeypadTarget("cash")
              }}
              className={cn(
                "w-full px-4 py-3.5 flex items-center justify-between text-left transition-colors",
                paymentMethod === "cash"
                  ? "bg-gradient-to-r from-orange-500 to-red-500 text-white shadow-sm"
                  : "hover:bg-gray-50 dark:hover:bg-[var(--color-muted)]"
              )}
            >
              <span
                className={cn(
                  "text-sm md:text-base font-medium",
                  paymentMethod === "cash"
                    ? "text-white"
                    : "text-gray-900 dark:text-foreground"
                )}
              >
                {t("cash")}
              </span>
              <span
                className={cn(
                  "text-xs md:text-sm font-semibold",
                  paymentMethod === "cash"
                    ? "text-white/90"
                    : "text-gray-400 dark:text-muted-foreground"
                )}
              >
                {paymentMethod === "cash" ? t("selected") : tp("payment.tapToUse")}
              </span>
            </button>

            {isCashEditorVisible && (
              <div className="px-4 py-3.5 border-t border-blue-200/70 dark:border-blue-700/70">
                <div className={cn(
                  "grid gap-2 md:gap-3",
                  keypadTarget === "cash" && "grid-cols-[minmax(0,1fr)_200px] items-start"
                )}>
                  <button
                    type="button"
                    onClick={() => setKeypadTarget("cash")}
                    className={cn(
                      "w-full text-center rounded-lg border-2 transition py-2 md:py-3 outline-none focus:outline-none focus-visible:outline-none",
                      keypadTarget === "cash"
                        ? "border-blue-500 ring-2 ring-blue-200 dark:ring-blue-500/30 bg-blue-50/70 dark:bg-blue-900/20"
                        : "border-blue-200 dark:border-blue-700 bg-white/80 dark:bg-[var(--color-card)] hover:border-blue-300"
                    )}
                  >
                    <div className="text-[10px] md:text-xs font-medium text-gray-500 dark:text-muted-foreground mb-0.5">{t("received")}</div>
                    <div className="text-2xl md:text-3xl font-bold font-mono tabular-nums text-gray-900 dark:text-foreground">
                      {formatCurrency(cashReceivedCents)}
                    </div>
                  </button>

                  {keypadTarget === "cash" && (
                    <div className="w-[200px] justify-self-end">
                      {renderUnifiedKeypad()}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="px-4 py-3.5 space-y-3">
            <button
              type="button"
              onClick={() => {
                setShowCashCustom(false)
                setShowDiscountEditor((prev) => !prev)
                setKeypadTarget("discount")
              }}
              className={cn(
                "w-full rounded-lg border px-3 py-2.5 text-left transition-colors",
                isDiscountEditorVisible
                  ? "border-orange-300 bg-orange-50/60 dark:border-orange-700 dark:bg-orange-900/10"
                  : "border-orange-200 bg-white hover:bg-orange-50 dark:border-orange-700 dark:bg-[var(--color-card)] dark:hover:bg-orange-900/10"
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm md:text-base font-medium text-gray-900 dark:text-foreground">
                    {t("discount.label")}
                  </p>
                  <p className="text-[11px] md:text-xs text-gray-500 dark:text-muted-foreground mt-0.5">
                    {existingOrderDiscountCents > 0
                      ? tp("payment.existingDiscount", { amount: formatCurrency(existingOrderDiscountCents) })
                      : tp("payment.noExistingDiscount")}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] md:text-xs text-gray-500 dark:text-muted-foreground">
                    {tp("payment.totalDiscount")}
                  </p>
                  <p className="text-sm md:text-base font-semibold text-orange-700 dark:text-orange-300">
                    {combinedVisibleDiscountCents > 0
                      ? `-${formatCurrency(combinedVisibleDiscountCents)}`
                      : tp("payment.noDiscount")}
                  </p>
                </div>
              </div>
              {safeDiscountAmountCents > 0 && (
                <p className="mt-1 text-[11px] md:text-xs text-orange-600 dark:text-orange-300">
                  {tp("payment.thisPayment", { amount: formatCurrency(safeDiscountAmountCents) })}
                </p>
              )}
            </button>

            {isDiscountEditorVisible && (
              <div className="border-t border-orange-200/70 dark:border-orange-700/70 pt-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex bg-gray-100 dark:bg-[var(--color-muted)] rounded-md p-0.5">
                    <button
                      onClick={() => handleSwitchDiscountType("fixed")}
                      className={cn(
                        "py-1.5 px-3 rounded text-xs md:text-sm font-medium transition",
                        discountType === "fixed"
                          ? "bg-white dark:bg-[var(--color-card)] text-gray-900 dark:text-foreground shadow-sm"
                          : "text-gray-500 dark:text-muted-foreground"
                      )}
                    >
                      € {t("discount.fixed")}
                    </button>
                    <button
                      onClick={() => handleSwitchDiscountType("percent")}
                      className={cn(
                        "py-1.5 px-3 rounded text-xs md:text-sm font-medium transition",
                        discountType === "percent"
                          ? "bg-white dark:bg-[var(--color-card)] text-gray-900 dark:text-foreground shadow-sm"
                          : "text-gray-500 dark:text-muted-foreground"
                      )}
                    >
                      % {t("discount.percent")}
                    </button>
                  </div>
                  {safeDiscountAmountCents > 0 && (
                    <button onClick={handleClearDiscount} className="text-orange-500 hover:text-orange-700">
                      <IconX className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <DiscountPresets
                    type={discountType}
                    value={discountInputCents}
                    onSelect={(val) => {
                      setKeypadTarget("discount")
                      handleQuickDiscount(val)
                    }}
                  />
                </div>

                <div className={cn(
                  "grid gap-2 md:gap-3",
                  keypadTarget === "discount" && "grid-cols-[minmax(0,1fr)_200px] items-start"
                )}>
                  <button
                    type="button"
                    onClick={() => setKeypadTarget("discount")}
                    className={cn(
                      "w-full text-center rounded-lg border-2 transition py-2 md:py-3 outline-none focus:outline-none focus-visible:outline-none",
                      keypadTarget === "discount"
                        ? "border-orange-400 ring-2 ring-orange-200 dark:border-orange-400 dark:ring-orange-400/30 bg-orange-50 dark:bg-orange-900/10"
                        : "border-orange-200 dark:border-orange-700 bg-white/80 dark:bg-[var(--color-card)] hover:border-orange-300 dark:hover:border-orange-600"
                    )}
                  >
                    <div className="text-[10px] md:text-xs font-medium text-gray-500 dark:text-muted-foreground mb-0.5">
                      {tp("payment.addDiscount")}
                    </div>
                    <div className="text-2xl md:text-3xl font-bold font-mono tabular-nums text-gray-900 dark:text-foreground">
                      {discountInputCents > 0 && "−"}
                      {discountDisplayValue}
                    </div>
                  </button>

                  {keypadTarget === "discount" && (
                    <div className="w-[200px] justify-self-end">
                      {renderUnifiedKeypad()}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  return renderUnifiedPaymentModalShell({
    ...ctx,
    renderPaymentControls,
    renderSplitConfigureStep,
    renderSplitMethodStep,
    secondaryAction: onInternalConsumptionClick
      ? {
          label: tp("common.internalConsumption"),
          onClick: onInternalConsumptionClick,
        }
      : undefined,
  })
}

"use client"

import { optionPrice } from "@/lib/utils/option-price"
import { msg } from "@/lib/i18n/msg"
import { memo, useState } from "react"
import { useTranslations } from "next-intl"
import { IconShoppingCart, IconChevronDown, IconChevronUp, IconPencil, IconTrash } from "@tabler/icons-react"
import { toast } from "sonner"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import type { CartItem } from "./types"
import type { Order, LightweightOrder } from "@/components/pos/types"

/** Represents a resolved option with its group name, option name, and price adjustment */
interface ResolvedOption {
  groupName: string
  optionName: string
  priceAdjustment: number
}

/**
 * Resolves selected option IDs to their names and price adjustments
 * by looking them up in the menu item's option_groups data
 */
function resolveSelectedOptions(
  selectedOptions: { [optionGroupId: string]: string[] } | undefined,
  optionGroups: CartItem["menuItem"]["option_groups"]
): ResolvedOption[] {
  if (!selectedOptions || !optionGroups) return []

  const resolved: ResolvedOption[] = []

  for (const [groupId, optionIds] of Object.entries(selectedOptions)) {
    // Find the option group
    const group = optionGroups.find((g) => g._id === groupId)
    if (!group || !group.options) continue

    // Find each selected option in this group
    for (const optionId of optionIds) {
      const option = group.options.find((o) => o._id === optionId)
      if (option) {
        resolved.push({
          groupName: group.name,
          optionName: option.name,
          priceAdjustment: optionPrice(option),
        })
      }
    }
  }

  return resolved
}

interface RegisterOrderSummaryProps {
  cart: CartItem[]
  subtotal: number
  tax: number
  total: number
  tableNumber: string | null
  numberOfGuests: number | null
  onUpdateQuantity: (index: number, delta: number) => void
  onRemoveItem: (index: number) => void
  onEditItem?: (index: number) => void
  onCheckout: () => void | Promise<void>
  onSendOrder?: () => void | Promise<void>
  formatCurrency: (amount: number) => string
  activeOrders?: (Order | LightweightOrder)[]
  onActiveOrderClick?: (orderCode: string) => void
  /** Optional: order type selector for new-sale mode */
  orderType?: "dine_in" | "takeaway"
  onOrderTypeChange?: (type: "dine_in" | "takeaway") => void
  /** Optional: customer info for new-sale mode */
  customerName?: string
  onCustomerNameChange?: (name: string) => void
  /** Optional: loading state for checkout button */
  isCheckoutPending?: boolean
  /** Hide the Pagar button (used when adding to existing session) */
  hidePagarButton?: boolean
  /** Auto-send mode hides manual confirm action */
  autoSendEnabled?: boolean
}

export const RegisterOrderSummary = memo(function RegisterOrderSummary({
  cart,
  subtotal,
  // tax is kept for potential future use
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  tax,
  total,
  tableNumber,
  numberOfGuests,
  // onUpdateQuantity kept for interface compatibility (quantity changed via edit button)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  onUpdateQuantity,
  onRemoveItem,
  onEditItem,
  onCheckout,
  onSendOrder,
  formatCurrency,
  activeOrders = [],
  onActiveOrderClick,
  orderType,
  onOrderTypeChange,
  customerName,
  onCustomerNameChange,
  isCheckoutPending,
  hidePagarButton = false,
  autoSendEnabled = false,
}: RegisterOrderSummaryProps) {
  const t = useTranslations("register")
  const [activeOrdersExpanded, setActiveOrdersExpanded] = useState(false)
  const [isSendingOrder, setIsSendingOrder] = useState(false)
  const [isStartingCheckout, setIsStartingCheckout] = useState(false)
  const totalActiveOrdersAmount = activeOrders.reduce((sum, order) => sum + order.total_amount, 0)
  const showSendButton = Boolean(onSendOrder) && !autoSendEnabled
  const showPagarButton = !hidePagarButton
  const showActions = showSendButton || showPagarButton || autoSendEnabled
  const isCheckoutBusy = Boolean(isCheckoutPending) || isStartingCheckout
  
  return (
    <div className="w-full md:w-72 flex flex-col bg-white dark:bg-[var(--color-card)] flex-shrink-0 h-full flex-1 min-h-0">
      {/* Header */}
      <div className="px-3 py-3.5 border-b border-gray-200 dark:border-[var(--color-border)] bg-gray-50 dark:bg-[var(--color-muted)] md:rounded-tl-lg flex-shrink-0">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-foreground">{t("cart.title")}</h2>
        </div>
        {tableNumber && (
          <p className="text-xs text-gray-600 dark:text-muted-foreground mt-1">{t("table.label", { number: tableNumber })}</p>
        )}
        {numberOfGuests !== null && (
          <p className="text-xs text-gray-600 dark:text-muted-foreground">{t("table.guestCount", { count: numberOfGuests })}</p>
        )}
      </div>

      {/* Active Orders Section */}
      {activeOrders.length > 0 && (
        <div className="border-b border-gray-200 dark:border-[var(--color-border)] bg-blue-50 dark:bg-blue-950/30 flex flex-col flex-shrink-0">
          <button
            onClick={() => setActiveOrdersExpanded(!activeOrdersExpanded)}
            className="px-3 sm:px-4 py-3 flex items-center justify-between hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors flex-shrink-0"
          >
            <h3 className="text-xs font-semibold text-gray-900 dark:text-foreground">{t("activeOrders.title")}</h3>
            {activeOrdersExpanded ? (
              <IconChevronUp className="h-4 w-4 text-gray-600 dark:text-muted-foreground" />
            ) : (
              <IconChevronDown className="h-4 w-4 text-gray-600 dark:text-muted-foreground" />
            )}
          </button>
          {activeOrdersExpanded && (
            <>
              <div className="flex-1 max-h-[200px] overflow-y-auto">
                <div className="px-3 sm:px-4 pb-2 space-y-2">
                  {activeOrders.map((order) => {
                    const orderId = order._id
                    const orderCode = order.code || ''
                    return (
                    <div
                      key={orderId}
                      className="bg-white dark:bg-[var(--color-card)] rounded-lg p-2 border border-blue-200 dark:border-blue-900/30 cursor-pointer hover:bg-blue-50 dark:hover:bg-blue-900/50 hover:border-blue-300 dark:hover:border-blue-800/50 transition-colors"
                      onClick={() => onActiveOrderClick?.(orderCode)}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-medium text-gray-900 dark:text-foreground">#{order.code}</span>
                        <span className="text-xs font-semibold text-gray-900 dark:text-foreground">{formatCurrency(order.total_amount)}</span>
                      </div>
                      <div className="text-xs text-gray-600 dark:text-muted-foreground">
                        {(() => {
                          // Compute item count: use item_count for lightweight orders, calculate from arrays for full orders
                          const count = 'item_count' in order && order.item_count !== undefined
                            ? order.item_count
                            : ('order_items' in order ? (order.order_items?.length ?? 0) : 0) +
                              ('order_structured_menus' in order ? (order.order_structured_menus?.length ?? 0) : 0);
                          return t("cart.itemCount", { count });
                        })()}
                      </div>
                    </div>
                  )})}
                </div>
              </div>
              <div className="px-3 sm:px-4 py-2 border-t border-blue-200 dark:border-blue-900/30 flex-shrink-0">
                <div className="flex justify-between text-xs font-semibold text-gray-900 dark:text-foreground">
                  <span>{t("activeOrders.totalActive")}</span>
                  <span>{formatCurrency(totalActiveOrdersAmount)}</span>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Cart Items */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="px-3 py-2">
          {cart.length === 0 && activeOrders.length === 0 ? (
            <div className="text-center py-6 text-gray-500 dark:text-muted-foreground">
              <IconShoppingCart className="h-8 w-8 mx-auto mb-2 opacity-30" />
              <p className="text-xs font-medium mb-0.5">{t("cart.empty")}</p>
              <p className="text-[11px]">{t("cart.start")}</p>
            </div>
          ) : cart.length === 0 ? (
            <div className="text-center py-4 text-gray-500 dark:text-muted-foreground">
              <p className="text-xs">{t("cart.addItems")}</p>
            </div>
          ) : (
            <div className="space-y-0 divide-y divide-gray-100 dark:divide-[var(--color-border)]">
              {cart.map((item, index) => {
                const itemPrice = item.unitPrice
                const resolvedOptions = resolveSelectedOptions(
                  item.selectedOptions,
                  item.menuItem.option_groups
                )
                const isWildcard = item.menuItem.item_type === "wildcard"
                const itemName = isWildcard && item.notes
                  ? item.notes
                  : item.menuItem.name

                return (
                  <div
                    key={index}
                    className="py-2.5 px-0.5 group"
                  >
                    {/* Top row: quantity + name + price + actions */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-primary shrink-0 w-5 text-right">
                        {item.quantity}x
                      </span>
                      <div className="flex-1 min-w-0 text-sm font-medium text-gray-900 dark:text-foreground leading-tight truncate">
                        {itemName}
                      </div>
                      <span className="text-sm font-semibold text-gray-900 dark:text-foreground shrink-0">
                        {formatCurrency(itemPrice * item.quantity)}
                      </span>
                      {onEditItem && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onEditItem(index)
                          }}
                          className="text-gray-400 dark:text-muted-foreground hover:text-primary transition-colors p-1 shrink-0"
                          title={t("actions.edit")}
                        >
                          <IconPencil className="h-4.5 w-4.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onRemoveItem(index)
                        }}
                        className="text-gray-400 dark:text-muted-foreground hover:text-red-500 transition-colors p-1 shrink-0"
                        title={t("actions.remove")}
                      >
                        <IconTrash className="h-4.5 w-4.5" />
                      </button>
                    </div>
                    {/* Details below: options, notes */}
                    {(item.menu || isWildcard && item.notes || resolvedOptions.length > 0 || (item.notes && !isWildcard)) && (
                      <div className="ml-7 mt-0.5">
                        {item.menu?.choices.map((choice) => (
                          <div
                            key={`${choice.courseId}-${choice.itemId}`}
                            className="text-[11px] text-gray-500 dark:text-muted-foreground leading-tight"
                          >
                            {choice.name}
                            {choice.optionNames.length > 0 && ` (${choice.optionNames.join(", ")})`}
                          </div>
                        ))}
                        {isWildcard && item.notes && (
                          <div className="text-[10px] text-gray-400 dark:text-muted-foreground">{t("wildcard.button")}</div>
                        )}
                        {resolvedOptions.length > 0 && (
                          <div className="text-[11px] text-gray-500 dark:text-muted-foreground leading-tight">
                            {resolvedOptions.map((opt, i) => (
                              <span key={i}>
                                {i > 0 && ", "}
                                {opt.optionName}
                                {opt.priceAdjustment > 0 && (
                                  <span className="text-gray-400"> +{formatCurrency(opt.priceAdjustment)}</span>
                                )}
                              </span>
                            ))}
                          </div>
                        )}
                        {item.notes && !isWildcard && (
                          <div className="text-[11px] text-gray-400 dark:text-muted-foreground italic truncate">
                            {item.notes}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Totals */}
      {(cart.length > 0 || activeOrders.length > 0) && (
        <>
          <div className="px-3 py-2 border-t border-gray-200 dark:border-[var(--color-border)] space-y-1 bg-white dark:bg-[var(--color-card)] flex-shrink-0">
            {cart.length > 0 && (
              <div className="flex justify-between text-xs text-gray-600 dark:text-muted-foreground">
                <span>{t("cart.subtotal")}</span>
                <span className="font-medium">{formatCurrency(subtotal)}</span>
              </div>
            )}
            {activeOrders.length > 0 && cart.length > 0 && (
              <div className="flex justify-between text-xs text-gray-500 dark:text-muted-foreground">
                <span>{t("activeOrders.title")}</span>
                <span>{formatCurrency(totalActiveOrdersAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold pt-1 border-t border-gray-300 dark:border-[var(--color-border)]">
              <span className="text-gray-900 dark:text-foreground">{t("cart.total")}</span>
              <span className="text-gray-900 dark:text-foreground">{formatCurrency(total + totalActiveOrdersAmount)}</span>
            </div>
          </div>

          {/* Order type & customer info - for new-sale mode */}
          {onOrderTypeChange && (
            <div className="px-3 sm:px-4 py-3 border-t border-gray-200 dark:border-[var(--color-border)] space-y-3 bg-white dark:bg-[var(--color-card)] flex-shrink-0">
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => onOrderTypeChange("dine_in")}
                  className={cn(
                    "px-3 py-2 rounded-lg font-medium text-xs sm:text-sm transition border",
                    orderType === "dine_in"
                      ? "bg-primary text-white border-primary"
                      : "bg-white dark:bg-[var(--color-card)] text-gray-700 dark:text-foreground border-gray-300 dark:border-[var(--color-border)] hover:bg-gray-50 dark:hover:bg-[var(--color-muted)]"
                  )}
                >
                  {t("payment.dineIn")}
                </button>
                <button
                  onClick={() => onOrderTypeChange("takeaway")}
                  className={cn(
                    "px-3 py-2 rounded-lg font-medium text-xs sm:text-sm transition border",
                    orderType === "takeaway"
                      ? "bg-primary text-white border-primary"
                      : "bg-white dark:bg-[var(--color-card)] text-gray-700 dark:text-foreground border-gray-300 dark:border-[var(--color-border)] hover:bg-gray-50 dark:hover:bg-[var(--color-muted)]"
                  )}
                >
                  {t("payment.takeaway")}
                </button>
              </div>
              {orderType === "takeaway" && onCustomerNameChange && (
                <Input
                  value={customerName || ""}
                  onChange={(e) => onCustomerNameChange(e.target.value)}
                  placeholder={t("payment.customerNamePlaceholder")}
                  className="h-9 text-sm"
                />
              )}
            </div>
          )}

          {/* Action buttons - Tab-style layout */}
          {showActions && (
            <div className="border-t border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] flex-shrink-0">
              {(showSendButton || showPagarButton) && (
                <div className={cn("w-full bg-transparent p-0 grid", showSendButton && showPagarButton ? "grid-cols-2" : "grid-cols-1")}>
                  {showSendButton && (
                    <button
                      onClick={async () => {
                        if (isSendingOrder) return
                        if (onSendOrder) {
                          setIsSendingOrder(true)
                          try {
                            await onSendOrder()
                          } finally {
                            setIsSendingOrder(false)
                          }
                        } else {
                          toast.info(msg("Selecciona una mesa para enviar el pedido"))
                        }
                      }}
                      disabled={(cart.length === 0 && activeOrders.length === 0) || !onSendOrder || isSendingOrder}
                      className="h-12 rounded-none text-sm font-semibold bg-green-600 hover:bg-green-700 text-white disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                    >
                      {isSendingOrder ? t("actions.sending") : t("actions.confirm")}
                    </button>
                  )}
                  {showPagarButton && (
                    <button
                      onClick={async () => {
                        if (isCheckoutBusy) return
                        setIsStartingCheckout(true)
                        try {
                          await onCheckout()
                        } finally {
                          setIsStartingCheckout(false)
                        }
                      }}
                      disabled={cart.length === 0 || isCheckoutBusy}
                      className="h-12 rounded-none text-sm font-medium text-gray-600 dark:text-muted-foreground hover:text-gray-900 dark:hover:text-foreground hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] disabled:text-gray-400 dark:disabled:text-muted-foreground disabled:cursor-not-allowed disabled:hover:bg-transparent transition-colors"
                    >
                      {isCheckoutBusy ? t("actions.creating") : t("actions.pay")}
                    </button>
                  )}
                </div>
              )}
              {autoSendEnabled && (
                <div className="px-3 py-2 text-[11px] text-center text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/20">
                  {t("cart.autoSend")}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
})

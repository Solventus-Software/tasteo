"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"
import { IconChevronDown, IconChevronUp } from "@tabler/icons-react"
import { Badge } from "@/components/ui/badge"
import type { OrderItem } from "@/components/pos/types"
import {
  getSettlementBadges,
  getSettlementBreakdown,
} from "@/lib/utils/internal-consumption"

interface OrderItemWithOptionsProps {
  item: OrderItem
  formatCurrency: (amount: number) => string
  showPrice?: boolean
  expandByDefault?: boolean
}

export function OrderItemWithOptions({ 
  item, 
  formatCurrency,
  showPrice = true,
  expandByDefault = false
}: OrderItemWithOptionsProps) {
  const t = useTranslations("register")
  const [isExpanded, setIsExpanded] = useState(expandByDefault)
  const hasOptions = item.order_item_options && item.order_item_options.length > 0

  const settlement = getSettlementBreakdown({
    partialPaymentId: item.partial_payment_id,
    paymentStatus: item.payment_status,
    paidQuantity: item.paid_quantity,
    internalConsumptionQuantity: item.internal_consumption_quantity,
    quantity: item.quantity,
  })
  const settlementBadges = getSettlementBadges({
    partialPaymentId: item.partial_payment_id,
    paymentStatus: item.payment_status,
    paidQuantity: item.paid_quantity,
    internalConsumptionQuantity: item.internal_consumption_quantity,
    quantity: item.quantity,
  })
  const isPartiallySettled =
    settlement.settledQuantity > 0 && settlement.unpaidQuantity > 0

  // For Todos tab (showPrice = true), show options directly without dropdown
  if (showPrice) {
    // Calculate remaining amount for partially paid items
    // unit_price already includes option adjustments (per schema)
    const remainingAmount = isPartiallySettled
      ? settlement.unpaidQuantity * item.unit_price
      : item.total_price

    return (
      <div>
        <div className="flex justify-between items-start">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold text-gray-900 dark:text-foreground">
                {item.quantity}x {item.menu_item?.name}
              </span>
              {settlementBadges.map((badge) => (
                <Badge
                  key={`${item._id}-${badge.key}`}
                  className={`${badge.className} text-xs px-1.5 py-0`}
                >
                  {badge.label}
                </Badge>
              ))}
            </div>
            {item.special_instructions && (
              <div className="text-sm text-gray-600 dark:text-muted-foreground italic mt-1">{t("partialPayment.note")}: {item.special_instructions}</div>
            )}
            {/* Show options directly without dropdown - only if item has options */}
            {hasOptions && item.order_item_options && item.order_item_options.length > 0 && (
              <div className="mt-1 space-y-0 pl-2 border-l-2 border-gray-300 dark:border-[var(--color-border)]">
                {item.order_item_options.map((optionItem) => (
                  <div key={optionItem._id} className="flex justify-between items-center">
                    <div className="flex-1">
                      <span className="text-xs font-medium text-gray-700 dark:text-foreground">
                        {optionItem.option?.option_group?.name}:
                      </span>
                      <span className="text-xs text-gray-600 dark:text-muted-foreground ml-1">
                        {optionItem.option?.name}
                        {(optionItem.quantity ?? 1) > 1 && ` (x${optionItem.quantity ?? 1})`}
                      </span>
                    </div>
                    {optionItem.price_adjustment > 0 && (
                      <span className="text-xs font-medium text-gray-700 dark:text-foreground ml-4">
                        +{formatCurrency(optionItem.price_adjustment * (optionItem.quantity ?? 1))}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 ml-3">
            {isPartiallySettled ? (
              <div className="text-right">
                <span className="text-sm font-bold text-amber-700 dark:text-amber-300">{formatCurrency(remainingAmount)}</span>
                <span className="block text-xs text-gray-400 dark:text-muted-foreground line-through">{formatCurrency(item.total_price)}</span>
              </div>
            ) : (
              <span className="text-sm font-bold text-gray-900 dark:text-foreground">{formatCurrency(item.total_price)}</span>
            )}
          </div>
        </div>
      </div>
    )
  }

  // For Bar/Kitchen tabs (showPrice = false), show dropdown with indicator
  return (
    <div>
      <div
        className={`flex justify-between items-start ${hasOptions ? 'cursor-pointer hover:bg-gray-100 -mx-2 px-2 py-1 rounded transition-colors' : ''}`}
        onClick={() => hasOptions && setIsExpanded(!isExpanded)}
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-semibold text-gray-900 dark:text-foreground">
              {item.quantity}x {item.menu_item?.name}
            </span>
            {settlementBadges.map((badge) => (
              <Badge
                key={`${item._id}-${badge.key}`}
                className={`${badge.className} text-xs px-1.5 py-0`}
              >
                {badge.label}
              </Badge>
            ))}
            {hasOptions && (
              isExpanded ? (
                <IconChevronUp className="h-4 w-4 text-gray-400 flex-shrink-0" />
              ) : (
                <IconChevronDown className="h-4 w-4 text-gray-400 flex-shrink-0" />
              )
            )}
          </div>
          {item.special_instructions && (
            <div className="text-sm text-gray-600 dark:text-muted-foreground italic mt-1">{t("partialPayment.note")}: {item.special_instructions}</div>
          )}
        </div>
      </div>
      {hasOptions && isExpanded && item.order_item_options && (
        <div className="mt-1 ml-2 space-y-0 pl-3 border-l-2 border-gray-300 dark:border-[var(--color-border)]">
          {item.order_item_options.map((optionItem) => (
            <div key={optionItem._id} className="flex justify-between items-center">
              <div className="flex-1">
                <span className="text-xs font-medium text-gray-700 dark:text-foreground">
                  {optionItem.option?.option_group?.name}:
                </span>
                <span className="text-xs text-gray-600 dark:text-muted-foreground ml-1">
                  {optionItem.option?.name}
                  {(optionItem.quantity ?? 1) > 1 && ` (x${optionItem.quantity ?? 1})`}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

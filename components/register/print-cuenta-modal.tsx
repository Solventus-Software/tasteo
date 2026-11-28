"use client"

import { getErrorMessage } from "@/lib/hooks/convex-mutation-helpers"
import { msg } from "@/lib/i18n/msg"
import { useState, useMemo, useEffect, useRef } from "react"
import { useTranslations } from "next-intl"
import { IconMinus, IconPlus, IconPrinter } from "@tabler/icons-react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { useSessionDetailsConvex, useUnpaidSessionItems } from "@/lib/hooks/use-session"
import { billLines, type MenuDish } from "@/components/register/menu-lines"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/utils/currency"
import { printPreInvoice, isPrinterAvailable, PrintPreInvoiceData, PrintPreInvoiceItem } from "@/lib/printer"

interface PrintCuentaModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sessionId: string
  tableSessionBillMode?: "separate_orders" | "combined_bill"
  restaurantName?: string
  taxRate?: number
}

// Track selected quantities per item (key is item._id)
type SelectedQuantities = Record<string, number>

/**
 * Print Cuenta Modal
 *
 * Allows staff to select which items to include when printing "La Cuenta" (pre-invoice).
 * Uses useUnpaidSessionItems hook which properly handles partial payments (paid_quantity).
 * Horizontal two-column layout on tablets for better usability.
 */
export function PrintCuentaModal({
  open,
  onOpenChange,
  sessionId,
  tableSessionBillMode = "separate_orders",
  restaurantName = "Restaurante",
  taxRate = 10,
}: PrintCuentaModalProps) {
  const t = useTranslations("registerPayments")
  const dataSessionId = open ? sessionId : undefined
  // Use the same hook as unified-payment-modal for proper partial payment handling
  const { orders, itemCount, isLoading } = useUnpaidSessionItems(dataSessionId)
  // Get session details for table info
  const { session: sessionData } = useSessionDetailsConvex(dataSessionId)

  const [selectedQuantities, setSelectedQuantities] = useState<SelectedQuantities>({})
  const [isPrinting, setIsPrinting] = useState(false)
  const didInitializeSelectionForOpenRef = useRef(false)
  const isCombinedBillMode = tableSessionBillMode === "combined_bill"
  const combinedItems = useMemo(
    () =>
      orders.flatMap((order) =>
        order.items.map((item) => ({
          ...item,
          sourceOrderCode: order.orderCode,
        }))
      ),
    [orders]
  )

  const unpaidQuantityByItemId = useMemo(() => {
    const quantities: Record<string, number> = {}
    for (const order of orders) {
      for (const item of order.items) {
        quantities[item._id] = item.unpaidQuantity
      }
    }
    return quantities
  }, [orders])

  // Initialize selection once per modal open, avoiding repeated full resets
  // on every reactive refresh.
  useEffect(() => {
    if (!open) {
      didInitializeSelectionForOpenRef.current = false
      setSelectedQuantities((prev) => (Object.keys(prev).length === 0 ? prev : {}))
      return
    }

    if (didInitializeSelectionForOpenRef.current) return
    if (orders.length === 0) return

    const initialSelection: SelectedQuantities = {}
    for (const order of orders) {
      for (const item of order.items) {
        if (item.unpaidQuantity > 0) {
          initialSelection[item._id] = item.unpaidQuantity
        }
      }
    }
    setSelectedQuantities(initialSelection)
    didInitializeSelectionForOpenRef.current = true
  }, [open, orders])

  // Clamp/remove stale selected item IDs when unpaid items change.
  useEffect(() => {
    if (!open) return
    setSelectedQuantities((prev) => {
      const previousKeys = Object.keys(prev)
      if (previousKeys.length === 0) return prev

      let changed = false
      const next: SelectedQuantities = {}
      for (const itemId of previousKeys) {
        const maxQty = unpaidQuantityByItemId[itemId] ?? 0
        if (maxQty <= 0) {
          changed = true
          continue
        }
        const prevQty = prev[itemId] ?? 0
        const clampedQty = Math.max(0, Math.min(prevQty, maxQty))
        if (clampedQty <= 0) {
          changed = true
          continue
        }
        if (clampedQty !== prevQty) changed = true
        next[itemId] = clampedQty
      }

      if (!changed && Object.keys(next).length === previousKeys.length) {
        return prev
      }
      return next
    })
  }, [open, unpaidQuantityByItemId])

  // Calculate selected totals (base + discount-adjusted)
  const { selectedBaseTotal, selectedDiscountTotal, selectedTotal, selectedCount } = useMemo(() => {
    let baseTotal = 0
    let discountTotal = 0
    let count = 0

    for (const order of orders) {
      let selectedBaseForOrder = 0
      for (const item of order.items) {
        const selectedQty = selectedQuantities[item._id] ?? 0
        if (selectedQty > 0) {
          selectedBaseForOrder += selectedQty * item.unitPrice
          count += selectedQty
        }
      }

      if (selectedBaseForOrder > 0) {
        baseTotal += selectedBaseForOrder

        const fullOrder = (sessionData as {
          orders?: Array<{
            _id: string
            total_amount?: number
            discount_amount?: number
            order_items?: Array<{ paid_quantity?: number; priceAtTime?: number }>
          }>
        } | null)?.orders?.find((o) => String(o._id) === String(order.orderId))

        if (fullOrder) {
          const orderTotal = fullOrder.total_amount ?? 0
          const orderDiscount = Math.max(0, Math.min(fullOrder.discount_amount ?? 0, orderTotal))
          const effectiveOrderTotal = Math.max(0, orderTotal - orderDiscount)
          const paidBaseBefore = (fullOrder.order_items || []).reduce((sum, item) => {
            const paidQty = item.paid_quantity ?? 0
            const price = item.priceAtTime ?? 0
            return sum + Math.max(0, paidQty) * price
          }, 0)

          if (orderTotal > 0) {
            const effectivePaidBefore = Math.round(
              (Math.min(orderTotal, paidBaseBefore) / orderTotal) * effectiveOrderTotal
            )
            const effectivePaidAfter = Math.round(
              (Math.min(orderTotal, paidBaseBefore + selectedBaseForOrder) / orderTotal) * effectiveOrderTotal
            )
            const dueForSelected = Math.max(0, effectivePaidAfter - effectivePaidBefore)
            discountTotal += Math.max(0, selectedBaseForOrder - dueForSelected)
          }
        }
      }
    }

    return {
      selectedBaseTotal: baseTotal,
      selectedDiscountTotal: discountTotal,
      selectedTotal: Math.max(0, baseTotal - discountTotal),
      selectedCount: count,
    }
  }, [orders, selectedQuantities, sessionData])

  const handleSelectAllUnpaid = () => {
    const allUnpaid: SelectedQuantities = {}
    for (const order of orders) {
      for (const item of order.items) {
        allUnpaid[item._id] = item.unpaidQuantity
      }
    }
    setSelectedQuantities(allUnpaid)
  }

  const handleClearSelection = () => {
    setSelectedQuantities({})
  }

  const handleQuantityChange = (itemId: string, maxQty: number, delta: number) => {
    setSelectedQuantities((prev) => {
      const currentQty = prev[itemId] ?? 0
      const newQty = Math.max(0, Math.min(maxQty, currentQty + delta))

      if (newQty === 0) {
        const next = { ...prev }
        delete next[itemId]
        return next
      }

      return { ...prev, [itemId]: newQty }
    })
  }

  const handleSetQuantity = (itemId: string, maxQty: number, qty: number) => {
    const clampedQty = Math.max(0, Math.min(maxQty, qty))
    setSelectedQuantities((prev) => {
      if (clampedQty === 0) {
        const next = { ...prev }
        delete next[itemId]
        return next
      }
      return { ...prev, [itemId]: clampedQty }
    })
  }

  const handlePrint = async () => {
    if (selectedCount === 0 || !sessionData) return

    setIsPrinting(true)
    try {
      // Build items from selected items
      const selected: Array<{ item: (typeof orders)[number]["items"][number]; quantity: number }> = []
      const orderCodesSet = new Set<string>()

      for (const order of orders) {
        for (const item of order.items) {
          const quantity = selectedQuantities[item._id] ?? 0
          if (quantity > 0) {
            orderCodesSet.add(order.orderCode)
            selected.push({ item, quantity })
          }
        }
      }
      const items: PrintPreInvoiceItem[] = billLines(selected)

      // Calculate tax using restaurant's tax rate (IVA included in prices)
      const taxRateDecimal = taxRate / 100
      const subtotal = Math.round(selectedBaseTotal / (1 + taxRateDecimal))
      const taxAmount = selectedBaseTotal - subtotal

      // Get table info
      const table = (sessionData as { table?: { table_number?: string; capacity?: number } }).table
      const expectedGuests = (sessionData as { expected_guests?: number }).expected_guests

      const preInvoiceData: PrintPreInvoiceData = {
        restaurantName,
        tableNumber: table?.table_number || "N/A",
        orderCodes: Array.from(orderCodesSet),
        items,
        subtotal,
        taxRate,
        taxAmount,
        discountAmount: selectedDiscountTotal > 0 ? selectedDiscountTotal : undefined,
        totalAmount: selectedTotal,
        dateTime: new Date().toISOString(),
        guestCount: (() => {
          const guests = expectedGuests || table?.capacity
          return guests && guests > 1 ? guests : undefined
        })(),
      }

      if (isPrinterAvailable()) {
        const result = printPreInvoice(preInvoiceData)
        if (result.success) {
          toast.success(msg("La cuenta se ha enviado a la impresora"))
          onOpenChange(false)
        } else {
          toast.error(msg("Error de impresion: {errorMessage}", { errorMessage: result.errorMessage }))
        }
      } else {
        // Fallback: Notify user when printer is unavailable
        toast.info(msg("Impresora no disponible."))
        onOpenChange(false)
      }
    } catch (error) {
      const message = getErrorMessage(error)
      toast.error(msg("Error al imprimir: {message}", { message }))
    } finally {
      setIsPrinting(false)
    }
  }

  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) {
      setSelectedQuantities({})
    }
    onOpenChange(newOpen)
  }

  // Render items list (used in both mobile and desktop layouts)
  const renderItemsList = () => {
    const renderItemRow = (
      item: {
        _id: string;
        unpaidQuantity: number;
        itemName?: string;
        menu?: MenuDish;
        paidQuantity: number;
        options?: Array<{ optionName?: string }>;
        unpaidTotalPrice: number;
        sourceOrderCode?: string;
      },
      showOrderCode: boolean
    ) => {
      const selectedQty = selectedQuantities[item._id] ?? 0
      const isSelected = selectedQty > 0
      const isSingleItem = item.unpaidQuantity === 1
      const hasPartialPayment = item.paidQuantity > 0

      return (
        <div
          key={item._id}
          onClick={
            isSingleItem
              ? () =>
                  handleSetQuantity(
                    item._id,
                    item.unpaidQuantity,
                    isSelected ? 0 : 1
                  )
              : undefined
          }
          className={cn(
            "flex items-center gap-4 px-4 py-3 transition-colors",
            isSelected && "bg-gray-50 dark:bg-[var(--color-muted)]/50",
            isSingleItem &&
              "cursor-pointer hover:bg-gray-50 dark:hover:bg-[var(--color-muted)]"
          )}
        >
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-base font-medium text-gray-900 dark:text-foreground">
                {item.unpaidQuantity}x {item.itemName}
                {item.menu && (
                  <span className="text-[11px] text-violet-700 dark:text-violet-300"> · {item.menu.menuName}</span>
                )}
              </p>
              {showOrderCode && item.sourceOrderCode && (
                <span className="px-2 py-0.5 text-xs font-medium bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300 rounded">
                  {t("printBill.order", { code: item.sourceOrderCode })}
                </span>
              )}
              {hasPartialPayment && (
                <span className="px-2 py-0.5 text-xs font-medium bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 rounded">
                  {t("printBill.paidCount", { count: item.paidQuantity })}
                </span>
              )}
            </div>
            {item.options && item.options.length > 0 && (
              <p className="text-sm text-gray-500 dark:text-muted-foreground mt-1">
                {item.options
                  .map((o) => o.optionName)
                  .filter(Boolean)
                  .join(", ")}
              </p>
            )}
          </div>

          <div className="flex items-center gap-3">
            <span className="text-base font-bold text-gray-900 dark:text-foreground whitespace-nowrap">
              {formatCurrency(item.unpaidTotalPrice)}
            </span>

            {isSingleItem ? (
              <div
                className={cn(
                  "h-7 w-7 rounded-lg border-2 flex items-center justify-center transition-colors flex-shrink-0",
                  isSelected
                    ? "bg-gray-900 border-gray-900 dark:bg-foreground dark:border-foreground"
                    : "border-gray-300 dark:border-[var(--color-border)]"
                )}
              >
                {isSelected && (
                  <svg
                    className="h-4 w-4 text-white dark:text-background"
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
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation()
                    handleQuantityChange(item._id, item.unpaidQuantity, -1)
                  }}
                  disabled={selectedQty === 0}
                  className="h-9 w-9 p-0 border-gray-300 dark:border-[var(--color-border)]"
                >
                  <IconMinus className="h-4 w-4" />
                </Button>
                <span
                  className={cn(
                    "w-6 text-center text-base font-semibold",
                    isSelected
                      ? "text-gray-900 dark:text-foreground"
                      : "text-gray-400 dark:text-muted-foreground"
                  )}
                >
                  {selectedQty}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation()
                    handleQuantityChange(item._id, item.unpaidQuantity, 1)
                  }}
                  disabled={selectedQty >= item.unpaidQuantity}
                  className="h-9 w-9 p-0 border-gray-300 dark:border-[var(--color-border)]"
                >
                  <IconPlus className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
        </div>
      )
    }

    if (isCombinedBillMode) {
      return (
        <div className="space-y-4">
          <div className="border border-gray-200 dark:border-[var(--color-border)] rounded-xl overflow-hidden">
            <div className="bg-gray-50 dark:bg-[var(--color-muted)] px-4 py-3 border-b border-gray-200 dark:border-[var(--color-border)] flex items-center justify-between gap-3">
              <span className="text-base font-semibold text-gray-700 dark:text-foreground">
                {t("common.tableBill")}
              </span>
              <span className="text-base font-bold text-gray-900 dark:text-foreground">
                {formatCurrency(
                  combinedItems.reduce(
                    (sum, item) => sum + item.unpaidTotalPrice,
                    0
                  )
                )}
              </span>
            </div>
            <div className="divide-y divide-gray-100 dark:divide-[var(--color-border)]">
              {combinedItems.map((item) => renderItemRow(item, true))}
            </div>
          </div>
        </div>
      )
    }

    return (
      <div className="space-y-4">
        {orders.map((order) => (
          <div
            key={order.orderId}
            className="border border-gray-200 dark:border-[var(--color-border)] rounded-xl overflow-hidden"
          >
            <div className="bg-gray-50 dark:bg-[var(--color-muted)] px-4 py-3 border-b border-gray-200 dark:border-[var(--color-border)]">
              <span className="text-base font-semibold text-gray-700 dark:text-foreground">
                {t("printBill.order", { code: order.orderCode })}
              </span>
            </div>

            <div className="divide-y divide-gray-100 dark:divide-[var(--color-border)]">
              {order.items.map((item) => renderItemRow(item, false))}
            </div>
          </div>
        ))}
      </div>
    )
  }

  // Render summary panel (total + buttons) - used on right side for desktop
  const renderSummaryPanel = () => (
    <div className="flex flex-col h-full justify-between">
      {/* Total display - large and centered */}
      <div className="flex-1 flex flex-col items-center justify-center">
        <div className="text-center">
          <p className="text-lg text-gray-500 dark:text-muted-foreground mb-2">
            {t("printBill.selectedTotal")}
          </p>
          <p className="text-5xl font-bold text-gray-900 dark:text-foreground mb-2">
            {formatCurrency(selectedTotal)}
          </p>
          {selectedDiscountTotal > 0 && (
            <>
              <p className="text-sm text-gray-400 dark:text-muted-foreground line-through">
                {formatCurrency(selectedBaseTotal)}
              </p>
              <p className="text-sm font-semibold text-orange-600 dark:text-orange-400 mt-1">
                {t("printBill.discount", { amount: formatCurrency(selectedDiscountTotal) })}
              </p>
            </>
          )}
          <p className="text-base text-gray-500 dark:text-muted-foreground">
            {t("printBill.itemCount", { count: selectedCount })}
          </p>
        </div>
      </div>

      {/* Action buttons - large and accessible */}
      <div className="space-y-3">
        <Button
          onClick={handlePrint}
          disabled={isPrinting || selectedCount === 0}
          className="w-full h-14 text-lg font-semibold bg-gray-900 hover:bg-gray-800 dark:bg-foreground dark:hover:bg-foreground/90 text-white dark:text-background"
        >
          {isPrinting ? (
            <>
              <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white dark:border-background mr-3"></div>
              {t("printBill.printing")}
            </>
          ) : (
            <>
              <IconPrinter className="mr-3 h-5 w-5" />
              {t("printBill.title")}
            </>
          )}
        </Button>
        <Button
          variant="outline"
          onClick={() => handleOpenChange(false)}
          className="w-full h-12 text-base font-medium border-gray-300 dark:border-[var(--color-border)] text-gray-700 dark:text-foreground hover:bg-gray-50 dark:hover:bg-[var(--color-muted)]"
        >
          {t("common.cancel")}
        </Button>
      </div>
    </div>
  )

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-lg lg:max-w-4xl max-h-[90vh] p-0 gap-0 bg-white dark:bg-[var(--color-card)] border-gray-200 dark:border-[var(--color-border)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200 dark:border-[var(--color-border)] flex-shrink-0">
          <DialogTitle className="text-xl font-semibold text-gray-900 dark:text-foreground">
            {t("printBill.title")}
          </DialogTitle>
          <p className="text-sm text-gray-500 dark:text-muted-foreground mt-1">
            {t("printBill.description")}
          </p>
        </div>

        {/* Content */}
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900 dark:border-foreground"></div>
          </div>
        ) : orders.length === 0 || itemCount === 0 ? (
          <div className="text-center py-12 px-6">
            <p className="text-gray-500 dark:text-muted-foreground">
              {t("printBill.noItems")}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile: Stacked layout */}
            <div className="lg:hidden flex-1 overflow-hidden flex flex-col">
              {/* Select All / Clear buttons */}
              <div className="flex gap-2 px-6 py-3 border-b border-gray-100 dark:border-[var(--color-border)]">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleSelectAllUnpaid}
                  className="text-sm font-medium border-gray-300 dark:border-[var(--color-border)] text-gray-700 dark:text-foreground"
                >
                  {t("printBill.selectAll", { count: itemCount })}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleClearSelection}
                  disabled={selectedCount === 0}
                  className="text-sm font-medium border-gray-300 dark:border-[var(--color-border)] text-gray-700 dark:text-foreground"
                >
                  {t("printBill.clear")}
                </Button>
              </div>

              {/* Scrollable items */}
              <div className="flex-1 overflow-y-auto px-6 py-4">
                {renderItemsList()}
              </div>

              {/* Fixed footer */}
              <div className="border-t border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] flex-shrink-0 px-6 py-4 space-y-4">
                {/* Total display */}
                <div className="text-center py-4 bg-gray-50 dark:bg-[var(--color-muted)] rounded-xl border border-gray-200 dark:border-[var(--color-border)]">
                  <p className="text-sm text-gray-500 dark:text-muted-foreground mb-1">
                    {t("printBill.selectedTotalCount", { count: selectedCount })}
                  </p>
                  <p className="text-3xl font-bold text-gray-900 dark:text-foreground">
                    {formatCurrency(selectedTotal)}
                  </p>
                  {selectedDiscountTotal > 0 && (
                    <>
                      <p className="text-xs text-gray-400 dark:text-muted-foreground line-through mt-1">
                        {formatCurrency(selectedBaseTotal)}
                      </p>
                      <p className="text-xs font-semibold text-orange-600 dark:text-orange-400 mt-1">
                        {t("printBill.discount", { amount: formatCurrency(selectedDiscountTotal) })}
                      </p>
                    </>
                  )}
                </div>

                {/* Action buttons */}
                <div className="flex gap-3">
                  <Button
                    variant="outline"
                    onClick={() => handleOpenChange(false)}
                    className="flex-1 h-12 text-base font-medium border-gray-300 dark:border-[var(--color-border)] text-gray-700 dark:text-foreground hover:bg-gray-50 dark:hover:bg-[var(--color-muted)]"
                  >
                    {t("common.cancel")}
                  </Button>
                  <Button
                    onClick={handlePrint}
                    disabled={isPrinting || selectedCount === 0}
                    className="flex-1 h-12 text-base font-semibold bg-gray-900 hover:bg-gray-800 dark:bg-foreground dark:hover:bg-foreground/90 text-white dark:text-background"
                  >
                    {isPrinting ? (
                      <>
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white dark:border-background mr-2"></div>
                        {t("printBill.printing")}
                      </>
                    ) : (
                      <>
                        <IconPrinter className="mr-2 h-5 w-5" />
                        {t("printBill.print")}
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>

            {/* Desktop/Tablet: Horizontal two-column layout */}
            <div className="hidden lg:flex flex-1 overflow-hidden">
              {/* Left panel: Items list */}
              <div className="flex-1 overflow-hidden flex flex-col border-r border-gray-200 dark:border-[var(--color-border)]">
                {/* Select All / Clear buttons */}
                <div className="flex gap-3 px-6 py-4 border-b border-gray-100 dark:border-[var(--color-border)]">
                  <Button
                    variant="outline"
                    onClick={handleSelectAllUnpaid}
                    className="h-10 px-4 text-sm font-medium border-gray-300 dark:border-[var(--color-border)] text-gray-700 dark:text-foreground hover:bg-gray-50 dark:hover:bg-[var(--color-muted)]"
                  >
                    {t("printBill.selectAll", { count: itemCount })}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={handleClearSelection}
                    disabled={selectedCount === 0}
                    className="h-10 px-4 text-sm font-medium border-gray-300 dark:border-[var(--color-border)] text-gray-700 dark:text-foreground hover:bg-gray-50 dark:hover:bg-[var(--color-muted)]"
                  >
                    {t("printBill.clearSelection")}
                  </Button>
                </div>

                {/* Scrollable items */}
                <div className="flex-1 overflow-y-auto px-6 py-4">
                  {renderItemsList()}
                </div>
              </div>

              {/* Right panel: Summary + actions */}
              <div className="w-[320px] flex-shrink-0 p-6 bg-gray-50/50 dark:bg-[var(--color-muted)]/30">
                {renderSummaryPanel()}
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

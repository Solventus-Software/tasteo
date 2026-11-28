"use client"

import { getErrorMessage } from "@/lib/hooks/convex-mutation-helpers"
import { msg } from "@/lib/i18n/msg"
import { useState, useMemo, useEffect } from "react"
import {
  useUnpaidSessionItems,
  usePartialPayment,
  useSessionDetailsConvex,
  useSplitPeoplePlanState,
  useUpsertSplitPeoplePlan,
  useConvertSelectedItemsToInternalConsumption,
  useCreateSplitPeopleQuote,
  usePaySplitPeopleQuote,
  type ItemPaymentSelection,
  type SplitPeopleQuoteResult,
} from "@/lib/hooks/use-session"
import { useMutation } from "convex/react"
import { api } from "@/convex/_generated/api"
import { Id } from "@/convex/_generated/dataModel"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { formatCurrency } from "@/lib/utils/currency"
import { renderUnifiedPaymentModal } from "./unified-payment-modal-render"

interface UnifiedPaymentModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sessionId: string
  /** Display mode for table session bill: separate orders (default) or one combined bill */
  tableSessionBillMode?: "separate_orders" | "combined_bill"
  /** Initial mode: 'all' for pay all, 'select' for item selection */
  initialMode?: "all" | "select"
  /** Optional: filter to show only items from a specific order */
  orderId?: string
  /** Called after a payment is successfully processed */
  onPaymentComplete?: () => void
}

// Track selected quantities per item
type SelectedQuantities = Record<string, number>
type UnpaidOrderLike = {
  items: Array<{ _id: string; unpaidQuantity: number }>
}
type SplitStrategy = "items" | "people"
type SplitStep = "method" | "configure" | "payment"
const MAX_AMOUNT_CENTS = 99_999_999 // 999,999.99

interface PaymentCompletionSnapshot {
  paymentMethod: "cash" | "card"
  totalPaidCents: number
  cashReceivedCents: number
  changeCents: number
  tipCents: number
}

interface InternalConsumptionCompletionSnapshot {
  itemsUpdated: number
  totalCostCents: number
  totalValueCents: number
}

function calculateEffectivePaidAmount(
  basePaidAmount: number,
  orderTotalAmount: number,
  orderDiscountAmount: number
): number {
  if (orderTotalAmount <= 0) return 0
  const paidClamped = Math.max(0, Math.min(basePaidAmount, orderTotalAmount))
  const discountClamped = Math.max(0, Math.min(orderDiscountAmount, orderTotalAmount))
  const effectiveOrderTotal = orderTotalAmount - discountClamped
  return Math.round((paidClamped / orderTotalAmount) * effectiveOrderTotal)
}

function calculateDiscountAdjustedChunkDue(
  basePaidBefore: number,
  baseToPayNow: number,
  orderTotalAmount: number,
  orderDiscountAmount: number
): number {
  if (baseToPayNow <= 0 || orderTotalAmount <= 0) return 0

  const effectivePaidBefore = calculateEffectivePaidAmount(
    basePaidBefore,
    orderTotalAmount,
    orderDiscountAmount
  )
  const effectivePaidAfter = calculateEffectivePaidAmount(
    Math.min(orderTotalAmount, basePaidBefore + baseToPayNow),
    orderTotalAmount,
    orderDiscountAmount
  )
  return Math.max(0, effectivePaidAfter - effectivePaidBefore)
}

function normalizeRawBaseToOrderTotal(
  rawPaidBase: number,
  rawOrderBaseTotal: number,
  orderTotalAmount: number
): number {
  if (orderTotalAmount <= 0) return 0
  const paidRawClamped = Math.max(0, rawPaidBase)
  if (rawOrderBaseTotal <= 0) return Math.min(orderTotalAmount, paidRawClamped)
  const rawClamped = Math.min(paidRawClamped, rawOrderBaseTotal)
  return Math.round((rawClamped / rawOrderBaseTotal) * orderTotalAmount)
}

function computeSplitShareAmount(
  remainingDue: number,
  remainingPeople: number
): number {
  if (remainingDue <= 0) return 0
  const people = Math.max(1, remainingPeople)
  const base = Math.floor(remainingDue / people)
  const remainder = remainingDue % people
  return remainder > 0 ? base + 1 : base
}

function buildAllUnpaidQuantities(orders: UnpaidOrderLike[]): SelectedQuantities {
  const allQuantities: SelectedQuantities = {}
  for (const order of orders) {
    for (const item of order.items) {
      if (item.unpaidQuantity > 0) {
        allQuantities[item._id] = item.unpaidQuantity
      }
    }
  }
  return allQuantities
}

function buildSelectedItemSelections(
  orders: Array<{
    items: Array<{ _id: string }>
  }>,
  selectedQuantities: SelectedQuantities
): ItemPaymentSelection[] {
  const items: ItemPaymentSelection[] = []
  for (const order of orders) {
    for (const item of order.items) {
      const selectedQty = selectedQuantities[item._id] ?? 0
      if (selectedQty > 0) {
        items.push({
          orderItemId: item._id,
          quantityToPay: selectedQty,
        })
      }
    }
  }
  return items
}

function areSelectedQuantitiesEqual(
  current: SelectedQuantities,
  next: SelectedQuantities
) {
  const currentEntries = Object.entries(current)
  const nextEntries = Object.entries(next)
  if (currentEntries.length !== nextEntries.length) return false
  for (const [itemId, qty] of currentEntries) {
    if (next[itemId] !== qty) return false
  }
  return true
}

/**
 * Unified Payment Modal
 *
 * Combines "Mark All Paid" and "Partial Payment" into a single interface.
 * Features:
 * - Toggle between "Pagar todo" and "Pago parcial" modes
 * - Horizontal layout on desktop: left side (items + payment method), right side (numeric keypad)
 * - Numeric keypad for cash entry
 * - Quick amount buttons (€5, €10, €20, €50, Exact)
 * - Cash/Card payment method selection
 * - Single invoice creation for all items
 */
export function UnifiedPaymentModal({
  open,
  onOpenChange,
  sessionId,
  tableSessionBillMode = "separate_orders",
  initialMode = "all",
  orderId,
  onPaymentComplete,
}: UnifiedPaymentModalProps) {
  const t = useTranslations("register.partialPayment")
  const tp = useTranslations("registerPayments")
  const dataSessionId = open ? sessionId : undefined
  const {
    orders: allOrders,
    itemCount: allItemCount,
    totalUnpaid: allTotalUnpaid,
    isLoading,
  } = useUnpaidSessionItems(dataSessionId)
  const { session: sessionData } = useSessionDetailsConvex(dataSessionId)

  // Filter to a specific order if orderId is provided
  const orders = useMemo(() => {
    if (!orderId) return allOrders
    return allOrders.filter((o) => o.orderId === orderId)
  }, [allOrders, orderId])

  const unpaidQuantityByItemId = useMemo(() => {
    const quantities: Record<string, number> = {}
    for (const order of orders) {
      for (const item of order.items) {
        quantities[item._id] = item.unpaidQuantity
      }
    }
    return quantities
  }, [orders])

  const itemCount = useMemo(() => {
    if (!orderId) return allItemCount
    return orders.reduce((sum, o) => sum + o.items.length, 0)
  }, [orders, orderId, allItemCount])

  const orderFinancials = useMemo(() => {
    const map = new Map<string, {
      orderTotal: number
      orderDiscount: number
      rawOrderBaseTotal: number
      rawPaidBaseBefore: number
      normalizedPaidBaseBefore: number
    }>()
    const detailedOrders = (sessionData as {
      orders?: Array<{
        _id: string
        total_amount?: number
        discount_amount?: number
        order_items?: Array<{ quantity?: number; paid_quantity?: number; priceAtTime?: number }>
      }>
    } | null)?.orders ?? []

    for (const fullOrder of detailedOrders) {
      const orderTotal = fullOrder.total_amount ?? 0
      const orderDiscount = Math.max(0, Math.min(fullOrder.discount_amount ?? 0, orderTotal))
      const rawOrderBaseTotal = (fullOrder.order_items || []).reduce((sum, item) => {
        const qty = Math.max(0, item.quantity ?? 0)
        const price = item.priceAtTime ?? 0
        return sum + qty * price
      }, 0)
      const rawPaidBaseBefore = (fullOrder.order_items || []).reduce((sum, item) => {
        const paidQty = item.paid_quantity ?? 0
        const price = item.priceAtTime ?? 0
        return sum + Math.max(0, paidQty) * price
      }, 0)
      const normalizedPaidBaseBefore = normalizeRawBaseToOrderTotal(
        rawPaidBaseBefore,
        rawOrderBaseTotal,
        orderTotal
      )

      map.set(String(fullOrder._id), {
        orderTotal,
        orderDiscount,
        rawOrderBaseTotal,
        rawPaidBaseBefore,
        normalizedPaidBaseBefore,
      })
    }

    return map
  }, [sessionData])

  const totalUnpaid = useMemo(() => {
    if (orders.length === 0) return 0
    let totalDueFromOrders = 0
    let hasOrderDue = false
    for (const order of orders) {
      if (typeof order.orderTotalUnpaid === "number") {
        hasOrderDue = true
        totalDueFromOrders += Math.max(0, order.orderTotalUnpaid)
      }
    }
    if (hasOrderDue) return totalDueFromOrders
    return Math.max(0, allTotalUnpaid)
  }, [orders, allTotalUnpaid])
  const { plan: splitPeoplePlan } = useSplitPeoplePlanState(open ? sessionId : undefined, orderId)
  const { mutateAsync: upsertSplitPeoplePlan } = useUpsertSplitPeoplePlan()
  const { mutateAsync: createSplitPeopleQuote, isPending: isCreatingSplitPeopleQuote } = useCreateSplitPeopleQuote()
  const { mutateAsync: paySplitPeopleQuote, isPending: isPayingSplitPeopleQuote } = usePaySplitPeopleQuote()
  const { mutateAsync: payItems, isPending: isPayingItems } = usePartialPayment()
  const {
    mutateAsync: convertSelectedItemsToInternalConsumption,
    isPending: isConvertingToInternalConsumption,
  } = useConvertSelectedItemsToInternalConsumption()
  const bulkMarkPaid = useMutation(api.sessions.bulkMarkPaid)

  // State
  const [mode, setMode] = useState<"all" | "select">(initialMode)
  const [selectedQuantities, setSelectedQuantities] = useState<SelectedQuantities>({})
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "card">("card")
  const [cashReceivedCents, setCashReceivedCents] = useState(0)
  const [cashInputText, setCashInputText] = useState("")
  const [tipInputText, setTipInputText] = useState("")
  const [isBulkPaying, setIsBulkPaying] = useState(false)

  // Discount state
  const [discountType, setDiscountType] = useState<"fixed" | "percent">("fixed")
  const [discountInputCents, setDiscountInputCents] = useState(0)
  const [showCashCustom, setShowCashCustom] = useState(false)
  const [showDiscountEditor, setShowDiscountEditor] = useState(false)
  const [showReceiptStep, setShowReceiptStep] = useState(false)
  const [paymentCompleted, setPaymentCompleted] = useState(false)
  const [paymentSnapshot, setPaymentSnapshot] = useState<PaymentCompletionSnapshot | null>(null)
  const [completionMode, setCompletionMode] = useState<"payment" | "internal-consumption">("payment")
  const [internalConsumptionSnapshot, setInternalConsumptionSnapshot] =
    useState<InternalConsumptionCompletionSnapshot | null>(null)
  const [splitStrategy, setSplitStrategy] = useState<SplitStrategy>("items")
  const [splitStep, setSplitStep] = useState<SplitStep>(initialMode === "select" ? "method" : "payment")
  const [splitPeopleCount, setSplitPeopleCount] = useState(2)
  const [splitPeopleQuote, setSplitPeopleQuote] = useState<SplitPeopleQuoteResult | null>(null)
  const isCombinedBillMode = tableSessionBillMode === "combined_bill"

  // Shared keypad target: which field the numeric keypad controls
  const [keypadTarget, setKeypadTarget] = useState<"cash" | "discount" | "tip">("discount")

  // Reset mode and base state when modal opens.
  // Do not depend on `orders`, otherwise reactive query updates can reset
  // split flow while the modal is already open.
  useEffect(() => {
    if (open && !showReceiptStep && !paymentCompleted) {
      setMode(initialMode)
      setCashReceivedCents(0)
      setCashInputText("")
      setTipInputText("")
      setPaymentMethod("card")
      setDiscountType("fixed")
      setDiscountInputCents(0)
      setKeypadTarget("discount")
      setShowCashCustom(false)
      setShowDiscountEditor(false)
      setShowReceiptStep(false)
      setPaymentCompleted(false)
      setPaymentSnapshot(null)
      setCompletionMode("payment")
      setInternalConsumptionSnapshot(null)
      setSplitStrategy("items")
      setSplitStep(initialMode === "select" ? "method" : "payment")
      setSplitPeopleCount(2)
      setSplitPeopleQuote(null)

      // In "all" mode, auto-select all items
      if (initialMode === "all") {
        const allQuantities = buildAllUnpaidQuantities(orders)
        setSelectedQuantities((prev) =>
          areSelectedQuantitiesEqual(prev, allQuantities) ? prev : allQuantities
        )
      } else {
        setSelectedQuantities((prev) =>
          Object.keys(prev).length === 0 ? prev : {}
        )
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialMode, showReceiptStep, paymentCompleted])

  // Keep "pay all" selection synced with unpaid items as data refreshes.
  useEffect(() => {
    if (mode === "all") {
      const allQuantities = buildAllUnpaidQuantities(orders)
      setSelectedQuantities((prev) =>
        areSelectedQuantitiesEqual(prev, allQuantities) ? prev : allQuantities
      )
    }
  }, [mode, orders])

  // Prune stale selections as unpaid items change.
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
        if (clampedQty !== prevQty) {
          changed = true
        }
        next[itemId] = clampedQty
      }

      if (!changed && Object.keys(next).length === previousKeys.length) {
        return prev
      }
      return next
    })
  }, [open, unpaidQuantityByItemId])

  useEffect(() => {
    // Keep split/full transitions clean: editors stay collapsed until explicitly opened
    setShowCashCustom(false)
    setShowDiscountEditor(false)
    if (mode === "select") {
      // Clear selection only on mode transition, not on each orders refresh.
      setSelectedQuantities((prev) =>
        Object.keys(prev).length === 0 ? prev : {}
      )
      setSplitStrategy("items")
      setSplitStep("method")
      setSplitPeopleQuote(null)
    } else {
      setSplitStep("payment")
      setSplitPeopleQuote(null)
    }
  }, [mode])

  // Calculate selected total based on selected items (respecting existing order discounts)
  const { selectedTotal, selectedCount } = useMemo(() => {
    let dueTotal = 0
    let count = 0

    for (const order of orders) {
      const orderRemainingDue = typeof order.orderTotalUnpaid === "number"
        ? Math.max(0, order.orderTotalUnpaid)
        : Number.POSITIVE_INFINITY
      let selectedBaseForOrder = 0
      for (const item of order.items) {
        const selectedQty = selectedQuantities[item._id] ?? 0
        if (selectedQty > 0) {
          selectedBaseForOrder += selectedQty * item.unitPrice
          count += selectedQty
        }
      }

      if (selectedBaseForOrder <= 0) continue
      const financial = orderFinancials.get(String(order.orderId))
      if (!financial || financial.orderTotal <= 0) {
        dueTotal += Math.min(selectedBaseForOrder, orderRemainingDue)
        continue
      }

      const normalizedPaidAfter = normalizeRawBaseToOrderTotal(
        financial.rawPaidBaseBefore + selectedBaseForOrder,
        financial.rawOrderBaseTotal,
        financial.orderTotal
      )
      const normalizedChunkBase = Math.max(
        0,
        normalizedPaidAfter - financial.normalizedPaidBaseBefore
      )
      const dueForOrder = calculateDiscountAdjustedChunkDue(
        financial.normalizedPaidBaseBefore,
        normalizedChunkBase,
        financial.orderTotal,
        financial.orderDiscount
      )
      dueTotal += Math.min(dueForOrder, orderRemainingDue)
    }

    return { selectedTotal: dueTotal, selectedCount: count }
  }, [orders, selectedQuantities, orderFinancials])

  const safeSelectedTotal = Number.isFinite(selectedTotal) ? Math.max(0, selectedTotal) : 0

  const splitPerPersonAmount = useMemo(() => {
    return computeSplitShareAmount(totalUnpaid, splitPeopleCount)
  }, [splitPeopleCount, totalUnpaid])

  const splitPeopleDisplayShare = splitPeopleQuote?.shareAmount ?? splitPerPersonAmount

  const splitPeopleDisplayRemainingDue = splitPeopleQuote?.remainingDue ?? totalUnpaid

  const isPeoplePaymentStep =
    mode === "select" && splitStrategy === "people" && splitStep === "payment"

  const pricingBaseAmount = isPeoplePaymentStep
    ? Math.max(0, splitPeopleDisplayShare)
    : safeSelectedTotal

  // Calculate discount amount in cents, clamped to [0, pricingBaseAmount]
  const discountAmountCents = useMemo(() => {
    if (discountInputCents <= 0 || pricingBaseAmount <= 0) return 0
    if (discountType === "fixed") {
      return Math.max(0, Math.min(discountInputCents, pricingBaseAmount))
    }
    // Percent: discountInputCents is basis points (1000 = 10%)
    const percent = Math.min(discountInputCents, 10000) // max 100%
    return Math.round((pricingBaseAmount * percent) / 10000)
  }, [discountType, discountInputCents, pricingBaseAmount])

  const safeDiscountAmountCents = Number.isFinite(discountAmountCents)
    ? Math.max(0, Math.round(discountAmountCents))
    : 0

  const existingOrderDiscountCents = useMemo(() => {
    return orders.reduce((sum, order) => {
      const financial = orderFinancials.get(String(order.orderId))
      return sum + Math.max(0, financial?.orderDiscount ?? 0)
    }, 0)
  }, [orders, orderFinancials])

  const combinedVisibleDiscountCents = existingOrderDiscountCents + safeDiscountAmountCents

  const totalAfterDiscount = Math.max(0, pricingBaseAmount - safeDiscountAmountCents)
  const tipAmountCents = useMemo(() => {
    if (paymentMethod !== "card") return 0
    const normalized = tipInputText.replace(",", ".")
    const safe = normalized.endsWith(".") ? normalized.slice(0, -1) : normalized
    if (!safe) return 0
    const value = Number.parseFloat(safe)
    if (!Number.isFinite(value) || value < 0) return 0
    return Math.max(0, Math.min(MAX_AMOUNT_CENTS, Math.round(value * 100)))
  }, [paymentMethod, tipInputText])
  const totalToCharge = Math.max(
    0,
    totalAfterDiscount + (paymentMethod === "card" ? tipAmountCents : 0)
  )

  const resolveEffectiveCashReceivedCents = (amountDueCents: number) => {
    if (paymentMethod !== "cash") return 0
    if (cashReceivedCents > 0) return cashReceivedCents
    return Math.max(0, amountDueCents)
  }

  // Calculate change (empty cash input defaults to exact amount)
  const changeCents = resolveEffectiveCashReceivedCents(totalAfterDiscount) - totalAfterDiscount

  // Check if confirm button should be disabled
  const isPending =
    isPayingItems ||
    isBulkPaying ||
    isPayingSplitPeopleQuote ||
    isConvertingToInternalConsumption
  const hasPayableSelection = isPeoplePaymentStep ? pricingBaseAmount > 0 : selectedCount > 0

  const isConfirmDisabled = isPending ||
    !hasPayableSelection ||
    (paymentMethod === "cash" && changeCents < 0)

  const handleSelectAll = () => {
    const allQuantities = buildAllUnpaidQuantities(orders)
    setSelectedQuantities((prev) =>
      areSelectedQuantitiesEqual(prev, allQuantities) ? prev : allQuantities
    )
  }

  const handleClearSelection = () => {
    setSelectedQuantities({})
  }

  const handleToggleOrder = (orderId: string) => {
    const order = orders.find((o) => o.orderId === orderId)
    if (!order) return

    // Check if all items in this order are already fully selected
    const allSelected = order.items.every(
      (item) => (selectedQuantities[item._id] ?? 0) >= item.unpaidQuantity
    )

    setSelectedQuantities((prev) => {
      const next = { ...prev }
      for (const item of order.items) {
        if (allSelected) {
          // Deselect all items in this order
          delete next[item._id]
        } else {
          // Select all items in this order to their max unpaid quantity
          next[item._id] = item.unpaidQuantity
        }
      }
      return next
    })
  }

  const handleToggleGroupItems = (
    items: Array<{ _id: string; unpaidQuantity: number }>
  ) => {
    const allSelected = items.every(
      (item) => (selectedQuantities[item._id] ?? 0) >= item.unpaidQuantity
    )

    setSelectedQuantities((prev) => {
      const next = { ...prev }
      for (const item of items) {
        if (allSelected) {
          delete next[item._id]
        } else {
          next[item._id] = item.unpaidQuantity
        }
      }
      return next
    })
  }

  const handleQuantityChange = (itemId: string, unpaidQuantity: number, delta: number) => {
    setSelectedQuantities((prev) => {
      const currentQty = prev[itemId] ?? 0
      const newQty = Math.max(0, Math.min(unpaidQuantity, currentQty + delta))

      if (newQty === 0) {
        const next = { ...prev }
        delete next[itemId]
        return next
      }

      return { ...prev, [itemId]: newQty }
    })
  }

  const handleSetQuantity = (itemId: string, unpaidQuantity: number, qty: number) => {
    const clampedQty = Math.max(0, Math.min(unpaidQuantity, qty))
    setSelectedQuantities((prev) => {
      if (clampedQty === 0) {
        const next = { ...prev }
        delete next[itemId]
        return next
      }
      return { ...prev, [itemId]: clampedQty }
    })
  }

  const handleInternalConsumptionClick = async () => {
    if (isPeoplePaymentStep) {
      toast.error(msg("Consumo interno no está disponible en reparto por personas"))
      return
    }

    const items =
      mode === "all"
        ? buildSelectedItemSelections(orders, buildAllUnpaidQuantities(orders))
        : buildSelectedItemSelections(orders, selectedQuantities)

    if (items.length === 0) {
      toast.error(msg("Selecciona al menos un producto para pasarlo a consumo interno"))
      return
    }

    try {
      const result = await convertSelectedItemsToInternalConsumption({
        sessionId,
        scopeOrderId: orderId,
        items,
      })

      setCompletionMode("internal-consumption")
      setInternalConsumptionSnapshot({
        itemsUpdated: result.itemsUpdated,
        totalCostCents: result.totalInternalConsumptionCost,
        totalValueCents: result.totalInternalConsumptionValue,
      })
      setPaymentSnapshot(null)
      setShowReceiptStep(true)
      setPaymentCompleted(false)
      setSplitPeopleQuote(null)
      if (mode === "select") {
        setSelectedQuantities({})
      }
    } catch (error) {
      const message = getErrorMessage(error)
      toast.error(msg("Error: {message}", { message }))
    }
  }

  const handleConfirm = async () => {
    if (!hasPayableSelection) return

    const tipAmountForPayment = paymentMethod === "card" ? tipAmountCents : 0
    let processedTotalPaid = totalAfterDiscount
    let effectiveCashReceivedCents = resolveEffectiveCashReceivedCents(totalAfterDiscount)

    try {
      if (mode === "all" && !orderId) {
        // Use bulk mark paid for all session items
        setIsBulkPaying(true)
        const result = await bulkMarkPaid({
          sessionId: sessionId as Id<"table_sessions">,
          paymentMethod,
          discountAmount: safeDiscountAmountCents > 0 ? safeDiscountAmountCents : undefined,
          tipAmount: tipAmountForPayment > 0 ? tipAmountForPayment : undefined,
        })

        // Show toast with invoice info
        const successfulInvoices = result.invoices.filter((inv) => inv.success)

        if (successfulInvoices.length > 0 && successfulInvoices[0].invoiceNumber) {
          toast.success(msg("{updatedCount} pedido(s) pagado(s) - Factura: {invoiceNumber}", { updatedCount: result.updatedCount, invoiceNumber: successfulInvoices[0].invoiceNumber }))
        } else {
          toast.success(msg("{updatedCount} pedido(s) marcado(s) como pagado ({paymentMethod})", { updatedCount: result.updatedCount, paymentMethod: tp(`payment.inToast.${paymentMethod}`) }))
        }
      } else if (isPeoplePaymentStep) {
        const quote = await createSplitPeopleQuote({
          sessionId,
          scopeOrderId: orderId,
          remainingPeopleCountOverride: splitPeopleCount,
        })

        if (quote.shareAmount <= 0 || quote.remainingDue <= 0) {
          toast.error(msg("No hay productos pendientes por cobrar"))
          return
        }

        setSplitPeopleQuote(quote)

        const peopleDiscountAmount = discountType === "fixed"
          ? Math.max(0, Math.min(discountInputCents, quote.shareAmount))
          : Math.round((quote.shareAmount * Math.min(discountInputCents, 10000)) / 10000)

        const quoteTotalAfterDiscount = Math.max(0, quote.shareAmount - peopleDiscountAmount)
        effectiveCashReceivedCents = resolveEffectiveCashReceivedCents(quoteTotalAfterDiscount)
        if (paymentMethod === "cash" && effectiveCashReceivedCents < quoteTotalAfterDiscount) {
          toast.error(msg("El efectivo recibido es menor al importe por persona"))
          return
        }

        const result = await paySplitPeopleQuote({
          sessionId,
          scopeOrderId: orderId,
          remainingPeopleCount: splitPeopleCount,
          quoteHash: quote.quoteHash,
          paymentMethod,
          discountAmount: peopleDiscountAmount > 0 ? peopleDiscountAmount : undefined,
          tipAmount: tipAmountForPayment > 0 ? tipAmountForPayment : undefined,
        })

        processedTotalPaid = result.totalPaidAmount
        if (result.invoice?.success && result.invoice.invoiceNumber) {
          toast.success(
            t("successWithInvoice", {
              count: result.itemsUpdated,
              amount: formatCurrency(result.totalPaidAmount),
              invoiceNumber: result.invoice.invoiceNumber,
            })
          )
        } else {
          toast.success(
            t("success", {
              count: result.itemsUpdated,
              amount: formatCurrency(result.totalPaidAmount),
            })
          )
        }
      } else {
        // Use partial payment for selected items
        const items = buildSelectedItemSelections(orders, selectedQuantities)

        const result = await payItems({
          sessionId,
          scopeOrderId: orderId,
          items,
          paymentMethod,
          discountAmount: safeDiscountAmountCents > 0 ? safeDiscountAmountCents : undefined,
          tipAmount: tipAmountForPayment > 0 ? tipAmountForPayment : undefined,
        })
        processedTotalPaid = result.totalPaidAmount

        if (result.invoice?.success && result.invoice.invoiceNumber) {
          toast.success(t("successWithInvoice", {
            count: result.itemsUpdated,
            amount: formatCurrency(result.totalPaidAmount),
            invoiceNumber: result.invoice.invoiceNumber
          }))
        } else {
          toast.success(t("success", { count: result.itemsUpdated, amount: formatCurrency(result.totalPaidAmount) }))
        }
      }

      if (paymentMethod === "cash" && cashReceivedCents <= 0) {
        effectiveCashReceivedCents = Math.max(0, processedTotalPaid)
      }

      const effectiveChange =
        paymentMethod === "cash"
          ? Math.max(0, effectiveCashReceivedCents - processedTotalPaid)
          : 0

      setPaymentSnapshot({
        paymentMethod,
        totalPaidCents: processedTotalPaid + tipAmountForPayment,
        cashReceivedCents:
          paymentMethod === "cash"
          ? effectiveCashReceivedCents
          : processedTotalPaid + tipAmountForPayment,
        changeCents: effectiveChange,
        tipCents: tipAmountForPayment,
      })
      setCompletionMode("payment")
      setInternalConsumptionSnapshot(null)
      setShowReceiptStep(true)
      setPaymentCompleted(true)
      setSplitPeopleQuote(null)
    } catch (error) {
      const message = getErrorMessage(error)
      toast.error(msg("Error: {message}", { message }))
      if (message.toLowerCase().includes("stale")) {
        setSplitStep(isPeoplePaymentStep ? "payment" : "configure")
        setSplitPeopleQuote(null)
      }
    } finally {
      setIsBulkPaying(false)
    }
  }

  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) {
      const shouldNotifyCompletion = paymentCompleted
      setSelectedQuantities({})
      setCashReceivedCents(0)
      setCashInputText("")
      setTipInputText("")
      setPaymentMethod("card")
      setDiscountType("fixed")
      setDiscountInputCents(0)
      setKeypadTarget("discount")
      setShowCashCustom(false)
      setShowDiscountEditor(false)
      setShowReceiptStep(false)
      setPaymentCompleted(false)
      setPaymentSnapshot(null)
      setCompletionMode("payment")
      setInternalConsumptionSnapshot(null)
      setSplitStrategy("items")
      setSplitStep(mode === "select" ? "method" : "payment")
      setSplitPeopleCount(2)
      setSplitPeopleQuote(null)
      onOpenChange(newOpen)

      if (shouldNotifyCompletion) {
        onPaymentComplete?.()
      }
      return
    }
    onOpenChange(newOpen)
  }

  // Numeric keypad handlers

  const parseCashTextToCents = (text: string) => {
    const normalized = text.replace(",", ".")
    const safe = normalized.endsWith(".") ? normalized.slice(0, -1) : normalized
    if (!safe) return 0
    const value = Number.parseFloat(safe)
    if (!Number.isFinite(value) || value < 0) return 0
    return Math.round(value * 100)
  }

  const formatCentsAsCashText = (cents: number) => {
    const normalized = Math.max(0, cents)
    return (normalized / 100).toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1")
  }

  const updateCashInputText = (nextText: string) => {
    const normalized = nextText.replace(",", ".")
    const dotIndex = normalized.indexOf(".")
    if (dotIndex >= 0 && normalized.slice(dotIndex + 1).length > 2) return

    const nextCents = parseCashTextToCents(normalized)
    if (nextCents > MAX_AMOUNT_CENTS) return

    setCashInputText(normalized)
    setCashReceivedCents(nextCents)
  }

  const handleTipInputChange = (nextValue: string) => {
    const normalized = nextValue.replace(",", ".")
    if (!/^\d*(\.\d{0,2})?$/.test(normalized)) return
    setTipInputText(normalized)
  }

  const handleTipPreset = (cents: number) => {
    if (tipAmountCents === cents) {
      setTipInputText("")
      return
    }
    setTipInputText(formatCentsAsCashText(cents))
  }

  const handleClearTip = () => {
    setTipInputText("")
  }

  const handleTipKeypadDigit = (digit: number) => {
    const next = (() => {
      if (tipInputText.includes(".")) {
        const [, fractional = ""] = tipInputText.split(".")
        if (fractional.length >= 2) return tipInputText
      }
      if (!tipInputText || tipInputText === "0") return `${digit}`
      return `${tipInputText}${digit}`
    })()
    handleTipInputChange(next)
  }

  const handleTipKeypadDot = () => {
    if (tipInputText.includes(".")) return
    if (!tipInputText) {
      handleTipInputChange("0.")
      return
    }
    handleTipInputChange(`${tipInputText}.`)
  }

  const handleTipKeypadClear = () => {
    setTipInputText("")
  }

  const handleCashKeypadDigit = (digit: number) => {
    const next = (() => {
      if (cashInputText.includes(".")) {
        const [, fractional = ""] = cashInputText.split(".")
        if (fractional.length >= 2) return cashInputText
      }
      if (!cashInputText || cashInputText === "0") return `${digit}`
      return `${cashInputText}${digit}`
    })()
    updateCashInputText(next)
  }

  const handleCashKeypadDot = () => {
    if (cashInputText.includes(".")) return
    if (!cashInputText) {
      updateCashInputText("0.")
      return
    }
    updateCashInputText(`${cashInputText}.`)
  }

  const handleKeypadBackspace = () => {
    updateCashInputText(cashInputText.slice(0, -1))
  }

  const handleKeypadClear = () => {
    updateCashInputText("")
  }

  // Discount keypad helpers (touch-friendly, no native keyboard needed)
  const handleDiscountKeypadDigit = (digit: number) => {
    if (discountType === "fixed") {
      // Fixed mode: digits build cents value (same pattern as cash keypad)
      const newValue = discountInputCents * 10 + digit
      if (newValue <= 9999999) setDiscountInputCents(newValue) // max €99,999.99
    } else {
      // Percent mode: digits build whole-percent value, stored as bps
      const currentPercent = Math.floor(discountInputCents / 100)
      const newPercent = currentPercent * 10 + digit
      if (newPercent <= 100) setDiscountInputCents(newPercent * 100)
    }
  }

  const handleDiscountKeypadBackspace = () => {
    if (discountType === "fixed") {
      setDiscountInputCents(Math.floor(discountInputCents / 10))
    } else {
      const currentPercent = Math.floor(discountInputCents / 100)
      setDiscountInputCents(Math.floor(currentPercent / 10) * 100)
    }
  }

  const discountDisplayValue = discountType === "fixed"
    ? formatCurrency(discountInputCents)
    : `${discountInputCents / 100}%`

  const handleQuickDiscount = (value: number) => {
    setDiscountInputCents(value)
  }

  const handleClearDiscount = () => {
    setDiscountInputCents(0)
    if (paymentMethod === "cash" && showCashCustom) {
      setKeypadTarget("cash")
    } else {
      setKeypadTarget("discount")
    }
  }

  const handleSwitchDiscountType = (type: "fixed" | "percent") => {
    setDiscountType(type)
    setDiscountInputCents(0)
  }

  // Unified keypad handlers - routes to cash or discount based on active target
  const handleUnifiedDigit = (digit: number) => {
    if (keypadTarget === "cash") handleCashKeypadDigit(digit)
    else if (keypadTarget === "tip") handleTipKeypadDigit(digit)
    else handleDiscountKeypadDigit(digit)
  }

  const handleUnifiedBackspace = () => {
    if (keypadTarget === "cash") handleKeypadBackspace()
    else if (keypadTarget === "tip") setTipInputText((prev) => prev.slice(0, -1))
    else handleDiscountKeypadBackspace()
  }

  const handleUnifiedClear = () => {
    if (keypadTarget === "cash") handleKeypadClear()
    else if (keypadTarget === "tip") handleTipKeypadClear()
    else setDiscountInputCents(0)
  }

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

  const tablePeopleCount = useMemo(() => {
    const expectedGuests = typeof sessionData?.expected_guests === "number"
      ? sessionData.expected_guests
      : 0
    if (expectedGuests > 0) return expectedGuests

    const activeMembers = Array.isArray(sessionData?.members)
      ? sessionData.members.filter((member) => member?.is_active).length
      : 0
    return activeMembers > 0 ? activeMembers : null
  }, [sessionData])

  const handleSelectSplitStrategy = async (strategy: SplitStrategy) => {
    setSplitStrategy(strategy)
    setSplitStep(strategy === "people" ? "payment" : "configure")
    setShowCashCustom(false)
    setShowDiscountEditor(false)
    setKeypadTarget("discount")
    setSplitPeopleQuote(null)
    setSelectedQuantities({})

    if (strategy === "items") {
      return
    }

    const baseCount = splitPeoplePlan?.status === "active"
      ? Math.max(1, splitPeoplePlan.remaining_people_count)
      : tablePeopleCount && tablePeopleCount > 0
        ? tablePeopleCount
        : Math.max(1, splitPeopleCount)

    setSplitPeopleCount(baseCount)

    try {
      await upsertSplitPeoplePlan({
        sessionId,
        scopeOrderId: orderId,
        remainingPeopleCount: baseCount,
      })
    } catch (error) {
      const message = getErrorMessage(error)
      toast.error(msg("Error al preparar reparto por personas: {message}", { message }))
    }
  }

  const handleContinueSplitConfig = async () => {
    if (splitStrategy === "items") {
      if (selectedCount === 0) {
        toast.error(msg("Selecciona al menos un producto para continuar"))
        return
      }
      setSplitPeopleQuote(null)
      setSplitStep("payment")
      return
    }

    try {
      const quote = await createSplitPeopleQuote({
        sessionId,
        scopeOrderId: orderId,
        remainingPeopleCountOverride: splitPeopleCount,
      })

      if (quote.shareAmount <= 0 || quote.remainingDue <= 0) {
        toast.error(msg("No hay productos pendientes por cobrar"))
        return
      }

      setSelectedQuantities({})
      setSplitPeopleQuote(quote)
      if (quote.staleFromSnapshot) {
        toast.info(msg("Se actualizó el reparto con los importes actuales pendientes"))
      }
      setSplitStep("payment")
      setShowCashCustom(false)
      setShowDiscountEditor(false)
      setKeypadTarget("discount")
    } catch (error) {
      const message = getErrorMessage(error)
      toast.error(msg("Error al calcular reparto por persona: {message}", { message }))
    }
  }


  return renderUnifiedPaymentModal({
    cashReceivedCents,
    changeCents,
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
    handleConfirm,
    handleContinueSplitConfig,
    handleKeypadClear,
    handleOpenChange,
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
    isConfirmDisabled,
    isCreatingSplitPeopleQuote,
    isLoading,
    isPending,
    isPeoplePaymentStep,
    itemCount,
    keypadTarget,
    mode,
    onOpenChange,
    open,
    orderId,
    onInternalConsumptionClick: handleInternalConsumptionClick,
    orders,
    paymentMethod,
    paymentSnapshot,
    safeDiscountAmountCents,
    selectedCount,
    selectedQuantities,
    setKeypadTarget,
    setMode,
    setPaymentMethod,
    setSelectedQuantities,
    setShowCashCustom,
    setShowDiscountEditor,
    setSplitPeopleCount,
    setSplitPeopleQuote,
    setSplitStep,
    setSplitStrategy,
    showCashCustom,
    showDiscountEditor,
    showReceiptStep,
    receiptButtonLabel:
      completionMode === "internal-consumption" ? tp("internalConsumption.backToTable") : undefined,
    receiptMode: completionMode,
    receiptSummaryLines:
      completionMode === "internal-consumption" && internalConsumptionSnapshot
        ? [
            {
              label: tp("internalConsumption.lines"),
              value: String(internalConsumptionSnapshot.itemsUpdated),
              tone: "text-gray-900 dark:text-foreground",
            },
            {
              label: tp("internalConsumption.value"),
              value: formatCurrency(internalConsumptionSnapshot.totalValueCents),
              tone: "text-gray-900 dark:text-foreground",
            },
            {
              label: tp("internalConsumption.cost"),
              value: formatCurrency(internalConsumptionSnapshot.totalCostCents),
              tone: "text-rose-600 dark:text-rose-300",
            },
          ]
        : undefined,
    receiptTitle:
      completionMode === "internal-consumption"
        ? tp("internalConsumption.recorded")
        : undefined,
    splitPeopleCount,
    splitPeopleDisplayRemainingDue,
    splitPeopleDisplayShare,
    splitStep,
    splitStrategy,
    t,
    tp,
    tablePeopleCount,
    totalToCharge,
    tipAmountCents,
  })
}

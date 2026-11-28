"use client"
import dynamic from "next/dynamic"
import { useEffect, useState, useMemo } from "react"
import { IconX, IconBan, IconTrash } from "@tabler/icons-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { UnifiedPaymentModal } from "./unified-payment-modal"
import { DirectPaymentDialog } from "./direct-payment-dialog"
import { useTranslations } from "next-intl"
import { OrderItemWithOptions } from "./order-item-with-options"
import type { Order, OrderItem, OrderStructuredMenu, OrderStructuredMenuSelection } from "@/components/pos/types"
import { useQuery } from "convex/react"
import { api } from "@/convex/_generated/api"
import { Id } from "@/convex/_generated/dataModel"
import {
  useOrderByIdConvex,
  useUpdateOrderConvex,
  useCancelOrderConvex,
  useProcessPaymentConvex,
  useRemoveOrderItemConvex,
  useRemoveStructuredMenuConvex,
  useSetOrderDiscountConvex,
} from "@/lib/hooks/use-orders"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/utils/currency"
import { usePreparationZones } from "@/lib/hooks/use-preparation-zones"
import { useInvoiceByOrderId } from "@/lib/hooks/use-invoices"
import { getZoneStatus, hasUnfinishedZones } from "@/lib/utils/zone-status"
import { useUserRole } from "@/lib/hooks/use-user-role"
import { ApplyDiscountDialog } from "./apply-discount-dialog"
import {
  getSettlementBadges,
  isInternalConsumptionBatchId,
} from "@/lib/utils/internal-consumption"
import {
  canCancelOrder,
  getOrderStatusColor,
  getOrderStatusLabel,
  groupSelectionsByCourse,
} from "./order-status-utils"

// Rarely opened and drags the form/validation libraries in: keep it out of the POS bundle.
const RectificationDialog = dynamic(() =>
  import("@/components/invoices/rectification-dialog").then((m) => m.RectificationDialog)
)
interface OrderDetailFullscreenProps {
  orderId: string
  onClose: () => void
  preparationFilter?: string // Zone ID or "all" - changed from hardcoded "bar" | "kitchen"
  onPaymentSuccess?: (orderCode: string, tableNumber?: string) => void
  restaurantId?: string // Optional: if provided, we can check getAll cache for instant loading (reserved for future use)
  restaurantPaymentSettings?: {
    skip_delivered_step?: boolean
    table_session_bill_mode?: "separate_orders" | "combined_bill"
  } | null
  prefetchedPreparationZones?: Array<{
    _id: string
    name: string
    color?: string
  }>
  openPaymentOnMount?: boolean // If true, opens the payment modal immediately when the component mounts
}
export function OrderDetailFullscreen({
  orderId,
  onClose,
  preparationFilter = "all",
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  onPaymentSuccess,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  restaurantId,
  restaurantPaymentSettings,
  prefetchedPreparationZones,
  openPaymentOnMount = false
}: OrderDetailFullscreenProps) {
  const [paymentModalOpen, setPaymentModalOpen] = useState(openPaymentOnMount)
  const [showCancelDialog, setShowCancelDialog] = useState(false)
  const [showRectificationDialog, setShowRectificationDialog] = useState(false)
  const [showDiscountDialog, setShowDiscountDialog] = useState(false)
  const [isUpdating, setIsUpdating] = useState(false)
  const [isRemovingLine, setIsRemovingLine] = useState(false)
  const [isApplyingDiscount, setIsApplyingDiscount] = useState(false)
  const cancelOrder = useCancelOrderConvex()
  const processPaymentMutation = useProcessPaymentConvex()
  const setOrderDiscount = useSetOrderDiscountConvex()
  const updateOrderMutation = useUpdateOrderConvex()
  const removeOrderItemMutation = useRemoveOrderItemConvex()
  const removeStructuredMenuMutation = useRemoveStructuredMenuConvex()
  const { role } = useUserRole()
  const t = useTranslations()
  const tCommon = useTranslations("common")
  const canDeleteOrderParts =
    role === "restaurant_owner" || role === "admin" || role === "manager"
  const [directPaymentMethod, setDirectPaymentMethod] = useState<"cash" | "card">("card")
  const [directCashCents, setDirectCashCents] = useState(0)
  const [isProcessingDirectPayment, setIsProcessingDirectPayment] = useState(false)
  const { order: orderData, isLoading } = useOrderByIdConvex(orderId)
  const order = orderData as unknown as Order | null
  const shouldQueryPaymentSettings = !restaurantPaymentSettings
  const paymentSettingsQueryArgs = useMemo(
    () =>
      shouldQueryPaymentSettings && order?.restaurant_id
        ? { restaurantId: order.restaurant_id as Id<"restaurants"> }
        : "skip",
    [order?.restaurant_id, shouldQueryPaymentSettings]
  )
  const queriedPaymentSettings = useQuery(
    api.restaurantSettings.getRestaurantPaymentSettings,
    paymentSettingsQueryArgs
  )
  const effectivePaymentSettings = restaurantPaymentSettings ?? queriedPaymentSettings?.restaurant ?? null
  const skipDelivered = effectivePaymentSettings?.skip_delivered_step ?? true
  const tableSessionBillMode =
    effectivePaymentSettings?.table_session_bill_mode ?? "separate_orders"
  const hasPrefetchedPreparationZones =
    prefetchedPreparationZones !== undefined && prefetchedPreparationZones.length > 0
  const preparationZonesRestaurantId = hasPrefetchedPreparationZones ? undefined : order?.restaurant_id
  const { zones: queriedPreparationZones } = usePreparationZones(preparationZonesRestaurantId)
  const preparationZones = hasPrefetchedPreparationZones
    ? prefetchedPreparationZones
    : queriedPreparationZones
  const { invoice: orderInvoice } = useInvoiceByOrderId(orderId)
  const getZoneNameById = (zoneId: string) => {
    const zone = preparationZones.find(z => z._id === zoneId)
    return zone?.name?.toLowerCase() ?? null
  }
  const categoryMatchesFilter = (category: { preparation_zone_id?: string; preparation_type?: string } | null | undefined, filterZoneId: string) => {
    if (!category) return false
    if (category.preparation_zone_id) {
      return category.preparation_zone_id === filterZoneId
    }
    if (category.preparation_type) {
      const filterZoneName = getZoneNameById(filterZoneId)
      return filterZoneName === category.preparation_type
    }
    return false
  }
  const zoneNameMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const zone of preparationZones) {
      map.set(zone._id, zone.name)
    }
    return map
  }, [preparationZones])
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const itemMatchesFilter = (item: any, filterZoneId: string) => {
    if (item.preparation_zone_id) {
      return item.preparation_zone_id === filterZoneId
    }
    const category = (item.menu_item as { category?: { preparation_zone_id?: string; preparation_type?: string } } | undefined)?.category
    return categoryMatchesFilter(category, filterZoneId)
  }
  const filteredOrderItems = useMemo(() => {
    if (!order) return []
    const structuredMenuItemIds = new Set<string>()
    order.order_structured_menus?.forEach((structuredMenu: OrderStructuredMenu) => {
      structuredMenu.order_structured_menu_selections?.forEach((selection: OrderStructuredMenuSelection) => {
        if (selection.order_item_id) {
          structuredMenuItemIds.add(selection.order_item_id)
        }
      })
    })
    const regularItems = (order.order_items || []).filter((item: OrderItem) => {
      return !structuredMenuItemIds.has(item._id)
    })
    if (preparationFilter === "all") return regularItems
    return regularItems.filter((item: OrderItem) => {
      return itemMatchesFilter(item, preparationFilter)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order, preparationFilter, preparationZones])
  const filteredStructuredMenus = useMemo(() => {
    if (!order) return []
    if (preparationFilter === "all") return order.order_structured_menus || []
    return (order.order_structured_menus || []).filter((menu: OrderStructuredMenu) => {
      // Only the dishes that were chosen are cooked.
      return menu.order_structured_menu_selections?.some(
        (selection) => selection.order_item && itemMatchesFilter(selection.order_item, preparationFilter)
      ) ?? false
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order, preparationFilter, preparationZones])
  const hasInternalConsumptionSettledItems = useMemo(
    () =>
      ((order?.order_items || []) as OrderItem[]).some((item) =>
        (item.internal_consumption_quantity ?? 0) > 0 ||
        isInternalConsumptionBatchId(item.partial_payment_id)
      ),
    [order?.order_items]
  )

  useEffect(() => {
    if (!isLoading && !order) {
      onClose()
    }
  }, [isLoading, onClose, order])
  const updateStatus = async (newStatus: "pending" | "accepted" | "preparing" | "ready" | "delivered" | "completed") => {
    setIsUpdating(true)
    try {
      await updateOrderMutation.mutateAsync({
        id: orderId,
        status: newStatus,
      })
    } catch (error) {
      console.error("[UPDATE_STATUS] Failed:", error);
    } finally {
      setIsUpdating(false)
    }
  }
  const handleMarkZonePreparing = async (zoneId: string) => {
    setIsUpdating(true)
    try {
      await updateOrderMutation.mutateAsync({
        id: orderId,
        setZonePreparing: zoneId,
      })
    } catch (error) {
      console.error("Failed to mark zone preparing:", error);
    } finally {
      setIsUpdating(false)
    }
  }
  const handleMarkZoneReady = async (zoneId: string) => {
    setIsUpdating(true)
    try {
      await updateOrderMutation.mutateAsync({
        id: orderId,
        setZoneReady: zoneId,
      })
    } catch (error) {
      console.error("Failed to mark zone ready:", error);
    } finally {
      setIsUpdating(false)
    }
  }
  const handleCancel = async () => {
    setIsUpdating(true)
    try {
      await cancelOrder.mutateAsync({ id: orderId })
      setShowCancelDialog(false)
      if (orderInvoice && orderInvoice.document_type !== "rectificative") {
        setShowRectificationDialog(true)
      }
    } catch (err) {
      console.error('Error cancelling order:', err)
    } finally {
      setIsUpdating(false)
    }
  }
  const handleMarkAsUnpaid = async () => {
    setIsUpdating(true)
    try {
      await updateOrderMutation.mutateAsync({
        id: orderId,
        paymentStatus: "pending",
      })
    } catch (error) {
      console.error("Failed to mark as unpaid:", error)
    } finally {
      setIsUpdating(false)
    }
  }
  const handleRemoveOrderItem = async (orderItemId: string) => {
    if (!canDeleteOrderParts || isRemovingLine) return
    setIsRemovingLine(true)
    try {
      await removeOrderItemMutation.mutateAsync({ id: orderItemId })
    } catch {
    } finally {
      setIsRemovingLine(false)
    }
  }
  const handleRemoveStructuredMenu = async (structuredMenuId: string) => {
    if (!canDeleteOrderParts || isRemovingLine) return
    setIsRemovingLine(true)
    try {
      await removeStructuredMenuMutation.mutateAsync({ id: structuredMenuId })
    } catch {
    } finally {
      setIsRemovingLine(false)
    }
  }
  if (isLoading) {
    return (
      <div className="fixed inset-0 z-50 bg-white dark:bg-[var(--color-background)] flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    )
  }
  if (!order) return null
  return (
    <>
      <div
        className="fixed inset-0 bg-black/60 z-50"
        onClick={onClose}
      />
      <div className="fixed inset-0 z-50 bg-white dark:bg-[var(--color-background)] overflow-y-auto">
        <div className="sticky top-0 bg-white dark:bg-[var(--color-card)] border-b border-gray-200 dark:border-[var(--color-border)] shadow-sm z-10">
          <div className="flex items-center justify-between p-4">
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                size="md"
                onClick={onClose}
              >
                <IconX className="h-5 w-5" />
              </Button>
              <div>
                <h2 className="text-xl font-bold text-gray-900 dark:text-foreground">{t("orders.detail.orderTitle", { code: order.code ?? "" })}</h2>
                <div className="flex items-center gap-2">
                  <Badge className={getOrderStatusColor(order.status || "pending")}>
                    {getOrderStatusLabel(order.status || "pending", tCommon)}
                  </Badge>
                  {order.payment_status === "paid" && (
                    <Badge
                      className={
                        hasInternalConsumptionSettledItems
                          ? "bg-rose-100 text-rose-800"
                          : "bg-green-100 text-green-800"
                      }
                    >
                      {hasInternalConsumptionSettledItems ? t("register.ordersList.internalConsumption") : t("orders.paymentStatuses.paid")}
                    </Badge>
                  )}
                  {order.payment_status === "refunded" && (
                    <Badge className="bg-orange-100 text-orange-800">{t("orders.paymentStatuses.refunded")}</Badge>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {canCancelOrder(order) && (
                <Button
                  variant="outline"
                  size="default"
                  onClick={() => setShowCancelDialog(true)}
                  disabled={isUpdating}
                  className="text-red-600 border-red-200 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/20 dark:border-red-800"
                >
                  <IconBan className="h-5 w-5 mr-2" />
                  {isUpdating ? t("register.actions.cancelling") : t("register.actions.cancel")}
                </Button>
              )}
            </div>
          </div>
        </div>
        <div className="max-w-4xl mx-auto p-4 pb-8 space-y-4">
          {preparationFilter === "all" ? (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-4 bg-gray-50 dark:bg-[var(--color-muted)] rounded-lg">
                {order.table && (
                  <div>
                    <Label className="text-sm text-gray-600 dark:text-muted-foreground font-medium">{t("register.table.number")}</Label>
                    <p className="text-base font-semibold mt-1 dark:text-foreground">{order.table.table_number}</p>
                  </div>
                )}
                {order.customer_name && (
                  <div>
                    <Label className="text-sm text-gray-600 dark:text-muted-foreground font-medium">{t("orders.detail.customer")}</Label>
                    <p className="text-base font-semibold mt-1 dark:text-foreground">{order.customer_name}</p>
                  </div>
                )}
                <div>
                  <Label className="text-sm text-gray-600 dark:text-muted-foreground font-medium">{t("register.payment.orderType")}</Label>
                  <p className="text-base font-semibold mt-1 dark:text-foreground">
                    {order.order_type === "dine_in"
                      ? t("register.payment.dineIn")
                      : order.order_type === "takeaway"
                      ? t("register.payment.takeaway")
                      : t("register.payment.delivery")}
                  </p>
                </div>
                <div>
                  <Label className="text-sm text-gray-600 dark:text-muted-foreground font-medium">{t("register.orderDetail.paymentStatus")}</Label>
                  <div className="mt-1">
                    {(() => {
                      const items = (order.order_items || []) as OrderItem[]
                      const paidAmt = items.reduce((s, item) => {
                        const pq = item.paid_quantity ?? 0
                        return pq > 0 ? s + pq * item.unit_price : s
                      }, 0)
                      const isPartial = paidAmt > 0 && order.payment_status !== "paid"
                      return (
                        <Badge className={
                          order.payment_status === "paid"
                            ? hasInternalConsumptionSettledItems
                              ? "bg-rose-100 text-rose-800"
                              : "bg-green-100 text-green-800"
                            : order.payment_status === "refunded"
                            ? "bg-orange-100 text-orange-800"
                            : isPartial
                            ? "bg-amber-100 text-amber-800"
                            : "bg-yellow-100 text-yellow-800"
                        }>
                          {order.payment_status === "paid"
                            ? hasInternalConsumptionSettledItems
                              ? t("register.ordersList.internalConsumption")
                              : t("orders.paymentStatuses.paid")
                            : order.payment_status === "refunded"
                            ? t("orders.paymentStatuses.refunded")
                            : isPartial
                            ? t("orders.paymentStatuses.partial")
                            : t("orders.paymentStatuses.pending")}
                        </Badge>
                      )
                    })()}
                  </div>
                </div>
              </div>
              <div>
                <Label className="text-base font-semibold mb-2 block text-gray-900 dark:text-foreground">{t("register.items.title")}</Label>
                <div className="space-y-2 max-h-[500px] overflow-y-auto">
                  {filteredOrderItems.map((item: OrderItem) => (
                    <div key={item._id} className="p-3 bg-gray-50 dark:bg-[var(--color-muted)] rounded-lg">
                      {canDeleteOrderParts && (
                        <div className="mb-2 flex justify-end">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void handleRemoveOrderItem(item._id)}
                            disabled={isRemovingLine}
                            className="h-8 text-red-600 border-red-200 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/20 dark:border-red-800"
                          >
                            <IconTrash className="h-3.5 w-3.5 mr-1.5" />
                            {t("register.ordersList.removeLine")}
                          </Button>
                        </div>
                      )}
                      <OrderItemWithOptions
                        item={item}
                        formatCurrency={formatCurrency}
                        showPrice={true}
                      />
                    </div>
                  ))}
                  {filteredStructuredMenus.map((structuredMenu: OrderStructuredMenu) => {
                    const courseGroups = groupSelectionsByCourse(
                      structuredMenu.order_structured_menu_selections || []
                    )
                    return (
                      <div key={structuredMenu._id} className="p-3 bg-blue-50 dark:bg-blue-950/30 rounded-lg border-2 border-blue-200 dark:border-blue-900/30">
                        <div className="flex items-start justify-between mb-2">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="text-sm font-semibold text-blue-900 dark:text-blue-300">
                                {structuredMenu.quantity}× {structuredMenu.structured_menu?.name || t("register.ordersList.menu")}
                              </span>
                              <span className="text-xs bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-full">
                                {structuredMenu.structured_menu?.kind === 'fixed' ? t("menu.structuredMenus.fixedMenu") : t("menu.structuredMenus.selectionMenu")}
                              </span>
                            </div>
                            {structuredMenu.special_instructions && (
                              <p className="text-sm text-blue-700 dark:text-blue-300 italic">{structuredMenu.special_instructions}</p>
                            )}
                          </div>
                          <div className="flex flex-col items-end gap-2">
                            <span className="text-base font-bold text-blue-900 dark:text-blue-300">
                              {formatCurrency(structuredMenu.total_price)}
                            </span>
                            {canDeleteOrderParts && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => void handleRemoveStructuredMenu(structuredMenu._id)}
                                disabled={isRemovingLine}
                                className="h-7 px-2 text-xs text-red-600 border-red-200 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/20 dark:border-red-800"
                              >
                                <IconTrash className="h-3.5 w-3.5 mr-1" />
                                {t("register.actions.remove")}
                              </Button>
                            )}
                          </div>
                        </div>
                        <div className="space-y-2 mt-2">
                          {Object.entries(courseGroups).map(([courseId, courseData]) => (
                            <div key={courseId} className="bg-white dark:bg-[var(--color-card)] p-2.5 rounded border border-blue-100 dark:border-blue-900/30">
                              {courseData.course && (
                                <p className="text-xs font-medium text-blue-800 dark:text-blue-300 mb-1.5">{courseData.course?.name}:</p>
                              )}
                              {courseData.items.map((selection: OrderStructuredMenuSelection) => (
                                <div key={selection._id} className="ml-2 mb-1.5 last:mb-0">
                                  {selection.order_item && (
                                    <>
                                      <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-1.5">
                                          <p className="text-sm text-gray-800 dark:text-foreground">
                                            • {(selection.order_item as OrderItem).menu_item?.name}
                                            {(selection.order_item as OrderItem).quantity > 1 && (
                                              <span className="text-gray-600 dark:text-muted-foreground"> (×{(selection.order_item as OrderItem).quantity})</span>
                                            )}
                                          </p>
                                          {(() => {
                                            const selectionItem = selection.order_item as OrderItem
                                            return getSettlementBadges({
                                              partialPaymentId: selectionItem.partial_payment_id,
                                              paymentStatus: selectionItem.payment_status,
                                              paidQuantity: selectionItem.paid_quantity,
                                              internalConsumptionQuantity:
                                                selectionItem.internal_consumption_quantity,
                                              quantity: selectionItem.quantity,
                                            }).map((badge) => (
                                              <Badge
                                                key={`${selection._id}-${badge.key}`}
                                                className={`${badge.className} text-xs px-1.5 py-0`}
                                              >
                                                {badge.label}
                                              </Badge>
                                            ))
                                          })()}
                                        </div>
                                        {(selection.order_item as OrderItem).total_price !== 0 && (
                                          <span className="text-sm font-medium text-gray-700 dark:text-foreground">
                                            +{formatCurrency((selection.order_item as OrderItem).total_price)}
                                          </span>
                                        )}
                                      </div>
                                      {(selection.order_item as OrderItem).order_item_options && (selection.order_item as OrderItem).order_item_options!.length > 0 && (
                                        <div className="ml-4 mt-1 space-y-1 pl-2 border-l-2 border-blue-200 dark:border-blue-900/30">
                                          {(selection.order_item as OrderItem).order_item_options!.map((opt) => (
                                            <div key={opt._id} className="flex justify-between items-center">
                                              <div className="flex items-center">
                                                <span className="text-xs font-medium text-gray-700 dark:text-foreground">
                                                  {opt.option?.option_group?.name}:
                                                </span>
                                                <span className="text-xs text-gray-600 dark:text-muted-foreground ml-1">
                                                  {opt.option?.name}
                                                  {(opt.quantity ?? 1) > 1 && ` (×${opt.quantity ?? 1})`}
                                                </span>
                                              </div>
                                              {opt.price_adjustment > 0 && (
                                                <span className="text-xs font-medium text-gray-700 dark:text-foreground ml-4">
                                                  +{formatCurrency(opt.price_adjustment * (opt.quantity ?? 1))}
                                                </span>
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                      {(selection.order_item as OrderItem).special_instructions && (
                                        <p className="text-xs text-gray-500 dark:text-muted-foreground italic ml-4 mt-1">
                                          → {(selection.order_item as OrderItem).special_instructions}
                                        </p>
                                      )}
                                    </>
                                  )}
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                  {filteredOrderItems.length === 0 && filteredStructuredMenus.length === 0 && (
                    <p className="text-gray-500 dark:text-muted-foreground text-center py-8">{t("register.orderDetail.noItems")}</p>
                  )}
                </div>
              </div>
              <div className="border-t border-gray-200 dark:border-[var(--color-border)] pt-4">
                {(() => {
                  const items = (order.order_items || []) as OrderItem[]
                  const discount = order.discount_amount ?? 0
                  const effectiveTotal = order.total_amount - discount
                  const paidAmt = order.payment_status === "paid" ? effectiveTotal : items.reduce((s, item) => {
                    const pq = item.paid_quantity ?? 0
                    if (pq <= 0) return s
                    return s + pq * item.unit_price
                  }, 0)
                  const isPartial = paidAmt > 0 && order.payment_status !== "paid"
                  const remaining = effectiveTotal - paidAmt
                  return (
                    <>
                      {discount > 0 && (
                        <>
                          <div className="flex justify-between text-lg text-gray-600 dark:text-muted-foreground">
                            <span>{t("register.cart.subtotal")}</span>
                            <span>{formatCurrency(order.total_amount)}</span>
                          </div>
                          <div className="flex justify-between text-lg text-orange-600 dark:text-orange-400">
                            <span>{t("register.partialPayment.discount.label")}</span>
                            <span>-{formatCurrency(discount)}</span>
                          </div>
                        </>
                      )}
                      <div className="flex justify-between text-xl font-bold text-gray-900 dark:text-foreground">
                        <span>{t("register.cart.total")}</span>
                        <span className="text-primary">{formatCurrency(effectiveTotal)}</span>
                      </div>
                      {isPartial && (
                        <div className="flex justify-between text-lg font-semibold mt-1">
                          <span className="text-amber-700 dark:text-amber-300">{t("orders.detail.pendingPayment")}</span>
                          <span className="text-amber-700 dark:text-amber-300">{formatCurrency(remaining)}</span>
                        </div>
                      )}
                    </>
                  )
                })()}
              </div>
              <div className="flex gap-2 flex-wrap border-t pt-4">
                {order.payment_status !== "paid" && order.payment_status !== "refunded" && order.status !== "cancelled" && (
                  <Button
                    onClick={() => setShowDiscountDialog(true)}
                    variant="outline"
                    className="min-w-[160px] h-12 border-orange-300 text-orange-700 hover:bg-orange-50 dark:hover:bg-orange-950/20 dark:border-orange-800 px-6 text-sm font-semibold"
                    disabled={isApplyingDiscount}
                  >
                    {t("register.partialPayment.discount.label")}
                  </Button>
                )}
                {order.status === "pending" && (
                  <Button
                    onClick={() => updateStatus("accepted")}
                    className={cn(
                      "flex-1 min-w-[200px] h-12 px-6 text-sm font-semibold",
                      order.payment_status === "paid"
                        ? "bg-green-600 hover:bg-green-700 text-white border-2 border-green-500"
                        : order.stripe_payment_intent_id
                        ? "bg-amber-500 hover:bg-amber-600 text-white border-2 border-amber-400"
                        : "bg-tasteo-gradient-primary text-white"
                    )}
                    disabled={isUpdating}
                  >
                    <div className="flex items-center gap-1.5">
                      <span>{t("orders.detail.statusActions.accept")}</span>
                      {order.payment_status === "paid" || order.stripe_payment_intent_id ? (
                        <span className="text-xs font-medium opacity-90">
                          ({order.payment_status === "paid"
                            ? hasInternalConsumptionSettledItems
                              ? t("register.ordersList.internalConsumption")
                              : `✓ ${t("orders.paymentStatuses.paid")}`
                            : t("register.ordersList.paymentPending")})
                        </span>
                      ) : null}
                    </div>
                  </Button>
                )}
                {order.status === "accepted" && (
                  <Button
                    onClick={() => updateStatus("preparing")}
                    className="flex-1 min-w-[200px] h-12 bg-blue-600 hover:bg-blue-700 text-white px-6 text-sm font-semibold"
                    disabled={isUpdating}
                  >
                    {t("register.ordersList.prepare")}
                  </Button>
                )}
                {order.status === "preparing" && (() => {
                  return hasUnfinishedZones(order.zone_statuses) ? (
                    <Button
                      className="flex-1 min-w-[200px] h-12 bg-blue-100 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 px-6 text-sm font-semibold cursor-not-allowed"
                      disabled
                    >
                      {t("register.ordersList.preparing")}
                    </Button>
                  ) : (
                    <Button
                      onClick={() => updateStatus("completed")}
                      className="flex-1 min-w-[200px] h-12 bg-teal-700 hover:bg-teal-800 text-white px-6 text-sm font-semibold"
                      disabled={isUpdating}
                    >
                      {t("register.ordersList.markReady")}
                    </Button>
                  )
                })()}
                {order.status === "ready" && (() => {
                  if (hasUnfinishedZones(order.zone_statuses)) {
                    return (
                      <Button
                        className="flex-1 min-w-[200px] h-12 bg-amber-100 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 px-6 text-sm font-semibold cursor-not-allowed"
                        disabled
                      >
                        {t("register.ordersList.waitingZones")}
                      </Button>
                    )
                  }
                  if (skipDelivered) {
                    if (order.payment_status === "paid") {
                      return (
                        <Button
                          onClick={() => updateStatus("completed")}
                          className="flex-1 min-w-[200px] h-12 bg-green-600 hover:bg-green-700 text-white px-6 text-sm font-semibold"
                          disabled={isUpdating}
                        >
                          {t("register.ordersList.completeOrder")}
                        </Button>
                      )
                    }
                    return (
                      <Button
                        onClick={() => setPaymentModalOpen(true)}
                        className="flex-1 min-w-[200px] h-12 bg-green-600 hover:bg-green-700 text-white px-6 text-sm font-semibold"
                        disabled={isUpdating}
                      >
                        {t("register.ordersList.processPayment")}
                      </Button>
                    )
                  }
                  return (
                    <Button
                      onClick={() => updateStatus("delivered")}
                      variant="outline"
                      className="flex-1 min-w-[200px] h-12 bg-green-50 border-green-200 text-white hover:bg-green-100 px-6 text-sm font-semibold"
                      disabled={isUpdating}
                    >
                      {t("register.ordersList.markDelivered")}
                    </Button>
                  )
                })()}
                {order.status === "delivered" && order.payment_status === "paid" && (
                  <Button
                    onClick={() => updateStatus("completed")}
                    className="flex-1 min-w-[200px] h-12 bg-green-600 hover:bg-green-700 text-white px-6 text-sm font-semibold"
                    disabled={isUpdating}
                  >
                    {t("register.ordersList.completeOrder")}
                  </Button>
                )}
                {order.status === "delivered" && order.payment_status !== "paid" && (
                  <Button
                    onClick={() => setPaymentModalOpen(true)}
                    className="flex-1 min-w-[200px] h-12 bg-green-600 hover:bg-green-700 text-white px-6 text-sm font-semibold"
                    disabled={isUpdating}
                  >
                    {t("register.ordersList.processPayment")}
                  </Button>
                )}
                {order.status === "completed" && order.payment_status === "refunded" && (
                  <div className="w-full space-y-3">
                    <p className="text-sm text-gray-600 dark:text-muted-foreground">
                      {t("register.orderDetail.refundedHint")}
                    </p>
                    <div className="flex gap-2 flex-wrap">
                      <Button
                        onClick={handleMarkAsUnpaid}
                        className="flex-1 min-w-[200px] h-12 bg-amber-500 hover:bg-amber-600 text-white px-6 text-sm font-semibold"
                        disabled={isUpdating}
                      >
                        {isUpdating ? t("register.payment.processing") : t("register.orderDetail.markUnpaid")}
                      </Button>
                      <Button
                        onClick={() => setShowCancelDialog(true)}
                        variant="outline"
                        className="flex-1 min-w-[200px] h-12 border-red-300 text-red-700 hover:bg-red-50 dark:hover:bg-red-950/20 dark:border-red-800 px-6 text-sm font-semibold"
                        disabled={isUpdating}
                      >
                        {isUpdating ? t("register.actions.cancelling") : t("register.ordersList.cancelOrder")}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div>
                <Label className="text-base font-semibold mb-2 block text-gray-900 dark:text-foreground">
                  {zoneNameMap.get(preparationFilter) ?? t("register.orderDetail.kitchen")} - {t("orders.detail.orderTitle", { code: order.code ?? "" })}
                </Label>
                <div className="space-y-2">
                  {filteredOrderItems.map((item: OrderItem) => (
                    <div key={item._id} className="p-3 bg-gray-50 dark:bg-[var(--color-muted)] rounded-lg">
                      <OrderItemWithOptions
                        item={item}
                        formatCurrency={formatCurrency}
                        showPrice={false}
                        expandByDefault={true}
                      />
                    </div>
                  ))}
                  {filteredStructuredMenus.map((structuredMenu: OrderStructuredMenu) => {
                    const filteredSelections = structuredMenu.order_structured_menu_selections?.filter((selection: OrderStructuredMenuSelection) => {
                      return selection.order_item && itemMatchesFilter(selection.order_item, preparationFilter)
                    }) || []
                    if (filteredSelections.length === 0) return null
                    const courseGroups = groupSelectionsByCourse(filteredSelections)
                    return (
                      <div key={structuredMenu._id} className="p-3 bg-blue-50 dark:bg-blue-950/30 rounded-lg border-2 border-blue-200 dark:border-blue-900/30">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-sm font-semibold text-blue-900 dark:text-blue-300">
                            {structuredMenu.quantity}× {structuredMenu.structured_menu?.name || t("register.ordersList.menu")}
                          </span>
                          <span className="text-xs bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-full">
                            {structuredMenu.structured_menu?.kind === 'fixed' ? t("menu.structuredMenus.fixedMenu") : t("menu.structuredMenus.selectionMenu")}
                          </span>
                        </div>
                        <div className="space-y-1.5 mt-2">
                          {Object.entries(courseGroups).map(([courseId, courseData]) => (
                            <div key={courseId} className="bg-white dark:bg-[var(--color-card)] p-2.5 rounded border border-blue-100 dark:border-blue-900/30">
                              {courseData.course && (
                                <p className="text-xs font-medium text-blue-800 dark:text-blue-300 mb-1.5">{courseData.course?.name}:</p>
                              )}
                              {courseData.items.map((selection: OrderStructuredMenuSelection) => (
                                <div key={selection._id} className="ml-2">
                                  {(selection.order_item as OrderItem) && (
                                    <OrderItemWithOptions
                                      item={selection.order_item as OrderItem}
                                      formatCurrency={formatCurrency}
                                      showPrice={false}
                                      expandByDefault={true}
                                    />
                                  )}
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                  {filteredOrderItems.length === 0 && filteredStructuredMenus.length === 0 && (
                    <p className="text-gray-500 dark:text-muted-foreground text-center py-8">
                      {t("register.orderDetail.noZoneItems", { zone: zoneNameMap.get(preparationFilter) ?? preparationFilter })}
                    </p>
                  )}
                </div>
              </div>
              {order.status === "accepted" && preparationFilter !== "all" && (() => {
                const zs = getZoneStatus(order.zone_statuses, preparationFilter)
                if (zs.preparing) {
                  return (
                    <div className="pt-4">
                      <div className="w-full h-11 flex items-center justify-center bg-blue-50 dark:bg-blue-950/30 rounded-lg">
                        <Badge className="bg-blue-600 text-white text-sm px-3 py-1">{t("register.ordersList.preparing")}</Badge>
                      </div>
                    </div>
                  )
                }
                return (
                  <div className="pt-4">
                    <Button
                      onClick={() => handleMarkZonePreparing(preparationFilter)}
                      disabled={isUpdating}
                      className="w-full h-11 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white"
                      size="md"
                    >
                      {isUpdating ? t("register.payment.processing") : t("register.ordersList.prepare")}
                    </Button>
                  </div>
                )
              })()}
              {(order.status === "accepted" || order.status === "preparing") && preparationFilter !== "all" && (() => {
                const zoneStatuses = order.zone_statuses ?? []
                const indicators: { zone: string; status: "pending" | "preparing" | "ready" }[] = []
                for (const zs of zoneStatuses) {
                  if (zs.zone_id === preparationFilter) continue
                  const displayName = zoneNameMap.get(zs.zone_id) ?? zs.zone_id
                  const status = zs.ready ? "ready" : zs.preparing ? "preparing" : "pending"
                  indicators.push({ zone: displayName, status })
                }
                if (indicators.length === 0) return null
                return (
                  <div className="flex flex-wrap gap-2 pt-3">
                    {indicators.map((ind) => (
                      <Badge
                        key={ind.zone}
                        variant="outline"
                        className={cn(
                          "text-sm",
                          ind.status === "ready" && "bg-green-50 text-green-700 border-green-300 dark:bg-green-950/30 dark:text-green-400 dark:border-green-800",
                          ind.status === "preparing" && "bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/30 dark:text-blue-400 dark:border-blue-800",
                          ind.status === "pending" && "bg-gray-50 text-gray-500 border-gray-300 dark:bg-gray-950/30 dark:text-gray-400 dark:border-gray-700",
                        )}
                      >
                        {ind.zone}: {t(`register.ordersList.zoneStatus.${ind.status}`)}
                      </Badge>
                    ))}
                  </div>
                )
              })()}
              {(order.status === "preparing" || order.status === "accepted") && preparationFilter !== "all" && (() => {
                const zs = getZoneStatus(order.zone_statuses, preparationFilter)
                const zoneName = zoneNameMap.get(preparationFilter) ?? preparationFilter
                return (
                  <div className="pt-4">
                    {zs.preparing && !zs.ready && (
                      <Button
                        onClick={() => handleMarkZoneReady(preparationFilter)}
                        disabled={isUpdating}
                        className="w-full h-11 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white"
                        size="md"
                      >
                        {isUpdating ? t("register.payment.processing") : t("register.orderDetail.markZoneReady", { zone: zoneName })}
                      </Button>
                    )}
                    {zs.ready ? (
                      <div className="w-full h-11 flex items-center justify-center bg-green-100 dark:bg-green-950/30 rounded-lg">
                        <Badge className="bg-green-600 text-white text-sm px-3 py-1">✓ {tCommon("status.ready")}</Badge>
                      </div>
                    ) : null}
                  </div>
                )
              })()}
            </>
          )}
        </div>
      </div>
      {paymentModalOpen && order.table_session_id ? (
        <UnifiedPaymentModal
          open={paymentModalOpen}
          onOpenChange={setPaymentModalOpen}
          sessionId={order.table_session_id}
          orderId={
            tableSessionBillMode === "combined_bill" ? undefined : orderId
          }
          initialMode="all"
          tableSessionBillMode={tableSessionBillMode}
        />
      ) : paymentModalOpen ? (
        <DirectPaymentDialog
          open={paymentModalOpen}
          onOpenChange={(open) => {
            setPaymentModalOpen(open)
            if (!open) {
              setDirectCashCents(0)
              setDirectPaymentMethod("card")
            }
          }}
          totalAmount={Math.max(0, (order.total_amount ?? 0) - (order.discount_amount ?? 0))}
          paymentMethod={directPaymentMethod}
          onPaymentMethodChange={setDirectPaymentMethod}
          cashReceivedCents={directCashCents}
          onCashReceivedChange={setDirectCashCents}
          isPending={isProcessingDirectPayment}
          onConfirm={async (discountAmount) => {
            setIsProcessingDirectPayment(true)
            try {
              const currentTotal = Math.max(0, (order.total_amount ?? 0) - (order.discount_amount ?? 0))
              const additionalDiscount = discountAmount ?? 0
              const finalDue = Math.max(0, currentTotal - additionalDiscount)
              await processPaymentMutation.mutateAsync({
                orderId,
                paymentMethod: directPaymentMethod,
                amountPaid: directPaymentMethod === "cash" ? directCashCents : finalDue,
                discountAmount,
              })
              setPaymentModalOpen(false)
              setDirectCashCents(0)
              setDirectPaymentMethod("card")
            } catch {
            } finally {
              setIsProcessingDirectPayment(false)
            }
          }}
        />
      ) : null}
      {order && showDiscountDialog && (
        <ApplyDiscountDialog
          open={showDiscountDialog}
          onOpenChange={setShowDiscountDialog}
          title={t("register.orderDetail.discountTitle", { code: order.code ?? "" })}
          description={t("register.orderDetail.discountDescription")}
          baseAmount={order.total_amount ?? 0}
          initialDiscount={order.discount_amount ?? 0}
          isPending={isApplyingDiscount}
          onConfirm={async (discountAmount) => {
            setIsApplyingDiscount(true)
            try {
              await setOrderDiscount.mutateAsync({
                orderId,
                discountAmount,
              })
            } finally {
              setIsApplyingDiscount(false)
            }
          }}
        />
      )}
      <ConfirmDialog
        open={showCancelDialog}
        onOpenChange={setShowCancelDialog}
        onConfirm={handleCancel}
        title={t("orders.detail.cancelDialog.title")}
        description={
          order?.payment_status === 'paid'
            ? t("orders.detail.cancelDialog.descriptionWithRefund", { code: order.code ?? "" })
            : order?.payment_status === 'refunded'
            ? t("register.orderDetail.cancelRefunded", { code: order.code ?? "" })
            : t("orders.detail.cancelDialog.description", { code: order.code ?? "" })
        }
        confirmText={t("orders.detail.cancelDialog.confirm")}
        cancelText={t("orders.detail.cancelDialog.cancel")}
        variant="destructive"
      />
      {orderInvoice && showRectificationDialog && (
        <RectificationDialog
          open={showRectificationDialog}
          onOpenChange={setShowRectificationDialog}
          invoiceId={orderInvoice._id}
          invoiceNumber={orderInvoice.invoice_number}
        />
      )}
    </>
  )
}

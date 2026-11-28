"use client"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { msg } from "@/lib/i18n/msg"
import { useLocale, useTranslations } from "next-intl"
import { dateFnsLocale } from "@/lib/utils/date-fns-locale"
import { useState, useEffect, useMemo, useCallback } from "react"
import { IconSearch, IconReceipt, IconX, IconBan, IconTrash } from "@tabler/icons-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import type { Order, OrderItem, OrderStructuredMenu, OrderStructuredMenuSelection, OrderItemOption } from "@/components/pos/types"
import { formatDistanceToNow } from "date-fns"
import { cn } from "@/lib/utils"
import {
  useOrdersConvex,
  useUpdateOrderConvex,
  useCancelOrderConvex,
  useRemoveOrderItemConvex,
  useRemoveStructuredMenuConvex,
} from "@/lib/hooks/use-orders"
import { useTablesConvex, useSectionsConvex } from "@/lib/hooks/use-tables"
import { usePreparationZones } from "@/lib/hooks/use-preparation-zones"
import { getZoneStatus, hasUnfinishedZones, hasAnyZonePreparing } from "@/lib/utils/zone-status"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { useUserRole } from "@/lib/hooks/use-user-role"
import { getOrderStatusLabel } from "./order-status-utils"

const COMPLETED_OR_READY_STATUSES = new Set(["ready", "delivered", "completed"])

type CrossZoneIndicator = {
  zone: string
  status: "pending" | "preparing" | "ready"
}

type OrderRenderData = {
  indicators: CrossZoneIndicator[]
  filteredOrderItems: OrderItem[]
  filteredStructuredMenus: OrderStructuredMenu[]
}
interface RegisterOrdersListProps {
  restaurantId: string
  initialSearchQuery?: string
  onSearchChange?: (value: string) => void
  onOrderClick?: (orderId: string, openPayment?: boolean) => void
}
/**
 * A guest's order still at the card form: it was not placed yet, so nothing to
 * prepare. Orders by staff carry `created_by`, and "pay later" sets the method.
 */
function isAwaitingOnlinePayment(order: {
  status?: string
  payment_status?: string
  payment_method?: string | null
  created_by?: string | null
}): boolean {
  const restaurant = useRestaurantStore.getState().selectedRestaurant
  return (
    order.status === "pending" &&
    order.payment_status === "pending" &&
    !order.payment_method &&
    !order.created_by &&
    restaurant?.can_pay_table === true &&
    Boolean(restaurant.can_pay_cash || restaurant.stripe_connect_account_id)
  )
}

export function RegisterOrdersList({ restaurantId, initialSearchQuery, onSearchChange, onOrderClick }: RegisterOrdersListProps) {
  const locale = useLocale()
  const t = useTranslations()
  const tCommon = useTranslations("common")
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "accepted" | "preparing" | "ready" | "delivered">("all")
  const [preparationFilter, setPreparationFilter] = useState<string>("all")
  const { zones: preparationZones, isLoading: zonesLoading } = usePreparationZones(restaurantId)
  const { tables } = useTablesConvex(restaurantId)
  const { sections } = useSectionsConvex(restaurantId)
  const sectionsMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const s of sections) {
      map.set(s._id, s.name)
    }
    return map
  }, [sections])
  const [tableFilter, setTableFilter] = useState<string | undefined>(undefined)
  const [searchQuery, setSearchQuery] = useState("")
  const [hasAppliedInitialSearch, setHasAppliedInitialSearch] = useState(false)
  const [expandedOrders, setExpandedOrders] = useState<Set<string>>(new Set())
  const [isUpdating, setIsUpdating] = useState(false)
  const [isRemovingLine, setIsRemovingLine] = useState(false)
  const [showCancelDialog, setShowCancelDialog] = useState<string | null>(null)
  useEffect(() => {
    if (initialSearchQuery && !hasAppliedInitialSearch) {
      setSearchQuery(initialSearchQuery)
      setHasAppliedInitialSearch(true)
    } else if (!initialSearchQuery && hasAppliedInitialSearch) {
      setHasAppliedInitialSearch(false)
    }
  }, [initialSearchQuery, hasAppliedInitialSearch])
  const updateOrderMutation = useUpdateOrderConvex()
  const cancelOrder = useCancelOrderConvex()
  const removeOrderItemMutation = useRemoveOrderItemConvex()
  const removeStructuredMenuMutation = useRemoveStructuredMenuConvex()
  const { role } = useUserRole()
  const canDeleteOrderParts =
    role === "restaurant_owner" || role === "admin" || role === "manager"
  const { orders: ordersData, isLoading } = useOrdersConvex(
    restaurantId,
    {
      status: statusFilter === "all" ? undefined : statusFilter,
      tableId: tableFilter === "no-table" ? undefined : tableFilter,
      noTable: tableFilter === "no-table" ? true : undefined,
      excludeCompletedPaid: true,
      excludeCancelled: true,
      limit: 100,
    }
  )

  const orders = useMemo(() => (ordersData || []) as unknown as Order[], [ordersData])
  const tableIdsWithOrders = useMemo(
    () => new Set(orders.map((o) => o.table_id).filter(Boolean) as string[]),
    [orders]
  )
  const tablesWithOrders = useMemo(() => {
    return tables.filter((table) => tableIdsWithOrders.has(table._id))
  }, [tableIdsWithOrders, tables])
  const hasOrdersWithoutTable = useMemo(
    () => orders.some((o) => !o.table_id),
    [orders]
  )
  useEffect(() => {
    if (!tableFilter || tableFilter === "no-table") return
    if (!tableIdsWithOrders.has(tableFilter)) {
      setTableFilter(undefined)
    }
  }, [tableFilter, tableIdsWithOrders])
  const zoneNameMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const zone of preparationZones) {
      map.set(zone._id, zone.name)
    }
    return map
  }, [preparationZones])
  const zoneNameLowerMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const zone of preparationZones) {
      map.set(zone._id, zone.name.toLowerCase())
    }
    return map
  }, [preparationZones])
  const categoryMatchesFilter = useCallback(
    (
      category: { preparation_zone_id?: string; preparation_type?: string } | null | undefined,
      filterZoneId: string
    ) => {
      if (!category) return false
      if (category.preparation_zone_id) {
        return category.preparation_zone_id === filterZoneId
      }
      if (category.preparation_type) {
        return zoneNameLowerMap.get(filterZoneId) === category.preparation_type
      }
      return false
    },
    [zoneNameLowerMap]
  )
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const itemMatchesFilter = useCallback(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (item: any, filterZoneId: string) => {
      if (item.preparation_zone_id) {
        return item.preparation_zone_id === filterZoneId
      }
      const category = (
        item.menu_item as { category?: { preparation_zone_id?: string; preparation_type?: string } } | undefined
      )?.category
      return categoryMatchesFilter(category, filterZoneId)
    },
    [categoryMatchesFilter]
  )
  const orderMatchesPreparationFilter = useCallback(
    (order: Order, filterZoneId: string) => {
      if (filterZoneId === "all") return true
      const hasMatchingItems = order.order_items?.some((item) => {
        return itemMatchesFilter(item, filterZoneId)
      })
      const hasMatchingStructuredItems = order.order_structured_menus?.some((menu) => {
        return menu.order_structured_menu_selections?.some((selection) => {
          return selection.order_item ? itemMatchesFilter(selection.order_item, filterZoneId) : false
        })
      })
      return hasMatchingItems || hasMatchingStructuredItems
    },
    [itemMatchesFilter]
  )
  const filteredOrders = useMemo(() => {
    let result = orders
    if (searchQuery) {
      const query = searchQuery.toLowerCase()
      result = result.filter(
        (order) =>
          (order.code || '').toLowerCase().includes(query) ||
          order.table?.table_number?.toLowerCase().includes(query) ||
          (order.customer_name || '').toLowerCase().includes(query)
      )
    }
    if (preparationFilter !== "all") {
      result = result.filter((order) => {
        if (COMPLETED_OR_READY_STATUSES.has(order.status || "")) {
          return false
        }
        if (!orderMatchesPreparationFilter(order, preparationFilter)) {
          return false
        }
        const zoneStatus = getZoneStatus(order.zone_statuses, preparationFilter)
        if (zoneStatus.ready) {
          return false
        }
        return true
      })
    }
    const sorted = [...result]
    sorted.sort((a, b) => {
      const dateA = typeof a.created_at === "number" ? a.created_at : 0
      const dateB = typeof b.created_at === "number" ? b.created_at : 0
      return dateB - dateA
    })
    return sorted
  }, [orders, orderMatchesPreparationFilter, preparationFilter, searchQuery])
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const getStatusColor = (status: string) => {
    switch (status) {
      case "pending": return "bg-yellow-100 text-yellow-800"
      case "accepted": return "bg-indigo-100 text-indigo-800"
      case "preparing": return "bg-blue-100 text-blue-800"
      case "ready": return "bg-green-100 text-green-800"
      case "delivered": return "bg-purple-100 text-purple-800"
      case "completed": return "bg-green-100 text-green-800"
      case "cancelled": return "bg-red-100 text-red-800"
      default: return "bg-gray-100 text-gray-800"
    }
  }
  const getCrossZoneIndicators = useCallback((order: Order): CrossZoneIndicator[] => {
    if (preparationFilter === "all") return []
    const zoneStatuses = order.zone_statuses ?? []
    const indicators: CrossZoneIndicator[] = []
    for (const zs of zoneStatuses) {
      if (zs.zone_id === preparationFilter) continue
      const zoneName = zoneNameMap.get(zs.zone_id) ?? zs.zone_id
      const status: "pending" | "preparing" | "ready" = zs.ready ? "ready" : zs.preparing ? "preparing" : "pending"
      indicators.push({ zone: zoneName, status })
    }
    return indicators
  }, [preparationFilter, zoneNameMap])
  const orderRenderDataById = useMemo(() => {
    const map = new Map<string, OrderRenderData>()
    for (const order of filteredOrders) {
      const structuredOrderItemIds = new Set<string>()
      for (const structuredMenu of order.order_structured_menus || []) {
        for (const selection of structuredMenu.order_structured_menu_selections || []) {
          if (selection.order_item_id) {
            structuredOrderItemIds.add(selection.order_item_id)
          }
        }
      }

      const regularOrderItems = (order.order_items || []).filter(
        (item: OrderItem) => !structuredOrderItemIds.has(item._id)
      )

      const filteredOrderItems = preparationFilter === "all"
        ? regularOrderItems
        : regularOrderItems.filter((item: OrderItem) => {
            return itemMatchesFilter(item, preparationFilter)
          })

      const filteredStructuredMenus = preparationFilter === "all"
        ? order.order_structured_menus || []
        : (order.order_structured_menus || []).flatMap((menu: OrderStructuredMenu) => {
            // A zone only sees the dishes it prepares.
            const selections = (menu.order_structured_menu_selections ?? []).filter(
              (selection) => selection.order_item && itemMatchesFilter(selection.order_item, preparationFilter)
            )
            return selections.length > 0 ? [{ ...menu, order_structured_menu_selections: selections }] : []
          })

      map.set(order._id, {
        filteredOrderItems,
        filteredStructuredMenus,
        indicators: getCrossZoneIndicators(order),
      })
    }
    return map
  }, [
    filteredOrders,
    getCrossZoneIndicators,
    itemMatchesFilter,
    preparationFilter,
  ])
  const relativeTimeByOrderId = useMemo(() => {
    const map = new Map<string, string>()
    for (const order of filteredOrders) {
      map.set(
        order._id,
        formatDistanceToNow(new Date(order.created_at || ""), { addSuffix: true, locale: dateFnsLocale(locale) })
      )
    }
    return map
  }, [filteredOrders, locale])
  useEffect(() => {
    if (expandedOrders.size === 0) return

    const visibleOrderIds = new Set(filteredOrders.map((order) => String(order._id)))
    setExpandedOrders((prev) => {
      let changed = false
      const next = new Set<string>()
      for (const orderId of prev) {
        if (visibleOrderIds.has(orderId)) {
          next.add(orderId)
        } else {
          changed = true
        }
      }

      if (!changed && next.size === prev.size) {
        return prev
      }

      return next
    })
  }, [expandedOrders.size, filteredOrders])
  const handleMarkZonePreparing = async (orderId: string, zoneId: string, e: React.MouseEvent) => {
    e.stopPropagation()
    await updateOrderMutation.mutateAsync({
      id: orderId,
      setZonePreparing: zoneId,
    })
  }
  const handleMarkZoneReady = async (orderId: string, zoneId: string, e: React.MouseEvent) => {
    e.stopPropagation()
    await updateOrderMutation.mutateAsync({
      id: orderId,
      setZoneReady: zoneId,
    })
  }
  const handleStatusChange = async (orderId: string, newStatus: "pending" | "accepted" | "preparing" | "ready" | "delivered" | "cancelled" | "completed") => {
    setIsUpdating(true)
    try {
      await updateOrderMutation.mutateAsync({
        id: orderId,
        status: newStatus,
      })
    } catch (error) {
      console.error("Failed to update order status:", error);
    } finally {
      setIsUpdating(false)
    }
  }
  const handleCancel = async (orderId: string) => {
    setIsUpdating(true)
    try {
      await cancelOrder.mutateAsync({ id: orderId })
      setShowCancelDialog(null)
    } catch (err) {
      console.error('Error cancelling order:', err)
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
  const getStatusButtonConfig = (order: { _id: string; status: string; paymentStatus: string; stripe_payment_intent_id?: string | null; zone_statuses?: Order['zone_statuses'] }) => {
    const status = order.status || "pending"
    const isPaid = order.paymentStatus === "paid"
    const hasPaymentIntent = !!order.stripe_payment_intent_id
    if (status === "completed") {
      return {
        label: getOrderStatusLabel(status, tCommon),
        paymentStatus: null as string | null,
        onClick: () => {},
        className: "bg-gray-100 text-gray-700 border-2 border-gray-200",
        variant: "outline" as const,
      }
    }
    if (status === "cancelled") {
      return {
        label: getOrderStatusLabel(status, tCommon),
        paymentStatus: null as string | null,
        onClick: () => {},
        className: "bg-red-100 text-red-700 border-2 border-red-200",
        variant: "outline" as const,
      }
    }
    if (status === "pending") {
      const paymentStatus = isPaid ? "paid" : hasPaymentIntent ? "pending" : "none"
      return {
        label: t("orders.detail.statusActions.accept"),
        paymentStatusLabel: isPaid ? `✓ ${t("orders.paymentStatuses.paid")}` : hasPaymentIntent ? t("register.ordersList.paymentPending") : null,
        paymentStatus,
        onClick: () => {
          handleStatusChange(order._id, "accepted")
        },
        className: isPaid
          ? "bg-green-600 hover:bg-green-700 text-white border-2 border-green-500"
          : hasPaymentIntent
          ? "bg-amber-500 hover:bg-amber-600 text-white border-2 border-amber-400"
          : "bg-tasteo-gradient-primary text-white",
        variant: "default" as const,
        disabled: isUpdating,
      }
    }
    if (status === "accepted") {
      if (preparationFilter !== "all") {
        const zs = getZoneStatus(order.zone_statuses, preparationFilter)
        if (zs.preparing) {
          if (zs.ready) {
            return {
              label: `✓ ${tCommon("status.ready")}`,
              paymentStatus: null as string | null,
              onClick: () => {},
              className: "bg-green-100 text-green-700 border-2 border-green-200",
              variant: "outline" as const,
              disabled: true,
            }
          }
          return {
            label: t("register.ordersList.markReady"),
            paymentStatus: null as string | null,
            onClick: () => {
              const syntheticEvent = { stopPropagation: () => {} } as React.MouseEvent
              handleMarkZoneReady(order._id, preparationFilter, syntheticEvent)
            },
            className: "bg-teal-700 hover:bg-teal-800 text-white",
            variant: "default" as const,
          }
        }
        return {
          label: t("register.ordersList.prepare"),
          paymentStatus: null as string | null,
          onClick: () => {
            const syntheticEvent = { stopPropagation: () => {} } as React.MouseEvent
            handleMarkZonePreparing(order._id, preparationFilter, syntheticEvent)
          },
          className: "bg-blue-600 hover:bg-blue-700 text-white",
          variant: "default" as const,
        }
      }
      if (hasAnyZonePreparing(order.zone_statuses)) {
        return {
          label: t("register.ordersList.preparing"),
          paymentStatus: null as string | null,
          onClick: () => {},
          className: "bg-blue-100 text-blue-700 border-2 border-blue-200",
          variant: "outline" as const,
          disabled: true,
        }
      }
      return {
        label: t("register.ordersList.prepare"),
        paymentStatus: null as string | null,
        onClick: () => handleStatusChange(order._id, "preparing"),
        className: "bg-blue-600 hover:bg-blue-700 text-white",
        variant: "default" as const,
      }
    }
    if (status === "preparing") {
      if (preparationFilter !== "all") {
        const zs = getZoneStatus(order.zone_statuses, preparationFilter)
        if (zs.ready) {
          return {
            label: `✓ ${tCommon("status.ready")}`,
            paymentStatus: null as string | null,
            onClick: () => {},
            className: "bg-green-100 text-green-700 border-2 border-green-200",
            variant: "outline" as const,
            disabled: true,
          }
        }
        return {
          label: t("register.ordersList.markReady"),
          paymentStatus: null as string | null,
          onClick: () => {
            const syntheticEvent = { stopPropagation: () => {} } as React.MouseEvent
            handleMarkZoneReady(order._id, preparationFilter, syntheticEvent)
          },
          className: "bg-teal-700 hover:bg-teal-800 text-white",
          variant: "default" as const,
        }
      }
      if (hasUnfinishedZones(order.zone_statuses)) {
        return {
          label: t("register.ordersList.preparing"),
          paymentStatus: null as string | null,
          onClick: () => {},
          className: "bg-blue-100 text-blue-700 border-2 border-blue-200",
          variant: "outline" as const,
          disabled: true,
        }
      }
      return {
        label: t("register.ordersList.markReady"),
        paymentStatus: null as string | null,
        onClick: () => handleStatusChange(order._id, "completed"),
        className: "bg-teal-700 hover:bg-teal-800 text-white",
        variant: "default" as const,
      }
    }
    if (status === "ready") {
      if (hasUnfinishedZones(order.zone_statuses)) {
        return {
          label: t("register.ordersList.waitingZones"),
          paymentStatus: null as string | null,
          onClick: () => {},
          className: "bg-amber-100 text-amber-700 border-2 border-amber-200",
          variant: "outline" as const,
          disabled: true,
        }
      }
      return {
        label: t("register.ordersList.complete"),
        paymentStatus: null as string | null,
        onClick: () => handleStatusChange(order._id, "completed"),
        className: "bg-success hover:bg-success/90 text-white",
        variant: "default" as const,
      }
    }
    if (status === "delivered") {
      return {
        label: t("register.ordersList.complete"),
        paymentStatus: null as string | null,
        onClick: () => handleStatusChange(order._id, "completed"),
        className: "bg-success hover:bg-success/90 text-white",
        variant: "default" as const,
      }
    }
    return {
      label: getOrderStatusLabel(status, tCommon),
      onClick: () => {},
      className: "bg-gray-100 text-gray-700 border-2 border-gray-200",
      variant: "outline" as const,
    }
  }
  const toggleOrderExpanded = (orderId: string) => {
    setExpandedOrders(prev => {
      const newSet = new Set(prev)
      if (newSet.has(orderId)) {
        newSet.delete(orderId)
      } else {
        newSet.add(orderId)
      }
      return newSet
    })
  }
  const getZoneColorClasses = (zone: { name: string; color?: string }, isActive: boolean) => {
    if (zone.color) {
      if (isActive) {
        return `text-white shadow-md`
      }
      return "bg-white dark:bg-[var(--color-card)] text-gray-700 dark:text-foreground hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] border-2 border-gray-200 dark:border-[var(--color-border)]"
    }
    const zoneName = zone.name.toLowerCase()
    if (zoneName === "bar") {
      return isActive
        ? "bg-blue-600 text-white shadow-md"
        : "bg-white dark:bg-[var(--color-card)] text-gray-700 dark:text-foreground hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] border-2 border-gray-200 dark:border-[var(--color-border)]"
    }
    if (zoneName === "cocina" || zoneName === "kitchen") {
      return isActive
        ? "bg-orange-600 text-white shadow-md"
        : "bg-white dark:bg-[var(--color-card)] text-gray-700 dark:text-foreground hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] border-2 border-gray-200 dark:border-[var(--color-border)]"
    }
    return isActive
      ? "bg-purple-600 text-white shadow-md"
      : "bg-white dark:bg-[var(--color-card)] text-gray-700 dark:text-foreground hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] border-2 border-gray-200 dark:border-[var(--color-border)]"
  }
  const getTableDisplayName = (order: Order) => {
    if (!order.table?.table_number) return null
    if (order.table.section_id && sectionsMap.get(order.table.section_id)) {
      return `${sectionsMap.get(order.table.section_id)}: ${order.table.table_number}`
    }
    return order.table.table_number
  }
  return (
    <div className="h-full flex flex-col bg-gray-50 dark:bg-[var(--color-background)]">
      <div className="flex-none flex gap-2 overflow-x-auto p-2 px-4 lg:pr-48">
        <button
          onClick={() => setPreparationFilter("all")}
          className={`
            flex-1 min-w-[80px] h-10 sm:h-11 rounded-xl text-sm sm:text-base font-semibold transition-colors
            ${preparationFilter === "all"
              ? "bg-gradient-to-r from-orange-500 to-red-500 text-white shadow-md"
              : "bg-white dark:bg-[var(--color-card)] text-gray-700 dark:text-foreground hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] border-2 border-gray-200 dark:border-[var(--color-border)]"
            }
          `}
        >
          {t("register.ordersList.all")}
        </button>
        {zonesLoading ? (
          <>
            <Skeleton className="flex-1 min-w-[80px] h-10 sm:h-11 rounded-xl" />
            <Skeleton className="flex-1 min-w-[80px] h-10 sm:h-11 rounded-xl" />
          </>
        ) : (
          preparationZones.map((zone) => {
            const isActive = preparationFilter === zone._id
            const colorClasses = getZoneColorClasses(zone, isActive)
            return (
              <button
                key={zone._id}
                onClick={() => setPreparationFilter(zone._id)}
                className={`
                  flex-1 min-w-[80px] h-10 sm:h-11 rounded-xl text-sm sm:text-base font-semibold transition-colors
                  ${colorClasses}
                `}
                style={zone.color && isActive ? { backgroundColor: zone.color } : undefined}
              >
                {zone.name}
              </button>
            )
          })
        )}
      </div>
      <div className="flex-none flex items-center border-b border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] overflow-hidden">
        {(tablesWithOrders.length > 0 || hasOrdersWithoutTable) && (
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto scrollbar-hide py-1.5 px-4">
            <button
              type="button"
              onClick={() => setTableFilter(undefined)}
              className={`shrink-0 rounded-lg h-9 min-w-[2.75rem] px-3.5 text-sm font-semibold transition-colors ${
                !tableFilter
                  ? "bg-gradient-to-r from-orange-500 to-red-500 text-white shadow-sm"
                  : "text-gray-600 dark:text-muted-foreground hover:bg-gray-100 dark:hover:bg-[var(--color-muted)]"
              }`}
            >
              {t("register.ordersList.allTables")}
            </button>
            {tablesWithOrders.map((table) => (
              <button
                key={table._id}
                type="button"
                onClick={() => setTableFilter(tableFilter === table._id ? undefined : table._id)}
                className={`shrink-0 rounded-lg h-9 min-w-[2.75rem] px-3.5 text-sm font-semibold transition-colors ${
                  tableFilter === table._id
                    ? "bg-gradient-to-r from-orange-500 to-red-500 text-white shadow-sm"
                    : "text-gray-600 dark:text-muted-foreground hover:bg-gray-100 dark:hover:bg-[var(--color-muted)]"
                }`}
              >
                {table.table_number}
              </button>
            ))}
            {hasOrdersWithoutTable && (
              <button
                type="button"
                onClick={() => setTableFilter(tableFilter === "no-table" ? undefined : "no-table")}
                className={`shrink-0 rounded-lg h-9 min-w-[2.75rem] px-3.5 text-sm font-semibold transition-colors ${
                  tableFilter === "no-table"
                    ? "bg-gradient-to-r from-orange-500 to-red-500 text-white shadow-sm"
                    : "text-gray-600 dark:text-muted-foreground hover:bg-gray-100 dark:hover:bg-[var(--color-muted)]"
                }`}
              >
                {t("register.ordersList.otherTables")}
              </button>
            )}
          </div>
        )}
        <div className={`relative w-40 shrink-0 ${tables.length > 0 ? "border-l border-gray-200 dark:border-[var(--color-border)]" : ""}`}>
          <IconSearch className="absolute left-3 top-1/2 -translate-y-1/2 h-4.5 w-4.5 text-gray-400 dark:text-muted-foreground" />
          <Input
            placeholder={t("register.ordersList.search")}
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value)
              onSearchChange?.(e.target.value)
            }}
            className="h-12 pl-9 pr-9 rounded-none border-0 shadow-none bg-transparent focus-visible:ring-0 focus-visible:border-0"
          />
          {searchQuery && (
            <button
              onClick={() => {
                setSearchQuery("")
                onSearchChange?.("")
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-muted-foreground hover:text-gray-600 dark:hover:text-foreground transition-colors"
            >
              <IconX className="h-4.5 w-4.5" />
            </button>
          )}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-3 pb-20">
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={index}
                className="bg-white dark:bg-[var(--color-card)] rounded-xl p-3 border-2 border-gray-200 dark:border-[var(--color-border)] shadow-sm flex flex-col"
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-6 w-16" />
                    <Skeleton className="h-3 w-20" />
                  </div>
                  <Skeleton className="h-8 w-20" />
                </div>
                <div className="space-y-1 mb-3 flex-1">
                  <div className="border-l-2 border-gray-300 dark:border-[var(--color-border)] pl-2 py-0.5">
                    <div className="flex items-start gap-1.5">
                      <Skeleton className="h-4 w-6 min-w-[2rem]" />
                      <Skeleton className="h-4 w-3/4" />
                    </div>
                  </div>
                  <div className="border-l-2 border-gray-300 dark:border-[var(--color-border)] pl-2 py-0.5">
                    <div className="flex items-start gap-1.5">
                      <Skeleton className="h-4 w-6 min-w-[2rem]" />
                      <Skeleton className="h-4 w-2/3" />
                    </div>
                  </div>
                </div>
                <Skeleton className="h-11 w-full" />
              </div>
            ))}
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="text-center py-12 text-gray-500 dark:text-muted-foreground">
            <IconReceipt className="h-12 w-12 mx-auto mb-2 opacity-50" />
            <p>{t("orders.table.empty")}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
            {filteredOrders.map((order) => {
              const orderId = order._id
              const renderData = orderRenderDataById.get(orderId)
              const filteredOrderItems = renderData?.filteredOrderItems ?? []
              const filteredStructuredMenus = renderData?.filteredStructuredMenus ?? []
              const indicators = renderData?.indicators ?? []
              const isExpanded = expandedOrders.has(orderId)
              // Whoever prepares a zone works from the card: nothing hides behind a tap.
              const showAllLines = isExpanded || preparationFilter !== "all"
              const statusConfig = getStatusButtonConfig({
                _id: orderId,
                status: order.status || "pending",
                paymentStatus: order.payment_status || "pending",
                stripe_payment_intent_id: order.stripe_payment_intent_id,
                zone_statuses: order.zone_statuses,
              })
              const canProcessStandalonePayment =
                Boolean(onOrderClick) &&
                !order.table_id &&
                !order.table_session_id &&
                order.payment_status !== "paid" &&
                order.payment_status !== "refunded" &&
                order.status !== "cancelled"
              const tableName = getTableDisplayName(order)
              const canCancel = order.status !== 'completed' && order.status !== 'cancelled'
              return (
                <div
                  key={order._id}
                  className={cn(
                    "bg-white dark:bg-[var(--color-card)] rounded-xl border-2 border-gray-200 dark:border-[var(--color-border)] shadow-sm transition-shadow overflow-hidden flex flex-col",
                    " cursor-pointer"
                  )}
                  onClick={() => toggleOrderExpanded(orderId)}
                >
                  <div className="p-3">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xl font-bold text-gray-700 dark:text-foreground font-mono tracking-wider">
                          #{order.code}
                        </span>
                        <p className="text-xs text-gray-500 dark:text-muted-foreground">
                          {relativeTimeByOrderId.get(orderId) || ""}
                        </p>
                        {isAwaitingOnlinePayment(order) && (
                          <Badge variant="outline" className="border-amber-400 text-amber-700 text-xs">
                            {msg("Pago online sin completar")}
                          </Badge>
                        )}
                      </div>
                      {tableName ? (
                        <span className="text-lg font-bold text-primary truncate max-w-[40%]">
                          {tableName}
                        </span>
                      ) : (
                        <Badge variant="outline" className="text-xs text-gray-500 border-gray-300">
                          {t("orders.table.noTable")}
                        </Badge>
                      )}
                    </div>
                    {indicators.length > 0 && (
                      <div className="flex flex-wrap gap-1 mb-2">
                        {indicators.map((ind) => (
                          <Badge
                            key={ind.zone}
                            variant="outline"
                            className={cn(
                              "text-xs font-medium",
                              ind.status === "ready" && "bg-green-50 text-green-700 border-green-300 dark:bg-green-950/30 dark:text-green-400 dark:border-green-800",
                              ind.status === "preparing" && "bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/30 dark:text-blue-400 dark:border-blue-800",
                              ind.status === "pending" && "bg-gray-50 text-gray-500 border-gray-300 dark:bg-gray-950/30 dark:text-gray-400 dark:border-gray-700",
                            )}
                          >
                            {ind.zone}: {t(`register.ordersList.zoneStatus.${ind.status}`)}
                          </Badge>
                        ))}
                      </div>
                    )}
                    <div className="space-y-1">
                      {(() => {
                        const maxCollapsedItems = 2
                        const visibleOrderItems = showAllLines
                          ? filteredOrderItems
                          : filteredOrderItems.slice(0, maxCollapsedItems)
                        return visibleOrderItems
                      })().map((item: OrderItem) => {
                      const hasOptions = item.order_item_options && item.order_item_options.length > 0
                      const itemId = item._id
                      return (
                        <div key={itemId} className="border-l-2 border-gray-300 dark:border-[var(--color-border)] pl-2 py-0.5">
                          <div className="flex items-start gap-1.5">
                            <span className="text-sm font-semibold text-gray-900 dark:text-foreground min-w-[2rem]">
                              {item.quantity}×
                            </span>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm text-gray-900 dark:text-foreground">
                                {item.menu_item?.name}
                              </p>
                              {item.special_instructions && (
                                <p className="text-sm text-gray-600 dark:text-muted-foreground italic mt-0.5">
                                  {item.special_instructions}
                                </p>
                              )}
                              {showAllLines && hasOptions && item.order_item_options && item.order_item_options.length > 0 && (
                                <div className="mt-0.5 space-y-0 pl-2 border-l-2 border-gray-200 dark:border-[var(--color-border)]">
                                  {item.order_item_options.map((opt: OrderItemOption) => (
                                    <div key={opt._id} className="flex items-center">
                                      <span className="text-xs font-medium text-gray-700 dark:text-foreground">
                                        {opt.option?.option_group?.name}:
                                      </span>
                                      <span className="text-xs text-gray-600 dark:text-muted-foreground ml-1">
                                        {opt.option?.name}
                                        {(opt.quantity ?? 1) > 1 && ` (x${opt.quantity ?? 1})`}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                            {isExpanded && canDeleteOrderParts && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  void handleRemoveOrderItem(item._id)
                                }}
                                disabled={isRemovingLine}
                                className="shrink-0 rounded-md p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 disabled:opacity-50"
                                title={t("register.ordersList.removeLine")}
                              >
                                <IconTrash className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                    {(() => {
                      const maxCollapsedItems = 2
                      if (showAllLines) return filteredStructuredMenus
                      const regularItemsShown = Math.min(filteredOrderItems.length, maxCollapsedItems)
                      const remainingSlots = maxCollapsedItems - regularItemsShown
                      return remainingSlots > 0 ? filteredStructuredMenus.slice(0, remainingSlots) : []
                    })().map((structuredMenu: OrderStructuredMenu) => {
                      type CourseGroup = { course: OrderStructuredMenuSelection['course']; items: OrderStructuredMenuSelection[] };
                      const courseGroups = (structuredMenu.order_structured_menu_selections || []).reduce(
                        (acc: Record<string, CourseGroup>, selection: OrderStructuredMenuSelection) => {
                          const courseId = selection.course_id
                          if (!courseId) return acc
                          if (!acc[courseId]) {
                            acc[courseId] = {
                              course: selection.course,
                              items: [],
                            }
                          }
                          acc[courseId].items.push(selection)
                          return acc
                        },
                        {} as Record<string, CourseGroup>
                      )
                      return (
                        <div key={structuredMenu._id} className="border-l-2 border-blue-400 dark:border-blue-600 pl-2 py-1 bg-blue-50 dark:bg-blue-950/30 rounded-r-lg">
                          <div className="flex items-start justify-between gap-2 mb-1">
                            <div className="flex items-start gap-1.5 min-w-0">
                              <span className="text-sm font-semibold text-blue-900 dark:text-blue-300 min-w-[2rem]">
                                {structuredMenu.quantity}×
                              </span>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="text-sm font-semibold text-blue-900 dark:text-blue-300">
                                    {structuredMenu.structured_menu?.name || t("register.ordersList.menu")}
                                  </p>
                                  <span className="text-xs bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-full">
                                    {structuredMenu.structured_menu?.kind === 'fixed' ? t("menu.structuredMenu.courseType.fixed") : t("menu.structuredMenu.courseType.selection")}
                                  </span>
                                </div>
                                {structuredMenu.special_instructions && (
                                  <p className="text-sm text-blue-700 dark:text-blue-300 italic mt-0.5">
                                    {structuredMenu.special_instructions}
                                  </p>
                                )}
                              </div>
                            </div>
                            {isExpanded && canDeleteOrderParts && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  void handleRemoveStructuredMenu(structuredMenu._id)
                                }}
                                disabled={isRemovingLine}
                                className="shrink-0 rounded-md p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 disabled:opacity-50"
                                title={t("register.ordersList.removeMenu")}
                              >
                                <IconTrash className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                          {showAllLines && Object.entries(courseGroups).map(([courseId, courseData]: [string, CourseGroup]) => (
                            <div key={courseId} className="ml-7 mt-2 space-y-1">
                              {courseData.course && (
                                <p className="text-sm font-medium text-blue-800 dark:text-blue-300">{courseData.course?.name}:</p>
                              )}
                              {courseData.items.map((selection: OrderStructuredMenuSelection) => (
                                <div key={selection._id} className="ml-2 space-y-1">
                                  {selection.order_item && (
                                    <>
                                      <p className="text-sm text-blue-900 dark:text-blue-300">
                                        • {selection.order_item.menu_item?.name}
                                        {selection.order_item.quantity > 1 && (
                                          <span className="text-blue-700 dark:text-blue-400"> (×{selection.order_item.quantity})</span>
                                        )}
                                      </p>
                                      {selection.order_item.order_item_options && selection.order_item.order_item_options.length > 0 && (
                                        <div className="ml-4 space-y-0.5 pl-2 border-l-2 border-blue-200 dark:border-blue-900/30">
                                          {selection.order_item.order_item_options.map((opt: OrderItemOption) => (
                                            <div key={opt._id} className="flex items-center">
                                              <span className="text-xs font-medium text-blue-700 dark:text-blue-300">
                                                {opt.option?.option_group?.name}:
                                              </span>
                                              <span className="text-xs text-blue-600 dark:text-blue-400 ml-1">
                                                {opt.option?.name}
                                                {(opt.quantity ?? 1) > 1 && <span className="text-blue-600 dark:text-blue-400 ml-1">(×{opt.quantity ?? 1})</span>}
                                              </span>
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </>
                                  )}
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      )
                    })}
                      {filteredOrderItems.length === 0 && filteredStructuredMenus.length === 0 && (
                        <p className="text-gray-500 dark:text-muted-foreground text-sm">{t("register.ordersList.noItems")}</p>
                      )}
                    </div>
                    {!showAllLines && (filteredOrderItems.length + filteredStructuredMenus.length) > 2 && (
                      <p className="text-xs text-gray-400 dark:text-muted-foreground mt-1">
                        {t("register.ordersList.moreItems", { count: filteredOrderItems.length + filteredStructuredMenus.length - 2 })}
                      </p>
                    )}
                  </div>
                  {preparationFilter !== "all" && order.notes && (
                    <p className="mx-3 mb-2 rounded-lg p-2 bg-amber-50 dark:bg-amber-950/20 text-sm text-amber-700 dark:text-amber-400">
                      {order.notes}
                    </p>
                  )}
                  {isExpanded && preparationFilter === "all" && (
                    <div className="px-3 pb-2 space-y-2">
                      {order.notes && (
                        <div className="bg-amber-50 dark:bg-amber-950/20 rounded-lg p-2">
                          <p className="text-xs font-medium text-amber-800 dark:text-amber-300">{t("orders.detail.notes")}:</p>
                          <p className="text-sm text-amber-700 dark:text-amber-400">{order.notes}</p>
                        </div>
                      )}
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge className={getStatusColor(order.status || "pending")}>
                          {getOrderStatusLabel(order.status || "pending", tCommon)}
                        </Badge>
                        {order.payment_status === "paid" && (
                          <Badge className="bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300">{t("orders.paymentStatuses.paid")}</Badge>
                        )}
                        {order.payment_status !== "paid" && order.payment_status !== "refunded" && (
                          <Badge className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300">{t("register.ordersList.paymentPending")}</Badge>
                        )}
                        {order.payment_status === "refunded" && (
                          <Badge className="bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300">{t("orders.paymentStatuses.refunded")}</Badge>
                        )}
                        {order.order_type && (
                          <Badge variant="outline" className="text-xs">
                            {order.order_type === "dine_in" ? t("register.payment.dineIn") : order.order_type === "takeaway" ? t("register.payment.takeaway") : t("register.payment.delivery")}
                          </Badge>
                        )}
                      </div>
                      {canCancel && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation()
                            setShowCancelDialog(orderId)
                          }}
                          className="text-red-600 border-red-200 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/20 dark:border-red-800 w-full"
                        >
                          <IconBan className="h-4 w-4 mr-1.5" />
                          {t("register.ordersList.cancelOrder")}
                        </Button>
                      )}
                    </div>
                  )}
                  <div className="px-3 pb-3 mt-auto">
                    <div className={cn("grid gap-2", canProcessStandalonePayment ? "grid-cols-2" : "grid-cols-1")}>
                      {canProcessStandalonePayment && (
                        <Button
                          onClick={(e) => {
                            e.stopPropagation()
                            onOrderClick?.(order._id, true)
                          }}
                          className="h-11 px-4 text-sm font-semibold text-center w-full bg-green-600 hover:bg-green-700 text-white"
                        >
                          {t("register.actions.pay")}
                        </Button>
                      )}
                      <Button
                        onClick={(e) => {
                          e.stopPropagation()
                          statusConfig.onClick()
                        }}
                        disabled={statusConfig.disabled ?? isUpdating}
                        variant={statusConfig.variant}
                        className={cn(
                          "h-11 px-4 text-sm font-semibold text-center w-full",
                          statusConfig.className
                        )}
                      >
                        <div className="flex items-center gap-1.5">
                          <span>{statusConfig.label}</span>
                          {statusConfig.paymentStatusLabel && (
                            <span className="text-xs font-medium opacity-90">
                              ({statusConfig.paymentStatusLabel})
                            </span>
                          )}
                        </div>
                      </Button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
      <ConfirmDialog
        open={!!showCancelDialog}
        onOpenChange={(open) => !open && setShowCancelDialog(null)}
        onConfirm={() => showCancelDialog && handleCancel(showCancelDialog)}
        title={t("orders.detail.cancelDialog.title")}
        description={t("register.ordersList.cancelDescription")}
        confirmText={t("orders.detail.cancelDialog.confirm")}
        cancelText={t("orders.detail.cancelDialog.cancel")}
        variant="destructive"
      />
    </div>
  )
}

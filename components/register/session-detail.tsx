"use client"

import { useLocale, useTranslations } from "next-intl"
import { getErrorMessage } from "@/lib/hooks/convex-mutation-helpers"
import { msg } from "@/lib/i18n/msg"
import { useState, useEffect, useCallback, useMemo } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  useUpdateOrderConvex,
  useRemoveOrderItemConvex,
  useRemoveStructuredMenuConvex,
} from "@/lib/hooks/use-orders"
import {
  useSessionDetailsConvex,
  useCloseSessionConvex,
  useUnpaidSessionItems,
  useApplySessionDiscountConvex,
  useMoveSessionToTableConvex,
  useMoveOrderToTableConvex,
  useUpdateSessionExpectedGuestsConvex,
  useAllActiveSessionsConvex,
} from "@/lib/hooks/use-session"
import { useTablesConvex } from "@/lib/hooks/use-tables"
import { renderSessionDetail } from "./session-detail-render"

// Type definitions for session detail order items
interface OrderItemOption {
    groupId?: string;
    groupName?: string;
    optionId?: string;
    optionName?: string;
    priceAdjustment: number;
    quantity: number;
}

interface StructuredMenuSelectedItem {
    id?: string;
    name?: string;
    quantity: number;
    price: number;
    options: Array<{
        groupId?: string;
        groupName?: string;
        optionId?: string;
        optionName?: string;
        priceAdjustment: number;
        quantity: number;
    }>;
}

interface StructuredMenuCourse {
    courseId?: string;
    courseName?: string;
    courseType?: string;
    courseOrder: number;
    selectedItems: StructuredMenuSelectedItem[];
}

export interface SessionOrderItem {
    id: string;
    quantity: number;
    priceAtTime: number;
    totalPrice: number;
    itemName?: string;
    menuItemId?: string;
    structuredMenuId?: string;
    specialInstructions?: string | null;
    isStructuredMenu?: boolean;
    menu?: MenuDish;
    selectedOptions?: OrderItemOption[];
    courses?: StructuredMenuCourse[];
    payment_status?: "pending" | "paid";
    paid_quantity?: number;
    internal_consumption_quantity?: number;
    partial_payment_id?: string | null;
}

import { Doc, Id } from "@/convex/_generated/dataModel"
import { groupMenuLines, type MenuDish } from "@/components/register/menu-lines"
import { useQuery } from "convex/react"
import { api } from "@/convex/_generated/api"
import { useUserRole } from "@/lib/hooks/use-user-role"
import { isInternalConsumptionBatchId } from "@/lib/utils/internal-consumption"

// Session member type from Convex - maps snake_case DB fields to what we need
interface SessionMember {
  _id: Id<"session_members">
  display_name: string | null
  is_active: boolean
  is_host: boolean
  joined_at: number
  device_session?: Doc<"device_sessions"> | null
}

// Session order type from Convex - uses snake_case to match DB
interface SessionOrder {
  _id: Id<"orders">
  code: string
  order_number?: number
  status: string
  payment_status: string
  stripe_payment_intent_id?: string | null
  total_amount: number
  discount_amount?: number
  created_at: number
  order_items?: SessionOrderItem[]
}

// Session data type from Convex getSessionDetails query
// Linked table info from getSessionDetails query
interface LinkedTableInfo {
  _id: Id<"restaurant_tables">;
  table_number: string;
  section_id?: Id<"restaurant_sections">;
}

// The query spreads session fields at the top level
interface SessionData {
  // Session fields (from Doc<"table_sessions">)
  _id: Id<"table_sessions">
  table_id: Id<"restaurant_tables">
  restaurant_id: Id<"restaurants">
  session_code: string
  status: string
  started_at: number
  last_activity_at: number
  closed_at?: number
  close_reason?: string
  expected_guests?: number
  // Related data
  table?: Doc<"restaurant_tables"> | null
  members?: SessionMember[]
  orders?: SessionOrder[]
  // Linked tables info (for table joining feature)
  linkedTables?: LinkedTableInfo[]
  linkedTableCount?: number
  isPrimary?: boolean
}

interface SessionDetailProps {
  sessionId: string
  restaurantName?: string
  taxRate?: number // VAT rate as percentage (e.g., 10 for 10%), defaults to 10
  restaurantPaymentSettings?: {
    skip_delivered_step?: boolean
    can_order?: boolean
    table_session_bill_mode?: "separate_orders" | "combined_bill"
  } | null
  prefetchedTables?: Array<{
    _id: string
    table_number: string
    status?: string
    capacity?: number
  }>
  prefetchedActiveSessions?: Array<{
    _id: string
    table?: { _id: string } | null
  }>
  onClose: () => void
  onNewSale?: (tableId?: string, sessionId?: string, guests?: number) => void
  onOrderClick?: (orderId: string, openPayment?: boolean) => void
}

export function SessionDetail({
  sessionId,
  restaurantName,
  taxRate = 10,
  restaurantPaymentSettings,
  prefetchedTables,
  prefetchedActiveSessions,
  onClose,
  onNewSale,
  onOrderClick
}: SessionDetailProps) {
  const locale = useLocale()
  const tp = useTranslations("registerPayments")
  const [isClosing, setIsClosing] = useState(false)
  const [closeDialogOpen, setCloseDialogOpen] = useState(false)
  const [unifiedPaymentOpen, setUnifiedPaymentOpen] = useState(false)
  const [unifiedPaymentMode, setUnifiedPaymentMode] = useState<"all" | "select">("all")
  const [joinTablesOpen, setJoinTablesOpen] = useState(false)
  const [separateTableDialog, setSeparateTableDialog] = useState<{
    open: boolean
    tableId: string
    tableNumber: string
  }>({ open: false, tableId: "", tableNumber: "" })
  const [isUpdating, setIsUpdating] = useState(false)
  const [qrModalOpen, setQrModalOpen] = useState(false)
  const [printCuentaModalOpen, setPrintCuentaModalOpen] = useState(false)
  const [paymentJustCompleted, setPaymentJustCompleted] = useState(false)
  const [closeSessionAfterPaymentOpen, setCloseSessionAfterPaymentOpen] = useState(false)
  const [moveSessionDialogOpen, setMoveSessionDialogOpen] = useState(false)
  const [sessionDiscountDialogOpen, setSessionDiscountDialogOpen] = useState(false)
  const [moveSessionTableId, setMoveSessionTableId] = useState("")
  const [isMovingSession, setIsMovingSession] = useState(false)
  const [moveOrderDialog, setMoveOrderDialog] = useState<{
    open: boolean
    orderId: string
    targetTableId: string
  }>({ open: false, orderId: "", targetTableId: "" })
  const [isMovingOrder, setIsMovingOrder] = useState(false)
  const [isRemovingLine, setIsRemovingLine] = useState(false)
  const [isApplyingSessionDiscount, setIsApplyingSessionDiscount] = useState(false)
  const [isStartingNewSale, setIsStartingNewSale] = useState(false)
  const [guestModalOpen, setGuestModalOpen] = useState(false)
  const [isUpdatingExpectedGuests, setIsUpdatingExpectedGuests] = useState(false)

  // Fetch session details using Convex (real-time by default)
  const { session: rawSessionData, isLoading } = useSessionDetailsConvex(sessionId)

  // Fetch restaurant payment settings only when not provided by parent snapshot.
  const shouldQueryPaymentSettings = !restaurantPaymentSettings
  const paymentSettingsQueryArgs = useMemo(
    () =>
      shouldQueryPaymentSettings && rawSessionData?.restaurant_id
        ? { restaurantId: rawSessionData.restaurant_id as Id<"restaurants"> }
        : "skip",
    [shouldQueryPaymentSettings, rawSessionData?.restaurant_id]
  )
  const queriedPaymentSettings = useQuery(
    api.restaurantSettings.getRestaurantPaymentSettings,
    paymentSettingsQueryArgs
  )
  const effectivePaymentSettings = restaurantPaymentSettings ?? queriedPaymentSettings?.restaurant ?? null
  const skipDelivered = effectivePaymentSettings?.skip_delivered_step ?? true
  const canCustomerOrder = effectivePaymentSettings?.can_order ?? false
  const tableSessionBillMode =
    effectivePaymentSettings?.table_session_bill_mode ?? "separate_orders"

  const restaurantId = rawSessionData?.restaurant_id ? String(rawSessionData.restaurant_id) : ""
  const shouldLoadMoveTargets = moveSessionDialogOpen || moveOrderDialog.open
  const hasPrefetchedMoveData =
    prefetchedTables !== undefined &&
    prefetchedActiveSessions !== undefined &&
    (prefetchedTables.length > 0 || prefetchedActiveSessions.length > 0)
  const moveTargetRestaurantId =
    shouldLoadMoveTargets && !hasPrefetchedMoveData ? restaurantId : ""
  const { tables: queriedTables } = useTablesConvex(moveTargetRestaurantId)
  const { sessions: queriedActiveSessions } = useAllActiveSessionsConvex(moveTargetRestaurantId)
  const tables = hasPrefetchedMoveData ? prefetchedTables : queriedTables
  const activeSessions = hasPrefetchedMoveData
    ? prefetchedActiveSessions
    : queriedActiveSessions

  // Fetch unpaid items to detect when all items are paid.
  // Use the actual session ID from data (handles linked table redirect to primary session).
  const {
    itemCount: unpaidItemCount,
    totalUnpaid: sessionTotalUnpaid,
    orders: unpaidOrderGroups,
    isLoading: isUnpaidItemsLoading,
  } = useUnpaidSessionItems(rawSessionData?._id ?? sessionId)

  // Cast to our local type for TypeScript compatibility
  const sessionData = rawSessionData as SessionData | null

  // Convex mutations
  const updateOrderMutation = useUpdateOrderConvex()
  const closeSessionConvex = useCloseSessionConvex()
  const applySessionDiscount = useApplySessionDiscountConvex()
  const removeOrderItemMutation = useRemoveOrderItemConvex()
  const removeStructuredMenuMutation = useRemoveStructuredMenuConvex()
  const moveSessionMutation = useMoveSessionToTableConvex()
  const moveOrderMutation = useMoveOrderToTableConvex()
  const updateSessionExpectedGuests = useUpdateSessionExpectedGuestsConvex()
  const { role } = useUserRole()
  const canDeleteOrderParts =
    role === "restaurant_owner" || role === "admin" || role === "manager"

  const handlePaymentComplete = useCallback(() => {
    setPaymentJustCompleted(true)
  }, [])

  // After payment completes, check if all unpaid items are now 0
  // Uses unpaidItemCount from useUnpaidSessionItems (called unconditionally above)
  const hasOrders = (rawSessionData?.orders?.length ?? 0) > 0

  const handleCloseSessionAfterPayment = useCallback(async () => {
    if (!rawSessionData) return
    setCloseSessionAfterPaymentOpen(false)
    setIsClosing(true)
    try {
      await closeSessionConvex.mutateAsync({
        sessionId: rawSessionData._id,
        reason: "payment_completed",
      })
      onClose()
    } catch (error) {
      const message = getErrorMessage(error)
      toast.error(msg("Error: {message}", { message }))
      setIsClosing(false)
    }
  }, [rawSessionData, closeSessionConvex, onClose])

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

  const getStatusLabel = (status: string) => {
    switch (status) {
      case "pending": return tp("statuses.pending")
      case "accepted": return tp("statuses.accepted")
      case "preparing": return tp("statuses.preparing")
      case "ready": return tp("statuses.ready")
      case "delivered": return tp("statuses.delivered")
      case "completed": return tp("statuses.completed")
      case "cancelled": return tp("statuses.cancelled")
      default: return status
    }
  }

  const getStatusBadgeClass = (status: string) => {
    switch (status) {
      case "pending":
        return "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300"
      case "accepted":
        return "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300"
      case "preparing":
        return "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
      case "ready":
        return "bg-teal-100 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300"
      case "delivered":
        return "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300"
      case "completed":
        return "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300"
      case "cancelled":
        return "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300"
      default:
        return "bg-gray-100 text-gray-700 dark:bg-[var(--color-muted)] dark:text-foreground"
    }
  }

  const getStatusButtonConfig = (order: { id: string; status: string; paymentStatus: string; stripePaymentIntentId?: string | null }) => {
    const status = order.status || "pending"
    const remainingDueForOrder = unpaidAmountByOrderId.get(order.id)
    const isPaid =
      order.paymentStatus === "paid" ||
      (!isUnpaidItemsLoading && (remainingDueForOrder ?? 0) <= 0)
    const hasPaymentIntent = !!order.stripePaymentIntentId
    const sourceOrder = orders.find((entry) => String(entry._id) === order.id)
    const isInternalConsumptionSettlement =
      !!sourceOrder?.order_items?.some((item) =>
        (item.internal_consumption_quantity ?? 0) > 0 ||
        isInternalConsumptionBatchId(item.partial_payment_id)
      )

    // Completed orders - show status only
    if (status === "completed") {
      return {
        label: tp("statuses.completed"),
        paymentStatus: null as string | null,
        onClick: () => {},
        className: "bg-gray-100 text-gray-700 border-2 border-gray-200",
        variant: "outline" as const,
      }
    }

    // Cancelled orders - show status only
    if (status === "cancelled") {
      return {
        label: tp("statuses.cancelled"),
        paymentStatus: null as string | null,
        onClick: () => {},
        className: "bg-red-100 text-red-700 border-2 border-red-200",
        variant: "outline" as const,
      }
    }

    // Pending orders - accept (with payment status indicator)
    if (status === "pending") {
      const paymentStatusValue = isPaid ? "paid" : hasPaymentIntent ? "pending" : "none"
      return {
        label: tp("statusActions.accept"),
        paymentStatusLabel: isPaid
          ? isInternalConsumptionSettlement
            ? tp("common.internalConsumption")
            : tp("statusActions.paid")
          : hasPaymentIntent
            ? tp("statusActions.paymentPending")
            : null,
        paymentStatus: paymentStatusValue,
        onClick: () => {
          handleStatusChange(order.id, "accepted")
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

    // Accepted orders - start preparing
    if (status === "accepted") {
      return {
        label: tp("statusActions.prepare"),
        paymentStatus: null as string | null,
        onClick: () => handleStatusChange(order.id, "preparing"),
        className: "bg-blue-600 hover:bg-blue-700 text-white",
        variant: "default" as const,
      }
    }

    // Preparing orders - mark as completed directly (skipping ready)
    if (status === "preparing") {
      return {
        label: tp("statusActions.markReady"),
        paymentStatus: null as string | null,
        onClick: () => handleStatusChange(order.id, "completed"),
        className: "bg-teal-700 hover:bg-teal-800 text-white",
        variant: "default" as const,
      }
    }

    // Ready orders - skip delivered or go to delivered based on setting
    if (status === "ready") {
      if (skipDelivered) {
        // Skip delivered: if paid → complete, if not paid → process payment
        if (isPaid) {
          return {
            label: tp("statusActions.complete"),
            paymentStatus: null as string | null,
            onClick: () => handleStatusChange(order.id, "completed"),
            className: "bg-success hover:bg-success/90 text-white",
            variant: "default" as const,
          }
        }
        return {
          label: tp("statusActions.processPayment"),
          paymentStatus: null as string | null,
          onClick: () => {
            onOrderClick?.(order.id, true)
          },
          className: "bg-success hover:bg-success/90 text-white",
          variant: "default" as const,
        }
      }

      return {
        label: tp("statusActions.deliver"),
        paymentStatus: null as string | null,
        onClick: () => handleStatusChange(order.id, "delivered"),
        className: "bg-tasteo-gray hover:bg-tasteo-gray/90 text-white",
        variant: "default" as const,
      }
    }

    // Delivered orders
    if (status === "delivered") {
      // If paid, can complete
      if (isPaid) {
        return {
          label: tp("statusActions.complete"),
          paymentStatus: null as string | null,
          onClick: () => handleStatusChange(order.id, "completed"),
          className: "bg-success hover:bg-success/90 text-white",
          variant: "default" as const,
        }
      }
      // If not paid, need to process payment
      return {
        label: tp("statusActions.processPayment"),
        paymentStatus: null as string | null,
        onClick: () => {
          onOrderClick?.(order.id, true)
        },
        className: "bg-success hover:bg-success/90 text-white",
        variant: "default" as const,
      }
    }

    // For any other status that's not paid, show payment option
    if (!isPaid) {
      return {
        label: tp("statusActions.markPaid"),
        paymentStatus: null as string | null,
        onClick: () => {
          onOrderClick?.(order.id, true)
        },
        className: "bg-tasteo-gray hover:bg-tasteo-gray/90 text-white",
        variant: "default" as const,
      }
    }

    // Default fallback - show status label
    return {
      label: getStatusLabel(status),
      paymentStatus: null as string | null,
      onClick: () => {},
      className: "bg-gray-100 text-gray-700 border-2 border-gray-200",
      variant: "outline" as const,
    }
  }

  // SessionData has session fields spread at the top level (not nested)
  // Extract table, members, orders safely so hook order stays stable across renders
  // Filter out cancelled orders - they should not appear, same as paid orders in table views
  const table = sessionData?.table
  const members = sessionData?.members ?? []
  const allOrders = sessionData?.orders ?? []
  const orders = allOrders
    .filter(o => o.status !== "cancelled")
    .sort((a, b) => b.created_at - a.created_at)
  // Session fields are accessed directly on sessionData

  // Extract QR token safely - check table object
  // The backend returns qr_token_uuid in the table object
  const qrTokenUuid = table?.qr_token_uuid || undefined

  // Calculate stats - use snake_case fields from Convex
  const activeMemberCount = members.filter(m => m.is_active).length
  const totalAmount = orders.reduce((sum, o) => sum + (o.total_amount ?? 0), 0)
  const totalDiscount = orders.reduce((sum, o) => sum + (o.discount_amount ?? 0), 0)
  const unpaidAmount = Math.max(0, sessionTotalUnpaid)
  const unpaidAmountByOrderId = useMemo(() => {
    const map = new Map<string, number>()
    for (const group of unpaidOrderGroups) {
      map.set(String(group.orderId), Math.max(0, group.orderTotalUnpaid ?? 0))
    }
    return map
  }, [unpaidOrderGroups])
  const unpaidOrders = useMemo(() => {
    if (isUnpaidItemsLoading) {
      return orders.filter((order) => order.payment_status !== "paid")
    }
    return orders.filter((order) => (unpaidAmountByOrderId.get(String(order._id)) ?? 0) > 0)
  }, [isUnpaidItemsLoading, orders, unpaidAmountByOrderId])

  useEffect(() => {
    if (paymentJustCompleted && unpaidItemCount === 0 && unpaidAmount <= 0 && hasOrders) {
      setPaymentJustCompleted(false)
      if (!canCustomerOrder) {
        void handleCloseSessionAfterPayment()
        return
      }
      setCloseSessionAfterPaymentOpen(true)
    } else if (paymentJustCompleted) {
      setPaymentJustCompleted(false)
    }
  }, [
    paymentJustCompleted,
    unpaidItemCount,
    unpaidAmount,
    hasOrders,
    canCustomerOrder,
    handleCloseSessionAfterPayment,
  ])

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    )
  }

  if (!sessionData) {
    return (
      <div className="flex items-center justify-center min-h-[400px] bg-white dark:bg-[var(--color-background)]">
        <div className="text-center">
          <p className="text-gray-600 dark:text-muted-foreground">{tp("session.notFound")}</p>
          <Button
            variant="outline"
            onClick={onClose}
            className="mt-4"
          >
            {tp("session.backToRegister")}
          </Button>
        </div>
      </div>
    )
  }

  const isCombinedBillMode = tableSessionBillMode === "combined_bill"
  const combinedLineItems = orders.flatMap((order) => {
    const orderCode = order.order_number ?? order.code ?? "—"
    return groupMenuLines(order.order_items || []).map((item) => ({
      ...item,
      sourceOrderId: String(order._id),
      sourceOrderCode: orderCode,
      sourceOrderStatus: order.status || "pending",
      sourceOrderPaymentStatus: order.payment_status || "pending",
      sourceOrderStripePaymentIntentId: order.stripe_payment_intent_id,
    }))
  })

  const occupiedByOtherActiveSession = new Set(
    activeSessions
      .filter((session) => session._id !== sessionData._id)
      .map((session) => session.table?._id)
      .filter(Boolean)
  )

  const availableTablesForSessionMove = tables.filter((candidate) => {
    if (candidate._id === table?._id) return false
    return !occupiedByOtherActiveSession.has(candidate._id)
  })

  const availableTablesForOrderMove = tables.filter(
    (candidate) => candidate._id !== table?._id
  )

  // formatCurrency imported from lib/utils/currency - expects cents, returns formatted string

  const handleMarkAllPaid = () => {
    if (unpaidAmount === 0) return
    setUnifiedPaymentMode("all")
    setUnifiedPaymentOpen(true)
  }

  const handleCloseSession = () => {
    setCloseDialogOpen(true)
  }

  const confirmCloseSession = async () => {
    if (!sessionData) return
    setCloseDialogOpen(false)
    setIsClosing(true)
    try {
      await closeSessionConvex.mutateAsync({
        sessionId: sessionData._id,
        reason: "staff_closed",
        // The confirm dialog warned that unpaid orders will be cancelled;
        // without this the server rejects closes that would orphan them.
        cancelUnpaidOrders: unpaidAmount > 0,
      })
      onClose()
    } catch (error) {
      const message = getErrorMessage(error)
      toast.error(msg("Error: {message}", { message }))
      setIsClosing(false)
    }
  }

  const handlePrintCuenta = () => {
    setPrintCuentaModalOpen(true)
  }

  const handleMoveSession = async () => {
    if (!moveSessionTableId) return
    setIsMovingSession(true)
    try {
      await moveSessionMutation.mutateAsync({
        sessionId: sessionData._id,
        targetTableId: moveSessionTableId,
      })
      setMoveSessionDialogOpen(false)
      setMoveSessionTableId("")
    } catch {
      // Toast handled by hook
    } finally {
      setIsMovingSession(false)
    }
  }

  const handleMoveOrder = async () => {
    if (!moveOrderDialog.orderId || !moveOrderDialog.targetTableId) return
    setIsMovingOrder(true)
    try {
      await moveOrderMutation.mutateAsync({
        orderId: moveOrderDialog.orderId,
        targetTableId: moveOrderDialog.targetTableId,
      })
      setMoveOrderDialog({ open: false, orderId: "", targetTableId: "" })
    } catch {
      // Toast handled by hook
    } finally {
      setIsMovingOrder(false)
    }
  }

  const handleRemoveSessionItem = async (item: SessionOrderItem) => {
    if (!canDeleteOrderParts || isRemovingLine) return
    setIsRemovingLine(true)
    try {
      if (item.isStructuredMenu && item.structuredMenuId) {
        await removeStructuredMenuMutation.mutateAsync({ id: item.structuredMenuId })
      } else {
        await removeOrderItemMutation.mutateAsync({ id: item.id })
      }
    } catch {
      // Hook handles toast errors
    } finally {
      setIsRemovingLine(false)
    }
  }

  const handleNewSale = () => {
    if (isStartingNewSale) return
    setIsStartingNewSale(true)
    onNewSale?.(
      sessionData.table_id ? String(sessionData.table_id) : undefined,
      sessionData._id ? String(sessionData._id) : undefined,
      sessionData.expected_guests
    )
    onClose()
  }

  const handleOrderDetailClick = (orderId: string) => {
    onOrderClick?.(orderId)
  }

  const handleExpectedGuestsSelect = async (guests: number) => {
    if (!sessionData) return

    const normalizedGuests = guests > 0 ? guests : undefined
    if (sessionData.expected_guests === normalizedGuests) {
      setGuestModalOpen(false)
      return
    }

    setGuestModalOpen(false)
    setIsUpdatingExpectedGuests(true)
    try {
      await updateSessionExpectedGuests.mutate({
        sessionId: String(sessionData._id),
        expectedGuests: normalizedGuests,
      })
    } catch {
      // Error toast handled by hook
    } finally {
      setIsUpdatingExpectedGuests(false)
    }
  }


  return renderSessionDetail({
    locale,
    activeMemberCount,
    applySessionDiscount,
    availableTablesForOrderMove,
    availableTablesForSessionMove,
    canDeleteOrderParts,
    closeDialogOpen,
    closeSessionAfterPaymentOpen,
    combinedLineItems,
    confirmCloseSession,
    getStatusBadgeClass,
    getStatusButtonConfig,
    getStatusLabel,
    guestModalOpen,
    handleExpectedGuestsSelect,
    handleCloseSession,
    handleCloseSessionAfterPayment,
    handleMarkAllPaid,
    handleMoveOrder,
    handleMoveSession,
    handleNewSale,
    handleOrderDetailClick,
    handlePaymentComplete,
    handlePrintCuenta,
    handleRemoveSessionItem,
    isApplyingSessionDiscount,
    isClosing,
    isCombinedBillMode,
    isMovingOrder,
    isMovingSession,
    isUpdatingExpectedGuests,
    isRemovingLine,
    isStartingNewSale,
    isUpdating,
    joinTablesOpen,
    members,
    moveOrderDialog,
    moveSessionDialogOpen,
    moveSessionTableId,
    onClose,
    orders,
    printCuentaModalOpen,
    qrModalOpen,
    qrTokenUuid,
    restaurantId,
    restaurantName,
    separateTableDialog,
    sessionData,
    sessionDiscountDialogOpen,
    sessionId,
    setCloseDialogOpen,
    setCloseSessionAfterPaymentOpen,
    setGuestModalOpen,
    setIsApplyingSessionDiscount,
    setJoinTablesOpen,
    setMoveOrderDialog,
    setMoveSessionDialogOpen,
    setMoveSessionTableId,
    setPrintCuentaModalOpen,
    setQrModalOpen,
    setSeparateTableDialog,
    setSessionDiscountDialogOpen,
    setUnifiedPaymentOpen,
    table,
    tableSessionBillMode,
    taxRate,
    tp,
    totalAmount,
    totalDiscount,
    unifiedPaymentMode,
    unifiedPaymentOpen,
    unpaidAmount,
    unpaidAmountByOrderId,
    unpaidOrders,
  })
}

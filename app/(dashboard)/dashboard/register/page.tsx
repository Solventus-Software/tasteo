"use client"

import { useState, useMemo, useEffect, useCallback, useRef } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { AlertTriangle } from "lucide-react"
import type { CartItem, ViewState } from "@/components/register/types"
import type { RegisterOrderLines } from "@/components/register/cart-order"
import type { Category } from "@/components/pos/types"
import { Doc } from "@/convex/_generated/dataModel"
import { useTranslations } from "next-intl"
import { useRegisterGridSnapshotConvex } from "@/lib/hooks/use-tables"
import {
  useCloseEmptySessionIfNoOrdersConvex,
  useCreateStaffSessionConvex,
} from "@/lib/hooks/use-session"
import { useRestaurantPaymentSettingsConvex } from "@/lib/hooks/use-restaurant-settings"
import { useRegisterUIStore } from "@/lib/store/register-ui-store"
import { useCurrentShift } from "@/lib/hooks/use-register-shifts"
import { OpenShiftForm } from "@/components/register-closings"
import { RegisterTableGridController } from "./register-table-grid-controller"
import { RegisterOrderFlowController } from "./register-order-flow-controller"
import { ConvexDiagnosticsPanel } from "@/components/observability/convex-diagnostics-panel"
import { useTrackUIStateDiagnostics } from "@/lib/diagnostics/convex-query-diagnostics"

type MenuItem = Doc<"items"> & {
  option_groups?: (Doc<"item_option_groups"> & {
    options?: Doc<"item_options">[]
  })[]
}

type ItemOptionGroupWithOptions = Doc<"item_option_groups"> & {
  options?: Doc<"item_options">[]
}

export default function RegisterPage() {
  const { selectedRestaurant } = useRestaurantStore()
  const t = useTranslations()
  const router = useRouter()
  const searchParams = useSearchParams()
  const newSaleParam = searchParams.get("newSale")
  const tableIdFromQueryParam = searchParams.get("tableId")
  const orderIdFromQueryParam = searchParams.get("orderId")

  const [activeTab, setActiveTab] = useState("tables")
  const [viewState, setViewState] = useState<ViewState>("tables")

  const [selectedTableId, setSelectedTableId] = useState<string | null>(null)
  const [selectedTableNumber, setSelectedTableNumber] = useState<string | null>(null)
  const [numberOfGuests, setNumberOfGuests] = useState<number | null>(null)

  const [guestModalOpen, setGuestModalOpen] = useState(false)
  const [sessionModalOpen, setSessionModalOpen] = useState(false)
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null)
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null)

  const [newSaleCart, setNewSaleCart] = useState<CartItem[]>([])
  const [tableCart, setTableCart] = useState<CartItem[]>([])
  const cart = activeTab === "new-sale" ? newSaleCart : tableCart
  const setCart = activeTab === "new-sale" ? setNewSaleCart : setTableCart

  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [selectedParentCategory, setSelectedParentCategory] = useState<Category | null>(null)
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null)
  const [, setOptimisticOptionGroups] = useState<ItemOptionGroupWithOptions[]>([])
  const [isOptionGroupsLoading] = useState(false)

  const [itemQuantity, setItemQuantity] = useState(1)
  const [itemNotes, setItemNotes] = useState("")
  const [itemSelectedOptions, setItemSelectedOptions] = useState<{ [optionGroupId: string]: string[] }>({})

  const [searchQuery, setSearchQuery] = useState("")
  const [ordersTabSearchQuery, setOrdersTabSearchQuery] = useState("")

  const [customerName, setCustomerName] = useState("")
  const [customerPhone, setCustomerPhone] = useState("")
  const [orderType, setOrderType] = useState<"dine_in" | "takeaway">("dine_in")

  const [pedidoPanelOpen, setPedidoPanelOpen] = useState(false)
  const [isFromSessionModal, setIsFromSessionModal] = useState(false)
  const [editingCartIndex, setEditingCartIndex] = useState<number | null>(null)

  const [orderModalOpen, setOrderModalOpen] = useState(false)
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)
  const [openPaymentOnMount, setOpenPaymentOnMount] = useState(false)

  const [newSalePaymentOpen, setNewSalePaymentOpen] = useState(false)
  const [newSalePaymentMethod, setNewSalePaymentMethod] = useState<"cash" | "card">("card")
  const [newSaleCashCents, setNewSaleCashCents] = useState(0)
  const [isProcessingNewSalePayment, setIsProcessingNewSalePayment] = useState(false)
  const [pendingNewSaleOrderItems, setPendingNewSaleOrderItems] = useState<RegisterOrderLines | null>(null)
  const [pendingNewSaleTotal, setPendingNewSaleTotal] = useState(0)

  const [stockWarningOpen, setStockWarningOpen] = useState(false)
  const [pendingAddToCart, setPendingAddToCart] = useState<(() => void) | null>(null)
  const [stockWarningShortages, setStockWarningShortages] = useState<Array<{
    ingredientId: string
    ingredientName: string
    required: number
    available: number
    shortage: number
    unit: string
  }>>([])
  const [stockWarningItemName, setStockWarningItemName] = useState("")

  const [isWildcardQuickDialogOpen, setIsWildcardQuickDialogOpen] = useState(false)
  const [wildcardQuickName, setWildcardQuickName] = useState("")
  const [wildcardQuickPrice, setWildcardQuickPrice] = useState("")
  const [wildcardQuickQuantity, setWildcardQuickQuantity] = useState(1)
  const [wildcardQuickZoneId, setWildcardQuickZoneId] = useState<string | undefined>(undefined)

  const [isAutoSending, setIsAutoSending] = useState(false)
  const [isCreatingOrder, setIsCreatingOrder] = useState(false)
  const [, setIsCreatingSession] = useState(false)

  const skipNextSessionModalAutoCloseRef = useRef(false)
  const isFullscreen = useRegisterUIStore((s) => s.isFullscreen)
  const toggleFullscreen = useRegisterUIStore((s) => s.toggleFullscreen)

  const shouldSubscribeTableGridData = activeTab === "tables" && viewState === "tables"
  const tableGridRestaurantId = shouldSubscribeTableGridData ? (selectedRestaurant?._id || "") : ""
  const registerGridQueryOptions = useMemo(
    () => ({
      excludeCompletedPaid: true,
      excludeCancelled: true,
      limit: 100,
    }),
    []
  )

  const {
    tables,
    tableStats,
    sessions: activeSessionsList,
    sections,
  } = useRegisterGridSnapshotConvex(
    tableGridRestaurantId,
    registerGridQueryOptions
  )
  const activeSessions = useMemo(() => ({ sessions: activeSessionsList }), [activeSessionsList])

  const { restaurant: paymentSettings } = useRestaurantPaymentSettingsConvex(selectedRestaurant?._id || "")
  const canCustomerOrder = paymentSettings?.can_order ?? false
  const autoSendWithoutConfirmation = paymentSettings?.auto_send_orders_without_confirmation ?? false

  const createStaffSessionMutation = useCreateStaffSessionConvex()
  const closeEmptySessionIfNoOrders = useCloseEmptySessionIfNoOrdersConvex()

  const { shift: currentShift, isLoading: shiftLoading } = useCurrentShift(selectedRestaurant?._id || "")

  const isTableGridMode = activeTab === "tables" && viewState === "tables"
  const registerDiagnosticsState = {
    mode: {
      activeTab,
      viewState,
      controller: isTableGridMode ? "table-grid" : "order-flow",
      shouldSubscribeTableGridData,
      tableGridRestaurantId,
      isFromSessionModal,
    },
    counts: {
      tables: tables.length,
      sections: sections.length,
      activeSessions: activeSessionsList.length,
      cartItems: cart.length,
      tableCartItems: tableCart.length,
      newSaleCartItems: newSaleCart.length,
      stockWarningShortages: stockWarningShortages.length,
      pendingNewSaleItems:
        (pendingNewSaleOrderItems?.items.length ?? 0) +
        (pendingNewSaleOrderItems?.structuredMenus.length ?? 0),
    },
    selection: {
      selectedTableId,
      selectedTableNumber,
      selectedSessionId,
      activeSessionId,
      selectedOrderId,
      selectedCategory,
      selectedParentCategoryId: selectedParentCategory?._id ?? null,
      selectedItemId: selectedItem?._id ?? null,
      numberOfGuests,
      editingCartIndex,
      tableIdFromQueryParam,
      orderIdFromQueryParam,
      newSaleParam,
    },
    search: {
      searchQuery,
      ordersTabSearchQuery,
    },
    customer: {
      customerNameLength: customerName.length,
      customerPhoneLength: customerPhone.length,
      orderType,
    },
    payments: {
      canCustomerOrder,
      autoSendWithoutConfirmation,
      openPaymentOnMount,
      newSalePaymentOpen,
      newSalePaymentMethod,
      newSaleCashCents,
      pendingNewSaleTotal,
      isProcessingNewSalePayment,
    },
    wildcard: {
      isWildcardQuickDialogOpen,
      wildcardQuickNameLength: wildcardQuickName.length,
      wildcardQuickPrice,
      wildcardQuickQuantity,
      wildcardQuickZoneId: wildcardQuickZoneId ?? null,
    },
    flags: {
      guestModalOpen,
      sessionModalOpen,
      orderModalOpen,
      stockWarningOpen,
      pedidoPanelOpen,
      isAutoSending,
      isCreatingOrder,
      isOptionGroupsLoading,
      isFullscreen,
      shiftLoading,
      hasCurrentShift: !!currentShift,
      hasPaymentSettings: !!paymentSettings,
      hasPendingAddToCart: !!pendingAddToCart,
    },
  }
  useTrackUIStateDiagnostics("register", registerDiagnosticsState)

  const tablesRef = useRef(tables)
  tablesRef.current = tables
  const selectedTableIdRef = useRef(selectedTableId)
  selectedTableIdRef.current = selectedTableId

  const maybeCloseEmptySession = useCallback(
    async (sessionId?: string | null) => {
      if (!sessionId || canCustomerOrder || isCreatingOrder || isAutoSending) return
      try {
        await closeEmptySessionIfNoOrders.mutateAsync({ sessionId })
      } catch (error) {
        console.error("Failed to auto-close empty session:", error)
      }
    },
    [canCustomerOrder, closeEmptySessionIfNoOrders, isAutoSending, isCreatingOrder]
  )

  const handleTableClick = useCallback((tableId: string, tableNumber: string) => {
    setSelectedTableId(tableId)
    setSelectedTableNumber(tableNumber)
    const session = activeSessions?.sessions?.find((s) => s.table?._id === tableId)

    if (session) {
      setSelectedSessionId(session._id)
      setSessionModalOpen(true)
      return
    }

    const table = tables.find((t: { _id: string }) => t._id === tableId)
    setNumberOfGuests(table?.capacity || null)
    setGuestModalOpen(true)
  }, [activeSessions, tables])

  const handleGuestSelect = useCallback(async (guests: number) => {
    setNumberOfGuests(guests)
    if (selectedTableId && selectedRestaurant?._id) {
      setIsCreatingSession(true)
      try {
        const result = await createStaffSessionMutation.mutateAsync({
          tableId: selectedTableId,
          customerName: undefined,
          expectedGuests: guests || undefined,
        })
        setSelectedSessionId(result.sessionId)
        setSessionModalOpen(true)
        setGuestModalOpen(false)
      } catch (error) {
        console.error("Failed to create session:", error)
        setGuestModalOpen(false)
      } finally {
        setIsCreatingSession(false)
      }
    } else {
      setGuestModalOpen(false)
    }
  }, [createStaffSessionMutation, selectedRestaurant?._id, selectedTableId])

  useEffect(() => {
    if (newSaleParam === "true") {
      const targetTableId = tableIdFromQueryParam || selectedTableIdRef.current
      const table = tablesRef.current.find((t: { _id: string }) => t._id === targetTableId)

      if (table) {
        setSelectedTableId(table._id)
        setSelectedTableNumber(table.table_number.toString())
        setViewState("categories")
        router.replace("/dashboard/register", { scroll: false })
      }
    }

    if (orderIdFromQueryParam && !orderModalOpen) {
      setSelectedOrderId(orderIdFromQueryParam)
      setOrderModalOpen(true)
      router.replace("/dashboard/register", { scroll: false })
    }
  }, [newSaleParam, orderIdFromQueryParam, orderModalOpen, router, tableIdFromQueryParam])

  useEffect(() => {
    if (activeTab === "new-sale") {
      setViewState("categories")
      setSelectedTableId(null)
      setSelectedTableNumber(null)
      setNumberOfGuests(null)
      setSelectedCategory(null)
      setSelectedParentCategory(null)
      setSearchQuery("")
      setActiveSessionId(null)
      setIsFromSessionModal(false)
    } else if (activeTab === "tables") {
      setViewState("tables")
      setSelectedTableId(null)
      setSelectedTableNumber(null)
      setNumberOfGuests(null)
      setSelectedCategory(null)
      setSelectedParentCategory(null)
      setSearchQuery("")
      setActiveSessionId(null)
      setIsFromSessionModal(false)
      setTableCart([])
    }
  }, [activeTab])

  if (!selectedRestaurant) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <AlertTriangle className="h-12 w-12 text-yellow-500 mx-auto mb-4" />
          <h2 className="text-xl font-semibold mb-2">{t("register.noRestaurant.title")}</h2>
          <p className="text-gray-600">{t("register.noRestaurant.description")}</p>
        </div>
      </div>
    )
  }

  if (shiftLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="space-y-3 w-64">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-6 bg-muted rounded animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  if (!currentShift) {
    return (
      <div className="flex items-center justify-center min-h-screen px-4">
        <OpenShiftForm restaurantId={selectedRestaurant._id} />
      </div>
    )
  }

  const controllerProps = {
    activeSessionId,
    activeSessions,
    activeTab,
    autoSendWithoutConfirmation,
    cart,
    customerName,
    customerPhone,
    editingCartIndex,
    guestModalOpen,
    handleGuestSelect,
    handleTableClick,
    isAutoSending,
    isCreatingOrder,
    isFromSessionModal,
    isFullscreen,
    isOptionGroupsLoading,
    isProcessingNewSalePayment,
    isWildcardQuickDialogOpen,
    itemNotes,
    itemQuantity,
    itemSelectedOptions,
    tableStats,
    maybeCloseEmptySession,
    newSaleCart,
    newSaleCashCents,
    newSalePaymentMethod,
    newSalePaymentOpen,
    numberOfGuests,
    openPaymentOnMount,
    orderModalOpen,
    orderType,
    ordersTabSearchQuery,
    pedidoPanelOpen,
    pendingAddToCart,
    pendingNewSaleOrderItems,
    pendingNewSaleTotal,
    searchQuery,
    sections,
    selectedCategory,
    selectedItem,
    selectedOrderId,
    selectedParentCategory,
    selectedRestaurant,
    selectedSessionId,
    selectedTableId,
    selectedTableNumber,
    registerPaymentSettings: paymentSettings,
    sessionModalOpen,
    setActiveSessionId,
    setActiveTab,
    setCart,
    setCustomerName,
    setCustomerPhone,
    setEditingCartIndex,
    setGuestModalOpen,
    setIsAutoSending,
    setIsCreatingOrder,
    setIsFromSessionModal,
    setIsProcessingNewSalePayment,
    setIsWildcardQuickDialogOpen,
    setItemNotes,
    setItemQuantity,
    setItemSelectedOptions,
    setNewSaleCart,
    setNewSaleCashCents,
    setNewSalePaymentMethod,
    setNewSalePaymentOpen,
    setNumberOfGuests,
    setOpenPaymentOnMount,
    setOptimisticOptionGroups,
    setOrderModalOpen,
    setOrderType,
    setOrdersTabSearchQuery,
    setPedidoPanelOpen,
    setPendingAddToCart,
    setPendingNewSaleOrderItems,
    setPendingNewSaleTotal,
    setSearchQuery,
    setSelectedCategory,
    setSelectedItem,
    setSelectedOrderId,
    setSelectedParentCategory,
    setSelectedSessionId,
    setSelectedTableId,
    setSelectedTableNumber,
    setSessionModalOpen,
    setStockWarningItemName,
    setStockWarningOpen,
    setStockWarningShortages,
    setTableCart,
    setViewState,
    setWildcardQuickName,
    setWildcardQuickPrice,
    setWildcardQuickQuantity,
    setWildcardQuickZoneId,
    skipNextSessionModalAutoCloseRef,
    stockWarningItemName,
    stockWarningOpen,
    stockWarningShortages,
    t,
    tableCart,
    tables,
    toggleFullscreen,
    viewState,
    wildcardQuickName,
    wildcardQuickPrice,
    wildcardQuickQuantity,
    wildcardQuickZoneId,
  }

  if (isTableGridMode) {
    return (
      <>
        <RegisterTableGridController {...controllerProps} />
        <ConvexDiagnosticsPanel scope="register" />
      </>
    )
  }

  return (
    <>
      <RegisterOrderFlowController {...controllerProps} />
      <ConvexDiagnosticsPanel scope="register" />
    </>
  )
}

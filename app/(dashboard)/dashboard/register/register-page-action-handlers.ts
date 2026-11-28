"use client"

/* eslint-disable @typescript-eslint/no-explicit-any */

import { optionPrice } from "@/lib/utils/option-price"
import { msg } from "@/lib/i18n/msg"
import { useCallback, useRef, type Dispatch, type SetStateAction } from "react"
import { Doc, Id } from "@/convex/_generated/dataModel"
import type { RegisterItemConfigDraft } from "@/components/register/item-config-view"
import { buildOrderLines, type RegisterOrderLines } from "@/components/register/cart-order"
import type { CartItem, ViewState } from "@/components/register/types"
import type { MenuItem } from "@/components/menu/types"
import type { Category } from "@/components/pos/types"
import { toast } from "sonner"

type ItemOptionGroupWithOptions = Doc<"item_option_groups"> & {
  options?: Doc<"item_options">[]
}

type StockShortage = {
  ingredientId: string
  ingredientName: string
  required: number
  available: number
  shortage: number
  unit: string
}

interface RegisterPageActionHandlersContext {
  cart: CartItem[]
  tableCart: CartItem[]
  newSaleCart: CartItem[]
  selectedItem: MenuItem | null
  optionGroups: ItemOptionGroupWithOptions[]
  selectedCategory: string | null
  selectedRestaurant: { _id: Id<"restaurants"> } | null
  wildcardItem: MenuItem | null
  editingCartIndex: number | null
  activeTab: string
  activeSessionId: string | null
  selectedSessionId: string | null
  selectedTableId: string | null
  selectedTableNumber: string | null
  numberOfGuests: number | null
  viewState: ViewState
  customerName: string
  customerPhone: string
  orderType: "dine_in" | "takeaway"
  total: number
  sessionModalOpen: boolean
  autoSendWithoutConfirmation: boolean
  isAutoSending: boolean
  isCreatingOrder: boolean
  isFromSessionModal: boolean
  pedidoPanelOpen: boolean
  searchQuery: string
  selectedParentCategory: Category | null
  pendingAddToCart: (() => void) | null
  pendingNewSaleOrderItems: RegisterOrderLines | null
  pendingNewSaleTotal: number
  newSalePaymentMethod: "cash" | "card"
  newSaleCashCents: number
  wildcardQuickName: string
  wildcardQuickPrice: string
  wildcardQuickQuantity: number
  wildcardQuickZoneId?: string
  ensureWildcardItem: {
    mutateAsync: (input: { restaurantId: Id<"restaurants"> }) => Promise<string | Id<"items">>
  }
  createOrderMutation: {
    mutateAsync: (input: any) => Promise<any>
  }
  quickSaleMutation: {
    mutate: (input: any) => Promise<any>
  }
  validateConfiguredItemStock: (
    draft: RegisterItemConfigDraft
  ) => Promise<{
    hasShortage: boolean
    itemName?: string
    shortages: StockShortage[]
  }>
  maybeCloseEmptySession: (sessionId?: string | null) => Promise<unknown> | unknown
  recordRecentItemsFromCart: (items: CartItem[]) => void
  setCart: Dispatch<SetStateAction<CartItem[]>>
  setTableCart: Dispatch<SetStateAction<CartItem[]>>
  setNewSaleCart: Dispatch<SetStateAction<CartItem[]>>
  setSelectedItem: Dispatch<SetStateAction<MenuItem | null>>
  setItemQuantity: Dispatch<SetStateAction<number>>
  setItemNotes: Dispatch<SetStateAction<string>>
  setItemSelectedOptions: Dispatch<SetStateAction<Record<string, string[]>>>
  setEditingCartIndex: Dispatch<SetStateAction<number | null>>
  setOptimisticOptionGroups: Dispatch<SetStateAction<ItemOptionGroupWithOptions[]>>
  setPendingAddToCart: Dispatch<SetStateAction<(() => void) | null>>
  setStockWarningItemName: Dispatch<SetStateAction<string>>
  setStockWarningShortages: Dispatch<SetStateAction<StockShortage[]>>
  setStockWarningOpen: Dispatch<SetStateAction<boolean>>
  setSelectedCategory: Dispatch<SetStateAction<string | null>>
  setSelectedParentCategory: Dispatch<SetStateAction<Category | null>>
  setSearchQuery: Dispatch<SetStateAction<string>>
  setPedidoPanelOpen: Dispatch<SetStateAction<boolean>>
  setIsFromSessionModal: Dispatch<SetStateAction<boolean>>
  setViewState: Dispatch<SetStateAction<ViewState>>
  setSelectedTableId: Dispatch<SetStateAction<string | null>>
  setSelectedTableNumber: Dispatch<SetStateAction<string | null>>
  setNumberOfGuests: Dispatch<SetStateAction<number | null>>
  setActiveSessionId: Dispatch<SetStateAction<string | null>>
  setSelectedSessionId: Dispatch<SetStateAction<string | null>>
  setSessionModalOpen: Dispatch<SetStateAction<boolean>>
  setIsCreatingOrder: Dispatch<SetStateAction<boolean>>
  setCustomerName: Dispatch<SetStateAction<string>>
  setCustomerPhone: Dispatch<SetStateAction<string>>
  setOrderType: Dispatch<SetStateAction<"dine_in" | "takeaway">>
  setNewSalePaymentMethod: Dispatch<SetStateAction<"cash" | "card">>
  setNewSaleCashCents: Dispatch<SetStateAction<number>>
  setNewSalePaymentOpen: Dispatch<SetStateAction<boolean>>
  setPendingNewSaleOrderItems: Dispatch<SetStateAction<RegisterOrderLines | null>>
  setPendingNewSaleTotal: Dispatch<SetStateAction<number>>
  setIsProcessingNewSalePayment: Dispatch<SetStateAction<boolean>>
  setSelectedOrderId: Dispatch<SetStateAction<string | null>>
  setOpenPaymentOnMount: Dispatch<SetStateAction<boolean>>
  setOrderModalOpen: Dispatch<SetStateAction<boolean>>
  setIsAutoSending: Dispatch<SetStateAction<boolean>>
  setIsWildcardQuickDialogOpen: Dispatch<SetStateAction<boolean>>
  setWildcardQuickName: Dispatch<SetStateAction<string>>
  setWildcardQuickPrice: Dispatch<SetStateAction<string>>
  setWildcardQuickQuantity: Dispatch<SetStateAction<number>>
  setWildcardQuickZoneId: Dispatch<SetStateAction<string | undefined>>
  [key: string]: any
}

export function useRegisterPageActionHandlers(ctx: RegisterPageActionHandlersContext) {
  const {
    activeSessionId,
    activeTab,
    autoSendWithoutConfirmation,
    cart,
    createOrderMutation,
    customerName,
    customerPhone,
    editingCartIndex,
    ensureWildcardItem,
    isAutoSending,
    isCreatingOrder,
    isFromSessionModal,
    maybeCloseEmptySession,
    newSaleCart,
    newSaleCashCents,
    newSalePaymentMethod,
    numberOfGuests,
    optionGroups,
    orderType,
    pedidoPanelOpen,
    pendingAddToCart,
    pendingNewSaleOrderItems,
    quickSaleMutation,
    recordRecentItemsFromCart,
    searchQuery,
    selectedCategory,
    selectedItem,
    selectedParentCategory,
    selectedRestaurant,
    selectedSessionId,
    selectedTableId,
    selectedTableNumber,
    sessionModalOpen,
    setActiveSessionId,
    setCart,
    setCustomerName,
    setCustomerPhone,
    setEditingCartIndex,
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
    tableCart,
    total,
    validateConfiguredItemStock,
    viewState,
    wildcardItem,
    wildcardQuickName,
    wildcardQuickPrice,
    wildcardQuickQuantity,
    wildcardQuickZoneId,
  } = ctx

  // Refs, not state: they change before the next render, so a fast second tap
  // or tab switch cannot start the same request twice.
  const sendInFlightRef = useRef(false)
  const salePaymentInFlightRef = useRef(false)
  const selectedTableIdRef = useRef(selectedTableId)
  selectedTableIdRef.current = selectedTableId

  // Actual add to cart logic (extracted for reuse)
  const performAddToCart = (draft: RegisterItemConfigDraft) => {
    if (!selectedItem) return

    // Calculate unit price including options (captured at time of add)
    let unitPrice = selectedItem.price
    if (draft.selectedOptions) {
      Object.entries(draft.selectedOptions).forEach(([groupId, optionIds]) => {
        const group = optionGroups.find((g: Doc<"item_option_groups"> & { options?: Doc<"item_options">[] }) => g._id === groupId)
        optionIds.forEach((optionId: string) => {
          const option = group?.options?.find((o: Doc<"item_options">) => o._id === optionId)
          if (option) unitPrice += optionPrice(option)
        })
      })
    }

    setCart(prev => {
      const existingIndex = prev.findIndex(
        item => item.menuItem._id === selectedItem._id &&
        JSON.stringify(item.selectedOptions || {}) === JSON.stringify(draft.selectedOptions || {}) &&
        (item.notes || "") === (draft.notes || "")
      )
      if (existingIndex >= 0) {
        const updated = [...prev]
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + draft.quantity
        }
        return updated
      }
      // Store option_groups with the menu item so sidebar can display option names
      const menuItemWithOptions = optionGroups.length > 0
        ? { ...selectedItem, option_groups: optionGroups } as MenuItem
        : selectedItem
      return [...prev, {
        menuItem: menuItemWithOptions,
        quantity: draft.quantity,
        notes: draft.notes,
        selectedOptions: draft.selectedOptions,
        unitPrice,
      }]
    })
    toast.success(msg("{name} añadido al pedido", { name: selectedItem.name }))

    // Reset and go back to previous view
    setSelectedItem(null)
    setItemQuantity(1)
    setItemNotes("")
    setItemSelectedOptions({})
    setEditingCartIndex(null)
    setOptimisticOptionGroups([])
    setViewState(selectedCategory ? "items" : "categories")
  }

  // Update existing cart item (for edit mode)
  const performUpdateCartItem = (draft: RegisterItemConfigDraft) => {
    if (!selectedItem || editingCartIndex === null) return

    // Calculate unit price including options (captured at time of update)
    let unitPrice = selectedItem.price
    if (draft.selectedOptions) {
      Object.entries(draft.selectedOptions).forEach(([groupId, optionIds]) => {
        const group = optionGroups.find((g: Doc<"item_option_groups"> & { options?: Doc<"item_options">[] }) => g._id === groupId)
        optionIds.forEach((optionId: string) => {
          const option = group?.options?.find((o: Doc<"item_options">) => o._id === optionId)
          if (option) unitPrice += optionPrice(option)
        })
      })
    }

    // Store option_groups with the menu item so sidebar can display option names
    const menuItemWithOptions = optionGroups.length > 0
      ? { ...selectedItem, option_groups: optionGroups } as MenuItem
      : selectedItem

    setCart(prev => {
      const updated = [...prev]
      updated[editingCartIndex] = {
        menuItem: menuItemWithOptions,
        quantity: draft.quantity,
        notes: draft.notes,
        selectedOptions: draft.selectedOptions,
        unitPrice,
      }
      return updated
    })

    // Reset and go back to previous view
    setSelectedItem(null)
    setItemQuantity(1)
    setItemNotes("")
    setItemSelectedOptions({})
    setEditingCartIndex(null)
    setOptimisticOptionGroups([])
    setViewState(selectedCategory ? "items" : "categories")
  }

  const handleAddWildcard = async (priceCents: number, quantity: number, name?: string, preparationZoneId?: string) => {
    if (!selectedRestaurant?._id) return

    // Ensure wildcard item exists
    let itemId: string
    if (wildcardItem) {
      itemId = wildcardItem._id
    } else {
      itemId = await ensureWildcardItem.mutateAsync({
        restaurantId: selectedRestaurant._id as Id<"restaurants">,
      })
    }

    const wildcardMenuItem = wildcardItem ?? {
      _id: itemId,
      _creationTime: Date.now(),
      restaurant_id: selectedRestaurant._id,
      category_id: "" as Id<"categories">,
      name: "Artículo Personalizado",
      price: 0,
      sort_order: 0,
      is_available: true,
      is_popular: false,
      is_menu_only: false,
      item_type: "wildcard",
      created_at: Date.now(),
      updated_at: Date.now(),
    }

    // Wildcard items never merge (each has a unique price)
    setCart(prev => [...prev, {
      menuItem: wildcardMenuItem as MenuItem,
      quantity,
      unitPrice: priceCents,
      customPrice: priceCents,
      notes: name,
      preparationZoneId,
    }])
    toast.success(msg("Artículo personalizado añadido"))
  }

  const handleAddToCart = async (draft: RegisterItemConfigDraft) => {
    if (!selectedItem) return

    const stockCheck = await validateConfiguredItemStock(draft)

    // Deferred stock check: only validate when saving
    if (stockCheck.hasShortage) {
      // Store the add action for later execution if user confirms
      setPendingAddToCart(() => () => performAddToCart(draft))
      setStockWarningItemName(stockCheck.itemName || selectedItem?.name || "")
      setStockWarningShortages(stockCheck.shortages)
      setStockWarningOpen(true)
      return
    }

    // No shortage or inventory not enabled, add directly
    performAddToCart(draft)
  }

  const handleUpdateCartItem = async (draft: RegisterItemConfigDraft) => {
    if (!selectedItem || editingCartIndex === null) return

    const stockCheck = await validateConfiguredItemStock(draft)

    // Deferred stock check: only validate when saving
    if (stockCheck.hasShortage) {
      // Store the update action for later execution if user confirms
      setPendingAddToCart(() => () => performUpdateCartItem(draft))
      setStockWarningItemName(stockCheck.itemName || selectedItem?.name || "")
      setStockWarningShortages(stockCheck.shortages)
      setStockWarningOpen(true)
      return
    }

    // No shortage or inventory not enabled, update directly
    performUpdateCartItem(draft)
  }

  const handleStockWarningConfirm = () => {
    // Handle add to cart confirmation
    if (pendingAddToCart) {
      pendingAddToCart()
      setPendingAddToCart(null)
    }
    // Reset warning state
    setStockWarningShortages([])
    setStockWarningItemName("")
  }

  const handleStockWarningCancel = () => {
    setPendingAddToCart(null)
  }

  // Perform the actual cart increment (no validation)
  const performCartIncrement = (index: number, delta: number) => {
    setCart(prev => {
      const updated = [...prev]
      if (!updated[index]) return prev
      const newQuantity = updated[index].quantity + delta
      if (newQuantity <= 0) {
        updated.splice(index, 1)
      } else {
        updated[index] = {
          ...updated[index],
          quantity: newQuantity
        }
      }
      return updated
    })
  }

  const updateQuantity = (index: number, delta: number) => {
    // Local-first quantity updates for instant feedback
    performCartIncrement(index, delta)
  }

  const removeFromCart = (index: number) => {
    setCart(prev => prev.filter((_, i) => i !== index))
  }

  const clearCart = () => {
    if (activeTab === "new-sale") {
      setNewSaleCart([])
    } else {
      setTableCart([])
    }
  }
  
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const handleSendOrder = async (options?: {
    keepTableContext?: boolean
    preserveSessionId?: boolean
    skipPostSendNavigation?: boolean
  }): Promise<boolean> => {
    if (sendInFlightRef.current) return false
    if (cart.length === 0) return false
    if (!selectedRestaurant?._id) return false
    if (!selectedTableId) return false
    sendInFlightRef.current = true

    const keepTableContext = options?.keepTableContext ?? true
    const preserveSessionId = options?.preserveSessionId ?? true

    const orderLines = buildOrderLines(cart)
    const cartSnapshot = [...cart]

    const sessionIdForOrder = activeSessionId
    const startedFromSessionModal = isFromSessionModal
    const previousTableCart = tableCart
    const previousSelectedCategory = selectedCategory
    const previousSelectedParentCategory = selectedParentCategory
    const previousSearchQuery = searchQuery
    const previousPedidoPanelOpen = pedidoPanelOpen
    const previousIsFromSessionModal = isFromSessionModal
    const previousViewState = viewState
    const previousSelectedTableId = selectedTableId
    const previousSelectedTableNumber = selectedTableNumber
    const previousNumberOfGuests = numberOfGuests
    const previousActiveSessionId = activeSessionId
    const previousSelectedSessionId = selectedSessionId
    const previousSessionModalOpen = sessionModalOpen
    setIsCreatingOrder(true)

    // Optimistic UI: apply immediately so sending feels instant
    setTableCart([])
    setSelectedCategory(null)
    setSelectedParentCategory(null)
    setSearchQuery("")
    setPedidoPanelOpen(false)
    setIsFromSessionModal(false)

    if (options?.skipPostSendNavigation) {
      if (!preserveSessionId) {
        setActiveSessionId(null)
      }
    } else if (startedFromSessionModal && sessionIdForOrder) {
      // Keep current context while request is in flight to avoid flashing the
      // generic table grid before reopening the exact session/table.
    } else if (keepTableContext) {
      setViewState("categories")
      if (!preserveSessionId) {
        setActiveSessionId(null)
      }
    } else {
      setViewState("tables")
      setSelectedTableId(null)
      setSelectedTableNumber(null)
      setNumberOfGuests(null)
      setActiveSessionId(null)
    }

    const orderPayload = {
      restaurantId: selectedRestaurant._id,
      tableId: selectedTableId,
      tableSessionId: sessionIdForOrder || undefined,
      orderType: "dine_in",
      autoAccept: true,
      ...orderLines,
    }

    try {
      await createOrderMutation.mutateAsync(orderPayload)
      recordRecentItemsFromCart(cartSnapshot)

      if (options?.skipPostSendNavigation) {
        toast.success(msg("Pedido enviado"))
        return true
      }

      if (startedFromSessionModal && sessionIdForOrder) {
        setActiveSessionId(null)
        setSelectedSessionId(sessionIdForOrder)
        setSessionModalOpen(true)
        toast.success(msg("Pedido enviado"))
        return true
      }

      toast.success(msg("Pedido enviado"))
      return true
    } catch (error) {
      console.error('Failed to create order:', error)
      const currentTableId = selectedTableIdRef.current
      if (currentTableId && currentTableId !== previousSelectedTableId) {
        // The waiter is already on another table: restoring the old cart would
        // mix both. Keep this table as it is and offer to resend the failed one.
        const offerRetry = () => {
          toast.error(
            msg("No se pudo enviar el pedido de la mesa {tableNumber}", {
              tableNumber: previousSelectedTableNumber ?? "",
            }),
            {
              duration: Infinity,
              action: {
                label: msg("Reintentar"),
                // The order only lives here: keep offering until it is sent.
                onClick: () => {
                  createOrderMutation.mutateAsync(orderPayload).then(
                    () => recordRecentItemsFromCart(cartSnapshot),
                    offerRetry
                  )
                },
              },
            }
          )
        }
        offerRetry()
        return false
      }
      // Roll back optimistic changes, keeping items added while the request ran.
      setTableCart((added) => [...previousTableCart, ...added])
      setSelectedCategory(previousSelectedCategory)
      setSelectedParentCategory(previousSelectedParentCategory)
      setSearchQuery(previousSearchQuery)
      setPedidoPanelOpen(previousPedidoPanelOpen)
      setIsFromSessionModal(previousIsFromSessionModal)
      setViewState(previousViewState)
      setSelectedTableId(previousSelectedTableId)
      setSelectedTableNumber(previousSelectedTableNumber)
      setNumberOfGuests(previousNumberOfGuests)
      setActiveSessionId(previousActiveSessionId)
      setSelectedSessionId(previousSelectedSessionId)
      setSessionModalOpen(previousSessionModalOpen)
      toast.error(msg("No se pudo enviar el pedido"))
      return false
    } finally {
      sendInFlightRef.current = false
      setIsCreatingOrder(false)
    }
  }

  // New Sale tab: send order without payment (pay later)
  const handleSendNewSaleOrder = async () => {
    if (cart.length === 0) return
    if (!selectedRestaurant?._id) return

    const previousNewSaleCart = newSaleCart
    const previousViewState = viewState
    const previousSelectedCategory = selectedCategory
    const previousSearchQuery = searchQuery
    const previousCustomerName = customerName
    const previousCustomerPhone = customerPhone
    const previousOrderType = orderType

    const orderLines = buildOrderLines(cart)
    const cartSnapshot = [...cart]

    // Optimistic UI: reflect successful send immediately
    setNewSaleCart([])
    setViewState("categories")
    setSelectedCategory(null)
    setSearchQuery("")
    setCustomerName("")
    setCustomerPhone("")
    setOrderType("dine_in")

    try {
      await createOrderMutation.mutateAsync({
        restaurantId: selectedRestaurant._id,
        orderType: orderType,
        customerName: customerName || undefined,
        customerPhone: customerPhone || undefined,
        autoAccept: true,
        ...orderLines,
      })
      recordRecentItemsFromCart(cartSnapshot)
      toast.success(msg("Pedido enviado"))
    } catch (error) {
      console.error('Failed to create order:', error)
      // Roll back optimistic changes
      setNewSaleCart((added) => [...previousNewSaleCart, ...added])
      setViewState(previousViewState)
      setSelectedCategory(previousSelectedCategory)
      setSearchQuery(previousSearchQuery)
      setCustomerName(previousCustomerName)
      setCustomerPhone(previousCustomerPhone)
      setOrderType(previousOrderType)
      toast.error(msg("No se pudo enviar el pedido"))
    }
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const flushAutoSendTableOrderOnClose = useCallback(async () => {
    if (!autoSendWithoutConfirmation) return false
    if (activeTab !== "tables") return false
    if (viewState === "tables") return false
    if (tableCart.length === 0) return false
    if (sendInFlightRef.current || isCreatingOrder || isAutoSending) return false
    if (!selectedTableId) return false

    setIsAutoSending(true)
    try {
      return await handleSendOrder({
        keepTableContext: true,
        preserveSessionId: true,
        skipPostSendNavigation: true,
      })
    } finally {
      setIsAutoSending(false)
    }
  }, [
    autoSendWithoutConfirmation,
    activeTab,
    viewState,
    tableCart.length,
    isCreatingOrder,
    isAutoSending,
    selectedTableId,
    setIsAutoSending,
    handleSendOrder,
  ])

  // Tables tab: create order from table sale then open UnifiedPaymentModal via OrderDetailFullscreen
  const handleTableSaleCheckout = async () => {
    if (cart.length === 0) return
    if (!selectedRestaurant?._id) return

    const previousTableCart = tableCart
    const previousViewState = viewState
    const previousSelectedCategory = selectedCategory
    const previousSearchQuery = searchQuery
    const previousPedidoPanelOpen = pedidoPanelOpen

    const orderLines = buildOrderLines(cart)
    const cartSnapshot = [...cart]

    setIsCreatingOrder(true)
    // Optimistic UI: clear draft order immediately
    setTableCart([])
    setViewState("categories")
    setSelectedCategory(null)
    setSearchQuery("")
    setPedidoPanelOpen(false)

    try {
      const result = await createOrderMutation.mutateAsync({
        restaurantId: selectedRestaurant._id,
        tableId: selectedTableId || undefined,
        tableSessionId: activeSessionId || undefined,
        orderType: "dine_in",
        autoAccept: true,
        ...orderLines,
      })
      recordRecentItemsFromCart(cartSnapshot)

      if (result?.order?._id) {
        // Open OrderDetailFullscreen with payment modal
        setSelectedOrderId(result.order._id)
        setOpenPaymentOnMount(true)
        setOrderModalOpen(true)
        toast.success(msg("Pedido creado"))
      }
    } catch (error) {
      console.error('Failed to create order:', error)
      // Roll back optimistic changes
      setTableCart((added) => [...previousTableCart, ...added])
      setViewState(previousViewState)
      setSelectedCategory(previousSelectedCategory)
      setSearchQuery(previousSearchQuery)
      setPedidoPanelOpen(previousPedidoPanelOpen)
      toast.error(msg("No se pudo crear el pedido"))
    } finally {
      setIsCreatingOrder(false)
    }
  }

  // New Sale tab: open payment dialog first, defer order creation until payment is confirmed
  const handleNewSaleCheckout = async () => {
    if (cart.length === 0) return
    if (!selectedRestaurant?._id) return

    const orderLines = buildOrderLines(cart)

    // Store pending order data and open payment dialog (order not created yet)
    setPendingNewSaleOrderItems(orderLines)
    setPendingNewSaleTotal(total)
    setNewSalePaymentMethod("card")
    setNewSaleCashCents(0)
    setNewSalePaymentOpen(true)
  }

  // Called when payment is confirmed in the DirectPaymentDialog for new-sale
  const handleNewSalePaymentConfirm = async (discountAmount?: number) => {
    if (salePaymentInFlightRef.current) return
    if (!pendingNewSaleOrderItems || !selectedRestaurant?._id) return
    const cartSnapshot = [...cart]

    salePaymentInFlightRef.current = true
    setIsProcessingNewSalePayment(true)
    try {
      // Order and payment commit together: a failure leaves the dialog and the
      // cart untouched (the hook shows the error) and nothing on the server.
      await quickSaleMutation.mutate({
        restaurantId: selectedRestaurant._id,
        orderType: orderType,
        customerName: customerName || undefined,
        customerPhone: customerPhone || undefined,
        autoAccept: true,
        ...pendingNewSaleOrderItems,
        payment: {
          method: newSalePaymentMethod,
          cashReceived: newSalePaymentMethod === "cash" ? newSaleCashCents : undefined,
          discountAmount,
        },
      })

      recordRecentItemsFromCart(cartSnapshot)
      clearCart()
      setViewState("categories")
      setSelectedCategory(null)
      setSearchQuery("")
      setCustomerName("")
      setCustomerPhone("")
      setOrderType("dine_in")

      // Close payment dialog and clear pending state
      setNewSalePaymentOpen(false)
      setPendingNewSaleOrderItems(null)
      setPendingNewSaleTotal(0)
      setNewSaleCashCents(0)
    } catch (error) {
      console.error('Failed to process payment:', error)
    } finally {
      salePaymentInFlightRef.current = false
      setIsProcessingNewSalePayment(false)
    }
  }

  const handleAddWildcardFromDialog = async () => {
    const normalized = wildcardQuickPrice.replace(",", ".")
    const amount = Number.parseFloat(normalized)
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error(msg("Introduce un precio válido"))
      return
    }

    await handleAddWildcard(
      Math.round(amount * 100),
      wildcardQuickQuantity,
      wildcardQuickName.trim() || undefined,
      wildcardQuickZoneId
    )

    setIsWildcardQuickDialogOpen(false)
    setWildcardQuickName("")
    setWildcardQuickPrice("")
    setWildcardQuickQuantity(1)
    setWildcardQuickZoneId(undefined)
  }

  const openWildcardQuickDialog = useCallback(() => {
    setIsWildcardQuickDialogOpen(true)
  }, [setIsWildcardQuickDialogOpen])

  const handleItemsBack = useCallback(() => {
    setViewState("categories")
    setSelectedCategory(null)
  }, [setSelectedCategory, setViewState])

  const handleItemConfigBack = useCallback(() => {
    setViewState(selectedCategory ? "items" : "categories")
  }, [selectedCategory, setViewState])

  const handleEditItemBack = useCallback(() => {
    setSelectedItem(null)
    setEditingCartIndex(null)
    setViewState(selectedCategory ? "items" : "categories")
  }, [selectedCategory, setEditingCartIndex, setSelectedItem, setViewState])

  const handleTablesCategoryBack = useCallback(async () => {
    const flushed = await flushAutoSendTableOrderOnClose()
    if (autoSendWithoutConfirmation && tableCart.length > 0 && !flushed) {
      return
    }
    if (!flushed && tableCart.length === 0) {
      void maybeCloseEmptySession(activeSessionId || selectedSessionId)
    }
    setViewState("tables")
    setSelectedTableId(null)
    setSelectedTableNumber(null)
    setNumberOfGuests(null)
    setSelectedCategory(null)
    setSelectedParentCategory(null)
    setActiveSessionId(null)
    setIsFromSessionModal(false)
  }, [
    activeSessionId,
    autoSendWithoutConfirmation,
    maybeCloseEmptySession,
    selectedSessionId,
    tableCart.length,
    flushAutoSendTableOrderOnClose,
    setActiveSessionId,
    setIsFromSessionModal,
    setNumberOfGuests,
    setSelectedCategory,
    setSelectedParentCategory,
    setSelectedTableId,
    setSelectedTableNumber,
    setViewState,
  ])

  const handleNewSaleCategoryBack = useCallback(() => {
    setViewState("categories")
    setSelectedTableId(null)
    setSelectedTableNumber(null)
    setNumberOfGuests(null)
    setSelectedParentCategory(null)
  }, [
    setNumberOfGuests,
    setSelectedParentCategory,
    setSelectedTableId,
    setSelectedTableNumber,
    setViewState,
  ])


  return {
    handleAddToCart,
    handleUpdateCartItem,
    handleStockWarningConfirm,
    handleStockWarningCancel,
    updateQuantity,
    removeFromCart,
    handleSendOrder,
    handleSendNewSaleOrder,
    flushAutoSendTableOrderOnClose,
    handleTableSaleCheckout,
    handleNewSaleCheckout,
    handleNewSalePaymentConfirm,
    handleAddWildcardFromDialog,
    openWildcardQuickDialog,
    handleItemsBack,
    handleItemConfigBack,
    handleEditItemBack,
    handleTablesCategoryBack,
    handleNewSaleCategoryBack,
    handleAddWildcard,
  }
}

"use client"

/* eslint-disable @typescript-eslint/no-explicit-any */

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react"
import { useConvex } from "convex/react"
import { toast } from "sonner"
import { msg } from "@/lib/i18n/msg"
import type { CartItem, RegisterMenu } from "@/components/register/types"
import type { RegisterMenuDraft } from "@/components/register/menu-config-view"
import { addMenuLine, cartDishes, menuCartLine } from "@/components/register/cart-order"
import { isSoldAlone } from "@/components/register/category-visibility"
import type { Category } from "@/components/pos/types"
import type { RegisterItemConfigDraft } from "@/components/register/item-config-view"
import { Doc, Id } from "@/convex/_generated/dataModel"
import { api } from "@/convex/_generated/api"
import { useCreateOrderConvex, useQuickSaleConvex } from "@/lib/hooks/use-orders"
import {
  useCategoriesAndItemsConvex,
  useEnsureWildcardItemConvex,
  useItemOptionGroupsConvex,
  useRegisterMenusConvex,
  useWildcardItemConvex,
} from "@/lib/hooks/use-restaurants"
import { usePreparationZones } from "@/lib/hooks/use-preparation-zones"
import { useRegisterPageActionHandlers } from "./register-page-action-handlers"
import { renderRegisterPage } from "./register-page-render"

const ITEM_ADD_GUARD_AFTER_CATEGORY_MS = 180

type MenuItem = Doc<"items"> & {
  option_groups?: (Doc<"item_option_groups"> & {
    options?: Doc<"item_options">[]
  })[]
}

function useStableEvent<TArgs extends unknown[], TResult>(
  handler: (...args: TArgs) => TResult
): (...args: TArgs) => TResult {
  const handlerRef = useRef(handler)
  handlerRef.current = handler

  return useCallback((...args: TArgs) => handlerRef.current(...args), [])
}

export function RegisterOrderFlowController(props: any) {
  const {
    activeSessionId,
    activeSessions,
    activeTab,
    autoSendWithoutConfirmation,
    cart,
    customerName,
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
    registerPaymentSettings,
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
  } = props

  const convex = useConvex()
  const deferredSearchQuery = useDeferredValue(searchQuery)
  const itemAddGuardUntilRef = useRef(0)

  const isMenuFlowActive = activeTab === "new-sale" || viewState !== "tables"
  const menuRestaurantId = isMenuFlowActive ? (selectedRestaurant?._id || "") : ""
  const shouldSubscribeWildcardItem =
    isMenuFlowActive && isWildcardQuickDialogOpen
  const shouldSubscribePreparationZones =
    (isMenuFlowActive && isWildcardQuickDialogOpen) || orderModalOpen

  const { categories: categoriesData, isLoading: menuLoading } = useCategoriesAndItemsConvex(menuRestaurantId)
  const categories = useMemo(() => categoriesData || [], [categoriesData])
  const menus = useRegisterMenusConvex(menuRestaurantId)
  /** Set menu being configured; `editIndex` is its cart line when editing. */
  const [menuDraft, setMenuDraft] = useState<{ menu: RegisterMenu; editIndex: number | null } | null>(null)

  const { optionGroups: optionGroupsData } = useItemOptionGroupsConvex(selectedItem?._id || "")
  const optionGroups = optionGroupsData || []

  const { wildcardItem } = useWildcardItemConvex(
    shouldSubscribeWildcardItem ? menuRestaurantId : ""
  )
  const ensureWildcardItem = useEnsureWildcardItemConvex()
  const { zones: preparationZones } = usePreparationZones(
    shouldSubscribePreparationZones ? (selectedRestaurant?._id || "") : undefined
  )

  useEffect(() => {
    if (!selectedParentCategory) return
    itemAddGuardUntilRef.current = Date.now() + ITEM_ADD_GUARD_AFTER_CATEGORY_MS
  }, [selectedParentCategory])

  const categoryItemsById = useMemo(() => {
    const map = new Map<string, MenuItem[]>()

    for (const category of categories) {
      map.set(
        category._id,
        ((category.items || []).filter((item: Doc<"items">) => isSoldAlone(item)) as MenuItem[])
      )

      const subcategories = (category as { subcategories?: Category[] }).subcategories || []
      for (const subcategory of subcategories) {
        map.set(
          subcategory._id,
          ((subcategory.items || []).filter((item: Doc<"items">) => isSoldAlone(item)) as MenuItem[])
        )
      }
    }

    return map
  }, [categories])

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const category of categories) {
      map.set(category._id, category.name)
      const subcategories = (category as { subcategories?: Category[] }).subcategories || []
      for (const subcategory of subcategories) {
        map.set(subcategory._id, subcategory.name)
      }
    }
    return map
  }, [categories])

  const filteredItems = useMemo(() => {
    if (!selectedCategory) return []

    const baseItems = categoryItemsById.get(selectedCategory) || []
    if (!deferredSearchQuery) return baseItems

    const normalizedQuery = deferredSearchQuery.toLowerCase()
    return baseItems.filter((item) => item.name.toLowerCase().includes(normalizedQuery))
  }, [categoryItemsById, deferredSearchQuery, selectedCategory])

  const selectedCategoryName = useMemo(() => {
    if (!selectedCategory) return undefined
    return categoryNameById.get(selectedCategory)
  }, [categoryNameById, selectedCategory])

  const itemHasOptions = useCallback((item: MenuItem) => {
    const hasOptionGroupsFlag = (item as MenuItem & { has_option_groups?: boolean }).has_option_groups
    if (typeof hasOptionGroupsFlag === "boolean") {
      return hasOptionGroupsFlag
    }

    return Boolean(item.option_groups && item.option_groups.length > 0)
  }, [])

  const validateConfiguredItemStock = useCallback(async (draft: RegisterItemConfigDraft) => {
    if (selectedRestaurant?.inventory_enabled === false) {
      return { hasShortage: false, shortages: [], itemName: selectedItem?.name || "" }
    }
    if (!selectedRestaurant?._id || !selectedItem?._id) {
      return { hasShortage: false, shortages: [], itemName: selectedItem?.name || "" }
    }

    try {
      return await convex.query(api.stockManagement.checkCartItemStock, {
        restaurantId: selectedRestaurant._id as Id<"restaurants">,
        itemId: selectedItem._id as Id<"items">,
        quantity: draft.quantity,
        selectedOptions: Object.entries(draft.selectedOptions).flatMap(([, optionIds]) =>
          optionIds.map((optionId) => ({
            optionId: optionId as Id<"item_options">,
            quantity: 1,
          }))
        ),
        existingCartItems: cartDishes(cart).map((item) => ({
          itemId: item.itemId as Id<"items">,
          quantity: item.quantity,
          selectedOptions: item.selectedOptions?.map((opt) => ({
            optionId: opt.optionId as Id<"item_options">,
            quantity: opt.quantity,
          })),
        })),
      })
    } catch (error) {
      console.error("Deferred stock validation failed:", error)
      return { hasShortage: false, shortages: [], itemName: selectedItem?.name || "" }
    }
  }, [
    cart,
    convex,
    selectedItem?._id,
    selectedItem?.name,
    selectedRestaurant?.inventory_enabled,
    selectedRestaurant?._id,
  ])

  const createOrderMutation = useCreateOrderConvex()
  const quickSaleMutation = useQuickSaleConvex()

  const recentStorageKey = useMemo(
    () =>
      selectedRestaurant?._id
        ? `tasteo-register-recent-items-${selectedRestaurant._id}`
        : null,
    [selectedRestaurant?._id]
  )

  const [recentItemIds, setRecentItemIds] = useState<Id<"items">[]>([])

  const allMenuItems = useMemo(() => {
    const flattened: MenuItem[] = []

    for (const category of categories) {
      for (const item of category.items || []) {
        if (isSoldAlone(item) && item.is_available !== false) {
          flattened.push(item as MenuItem)
        }
      }
      const subcategories = (category as { subcategories?: Category[] }).subcategories || []
      for (const subcategory of subcategories) {
        for (const item of subcategory.items || []) {
          if (isSoldAlone(item) && item.is_available !== false) {
            flattened.push(item as MenuItem)
          }
        }
      }
    }

    return flattened
  }, [categories])

  useEffect(() => {
    if (!recentStorageKey || typeof window === "undefined") {
      setRecentItemIds([])
      return
    }

    try {
      const raw = window.localStorage.getItem(recentStorageKey)
      if (!raw) {
        setRecentItemIds([])
        return
      }
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        setRecentItemIds(
          parsed
            .filter((id): id is string => typeof id === "string")
            .slice(0, 24)
            .map((id) => id as Id<"items">)
        )
      } else {
        setRecentItemIds([])
      }
    } catch {
      setRecentItemIds([])
    }
  }, [recentStorageKey])

  useEffect(() => {
    if (!recentStorageKey || typeof window === "undefined") return
    window.localStorage.setItem(recentStorageKey, JSON.stringify(recentItemIds.slice(0, 24)))
  }, [recentStorageKey, recentItemIds])

  const recentItems = useMemo(() => {
    if (recentItemIds.length === 0) return []
    const itemsById = new Map(allMenuItems.map((item) => [item._id, item]))
    return recentItemIds
      .map((id) => itemsById.get(id))
      .filter((item): item is MenuItem => Boolean(item))
  }, [allMenuItems, recentItemIds])

  const recordRecentItemsFromCart = useCallback((cartItems: CartItem[]) => {
    if (cartItems.length === 0) return

    const orderedItemIds: Id<"items">[] = []
    const seen = new Set<string>()
    for (let index = cartItems.length - 1; index >= 0; index -= 1) {
      const menuItem = cartItems[index]?.menuItem
      if (!menuItem || menuItem.item_type === "wildcard" || cartItems[index].menu) continue
      if (seen.has(menuItem._id)) continue
      seen.add(menuItem._id)
      orderedItemIds.push(menuItem._id as Id<"items">)
    }

    if (orderedItemIds.length === 0) return

    const newlyUsedIds = new Set(orderedItemIds)
    setRecentItemIds((prev) => [
      ...orderedItemIds,
      ...prev.filter((id) => !newlyUsedIds.has(id)),
    ].slice(0, 24))
  }, [])

  const subtotal = useMemo(() => {
    return cart.reduce((sum: number, item: CartItem) => {
      return sum + (item.unitPrice * item.quantity)
    }, 0)
  }, [cart])

  const tax = 0
  const total = subtotal

  const handleCategoryClick = useCallback((categoryId: string) => {
    itemAddGuardUntilRef.current = Date.now() + ITEM_ADD_GUARD_AFTER_CATEGORY_MS
    setSelectedCategory(categoryId)
    setViewState("items")
  }, [setSelectedCategory, setViewState])

  const handleItemClick = useCallback((item: MenuItem) => {
    if (Date.now() < itemAddGuardUntilRef.current) {
      return
    }

    const hasOptions = itemHasOptions(item)
    if (!hasOptions) {
      setCart((prev: CartItem[]) => {
        const existingIndex = prev.findIndex(
          (cartItem) => cartItem.menuItem._id === item._id &&
          JSON.stringify(cartItem.selectedOptions || {}) === "{}" &&
          !cartItem.notes
        )
        if (existingIndex >= 0) {
          const updated = [...prev]
          updated[existingIndex] = {
            ...updated[existingIndex],
            quantity: updated[existingIndex].quantity + 1,
          }
          return updated
        }
        return [...prev, {
          menuItem: item,
          quantity: 1,
          notes: "",
          selectedOptions: {},
          unitPrice: item.price,
        }]
      })
      return
    }

    setSelectedItem(item)
    setItemQuantity(1)
    setItemNotes("")
    setItemSelectedOptions({})
    setEditingCartIndex(null)
    setViewState("item-config")
  }, [itemHasOptions, setCart, setEditingCartIndex, setItemNotes, setItemQuantity, setItemSelectedOptions, setSelectedItem, setViewState])

  const handleEditCartItem = useCallback((index: number) => {
    const cartItem: CartItem | undefined = cart[index]
    if (!cartItem) return

    if (cartItem.menu) {
      setMenuDraft({ menu: cartItem.menu.definition, editIndex: index })
      setViewState("menu-config")
      return
    }

    setSelectedItem(cartItem.menuItem as MenuItem)
    setItemQuantity(cartItem.quantity)
    setItemNotes(cartItem.notes || "")
    setItemSelectedOptions(cartItem.selectedOptions || {})
    setEditingCartIndex(index)
    setViewState("edit-item")
  }, [cart, setEditingCartIndex, setItemNotes, setItemQuantity, setItemSelectedOptions, setSelectedItem, setViewState])

  const handleMenuClick = useCallback((menu: RegisterMenu) => {
    if (Date.now() < itemAddGuardUntilRef.current) return
    setMenuDraft({ menu, editIndex: null })
    setViewState("menu-config")
  }, [setViewState])

  const handleMenusClick = useCallback(() => {
    itemAddGuardUntilRef.current = Date.now() + ITEM_ADD_GUARD_AFTER_CATEGORY_MS
    setSelectedCategory(null)
    setSelectedParentCategory(null)
    setSearchQuery("")
    // One menu: nothing to choose on the way to it.
    if (menus.length === 1) {
      setMenuDraft({ menu: menus[0], editIndex: null })
      setViewState("menu-config")
    } else {
      setViewState("menus")
    }
  }, [menus, setSearchQuery, setSelectedCategory, setSelectedParentCategory, setViewState])

  const handleMenusBack = useCallback(() => {
    setViewState("categories")
  }, [setViewState])

  const handleMenuConfigBack = useCallback(() => {
    setMenuDraft(null)
    setViewState(menus.length > 1 ? "menus" : "categories")
  }, [menus.length, setViewState])

  const handleMenuConfirm = useCallback((draft: RegisterMenuDraft) => {
    if (!menuDraft) return
    const { menu, editIndex } = menuDraft
    const line = menuCartLine(menu, draft)
    setCart((prev: CartItem[]) =>
      editIndex !== null && prev[editIndex]?.menu
        ? prev.map((other, index) => (index === editIndex ? line : other))
        : addMenuLine(prev, line)
    )
    if (editIndex === null) toast.success(msg("{name} añadido al pedido", { name: menu.name }))
    handleMenuConfigBack()
  }, [handleMenuConfigBack, menuDraft, setCart])

  const activeSidebarCategoryId = useMemo(() => {
    if (selectedParentCategory) return selectedParentCategory._id
    if (selectedCategory) {
      const topLevel = categories.find((c: Category) => c._id === selectedCategory)
      if (topLevel) return topLevel._id
      for (const cat of categories) {
        if ((cat as Category).subcategories?.some((s: Category) => s._id === selectedCategory)) {
          return cat._id
        }
      }
    }
    return null
  }, [categories, selectedCategory, selectedParentCategory])

  const handleSidebarCategorySelect = useCallback((categoryId: string) => {
    const category = categories.find((c: Category) => c._id === categoryId)
    if (!category) return

    itemAddGuardUntilRef.current = Date.now() + ITEM_ADD_GUARD_AFTER_CATEGORY_MS

    if ((category as Category).subcategories && ((category as Category).subcategories?.length ?? 0) > 0) {
      setSelectedParentCategory(category as Category)
      setViewState("categories")
      setSelectedCategory(null)
      setSearchQuery("")
    } else {
      setSelectedParentCategory(null)
      setSelectedCategory(categoryId)
      setViewState("items")
      setSearchQuery("")
    }
  }, [categories, setSearchQuery, setSelectedCategory, setSelectedParentCategory, setViewState])

  const {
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
  } = useRegisterPageActionHandlers({
    activeSessionId,
    activeTab,
    autoSendWithoutConfirmation,
    cart,
    categories,
    createOrderMutation,
    customerName,
    customerPhone: props.customerPhone,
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
    pendingNewSaleTotal,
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
    tables,
    total,
    validateConfiguredItemStock,
    viewState,
    wildcardItem,
    wildcardQuickName,
    wildcardQuickPrice,
    wildcardQuickQuantity,
    wildcardQuickZoneId,
  })

  const stableHandleAddToCart = useStableEvent(handleAddToCart)
  const stableHandleUpdateCartItem = useStableEvent(handleUpdateCartItem)
  const stableHandleStockWarningConfirm = useStableEvent(handleStockWarningConfirm)
  const stableHandleStockWarningCancel = useStableEvent(handleStockWarningCancel)
  const stableUpdateQuantity = useStableEvent(updateQuantity)
  const stableRemoveFromCart = useStableEvent(removeFromCart)
  const stableHandleSendOrder = useStableEvent(handleSendOrder)
  const stableHandleSendNewSaleOrder = useStableEvent(handleSendNewSaleOrder)
  const stableFlushAutoSendTableOrderOnClose = useStableEvent(flushAutoSendTableOrderOnClose)
  const stableHandleTableSaleCheckout = useStableEvent(handleTableSaleCheckout)
  const stableHandleNewSaleCheckout = useStableEvent(handleNewSaleCheckout)
  const stableHandleNewSalePaymentConfirm = useStableEvent(handleNewSalePaymentConfirm)
  const stableHandleAddWildcardFromDialog = useStableEvent(handleAddWildcardFromDialog)
  const stableOpenWildcardQuickDialog = useStableEvent(openWildcardQuickDialog)
  const stableHandleItemsBack = useStableEvent(handleItemsBack)
  const stableHandleItemConfigBack = useStableEvent(handleItemConfigBack)
  const stableHandleEditItemBack = useStableEvent(handleEditItemBack)
  const stableHandleTablesCategoryBack = useStableEvent(handleTablesCategoryBack)
  const stableHandleNewSaleCategoryBack = useStableEvent(handleNewSaleCategoryBack)
  const stableHandleAddWildcard = useStableEvent(handleAddWildcard)
  const stableMaybeCloseEmptySession = useStableEvent(maybeCloseEmptySession)

  return renderRegisterPage({
    activeSessionId,
    activeSessions,
    activeSidebarCategoryId,
    activeTab,
    autoSendWithoutConfirmation,
    cart,
    categories,
    customerName,
    filteredItems,
    flushAutoSendTableOrderOnClose: stableFlushAutoSendTableOrderOnClose,
    guestModalOpen,
    handleAddToCart: stableHandleAddToCart,
    handleAddWildcard: stableHandleAddWildcard,
    handleAddWildcardFromDialog: stableHandleAddWildcardFromDialog,
    handleCategoryClick,
    handleEditCartItem,
    handleEditItemBack: stableHandleEditItemBack,
    handleGuestSelect,
    handleItemClick,
    handleItemConfigBack: stableHandleItemConfigBack,
    handleItemsBack: stableHandleItemsBack,
    handleMenuClick,
    handleMenuConfigBack,
    handleMenuConfirm,
    handleMenusBack,
    handleMenusClick,
    handleNewSaleCategoryBack: stableHandleNewSaleCategoryBack,
    handleNewSaleCheckout: stableHandleNewSaleCheckout,
    handleNewSalePaymentConfirm: stableHandleNewSalePaymentConfirm,
    handleSendNewSaleOrder: stableHandleSendNewSaleOrder,
    handleSendOrder: stableHandleSendOrder,
    handleSidebarCategorySelect,
    handleStockWarningCancel: stableHandleStockWarningCancel,
    handleStockWarningConfirm: stableHandleStockWarningConfirm,
    handleTableClick,
    handleTableSaleCheckout: stableHandleTableSaleCheckout,
    handleTablesCategoryBack: stableHandleTablesCategoryBack,
    handleUpdateCartItem: stableHandleUpdateCartItem,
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
    maybeCloseEmptySession: stableMaybeCloseEmptySession,
    menuDraft,
    menuLoading,
    menus,
    newSaleCashCents,
    newSalePaymentMethod,
    newSalePaymentOpen,
    numberOfGuests,
    openPaymentOnMount,
    openWildcardQuickDialog: stableOpenWildcardQuickDialog,
    optionGroups,
    orderModalOpen,
    orderType,
    ordersTabSearchQuery,
    pedidoPanelOpen,
    pendingNewSaleTotal,
    preparationZones,
    recentItems,
    removeFromCart: stableRemoveFromCart,
    searchQuery,
    sections,
    selectedCategoryName,
    selectedItem,
    selectedOrderId,
    selectedParentCategory,
    selectedRestaurant,
    selectedSessionId,
    selectedTableNumber,
    registerPaymentSettings,
    sessionModalOpen,
    setActiveSessionId,
    setActiveTab,
    setCustomerName,
    setGuestModalOpen,
    setIsFromSessionModal,
    setIsWildcardQuickDialogOpen,
    setNewSaleCashCents,
    setNewSalePaymentMethod,
    setNewSalePaymentOpen,
    setNumberOfGuests,
    setOpenPaymentOnMount,
    setOrderModalOpen,
    setOrderType,
    setOrdersTabSearchQuery,
    setPedidoPanelOpen,
    setPendingAddToCart,
    setPendingNewSaleOrderItems,
    setPendingNewSaleTotal,
    setSearchQuery,
    setSelectedCategory,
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
    subtotal,
    t,
    tableCart,
    tables,
    tax,
    toggleFullscreen,
    total,
    updateQuantity: stableUpdateQuantity,
    viewState,
    wildcardQuickName,
    wildcardQuickPrice,
    wildcardQuickQuantity,
    wildcardQuickZoneId,
  })
}

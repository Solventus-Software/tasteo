"use client"

/* eslint-disable @typescript-eslint/no-explicit-any */

import { IconShoppingCart, IconArrowsMaximize, IconArrowsMinimize } from "@tabler/icons-react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { RegisterTableGrid } from "@/components/register/table-grid"
import { RegisterCategoryView } from "@/components/register/category-view"
import { RegisterCategorySidebar } from "@/components/register/category-sidebar"
import { RegisterItemsView } from "@/components/register/items-view"
import { RegisterItemConfigView } from "@/components/register/item-config-view"
import { RegisterMenuConfigView } from "@/components/register/menu-config-view"
import { RegisterMenusView } from "@/components/register/menus-view"
import { RegisterOrderSummary } from "@/components/register/order-summary"
import { RegisterOrdersList } from "@/components/register/orders-list"
import { GuestModal } from "@/components/register/guest-modal"
import { SessionDetailModal } from "@/components/register/session-detail-modal"
import { OrderDetailFullscreen } from "@/components/register/order-detail-fullscreen"
import { KioskToggleButton } from "@/components/register/kiosk-toggle-button"
import { DirectPaymentDialog } from "@/components/register/direct-payment-dialog"
import { StockWarningDialog } from "@/components/register/stock-warning-dialog"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { formatCurrency } from "@/lib/utils/currency"

export function renderRegisterPage(ctx: any) {
  const {
    activeSessionId,
    activeSessions,
    activeSidebarCategoryId,
    activeTab,
    autoSendWithoutConfirmation,
    cart,
    categories,
    customerName,
    filteredItems,
    flushAutoSendTableOrderOnClose,
    guestModalOpen,
    handleAddToCart,
    handleAddWildcard,
    handleAddWildcardFromDialog,
    handleCategoryClick,
    handleEditCartItem,
    handleEditItemBack,
    handleGuestSelect,
    handleItemClick,
    handleItemConfigBack,
    handleItemsBack,
    handleMenuClick,
    handleMenuConfigBack,
    handleMenuConfirm,
    handleMenusBack,
    handleMenusClick,
    handleNewSaleCategoryBack,
    handleNewSaleCheckout,
    handleNewSalePaymentConfirm,
    handleSendNewSaleOrder,
    handleSendOrder,
    handleSidebarCategorySelect,
    handleStockWarningCancel,
    handleStockWarningConfirm,
    handleTableClick,
    handleTableSaleCheckout,
    handleTablesCategoryBack,
    handleUpdateCartItem,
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
    menuDraft,
    menuLoading,
    // The table grid renders this screen without an order in progress.
    menus = [],
    newSaleCashCents,
    newSalePaymentMethod,
    newSalePaymentOpen,
    numberOfGuests,
    openPaymentOnMount,
    openWildcardQuickDialog,
    optionGroups,
    orderModalOpen,
    orderType,
    ordersTabSearchQuery,
    pedidoPanelOpen,
    pendingNewSaleTotal,
    preparationZones,
    recentItems,
    removeFromCart,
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
    updateQuantity,
    viewState,
    wildcardQuickName,
    wildcardQuickPrice,
    wildcardQuickQuantity,
    wildcardQuickZoneId,
  } = ctx

  const isMenuView = viewState === "menus" || viewState === "menu-config"
  // Same for both tabs. Keyed, so every menu starts from its own choices.
  const menuViews = (
    <>
      {viewState === "menus" && (
        <RegisterMenusView
          menus={menus}
          onMenuClick={handleMenuClick}
          onBack={handleMenusBack}
          hasBottomBar={cart.length > 0}
        />
      )}
      {viewState === "menu-config" && menuDraft && (
        <RegisterMenuConfigView
          key={`${menuDraft.menu._id}-${menuDraft.editIndex}`}
          menu={menuDraft.menu}
          initial={
            menuDraft.editIndex !== null && cart[menuDraft.editIndex]?.menu
              ? {
                  choices: cart[menuDraft.editIndex].menu.choices,
                  quantity: cart[menuDraft.editIndex].quantity,
                  notes: cart[menuDraft.editIndex].notes || "",
                }
              : undefined
          }
          onConfirm={handleMenuConfirm}
          onBack={handleMenuConfigBack}
        />
      )}
    </>
  )

  return (
    <div className="h-[calc(100dvh-3.5rem)] lg:h-dvh bg-white dark:bg-[var(--color-background)] flex flex-col relative">
      {/* Fullscreen toggle - top right, desktop only */}
      <button
        onClick={toggleFullscreen}
        className="hidden lg:flex items-center justify-center absolute top-3 right-3 z-50 h-8 w-8 rounded-md bg-white/95 dark:bg-[var(--color-card)]/95 border border-gray-200 dark:border-[var(--color-border)] text-muted-foreground hover:text-foreground hover:bg-gray-100 dark:hover:bg-[var(--color-muted)] transition-colors shadow-sm"
      >
        {isFullscreen
          ? <IconArrowsMinimize className="h-4 w-4" />
          : <IconArrowsMaximize className="h-4 w-4" />
        }
      </button>
      {/* Kiosk mode toggle - mounts the register with/without the dashboard shell */}
      <KioskToggleButton />
      <Tabs value={activeTab} onValueChange={async (tab) => {
        if (activeTab === "tables" && tab !== "tables") {
          const flushed = await flushAutoSendTableOrderOnClose()
          if (autoSendWithoutConfirmation && tableCart.length > 0 && !flushed) {
            return
          }
          if (!flushed && tableCart.length === 0) {
            void maybeCloseEmptySession(activeSessionId || selectedSessionId)
          }
        }
        if (tab === "tables") {
          if (tableCart.length === 0) {
            void maybeCloseEmptySession(activeSessionId || selectedSessionId)
          }
          // Always reset to table grid (discards in-progress order)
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
        setActiveTab(tab)
      }} className="h-full flex flex-col">
        {/* Main Content Area */}
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          {/* Tables View Tab */}
          <TabsContent value="tables" className="h-full m-0 p-0 flex flex-col">
            {viewState === "tables" ? (
                <RegisterTableGrid
                  tables={tables}
                  tableStats={tableStats}
                  sections={sections.map((s: { _id: string; name: string }) => ({ id: s._id, name: s.name }))}
                  activeSessions={activeSessions?.sessions || []}
                  onTableClick={handleTableClick}
                />
            ) : (
              <div className="flex-1 min-h-0 flex flex-col md:flex-row bg-white dark:bg-[var(--color-background)] relative">
                {/* Category Sidebar - Desktop only, LEFT side */}
                {(viewState === "categories" || viewState === "items" || viewState === "item-config" || viewState === "edit-item" || isMenuView) && (
                  <RegisterCategorySidebar
                    hasMenus={menus.length > 0}
                    menusActive={isMenuView}
                    onMenusSelect={handleMenusClick}
                    categories={categories}
                    activeCategoryId={activeSidebarCategoryId}
                    onCategorySelect={handleSidebarCategorySelect}

                  />
                )}

                {/* Main Content Area */}
                <div className="flex-1 min-h-0 flex flex-col min-w-0 overflow-hidden">
                  {(viewState === "categories") && (
                    <RegisterCategoryView
                      onMenusClick={menus.length > 0 ? handleMenusClick : undefined}
                      categories={categories}
                      onCategoryClick={handleCategoryClick}
  
                      onItemClick={handleItemClick}

                      onBack={handleTablesCategoryBack}
                      onAddWildcard={handleAddWildcard}
                      preparationZones={preparationZones}
                      tableNumber={selectedTableNumber}
                      numberOfGuests={numberOfGuests}
                      showBackButton={true}
                      hasBottomBar={cart.length > 0}
                      recentItems={recentItems}
                      onOpenWildcardDialog={openWildcardQuickDialog}
                      selectedParentCategory={selectedParentCategory}
                      onParentCategoryChange={setSelectedParentCategory}
                    />
                  )}

                  {menuViews}

                  {viewState === "items" && (
                    <RegisterItemsView
                      items={filteredItems}
                      isLoading={menuLoading}
                      searchQuery={searchQuery}
                      onSearchChange={setSearchQuery}
                      onItemClick={handleItemClick}

                      onOpenWildcardDialog={openWildcardQuickDialog}
                      onBack={handleItemsBack}
                      categoryName={selectedCategoryName}
                      hasBottomBar={cart.length > 0}
                    />
                  )}

                  {viewState === "item-config" && selectedItem && (
                    <RegisterItemConfigView
                      key={selectedItem._id}
                      item={selectedItem}
                      optionGroups={optionGroups}
                      isOptionsLoading={isOptionGroupsLoading && optionGroups.length === 0}
                      selectedOptions={itemSelectedOptions}
                      quantity={itemQuantity}
                      notes={itemNotes}
                      onConfirm={handleAddToCart}
                      onBack={handleItemConfigBack}
                    />
                  )}

                  {viewState === "edit-item" && selectedItem && (
                    <RegisterItemConfigView
                      key={selectedItem._id}
                      item={selectedItem}
                      optionGroups={optionGroups}
                      isOptionsLoading={isOptionGroupsLoading && optionGroups.length === 0}
                      selectedOptions={itemSelectedOptions}
                      quantity={itemQuantity}
                      notes={itemNotes}
                      onConfirm={handleUpdateCartItem}
                      onBack={handleEditItemBack}
                      confirmLabel={t('register.setMenus.save')}
                    />
                  )}
                </div>

                {/* Desktop Order Sidebar - Hidden on mobile */}
                {(viewState === "categories" || viewState === "items" || viewState === "item-config" || viewState === "edit-item" || isMenuView) && (
                  <div className="hidden md:block">
                    <RegisterOrderSummary
                      cart={cart}
                      subtotal={subtotal}
                      tax={tax}
                      total={total}
                      tableNumber={selectedTableNumber}
                      numberOfGuests={numberOfGuests}
                      onUpdateQuantity={updateQuantity}
                      onRemoveItem={removeFromCart}
                      onEditItem={handleEditCartItem}
                      onCheckout={handleTableSaleCheckout}
                      onSendOrder={handleSendOrder}
                      formatCurrency={formatCurrency}
                      isCheckoutPending={isCreatingOrder}
                      hidePagarButton={isFromSessionModal}
                      autoSendEnabled={autoSendWithoutConfirmation}
                    />
                  </div>
                )}

                {/* Mobile Bottom Bar - Only on mobile */}
                {(viewState === "categories" || viewState === "items" || viewState === "menus") && cart.length > 0 && (
                  <button
                    onClick={() => setPedidoPanelOpen(!pedidoPanelOpen)}
                    className="md:hidden fixed bottom-16 left-0 right-0 z-40 bg-gradient-to-r from-orange-500 to-red-500 text-white shadow-lg transition flex items-center justify-between px-4 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <IconShoppingCart className="h-5 w-5" />
                      <div className="text-left">
                        <div className="text-sm font-medium">
                          {`${cart.length} ${cart.length === 1 ? t('register.cart.item') : t('register.cart.items')}`}
                        </div>
                        <div className="text-xs opacity-90">
                          {formatCurrency(total)}
                        </div>
                      </div>
                    </div>
                    <div className="text-sm font-semibold">
                      {t('register.cart.viewOrder')}
                    </div>
                  </button>
                )}

                {/* Mobile Bottom Sliding Pedido Panel */}
                {(viewState === "categories" || viewState === "items" || viewState === "menus") && (
                  <>
                    {/* Backdrop */}
                    {pedidoPanelOpen && (
                      <div
                        className="md:hidden fixed inset-0 bg-black/40 z-[45] transition-opacity"
                        onClick={() => setPedidoPanelOpen(false)}
                      />
                    )}

                    {/* Sliding Panel */}
                    <div
                      className={`
                        md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white dark:bg-[var(--color-card)] border-t border-gray-200 dark:border-[var(--color-border)] shadow-2xl
                        transition-transform duration-300 ease-out
                        ${pedidoPanelOpen ? "translate-y-0" : "translate-y-full"}
                        h-[85vh] flex flex-col
                      `}
                    >
                      {/* Drag Handle */}
                      <div
                        className="flex items-center justify-center py-2 cursor-pointer"
                        onClick={() => setPedidoPanelOpen(!pedidoPanelOpen)}
                      >
                        <div className="w-12 h-1 bg-gray-300 rounded-full" />
                      </div>

                      {/* Panel Content */}
                      <div className="flex-1 overflow-hidden flex flex-col min-h-0">
                        <RegisterOrderSummary
                          cart={cart}
                          subtotal={subtotal}
                          tax={tax}
                          total={total}
                          tableNumber={selectedTableNumber}
                          numberOfGuests={numberOfGuests}
                          onUpdateQuantity={updateQuantity}
                          onRemoveItem={removeFromCart}
                          onEditItem={(index) => {
                            setPedidoPanelOpen(false)
                            handleEditCartItem(index)
                          }}
                          onCheckout={() => {
                            setPedidoPanelOpen(false)
                            handleTableSaleCheckout()
                          }}
                          onSendOrder={handleSendOrder}
                          formatCurrency={formatCurrency}
                          isCheckoutPending={isCreatingOrder}
                          hidePagarButton={isFromSessionModal}
                          autoSendEnabled={autoSendWithoutConfirmation}
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </TabsContent>

          {/* Orders View Tab */}
          <TabsContent value="orders" className="h-full m-0 p-0 flex flex-col">
            <RegisterOrdersList 
              restaurantId={selectedRestaurant._id} 
              initialSearchQuery={ordersTabSearchQuery}
              onSearchChange={(value) => {
                // Clear ordersTabSearchQuery when user manually clears the search
                // This prevents it from being restored when switching tabs
                if (value === "") {
                  setOrdersTabSearchQuery("")
                }
              }}
              onOrderClick={(orderId, openPayment) => {
                setSelectedOrderId(orderId)
                setOpenPaymentOnMount(openPayment ?? false)
                setOrderModalOpen(true)
              }}
            />
          </TabsContent>

          {/* New Sale Tab */}
          <TabsContent value="new-sale" className="h-full m-0 p-0 flex flex-col">
            <div className="flex-1 min-h-0 flex flex-col md:flex-row bg-white relative">
              {/* Category Sidebar - Desktop only, LEFT side */}
              {(viewState === "categories" || viewState === "tables" || viewState === "items" || viewState === "item-config" || viewState === "edit-item" || isMenuView) && (
                <RegisterCategorySidebar
                    hasMenus={menus.length > 0}
                    menusActive={isMenuView}
                    onMenusSelect={handleMenusClick}
                  categories={categories}
                  activeCategoryId={activeSidebarCategoryId}
                  onCategorySelect={handleSidebarCategorySelect}
                />
              )}

              {/* Main Content Area */}
              <div className="flex-1 min-h-0 flex flex-col min-w-0 overflow-hidden">
                {(viewState === "categories" || viewState === "tables") && (
                    <RegisterCategoryView
                      onMenusClick={menus.length > 0 ? handleMenusClick : undefined}
                      categories={categories}
                      onCategoryClick={handleCategoryClick}
  
                      onItemClick={handleItemClick}

                      onBack={handleNewSaleCategoryBack}
                    onAddWildcard={handleAddWildcard}
                      preparationZones={preparationZones}
                      tableNumber={selectedTableNumber}
                      numberOfGuests={numberOfGuests}
                      showBackButton={false}
                      hasBottomBar={cart.length > 0}
                      recentItems={recentItems}
                      onOpenWildcardDialog={openWildcardQuickDialog}
                      selectedParentCategory={selectedParentCategory}
                      onParentCategoryChange={setSelectedParentCategory}
                    />
                  )}

                {menuViews}

                {viewState === "items" && (
                  <RegisterItemsView
                    items={filteredItems}
                    isLoading={menuLoading}
                    searchQuery={searchQuery}
                    onSearchChange={setSearchQuery}
                    onItemClick={handleItemClick}
                    onOpenWildcardDialog={openWildcardQuickDialog}
                    onBack={handleItemsBack}
                    categoryName={selectedCategoryName}
                    hasBottomBar={cart.length > 0}
                  />
                )}

                {viewState === "item-config" && selectedItem && (
                  <RegisterItemConfigView
                    key={selectedItem._id}
                    item={selectedItem}
                    optionGroups={optionGroups}
                    isOptionsLoading={isOptionGroupsLoading && optionGroups.length === 0}
                    selectedOptions={itemSelectedOptions}
                    quantity={itemQuantity}
                    notes={itemNotes}
                    onConfirm={handleAddToCart}
                    onBack={handleItemConfigBack}
                  />
                )}

                {viewState === "edit-item" && selectedItem && (
                  <RegisterItemConfigView
                    key={selectedItem._id}
                    item={selectedItem}
                    optionGroups={optionGroups}
                    isOptionsLoading={isOptionGroupsLoading && optionGroups.length === 0}
                    selectedOptions={itemSelectedOptions}
                    quantity={itemQuantity}
                    notes={itemNotes}
                    onConfirm={handleUpdateCartItem}
                    onBack={handleEditItemBack}
                    confirmLabel={t('register.setMenus.save')}
                  />
                )}
              </div>

              {/* Desktop Order Sidebar - Hidden on mobile */}
              {(viewState === "categories" || viewState === "tables" || viewState === "items" || viewState === "item-config" || viewState === "edit-item" || isMenuView) && (
                <div className="hidden md:block">
                  <RegisterOrderSummary
                    cart={cart}
                    subtotal={subtotal}
                    tax={tax}
                    total={total}
                    tableNumber={selectedTableNumber}
                    numberOfGuests={numberOfGuests}
                    onUpdateQuantity={updateQuantity}
                    onRemoveItem={removeFromCart}
                    onEditItem={handleEditCartItem}
                    onCheckout={handleNewSaleCheckout}
                    onSendOrder={handleSendNewSaleOrder}
                    formatCurrency={formatCurrency}
                    activeOrders={[]}
                    orderType={orderType}
                    onOrderTypeChange={setOrderType}
                    customerName={customerName}
                    onCustomerNameChange={setCustomerName}
                    isCheckoutPending={isCreatingOrder}
                    autoSendEnabled={autoSendWithoutConfirmation}
                  />
                </div>
              )}

              {/* Mobile Bottom Bar - Only on mobile */}
              {(viewState === "categories" || viewState === "tables" || viewState === "items" || viewState === "menus") && cart.length > 0 && (
                <button
                  onClick={() => setPedidoPanelOpen(!pedidoPanelOpen)}
                  className="md:hidden fixed bottom-16 left-0 right-0 z-40 bg-gradient-to-r from-orange-500 to-red-500 text-white shadow-lg transition flex items-center justify-between px-4 py-3"
                >
                  <div className="flex items-center gap-3">
                    <IconShoppingCart className="h-5 w-5" />
                    <div className="text-left">
                      <div className="text-sm font-medium">
                        {cart.length > 0 ? `${cart.length} ${cart.length === 1 ? t('register.cart.item') : t('register.cart.items')}` : t('register.cart.viewOrder')}
                      </div>
                      <div className="text-xs opacity-90">
                        {formatCurrency(total)}
                      </div>
                    </div>
                  </div>
                  <div className="text-sm font-semibold">
                    {t('register.cart.viewOrder')}
                  </div>
                </button>
              )}

              {/* Mobile Bottom Sliding Pedido Panel */}
              {(viewState === "categories" || viewState === "tables" || viewState === "items" || viewState === "menus") && (
                <>
                  {/* Backdrop */}
                  {pedidoPanelOpen && (
                    <div
                      className="md:hidden fixed inset-0 bg-black/40 z-[45] transition-opacity"
                      onClick={() => setPedidoPanelOpen(false)}
                    />
                  )}

                  {/* Sliding Panel */}
                  <div
                    className={`
                      md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white dark:bg-[var(--color-card)] border-t border-gray-200 dark:border-[var(--color-border)] shadow-2xl
                      transition-transform duration-300 ease-out
                      ${pedidoPanelOpen ? "translate-y-0" : "translate-y-full"}
                      h-[85vh] flex flex-col
                    `}
                  >
                    {/* Drag Handle */}
                    <div
                      className="flex items-center justify-center py-2 cursor-pointer"
                      onClick={() => setPedidoPanelOpen(!pedidoPanelOpen)}
                    >
                      <div className="w-12 h-1 bg-gray-300 rounded-full" />
                    </div>

                    {/* Panel Content */}
                    <div className="flex-1 overflow-hidden flex flex-col min-h-0">
                      <RegisterOrderSummary
                        cart={cart}
                        subtotal={subtotal}
                        tax={tax}
                        total={total}
                        tableNumber={selectedTableNumber}
                        numberOfGuests={numberOfGuests}
                        onUpdateQuantity={updateQuantity}
                        onRemoveItem={removeFromCart}
                        onEditItem={(index) => {
                          setPedidoPanelOpen(false)
                          handleEditCartItem(index)
                        }}
                        onCheckout={async () => {
                          setPedidoPanelOpen(false)
                          await handleNewSaleCheckout()
                        }}
                        onSendOrder={async () => {
                          setPedidoPanelOpen(false)
                          await handleSendNewSaleOrder()
                        }}
                        formatCurrency={formatCurrency}
                        activeOrders={[]}
                        orderType={orderType}
                        onOrderTypeChange={setOrderType}
                        customerName={customerName}
                        onCustomerNameChange={setCustomerName}
                        isCheckoutPending={isCreatingOrder}
                        autoSendEnabled={autoSendWithoutConfirmation}
                      />
                    </div>
                  </div>
                </>
              )}
            </div>
          </TabsContent>
        </div>

        {/* Bottom Navigation */}
        <div className="border-t border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)]">
          <TabsList className="w-full h-16 bg-transparent p-0 grid grid-cols-3">
            <TabsTrigger
              value="tables"
              className="h-full rounded-none font-semibold bg-gray-100 dark:bg-[var(--color-muted)] text-gray-500 dark:text-muted-foreground data-[state=active]:bg-gradient-to-r data-[state=active]:from-orange-500 data-[state=active]:to-red-500 data-[state=active]:text-white data-[state=active]:shadow-none"
              onClick={async () => {
                const flushed = await flushAutoSendTableOrderOnClose()
                if (autoSendWithoutConfirmation && tableCart.length > 0 && !flushed) {
                  return
                }
                if (!flushed && tableCart.length === 0) {
                  void maybeCloseEmptySession(activeSessionId || selectedSessionId)
                }
                // Always reset to table grid, even if already on tables tab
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
              }}
            >
              {t('register.tabs.tables')}
            </TabsTrigger>
            <TabsTrigger
              value="orders"
              className="h-full rounded-none font-semibold bg-gray-100 dark:bg-[var(--color-muted)] text-gray-500 dark:text-muted-foreground data-[state=active]:bg-gradient-to-r data-[state=active]:from-orange-500 data-[state=active]:to-red-500 data-[state=active]:text-white data-[state=active]:shadow-none"
            >
              {t('register.tabs.orders')}
            </TabsTrigger>
            <TabsTrigger
              value="new-sale"
              className="h-full rounded-none font-semibold bg-gray-100 dark:bg-[var(--color-muted)] text-gray-500 dark:text-muted-foreground data-[state=active]:bg-gradient-to-r data-[state=active]:from-orange-500 data-[state=active]:to-red-500 data-[state=active]:text-white data-[state=active]:shadow-none"
            >
              {t('register.tabs.newSale')}
            </TabsTrigger>
          </TabsList>
        </div>
      </Tabs>

      {/* Guest Selection Modal */}
      {guestModalOpen && (
        <GuestModal
          open={guestModalOpen}
          onOpenChange={setGuestModalOpen}
          tableNumber={selectedTableNumber}
          onSelect={handleGuestSelect}
        />
      )}

      {/* Session Detail Modal */}
      {sessionModalOpen && selectedSessionId && (
        <SessionDetailModal
          open={sessionModalOpen}
          onOpenChange={(open) => {
          const closingSessionId = selectedSessionId
          setSessionModalOpen(open)
          if (!open) {
            const shouldSkipAutoClose = skipNextSessionModalAutoCloseRef.current
            skipNextSessionModalAutoCloseRef.current = false
            setSelectedSessionId(null)
            if (!shouldSkipAutoClose) {
              // When closing the session detail manually, always return
              // to the general tables grid instead of stale order-creation state.
              setActiveTab("tables")
              setViewState("tables")
              setSelectedTableId(null)
              setSelectedTableNumber(null)
              setNumberOfGuests(null)
              setSelectedCategory(null)
              setSelectedParentCategory(null)
              setSearchQuery("")
              setActiveSessionId(null)
              setIsFromSessionModal(false)
              void maybeCloseEmptySession(closingSessionId)
            }
          }
          }}
          sessionId={selectedSessionId}
          restaurantName={selectedRestaurant?.name}
          taxRate={selectedRestaurant?.default_vat_rate ?? 10}
          restaurantPaymentSettings={registerPaymentSettings}
          prefetchedTables={tables}
          prefetchedActiveSessions={activeSessions?.sessions || []}
          onNewSale={(tableId, sessionId, guests) => {
          skipNextSessionModalAutoCloseRef.current = true
          // Handle new sale from session modal
          // Preserve the session ID for order creation
          setActiveSessionId(sessionId ?? selectedSessionId ?? null)
          setIsFromSessionModal(true) // Track that we came from session modal (hide Pagar button)

          if (tableId) {
            const table = tables.find((t: { _id: string }) => t._id === tableId)
            if (table) {
              setSelectedTableId(table._id)
              setSelectedTableNumber(table.table_number.toString())
              setNumberOfGuests(guests ?? null)
              setViewState("categories")
              setActiveTab("tables")
            }
          } else {
            // No table ID, start new sale
            setViewState("categories")
            setActiveTab("new-sale")
          }
          }}
          onOrderClick={(orderId, openPayment) => {
          // Open order detail modal
          setSelectedOrderId(orderId)
          setOpenPaymentOnMount(openPayment ?? false)
          setOrderModalOpen(true)
          }}
        />
      )}

      {/* Order Detail Modal */}
      {orderModalOpen && selectedOrderId && (
        <OrderDetailFullscreen
          orderId={selectedOrderId}
          restaurantId={selectedRestaurant?._id}
          restaurantPaymentSettings={registerPaymentSettings}
          prefetchedPreparationZones={preparationZones.length > 0 ? preparationZones : undefined}
          openPaymentOnMount={openPaymentOnMount}
          onClose={() => {
            setOrderModalOpen(false)
            setSelectedOrderId(null)
            setOpenPaymentOnMount(false)
          }}
          onPaymentSuccess={() => {
            // Convex provides real-time updates automatically
            // No manual cache invalidation needed
          }}
        />
      )}

      {/* New Sale Payment Dialog - order is created only after payment confirmation */}
      {newSalePaymentOpen && (
        <DirectPaymentDialog
          open={newSalePaymentOpen}
          onOpenChange={(open) => {
          setNewSalePaymentOpen(open)
          if (!open) {
            // User cancelled - clear pending state, no order created
            setPendingNewSaleOrderItems(null)
            setPendingNewSaleTotal(0)
            setNewSaleCashCents(0)
            setNewSalePaymentMethod("card")
          }
          }}
          totalAmount={pendingNewSaleTotal}
          paymentMethod={newSalePaymentMethod}
          onPaymentMethodChange={setNewSalePaymentMethod}
          cashReceivedCents={newSaleCashCents}
          onCashReceivedChange={setNewSaleCashCents}
          isPending={isProcessingNewSalePayment}
          onConfirm={handleNewSalePaymentConfirm}
        />
      )}

      {/* Quick Personalized Item Dialog */}
      {isWildcardQuickDialogOpen && (
        <Dialog
          open={isWildcardQuickDialogOpen}
          onOpenChange={(open) => {
          setIsWildcardQuickDialogOpen(open)
          if (!open) {
            setWildcardQuickName("")
            setWildcardQuickPrice("")
            setWildcardQuickQuantity(1)
            setWildcardQuickZoneId(undefined)
          }
          }}
        >
        <DialogContent className="max-w-md bg-white dark:bg-[var(--color-card)]">
          <DialogHeader>
            <DialogTitle>{t('register.wildcard.title')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label htmlFor="wildcard-name" className="text-sm font-medium text-gray-700 dark:text-foreground">
                {t('register.wildcard.name')}
              </label>
              <Input
                id="wildcard-name"
                placeholder={t('register.wildcard.quickNamePlaceholder')}
                value={wildcardQuickName}
                onChange={(e) => setWildcardQuickName(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="wildcard-price" className="text-sm font-medium text-gray-700 dark:text-foreground">
                {t('register.wildcard.price')}
              </label>
              <Input
                id="wildcard-price"
                inputMode="decimal"
                placeholder="0.00"
                value={wildcardQuickPrice}
                onChange={(e) => {
                  const nextValue = e.target.value.replace(",", ".")
                  if (nextValue === "" || /^\d*\.?\d*$/.test(nextValue)) {
                    setWildcardQuickPrice(nextValue)
                  }
                }}
              />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 dark:text-foreground">
                {t('register.itemConfig.quantity')}
              </label>
              <div className="mt-1 flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 w-9 p-0"
                  onClick={() => setWildcardQuickQuantity((prev: number) => Math.max(1, prev - 1))}
                >
                  -
                </Button>
                <div className="w-10 text-center font-semibold text-gray-900 dark:text-foreground">
                  {wildcardQuickQuantity}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 w-9 p-0"
                  onClick={() => setWildcardQuickQuantity((prev: number) => prev + 1)}
                >
                  +
                </Button>
              </div>
            </div>
            {preparationZones.length > 0 && (
              <div>
                <label className="text-sm font-medium text-gray-700 dark:text-foreground">
                  {t('register.wildcard.zone')}
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {preparationZones.map((zone: { _id: string; name: string }) => (
                    <Button
                      key={zone._id}
                      type="button"
                      variant={wildcardQuickZoneId === zone._id ? "default" : "outline"}
                      size="sm"
                      onClick={() =>
                        setWildcardQuickZoneId((prev: string | undefined) => (prev === zone._id ? undefined : zone._id))
                      }
                    >
                      {zone.name}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              variant="outline"
              onClick={() => setIsWildcardQuickDialogOpen(false)}
            >
              {t('register.actions.cancel')}
            </Button>
            <Button
              onClick={() => {
                void handleAddWildcardFromDialog()
              }}
              disabled={!wildcardQuickPrice || Number.parseFloat(wildcardQuickPrice.replace(",", ".")) <= 0}
            >
              {t('register.itemConfig.addToCart')}
            </Button>
          </DialogFooter>
        </DialogContent>
        </Dialog>
      )}

      {/* Stock Warning Dialog */}
      {stockWarningOpen && (
        <StockWarningDialog
          open={stockWarningOpen}
          onOpenChange={(open) => {
          setStockWarningOpen(open)
          if (!open) {
            // Reset pending actions when dialog closes
            setPendingAddToCart(null)
            setStockWarningShortages([])
            setStockWarningItemName("")
          }
          }}
          itemName={stockWarningItemName}
          shortages={stockWarningShortages}
          onConfirm={handleStockWarningConfirm}
          onCancel={handleStockWarningCancel}
        />
      )}
    </div>
  )
}

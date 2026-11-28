"use client"

/* eslint-disable @typescript-eslint/no-explicit-any */

import { dateFnsLocale } from "@/lib/utils/date-fns-locale"
import { msg } from "@/lib/i18n/msg"
import { ArrowLeft, Users, ShoppingBag, CheckCircle2, Clock, Copy, Link2, X, Printer, QrCode, ArrowRightLeft, Trash2, Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatDistanceToNow } from "date-fns"
import { cn } from "@/lib/utils"
import { groupMenuLines } from "@/components/register/menu-lines"
import { formatCurrency } from "@/lib/utils/currency"
import { toast } from "sonner"
import { QRCode } from "@/components/kibo-ui/qr-code"
import { generateQRCodeURL } from "@/lib/utils/qr-code"
import {
  getSettlementBadges,
  getSettlementBreakdown,
} from "@/lib/utils/internal-consumption"
import { renderSessionDetailDialogs } from "./session-detail-dialogs"
import type { SessionOrderItem } from "./session-detail"

export function renderSessionDetail(ctx: any) {
  const {
    activeMemberCount,
    canDeleteOrderParts,
    combinedLineItems,
    getStatusBadgeClass,
    getStatusButtonConfig,
    getStatusLabel,
    handleCloseSession,
    handleMarkAllPaid,
    handleNewSale,
    handleOrderDetailClick,
    handlePrintCuenta,
    handleRemoveSessionItem,
    isApplyingSessionDiscount,
    isClosing,
    isCombinedBillMode,
    isRemovingLine,
    isStartingNewSale,
    isUpdatingExpectedGuests,
    isUpdating,
    locale,
    members,
    onClose,
    orders,
    qrTokenUuid,
    sessionData,
    setGuestModalOpen,
    setJoinTablesOpen,
    setMoveOrderDialog,
    setMoveSessionDialogOpen,
    setQrModalOpen,
    setSeparateTableDialog,
    setSessionDiscountDialogOpen,
    table,
    totalAmount,
    totalDiscount,
    tp,
    unpaidAmount,
    unpaidAmountByOrderId,
  } = ctx

  const maxGuests = sessionData.expected_guests ?? table?.capacity
  const guestCountDisplay =
    maxGuests && maxGuests > 0 ? `${activeMemberCount}/${maxGuests}` : `${activeMemberCount}`

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-[var(--color-card)] rounded-xl p-3 sm:p-4 lg:p-5 border border-gray-200 dark:border-[var(--color-border)] shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:gap-6">
          {/* Left side: Back button */}
          <div className="flex items-center">
            <Button
              variant="ghost"
              onClick={onClose}
              className="px-3 sm:px-5"
              size="sm"
            >
              <ArrowLeft className="h-4 w-4 sm:h-5 sm:w-5 mr-1 sm:mr-2" />
              <span className="hidden sm:inline">{tp("session.back")}</span>
            </Button>
          </div>

          {/* Right side: Action buttons - Grid on mobile, flex row on desktop */}
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2 lg:ml-auto lg:flex lg:flex-wrap lg:justify-end lg:items-stretch lg:gap-2 xl:gap-2.5">
            <Button
              onClick={handleNewSale}
              disabled={isStartingNewSale}
              className={cn(
                "h-[58px] sm:h-[66px] lg:h-[66px] px-3 sm:px-4 lg:px-[22px] text-xs sm:text-sm lg:text-sm font-semibold text-white flex-col gap-0.5 [&_svg]:!size-4 sm:[&_svg]:!size-5 lg:min-w-[132px] transition active:scale-[0.98]",
                isStartingNewSale
                  ? "bg-green-500 cursor-wait"
                  : "bg-green-600 hover:bg-green-700"
              )}
            >
              <ShoppingBag className={isStartingNewSale ? "animate-pulse" : ""} />
              <span className="whitespace-nowrap">{isStartingNewSale ? tp("session.opening") : tp("session.sale")}</span>
            </Button>

            <Button
              onClick={handlePrintCuenta}
              disabled={unpaidAmount === 0}
              variant="outline"
              className="h-[58px] sm:h-[66px] lg:h-[66px] px-3 sm:px-4 lg:px-[22px] text-xs sm:text-sm lg:text-sm font-semibold flex-col gap-0.5 [&_svg]:!size-4 sm:[&_svg]:!size-5 border-2 border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50 lg:min-w-[132px]"
            >
              <Printer />
              <span className="whitespace-nowrap">{tp("session.bill")}</span>
            </Button>

            <Button
              onClick={() => setSessionDiscountDialogOpen(true)}
              disabled={unpaidAmount === 0 || isApplyingSessionDiscount}
              variant="outline"
              className="h-[58px] sm:h-[66px] lg:h-[66px] px-3 sm:px-4 lg:px-[22px] text-xs sm:text-sm lg:text-sm font-semibold flex-col gap-0.5 [&_svg]:!size-4 sm:[&_svg]:!size-5 border-2 border-orange-300 text-orange-700 hover:bg-orange-50 dark:hover:bg-orange-950/20 dark:border-orange-800 disabled:opacity-50 lg:min-w-[132px]"
            >
              <span className="text-lg leading-none">%</span>
              <span className="whitespace-nowrap">{tp("common.discount")}</span>
            </Button>

            <Button
              onClick={handleMarkAllPaid}
              disabled={unpaidAmount === 0}
              className={cn(
                "h-[58px] sm:h-[66px] lg:h-[66px] px-3 sm:px-4 lg:px-[22px] text-xs sm:text-sm lg:text-sm font-semibold text-white disabled:opacity-100 disabled:cursor-default flex-col gap-0.5 [&_svg]:!size-4 sm:[&_svg]:!size-5 lg:min-w-[132px]",
                unpaidAmount > 0 ? "bg-red-600 hover:bg-red-700" : "bg-emerald-600 hover:bg-emerald-700"
              )}
            >
              <CheckCircle2 />
              <span className="whitespace-nowrap">
                {unpaidAmount > 0 ? tp("session.pay") : tp("common.paid")}
              </span>
            </Button>

            <Button
              onClick={handleCloseSession}
              disabled={isClosing}
              variant="outline"
              className="h-[58px] sm:h-[66px] lg:h-[66px] px-3 sm:px-4 lg:px-[22px] text-xs sm:text-sm lg:text-sm font-semibold flex-col gap-0.5 [&_svg]:!size-4 sm:[&_svg]:!size-5 lg:min-w-[132px]"
            >
              <Clock />
              <span className="whitespace-nowrap">
                {isClosing ? tp("session.closing") : tp("session.close")}
              </span>
            </Button>

            {/* Only show Join Tables button for primary sessions */}
            {sessionData.isPrimary !== false && (
              <Button
                onClick={() => setJoinTablesOpen(true)}
                variant="outline"
                className="h-[58px] sm:h-[66px] lg:h-[66px] px-3 sm:px-4 lg:px-[22px] text-xs sm:text-sm lg:text-sm font-semibold flex-col gap-0.5 [&_svg]:!size-4 sm:[&_svg]:!size-5 border-2 border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 lg:min-w-[132px]"
              >
                <Link2 />
                <span className="whitespace-nowrap">{tp("session.join")}</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-lg sm:text-xl font-bold text-gray-900 dark:text-foreground">
            {tp("session.table", { number: table?.table_number || "N/A" })}
          </h2>
          {sessionData.linkedTables && sessionData.linkedTables.length > 0 && (
            <div className="flex items-center gap-1 flex-wrap">
              {sessionData.linkedTables.map((lt: { _id: string; table_number: string }) => (
                <span
                  key={lt._id}
                  className="inline-flex items-center gap-1 text-sm sm:text-base font-medium text-gray-500 dark:text-muted-foreground bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded-md group"
                >
                  <span>+ {lt.table_number}</span>
                  <button
                    onClick={() => setSeparateTableDialog({
                      open: true,
                      tableId: lt._id,
                      tableNumber: lt.table_number,
                    })}
                    className="ml-0.5 p-0.5 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 opacity-60 hover:opacity-100 transition-opacity"
                    title={tp("session.separateTable", { number: lt.table_number })}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setMoveSessionDialogOpen(true)}
          className="h-9 px-3.5 text-xs"
        >
          <ArrowRightLeft className="h-3.5 w-3.5 mr-1.5" />
          {tp("session.moveTable")}
        </Button>
      </div>

      <div className="flex flex-col lg:grid lg:grid-cols-4 gap-4 lg:gap-6">
        {/* Mobile: Summary bar with total and pending */}
        <div className="lg:hidden flex items-center justify-between bg-white dark:bg-[var(--color-card)] rounded-xl p-4 border border-gray-200 dark:border-[var(--color-border)] shadow-sm">
          <div className="flex items-center gap-4 min-w-0">
            <div className="min-w-0">
              <span className="text-xs text-gray-500 dark:text-muted-foreground">{tp("session.total")}</span>
              <p className="text-2xl font-bold text-gray-900 dark:text-foreground">{formatCurrency(totalAmount)}</p>
              {totalDiscount > 0 && (
                <p className="text-xs font-semibold text-orange-500">{tp("session.discountShort", { amount: formatCurrency(totalDiscount) })}</p>
              )}
            </div>
            {unpaidAmount > 0 && (
              <div className="shrink-0">
                <span className="text-xs text-gray-500 dark:text-muted-foreground">{tp("session.pending")}</span>
                <p className="text-xl font-bold text-warning">{formatCurrency(unpaidAmount)}</p>
              </div>
            )}
          </div>
          <div className="flex items-center gap-3">
            {/* QR button - opens modal */}
            {qrTokenUuid && (
              <button
                onClick={() => setQrModalOpen(true)}
                className="p-2 rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
              >
                <QrCode className="h-5 w-5 text-gray-600 dark:text-gray-400" />
              </button>
            )}
            <div className="flex items-center gap-2 text-gray-500 dark:text-muted-foreground">
              <Users className="h-4 w-4" />
              <span className="text-lg font-semibold">{guestCountDisplay}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setGuestModalOpen(true)}
                disabled={isUpdatingExpectedGuests}
                className="h-7 w-7 text-gray-500 hover:text-gray-700 dark:text-muted-foreground dark:hover:text-foreground"
                title={tp("session.editGuests")}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>

        {/* Desktop Sidebar - Members and Payment Info */}
        <div className="hidden lg:flex lg:flex-col gap-4">
          {/* Members Section with count integrated - only show active members */}
          <div className="bg-white dark:bg-[var(--color-card)] rounded-xl p-4 border border-gray-200 dark:border-[var(--color-border)] shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-1">
                <h3 className="text-sm font-medium text-gray-600 dark:text-muted-foreground flex items-center gap-2">
                  <Users className="h-4 w-4 text-muted-foreground" />
                  {tp("session.guests")}
                </h3>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setGuestModalOpen(true)}
                  disabled={isUpdatingExpectedGuests}
                  className="h-7 w-7 text-gray-500 hover:text-gray-700 dark:text-muted-foreground dark:hover:text-foreground"
                  title={tp("session.editGuests")}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="text-xl font-bold text-gray-900 dark:text-foreground">
                {guestCountDisplay}
              </div>
            </div>
            <div className="space-y-2">
              {members.filter((m: { is_active?: boolean }) => m.is_active).map((member: { _id: string; is_host?: boolean }, index: number) => (
                <div
                  key={String(member._id)}
                  className="flex items-center justify-between p-2 bg-gray-50 dark:bg-[var(--color-muted)] rounded-lg"
                >
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <div className="h-7 w-7 rounded-full bg-gray-200 dark:bg-[var(--color-border)] flex items-center justify-center flex-shrink-0">
                      <span className="text-xs font-semibold text-gray-700 dark:text-foreground">{index + 1}</span>
                    </div>
                    <p className="text-xs font-medium text-gray-900 dark:text-foreground">
                      {member.is_host ? tp("session.host") : tp("session.guest")}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Payment Summary Card */}
          <div className="bg-white dark:bg-[var(--color-card)] rounded-xl p-6 border border-gray-200 dark:border-[var(--color-border)] shadow-sm">
            <div className="space-y-4">
              <div>
                <span className="text-sm font-medium text-gray-600 dark:text-muted-foreground block mb-2">{tp("session.accumulatedTotal")}</span>
                <span className="text-2xl font-bold text-gray-900 dark:text-foreground block">{formatCurrency(totalAmount)}</span>
              </div>
              {totalDiscount > 0 && (
                <>
                  <div className="h-px bg-gray-200 dark:bg-[var(--color-border)]" />
                  <div>
                    <span className="text-sm font-medium text-gray-600 dark:text-muted-foreground block mb-2">{tp("common.discount")}</span>
                    <span className="text-xl font-semibold text-orange-500 block">-{formatCurrency(totalDiscount)}</span>
                  </div>
                  <div>
                    <span className="text-sm font-medium text-gray-600 dark:text-muted-foreground block mb-2">{tp("session.collectedTotal")}</span>
                    <span className="text-xl font-semibold text-green-600 dark:text-green-400 block">{formatCurrency(totalAmount - totalDiscount - unpaidAmount)}</span>
                  </div>
                </>
              )}
              {unpaidAmount > 0 && (
                <>
                  <div className="h-px bg-gray-200 dark:bg-[var(--color-border)]" />
                  <div>
                    <span className="text-sm font-medium text-gray-600 dark:text-muted-foreground block mb-2">{tp("session.pendingPayment")}</span>
                    <span className="text-xl font-semibold text-warning block">{formatCurrency(unpaidAmount)}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* QR Code Section - Hidden on mobile, shown in sidebar on desktop */}
          {qrTokenUuid && (
            <div className="hidden lg:block bg-white dark:bg-[var(--color-card)] rounded-xl p-4 sm:p-6 border border-gray-200 dark:border-[var(--color-border)] shadow-sm">
              <div className="flex flex-col items-center gap-4">
                <div className="bg-white p-3 w-48 h-48 lg:w-56 lg:h-56 flex items-center justify-center rounded-lg">
                  <QRCode
                    data={generateQRCodeURL(qrTokenUuid)}
                    robustness="H"
                  />
                </div>
                <div className="flex items-center justify-between w-full gap-3">
                  <div className="flex flex-col">
                    <span className="text-xs text-gray-500 dark:text-muted-foreground mb-1">{tp("session.code")}</span>
                    <span className="text-xl lg:text-2xl font-bold font-mono text-gray-900 dark:text-foreground tracking-wider">
                      {sessionData.session_code}
                    </span>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      try {
                        const qrUrl = generateQRCodeURL(qrTokenUuid)
                        await navigator.clipboard.writeText(qrUrl)
                        toast.success(msg("Enlace copiado al portapapeles"))
                      } catch {
                        toast.error(msg("Error al copiar el enlace"))
                      }
                    }}
                    className="flex-shrink-0"
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Orders Section - Main content area */}
        <div className="lg:col-span-3 space-y-4">
          {orders.length > 0 && isCombinedBillMode ? (
            <div className="bg-white dark:bg-[var(--color-card)] rounded-xl p-4 sm:p-6 border-2 border-gray-200 dark:border-[var(--color-border)] shadow-md overflow-hidden">
              <div className="border-b border-gray-200 dark:border-[var(--color-border)] pb-4 mb-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-foreground">
                      {tp("session.combinedBill")}
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-muted-foreground mt-1">
                      {tp("session.ordersInSession", { count: orders.length })}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-gray-500 dark:text-muted-foreground">
                      {tp("session.billTotal")}
                    </p>
                    <p className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-foreground">
                      {formatCurrency(Math.max(0, totalAmount - totalDiscount))}
                    </p>
                    {unpaidAmount > 0 && (
                      <p className="text-xs font-semibold text-warning mt-1">
                        {tp("session.pendingAmount", { amount: formatCurrency(unpaidAmount) })}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-3 min-w-0">
                {combinedLineItems.length > 0 ? (
                  combinedLineItems.map((item: any) => {
                    const isStructuredMenu = item.isStructuredMenu || false
                    const hasCourses = (item.courses?.length || 0) > 0

                    const settlement = getSettlementBreakdown({
                      partialPaymentId: item.partial_payment_id,
                      paymentStatus: item.payment_status,
                      paidQuantity: item.paid_quantity,
                      internalConsumptionQuantity:
                        item.internal_consumption_quantity,
                      quantity: item.quantity,
                    })
                    const itemIsPartial =
                      settlement.settledQuantity > 0 &&
                      settlement.unpaidQuantity > 0
                    const itemRemainingQty = settlement.unpaidQuantity

                    return (
                      <div
                        key={`${item.sourceOrderId}-${item.id}`}
                        className="border-l-2 border-gray-300 dark:border-[var(--color-border)] pl-3 py-1"
                      >
                        <div className="flex items-start gap-2">
                          <span className="text-lg font-semibold text-gray-900 dark:text-foreground min-w-[2.5rem]">
                            {itemIsPartial ? (
                              <>
                                {itemRemainingQty}
                                <span className="text-xs text-gray-400">/{item.quantity}</span>×
                              </>
                            ) : (
                              <>{item.quantity}×</>
                            )}
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-lg text-gray-900 dark:text-foreground">
                                {item.itemName}
                              </p>
                              <span className="px-1.5 py-0.5 text-xs font-medium bg-gray-100 text-gray-700 dark:bg-[var(--color-muted)] dark:text-foreground rounded">
                                {tp("session.order", { code: String(item.sourceOrderCode) })}
                              </span>
                              <span
                                className={cn(
                                  "px-1.5 py-0.5 text-xs font-medium rounded",
                                  getStatusBadgeClass(item.sourceOrderStatus)
                                )}
                              >
                                {getStatusLabel(item.sourceOrderStatus)}
                              </span>
                              {getSettlementBadges({
                                partialPaymentId: item.partial_payment_id,
                                paymentStatus: item.payment_status,
                                paidQuantity: item.paid_quantity,
                                internalConsumptionQuantity:
                                  item.internal_consumption_quantity,
                                quantity: item.quantity,
                              }).map((badge) => (
                                <span
                                  key={`${item.sourceOrderId}-${item.id}-${badge.key}`}
                                  className={cn(
                                    "px-1.5 py-0.5 text-xs font-medium rounded",
                                    badge.className
                                  )}
                                >
                                  {badge.label}
                                </span>
                              ))}
                            </div>
                            {item.specialInstructions && (
                              <p className="text-sm text-gray-600 dark:text-muted-foreground italic mt-0.5">
                                {item.specialInstructions}
                              </p>
                            )}

                            {!isStructuredMenu &&
                              item.selectedOptions &&
                              item.selectedOptions.length > 0 && (
                                <div className="mt-2 space-y-1 pl-2 border-l-2 border-gray-300 dark:border-[var(--color-border)]">
                                  {item.selectedOptions.map((opt: any, idx: number) => (
                                    <div
                                      key={idx}
                                      className="flex justify-between items-center py-0.5"
                                    >
                                      <div className="flex-1">
                                        <span className="text-sm font-medium text-gray-700 dark:text-foreground">
                                          {opt.groupName}:
                                        </span>
                                        <span className="text-sm text-gray-600 dark:text-muted-foreground ml-1">
                                          {opt.optionName}
                                          {opt.quantity > 1 && ` (×${opt.quantity})`}
                                        </span>
                                      </div>
                                      {opt.priceAdjustment > 0 && (
                                        <span className="text-sm font-medium text-gray-700 dark:text-foreground ml-4">
                                          +{formatCurrency(opt.priceAdjustment * opt.quantity)}
                                        </span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                            {isStructuredMenu && hasCourses && (
                              <div className="mt-1.5 space-y-1.5 pl-2 border-l-2 border-gray-200 dark:border-[var(--color-border)]">
                                {item.courses?.map((course: any, courseIndex: number) => (
                                  <div key={courseIndex}>
                                    <p className="text-sm font-medium text-gray-700 dark:text-foreground mb-0.5">
                                      {course.courseName}
                                    </p>
                                    {course.selectedItems?.map((selectedItem: any, itemIndex: number) => (
                                      <div key={itemIndex} className="ml-2 mb-1">
                                        <p className="text-base text-gray-800 dark:text-foreground">
                                          • {selectedItem.name}
                                        </p>
                                        {selectedItem.options &&
                                          selectedItem.options.length > 0 && (
                                            <div className="ml-4 mt-1 space-y-1 pl-2 border-l-2 border-gray-300 dark:border-[var(--color-border)]">
                                              {selectedItem.options.map((option: any, optionIndex: number) => (
                                                <div
                                                  key={optionIndex}
                                                  className="flex justify-between items-center py-0.5"
                                                >
                                                  <div className="flex-1">
                                                    <span className="text-sm font-medium text-gray-700 dark:text-foreground">
                                                      {option.groupName}:
                                                    </span>
                                                    <span className="text-sm text-gray-600 dark:text-muted-foreground ml-1">
                                                      {option.optionName}
                                                      {option.quantity > 1 &&
                                                        ` (×${option.quantity})`}
                                                    </span>
                                                  </div>
                                                  {option.priceAdjustment > 0 && (
                                                    <span className="text-sm font-medium text-gray-700 dark:text-foreground ml-4">
                                                      +{formatCurrency(
                                                        option.priceAdjustment *
                                                          option.quantity
                                                      )}
                                                    </span>
                                                  )}
                                                </div>
                                              ))}
                                            </div>
                                          )}
                                      </div>
                                    ))}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                          {canDeleteOrderParts && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 shrink-0 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20"
                              disabled={isRemovingLine}
                              onClick={() => void handleRemoveSessionItem(item)}
                              title={tp("session.removeLine")}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </div>
                    )
                  })
                ) : (
                  <p className="text-sm text-gray-500 dark:text-muted-foreground italic">
                    {tp("session.seeDetails")}
                  </p>
                )}
              </div>

              <div className="mt-5 pt-4 border-t border-gray-200 dark:border-[var(--color-border)] space-y-2">
                <p className="text-xs font-medium text-gray-500 dark:text-muted-foreground uppercase tracking-wide">
                  {tp("session.actionsByOrder")}
                </p>
                {orders.map((order: any) => {
                  const orderId = String(order._id)
                  const statusConfig = getStatusButtonConfig({
                    id: orderId,
                    status: order.status || "pending",
                    paymentStatus: order.payment_status || "pending",
                    stripePaymentIntentId: order.stripe_payment_intent_id,
                  })

                  return (
                    <div
                      key={`actions-${orderId}`}
                      className="border border-gray-200 dark:border-[var(--color-border)] rounded-lg p-2.5 flex flex-col sm:flex-row sm:items-center gap-2"
                    >
                      <span className="text-sm font-semibold text-gray-700 dark:text-foreground">
                        {tp("session.order", { code: String(order.order_number ?? order.code ?? "—") })}
                      </span>
                      <div className="sm:ml-auto flex flex-wrap gap-2">
                        <Button
                          onClick={() => handleOrderDetailClick(orderId)}
                          variant="outline"
                          size="sm"
                          className="h-9 px-3 text-xs font-medium"
                        >
                          {tp("session.viewDetails")}
                        </Button>
                        <Button
                          onClick={() =>
                            setMoveOrderDialog({
                              open: true,
                              orderId,
                              targetTableId: "",
                            })
                          }
                          variant="outline"
                          size="sm"
                          className="h-9 px-3 text-xs font-medium"
                        >
                          {tp("session.move")}
                        </Button>
                        <Button
                          onClick={statusConfig.onClick}
                          disabled={statusConfig.disabled ?? isUpdating}
                          variant={statusConfig.variant}
                          size="sm"
                          className={cn(
                            "h-9 px-3 text-xs font-semibold",
                            statusConfig.className
                          )}
                        >
                          <div className="flex items-center gap-1">
                            <span>{statusConfig.label}</span>
                            {statusConfig.paymentStatusLabel && (
                              <span className="text-[10px] font-medium opacity-90">
                                {statusConfig.paymentStatusLabel}
                              </span>
                            )}
                          </div>
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ) : orders.length > 0 ? (
            <>
              {orders.map((order: any) => {
                const orderId = String(order._id)
                const statusConfig = getStatusButtonConfig({
                  id: orderId,
                  status: order.status || "pending",
                  paymentStatus: order.payment_status || "pending",
                  stripePaymentIntentId: order.stripe_payment_intent_id,
                })
                // Order items are fetched separately - for now show order summary
                const orderItems = groupMenuLines<SessionOrderItem>(order.order_items || [])

                return (
                  <div
                    key={orderId}
                    className="bg-white dark:bg-[var(--color-card)] rounded-xl p-4 sm:p-6 border-2 border-gray-200 dark:border-[var(--color-border)] shadow-md transition-shadow overflow-hidden"
                  >
                    {/* Mobile: Stack layout, Desktop: Grid */}
                    <div className="flex flex-col sm:grid sm:gap-4 lg:gap-6" style={{ gridTemplateColumns: 'minmax(80px, auto) 1fr auto' }}>
                      {/* Order metadata - horizontal on mobile, column on desktop */}
                      <div className="flex sm:flex-col items-center sm:items-start gap-2 sm:gap-3 min-w-0 mb-3 sm:mb-0">
                        <span className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-700 dark:text-foreground font-mono tracking-wider">
                          #{order.order_number ?? order.code ?? "—"}
                        </span>
                        <span className="text-lg sm:text-base font-semibold text-gray-900 dark:text-foreground sm:order-last">
                          {(() => {
                            const discount = order.discount_amount ?? 0
                            const effectiveTotal = (order.total_amount ?? 0) - discount
                            const remaining = unpaidAmountByOrderId.get(orderId) ?? 0
                            if (remaining > 0 && remaining < effectiveTotal) {
                              return (
                                <>
                                  {formatCurrency(remaining)}
                                  <span className="text-xs text-gray-400 dark:text-muted-foreground ml-1 line-through">
                                    {formatCurrency(effectiveTotal)}
                                  </span>
                                </>
                              )
                            }
                            if (discount > 0) {
                              return (
                                <>
                                  {formatCurrency(effectiveTotal)}
                                  <span className="text-xs text-gray-400 dark:text-muted-foreground ml-1 line-through">
                                    {formatCurrency(order.total_amount ?? 0)}
                                  </span>
                                </>
                              )
                            }
                            return formatCurrency(order.total_amount ?? 0)
                          })()}
                        </span>
                        <p className="text-xs text-gray-500 dark:text-muted-foreground hidden sm:block">
                          {formatDistanceToNow(new Date(order.created_at), { addSuffix: true, locale: dateFnsLocale(locale) })}
                        </p>
                      </div>

                      {/* Middle column: Order items list */}
                      <div className="space-y-3 min-w-0">
                        {orderItems.length > 0 ? (
                          orderItems.map((item) => {
                            const isStructuredMenu = item.isStructuredMenu || false
                            const hasCourses = (item.courses?.length || 0) > 0

                            const settlement = getSettlementBreakdown({
                              partialPaymentId: item.partial_payment_id,
                              paymentStatus: item.payment_status,
                              paidQuantity: item.paid_quantity,
                              internalConsumptionQuantity:
                                item.internal_consumption_quantity,
                              quantity: item.quantity,
                            })
                            const itemIsPartial =
                              settlement.settledQuantity > 0 &&
                              settlement.unpaidQuantity > 0
                            const itemRemainingQty = settlement.unpaidQuantity

                            return (
                              <div key={item.id} className="border-l-2 border-gray-300 dark:border-[var(--color-border)] pl-3 py-1">
                                <div className="flex items-start gap-2">
                                  <span className="text-lg font-semibold text-gray-900 dark:text-foreground min-w-[2.5rem]">
                                    {itemIsPartial ? (
                                      <>{itemRemainingQty}<span className="text-xs text-gray-400">/{item.quantity}</span>×</>
                                    ) : (
                                      <>{item.quantity}×</>
                                    )}
                                  </span>
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2">
                                      <p className="text-lg text-gray-900 dark:text-foreground">
                                      {item.itemName}
                                    </p>
                                    {getSettlementBadges({
                                      partialPaymentId: item.partial_payment_id,
                                      paymentStatus: item.payment_status,
                                      paidQuantity: item.paid_quantity,
                                      internalConsumptionQuantity:
                                        item.internal_consumption_quantity,
                                      quantity: item.quantity,
                                    }).map((badge) => (
                                      <span
                                        key={`${item.id}-${badge.key}`}
                                        className={cn(
                                          "px-1.5 py-0.5 text-xs font-medium rounded",
                                          badge.className
                                        )}
                                      >
                                        {badge.label}
                                      </span>
                                    ))}
                                    </div>
                                    {item.specialInstructions && (
                                      <p className="text-sm text-gray-600 dark:text-muted-foreground italic mt-0.5">
                                        {item.specialInstructions}
                                      </p>
                                    )}

                                    {/* Regular item options */}
                                    {!isStructuredMenu && item.selectedOptions && item.selectedOptions.length > 0 && (
                                      <div className="mt-2 space-y-1 pl-2 border-l-2 border-gray-300 dark:border-[var(--color-border)]">
                                        {item.selectedOptions.map((opt: any, idx: number) => (
                                          <div key={idx} className="flex justify-between items-center py-0.5">
                                            <div className="flex-1">
                                              <span className="text-sm font-medium text-gray-700 dark:text-foreground">
                                                {opt.groupName}:
                                              </span>
                                              <span className="text-sm text-gray-600 dark:text-muted-foreground ml-1">
                                                {opt.optionName}
                                                {opt.quantity > 1 && ` (×${opt.quantity})`}
                                              </span>
                                            </div>
                                            {opt.priceAdjustment > 0 && (
                                              <span className="text-sm font-medium text-gray-700 dark:text-foreground ml-4">
                                                +{formatCurrency(opt.priceAdjustment * opt.quantity)}
                                              </span>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    )}

                                    {/* Structured menu courses */}
                                    {isStructuredMenu && hasCourses && (
                                      <div className="mt-1.5 space-y-1.5 pl-2 border-l-2 border-gray-200 dark:border-[var(--color-border)]">
                                        {item.courses?.map((course: any, courseIndex: number) => (
                                          <div key={courseIndex}>
                                            <p className="text-sm font-medium text-gray-700 dark:text-foreground mb-0.5">
                                              {course.courseName}
                                            </p>
                                            {course.selectedItems?.map((selectedItem: any, itemIndex: number) => (
                                              <div key={itemIndex} className="ml-2 mb-1">
                                                <p className="text-base text-gray-800 dark:text-foreground">
                                                  • {selectedItem.name}
                                                </p>
                                                {selectedItem.options && selectedItem.options.length > 0 && (
                                                  <div className="ml-4 mt-1 space-y-1 pl-2 border-l-2 border-gray-300 dark:border-[var(--color-border)]">
                                                    {selectedItem.options.map((option: any, optionIndex: number) => (
                                                      <div key={optionIndex} className="flex justify-between items-center py-0.5">
                                                        <div className="flex-1">
                                                          <span className="text-sm font-medium text-gray-700 dark:text-foreground">
                                                            {option.groupName}:
                                                          </span>
                                                          <span className="text-sm text-gray-600 dark:text-muted-foreground ml-1">
                                                            {option.optionName}
                                                            {option.quantity > 1 && ` (×${option.quantity})`}
                                                          </span>
                                                        </div>
                                                        {option.priceAdjustment > 0 && (
                                                          <span className="text-sm font-medium text-gray-700 dark:text-foreground ml-4">
                                                            +{formatCurrency(option.priceAdjustment * option.quantity)}
                                                          </span>
                                                        )}
                                                      </div>
                                                    ))}
                                                  </div>
                                                )}
                                              </div>
                                            ))}
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                  {canDeleteOrderParts && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 shrink-0 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20"
                                      disabled={isRemovingLine}
                                      onClick={() => void handleRemoveSessionItem(item)}
                                      title={tp("session.removeLine")}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  )}
                                </div>
                              </div>
                            )
                          })
                        ) : (
                          <p className="text-sm text-gray-500 dark:text-muted-foreground italic">
                            {tp("session.seeDetails")}
                          </p>
                        )}
                      </div>

                      {/* Right column: Order state */}
                      <div className="flex gap-3 flex-shrink-0 items-stretch mt-3 sm:mt-0">
                        <Button
                          onClick={() => handleOrderDetailClick(orderId)}
                          variant="outline"
                          className="min-h-24 w-[130px] px-3 text-sm font-medium flex-1 sm:flex-none"
                        >
                          {tp("session.viewDetails")}
                        </Button>
                        <Button
                          onClick={() =>
                            setMoveOrderDialog({
                              open: true,
                              orderId,
                              targetTableId: "",
                            })
                          }
                          variant="outline"
                          className="min-h-24 w-[130px] px-3 text-sm font-medium flex-1 sm:flex-none"
                        >
                          {tp("session.move")}
                        </Button>
                        <Button
                          onClick={statusConfig.onClick}
                          disabled={statusConfig.disabled ?? isUpdating}
                          variant={statusConfig.variant}
                          className={cn(
                            "min-h-24 w-[130px] px-4 text-base font-semibold text-center flex-1 sm:flex-none",
                            statusConfig.className
                          )}
                        >
                          <div className="flex flex-col items-center gap-1">
                            <span>{statusConfig.label}</span>
                            {statusConfig.paymentStatusLabel && (
                              <span className="text-sm font-medium opacity-90">
                                {statusConfig.paymentStatusLabel}
                              </span>
                            )}
                          </div>
                        </Button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </>
          ) : (
            <div className="bg-white dark:bg-[var(--color-card)] rounded-xl p-12 border border-gray-200 dark:border-[var(--color-border)] text-center">
              <ShoppingBag className="h-12 w-12 text-gray-300 dark:text-muted-foreground mx-auto mb-3" />
              <p className="text-sm text-gray-500 dark:text-muted-foreground">{tp("session.noOrders")}</p>
            </div>
          )}
        </div>
      </div>

      {renderSessionDetailDialogs(ctx)}
    </div>
  )
}

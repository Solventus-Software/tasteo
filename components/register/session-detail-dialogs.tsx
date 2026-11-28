"use client"

/* eslint-disable @typescript-eslint/no-explicit-any */

import { msg } from "@/lib/i18n/msg"
import type { ReactNode } from "react"
import { AlertTriangle, CheckCircle2, Copy } from "lucide-react"
import { UnifiedPaymentModal } from "@/components/register/unified-payment-modal"
import { JoinTablesModal } from "@/components/register/join-tables-modal"
import { SeparateTableDialog } from "@/components/register/separate-table-dialog"
import { PrintCuentaModal } from "@/components/register/print-cuenta-modal"
import { QRCode } from "@/components/kibo-ui/qr-code"
import { generateQRCodeURL } from "@/lib/utils/qr-code"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/utils/currency"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ApplyDiscountDialog } from "./apply-discount-dialog"
import { GuestModal } from "./guest-modal"

export function renderSessionDetailDialogs(ctx: any) {
  const {
    applySessionDiscount,
    availableTablesForOrderMove,
    availableTablesForSessionMove,
    closeDialogOpen,
    closeSessionAfterPaymentOpen,
    confirmCloseSession,
    guestModalOpen,
    handleExpectedGuestsSelect,
    handleCloseSessionAfterPayment,
    handleMoveOrder,
    handleMoveSession,
    handlePaymentComplete,
    isApplyingSessionDiscount,
    isClosing,
    isMovingOrder,
    isMovingSession,
    joinTablesOpen,
    moveOrderDialog,
    moveSessionDialogOpen,
    moveSessionTableId,
    printCuentaModalOpen,
    qrModalOpen,
    qrTokenUuid,
    restaurantName,
    separateTableDialog,
    sessionData,
    sessionDiscountDialogOpen,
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
    unifiedPaymentMode,
    unifiedPaymentOpen,
    unpaidAmount,
    unpaidOrders,
  } = ctx

  const highlight = (chunks: ReactNode) => (
    <span className="font-semibold text-amber-600">{chunks}</span>
  )

  return (
    <>
            {/* Move Session Dialog */}
            <Dialog open={moveSessionDialogOpen} onOpenChange={setMoveSessionDialogOpen}>
              <DialogContent className="max-w-md bg-white dark:bg-[var(--color-card)]">
                <DialogHeader>
                  <DialogTitle>{tp("dialogs.moveSessionTitle")}</DialogTitle>
                  <DialogDescription>
                    {tp("dialogs.moveSessionDescription")}
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-2">
                  <label htmlFor="move-session-table" className="text-sm font-medium">
                    {tp("dialogs.targetTable")}
                  </label>
                  <select
                    id="move-session-table"
                    value={moveSessionTableId}
                    onChange={(e) => setMoveSessionTableId(e.target.value)}
                    className="w-full rounded-md border border-gray-300 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-background)] px-3 py-2 text-sm"
                  >
                    <option value="">{tp("dialogs.selectTable")}</option>
                    {availableTablesForSessionMove.map((candidate: { _id: string; table_number: string }) => (
                      <option key={candidate._id} value={candidate._id}>
                        {tp("session.table", { number: candidate.table_number })}
                      </option>
                    ))}
                  </select>
                </div>
                <DialogFooter className="gap-3 sm:gap-3">
                  <Button
                    variant="outline"
                    onClick={() => setMoveSessionDialogOpen(false)}
                  >
                    {tp("common.cancel")}
                  </Button>
                  <Button
                    onClick={handleMoveSession}
                    disabled={!moveSessionTableId || isMovingSession}
                  >
                    {isMovingSession ? tp("dialogs.moving") : tp("dialogs.moveSession")}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
      
            {/* Move Order Dialog */}
            <Dialog
              open={moveOrderDialog.open}
              onOpenChange={(open) =>
                setMoveOrderDialog((prev: { open: boolean; orderId: string; targetTableId: string }) => ({ ...prev, open }))
              }
            >
              <DialogContent className="max-w-md bg-white dark:bg-[var(--color-card)]">
                <DialogHeader>
                  <DialogTitle>{tp("dialogs.moveOrderTitle")}</DialogTitle>
                  <DialogDescription>
                    {tp("dialogs.moveOrderDescription")}
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-2">
                  <label htmlFor="move-order-table" className="text-sm font-medium">
                    {tp("dialogs.targetTable")}
                  </label>
                  <select
                    id="move-order-table"
                    value={moveOrderDialog.targetTableId}
                    onChange={(e) =>
                      setMoveOrderDialog((prev: { open: boolean; orderId: string; targetTableId: string }) => ({
                        ...prev,
                        targetTableId: e.target.value,
                      }))
                    }
                    className="w-full rounded-md border border-gray-300 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-background)] px-3 py-2 text-sm"
                  >
                    <option value="">{tp("dialogs.selectTable")}</option>
                    {availableTablesForOrderMove.map((candidate: { _id: string; table_number: string }) => (
                      <option key={candidate._id} value={candidate._id}>
                        {tp("session.table", { number: candidate.table_number })}
                      </option>
                    ))}
                  </select>
                </div>
                <DialogFooter className="gap-3 sm:gap-3">
                  <Button
                    variant="outline"
                    onClick={() =>
                      setMoveOrderDialog({ open: false, orderId: "", targetTableId: "" })
                    }
                  >
                    {tp("common.cancel")}
                  </Button>
                  <Button
                    onClick={handleMoveOrder}
                    disabled={!moveOrderDialog.targetTableId || isMovingOrder}
                  >
                    {isMovingOrder ? tp("dialogs.moving") : tp("dialogs.moveOrder")}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
      
            {/* Close Session Confirmation Dialog */}
            <Dialog open={closeDialogOpen} onOpenChange={setCloseDialogOpen}>
              <DialogContent className="max-w-md bg-white dark:bg-[var(--color-card)]">
                <DialogHeader>
                  <div className="flex items-center gap-3 mb-2">
                    {unpaidAmount > 0 && (
                      <div className="h-12 w-12 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                        <AlertTriangle className="h-6 w-6 text-amber-600" />
                      </div>
                    )}
                    <DialogTitle className="text-xl font-bold text-gray-900 dark:text-foreground">
                      {unpaidAmount > 0 ? tp("dialogs.closePendingTitle") : tp("session.close")}
                    </DialogTitle>
                  </div>
                  <DialogDescription className="text-gray-600 dark:text-muted-foreground pt-2 text-base">
                    {unpaidAmount > 0 ? (
                      <>
                        {tp.rich("dialogs.closePendingDescription", {
                          count: unpaidOrders.length,
                          amount: formatCurrency(unpaidAmount),
                          b: highlight,
                        })}
                        <br /><br />
                        {tp.rich("dialogs.closePendingWarning", { count: unpaidOrders.length, b: highlight })}
                      </>
                    ) : (
                      tp("dialogs.closeDescription")
                    )}
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter className="gap-3 sm:gap-3 pt-4">
                  <Button
                    variant="outline"
                    onClick={() => setCloseDialogOpen(false)}
                    className="flex-1 h-12 text-base font-medium"
                  >
                    {tp("common.cancel")}
                  </Button>
                  <Button
                    onClick={confirmCloseSession}
                    className={cn(
                      "flex-1 h-12 text-base font-semibold",
                      unpaidAmount > 0 
                        ? "bg-amber-600 hover:bg-amber-700 text-white" 
                        : "bg-gray-900 hover:bg-gray-800 text-white"
                    )}
                  >
                    {unpaidAmount > 0 ? tp("dialogs.cancelOrdersAndClose") : tp("session.close")}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
      
            {/* Close Session After Payment Dialog */}
            <Dialog open={closeSessionAfterPaymentOpen} onOpenChange={setCloseSessionAfterPaymentOpen}>
              <DialogContent className="max-w-md bg-white dark:bg-[var(--color-card)]">
                <DialogHeader>
                  <div className="flex flex-col items-center gap-3 mb-2">
                    <div className="h-16 w-16 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                      <CheckCircle2 className="h-9 w-9 text-green-600 dark:text-green-400" />
                    </div>
                    <DialogTitle className="text-xl font-bold text-gray-900 dark:text-foreground text-center">
                      {tp("dialogs.allPaidTitle")}
                    </DialogTitle>
                  </div>
                  <DialogDescription className="text-gray-600 dark:text-muted-foreground text-center text-base">
                    {tp("dialogs.allPaidDescription")}
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter className="gap-3 sm:gap-3 pt-4">
                  <Button
                    variant="outline"
                    onClick={() => setCloseSessionAfterPaymentOpen(false)}
                    className="flex-1 h-12 text-base font-medium"
                  >
                    {tp("dialogs.keepOpen")}
                  </Button>
                  <Button
                    onClick={handleCloseSessionAfterPayment}
                    disabled={isClosing}
                    className="flex-1 h-12 text-base font-semibold bg-green-600 hover:bg-green-700 text-white"
                  >
                    {isClosing ? tp("session.closing") : tp("session.close")}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
      
            {/* Unified Payment Modal - Handles both "Pay All" and "Partial Payment" */}
            {sessionData && unifiedPaymentOpen && (
              <UnifiedPaymentModal
                open={unifiedPaymentOpen}
                onOpenChange={setUnifiedPaymentOpen}
                sessionId={sessionData._id}
                initialMode={unifiedPaymentMode}
                tableSessionBillMode={tableSessionBillMode}
                onPaymentComplete={handlePaymentComplete}
              />
            )}
      
            {sessionData && sessionDiscountDialogOpen && (
              <ApplyDiscountDialog
                open={sessionDiscountDialogOpen}
                onOpenChange={setSessionDiscountDialogOpen}
                title={tp("dialogs.discountTitle", { number: table?.table_number ?? "" })}
                description={tp("dialogs.discountDescription")}
                baseAmount={unpaidAmount}
                initialDiscount={0}
                isPending={isApplyingSessionDiscount}
                onConfirm={async (discountAmount) => {
                  setIsApplyingSessionDiscount(true)
                  try {
                    await applySessionDiscount.mutateAsync({
                      sessionId: sessionData._id,
                      discountAmount,
                    })
                  } finally {
                    setIsApplyingSessionDiscount(false)
                  }
                }}
              />
            )}
      
            {/* Join Tables Modal - Use actual session ID from data (handles linked table redirect) */}
            {sessionData && joinTablesOpen && (
              <JoinTablesModal
                open={joinTablesOpen}
                onOpenChange={setJoinTablesOpen}
                sessionId={sessionData._id}
                restaurantId={sessionData.restaurant_id}
              />
            )}
      
            {/* Separate Table Dialog - Use actual session ID from data, not URL (handles linked table redirect) */}
            {sessionData && separateTableDialog.open && (
              <SeparateTableDialog
                open={separateTableDialog.open}
                onOpenChange={(open) => setSeparateTableDialog((prev: { open: boolean; tableId: string; tableNumber: string }) => ({ ...prev, open }))}
                sessionId={sessionData._id}
                tableId={separateTableDialog.tableId}
                tableNumber={separateTableDialog.tableNumber}
              />
            )}
      
            {/* Print Cuenta Modal - Item selection for printing La Cuenta */}
            {sessionData && printCuentaModalOpen && (
              <PrintCuentaModal
                open={printCuentaModalOpen}
                onOpenChange={setPrintCuentaModalOpen}
                sessionId={sessionData._id}
                tableSessionBillMode={tableSessionBillMode}
                restaurantName={restaurantName}
                taxRate={taxRate}
              />
            )}

            {guestModalOpen && (
              <GuestModal
                open={guestModalOpen}
                onOpenChange={setGuestModalOpen}
                tableNumber={table?.table_number ? String(table.table_number) : null}
                onSelect={handleExpectedGuestsSelect}
              />
            )}
      
            {/* QR Code Modal for mobile */}
            {qrTokenUuid && qrModalOpen && (
              <Dialog open={qrModalOpen} onOpenChange={setQrModalOpen}>
                <DialogContent className="max-w-sm bg-white dark:bg-[var(--color-card)]">
                  <DialogHeader>
                    <DialogTitle className="text-center">{tp("dialogs.qrTitle")}</DialogTitle>
                    <DialogDescription className="text-center">
                      {tp("dialogs.qrDescription")}
                    </DialogDescription>
                  </DialogHeader>
                  <div className="flex flex-col items-center gap-4 py-4">
                    <div className="bg-white p-4 rounded-xl">
                      <QRCode
                        data={generateQRCodeURL(qrTokenUuid)}
                        robustness="H"
                      />
                    </div>
                    <div className="text-center">
                      <span className="text-sm text-gray-500 dark:text-muted-foreground">{tp("dialogs.sessionCode")}</span>
                      <p className="text-3xl font-bold font-mono text-gray-900 dark:text-foreground tracking-wider">
                        {sessionData?.session_code}
                      </p>
                    </div>
                  </div>
                  <DialogFooter>
                    <Button
                      variant="outline"
                      className="w-full"
                      onClick={async () => {
                        try {
                          const qrUrl = generateQRCodeURL(qrTokenUuid)
                          await navigator.clipboard.writeText(qrUrl)
                          toast.success(msg("Enlace copiado al portapapeles"))
                        } catch {
                          toast.error(msg("Error al copiar el enlace"))
                        }
                      }}
                    >
                      <Copy className="h-4 w-4 mr-2" />
                      {tp("dialogs.copyLink")}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            )}
    </>
  )
}

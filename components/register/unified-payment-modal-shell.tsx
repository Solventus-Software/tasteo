"use client"

/* eslint-disable @typescript-eslint/no-explicit-any */

import { msg } from "@/lib/i18n/msg"
import { IconReceipt, IconX } from "@tabler/icons-react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/utils/currency"

export function renderUnifiedPaymentModalShell(ctx: any) {
  const {
    hideSplitToggle,
    handleConfirm,
    handleContinueSplitConfig,
    handleOpenChange,
    isConfirmDisabled,
    isCreatingSplitPeopleQuote,
    isLoading,
    isPending,
    itemCount,
    mode,
    open,
    orders,
    paymentMethod,
    paymentSnapshot,
    receiptButtonLabel,
    receiptMode,
    receiptSummaryLines,
    receiptTitle,
    renderPaymentControls,
    renderSplitConfigureStep,
    renderSplitMethodStep,
    selectedCount,
    setMode,
    setSelectedQuantities,
    setShowCashCustom,
    setShowDiscountEditor,
    setSplitPeopleQuote,
    setSplitStep,
    setSplitStrategy,
    showReceiptStep,
    splitPeopleCount,
    splitStep,
    splitStrategy,
    secondaryAction,
    t,
    tp,
    totalToCharge,
    changeCents,
  } = ctx

  const renderReceiptStep = () => {
    const snapshot = paymentSnapshot
    const effectiveMethod = snapshot?.paymentMethod ?? paymentMethod
    const changeAmount = snapshot?.changeCents ?? Math.max(0, changeCents)
    const isInternalConsumptionReceipt = receiptMode === "internal-consumption"

    return (
      <div className="flex-1 flex items-center justify-center p-4 md:p-6 bg-gray-50/50 dark:bg-[var(--color-muted)]/30">
        <div className="w-full max-w-md rounded-2xl border border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] p-5 md:p-6 space-y-5">
          <div className="text-center space-y-2">
            {isInternalConsumptionReceipt ? (
              <>
                <p className="text-2xl md:text-3xl font-semibold text-gray-900 dark:text-foreground">
                  {receiptTitle ?? tp("internalConsumption.recorded")}
                </p>
                {receiptSummaryLines?.length ? (
                  <div className="space-y-2 pt-2">
                    {receiptSummaryLines.map((line: { label: string; value: string; tone?: string }) => (
                      <div key={line.label} className="flex items-center justify-between text-sm">
                        <span className="text-gray-500 dark:text-muted-foreground">{line.label}</span>
                        <span className={cn("font-semibold tabular-nums", line.tone)}>
                          {line.value}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </>
            ) : effectiveMethod === "cash" ? (
              <>
                <p className="text-sm font-medium text-gray-500 dark:text-muted-foreground">{t("change")}</p>
                <p className="text-4xl md:text-5xl font-bold font-mono tabular-nums text-gray-900 dark:text-foreground">
                  {formatCurrency(changeAmount)}
                </p>
              </>
            ) : (
              <p className="text-2xl md:text-3xl font-semibold text-gray-900 dark:text-foreground">
                {tp("payment.paymentCompleted")}
              </p>
            )}
          </div>

          <Button onClick={() => handleOpenChange(false)} className="w-full h-11 bg-blue-600 hover:bg-blue-700 text-white font-semibold">
            {receiptButtonLabel ?? tp("payment.continue")}
          </Button>
        </div>
      </div>
    )
  }

  const renderActionButtons = () => {
    if (mode === "select" && splitStep === "method") {
      return (
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setMode("all")} className="flex-1 h-10 md:h-12 md:text-sm">
            {tp("payment.fullPayment")}
          </Button>
          <Button onClick={() => handleOpenChange(false)} className="flex-1 h-10 md:h-12 md:text-sm">
            {tp("payment.close")}
          </Button>
        </div>
      )
    }

    if (mode === "select" && splitStep === "configure") {
      if (splitStrategy === "people") {
        return (
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setSplitStrategy("items")
                setSelectedQuantities({})
                setSplitPeopleQuote(null)
              }}
              className="flex-1 h-10 md:h-12 md:text-sm"
            >
              {tp("split.chargeItems")}
            </Button>
            <Button
              onClick={handleContinueSplitConfig}
              disabled={splitPeopleCount < 1 || isCreatingSplitPeopleQuote}
              className="flex-1 h-10 md:h-12 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm md:text-base"
            >
              {isCreatingSplitPeopleQuote ? tp("split.calculating") : tp("split.chargeNext")}
            </Button>
          </div>
        )
      }

      return (
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setSplitStep("method")} className="flex-1 h-10 md:h-12 md:text-sm">
            {tp("payment.back")}
          </Button>
          <Button
            onClick={handleContinueSplitConfig}
            disabled={splitStrategy === "items" ? selectedCount === 0 : splitPeopleCount < 1}
            className="flex-1 h-10 md:h-12 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm md:text-base"
          >
            {tp("payment.continue")}
          </Button>
        </div>
      )
    }

    return (
      <div className="flex gap-2">
        <Button
          variant="outline"
          onClick={() => {
            if (mode === "select" && splitStep === "payment") {
              setSplitStep(splitStrategy === "people" ? "method" : "configure")
              setShowCashCustom(false)
              setShowDiscountEditor(false)
              if (splitStrategy === "people") {
                setSplitPeopleQuote(null)
              }
              return
            }
            handleOpenChange(false)
          }}
          className="flex-1 h-10 md:h-12 md:text-sm"
        >
          {mode === "select" && splitStep === "payment" ? tp("payment.back") : t("cancel")}
        </Button>
        <Button
          onClick={handleConfirm}
          disabled={isConfirmDisabled}
          className="flex-1 h-10 md:h-12 bg-green-600 hover:bg-green-700 text-white font-semibold text-sm md:text-base"
        >
          {isPending ? (
            <span className="flex items-center gap-2">
              <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
              {t("processing")}
            </span>
          ) : (
            <span className="flex items-center gap-1.5">
              <IconReceipt className="h-4 w-4" />
              {tp("payment.confirm", { amount: totalToCharge > 0 ? formatCurrency(totalToCharge) : "" })}
            </span>
          )}
        </Button>
      </div>
    )
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="!left-0 !top-0 !right-0 !bottom-0 !translate-x-0 !translate-y-0 !max-w-none !h-dvh !rounded-none !p-0 !gap-0 !border-0 !shadow-none !flex !flex-col bg-white dark:bg-[var(--color-card)] overflow-hidden">
        <DialogTitle className="sr-only">{tp("payment.title")}</DialogTitle>

        <div className="h-12 flex items-center px-3 border-b border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] flex-shrink-0 relative z-10">
          <button
            onClick={() => handleOpenChange(false)}
            className="h-8 w-8 rounded-lg flex items-center justify-center hover:bg-gray-100 dark:hover:bg-[var(--color-muted)] transition-colors flex-shrink-0"
          >
            <IconX className="h-5 w-5 text-gray-500 dark:text-muted-foreground" />
          </button>

          <div className="flex-1" />

          {!showReceiptStep && (
            <div className="flex items-center gap-2">
              {secondaryAction ? (
                <button
                  type="button"
                  onClick={secondaryAction.onClick}
                  className="h-8 px-2 rounded-md text-sm font-semibold transition-colors whitespace-nowrap text-amber-700 hover:text-amber-800 dark:text-amber-300 dark:hover:text-amber-200"
                >
                  {secondaryAction.label}
                </button>
              ) : null}

              {!hideSplitToggle && (
                <button
                  type="button"
                  onClick={() => {
                    if (mode === "all") {
                      setMode("select")
                      setSplitStep("method")
                      setSplitStrategy("items")
                    } else {
                      setMode("all")
                    }
                  }}
                  className={cn(
                    "h-8 px-2 rounded-md text-sm font-semibold transition-colors whitespace-nowrap",
                    mode === "select"
                      ? "text-blue-700 dark:text-blue-300"
                      : "text-blue-600 dark:text-blue-300"
                  )}
                  title={mode === "all" ? msg("Dividir la cuenta") : tp("payment.backToFullPayment")}
                >
                  {mode === "all" ? msg("Dividir la cuenta") : msg("Cobrar todo")}
                </button>
              )}
            </div>
          )}
        </div>

        {showReceiptStep ? (
          renderReceiptStep()
        ) : isLoading ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
          </div>
        ) : orders.length === 0 || itemCount === 0 ? (
          <div className="flex-1 flex items-center justify-center text-gray-500 dark:text-muted-foreground">
            {t("noItems")}
          </div>
        ) : (
          <div className="flex-1 flex flex-col min-h-0 bg-gray-50/50 dark:bg-[var(--color-muted)]/30">
            {mode === "select" && splitStep === "method" && renderSplitMethodStep()}
            {mode === "select" && splitStep === "configure" && renderSplitConfigureStep()}

            {((mode === "all") || (mode === "select" && splitStep === "payment")) && (
              <div className="flex-1 overflow-y-auto min-h-0 p-3 md:p-4">
                <div className="max-w-4xl mx-auto w-full">
                  {renderPaymentControls()}
                </div>
              </div>
            )}

            <div className="flex-shrink-0 p-3 md:p-4 border-t border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)]">
              <div className="max-w-3xl mx-auto w-full">
                {renderActionButtons()}
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

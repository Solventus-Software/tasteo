"use client"

import { useEffect, useRef, useState } from "react"
import { useTranslations } from "next-intl"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/utils/currency"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import {
  CashDenominationCounter,
  calculateTotal,
  EMPTY_BREAKDOWN,
  type CashDenominationBreakdown,
} from "./cash-denomination-counter"
import { SalesSummaryCard } from "./sales-summary-card"
import { useCloseShift } from "@/lib/hooks/use-register-shifts"
import { toast } from "sonner"
import { Doc } from "@/convex/_generated/dataModel"
import {
  IconCheck,
  IconArrowRight,
  IconArrowLeft,
  IconAlertTriangle,
  IconCreditCard,
} from "@tabler/icons-react"
import { CardRefundsRow } from "./card-refunds-row"

interface ZCloseDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  restaurantId: string
  shift: Doc<"register_shifts">
  summary: {
    subtotal?: number
    total_sales: number
    total_orders: number
    sales_cash: number
    sales_card: number
    card_tips_total?: number
    card_collected_total?: number
    sales_digital: number
    cash_exits_total?: number
    cash_entries_total?: number
    refunds_total: number
    refunds_cash: number
    discount_total: number
    discount_cash?: number
    discount_card?: number
    total_tax: number
    internal_consumption_total_cost?: number
    internal_consumption_total_value?: number
    internal_consumption_paid_value_total?: number
    internal_consumption_unpaid_value_total?: number
    internal_consumption_count?: number
    internal_consumption_paid_count?: number
    internal_consumption_unpaid_count?: number
    average_ticket: number
  } | null
}

type ZCloseDraft = {
  step: 1 | 2 | 3
  breakdown: CashDenominationBreakdown
  countedCardInput: string
  notes: string
}

const Z_CLOSE_DRAFT_STORAGE_KEY_PREFIX = "register-closings:z-close-draft"
const BREAKDOWN_KEYS = Object.keys(EMPTY_BREAKDOWN) as (keyof CashDenominationBreakdown)[]

function parseAmountInputToCents(value: string): number {
  const normalized = value.replace(",", ".").trim()
  if (!normalized) return 0
  const parsed = Number.parseFloat(normalized)
  if (!Number.isFinite(parsed) || parsed < 0) return 0
  return Math.round(parsed * 100)
}

function sanitizeBreakdown(value: unknown): CashDenominationBreakdown {
  const source =
    value && typeof value === "object"
      ? (value as Partial<Record<keyof CashDenominationBreakdown, unknown>>)
      : {}

  const sanitized = { ...EMPTY_BREAKDOWN }

  for (const key of BREAKDOWN_KEYS) {
    const raw = source[key]
    sanitized[key] =
      typeof raw === "number" && Number.isFinite(raw)
        ? Math.max(0, Math.floor(raw))
        : 0
  }

  return sanitized
}

function sanitizeCountedCardInput(value: unknown): string {
  if (typeof value !== "string") return ""
  const normalized = value.replace(",", ".").trim()
  return /^\d*(\.\d{0,2})?$/.test(normalized) ? normalized : ""
}

function getDraftStorageKey(restaurantId: string, shiftId: string): string {
  return `${Z_CLOSE_DRAFT_STORAGE_KEY_PREFIX}:${restaurantId}:${shiftId}`
}

function readDraftFromStorage(key: string): ZCloseDraft | null {
  if (typeof window === "undefined" || !window.localStorage) return null

  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null

    const parsed = JSON.parse(raw) as Partial<ZCloseDraft>

    return {
      step: parsed.step === 2 || parsed.step === 3 ? parsed.step : 1,
      breakdown: sanitizeBreakdown(parsed.breakdown),
      countedCardInput: sanitizeCountedCardInput(parsed.countedCardInput),
      notes: typeof parsed.notes === "string" ? parsed.notes : "",
    }
  } catch {
    return null
  }
}

function writeDraftToStorage(key: string, draft: ZCloseDraft): void {
  if (typeof window === "undefined" || !window.localStorage) return

  try {
    window.localStorage.setItem(key, JSON.stringify(draft))
  } catch {
    // Ignore write failures (quota/private mode), dialog still works in-memory.
  }
}

function clearDraftFromStorage(key: string): void {
  if (typeof window === "undefined" || !window.localStorage) return

  try {
    window.localStorage.removeItem(key)
  } catch {
    // Ignore cleanup failures.
  }
}

export function ZCloseDialog({
  open,
  onOpenChange,
  restaurantId,
  shift,
  summary,
}: ZCloseDialogProps) {
  const t = useTranslations("registerClosings")
  const { mutate: closeShift } = useCloseShift()
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [breakdown, setBreakdown] = useState<CashDenominationBreakdown>(EMPTY_BREAKDOWN)
  const [countedCardInput, setCountedCardInput] = useState("")
  const [notes, setNotes] = useState("")
  const [isClosing, setIsClosing] = useState(false)
  /** Set when the server refuses because tables are still open or orders unpaid. */
  const [openWork, setOpenWork] = useState<{ activeSessions: number; unpaidOrders: number } | null>(null)
  const [isDraftHydrated, setIsDraftHydrated] = useState(false)
  const wasOpenRef = useRef(false)

  const countedCash = calculateTotal(breakdown)
  const expectedCard = summary?.card_collected_total ?? ((summary?.sales_card ?? 0) + (summary?.card_tips_total ?? 0))
  const countedCard = parseAmountInputToCents(countedCardInput)
  const cardDifference = countedCard - expectedCard
  const expectedCash =
    shift.opening_cash +
    (summary?.sales_cash ?? 0) +
    (summary?.cash_entries_total ?? 0) -
    (summary?.refunds_cash ?? 0) -
    (summary?.cash_exits_total ?? 0)
  const difference = countedCash - expectedCash
  const draftStorageKey = getDraftStorageKey(restaurantId, shift._id)

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false
      setIsDraftHydrated(false)
      return
    }

    if (wasOpenRef.current) return
    wasOpenRef.current = true

    const storedDraft = readDraftFromStorage(draftStorageKey)
    if (storedDraft) {
      setStep(storedDraft.step)
      setBreakdown(storedDraft.breakdown)
      setCountedCardInput(storedDraft.countedCardInput)
      setNotes(storedDraft.notes)
    } else {
      setStep(1)
      setBreakdown(EMPTY_BREAKDOWN)
      setCountedCardInput((expectedCard / 100).toFixed(2))
      setNotes("")
    }

    setIsDraftHydrated(true)
  }, [draftStorageKey, expectedCard, open])

  useEffect(() => {
    if (!open || !isDraftHydrated) return

    writeDraftToStorage(draftStorageKey, {
      step,
      breakdown,
      countedCardInput,
      notes,
    })
  }, [breakdown, countedCardInput, draftStorageKey, isDraftHydrated, notes, open, step])

  const handleClose = async (force = false) => {
    setIsClosing(true)
    try {
      await closeShift({
        restaurantId,
        shiftId: shift._id,
        cashDenominationBreakdown: breakdown,
        countedCardTotal: countedCard,
        notes: notes || undefined,
        force: force ? { reason: notes.trim() } : undefined,
      })
      toast.success(t("close.closed"))
      clearDraftFromStorage(draftStorageKey)
      onOpenChange(false)
      // Reset state
      setStep(1)
      setBreakdown(EMPTY_BREAKDOWN)
      setCountedCardInput("")
      setNotes("")
      setOpenWork(null)
    } catch (error) {
      // Other errors are shown by the hook.
      const data = (error as { data?: { code?: string; activeSessions?: number; unpaidOrders?: number } } | null)?.data
      if (data?.code === "SHIFT_HAS_OPEN_WORK") {
        setOpenWork({ activeSessions: data.activeSessions ?? 0, unpaidOrders: data.unpaidOrders ?? 0 })
      }
    } finally {
      setIsClosing(false)
    }
  }

  const handleOpenChange = (open: boolean) => {
    onOpenChange(open)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <DialogHeader className="shrink-0">
          <DialogTitle>{t("close.title")}</DialogTitle>
          <DialogDescription>
            {step === 1 && t("close.step1")}
            {step === 2 && t("close.step2")}
            {step === 3 && t("close.step3")}
          </DialogDescription>
        </DialogHeader>

        {/* Step indicators */}
        <div className="flex items-center justify-center gap-2 py-2 shrink-0">
          {[1, 2, 3].map((s) => (
            <div
              key={s}
              className={cn(
                "h-2 w-8 rounded-full transition-colors",
                s <= step ? "bg-primary" : "bg-muted"
              )}
            />
          ))}
        </div>

        {/* Scrollable step content */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {/* Step 1: Denomination counting */}
          {step === 1 && (
            <CashDenominationCounter
              value={breakdown}
              onChange={setBreakdown}
            />
          )}

          {/* Step 2: Reconciliation review */}
          {step === 2 && (
            <div className="space-y-4">
              {/* Reconciliation formula breakdown */}
              <div className="rounded-lg border p-4 space-y-2">
                <h4 className="text-sm font-semibold">
                  {t("reconciliation.title")}
                </h4>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">
                      {t("reconciliation.openingCash")}
                    </span>
                    <span className="font-medium tabular-nums">
                      + {formatCurrency(shift.opening_cash)}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">
                      {t("reconciliation.salesCash")}
                    </span>
                    <span className="font-medium tabular-nums">
                      + {formatCurrency(summary?.sales_cash ?? 0)}
                    </span>
                  </div>
                  {(summary?.cash_entries_total ?? 0) > 0 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground text-green-600">
                        {t("reconciliation.cashEntries")}
                      </span>
                      <span className="font-medium tabular-nums text-green-600">
                        + {formatCurrency(summary?.cash_entries_total ?? 0)}
                      </span>
                    </div>
                  )}
                  {(summary?.refunds_cash ?? 0) > 0 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground text-red-600">
                        {t("reconciliation.refundsCash")}
                      </span>
                      <span className="font-medium tabular-nums text-red-600">
                        - {formatCurrency(summary?.refunds_cash ?? 0)}
                      </span>
                    </div>
                  )}
                  {(summary?.cash_exits_total ?? 0) > 0 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground text-amber-600">
                        {t("reconciliation.cashExits")}
                      </span>
                      <span className="font-medium tabular-nums text-amber-600">
                        - {formatCurrency(summary?.cash_exits_total ?? 0)}
                      </span>
                    </div>
                  )}
                  {/* Expected cash - hero number */}
                  <div className="flex justify-between items-center pt-3 mt-1 border-t-2 border-foreground/20">
                    <span className="font-bold text-base">
                      {t("reconciliation.expectedCash")}
                    </span>
                    <span className="font-bold text-xl tabular-nums">
                      {formatCurrency(expectedCash)}
                    </span>
                  </div>

                  {/* Counted cash */}
                  <div className="flex justify-between text-sm pt-2">
                    <span className="text-muted-foreground">
                      {t("reconciliation.countedCash")}
                    </span>
                    <span className="font-medium tabular-nums">
                      {formatCurrency(countedCash)}
                    </span>
                  </div>

                  {/* Difference */}
                  <div className="flex justify-between text-sm pt-2 border-t">
                    <span className="font-semibold">
                      {t("reconciliation.difference")}
                    </span>
                    <span
                      className={cn(
                        "font-bold tabular-nums",
                        difference === 0
                          ? "text-green-600"
                          : difference > 0
                            ? "text-blue-600"
                            : "text-red-600"
                      )}
                    >
                      {difference === 0
                        ? t("reconciliation.balanced")
                        : difference > 0
                          ? `+${formatCurrency(difference)} (${t("reconciliation.surplus")})`
                          : `${formatCurrency(difference)} (${t("reconciliation.shortage")})`}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border p-4 space-y-3">
                <h4 className="text-sm font-semibold">
                  {t("reconciliation.cardTitle")}
                </h4>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">
                      {t("reconciliation.salesCardSystem")}
                    </span>
                    <span className="font-medium tabular-nums">
                      {formatCurrency(summary?.sales_card ?? 0)}
                    </span>
                  </div>
                  {(summary?.card_tips_total ?? 0) > 0 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground text-green-600">
                        {t("reconciliation.cardTips")}
                      </span>
                      <span className="font-medium tabular-nums text-green-600">
                        + {formatCurrency(summary?.card_tips_total ?? 0)}
                      </span>
                    </div>
                  )}
                  <CardRefundsRow sales={summary?.sales_card ?? 0} tips={summary?.card_tips_total ?? 0} expected={expectedCard} />
                  <div className="flex justify-between items-center pt-3 mt-1 border-t-2 border-foreground/20">
                    <span className="font-bold text-base">
                      {t("reconciliation.expectedCard")}
                    </span>
                    <span className="font-bold text-xl tabular-nums">
                      {formatCurrency(expectedCard)}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="counted-card-total">{t("reconciliation.countedCard")}</Label>
                  <div className="relative">
                    <IconCreditCard className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <input
                      id="counted-card-total"
                      type="text"
                      inputMode="decimal"
                      value={countedCardInput}
                      onChange={(e) => {
                        const next = e.target.value.replace(",", ".")
                        if (!/^\d*(\.\d{0,2})?$/.test(next)) return
                        setCountedCardInput(next)
                      }}
                      className="w-full h-10 rounded-md border border-input bg-background pl-9 pr-3 text-sm tabular-nums"
                      placeholder="0.00"
                    />
                  </div>
                </div>

                <div className="flex justify-between text-sm pt-2 border-t">
                  <span className="font-semibold">
                    {t("reconciliation.cardDifference")}
                  </span>
                  <span
                    className={cn(
                      "font-bold tabular-nums",
                      cardDifference === 0
                        ? "text-green-600"
                        : cardDifference > 0
                          ? "text-blue-600"
                          : "text-red-600"
                    )}
                  >
                    {cardDifference === 0
                      ? t("reconciliation.balanced")
                      : cardDifference > 0
                        ? `+${formatCurrency(cardDifference)} (${t("reconciliation.surplus")})`
                        : `${formatCurrency(cardDifference)} (${t("reconciliation.shortage")})`}
                  </span>
                </div>
              </div>

              {/* Sales summary (collapsed below) */}
              {summary && (
                <SalesSummaryCard data={{ ...summary, average_ticket: summary.average_ticket }} />
              )}
            </div>
          )}

          {/* Step 3: Confirmation */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-4">
                <IconAlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-amber-800 dark:text-amber-200">
                    {t("close.confirmTitle")}
                  </p>
                  <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">
                    {t("close.confirmDescription")}
                  </p>
                </div>
              </div>

              {/* Final summary */}
              <div className="rounded-lg border p-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span>{t("sales.totalSales")}</span>
                  <span className="font-bold tabular-nums">
                    {formatCurrency(summary?.total_sales ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span>{t("reconciliation.difference")}</span>
                  <span
                    className={cn(
                      "font-bold tabular-nums",
                      difference === 0
                        ? "text-green-600"
                        : difference > 0
                          ? "text-blue-600"
                          : "text-red-600"
                    )}
                  >
                    {difference === 0
                      ? formatCurrency(0)
                      : formatCurrency(difference)}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span>{t("reconciliation.cardDifference")}</span>
                  <span
                    className={cn(
                      "font-bold tabular-nums",
                      cardDifference === 0
                        ? "text-green-600"
                        : cardDifference > 0
                          ? "text-blue-600"
                          : "text-red-600"
                    )}
                  >
                    {cardDifference === 0
                      ? formatCurrency(0)
                      : cardDifference > 0
                        ? `+${formatCurrency(cardDifference)}`
                        : formatCurrency(cardDifference)}
                  </span>
                </div>
              </div>

              {openWork && (
                <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-900/20">
                  <IconAlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-red-800 dark:text-red-200">{t("close.openWorkTitle")}</p>
                    <p className="text-sm text-red-700 dark:text-red-300">
                      {t("close.openWorkDescription", openWork)}
                    </p>
                  </div>
                </div>
              )}

              {/* Notes */}
              <div className="space-y-2">
                <Label htmlFor="close-notes">{openWork ? t("close.forceReason") : t("close.notes")}</Label>
                <Textarea
                  id="close-notes"
                  placeholder={t("close.notesPlaceholder")}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                />
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="flex-row gap-2 shrink-0 border-t pt-4">
          {step > 1 && (
            <Button
              variant="outline"
              onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3)}
              disabled={isClosing}
            >
              <IconArrowLeft className="h-4 w-4 mr-1" />
              {t("close.cancel")}
            </Button>
          )}
          {step === 1 && (
            <Button
              variant="outline"
              onClick={() => handleOpenChange(false)}
            >
              {t("close.cancel")}
            </Button>
          )}

          <div className="flex-1" />

          {step < 3 ? (
            <Button onClick={() => setStep((s) => (s + 1) as 1 | 2 | 3)}>
              {step === 1 ? t("close.step2") : t("close.step3")}
              <IconArrowRight className="h-4 w-4 ml-1" />
            </Button>
          ) : (
            <Button
              variant="destructive"
              onClick={() => handleClose(Boolean(openWork))}
              disabled={isClosing || (openWork !== null && !notes.trim())}
            >
              {isClosing ? (
                t("close.closing")
              ) : (
                <>
                  <IconCheck className="h-4 w-4 mr-1" />
                  {openWork ? t("close.closeAnyway") : t("close.confirm")}
                </>
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

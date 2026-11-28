"use client"

import { useEffect, useMemo, useState } from "react"
import { useTranslations } from "next-intl"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/utils/currency"

interface ApplyDiscountDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  baseAmount: number
  initialDiscount?: number
  isPending?: boolean
  onConfirm: (discountAmount: number) => Promise<void> | void
}

export function ApplyDiscountDialog({
  open,
  onOpenChange,
  title,
  description,
  baseAmount,
  initialDiscount = 0,
  isPending = false,
  onConfirm,
}: ApplyDiscountDialogProps) {
  const t = useTranslations("registerPayments")
  const [discountType, setDiscountType] = useState<"fixed" | "percent">("fixed")
  const [fixedInput, setFixedInput] = useState<string>("0")
  const [percentInput, setPercentInput] = useState<string>("0")

  useEffect(() => {
    if (!open) return
    setDiscountType("fixed")
    setFixedInput((Math.max(0, initialDiscount) / 100).toFixed(2))
    setPercentInput("0")
  }, [open, initialDiscount])

  const discountAmount = useMemo(() => {
    const clampedBase = Math.max(0, baseAmount)
    if (clampedBase <= 0) return 0

    if (discountType === "fixed") {
      const parsed = Number.parseFloat(fixedInput)
      if (!Number.isFinite(parsed) || parsed <= 0) return 0
      return Math.max(0, Math.min(Math.round(parsed * 100), clampedBase))
    }

    const parsedPercent = Number.parseFloat(percentInput)
    if (!Number.isFinite(parsedPercent) || parsedPercent <= 0) return 0
    const clampedPercent = Math.max(0, Math.min(parsedPercent, 100))
    return Math.round((clampedBase * clampedPercent) / 100)
  }, [baseAmount, discountType, fixedInput, percentInput])

  const totalAfterDiscount = Math.max(0, baseAmount - discountAmount)

  const handleConfirm = async () => {
    await onConfirm(discountAmount)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-white dark:bg-[var(--color-card)]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-lg border border-gray-200 dark:border-[var(--color-border)] p-3 bg-gray-50 dark:bg-[var(--color-muted)]/40">
            <div className="flex justify-between text-sm text-gray-600 dark:text-muted-foreground">
              <span>{t("discountDialog.currentTotal")}</span>
              <span className="font-semibold text-gray-900 dark:text-foreground">{formatCurrency(baseAmount)}</span>
            </div>
            <div className="flex justify-between text-sm text-orange-600 dark:text-orange-400 mt-1">
              <span>{t("common.discount")}</span>
              <span className="font-semibold">-{formatCurrency(discountAmount)}</span>
            </div>
            <div className="flex justify-between text-sm font-semibold mt-2 pt-2 border-t border-gray-200 dark:border-[var(--color-border)]">
              <span>{t("discountDialog.finalTotal")}</span>
              <span className="text-green-600 dark:text-green-400">{formatCurrency(totalAfterDiscount)}</span>
            </div>
          </div>

          <div className="flex bg-gray-100 dark:bg-[var(--color-muted)] rounded-lg p-1">
            <button
              type="button"
              onClick={() => setDiscountType("fixed")}
              className={cn(
                "flex-1 py-2 rounded-md text-sm font-medium transition",
                discountType === "fixed"
                  ? "bg-white dark:bg-[var(--color-card)] text-gray-900 dark:text-foreground shadow-sm"
                  : "text-gray-600 dark:text-muted-foreground"
              )}
            >
              {t("discountDialog.amount")}
            </button>
            <button
              type="button"
              onClick={() => setDiscountType("percent")}
              className={cn(
                "flex-1 py-2 rounded-md text-sm font-medium transition",
                discountType === "percent"
                  ? "bg-white dark:bg-[var(--color-card)] text-gray-900 dark:text-foreground shadow-sm"
                  : "text-gray-600 dark:text-muted-foreground"
              )}
            >
              {t("discountDialog.percent")}
            </button>
          </div>

          {discountType === "fixed" ? (
            <div className="space-y-2">
              <Label htmlFor="discount-fixed">{t("discountDialog.amountLabel")}</Label>
              <Input
                id="discount-fixed"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={fixedInput}
                onChange={(e) => setFixedInput(e.target.value)}
                placeholder="0.00"
              />
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="discount-percent">{t("discountDialog.percentLabel")}</Label>
              <Input
                id="discount-percent"
                type="number"
                min="0"
                max="100"
                step="0.01"
                inputMode="decimal"
                value={percentInput}
                onChange={(e) => setPercentInput(e.target.value)}
                placeholder="0"
              />
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            {t("common.cancel")}
          </Button>
          <Button onClick={handleConfirm} disabled={isPending}>
            {isPending ? t("discountDialog.applying") : t("discountDialog.apply")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

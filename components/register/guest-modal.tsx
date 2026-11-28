"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"

interface GuestModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  tableNumber: string | null
  onSelect: (guests: number) => void
}

const QUICK_GUEST_OPTIONS = Array.from({ length: 12 }, (_, index) => index + 1)

export function GuestModal({ open, onOpenChange, tableNumber, onSelect }: GuestModalProps) {
  const t = useTranslations("register")
  const [customGuests, setCustomGuests] = useState("10")

  const handleCustomGuestsSelect = () => {
    const parsed = Number.parseInt(customGuests, 10)
    if (!Number.isInteger(parsed) || parsed < 1) return
    onSelect(parsed)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md max-h-[85vh] overflow-y-auto bg-white dark:bg-[var(--color-card)] border-gray-200 dark:border-[var(--color-border)]">
        <DialogHeader>
          <DialogTitle className="text-gray-900 dark:text-foreground text-center">
            {tableNumber && t("table.label", { number: tableNumber })}
            <div className="text-lg font-normal text-gray-600 dark:text-muted-foreground mt-2">{t("guestModal.title")}</div>
          </DialogTitle>
        </DialogHeader>
        <div className="py-2 sm:py-4">
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 sm:gap-3">
            {QUICK_GUEST_OPTIONS.map((num) => (
              <button
                key={num}
                onClick={() => onSelect(num)}
                className="h-14 sm:h-16 rounded-xl bg-white dark:bg-[var(--color-card)] hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] text-gray-900 dark:text-foreground text-lg sm:text-xl font-semibold transition border-2 border-gray-200 dark:border-[var(--color-border)] shadow-sm hover:border-gray-300 dark:hover:border-[var(--color-border)]"
              >
                {num}
              </button>
            ))}
          </div>
          <div className="mt-3 rounded-xl border-2 border-gray-200 dark:border-[var(--color-border)] p-3 space-y-2">
            <p className="text-sm text-gray-600 dark:text-muted-foreground">{t("guestModal.moreThan", { count: QUICK_GUEST_OPTIONS.length })}</p>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <input
                type="number"
                min={1}
                step={1}
                value={customGuests}
                onChange={(event) => setCustomGuests(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault()
                    handleCustomGuestsSelect()
                  }
                }}
                className="flex-1 h-11 rounded-lg border border-gray-300 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] px-3 text-base text-gray-900 dark:text-foreground"
                placeholder={t("guestModal.placeholder")}
                inputMode="numeric"
              />
              <button
                type="button"
                onClick={handleCustomGuestsSelect}
                className="h-11 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition-opacity w-full sm:w-auto"
              >
                {t("guestModal.apply")}
              </button>
            </div>
          </div>
          <button
            onClick={() => onSelect(0)}
            className="w-full mt-3 h-12 rounded-xl bg-white dark:bg-[var(--color-card)] hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] text-primary font-medium transition border-2 border-gray-200 dark:border-[var(--color-border)] shadow-sm hover:border-primary/30"
          >
            {t("guestModal.none")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

"use client"

import { useMemo, useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import {
  useCurrentShift,
  useShiftCashExits,
  useCreateCashExit,
} from "@/lib/hooks/use-register-shifts"
import { formatCurrency } from "@/lib/utils/currency"
import { dateLocale } from "@/lib/utils/date-fns-locale"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Button } from "@/components/ui/button"

interface CashExitRow {
  _id: string
  amount: number
  description: string
  notes?: string
  created_at: number
  created_by_name?: string
}

export default function RegisterExitsPage() {
  const t = useTranslations("registerPayments.cashMovements")
  const locale = useLocale()
  const { selectedRestaurant } = useRestaurantStore()
  const restaurantId = selectedRestaurant?._id ?? ""
  const { shift: currentShift, isLoading: isLoadingShift } = useCurrentShift(restaurantId)
  const { exits, totalAmount, isLoading: isLoadingExits } = useShiftCashExits(currentShift?._id)
  const createCashExit = useCreateCashExit()

  const [amountInput, setAmountInput] = useState("")
  const [description, setDescription] = useState("")
  const [notes, setNotes] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)

  const normalizedAmountCents = useMemo(() => {
    const normalized = amountInput.replace(",", ".").trim()
    if (!normalized) return 0
    const parsed = Number.parseFloat(normalized)
    if (!Number.isFinite(parsed) || parsed <= 0) return 0
    return Math.round(parsed * 100)
  }, [amountInput])

  const handleSubmit = async () => {
    if (!restaurantId || !currentShift?._id) return
    if (!description.trim() || normalizedAmountCents <= 0) return

    setIsSubmitting(true)
    try {
      await createCashExit.mutateAsync({
        restaurantId,
        shiftId: currentShift._id,
        amount: normalizedAmountCents,
        description: description.trim(),
        notes: notes.trim() || undefined,
      })
      setAmountInput("")
      setDescription("")
      setNotes("")
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!selectedRestaurant) {
    return null
  }

  if (isLoadingShift) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-14 rounded-lg bg-muted animate-pulse" />
        ))}
      </div>
    )
  }

  if (!currentShift) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("exits.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            {t("exits.noShift")}
          </p>
        </CardContent>
      </Card>
    )
  }

  const rows = (exits as CashExitRow[]) ?? []

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{t("exits.title")}</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {t("exits.description")}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("exits.new")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="exit-amount" className="text-sm font-medium">
                {t("amount")}
              </label>
              <Input
                id="exit-amount"
                inputMode="decimal"
                placeholder="0.00"
                value={amountInput}
                onChange={(e) => {
                  const next = e.target.value.replace(",", ".")
                  if (next === "" || /^\d*\.?\d*$/.test(next)) {
                    setAmountInput(next)
                  }
                }}
              />
            </div>
            <div>
              <label htmlFor="exit-description" className="text-sm font-medium">
                {t("concept")}
              </label>
              <Input
                id="exit-description"
                placeholder={t("exits.conceptPlaceholder")}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label htmlFor="exit-notes" className="text-sm font-medium">
              {t("notes")}
            </label>
            <Textarea
              id="exit-notes"
              rows={3}
              placeholder={t("notesPlaceholder")}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {t("willRecord")} <span className="font-semibold text-foreground">{formatCurrency(normalizedAmountCents)}</span>
            </p>
            <Button
              onClick={() => void handleSubmit()}
              disabled={isSubmitting || normalizedAmountCents <= 0 || !description.trim()}
            >
              {isSubmitting ? t("saving") : t("exits.submit")}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>{t("exits.shiftTitle")}</span>
            <span className="text-base font-semibold text-amber-600">
              -{formatCurrency(totalAmount)}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoadingExits ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 rounded bg-muted animate-pulse" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("exits.empty")}
            </p>
          ) : (
            <div className="space-y-3">
              {rows.map((entry) => (
                <div
                  key={entry._id}
                  className="rounded-lg border p-3 flex items-start justify-between gap-3"
                >
                  <div>
                    <p className="font-medium text-foreground">{entry.description}</p>
                    {entry.notes && (
                      <p className="text-sm text-muted-foreground mt-1">{entry.notes}</p>
                    )}
                    <p className="text-xs text-muted-foreground mt-1">
                      {new Date(entry.created_at).toLocaleString(dateLocale(locale))} {entry.created_by_name ? `· ${entry.created_by_name}` : ""}
                    </p>
                  </div>
                  <div className="text-sm font-semibold text-amber-600">
                    -{formatCurrency(entry.amount)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { IconDoorEnter } from "@tabler/icons-react"
import { useOpenShift } from "@/lib/hooks/use-register-shifts"
import { toast } from "sonner"

interface OpenShiftFormProps {
  restaurantId: string
}

export function OpenShiftForm({ restaurantId }: OpenShiftFormProps) {
  const t = useTranslations("registerClosings.open")
  const tShift = useTranslations("registerClosings.shift")
  const { mutate: openShift } = useOpenShift()
  const [openingCashInput, setOpeningCashInput] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSubmitting(true)

    try {
      // Convert euros to cents
      const euros = parseFloat(openingCashInput.replace(",", ".")) || 0
      const cents = Math.round(euros * 100)

      await openShift({
        restaurantId,
        openingCash: cents,
      })

      toast.success(tShift("openShift"))
      setOpeningCashInput("")
    } catch {
      // Error already handled by hook
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Card className="max-w-md mx-auto">
      <CardHeader className="text-center">
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
          <IconDoorEnter className="h-6 w-6 text-primary" />
        </div>
        <CardTitle>{t("title")}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {t("openingCashDescription")}
        </p>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="opening-cash">{t("openingCash")}</Label>
            <div className="relative">
              <Input
                id="opening-cash"
                type="text"
                inputMode="decimal"
                placeholder={t("openingCashPlaceholder")}
                value={openingCashInput}
                onChange={(e) => setOpeningCashInput(e.target.value)}
                className="pr-8 text-lg"
                autoFocus
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                &euro;
              </span>
            </div>
          </div>
          <Button
            type="submit"
            className="w-full"
            disabled={isSubmitting}
          >
            {isSubmitting ? t("opening") : t("open")}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

"use client"

import { useState } from "react"
import { useTranslations } from "next-intl"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { SalesSummaryCard } from "./sales-summary-card"
import { useGenerateXReport } from "@/lib/hooks/use-register-shifts"
import { toast } from "sonner"
import { Id } from "@/convex/_generated/dataModel"

interface XReportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  restaurantId: string
  shiftId: Id<"register_shifts">
  summary: {
    subtotal?: number
    total_sales: number
    total_orders: number
    sales_cash: number
    sales_card: number
    card_tips_total?: number
    card_collected_total?: number
    sales_digital: number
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

export function XReportDialog({
  open,
  onOpenChange,
  restaurantId,
  shiftId,
  summary,
}: XReportDialogProps) {
  const t = useTranslations("registerClosings")
  const { mutate: generateXReport } = useGenerateXReport()
  const [isGenerating, setIsGenerating] = useState(false)

  const handleGenerate = async () => {
    setIsGenerating(true)
    try {
      await generateXReport({ restaurantId, shiftId })
      toast.success(t("report.xReportGenerated"))
      onOpenChange(false)
    } catch {
      // Error already handled by hook
    } finally {
      setIsGenerating(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("report.xReport")}</DialogTitle>
          <DialogDescription>
            {t("report.generateXDescription")}
          </DialogDescription>
        </DialogHeader>

        <div className="py-2">
          {summary ? (
            <SalesSummaryCard data={{ ...summary, average_ticket: summary.average_ticket }} />
          ) : (
            <p className="text-sm text-muted-foreground text-center py-4">
              {t("sales.totalOrders")}: 0
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("close.cancel")}
          </Button>
          <Button onClick={handleGenerate} disabled={isGenerating}>
            {isGenerating ? t("report.generating") : t("report.generateX")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

"use client"

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { IconAlertTriangle } from "@tabler/icons-react"
import { useTranslations } from "next-intl"

interface StockShortage {
  ingredientId: string
  ingredientName: string
  required: number
  available: number
  shortage: number
  unit: string
}

interface StockWarningDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  itemName: string
  shortages: StockShortage[]
  onConfirm: () => void
  onCancel: () => void
}

export function StockWarningDialog({
  open,
  onOpenChange,
  itemName,
  shortages,
  onConfirm,
  onCancel,
}: StockWarningDialogProps) {
  const t = useTranslations("register")

  const handleCancel = () => {
    onCancel()
    onOpenChange(false)
  }

  const handleConfirm = () => {
    onConfirm()
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-3 mb-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/30">
              <IconAlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400" />
            </div>
            <DialogTitle className="text-lg font-semibold">
              {t("stockWarning.title")}
            </DialogTitle>
          </div>
          <DialogDescription className="text-sm text-muted-foreground">
            {t("stockWarning.description", { itemName })}
          </DialogDescription>
        </DialogHeader>

        <div className="py-4">
          <div className="space-y-3">
            {shortages.map((shortage) => (
              <div
                key={shortage.ingredientId}
                className="flex items-center justify-between p-3 bg-amber-50 dark:bg-amber-900/20 rounded-lg border border-amber-200 dark:border-amber-800"
              >
                <div>
                  <p className="font-medium text-sm text-gray-900 dark:text-foreground">
                    {shortage.ingredientName}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t("stockWarning.available")}: {shortage.available} {shortage.unit}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-medium text-amber-600 dark:text-amber-400">
                    {t("stockWarning.required")}: {shortage.required} {shortage.unit}
                  </p>
                  <p className="text-xs text-red-600 dark:text-red-400">
                    {t("stockWarning.shortage")}: {shortage.shortage} {shortage.unit}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <DialogFooter className="flex gap-2 sm:gap-0">
          <Button variant="outline" onClick={handleCancel} className="flex-1 sm:flex-none">
            {t("stockWarning.cancel")}
          </Button>
          <Button
            variant="default"
            onClick={handleConfirm}
            className="flex-1 sm:flex-none bg-amber-600 hover:bg-amber-700 text-white"
          >
            {t("stockWarning.addAnyway")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

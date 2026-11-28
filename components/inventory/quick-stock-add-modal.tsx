"use client"

import { useState } from "react"
import { Plus } from "lucide-react"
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
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  useUpdateIngredientStock,
  type Ingredient,
  type ManualAdjustmentType,
} from "@/lib/hooks/use-ingredients"
import { useRestaurantStore } from "@/lib/store/restaurant-store"

interface QuickStockAddModalProps {
  ingredient: Ingredient
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * What a person records by hand: a delivery (adds), waste (removes) or a stock
 * count (sets the counted quantity; the difference is logged as a correction).
 */
const STOCK_ADJUSTMENT_TYPES = ["stock_in", "waste", "correction"] as const satisfies readonly ManualAdjustmentType[]
type StockAdjustmentType = (typeof STOCK_ADJUSTMENT_TYPES)[number]

export function QuickStockAddModal({
  ingredient,
  open,
  onOpenChange,
}: QuickStockAddModalProps) {
  const { selectedRestaurant } = useRestaurantStore()
  const t = useTranslations("inventory.quickStockAdd")
  const tUnits = useTranslations("inventory.units")
  const tAdjustmentTypes = useTranslations("inventory.adjustments.adjustmentTypes")

  const [quantity, setQuantity] = useState("")
  const [adjustmentType, setAdjustmentType] = useState<StockAdjustmentType>("stock_in")
  const [notes, setNotes] = useState("")
  const [unitCost, setUnitCost] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)

  const { mutate: updateStock } = useUpdateIngredientStock()

  const current = ingredient.current_stock_quantity
  const entered = quantity.trim() === "" ? NaN : parseFloat(quantity)
  // Signed change to the stock, rounded like the ledger (4 decimals).
  const quantityChange = Number.isFinite(entered)
    ? Math.round(
        (adjustmentType === "stock_in" ? entered : adjustmentType === "waste" ? -entered : entered - current) * 10000
      ) / 10000
    : 0
  const newStockLevel = current + quantityChange
  const wasteTooLarge = adjustmentType === "waste" && Number.isFinite(entered) && entered > current
  const isValidQuantity =
    Number.isFinite(entered) &&
    (adjustmentType === "correction" ? entered >= 0 && quantityChange !== 0 : entered > 0) &&
    !wasteTooLarge

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedRestaurant?._id || !isValidQuantity) return

    setIsSubmitting(true)
    try {
      await updateStock({
        ingredientId: ingredient._id,
        restaurantId: selectedRestaurant._id,
        quantityChange,
        adjustmentType,
        referenceType:
          adjustmentType === "stock_in" ? "supplier_delivery" : adjustmentType === "correction" ? "stocktake" : "manual",
        notes: notes || undefined,
        unitCost: adjustmentType === "stock_in" && unitCost !== "" ? parseFloat(unitCost) * 100 : undefined,
      })
      // Reset form and close
      setQuantity("")
      setAdjustmentType("stock_in")
      setNotes("")
      setUnitCost("")
      onOpenChange(false)
    } catch {
      // Error handled by hook's toast
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) {
      // Reset form when closing
      setQuantity("")
      setAdjustmentType("stock_in")
      setNotes("")
      setUnitCost("")
    }
    onOpenChange(newOpen)
  }

  const unitLabel = tUnits(ingredient.base_unit)

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="h-5 w-5 text-green-600" />
            {t("title")}
          </DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Ingredient name (read-only) */}
          <div className="space-y-2">
            <Label>{t("ingredient")}</Label>
            <div className="p-3 bg-muted/50 rounded-md">
              <p className="font-medium">{ingredient.name}</p>
              {ingredient.sku && (
                <p className="text-sm text-muted-foreground">
                  SKU: {ingredient.sku}
                </p>
              )}
            </div>
          </div>

          {/* Current stock display */}
          <div className="space-y-2">
            <Label>{t("currentStock")}</Label>
            <div className="p-3 bg-muted/50 rounded-md">
              <span className="font-medium">
                {ingredient.current_stock_quantity.toFixed(2)}
              </span>
              <span className="text-muted-foreground ml-1">{unitLabel}</span>
            </div>
          </div>

          {/* Adjustment type */}
          <div className="space-y-2">
            <Label htmlFor="adjustmentType">{t("adjustmentType")}</Label>
            <Select
              value={adjustmentType}
              onValueChange={(value) => setAdjustmentType(value as StockAdjustmentType)}
            >
              <SelectTrigger id="adjustmentType">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STOCK_ADJUSTMENT_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {type === "correction" ? t("stockCount") : tAdjustmentTypes(type)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Quantity input */}
          <div className="space-y-2">
            <Label htmlFor="quantity">
              {adjustmentType === "stock_in"
                ? t("quantity")
                : adjustmentType === "waste"
                  ? t("quantityWaste")
                  : t("quantityCounted")}
            </Label>
            <div className="relative">
              <Input
                id="quantity"
                type="number"
                step="0.01"
                min={adjustmentType === "correction" ? "0" : "0.01"}
                max={adjustmentType === "waste" ? String(current) : undefined}
                placeholder="0"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="pr-14"
                autoFocus
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                {unitLabel}
              </span>
            </div>
            {adjustmentType === "correction" && (
              <p className="text-xs text-muted-foreground">{t("countHint")}</p>
            )}
            {wasteTooLarge && (
              <p className="text-xs text-red-600">{t("wasteTooLarge", { stock: current.toFixed(2), unit: unitLabel })}</p>
            )}
          </div>

          {/* Purchase price: refreshes the average cost */}
          {adjustmentType === "stock_in" && (
            <div className="space-y-2">
              <Label htmlFor="unitCost">{t("unitCost", { unit: unitLabel })}</Label>
              <Input
                id="unitCost"
                type="number"
                step="any"
                min="0"
                placeholder={String(ingredient.current_cost_per_unit / 100)}
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">{t("unitCostHint")}</p>
            </div>
          )}

          {/* New stock preview */}
          {isValidQuantity && (
            <div className="space-y-2">
              <Label>{t("newStock")}</Label>
              <div
                className={
                  quantityChange > 0
                    ? "p-3 rounded-md border bg-green-50 border-green-200 text-green-700 dark:bg-green-950/30 dark:border-green-900/50 dark:text-green-400"
                    : "p-3 rounded-md border bg-red-50 border-red-200 text-red-700 dark:bg-red-950/30 dark:border-red-900/50 dark:text-red-400"
                }
              >
                <span className="font-medium">{newStockLevel.toFixed(2)}</span>
                <span className="ml-1">{unitLabel}</span>
                <span className="text-sm ml-2">
                  ({quantityChange > 0 ? "+" : ""}
                  {quantityChange.toFixed(2)})
                </span>
              </div>
            </div>
          )}

          {/* Notes */}
          <div className="space-y-2">
            <Label htmlFor="notes">{t("notes")}</Label>
            <Textarea
              id="notes"
              placeholder={t("notesPlaceholder")}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
            />
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={isSubmitting}
            >
              {t("cancel")}
            </Button>
            <Button
              type="submit"
              disabled={!isValidQuantity || isSubmitting}
              className={adjustmentType === "stock_in" ? "bg-green-600 hover:bg-green-700" : undefined}
            >
              {isSubmitting ? t("saving") : adjustmentType === "stock_in" ? t("addStock") : t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

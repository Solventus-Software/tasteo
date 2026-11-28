"use client"

import { useEffect, useId, useMemo, useState } from "react"
import { Plus, Trash2, AlertCircle, X, ChevronDown, ArrowRightLeft, Minus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { formatCurrency, formatUnitCost } from "@/lib/utils/currency"
import { useIngredients } from "@/lib/hooks/use-ingredients"
import { Doc } from "@/convex/_generated/dataModel"
import { OptionOperation } from "@/lib/hooks/use-option-recipes"

const MARGIN_THRESHOLDS = {
  LOW: 30,
  MEDIUM: 50,
} as const

export interface OptionRecipeIngredient {
  _id?: string
  ingredientId: string
  ingredientName: string
  ingredientUnit: string
  operation: OptionOperation
  replacesIngredientId: string | null
  replacesIngredientName: string | null
  quantity: number
  costAtTime: number
  customShrinkageRate: number | null
  ingredientCost: number
  shrinkageCost: number
  totalCost: number
  defaultShrinkageRate: number
  notes: string | null
}

export function calculateIngredientCosts(
  costPerUnit: number,
  quantity: number,
  shrinkageRate: number
): { ingredientCost: number; shrinkageCost: number; totalCost: number } {
  const ingredientCost = Math.round(costPerUnit * quantity)
  const shrinkageCost = Math.round(ingredientCost * shrinkageRate)
  const totalCost = ingredientCost + shrinkageCost
  return { ingredientCost, shrinkageCost, totalCost }
}

function getMarginColor(marginPercent: number): string {
  if (marginPercent < MARGIN_THRESHOLDS.LOW) {
    return "text-red-600 dark:text-red-400"
  }
  if (marginPercent < MARGIN_THRESHOLDS.MEDIUM) {
    return "text-yellow-600 dark:text-yellow-400"
  }
  return "text-green-600 dark:text-green-400"
}

function getMarginBadgeClass(marginPercent: number): string {
  if (marginPercent < MARGIN_THRESHOLDS.LOW) {
    return "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300"
  }
  if (marginPercent < MARGIN_THRESHOLDS.MEDIUM) {
    return "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300"
  }
  return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
}

function getOperationBadgeClass(operation: OptionOperation): string {
  switch (operation) {
    case "add":
      return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
    case "replace":
      return "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300"
    case "remove":
      return "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300"
    default:
      return "bg-muted text-muted-foreground"
  }
}

interface IngredientRowProps {
  ingredient: OptionRecipeIngredient
  onQuantityChange: (quantity: number) => void
  onShrinkageChange: (shrinkage: number | null) => void
  onOperationChange: (operation: OptionOperation) => void
  onReplacesIngredientChange: (ingredientId: string | null, ingredientName: string | null) => void
  onRemove: () => void
  disabled?: boolean
  baseIngredients: Array<{ id: string; name: string; unit: string }>
  t: (key: string) => string
  tUnits: (key: string) => string
}

export function IngredientRow({
  ingredient,
  onQuantityChange,
  onShrinkageChange,
  onOperationChange,
  onReplacesIngredientChange,
  onRemove,
  disabled,
  baseIngredients,
  t,
  tUnits,
}: IngredientRowProps) {
  const replacesListId = useId()
  const [quantityInput, setQuantityInput] = useState(ingredient.quantity.toString())
  const [shrinkageInput, setShrinkageInput] = useState(
    ingredient.customShrinkageRate !== null
      ? (ingredient.customShrinkageRate * 100).toString()
      : ""
  )
  const [showShrinkageOverride, setShowShrinkageOverride] = useState(
    ingredient.customShrinkageRate !== null
  )
  const [replacesOpen, setReplacesOpen] = useState(false)

  useEffect(() => {
    setQuantityInput(ingredient.quantity.toString())
  }, [ingredient.quantity])

  useEffect(() => {
    if (ingredient.customShrinkageRate !== null) {
      setShrinkageInput((ingredient.customShrinkageRate * 100).toString())
      setShowShrinkageOverride(true)
    } else {
      setShrinkageInput("")
      setShowShrinkageOverride(false)
    }
  }, [ingredient.customShrinkageRate])

  const handleQuantityBlur = () => {
    const value = parseFloat(quantityInput)
    if (!isNaN(value) && value >= 0) {
      onQuantityChange(value)
    } else {
      setQuantityInput(ingredient.quantity.toString())
    }
  }

  const handleShrinkageBlur = () => {
    if (!shrinkageInput) {
      onShrinkageChange(null)
      return
    }
    const value = parseFloat(shrinkageInput)
    if (!isNaN(value) && value >= 0 && value <= 100) {
      onShrinkageChange(value / 100)
    } else {
      setShrinkageInput(
        ingredient.customShrinkageRate !== null
          ? (ingredient.customShrinkageRate * 100).toString()
          : ""
      )
    }
  }

  const effectiveShrinkageRate =
    ingredient.customShrinkageRate ?? ingredient.defaultShrinkageRate

  const isRemoveOperation = ingredient.operation === "remove"
  const isReplaceOperation = ingredient.operation === "replace"

  return (
    <div className="flex flex-col gap-3 p-4 bg-muted/50 rounded-lg border border-border">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Badge className={cn("text-xs", getOperationBadgeClass(ingredient.operation))}>
            {t(`operations.${ingredient.operation}`)}
          </Badge>
          <div>
            <span className="font-medium text-foreground">
              {ingredient.ingredientName}
            </span>
            {!isRemoveOperation && (
              <div className="text-sm text-muted-foreground">
                {formatUnitCost(ingredient.costAtTime)}/{tUnits(ingredient.ingredientUnit)}
              </div>
            )}
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onRemove}
          disabled={disabled}
          className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label className="text-sm text-muted-foreground">
            {t("ingredientRow.operation")}
          </Label>
          <Select
            value={ingredient.operation}
            onValueChange={(value) => onOperationChange(value as OptionOperation)}
            disabled={disabled}
          >
            <SelectTrigger className="mt-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="add">
                <div className="flex items-center gap-2">
                  <Plus className="h-4 w-4 text-green-600" />
                  {t("operations.add")}
                </div>
              </SelectItem>
              <SelectItem value="replace">
                <div className="flex items-center gap-2">
                  <ArrowRightLeft className="h-4 w-4 text-blue-600" />
                  {t("operations.replace")}
                </div>
              </SelectItem>
              <SelectItem value="remove">
                <div className="flex items-center gap-2">
                  <Minus className="h-4 w-4 text-red-600" />
                  {t("operations.remove")}
                </div>
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isReplaceOperation && (
          <div>
            <Label className="text-sm text-muted-foreground">
              {t("ingredientRow.replacesIngredient")}
            </Label>
            <Popover open={replacesOpen} onOpenChange={setReplacesOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={replacesOpen}
                  aria-controls={replacesListId}
                  className="w-full justify-between mt-1"
                  disabled={disabled}
                >
                  {ingredient.replacesIngredientName ? (
                    <span className="truncate">{ingredient.replacesIngredientName}</span>
                  ) : (
                    <span className="text-muted-foreground">
                      {t("ingredientRow.selectReplaces")}
                    </span>
                  )}
                  <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-full p-0" align="start">
                <Command>
                  <CommandInput placeholder={t("ingredientRow.searchReplaces")} />
                  <CommandList id={replacesListId}>
                    {baseIngredients.length === 0 ? (
                      <CommandEmpty>{t("ingredientRow.noBaseIngredients")}</CommandEmpty>
                    ) : (
                      <CommandGroup>
                        {baseIngredients.map((baseIng) => (
                          <CommandItem
                            key={baseIng.id}
                            value={baseIng.name}
                            onSelect={() => {
                              onReplacesIngredientChange(baseIng.id, baseIng.name)
                              setReplacesOpen(false)
                            }}
                          >
                            {baseIng.name}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    )}
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>
        )}
      </div>

      {!isRemoveOperation && (
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label className="text-sm text-muted-foreground">
              {t("ingredientRow.quantity")} ({tUnits(ingredient.ingredientUnit)})
            </Label>
            <Input
              type="number"
              step="0.01"
              min="0.01"
              value={quantityInput}
              onChange={(e) => setQuantityInput(e.target.value)}
              onBlur={handleQuantityBlur}
              disabled={disabled}
              className="mt-1"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <Label className="text-sm text-muted-foreground">
                {t("ingredientRow.shrinkage")} (%)
              </Label>
              {!showShrinkageOverride && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowShrinkageOverride(true)}
                  disabled={disabled}
                  className="h-6 px-2 text-xs"
                >
                  {t("ingredientRow.override")}
                </Button>
              )}
            </div>
            {showShrinkageOverride ? (
              <div className="flex items-center gap-2 mt-1">
                <Input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={shrinkageInput}
                  onChange={(e) => setShrinkageInput(e.target.value)}
                  onBlur={handleShrinkageBlur}
                  disabled={disabled}
                  placeholder={(ingredient.defaultShrinkageRate * 100).toString()}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setShowShrinkageOverride(false)
                    setShrinkageInput("")
                    onShrinkageChange(null)
                  }}
                  disabled={disabled}
                  className="shrink-0"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <div className="mt-1 text-sm text-muted-foreground py-2">
                {(effectiveShrinkageRate * 100).toFixed(1)}% ({t("ingredientRow.default")})
              </div>
            )}
          </div>
        </div>
      )}

      {!isRemoveOperation && (
        <div className="flex justify-between text-sm border-t border-border pt-3">
          <div className="text-muted-foreground">
            <span>{t("ingredientRow.baseCost")}: </span>
            <span className="font-medium">{formatCurrency(ingredient.ingredientCost)}</span>
            {ingredient.shrinkageCost > 0 && (
              <>
                <span className="mx-1">+</span>
                <span>{t("ingredientRow.shrinkageCost")}: </span>
                <span className="font-medium">{formatCurrency(ingredient.shrinkageCost)}</span>
              </>
            )}
          </div>
          <div className="font-semibold text-foreground">
            {formatCurrency(ingredient.totalCost)}
          </div>
        </div>
      )}

      {isRemoveOperation && (
        <div className="text-sm text-muted-foreground border-t border-border pt-3">
          {t("ingredientRow.removeDescription")}
        </div>
      )}
    </div>
  )
}

interface AddIngredientDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onAdd: (ingredientId: string, quantity: number, operation: OptionOperation, replacesIngredientId?: string) => void
  existingIngredientIds: Set<string>
  baseIngredients: Array<{ id: string; name: string; unit: string }>
  restaurantId: string
  t: (key: string) => string
  tUnits: (key: string) => string
}

export function AddIngredientDialog({
  open,
  onOpenChange,
  onAdd,
  existingIngredientIds,
  baseIngredients,
  restaurantId,
  t,
  tUnits,
}: AddIngredientDialogProps) {
  const searchListId = useId()
  const replacesListId = useId()
  const [searchOpen, setSearchOpen] = useState(false)
  const [replacesOpen, setReplacesOpen] = useState(false)
  const [selectedIngredient, setSelectedIngredient] = useState<Doc<"ingredients"> | null>(null)
  const [quantity, setQuantity] = useState("")
  const [operation, setOperation] = useState<OptionOperation>("add")
  const [replacesIngredient, setReplacesIngredient] = useState<{ id: string; name: string } | null>(null)

  const { ingredients, isLoading } = useIngredients(restaurantId, { isActive: true })

  const availableIngredients = useMemo(() => {
    return ingredients.filter((ing) => !existingIngredientIds.has(ing._id))
  }, [ingredients, existingIngredientIds])

  const resetAndClose = () => {
    setSelectedIngredient(null)
    setQuantity("")
    setOperation("add")
    setReplacesIngredient(null)
    onOpenChange(false)
  }

  const handleAdd = () => {
    if (!selectedIngredient) return

    if (operation === "remove") {
      onAdd(selectedIngredient._id, 0, operation, undefined)
      resetAndClose()
      return
    }

    const qty = parseFloat(quantity)
    if (isNaN(qty) || qty <= 0) {
      toast.error(t("addIngredientDialog.invalidQuantity"))
      return
    }

    if (operation === "replace" && !replacesIngredient) {
      toast.error(t("addIngredientDialog.selectReplacesRequired"))
      return
    }

    onAdd(selectedIngredient._id, qty, operation, replacesIngredient?.id)
    resetAndClose()
  }

  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) {
      setSelectedIngredient(null)
      setQuantity("")
      setOperation("add")
      setReplacesIngredient(null)
    }
    onOpenChange(newOpen)
  }

  const showQuantityInput = operation !== "remove"
  const showReplacesSelector = operation === "replace"

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("addIngredientDialog.title")}</DialogTitle>
          <DialogDescription>
            {t("addIngredientDialog.description")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label>{t("addIngredientDialog.operation")}</Label>
            <Select value={operation} onValueChange={(value) => setOperation(value as OptionOperation)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="add">
                  <div className="flex items-center gap-2">
                    <Plus className="h-4 w-4 text-green-600" />
                    {t("operations.add")} - {t("operationDescriptions.add")}
                  </div>
                </SelectItem>
                <SelectItem value="replace">
                  <div className="flex items-center gap-2">
                    <ArrowRightLeft className="h-4 w-4 text-blue-600" />
                    {t("operations.replace")} - {t("operationDescriptions.replace")}
                  </div>
                </SelectItem>
                <SelectItem value="remove">
                  <div className="flex items-center gap-2">
                    <Minus className="h-4 w-4 text-red-600" />
                    {t("operations.remove")} - {t("operationDescriptions.remove")}
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>{t("addIngredientDialog.selectIngredient")}</Label>
            <Popover open={searchOpen} onOpenChange={setSearchOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={searchOpen}
                  aria-controls={searchListId}
                  className="w-full justify-between"
                >
                  {selectedIngredient ? (
                    <span className="truncate">{selectedIngredient.name}</span>
                  ) : (
                    <span className="text-muted-foreground">
                      {t("addIngredientDialog.searchPlaceholder")}
                    </span>
                  )}
                  <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-full p-0" align="start">
                <Command>
                  <CommandInput
                    placeholder={t("addIngredientDialog.searchPlaceholder")}
                  />
                  <CommandList id={searchListId}>
                    {isLoading ? (
                      <div className="p-2">
                        <Skeleton className="h-8 w-full" />
                      </div>
                    ) : availableIngredients.length === 0 ? (
                      <CommandEmpty>
                        {t("addIngredientDialog.noIngredients")}
                      </CommandEmpty>
                    ) : (
                      <CommandGroup>
                        {availableIngredients.map((ing) => (
                          <CommandItem
                            key={ing._id}
                            value={ing.name}
                            onSelect={() => {
                              setSelectedIngredient(ing)
                              setSearchOpen(false)
                            }}
                          >
                            <div className="flex flex-col">
                              <span>{ing.name}</span>
                              <span className="text-xs text-muted-foreground">
                                {formatUnitCost(ing.current_cost_per_unit)}/
                                {tUnits(ing.base_unit)}
                              </span>
                            </div>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    )}
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>

          {showReplacesSelector && (
            <div className="space-y-2">
              <Label>{t("addIngredientDialog.replacesIngredient")}</Label>
              <Popover open={replacesOpen} onOpenChange={setReplacesOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={replacesOpen}
                    aria-controls={replacesListId}
                    className="w-full justify-between"
                  >
                    {replacesIngredient ? (
                      <span className="truncate">{replacesIngredient.name}</span>
                    ) : (
                      <span className="text-muted-foreground">
                        {t("addIngredientDialog.selectReplacesPlaceholder")}
                      </span>
                    )}
                    <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0" align="start">
                  <Command>
                    <CommandInput placeholder={t("addIngredientDialog.searchReplacesPlaceholder")} />
                    <CommandList id={replacesListId}>
                      {baseIngredients.length === 0 ? (
                        <CommandEmpty>{t("addIngredientDialog.noBaseIngredients")}</CommandEmpty>
                      ) : (
                        <CommandGroup>
                          {baseIngredients.map((baseIng) => (
                            <CommandItem
                              key={baseIng.id}
                              value={baseIng.name}
                              onSelect={() => {
                                setReplacesIngredient({ id: baseIng.id, name: baseIng.name })
                                setReplacesOpen(false)
                              }}
                            >
                              {baseIng.name}
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      )}
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              <p className="text-xs text-muted-foreground">
                {t("addIngredientDialog.replacesHelpText")}
              </p>
            </div>
          )}

          {showQuantityInput && selectedIngredient && (
            <div className="space-y-2">
              <Label>
                {t("addIngredientDialog.quantity")} ({tUnits(selectedIngredient.base_unit)})
              </Label>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="0.00"
                autoFocus
              />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)}>
            {t("addIngredientDialog.cancel")}
          </Button>
          <Button
            onClick={handleAdd}
            disabled={
              !selectedIngredient ||
              (showQuantityInput && !quantity) ||
              (showReplacesSelector && !replacesIngredient)
            }
          >
            {t("addIngredientDialog.add")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

interface CostSummaryCardProps {
  totalCost: number
  priceAdjustment: number
  t: (key: string) => string
}

export function CostSummaryCard({
  totalCost,
  priceAdjustment,
  t,
}: CostSummaryCardProps) {
  const marginAmount = priceAdjustment - totalCost
  const marginPercent = priceAdjustment > 0 ? (marginAmount / priceAdjustment) * 100 : 0

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">{t("costSummary.title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">
              {t("costSummary.totalCost")}
            </span>
            <span className="font-semibold">{formatCurrency(totalCost)}</span>
          </div>
        </div>

        <div className="border-t pt-4 space-y-2">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">
              {t("costSummary.priceAdjustment")}
            </span>
            <span className="font-medium">{formatCurrency(priceAdjustment)}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-muted-foreground text-sm">
              {t("costSummary.margin")}
            </span>
            <div className="flex items-center gap-2">
              <span className={cn("font-semibold", getMarginColor(marginPercent))}>
                {formatCurrency(marginAmount)}
              </span>
              <Badge className={cn("text-xs", getMarginBadgeClass(marginPercent))}>
                {marginPercent.toFixed(1)}%
              </Badge>
            </div>
          </div>
        </div>

        {marginPercent < MARGIN_THRESHOLDS.LOW && totalCost > 0 && (
          <div className="flex items-start gap-2 p-3 bg-red-50 dark:bg-red-900/20 rounded-lg">
            <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-400 mt-0.5 shrink-0" />
            <span className="text-sm text-red-700 dark:text-red-300">
              {t("costSummary.lowMarginWarning")}
            </span>
          </div>
        )}

        {marginAmount < 0 && (
          <div className="flex items-start gap-2 p-3 bg-red-50 dark:bg-red-900/20 rounded-lg">
            <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-400 mt-0.5 shrink-0" />
            <span className="text-sm text-red-700 dark:text-red-300">
              {t("costSummary.negativeMarginWarning")}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

"use client"

import { useEffect, useId, useState, useMemo, useCallback } from "react"
import { Plus, Trash2, Save, AlertCircle, X, ChevronDown } from "lucide-react"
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
import { cn } from "@/lib/utils"
import { computeMargin } from "@/convex/lib/domain/menu/margin"
import { toast } from "sonner"
import { useTranslations } from "next-intl"
import { Doc } from "@/convex/_generated/dataModel"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { formatCurrency, formatUnitCost } from "@/lib/utils/currency"
import { useIngredients } from "@/lib/hooks/use-ingredients"
import {
  useItemRecipe,
  useCreateRecipe,
  useAddRecipeIngredient,
  useUpdateRecipeIngredient,
  useRemoveRecipeIngredient,
} from "@/lib/hooks/use-item-recipes"

const MARGIN_THRESHOLDS = {
  LOW: 30,
  MEDIUM: 50,
} as const

// =============================================================================
// Types
// =============================================================================

type Item = Doc<"items">

interface RecipeIngredient {
  _id?: string
  ingredientId: string
  ingredientName: string
  ingredientUnit: string
  quantity: number
  costAtTime: number
  customShrinkageRate: number | null
  ingredientCost: number
  shrinkageCost: number
  totalCost: number
  defaultShrinkageRate: number
}

interface RecipeBuilderProps {
  item: Item
  onClose?: () => void
  mode?: "create" | "edit"
}

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Calculate costs for an ingredient based on quantity and shrinkage.
 * All costs are in cents.
 */
function calculateIngredientCosts(
  costPerUnit: number,
  quantity: number,
  shrinkageRate: number
): { ingredientCost: number; shrinkageCost: number; totalCost: number } {
  const ingredientCost = Math.round(costPerUnit * quantity)
  const shrinkageCost = Math.round(ingredientCost * shrinkageRate)
  const totalCost = ingredientCost + shrinkageCost
  return { ingredientCost, shrinkageCost, totalCost }
}

/**
 * Determine margin color based on percentage.
 */
function getMarginColor(marginPercent: number): string {
  if (marginPercent < MARGIN_THRESHOLDS.LOW) {
    return "text-red-600 dark:text-red-400"
  }
  if (marginPercent < MARGIN_THRESHOLDS.MEDIUM) {
    return "text-yellow-600 dark:text-yellow-400"
  }
  return "text-green-600 dark:text-green-400"
}

/**
 * Determine margin badge variant based on percentage.
 */
function getMarginBadgeClass(marginPercent: number): string {
  if (marginPercent < MARGIN_THRESHOLDS.LOW) {
    return "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300"
  }
  if (marginPercent < MARGIN_THRESHOLDS.MEDIUM) {
    return "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300"
  }
  return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
}

// =============================================================================
// Sub-components
// =============================================================================

interface IngredientRowProps {
  ingredient: RecipeIngredient
  onQuantityChange: (quantity: number) => void
  onShrinkageChange: (shrinkage: number | null) => void
  onRemove: () => void
  disabled?: boolean
  t: (key: string) => string
  tUnits: (key: string) => string
}

function IngredientRow({
  ingredient,
  onQuantityChange,
  onShrinkageChange,
  onRemove,
  disabled,
  t,
  tUnits,
}: IngredientRowProps) {
  const [quantityInput, setQuantityInput] = useState(ingredient.quantity.toString())
  const [shrinkageInput, setShrinkageInput] = useState(
    ingredient.customShrinkageRate !== null
      ? (ingredient.customShrinkageRate * 100).toString()
      : ""
  )
  const [showShrinkageOverride, setShowShrinkageOverride] = useState(
    ingredient.customShrinkageRate !== null
  )

  // Sync quantity input when ingredient changes
  useEffect(() => {
    setQuantityInput(ingredient.quantity.toString())
  }, [ingredient.quantity])

  // Sync shrinkage input when ingredient changes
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
    if (!isNaN(value) && value > 0) {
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

  return (
    <div className="flex flex-col gap-3 p-4 bg-muted/50 rounded-lg border border-border">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div>
            <span className="font-medium text-foreground">
              {ingredient.ingredientName}
            </span>
            <div className="text-sm text-muted-foreground">
              {formatUnitCost(ingredient.costAtTime)}/{tUnits(ingredient.ingredientUnit)}
            </div>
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
        {/* Quantity */}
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

        {/* Shrinkage Override */}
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

      {/* Cost breakdown */}
      <div className="flex justify-between text-sm border-t border-border pt-3">
        <div className="text-muted-foreground">
          <span>{t("ingredientRow.baseCost")}: </span>
          <span className="font-medium text-foreground">{formatCurrency(ingredient.ingredientCost)}</span>
          {ingredient.shrinkageCost > 0 && (
            <>
              <span className="mx-1">+</span>
              <span>{t("ingredientRow.shrinkageCost")}: </span>
              <span className="font-medium text-foreground">{formatCurrency(ingredient.shrinkageCost)}</span>
            </>
          )}
        </div>
        <div className="font-semibold text-foreground">
          {formatCurrency(ingredient.totalCost)}
        </div>
      </div>
    </div>
  )
}

interface AddIngredientDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onAdd: (ingredientId: string, quantity: number) => void
  existingIngredientIds: Set<string>
  restaurantId: string
  t: (key: string) => string
  tUnits: (key: string) => string
}

function AddIngredientDialog({
  open,
  onOpenChange,
  onAdd,
  existingIngredientIds,
  restaurantId,
  t,
  tUnits,
}: AddIngredientDialogProps) {
  const comboboxListId = useId()
  const [selectedIngredient, setSelectedIngredient] = useState<Doc<"ingredients"> | null>(null)
  const [comboboxOpen, setComboboxOpen] = useState(false)
  const [quantity, setQuantity] = useState("")

  const { ingredients, isLoading } = useIngredients(restaurantId, { isActive: true })

  const availableIngredients = useMemo(() => {
    return ingredients.filter((ing) => !existingIngredientIds.has(ing._id))
  }, [ingredients, existingIngredientIds])

  const handleAdd = () => {
    if (!selectedIngredient) return
    const qty = parseFloat(quantity)
    if (isNaN(qty) || qty <= 0) {
      toast.error(t("addIngredientDialog.invalidQuantity"))
      return
    }
    onAdd(selectedIngredient._id, qty)
    // Reset state
    setSelectedIngredient(null)
    setQuantity("")
    onOpenChange(false)
  }

  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) {
      setSelectedIngredient(null)
      setQuantity("")
      setComboboxOpen(false)
    }
    onOpenChange(newOpen)
  }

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
          {/* Ingredient selector */}
          <div className="space-y-2">
            <Label>{t("addIngredientDialog.selectIngredient")}</Label>
            <Popover open={comboboxOpen} onOpenChange={setComboboxOpen} modal={true}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={comboboxOpen}
                  aria-controls={comboboxListId}
                  className="w-full justify-between"
                  type="button"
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
              <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                <Command>
                  <CommandInput placeholder={t("addIngredientDialog.searchPlaceholder")} />
                  <CommandList id={comboboxListId} className="max-h-[200px]">
                    <CommandEmpty>
                      {t("addIngredientDialog.noIngredients")}
                    </CommandEmpty>
                    {isLoading ? (
                      <div className="p-2">
                        <Skeleton className="h-8 w-full" />
                      </div>
                    ) : (
                      <CommandGroup>
                        {availableIngredients.map((ing) => (
                          <CommandItem
                            key={ing._id}
                            value={ing.name}
                            onSelect={() => {
                              setSelectedIngredient(ing)
                              setComboboxOpen(false)
                            }}
                          >
                            <div className="flex flex-col">
                              <span>{ing.name}</span>
                              <span className="text-xs text-muted-foreground">
                                {formatUnitCost(ing.current_cost_per_unit)}/{tUnits(ing.base_unit)}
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

          {/* Quantity input */}
          {selectedIngredient && (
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
          <Button onClick={handleAdd} disabled={!selectedIngredient || !quantity}>
            {t("addIngredientDialog.add")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

interface CostSummaryCardProps {
  baseCost: number
  shrinkageCost: number
  totalCost: number
  yieldQuantity: number
  itemPrice: number
  t: (key: string) => string
  vatRate: number
}

function CostSummaryCard({
  baseCost,
  shrinkageCost,
  totalCost,
  yieldQuantity,
  itemPrice,
  vatRate,
  t,
}: CostSummaryCardProps) {
  const costPerUnit = yieldQuantity > 0 ? Math.round(totalCost / yieldQuantity) : totalCost
  // Same arithmetic as the server: margin on the net (VAT-excluded) price.
  const { netPriceCents, marginPercent } = computeMargin({ priceCents: itemPrice, costCents: costPerUnit, vatRate })
  const marginAmount = netPriceCents - costPerUnit

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">{t("costSummary.title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Cost breakdown */}
        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">
              {t("costSummary.baseCost")}
            </span>
            <span className="font-medium">{formatCurrency(baseCost)}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">
              {t("costSummary.shrinkageCost")}
            </span>
            <span className="font-medium">{formatCurrency(shrinkageCost)}</span>
          </div>
          <div className="flex justify-between text-sm border-t pt-2">
            <span className="font-medium text-foreground">
              {t("costSummary.totalCost")}
            </span>
            <span className="font-semibold">{formatCurrency(totalCost)}</span>
          </div>
        </div>

        {/* Per unit cost (if yield > 1) */}
        {yieldQuantity > 1 && (
          <div className="flex justify-between text-sm border-t pt-2">
            <span className="text-muted-foreground">
              {t("costSummary.costPerUnit")}
            </span>
            <span className="font-medium">{formatCurrency(costPerUnit)}</span>
          </div>
        )}

        {/* Price and margin */}
        <div className="border-t pt-4 space-y-2">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">
              {t("costSummary.salePrice")}
            </span>
            <span className="font-medium">{formatCurrency(itemPrice)}</span>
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

        {/* Margin warning */}
        {marginPercent < MARGIN_THRESHOLDS.LOW && totalCost > 0 && (
          <div className="flex items-start gap-2 p-3 bg-red-50 dark:bg-red-900/20 rounded-lg">
            <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-400 mt-0.5 shrink-0" />
            <span className="text-sm text-red-700 dark:text-red-300">
              {t("costSummary.lowMarginWarning")}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// =============================================================================
// Main Component
// =============================================================================

export function RecipeBuilder({ item, onClose, mode = "edit" }: RecipeBuilderProps) {
  const { selectedRestaurant } = useRestaurantStore()
  const t = useTranslations("inventory.recipeBuilder")
  const tUnits = useTranslations("inventory.units")

  // Determine if we're creating or editing based on whether recipe exists
  const { recipe, isLoading: recipeLoading } = useItemRecipe(
    item._id,
    selectedRestaurant?._id
  )

  const isCreateMode = mode === "create" || (!recipeLoading && !recipe)

  // Mutations
  const { mutateAsync: createRecipe } = useCreateRecipe()
  const { mutateAsync: addIngredient } = useAddRecipeIngredient()
  const { mutateAsync: updateIngredient } = useUpdateRecipeIngredient()
  const { mutateAsync: removeIngredient } = useRemoveRecipeIngredient()

  // Fetch all ingredients for adding
  const { ingredients: allIngredients } = useIngredients(selectedRestaurant?._id, {
    isActive: true,
  })

  // Local state for recipe ingredients
  const [localIngredients, setLocalIngredients] = useState<RecipeIngredient[]>([])
  const [yieldQuantity, setYieldQuantity] = useState(1)
  const [recipeName, setRecipeName] = useState("")
  const [addDialogOpen, setAddDialogOpen] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [hasLocalChanges, setHasLocalChanges] = useState(false)

  // Initialize from existing recipe or set defaults
  useEffect(() => {
    if (recipe && recipe.items) {
      // Edit mode - populate from existing recipe
      // Recipe items come from transformRecipeToResponse with camelCase fields
      const mappedIngredients: RecipeIngredient[] = recipe.items.map((ri) => {
        // Find ingredient to get default shrinkage
        const ing = allIngredients.find((i) => i._id === ri.ingredientId)
        return {
          _id: ri._id as string,
          ingredientId: ri.ingredientId as string,
          ingredientName: ri.ingredientName,
          ingredientUnit: ri.ingredientUnit,
          quantity: ri.quantity,
          costAtTime: ri.costAtTime,
          customShrinkageRate: ri.customShrinkageRate,
          ingredientCost: ri.ingredientCost,
          shrinkageCost: ri.shrinkageCost,
          totalCost: ri.totalCost,
          defaultShrinkageRate: ing?.default_shrinkage_rate ?? 0.05,
        }
      })
      setLocalIngredients(mappedIngredients)
      setYieldQuantity(recipe.yieldQuantity)
      setRecipeName(recipe.name)
    } else if (isCreateMode) {
      // Create mode - set defaults
      setRecipeName(item.name)
      setYieldQuantity(1)
      setLocalIngredients([])
    }
  }, [recipe, isCreateMode, item.name, allIngredients])

  // Calculate totals from local ingredients
  const totals = useMemo(() => {
    let baseCost = 0
    let shrinkageCost = 0
    for (const ing of localIngredients) {
      baseCost += ing.ingredientCost
      shrinkageCost += ing.shrinkageCost
    }
    return {
      baseCost,
      shrinkageCost,
      totalCost: baseCost + shrinkageCost,
    }
  }, [localIngredients])

  // Existing ingredient IDs for filtering
  const existingIngredientIds = useMemo(() => {
    return new Set(localIngredients.map((i) => i.ingredientId))
  }, [localIngredients])

  // Handlers
  const handleQuantityChange = useCallback(
    (ingredientId: string, newQuantity: number) => {
      setLocalIngredients((prev) =>
        prev.map((ing) => {
          if (ing.ingredientId !== ingredientId) return ing
          const shrinkageRate = ing.customShrinkageRate ?? ing.defaultShrinkageRate
          const costs = calculateIngredientCosts(ing.costAtTime, newQuantity, shrinkageRate)
          return {
            ...ing,
            quantity: newQuantity,
            ...costs,
          }
        })
      )
    },
    []
  )

  const handleShrinkageChange = useCallback(
    (ingredientId: string, newShrinkage: number | null) => {
      setLocalIngredients((prev) =>
        prev.map((ing) => {
          if (ing.ingredientId !== ingredientId) return ing
          const shrinkageRate = newShrinkage ?? ing.defaultShrinkageRate
          const costs = calculateIngredientCosts(ing.costAtTime, ing.quantity, shrinkageRate)
          return {
            ...ing,
            customShrinkageRate: newShrinkage,
            ...costs,
          }
        })
      )
    },
    []
  )

  const handleRemoveIngredient = useCallback((ingredientId: string) => {
    setLocalIngredients((prev) => prev.filter((ing) => ing.ingredientId !== ingredientId))
  }, [])

  const handleAddIngredient = useCallback(
    (ingredientId: string, quantity: number) => {
      const ingredient = allIngredients.find((i) => i._id === ingredientId)
      if (!ingredient) return

      const shrinkageRate = ingredient.default_shrinkage_rate
      const costs = calculateIngredientCosts(
        ingredient.current_cost_per_unit,
        quantity,
        shrinkageRate
      )

      const newIngredient: RecipeIngredient = {
        ingredientId: ingredient._id,
        ingredientName: ingredient.name,
        ingredientUnit: ingredient.base_unit,
        quantity,
        costAtTime: ingredient.current_cost_per_unit,
        customShrinkageRate: null,
        defaultShrinkageRate: shrinkageRate,
        ...costs,
      }

      setLocalIngredients((prev) => [...prev, newIngredient])
    },
    [allIngredients]
  )

  const handleSave = async () => {
    if (!selectedRestaurant?._id) return

    if (localIngredients.length === 0) {
      toast.error(t("validation.noIngredients"))
      return
    }

    setIsSaving(true)

    try {
      if (isCreateMode) {
        // Create new recipe with all ingredients
        // One mutation persists the recipe with its lines (the previous version
        // created an empty recipe, slept 500 ms and lost every ingredient).
        await createRecipe({
          restaurantId: selectedRestaurant._id,
          itemId: item._id,
          name: recipeName || item.name,
          yieldQuantity,
          yieldUnit: "portion",
          items: localIngredients.map((ing) => ({
            ingredientId: ing.ingredientId,
            quantity: ing.quantity,
            customShrinkageRate: ing.customShrinkageRate ?? undefined,
          })),
        })

        toast.success(t("toast.createSuccess"))
      } else if (recipe) {
        // Update existing recipe - sync changes
        // For simplicity, we'll update each ingredient that changed
        // and add/remove as needed

        // Remove ingredients that are no longer in the list
        for (const recipeItem of recipe.items) {
          if (!localIngredients.find((li) => li._id === recipeItem._id)) {
            await removeIngredient({
              recipeId: recipe._id,
              recipeItemId: recipeItem._id,
              restaurantId: selectedRestaurant._id,
            })
          }
        }

        // Update existing ingredients or add new ones
        for (const localIng of localIngredients) {
          if (localIng._id) {
            // Update existing
            const original = recipe.items.find((ri) => ri._id === localIng._id)
            if (original) {
              const hasChanges =
                original.quantity !== localIng.quantity ||
                original.customShrinkageRate !== localIng.customShrinkageRate

              if (hasChanges) {
                await updateIngredient({
                  recipeItemId: localIng._id,
                  restaurantId: selectedRestaurant._id,
                  quantity: localIng.quantity,
                  customShrinkageRate: localIng.customShrinkageRate ?? undefined,
                })
              }
            }
          } else {
            // Add new ingredient
            await addIngredient({
              recipeId: recipe._id,
              restaurantId: selectedRestaurant._id,
              ingredientId: localIng.ingredientId,
              quantity: localIng.quantity,
              customShrinkageRate: localIng.customShrinkageRate ?? undefined,
            })
          }
        }

        toast.success(t("toast.updateSuccess"))
      }

      if (onClose) onClose()
    } catch (error) {
      console.error("Error saving recipe:", error)
      toast.error(isCreateMode ? t("toast.createError") : t("toast.updateError"))
    } finally {
      setIsSaving(false)
    }
  }

  // Loading state
  if (recipeLoading) {
    return (
      <div className="space-y-4 p-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-foreground">
            {isCreateMode ? t("header.createTitle") : t("header.editTitle")}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            {item.name} - {formatCurrency(item.price)}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {onClose && (
            <Button variant="outline" onClick={onClose} disabled={isSaving}>
              {t("header.cancel")}
            </Button>
          )}
          <Button
            onClick={handleSave}
            disabled={isSaving || localIngredients.length === 0}
            className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
          >
            {isSaving ? (
              <span className="flex items-center gap-2">
                <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                {t("header.saving")}
              </span>
            ) : (
              <>
                <Save className="h-4 w-4 mr-2" />
                {t("header.save")}
              </>
            )}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Ingredients list - 2/3 width */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-medium text-foreground">
              {t("ingredients.title")}
            </h3>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAddDialogOpen(true)}
              disabled={isSaving}
            >
              <Plus className="h-4 w-4 mr-2" />
              {t("ingredients.add")}
            </Button>
          </div>

          {localIngredients.length === 0 ? (
            <div className="text-center py-12 bg-muted/50 rounded-lg border border-border">
              <p className="text-muted-foreground">
                {t("ingredients.empty")}
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAddDialogOpen(true)}
                className="mt-4"
              >
                <Plus className="h-4 w-4 mr-2" />
                {t("ingredients.addFirst")}
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {localIngredients.map((ing) => (
                <IngredientRow
                  key={ing.ingredientId}
                  ingredient={ing}
                  onQuantityChange={(qty) => handleQuantityChange(ing.ingredientId, qty)}
                  onShrinkageChange={(shrink) => handleShrinkageChange(ing.ingredientId, shrink)}
                  onRemove={() => handleRemoveIngredient(ing.ingredientId)}
                  disabled={isSaving}
                  t={t}
                  tUnits={tUnits}
                />
              ))}
            </div>
          )}
        </div>

        {/* Cost summary - 1/3 width */}
        <div>
          <CostSummaryCard
            baseCost={totals.baseCost}
            shrinkageCost={totals.shrinkageCost}
            totalCost={totals.totalCost}
            yieldQuantity={yieldQuantity}
            itemPrice={item.price}
            vatRate={item.vat_rate ?? selectedRestaurant?.default_vat_rate ?? 10}
            t={t}
          />
        </div>
      </div>

      {/* Add ingredient dialog */}
      <AddIngredientDialog
        open={addDialogOpen}
        onOpenChange={setAddDialogOpen}
        onAdd={handleAddIngredient}
        existingIngredientIds={existingIngredientIds}
        restaurantId={selectedRestaurant?._id ?? ""}
        t={t}
        tUnits={tUnits}
      />
    </div>
  )
}

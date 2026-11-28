"use client"

import { useEffect, useState, useMemo, useCallback, useRef } from "react"
import { Plus, Save } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "sonner"
import { useTranslations } from "next-intl"
import { Doc } from "@/convex/_generated/dataModel"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { formatCurrency } from "@/lib/utils/currency"
import { useIngredients } from "@/lib/hooks/use-ingredients"
import {
  useOptionRecipe,
  useAddOptionIngredient,
  useUpdateOptionIngredient,
  useRemoveOptionIngredient,
  OptionOperation,
  OptionRecipeItemWithIngredient,
} from "@/lib/hooks/use-option-recipes"
import {
  AddIngredientDialog,
  calculateIngredientCosts,
  CostSummaryCard,
  IngredientRow,
  OptionRecipeIngredient,
} from "./option-recipe-editor-parts"

type ItemOption = Doc<"item_options">

interface OptionRecipeEditorProps {
  option: ItemOption
  baseIngredients?: Array<{ id: string; name: string; unit: string }>
  onClose?: () => void
}

export function OptionRecipeEditor({ option, baseIngredients = [], onClose }: OptionRecipeEditorProps) {
  const { selectedRestaurant } = useRestaurantStore()
  const t = useTranslations("inventory.optionRecipeEditor")
  const tUnits = useTranslations("inventory.units")

  // Fetch existing recipe
  const { recipe, isLoading: recipeLoading } = useOptionRecipe(
    option._id,
    selectedRestaurant?._id
  )

  // Mutations
  const { mutateAsync: addIngredient } = useAddOptionIngredient()
  const { mutateAsync: updateIngredient } = useUpdateOptionIngredient()
  const { mutateAsync: removeIngredient } = useRemoveOptionIngredient()

  // Fetch all ingredients for adding
  const { ingredients: allIngredients } = useIngredients(selectedRestaurant?._id, {
    isActive: true,
  })

  // Local state for recipe ingredients
  const [localIngredients, setLocalIngredients] = useState<OptionRecipeIngredient[]>([])
  const [addDialogOpen, setAddDialogOpen] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  // Track if we've initialized to prevent infinite loops
  const initializedRef = useRef(false)
  const recipeItemsKey = recipe?.items ? JSON.stringify(recipe.items.map(i => i._id)) : null

  // Initialize from existing recipe
  useEffect(() => {
    // Only run when we have recipe data or when loading is complete
    if (recipeLoading) return

    if (recipe && recipe.items && recipe.items.length > 0) {
      const mappedIngredients: OptionRecipeIngredient[] = recipe.items.map((ri: OptionRecipeItemWithIngredient) => {
        const ing = allIngredients.find((i) => i._id === ri.ingredientId)
        return {
          _id: ri._id as string,
          ingredientId: ri.ingredientId as string,
          ingredientName: ri.ingredientName,
          ingredientUnit: ri.ingredientUnit,
          operation: ri.operation,
          replacesIngredientId: ri.replacesIngredientId as string | null,
          replacesIngredientName: ri.replacesIngredientName,
          quantity: ri.quantity,
          costAtTime: ri.costAtTime,
          customShrinkageRate: ri.customShrinkageRate,
          ingredientCost: ri.ingredientCost,
          shrinkageCost: ri.shrinkageCost,
          totalCost: ri.totalCost,
          defaultShrinkageRate: ing?.default_shrinkage_rate ?? 0.05,
          notes: ri.notes,
        }
      })
      setLocalIngredients(mappedIngredients)
      initializedRef.current = true
    } else if (!initializedRef.current) {
      // Only set empty array once if there's no recipe
      setLocalIngredients([])
      initializedRef.current = true
    }
  }, [recipeItemsKey, recipeLoading, allIngredients, recipe])

  // Calculate totals from local ingredients
  // Uses the same cost calculation rules as the backend:
  // - ADD: Full cost
  // - REPLACE: Cost delta (new - old, but we only track new cost locally)
  // - REMOVE: No cost
  const totals = useMemo(() => {
    let totalCost = 0
    for (const ing of localIngredients) {
      if (ing.operation === "add") {
        totalCost += ing.totalCost
      } else if (ing.operation === "replace") {
        // For replace, we show the full replacement cost locally
        // The backend calculates the delta vs the original ingredient
        totalCost += ing.totalCost
      }
      // Remove operations don't add cost
    }
    return { totalCost }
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

  const handleOperationChange = useCallback(
    (ingredientId: string, newOperation: OptionOperation) => {
      setLocalIngredients((prev) =>
        prev.map((ing) => {
          if (ing.ingredientId !== ingredientId) return ing
          // For remove operations, set quantity to 0 and clear costs
          if (newOperation === "remove") {
            return {
              ...ing,
              operation: newOperation,
              quantity: 0,
              ingredientCost: 0,
              shrinkageCost: 0,
              totalCost: 0,
              replacesIngredientId: null,
              replacesIngredientName: null,
            }
          }
          // For add operations, clear the replaces fields
          if (newOperation === "add") {
            return {
              ...ing,
              operation: newOperation,
              replacesIngredientId: null,
              replacesIngredientName: null,
            }
          }
          return {
            ...ing,
            operation: newOperation,
          }
        })
      )
    },
    []
  )

  const handleReplacesIngredientChange = useCallback(
    (ingredientId: string, replacesId: string | null, replacesName: string | null) => {
      setLocalIngredients((prev) =>
        prev.map((ing) => {
          if (ing.ingredientId !== ingredientId) return ing
          return {
            ...ing,
            replacesIngredientId: replacesId,
            replacesIngredientName: replacesName,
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
    (ingredientId: string, quantity: number, operation: OptionOperation, replacesIngredientId?: string) => {
      const ingredient = allIngredients.find((i) => i._id === ingredientId)
      if (!ingredient) return

      const shrinkageRate = ingredient.default_shrinkage_rate
      const costs = operation === "remove"
        ? { ingredientCost: 0, shrinkageCost: 0, totalCost: 0 }
        : calculateIngredientCosts(ingredient.current_cost_per_unit, quantity, shrinkageRate)

      // Find replaces ingredient name if provided
      let replacesName: string | null = null
      if (replacesIngredientId) {
        const replacesIng = baseIngredients.find((bi) => bi.id === replacesIngredientId)
        replacesName = replacesIng?.name ?? null
      }

      const newIngredient: OptionRecipeIngredient = {
        ingredientId: ingredient._id,
        ingredientName: ingredient.name,
        ingredientUnit: ingredient.base_unit,
        operation,
        replacesIngredientId: replacesIngredientId ?? null,
        replacesIngredientName: replacesName,
        quantity,
        costAtTime: ingredient.current_cost_per_unit,
        customShrinkageRate: null,
        defaultShrinkageRate: shrinkageRate,
        notes: null,
        ...costs,
      }

      setLocalIngredients((prev) => [...prev, newIngredient])
    },
    [allIngredients, baseIngredients]
  )

  const handleSave = async () => {
    if (!selectedRestaurant?._id) return

    setIsSaving(true)

    try {
      // Get original recipe items for comparison
      const originalItems = recipe?.items ?? []
      const originalItemIds = new Set(originalItems.map((item) => item._id as string))
      const localItemIds = new Set(localIngredients.filter((li) => li._id).map((li) => li._id as string))

      // Remove items that are no longer in the local list
      for (const originalItem of originalItems) {
        if (!localItemIds.has(originalItem._id as string)) {
          await removeIngredient({
            recipeItemId: originalItem._id as string,
            restaurantId: selectedRestaurant._id,
          })
        }
      }

      // Update existing items or add new ones
      for (const localIng of localIngredients) {
        // Validate replace operation
        if (localIng.operation === "replace" && !localIng.replacesIngredientId) {
          toast.error(t("validation.replacesRequired"))
          setIsSaving(false)
          return
        }

        if (localIng._id && originalItemIds.has(localIng._id)) {
          // Update existing item
          const original = originalItems.find((ri) => ri._id === localIng._id)
          if (original) {
            const hasChanges =
              original.quantity !== localIng.quantity ||
              original.customShrinkageRate !== localIng.customShrinkageRate ||
              original.operation !== localIng.operation ||
              original.replacesIngredientId !== localIng.replacesIngredientId

            if (hasChanges) {
              await updateIngredient({
                recipeItemId: localIng._id,
                restaurantId: selectedRestaurant._id,
                operation: localIng.operation,
                quantity: localIng.quantity,
                customShrinkageRate: localIng.customShrinkageRate ?? undefined,
                replacesIngredientId: localIng.replacesIngredientId ?? undefined,
              })
            }
          }
        } else {
          // Add new ingredient
          await addIngredient({
            itemOptionId: option._id,
            restaurantId: selectedRestaurant._id,
            operation: localIng.operation,
            ingredientId: localIng.ingredientId,
            replacesIngredientId: localIng.replacesIngredientId ?? undefined,
            quantity: localIng.quantity,
            customShrinkageRate: localIng.customShrinkageRate ?? undefined,
          })
        }
      }

      toast.success(t("toast.saveSuccess"))
      if (onClose) onClose()
    } catch (error) {
      console.error("Error saving option recipe:", error)
      toast.error(t("toast.saveError"))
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
            {t("header.title")}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            {option.name} - {t("header.priceAdjustment")}: {formatCurrency(option.price_adjustment)}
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
            disabled={isSaving}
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
              <p className="text-sm text-muted-foreground mt-2">
                {t("ingredients.emptyDescription")}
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
                  onOperationChange={(op) => handleOperationChange(ing.ingredientId, op)}
                  onReplacesIngredientChange={(id, name) => handleReplacesIngredientChange(ing.ingredientId, id, name)}
                  onRemove={() => handleRemoveIngredient(ing.ingredientId)}
                  disabled={isSaving}
                  baseIngredients={baseIngredients}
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
            totalCost={totals.totalCost}
            priceAdjustment={option.price_adjustment}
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
        baseIngredients={baseIngredients}
        restaurantId={selectedRestaurant?._id ?? ""}
        t={t}
        tUnits={tUnits}
      />
    </div>
  )
}

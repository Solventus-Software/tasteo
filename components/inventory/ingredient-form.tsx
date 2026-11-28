"use client"

import { msg } from "@/lib/i18n/msg"
import { useEffect, useState } from "react"
import { X, PackagePlus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormMessage,
} from "@/components/ui/form"
import { InsetInput } from "@/components/ui/inset-input"
import { InsetSelectNative } from "@/components/ui/inset-select-native"
import { CustomSelectOption } from "@/components/ui/custom-select"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import * as z from "zod"
import { toast } from "sonner"
import { useTranslations } from "next-intl"
import { Doc } from "@/convex/_generated/dataModel"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { unitCostToCents, unitCostToEuros } from "@/lib/utils/currency"
import {
  useCreateIngredient,
  useUpdateIngredient,
} from "@/lib/hooks/use-ingredients"
import { useInventorySettings } from "@/lib/hooks/use-inventory-settings"
import { IngredientSuppliers } from "./ingredient-suppliers"
import { QuickStockAddModal } from "./quick-stock-add-modal"
import { UpgradeModal } from "@/components/ui/upgrade-modal"
import { useFeatureAccess } from "@/lib/hooks/use-feature-access"
import { ConvexError } from "convex/values"

type Ingredient = Doc<"ingredients">

// Ingredient categories matching schema
const INGREDIENT_CATEGORIES = [
  "alcohol",
  "mixer",
  "garnish",
  "produce",
  "meat",
  "seafood",
  "dairy",
  "bread",
  "dry_goods",
  "spices",
  "sauces",
  "frozen",
  "other",
] as const

type IngredientCategory = (typeof INGREDIENT_CATEGORIES)[number]

// Ingredient units matching schema
const INGREDIENT_UNITS = [
  "g",
  "kg",
  "ml",
  "l",
  "unit",
  "portion",
  "oz",
  "lb",
  "fl_oz",
] as const

// Schema factory function to use translations
const createIngredientSchema = (t: (key: string) => string) =>
  z.object({
    name: z.string().min(1, t("validation.nameRequired")),
    description: z.string().optional(),
    category: z.enum([
      "alcohol",
      "mixer",
      "garnish",
      "produce",
      "meat",
      "seafood",
      "dairy",
      "bread",
      "dry_goods",
      "spices",
      "sauces",
      "frozen",
      "other",
    ]),
    baseUnit: z.enum([
      "g",
      "kg",
      "ml",
      "l",
      "unit",
      "portion",
      "oz",
      "lb",
      "fl_oz",
    ]),
    currentCostPerUnit: z
      .number()
      .min(0, t("validation.costMin")),
    currentStockQuantity: z
      .number()
      .min(0, t("validation.stockQuantityMin")),
    minimumStockQuantity: z
      .number()
      .min(0, t("validation.minimumStockQuantityMin")),
    defaultShrinkageRate: z
      .number()
      .min(0, t("validation.shrinkageRateMin"))
      .max(100, t("validation.shrinkageRateMax")),
    sku: z.string().optional(),
  })

type IngredientFormData = z.infer<ReturnType<typeof createIngredientSchema>>

interface IngredientFormProps {
  onClose: () => void
  editingIngredient: Ingredient | null
}

export function IngredientForm({
  onClose,
  editingIngredient,
}: IngredientFormProps) {
  const { selectedRestaurant } = useRestaurantStore()
  const t = useTranslations("inventory.ingredientForm")
  const tUnits = useTranslations("inventory.units")

  // Get inventory settings to check if inventory is enabled
  const { inventorySettings } = useInventorySettings(selectedRestaurant?._id)
  const isInventoryEnabled = inventorySettings?.inventory_enabled ?? false

  // Feature access for plan limits
  const { limits, counts } = useFeatureAccess()

  // Mutation hooks
  const { mutateAsync: createIngredient } = useCreateIngredient()
  const { mutateAsync: updateIngredient } = useUpdateIngredient()

  // Loading states
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Upgrade modal state
  const [showUpgradeModal, setShowUpgradeModal] = useState(false)

  // Quick stock add modal state
  const [showQuickStockModal, setShowQuickStockModal] = useState(false)

  // Create schema with translations
  const ingredientSchema = createIngredientSchema((key: string) => t(key))

  // State for currency input value (separate from form data for decimal handling)
  const [costInputValue, setCostInputValue] = useState<string>("")

  // State for percentage input value (separate from form data for decimal handling)
  const [shrinkageInputValue, setShrinkageInputValue] = useState<string>("")

  const form = useForm<IngredientFormData>({
    resolver: zodResolver(ingredientSchema),
    defaultValues: {
      name: "",
      description: "",
      category: "other",
      baseUnit: "unit",
      currentCostPerUnit: 0,
      currentStockQuantity: 0,
      minimumStockQuantity: 0,
      defaultShrinkageRate: 0,
      sku: "",
    },
  })

  // Prevent body scroll when form is open
  useEffect(() => {
    document.body.style.overflow = "hidden"
    document.body.style.position = "fixed"
    document.body.style.width = "100%"
    document.body.style.top = "0"

    return () => {
      document.body.style.overflow = ""
      document.body.style.position = ""
      document.body.style.width = ""
      document.body.style.top = ""
    }
  }, [])

  // Handle editing ingredient changes
  useEffect(() => {
    if (editingIngredient) {
      // Edit mode - populate with existing data
      // Convert cost from cents (DB storage) to euros (UI display)
      const costInEuros = unitCostToEuros(editingIngredient.current_cost_per_unit)
      // Convert shrinkage from decimal (0.05) to percentage (5)
      const shrinkagePercent = editingIngredient.default_shrinkage_rate * 100

      form.reset({
        name: editingIngredient.name,
        description: editingIngredient.description || "",
        category: editingIngredient.category as IngredientCategory,
        baseUnit: editingIngredient.base_unit as (typeof INGREDIENT_UNITS)[number],
        currentCostPerUnit: costInEuros,
        currentStockQuantity: editingIngredient.current_stock_quantity,
        minimumStockQuantity: editingIngredient.minimum_stock_quantity,
        defaultShrinkageRate: shrinkagePercent,
        sku: editingIngredient.sku || "",
      })

      // Initialize input values for editing
      setCostInputValue(costInEuros === 0 ? "" : String(costInEuros))
      setShrinkageInputValue(
        shrinkagePercent === 0 ? "" : shrinkagePercent.toString()
      )
    } else {
      // Create mode - reset to default values
      form.reset({
        name: "",
        description: "",
        category: "other",
        baseUnit: "unit",
        currentCostPerUnit: 0,
        currentStockQuantity: 0,
        minimumStockQuantity: 0,
        defaultShrinkageRate: 0,
        sku: "",
      })

      // Clear input values for new ingredients
      setCostInputValue("")
      setShrinkageInputValue("")
    }
  }, [editingIngredient, form])

  // Check if form has changes
  const { isDirty } = form.formState
  const hasChanges = Boolean(isDirty)

  const handleSubmit = async (data: IngredientFormData) => {
    if (!selectedRestaurant?._id) {
      toast.error(msg("No hay restaurante seleccionado"))
      return
    }

    setIsSubmitting(true)

    try {
      // Convert euros to cents for storage
      const costInCents = unitCostToCents(data.currentCostPerUnit)
      // Convert percentage (0-100) to decimal (0-1) for storage
      const shrinkageDecimal = data.defaultShrinkageRate / 100

      if (editingIngredient) {
        // Update existing ingredient
        await updateIngredient({
          ingredientId: editingIngredient._id,
          restaurantId: selectedRestaurant._id,
          name: data.name,
          description: data.description || undefined,
          category: data.category,
          baseUnit: data.baseUnit,
          currentCostPerUnit: costInCents,
          minimumStockQuantity: data.minimumStockQuantity,
          defaultShrinkageRate: shrinkageDecimal,
          sku: data.sku || undefined,
          costChangeReason: "manual_update",
        })

        toast.success(t("toast.updateSuccess"))
      } else {
        // Create new ingredient
        await createIngredient({
          restaurantId: selectedRestaurant._id,
          name: data.name,
          description: data.description || undefined,
          category: data.category,
          baseUnit: data.baseUnit,
          currentCostPerUnit: costInCents,
          currentStockQuantity: data.currentStockQuantity,
          minimumStockQuantity: data.minimumStockQuantity,
          defaultShrinkageRate: shrinkageDecimal,
          sku: data.sku || undefined,
        })

        toast.success(t("toast.createSuccess"))
      }

      onClose()
    } catch (error) {
      // Check if error is a plan limit exceeded error
      if (error instanceof ConvexError) {
        const errorData = error.data as { code?: string }
        if (errorData?.code === "PLAN_LIMIT_EXCEEDED") {
          setShowUpgradeModal(true)
          return
        }
      }
      console.error("Error saving ingredient:", error)
      toast.error(
        editingIngredient ? t("toast.updateError") : t("toast.createError")
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-white dark:bg-[var(--color-background)]">
      {/* Header */}
      <div className="border-b border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)]">
        <div className="flex items-center justify-between p-6">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="md" onClick={onClose}>
              <X className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-foreground">
                {editingIngredient
                  ? t("header.editTitle")
                  : t("header.createTitle")}
              </h1>
              <p className="text-gray-600 dark:text-muted-foreground mt-1">
                {editingIngredient
                  ? t("header.editDescription")
                  : t("header.createDescription")}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={onClose}
              className="px-8"
            >
              {t("header.cancel")}
            </Button>
            <Button
              type="submit"
              form="ingredient-form"
              size="md"
              disabled={isSubmitting || Boolean(editingIngredient && !hasChanges)}
              className={cn(
                "px-8",
                editingIngredient && !hasChanges
                  ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                  : "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
              )}
            >
              {isSubmitting ? (
                <span className="flex items-center gap-2">
                  <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                  {t("header.saving")}
                </span>
              ) : editingIngredient ? (
                t("header.saveChanges")
              ) : (
                t("header.createIngredient")
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* Form Content */}
      <div className="h-[calc(100dvh-80px)] overflow-y-auto">
        <div className="max-w-4xl mx-auto p-6 pb-32">
          <Form {...form}>
            <form
              id="ingredient-form"
              onSubmit={form.handleSubmit(handleSubmit)}
            >
              {/* Two Column Layout */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* LEFT COLUMN - Basic Info */}
                <div className="space-y-6">
                  {/* Name */}
                  <FormField
                    control={form.control}
                    name="name"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.name.label")}
                            placeholder={t("fields.name.placeholder")}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Description */}
                  <FormField
                    control={form.control}
                    name="description"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.description.label")}
                            placeholder={t("fields.description.placeholder")}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Category */}
                  <FormField
                    control={form.control}
                    name="category"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetSelectNative
                            label={t("fields.category.label")}
                            value={field.value || ""}
                            onChange={(e) => field.onChange(e.target.value)}
                            placeholder={t("fields.category.placeholder")}
                          >
                            {INGREDIENT_CATEGORIES.map((category) => (
                              <CustomSelectOption key={category} value={category}>
                                {t(`categories.${category}`)}
                              </CustomSelectOption>
                            ))}
                          </InsetSelectNative>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Base Unit */}
                  <FormField
                    control={form.control}
                    name="baseUnit"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetSelectNative
                            label={t("fields.baseUnit.label")}
                            value={field.value || ""}
                            onChange={(e) => field.onChange(e.target.value)}
                            placeholder={t("fields.baseUnit.placeholder")}
                          >
                            {INGREDIENT_UNITS.map((unit) => (
                              <CustomSelectOption key={unit} value={unit}>
                                {tUnits(unit)}
                              </CustomSelectOption>
                            ))}
                          </InsetSelectNative>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* SKU */}
                  <FormField
                    control={form.control}
                    name="sku"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.sku.label")}
                            placeholder={t("fields.sku.placeholder")}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* RIGHT COLUMN - Numeric Fields */}
                <div className="space-y-6">
                  {/* Cost Per Unit (Currency - stores cents, shows euros) */}
                  <FormField
                    control={form.control}
                    name="currentCostPerUnit"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.currentCostPerUnit.label")}
                            type="text"
                            placeholder={t("fields.currentCostPerUnit.placeholder")}
                            inputClassName="text-xl font-semibold"
                            value={
                              costInputValue ??
                              (field.value === 0 ? "" : field.value.toString())
                            }
                            onChange={(e) => {
                              const value = e.target.value.replace(",", ".")
                              if (
                                value === "" ||
                                /^-?\d*\.?\d*$/.test(value)
                              ) {
                                setCostInputValue(value)
                                const numericValue =
                                  value === "" ||
                                  value === "." ||
                                  value === "-" ||
                                  value === "-."
                                    ? 0
                                    : parseFloat(value) || 0
                                field.onChange(numericValue)
                              }
                            }}
                            onBlur={(e) => {
                              const value = e.target.value.replace(",", ".")
                              if (
                                value === "" ||
                                value === "." ||
                                value === "-" ||
                                value === "-."
                              ) {
                                setCostInputValue("")
                                field.onChange(0)
                              } else {
                                const numericValue = parseFloat(value) || 0
                                const formattedValue = numericValue.toFixed(2)
                                setCostInputValue(formattedValue)
                                field.onChange(numericValue)
                              }
                            }}
                          />
                        </FormControl>
                        <FormDescription>
                          {t("fields.currentCostPerUnit.helpText")}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Current Stock Quantity */}
                  <FormField
                    control={form.control}
                    name="currentStockQuantity"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.currentStockQuantity.label")}
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder={t("fields.currentStockQuantity.placeholder")}
                            {...field}
                            value={field.value || ""}
                            onChange={(e) =>
                              field.onChange(parseFloat(e.target.value) || 0)
                            }
                            disabled={!!editingIngredient}
                          />
                        </FormControl>
                        {editingIngredient ? (
                          <div className="flex items-center justify-between mt-1">
                            <FormDescription className="flex-1">
                              {t("fields.currentStockQuantity.editModeHelpText")}
                            </FormDescription>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setShowQuickStockModal(true)}
                              className="ml-2 text-green-600 border-green-200 hover:bg-green-50 hover:border-green-300 dark:border-green-900/50 dark:hover:bg-green-950/30"
                            >
                              <PackagePlus className="h-4 w-4 mr-1" />
                              {t("fields.currentStockQuantity.addStockButton")}
                            </Button>
                          </div>
                        ) : null}
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Minimum Stock Quantity */}
                  <FormField
                    control={form.control}
                    name="minimumStockQuantity"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.minimumStockQuantity.label")}
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder={t("fields.minimumStockQuantity.placeholder")}
                            {...field}
                            value={field.value || ""}
                            onChange={(e) =>
                              field.onChange(parseFloat(e.target.value) || 0)
                            }
                          />
                        </FormControl>
                        <FormDescription>
                          {t("fields.minimumStockQuantity.helpText")}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Default Shrinkage Rate (Percentage) */}
                  <FormField
                    control={form.control}
                    name="defaultShrinkageRate"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.defaultShrinkageRate.label")}
                            type="text"
                            placeholder={t("fields.defaultShrinkageRate.placeholder")}
                            value={
                              shrinkageInputValue ??
                              (field.value === 0 ? "" : field.value.toString())
                            }
                            onChange={(e) => {
                              const value = e.target.value.replace(",", ".")
                              if (
                                value === "" ||
                                /^\d*\.?\d*$/.test(value)
                              ) {
                                setShrinkageInputValue(value)
                                const numericValue =
                                  value === "" || value === "."
                                    ? 0
                                    : parseFloat(value) || 0
                                field.onChange(numericValue)
                              }
                            }}
                            onBlur={(e) => {
                              const value = e.target.value.replace(",", ".")
                              if (value === "" || value === ".") {
                                setShrinkageInputValue("")
                                field.onChange(0)
                              } else {
                                const numericValue = Math.min(
                                  parseFloat(value) || 0,
                                  100
                                )
                                setShrinkageInputValue(numericValue.toString())
                                field.onChange(numericValue)
                              }
                            }}
                          />
                        </FormControl>
                        <FormDescription>
                          {t("fields.defaultShrinkageRate.helpText")}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </div>

              {/* Supplier Linking Section - Only visible when editing and inventory is enabled */}
              {editingIngredient && isInventoryEnabled && selectedRestaurant?._id && (
                <IngredientSuppliers
                  ingredientId={editingIngredient._id}
                  restaurantId={selectedRestaurant._id}
                  ingredientUnit={form.watch("baseUnit")}
                />
              )}
            </form>
          </Form>
        </div>
      </div>

      {/* Quick Stock Add Modal */}
      {editingIngredient && (
        <QuickStockAddModal
          ingredient={editingIngredient}
          open={showQuickStockModal}
          onOpenChange={setShowQuickStockModal}
        />
      )}

      {/* Upgrade Modal for plan limit */}
      <UpgradeModal
        open={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
        resource="ingredients"
        currentCount={counts.ingredients}
        limit={limits.maxIngredients}
      />
    </div>
  )
}

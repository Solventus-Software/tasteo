"use client"

import { useState } from "react"
import { Plus, Trash2, Edit2, Star, Package } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { InsetInput } from "@/components/ui/inset-input"
import { InsetSelectNative } from "@/components/ui/inset-select-native"
import { CustomSelectOption } from "@/components/ui/custom-select"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { useTranslations } from "next-intl"
import { cn } from "@/lib/utils"
import { centsToEuros, eurosToCents, formatUnitCost, unitCostToCents, unitCostToEuros } from "@/lib/utils/currency"
import {
  useSuppliers,
  useSuppliersByIngredient,
  useLinkIngredient,
  useUpdateIngredientLink,
  useUnlinkIngredient,
  useSetPreferredSupplier,
} from "@/lib/hooks/use-suppliers"

// Package unit options

const PACKAGE_UNITS = [
  "case",
  "box",
  "bag",
  "bottle",
  "can",
  "pallet",
  "unit",
] as const

interface IngredientSuppliersProps {
  ingredientId: string | undefined
  restaurantId: string
  ingredientUnit: string
}

interface SupplierLinkFormData {
  supplierId: string
  costPerUnit: number
  packageSize?: number
  packageUnit?: string
  packageCost?: number
  supplierSku?: string
  supplierProductName?: string
  leadTimeDays?: number
  minimumOrderQuantity?: number
  notes?: string
  isAvailable: boolean
}

const DEFAULT_FORM_DATA: SupplierLinkFormData = {
  supplierId: "",
  costPerUnit: 0,
  packageSize: undefined,
  packageUnit: undefined,
  packageCost: undefined,
  supplierSku: "",
  supplierProductName: "",
  leadTimeDays: undefined,
  minimumOrderQuantity: undefined,
  notes: "",
  isAvailable: true,
}

export function IngredientSuppliers({
  ingredientId,
  restaurantId,
  ingredientUnit,
}: IngredientSuppliersProps) {
  const t = useTranslations("inventory.ingredientSuppliers")
  const tUnits = useTranslations("inventory.units")

  // Fetch suppliers data
  const { suppliers: allSuppliers, isLoading: loadingAllSuppliers } =
    useSuppliers(restaurantId, { isActive: true })
  const { suppliers: linkedSuppliers, isLoading: loadingLinkedSuppliers } =
    useSuppliersByIngredient(ingredientId, restaurantId)

  // Mutation hooks
  const { mutate: linkIngredient } = useLinkIngredient()
  const { mutate: updateIngredientLink } = useUpdateIngredientLink()
  const { mutate: unlinkIngredient } = useUnlinkIngredient()
  const { mutate: setPreferred } = useSetPreferredSupplier()

  // Dialog states
  const [addDialogOpen, setAddDialogOpen] = useState(false)
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null)
  const [selectedSupplierName, setSelectedSupplierName] = useState<string>("")

  // Form state
  const [formData, setFormData] = useState<SupplierLinkFormData>(DEFAULT_FORM_DATA)
  const [costInputValue, setCostInputValue] = useState("")
  const [packageCostInputValue, setPackageCostInputValue] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Get suppliers that are not already linked
  const linkedSupplierIds = new Set(
    linkedSuppliers.map((ls) => ls.supplierId || ls.supplier?._id)
  )
  const availableSuppliers = allSuppliers.filter(
    (s) => !linkedSupplierIds.has(s._id)
  )

  const resetForm = () => {
    setFormData(DEFAULT_FORM_DATA)
    setCostInputValue("")
    setPackageCostInputValue("")
  }

  const openAddDialog = () => {
    resetForm()
    setAddDialogOpen(true)
  }

  const openEditDialog = (link: typeof linkedSuppliers[0]) => {
    const costInEuros = unitCostToEuros(link.costPerUnit || link.cost_per_unit || 0)
    const packageCostInEuros = link.packageCost || link.package_cost
      ? centsToEuros(link.packageCost || link.package_cost || 0)
      : undefined

    setFormData({
      supplierId: link.supplierId || link.supplier?._id || "",
      costPerUnit: costInEuros,
      packageSize: link.packageSize ?? link.package_size ?? undefined,
      packageUnit: link.packageUnit ?? link.package_unit ?? undefined,
      packageCost: packageCostInEuros,
      supplierSku: link.supplierSku ?? link.supplier_sku ?? "",
      supplierProductName: link.supplierProductName ?? link.supplier_product_name ?? "",
      leadTimeDays: link.leadTimeDays ?? link.lead_time_days ?? undefined,
      minimumOrderQuantity: link.minimumOrderQuantity ?? link.minimum_order_quantity ?? undefined,
      notes: link.notes ?? "",
      isAvailable: link.isAvailable ?? link.is_available ?? true,
    })
    setCostInputValue(costInEuros === 0 ? "" : String(costInEuros))
    setPackageCostInputValue(
      packageCostInEuros === undefined || packageCostInEuros === 0
        ? ""
        : packageCostInEuros.toFixed(2)
    )
    setSelectedLinkId(link.linkId || link.link_id || "")
    setEditDialogOpen(true)
  }

  const openDeleteDialog = (link: typeof linkedSuppliers[0]) => {
    setSelectedLinkId(link.linkId || link.link_id || "")
    setSelectedSupplierName(link.supplierName || link.supplier?.name || "")
    setDeleteDialogOpen(true)
  }

  const handleAddSupplier = async () => {
    if (!ingredientId || !formData.supplierId) return

    setIsSubmitting(true)
    try {
      await linkIngredient({
        ingredientId,
        supplierId: formData.supplierId,
        restaurantId,
        costPerUnit: unitCostToCents(formData.costPerUnit),
        packageSize: formData.packageSize,
        packageUnit: formData.packageUnit,
        packageCost: formData.packageCost
          ? eurosToCents(formData.packageCost)
          : undefined,
        supplierSku: formData.supplierSku || undefined,
        supplierProductName: formData.supplierProductName || undefined,
        leadTimeDays: formData.leadTimeDays,
        minimumOrderQuantity: formData.minimumOrderQuantity,
        notes: formData.notes || undefined,
        isAvailable: formData.isAvailable,
        isPreferred: linkedSuppliers.length === 0, // First supplier is preferred
      })
      setAddDialogOpen(false)
      resetForm()
    } catch {
      // Error is handled by the hook
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleUpdateSupplier = async () => {
    if (!selectedLinkId) return

    setIsSubmitting(true)
    try {
      await updateIngredientLink({
        linkId: selectedLinkId,
        restaurantId,
        costPerUnit: unitCostToCents(formData.costPerUnit),
        packageSize: formData.packageSize,
        packageUnit: formData.packageUnit,
        packageCost: formData.packageCost
          ? eurosToCents(formData.packageCost)
          : undefined,
        supplierSku: formData.supplierSku || undefined,
        supplierProductName: formData.supplierProductName || undefined,
        leadTimeDays: formData.leadTimeDays,
        minimumOrderQuantity: formData.minimumOrderQuantity,
        notes: formData.notes || undefined,
        isAvailable: formData.isAvailable,
      })
      setEditDialogOpen(false)
      resetForm()
      setSelectedLinkId(null)
    } catch {
      // Error is handled by the hook
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDeleteSupplier = async () => {
    if (!selectedLinkId) return

    try {
      await unlinkIngredient({
        linkId: selectedLinkId,
        restaurantId,
      })
      setDeleteDialogOpen(false)
      setSelectedLinkId(null)
      setSelectedSupplierName("")
    } catch {
      // Error is handled by the hook
    }
  }

  const handleSetPreferred = async (linkId: string) => {
    try {
      await setPreferred({
        linkId,
        restaurantId,
      })
    } catch {
      // Error is handled by the hook
    }
  }

  // Don't render if no ingredient is being edited
  if (!ingredientId) {
    return (
      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-lg font-semibold flex items-center gap-2">
            <Package className="h-5 w-5" />
            {t("title")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">{t("saveFirst")}</p>
        </CardContent>
      </Card>
    )
  }

  const isLoading = loadingAllSuppliers || loadingLinkedSuppliers

  return (
    <>
      <Card className="mt-6">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
          <CardTitle className="text-lg font-semibold flex items-center gap-2">
            <Package className="h-5 w-5" />
            {t("title")}
          </CardTitle>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openAddDialog}
            disabled={isLoading || availableSuppliers.length === 0}
          >
            <Plus className="h-4 w-4 mr-2" />
            {t("addSupplier")}
          </Button>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <span className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
            </div>
          ) : linkedSuppliers.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-muted-foreground">{t("noSuppliers")}</p>
              {availableSuppliers.length > 0 && (
                <Button
                  type="button"
                  variant="link"
                  onClick={openAddDialog}
                  className="mt-2"
                >
                  {t("addFirstSupplier")}
                </Button>
              )}
              {availableSuppliers.length === 0 && allSuppliers.length === 0 && (
                <p className="text-sm text-muted-foreground mt-2">
                  {t("noSuppliersAvailable")}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {linkedSuppliers.map((link) => {
                const linkId = link.linkId || link.link_id || ""
                const supplierName = link.supplierName || link.supplier?.name || ""
                const costPerUnit = link.costPerUnit || link.cost_per_unit || 0
                const isPreferred = link.isPreferred ?? link.is_preferred ?? false
                const isAvailable = link.isAvailable ?? link.is_available ?? true
                const packageSize = link.packageSize ?? link.package_size
                const packageUnit = link.packageUnit ?? link.package_unit

                return (
                  <div
                    key={linkId}
                    className={cn(
                      "flex items-center justify-between p-4 rounded-lg border",
                      isPreferred
                        ? "border-primary bg-primary/5"
                        : "border-gray-200 dark:border-[var(--color-border)]",
                      !isAvailable && "opacity-60"
                    )}
                  >
                    <div className="flex items-center gap-4 flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => handleSetPreferred(linkId)}
                        className={cn(
                          "flex-shrink-0 transition-colors",
                          isPreferred
                            ? "text-yellow-500"
                            : "text-gray-300 hover:text-yellow-400"
                        )}
                        title={isPreferred ? t("preferred") : t("setPreferred")}
                      >
                        <Star
                          className={cn("h-5 w-5", isPreferred && "fill-current")}
                        />
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium truncate">
                            {supplierName}
                          </span>
                          {!isAvailable && (
                            <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded">
                              {t("unavailable")}
                            </span>
                          )}
                        </div>
                        <div className="text-sm text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 mt-1">
                          <span>
                            {formatUnitCost(costPerUnit)}/{tUnits(ingredientUnit)}
                          </span>
                          {packageSize && packageUnit && (
                            <span>
                              {t("packageInfo", {
                                size: packageSize,
                                unit: t(`packageUnits.${packageUnit}`),
                              })}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0 ml-4">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => openEditDialog(link)}
                        className="h-8 w-8"
                      >
                        <Edit2 className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => openDeleteDialog(link)}
                        className="h-8 w-8 text-destructive hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Supplier Dialog */}
      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">
              {t("dialog.addTitle")}
            </DialogTitle>
            <DialogDescription>{t("dialog.addDescription")}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {/* Supplier Selection */}
            <InsetSelectNative
              label={t("dialog.fields.supplier")}
              value={formData.supplierId}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, supplierId: e.target.value }))
              }
              placeholder={t("dialog.fields.supplierPlaceholder")}
            >
              {availableSuppliers.map((supplier) => (
                <CustomSelectOption key={supplier._id} value={supplier._id}>
                  {supplier.name}
                </CustomSelectOption>
              ))}
            </InsetSelectNative>

            {/* Cost Per Unit */}
            <InsetInput
              label={t("dialog.fields.costPerUnit", { unit: tUnits(ingredientUnit) })}
              type="text"
              placeholder="0.00"
              value={costInputValue}
              onChange={(e) => {
                const value = e.target.value.replace(",", ".")
                if (value === "" || /^-?\d*\.?\d*$/.test(value)) {
                  setCostInputValue(value)
                  const numericValue =
                    value === "" || value === "." || value === "-" || value === "-."
                      ? 0
                      : parseFloat(value) || 0
                  setFormData((prev) => ({ ...prev, costPerUnit: numericValue }))
                }
              }}
              onBlur={(e) => {
                const value = e.target.value.replace(",", ".")
                if (value === "" || value === "." || value === "-" || value === "-.") {
                  setCostInputValue("")
                  setFormData((prev) => ({ ...prev, costPerUnit: 0 }))
                } else {
                  const numericValue = parseFloat(value) || 0
                  setCostInputValue(String(numericValue))
                  setFormData((prev) => ({ ...prev, costPerUnit: numericValue }))
                }
              }}
            />

            {/* Package Size and Unit */}
            <div className="grid grid-cols-2 gap-4">
              <InsetInput
                label={t("dialog.fields.packageSize")}
                type="number"
                step="0.01"
                min="0"
                placeholder="0"
                value={formData.packageSize ?? ""}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    packageSize: e.target.value ? parseFloat(e.target.value) : undefined,
                  }))
                }
              />
              <InsetSelectNative
                label={t("dialog.fields.packageUnit")}
                value={formData.packageUnit ?? ""}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    packageUnit: e.target.value || undefined,
                  }))
                }
                placeholder={t("dialog.fields.packageUnitPlaceholder")}
              >
                {PACKAGE_UNITS.map((unit) => (
                  <CustomSelectOption key={unit} value={unit}>
                    {t(`packageUnits.${unit}`)}
                  </CustomSelectOption>
                ))}
              </InsetSelectNative>
            </div>

            {/* Package Cost */}
            <InsetInput
              label={t("dialog.fields.packageCost")}
              type="text"
              placeholder="0.00"
              value={packageCostInputValue}
              onChange={(e) => {
                const value = e.target.value.replace(",", ".")
                if (value === "" || /^-?\d*\.?\d*$/.test(value)) {
                  setPackageCostInputValue(value)
                  const numericValue =
                    value === "" || value === "." || value === "-" || value === "-."
                      ? undefined
                      : parseFloat(value) || undefined
                  setFormData((prev) => ({ ...prev, packageCost: numericValue }))
                }
              }}
              onBlur={(e) => {
                const value = e.target.value.replace(",", ".")
                if (value === "" || value === "." || value === "-" || value === "-.") {
                  setPackageCostInputValue("")
                  setFormData((prev) => ({ ...prev, packageCost: undefined }))
                } else {
                  const numericValue = parseFloat(value) || 0
                  setPackageCostInputValue(numericValue.toFixed(2))
                  setFormData((prev) => ({
                    ...prev,
                    packageCost: numericValue > 0 ? numericValue : undefined,
                  }))
                }
              }}
            />

            {/* Supplier SKU */}
            <InsetInput
              label={t("dialog.fields.supplierSku")}
              placeholder={t("dialog.fields.supplierSkuPlaceholder")}
              value={formData.supplierSku ?? ""}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, supplierSku: e.target.value }))
              }
            />

            {/* Supplier Product Name */}
            <InsetInput
              label={t("dialog.fields.supplierProductName")}
              placeholder={t("dialog.fields.supplierProductNamePlaceholder")}
              value={formData.supplierProductName ?? ""}
              onChange={(e) =>
                setFormData((prev) => ({
                  ...prev,
                  supplierProductName: e.target.value,
                }))
              }
            />

            {/* Lead Time and Minimum Order */}
            <div className="grid grid-cols-2 gap-4">
              <InsetInput
                label={t("dialog.fields.leadTimeDays")}
                type="number"
                step="1"
                min="0"
                placeholder="0"
                value={formData.leadTimeDays ?? ""}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    leadTimeDays: e.target.value ? parseInt(e.target.value, 10) : undefined,
                  }))
                }
              />
              <InsetInput
                label={t("dialog.fields.minimumOrderQuantity")}
                type="number"
                step="0.01"
                min="0"
                placeholder="0"
                value={formData.minimumOrderQuantity ?? ""}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    minimumOrderQuantity: e.target.value
                      ? parseFloat(e.target.value)
                      : undefined,
                  }))
                }
              />
            </div>

            {/* Notes */}
            <InsetInput
              label={t("dialog.fields.notes")}
              placeholder={t("dialog.fields.notesPlaceholder")}
              value={formData.notes ?? ""}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, notes: e.target.value }))
              }
            />
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAddDialogOpen(false)}
              disabled={isSubmitting}
            >
              {t("dialog.cancel")}
            </Button>
            <Button
              type="button"
              onClick={handleAddSupplier}
              disabled={isSubmitting || !formData.supplierId}
              className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
            >
              {isSubmitting ? (
                <span className="flex items-center gap-2">
                  <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                  {t("dialog.saving")}
                </span>
              ) : (
                t("dialog.add")
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Supplier Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold">
              {t("dialog.editTitle")}
            </DialogTitle>
            <DialogDescription>{t("dialog.editDescription")}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {/* Cost Per Unit */}
            <InsetInput
              label={t("dialog.fields.costPerUnit", { unit: tUnits(ingredientUnit) })}
              type="text"
              placeholder="0.00"
              value={costInputValue}
              onChange={(e) => {
                const value = e.target.value.replace(",", ".")
                if (value === "" || /^-?\d*\.?\d*$/.test(value)) {
                  setCostInputValue(value)
                  const numericValue =
                    value === "" || value === "." || value === "-" || value === "-."
                      ? 0
                      : parseFloat(value) || 0
                  setFormData((prev) => ({ ...prev, costPerUnit: numericValue }))
                }
              }}
              onBlur={(e) => {
                const value = e.target.value.replace(",", ".")
                if (value === "" || value === "." || value === "-" || value === "-.") {
                  setCostInputValue("")
                  setFormData((prev) => ({ ...prev, costPerUnit: 0 }))
                } else {
                  const numericValue = parseFloat(value) || 0
                  setCostInputValue(String(numericValue))
                  setFormData((prev) => ({ ...prev, costPerUnit: numericValue }))
                }
              }}
            />

            {/* Package Size and Unit */}
            <div className="grid grid-cols-2 gap-4">
              <InsetInput
                label={t("dialog.fields.packageSize")}
                type="number"
                step="0.01"
                min="0"
                placeholder="0"
                value={formData.packageSize ?? ""}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    packageSize: e.target.value ? parseFloat(e.target.value) : undefined,
                  }))
                }
              />
              <InsetSelectNative
                label={t("dialog.fields.packageUnit")}
                value={formData.packageUnit ?? ""}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    packageUnit: e.target.value || undefined,
                  }))
                }
                placeholder={t("dialog.fields.packageUnitPlaceholder")}
              >
                {PACKAGE_UNITS.map((unit) => (
                  <CustomSelectOption key={unit} value={unit}>
                    {t(`packageUnits.${unit}`)}
                  </CustomSelectOption>
                ))}
              </InsetSelectNative>
            </div>

            {/* Package Cost */}
            <InsetInput
              label={t("dialog.fields.packageCost")}
              type="text"
              placeholder="0.00"
              value={packageCostInputValue}
              onChange={(e) => {
                const value = e.target.value.replace(",", ".")
                if (value === "" || /^-?\d*\.?\d*$/.test(value)) {
                  setPackageCostInputValue(value)
                  const numericValue =
                    value === "" || value === "." || value === "-" || value === "-."
                      ? undefined
                      : parseFloat(value) || undefined
                  setFormData((prev) => ({ ...prev, packageCost: numericValue }))
                }
              }}
              onBlur={(e) => {
                const value = e.target.value.replace(",", ".")
                if (value === "" || value === "." || value === "-" || value === "-.") {
                  setPackageCostInputValue("")
                  setFormData((prev) => ({ ...prev, packageCost: undefined }))
                } else {
                  const numericValue = parseFloat(value) || 0
                  setPackageCostInputValue(numericValue.toFixed(2))
                  setFormData((prev) => ({
                    ...prev,
                    packageCost: numericValue > 0 ? numericValue : undefined,
                  }))
                }
              }}
            />

            {/* Supplier SKU */}
            <InsetInput
              label={t("dialog.fields.supplierSku")}
              placeholder={t("dialog.fields.supplierSkuPlaceholder")}
              value={formData.supplierSku ?? ""}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, supplierSku: e.target.value }))
              }
            />

            {/* Supplier Product Name */}
            <InsetInput
              label={t("dialog.fields.supplierProductName")}
              placeholder={t("dialog.fields.supplierProductNamePlaceholder")}
              value={formData.supplierProductName ?? ""}
              onChange={(e) =>
                setFormData((prev) => ({
                  ...prev,
                  supplierProductName: e.target.value,
                }))
              }
            />

            {/* Lead Time and Minimum Order */}
            <div className="grid grid-cols-2 gap-4">
              <InsetInput
                label={t("dialog.fields.leadTimeDays")}
                type="number"
                step="1"
                min="0"
                placeholder="0"
                value={formData.leadTimeDays ?? ""}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    leadTimeDays: e.target.value ? parseInt(e.target.value, 10) : undefined,
                  }))
                }
              />
              <InsetInput
                label={t("dialog.fields.minimumOrderQuantity")}
                type="number"
                step="0.01"
                min="0"
                placeholder="0"
                value={formData.minimumOrderQuantity ?? ""}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    minimumOrderQuantity: e.target.value
                      ? parseFloat(e.target.value)
                      : undefined,
                  }))
                }
              />
            </div>

            {/* Availability Toggle */}
            <div className="flex items-center gap-3 py-2">
              <input
                type="checkbox"
                id="isAvailable"
                checked={formData.isAvailable}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, isAvailable: e.target.checked }))
                }
                className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
              />
              <label
                htmlFor="isAvailable"
                className="text-sm font-medium leading-none cursor-pointer"
              >
                {t("dialog.fields.isAvailable")}
              </label>
            </div>

            {/* Notes */}
            <InsetInput
              label={t("dialog.fields.notes")}
              placeholder={t("dialog.fields.notesPlaceholder")}
              value={formData.notes ?? ""}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, notes: e.target.value }))
              }
            />
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditDialogOpen(false)}
              disabled={isSubmitting}
            >
              {t("dialog.cancel")}
            </Button>
            <Button
              type="button"
              onClick={handleUpdateSupplier}
              disabled={isSubmitting}
              className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
            >
              {isSubmitting ? (
                <span className="flex items-center gap-2">
                  <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                  {t("dialog.saving")}
                </span>
              ) : (
                t("dialog.save")
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title={t("dialog.deleteTitle")}
        description={t("dialog.deleteDescription", { name: selectedSupplierName })}
        onConfirm={handleDeleteSupplier}
        confirmText={t("dialog.deleteConfirm")}
        cancelText={t("dialog.cancel")}
        variant="destructive"
      />
    </>
  )
}

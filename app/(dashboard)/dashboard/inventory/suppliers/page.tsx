"use client"

import { useState, useCallback } from "react"
import { Plus, Search, Filter, Pencil, Trash2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import {
  useSuppliers,
  useDeleteSupplier,
  type SupplierWithCount,
} from "@/lib/hooks/use-suppliers"
import { SupplierForm } from "@/components/inventory/supplier-form"
import { Doc } from "@/convex/_generated/dataModel"

type Supplier = Doc<"suppliers">

type StatusFilter = "all" | "active" | "inactive"
type PreferredFilter = "all" | "preferred" | "not_preferred"

export default function SuppliersPage() {
  const { selectedRestaurant } = useRestaurantStore()
  const t = useTranslations("inventory.suppliersList")

  // Filter state
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
  const [preferredFilter, setPreferredFilter] = useState<PreferredFilter>("all")

  // Form state
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null)

  // Delete dialog state
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [supplierToDelete, setSupplierToDelete] = useState<SupplierWithCount | null>(null)

  // Mutations
  const { mutate: deleteSupplier } = useDeleteSupplier()

  // Fetch suppliers
  const { suppliers, isLoading } = useSuppliers(selectedRestaurant?._id, {
    search: searchQuery || undefined,
    isActive: statusFilter === "all" ? undefined : statusFilter === "active",
  })

  // Filter suppliers by preferred status (client-side since getAll doesn't support it)
  const filteredSuppliers = suppliers.filter((supplier) => {
    if (preferredFilter === "all") return true
    if (preferredFilter === "preferred") return supplier.is_preferred
    return !supplier.is_preferred
  })

  // Handlers
  const handleClearFilters = useCallback(() => {
    setSearchQuery("")
    setStatusFilter("all")
    setPreferredFilter("all")
  }, [])

  const handleAddSupplier = useCallback(() => {
    setEditingSupplier(null)
    setIsFormOpen(true)
  }, [])

  const handleEditSupplier = useCallback((supplier: SupplierWithCount) => {
    setEditingSupplier(supplier)
    setIsFormOpen(true)
  }, [])

  const handleDeleteClick = useCallback((supplier: SupplierWithCount) => {
    setSupplierToDelete(supplier)
    setDeleteDialogOpen(true)
  }, [])

  const handleConfirmDelete = useCallback(async () => {
    if (!supplierToDelete || !selectedRestaurant?._id) return

    try {
      await deleteSupplier({
        supplierId: supplierToDelete._id,
        restaurantId: selectedRestaurant._id,
      })
    } catch (error) {
      console.error("Error deleting supplier:", error)
    }

    setSupplierToDelete(null)
  }, [supplierToDelete, selectedRestaurant?._id, deleteSupplier])

  const handleCloseForm = useCallback(() => {
    setIsFormOpen(false)
    setEditingSupplier(null)
  }, [])

  // Check for active filters
  const hasActiveFilters = searchQuery || statusFilter !== "all" || preferredFilter !== "all"
  const activeFiltersCount = [
    searchQuery,
    statusFilter !== "all",
    preferredFilter !== "all",
  ].filter(Boolean).length

  // Get status badge styling
  const getStatusBadge = (isActive: boolean) => {
    if (isActive) {
      return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400"
    }
    return "bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400"
  }

  if (!selectedRestaurant) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <p className="text-muted-foreground">{t("noRestaurant")}</p>
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
              {t("pageTitle")}
            </h1>
            <p className="text-gray-600 dark:text-gray-400">
              {t("pageDescription")}
            </p>
          </div>
          <Button
            onClick={handleAddSupplier}
            className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
          >
            <Plus className="h-4 w-4 mr-2" />
            {t("addSupplier")}
          </Button>
        </div>

        {/* Filters Section */}
        <div className="space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
            {/* Search */}
            <div className="flex-1 max-w-md">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder={t("searchPlaceholder")}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>

            {/* Status Filter */}
            <div className="w-40">
              <Select
                value={statusFilter}
                onValueChange={(value) => setStatusFilter(value as StatusFilter)}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t("filterByStatus")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("allStatuses")}</SelectItem>
                  <SelectItem value="active">{t("activeOnly")}</SelectItem>
                  <SelectItem value="inactive">{t("inactiveOnly")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Preferred Filter */}
            <div className="w-40">
              <Select
                value={preferredFilter}
                onValueChange={(value) => setPreferredFilter(value as PreferredFilter)}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t("filterByPreferred")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("allPreferred")}</SelectItem>
                  <SelectItem value="preferred">{t("preferredOnly")}</SelectItem>
                  <SelectItem value="not_preferred">{t("notPreferred")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Filter badges and clear */}
            {hasActiveFilters && (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1">
                  <Filter className="h-4 w-4 text-muted-foreground" />
                  <Badge variant="secondary">{activeFiltersCount}</Badge>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClearFilters}
                  className="h-8 px-2 text-xs"
                >
                  {t("clearFilters")}
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Suppliers Table */}
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("table.name")}</TableHead>
                <TableHead>{t("table.contact")}</TableHead>
                <TableHead>{t("table.email")}</TableHead>
                <TableHead>{t("table.phone")}</TableHead>
                <TableHead>{t("table.status")}</TableHead>
                <TableHead className="text-center">
                  {t("table.linkedIngredients")}
                </TableHead>
                <TableHead className="text-right">{t("table.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                // Loading state
                [...Array(5)].map((_, i) => (
                  <TableRow key={i}>
                    <TableCell
                      colSpan={7}
                      className="h-16 text-center text-muted-foreground"
                    >
                      {t("loading")}
                    </TableCell>
                  </TableRow>
                ))
              ) : filteredSuppliers.length === 0 ? (
                // Empty state
                <TableRow>
                  <TableCell colSpan={7} className="h-24 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <p className="text-muted-foreground">
                        {hasActiveFilters ? t("noResults") : t("emptyState")}
                      </p>
                      {!hasActiveFilters && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleAddSupplier}
                        >
                          <Plus className="h-4 w-4 mr-2" />
                          {t("addFirstSupplier")}
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                // Suppliers list
                filteredSuppliers.map((supplier) => (
                  <TableRow
                    key={supplier._id}
                    className="hover:bg-muted/50 cursor-pointer"
                    onClick={() => handleEditSupplier(supplier)}
                  >
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-medium">{supplier.name}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm">
                        {supplier.contact_name || "-"}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm text-muted-foreground">
                        {supplier.email || "-"}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm">{supplier.phone || "-"}</span>
                    </TableCell>
                    <TableCell>
                      <Badge className={getStatusBadge(supplier.is_active)}>
                        {supplier.is_active
                          ? t("status.active")
                          : t("status.inactive")}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant="secondary">
                        {t("linkedCount", {
                          count: supplier.linkedIngredientsCount,
                        })}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleEditSupplier(supplier)
                          }}
                          className="h-8 w-8 p-0"
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleDeleteClick(supplier)
                          }}
                          className="h-8 w-8 p-0 text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Supplier Form Modal */}
      {isFormOpen && (
        <SupplierForm
          onClose={handleCloseForm}
          editingSupplier={editingSupplier}
        />
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        title={t("deleteDialog.title")}
        description={t("deleteDialog.description", {
          name: supplierToDelete?.name ?? "",
        })}
        onConfirm={handleConfirmDelete}
        confirmText={t("deleteDialog.confirm")}
        cancelText={t("deleteDialog.cancel")}
        variant="destructive"
      />
    </>
  )
}

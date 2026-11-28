"use client"

import { useState, useMemo, useCallback } from "react"
import { Plus, Search, Pencil, Trash2, AlertTriangle, PackagePlus } from "lucide-react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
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
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { IngredientForm } from "@/components/inventory/ingredient-form"
import { QuickStockAddModal } from "@/components/inventory/quick-stock-add-modal"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import {
  useIngredients,
  useDeleteIngredient,
  type Ingredient,
} from "@/lib/hooks/use-ingredients"
import { formatUnitCost } from "@/lib/utils/currency"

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

export default function IngredientsPage() {
  const { selectedRestaurant } = useRestaurantStore()
  const tList = useTranslations("inventory.ingredientsList")
  const tCategories = useTranslations("inventory.ingredientForm.categories")
  const tUnits = useTranslations("inventory.units")

  // Filter state
  const [searchQuery, setSearchQuery] = useState("")
  const [categoryFilter, setCategoryFilter] = useState<string>("all")
  const [lowStockOnly, setLowStockOnly] = useState(false)

  // UI state
  const [showForm, setShowForm] = useState(false)
  const [editingIngredient, setEditingIngredient] = useState<Ingredient | null>(null)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [ingredientToDelete, setIngredientToDelete] = useState<Ingredient | null>(null)
  const [quickStockModalOpen, setQuickStockModalOpen] = useState(false)
  const [quickStockIngredient, setQuickStockIngredient] = useState<Ingredient | null>(null)

  // Fetch ingredients
  const { ingredients, isLoading } = useIngredients(selectedRestaurant?._id, {
    category: categoryFilter !== "all" ? categoryFilter : undefined,
    search: searchQuery || undefined,
    lowStockOnly: lowStockOnly || undefined,
    isActive: true,
  })

  // Delete mutation
  const { mutate: deleteIngredient } = useDeleteIngredient()

  // Filter ingredients client-side for search (API also supports server-side search)
  const filteredIngredients = useMemo(() => {
    if (!searchQuery) return ingredients

    const query = searchQuery.toLowerCase()
    return ingredients.filter(
      (ingredient) =>
        ingredient.name.toLowerCase().includes(query) ||
        (ingredient.sku && ingredient.sku.toLowerCase().includes(query))
    )
  }, [ingredients, searchQuery])

  // Handlers
  const handleAddIngredient = useCallback(() => {
    setEditingIngredient(null)
    setShowForm(true)
  }, [])

  const handleEditIngredient = useCallback((ingredient: Ingredient) => {
    setEditingIngredient(ingredient)
    setShowForm(true)
  }, [])

  const handleDeleteClick = useCallback((ingredient: Ingredient) => {
    setIngredientToDelete(ingredient)
    setDeleteDialogOpen(true)
  }, [])

  const handleQuickStockAdd = useCallback((ingredient: Ingredient) => {
    setQuickStockIngredient(ingredient)
    setQuickStockModalOpen(true)
  }, [])

  const handleConfirmDelete = useCallback(async () => {
    if (!ingredientToDelete || !selectedRestaurant?._id) return

    try {
      await deleteIngredient({
        ingredientId: ingredientToDelete._id,
        restaurantId: selectedRestaurant._id,
      })
      setDeleteDialogOpen(false)
      setIngredientToDelete(null)
    } catch {
      // Error handled by hook
    }
  }, [ingredientToDelete, selectedRestaurant?._id, deleteIngredient])

  const handleCloseForm = useCallback(() => {
    setShowForm(false)
    setEditingIngredient(null)
  }, [])

  const handleClearFilters = useCallback(() => {
    setSearchQuery("")
    setCategoryFilter("all")
    setLowStockOnly(false)
  }, [])

  // Check if ingredient has low stock
  const isLowStock = (ingredient: Ingredient): boolean => {
    return ingredient.current_stock_quantity < ingredient.minimum_stock_quantity
  }

  // Get stock status color and label
  const getStockStatus = (ingredient: Ingredient) => {
    const current = ingredient.current_stock_quantity
    const minimum = ingredient.minimum_stock_quantity

    if (current === 0) {
      return {
        label: tList("stockStatus.outOfStock"),
        className: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
      }
    } else if (current < minimum) {
      return {
        label: tList("stockStatus.lowStock"),
        className: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400",
      }
    }
    return {
      label: tList("stockStatus.inStock"),
      className: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
    }
  }

  // Check for any active filters
  const hasActiveFilters = searchQuery || categoryFilter !== "all" || lowStockOnly

  if (!selectedRestaurant) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <p className="text-muted-foreground">{tList("noRestaurant")}</p>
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
              {tList("pageTitle")}
            </h1>
            <p className="text-gray-600 dark:text-gray-400">
              {tList("pageDescription")}
            </p>
          </div>
          <Button
            onClick={handleAddIngredient}
            className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
          >
            <Plus className="h-4 w-4 mr-2" />
            {tList("addIngredient")}
          </Button>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-4">
          {/* Search */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={tList("searchPlaceholder")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>

          {/* Category Filter */}
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-full sm:w-[180px]">
              <SelectValue placeholder={tList("filterByCategory")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{tList("allCategories")}</SelectItem>
              {INGREDIENT_CATEGORIES.map((category) => (
                <SelectItem key={category} value={category}>
                  {tCategories(category)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Low Stock Filter */}
          <Button
            variant={lowStockOnly ? "default" : "outline"}
            onClick={() => setLowStockOnly(!lowStockOnly)}
            className={lowStockOnly ? "bg-amber-500 hover:bg-amber-600" : ""}
          >
            <AlertTriangle className="h-4 w-4 mr-2" />
            {tList("lowStockOnly")}
          </Button>

          {/* Clear Filters */}
          {hasActiveFilters && (
            <Button variant="ghost" onClick={handleClearFilters}>
              {tList("clearFilters")}
            </Button>
          )}
        </div>

        {/* Ingredients Table */}
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tList("table.name")}</TableHead>
                <TableHead>{tList("table.category")}</TableHead>
                <TableHead>{tList("table.unit")}</TableHead>
                <TableHead className="text-right">{tList("table.cost")}</TableHead>
                <TableHead className="text-right">{tList("table.currentStock")}</TableHead>
                <TableHead className="text-right">{tList("table.minStock")}</TableHead>
                <TableHead>{tList("table.status")}</TableHead>
                <TableHead className="text-right">{tList("table.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                // Loading skeleton
                [...Array(5)].map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={8} className="h-16 text-center text-muted-foreground">
                      {tList("loading")}
                    </TableCell>
                  </TableRow>
                ))
              ) : filteredIngredients.length === 0 ? (
                // Empty state
                <TableRow>
                  <TableCell colSpan={8} className="h-24 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <p className="text-muted-foreground">
                        {hasActiveFilters ? tList("noResults") : tList("emptyState")}
                      </p>
                      {!hasActiveFilters && (
                        <Button variant="link" onClick={handleAddIngredient}>
                          {tList("addFirstIngredient")}
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                // Ingredients list
                filteredIngredients.map((ingredient) => {
                  const stockStatus = getStockStatus(ingredient)
                  const hasLowStockWarning = isLowStock(ingredient)

                  return (
                    <TableRow
                      key={ingredient._id}
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() => handleEditIngredient(ingredient)}
                    >
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-medium">{ingredient.name}</span>
                          {ingredient.sku && (
                            <span className="text-xs text-muted-foreground">
                              SKU: {ingredient.sku}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {tCategories(ingredient.category as IngredientCategory)}
                        </Badge>
                      </TableCell>
                      <TableCell>{tUnits(ingredient.base_unit)}</TableCell>
                      <TableCell className="text-right font-medium">
                        {formatUnitCost(ingredient.current_cost_per_unit)}
                        <span className="text-xs text-muted-foreground ml-1">
                          /{tUnits(ingredient.base_unit)}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <span className={hasLowStockWarning ? "text-amber-600 font-medium" : ""}>
                          {ingredient.current_stock_quantity.toFixed(2)}
                        </span>
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground">
                        {ingredient.minimum_stock_quantity.toFixed(2)}
                      </TableCell>
                      <TableCell>
                        <Badge className={stockStatus.className}>
                          {stockStatus.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleQuickStockAdd(ingredient)
                                  }}
                                  className="text-green-600 hover:text-green-700 hover:bg-green-50 dark:hover:bg-green-950/30"
                                >
                                  <PackagePlus className="h-4 w-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>
                                {tList("quickAddStock")}
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleEditIngredient(ingredient)
                            }}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleDeleteClick(ingredient)
                            }}
                            className="text-destructive hover:text-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Ingredient Form Modal */}
      {showForm && (
        <IngredientForm
          onClose={handleCloseForm}
          editingIngredient={editingIngredient}
        />
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        onConfirm={handleConfirmDelete}
        title={tList("deleteDialog.title")}
        description={tList("deleteDialog.description", {
          name: ingredientToDelete?.name || "",
        })}
        confirmText={tList("deleteDialog.confirm")}
        cancelText={tList("deleteDialog.cancel")}
        variant="destructive"
      />

      {/* Quick Stock Add Modal */}
      {quickStockIngredient && (
        <QuickStockAddModal
          ingredient={quickStockIngredient}
          open={quickStockModalOpen}
          onOpenChange={setQuickStockModalOpen}
        />
      )}
    </>
  )
}

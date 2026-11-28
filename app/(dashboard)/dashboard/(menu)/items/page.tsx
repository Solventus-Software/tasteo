"use client"

import { useState, useEffect } from "react"
import { useSearchParams } from "next/navigation"
import { Search, Filter, Grid3x3, List, X, Star, Clock, Euro, Plus, ArrowUpDown, ChevronLeft } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import {
  useCategoriesAndItemsConvex,
  useCreateItemConvex,
  useUpdateItemConvex,
  useDeleteItemConvex,
  useDuplicateItemWithOptionsConvex,
  useReorderItemsConvex,
} from "@/lib/hooks/use-restaurants"
import { useAllergens } from "@/lib/data/allergens-i18n"
import { ItemFullscreenForm } from "@/components/menu/items/item-fullscreen-form"

export type FormType = "item" | null
import { MenuItems } from "@/components/menu/menu-items"
import { ItemsTable } from "@/components/menu/items-table"
import { ItemFormData } from "@/components/menu/types"
import { CategoryCardsGrid } from "@/components/menu/category-cards-grid"
import { toast } from "sonner"
import { useCleanupEntityImages } from "@/lib/hooks/use-image-upload"
import { useRemainingSlots, useFeatureAccess, isUnlimited } from "@/lib/hooks/use-feature-access"
import { UpgradeModal } from "@/components/ui/upgrade-modal"
import { ConvexError } from "convex/values"
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragEndEvent } from "@dnd-kit/core"
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable"
import { useTranslations } from 'next-intl'
import { Doc, Id } from "@/convex/_generated/dataModel"

// Types using Convex document structure
// Using flexible translation type to match what queries return
type MenuItemTranslation = {
  language_code: string;
  name: string;
  description?: string;
};

type MenuItem = Doc<"items"> & {
  option_groups?: Doc<"item_option_groups">[];
  translations?: (Doc<"items_translations"> | MenuItemTranslation)[];
};

type CategoryWithItems = Doc<"categories"> & {
  items?: MenuItem[];
  translations?: Doc<"categories_translations">[];
  subcategories?: CategoryWithItems[];
};

interface FilterState {
  availability: "all" | "available" | "unavailable"
  priceRange: "all" | "low" | "medium" | "high"
  allergens: string[]
  isPopular: boolean | null
  isMenuOnly: boolean | null
  hasPreparationTime: boolean | null
}

function ItemsPageContent() {
  const t = useTranslations()
  const searchParams = useSearchParams()
  const [selectedCategory, setSelectedCategory] = useState("all")
  const [expandedParentId, setExpandedParentId] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid")
  const [searchQuery, setSearchQuery] = useState("")
  const [isReordering, setIsReordering] = useState(false)
  const [filters, setFilters] = useState<FilterState>({
    availability: "all",
    priceRange: "all",
    allergens: [],
    isPopular: null,
    isMenuOnly: null,
    hasPreparationTime: null,
  })
  const [showFilters, setShowFilters] = useState(false)

  // Form state
  const [formType, setFormType] = useState<FormType>(null)
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null)
  const [isCreating, setIsCreating] = useState(false)

  // Open modal from URL parameter
  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setFormType("item")
      setEditingItem(null)
    }
  }, [searchParams])

  // Upgrade modal state
  const [showUpgradeModal, setShowUpgradeModal] = useState(false)

  const { selectedRestaurant } = useRestaurantStore()

  // Feature access for plan limits
  const remainingProducts = useRemainingSlots('products')
  const { limits, counts, tier, isLoading: featureLoading } = useFeatureAccess()
  const showLowProductsWarning = !isUnlimited(limits.maxProducts) && remainingProducts <= 5 && remainingProducts > 0
  const isAtProductLimit = !isUnlimited(limits.maxProducts) && remainingProducts <= 0

  // Get allergen data with translations
  const allergens = useAllergens()

  // Convex mutation for storage cleanup
  const cleanupEntityImages = useCleanupEntityImages()

  // Fetch categories and items using Convex
  const {
    categories: completeCategories,
    isLoading: isLoadingComplete,
    error: completeError
  } = useCategoriesAndItemsConvex(selectedRestaurant?._id || "")

  // Convex mutation hooks
  const createItemMutation = useCreateItemConvex()
  const updateItemMutation = useUpdateItemConvex()
  const deleteItemMutation = useDeleteItemConvex()
  const duplicateItemWithOptionsMutation = useDuplicateItemWithOptionsConvex()
  const reorderItemsMutation = useReorderItemsConvex()

  // Drag and drop sensors
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  if (!selectedRestaurant?._id) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <p className="text-gray-600 dark:text-muted-foreground">{t('menu.noRestaurant')}</p>
        </div>
      </div>
    )
  }

  const categories = (completeCategories || []) as CategoryWithItems[]

  // Flatten all items from categories and subcategories for filtering
  const allItems = categories.flatMap((category: CategoryWithItems) => {
    const directItems = category.items?.map((item: Doc<"items">) => ({
      ...item,
      categoryName: category.name,
      categoryId: category._id
    })) || []
    const subcategoryItems = (category.subcategories || []).flatMap((sub: CategoryWithItems) =>
      sub.items?.map((item: Doc<"items">) => ({
        ...item,
        categoryName: sub.name,
        categoryId: sub._id
      })) || []
    )
    return [...directItems, ...subcategoryItems]
  })

  type ItemWithCategory = Doc<"items"> & { categoryName: string; categoryId: Id<"categories"> };
  const filteredItems = allItems.filter((item: ItemWithCategory) => {
    const matchesCategory = selectedCategory === "all" || item.categoryId === selectedCategory
    const matchesSearch = item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         item.description?.toLowerCase().includes(searchQuery.toLowerCase())

    // Apply filters
    const matchesAvailability = filters.availability === "all" ||
      (filters.availability === "available" && item.is_available) ||
      (filters.availability === "unavailable" && !item.is_available)

    const matchesPriceRange = filters.priceRange === "all" ||
      (filters.priceRange === "low" && item.price <= 10) ||
      (filters.priceRange === "medium" && item.price > 10 && item.price <= 25) ||
      (filters.priceRange === "high" && item.price > 25)

    const matchesAllergens = filters.allergens.length === 0 ||
      filters.allergens.some(allergen => item.allergens?.includes(allergen))

    const matchesPopular = filters.isPopular === null || item.is_popular === filters.isPopular

    const matchesMenuOnly = filters.isMenuOnly === null || item.is_menu_only === filters.isMenuOnly

    const matchesPreparationTime = filters.hasPreparationTime === null ||
      (filters.hasPreparationTime ? item.preparation_time && item.preparation_time > 0 : !item.preparation_time || item.preparation_time === 0)

    return matchesCategory && matchesSearch && matchesAvailability && matchesPriceRange &&
           matchesAllergens && matchesPopular && matchesMenuOnly && matchesPreparationTime
  })

  const error = completeError

  // Show error state if there's an error
  if (error) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <p className="text-red-600 dark:text-red-400 mb-2">{t('menu.items.loadError')}</p>
          <p className="text-gray-600 dark:text-muted-foreground text-sm">{t('menu.categories.errorUnexpected')}</p>
        </div>
      </div>
    )
  }

  // Form handlers
  const handleCreateItem = async (data: ItemFormData) => {
    if (!selectedRestaurant?._id) return

    setIsCreating(true)
    try {
      const createdItem = await createItemMutation.mutateAsync({
        restaurantId: selectedRestaurant._id as Id<"restaurants">,
        categoryId: data.categoryId as Id<"categories">,
        name: data.name,
        description: data.description,
        price: data.price,
        imageUrl: data.imageUrl,
        preparationTime: data.preparationTime,
        isAvailable: data.isAvailable,
        isPopular: data.isPopular,
        isMenuOnly: data.isMenuOnly,
        allergens: data.allergens,
        dietaryRestrictions: data.dietaryRestrictions,
        calories: data.calories,
      })
      return createdItem
    } catch (error) {
      // Check if error is a plan limit exceeded error
      if (error instanceof ConvexError) {
        const errorData = error.data as { code?: string }
        if (errorData?.code === 'PLAN_LIMIT_EXCEEDED') {
          setShowUpgradeModal(true)
          return
        }
      }
      // Re-throw other errors
      throw error
    } finally {
      setIsCreating(false)
    }
  }

  const handleUpdateItem = async (id: string, data: ItemFormData) => {
    await updateItemMutation.mutateAsync({
      restaurantId: selectedRestaurant?._id as Id<"restaurants">,
      id: id as Id<"items">,
      categoryId: data.categoryId as Id<"categories">,
      name: data.name,
      description: data.description,
      price: data.price,
      imageUrl: data.imageUrl,
      preparationTime: data.preparationTime,
      isAvailable: data.isAvailable,
      isPopular: data.isPopular,
      isMenuOnly: data.isMenuOnly,
      allergens: data.allergens,
      dietaryRestrictions: data.dietaryRestrictions,
      calories: data.calories,
    })
  }

  const handleDeleteItem = async (item: MenuItem) => {
    if (!item._id) return

    try {
      await deleteItemMutation.mutateAsync({
        restaurantId: selectedRestaurant?._id as Id<"restaurants">,
        id: item._id as Id<"items">
      })

      if (item.image_url) {
        try {
          await cleanupEntityImages.mutateAsync({
            imageUrls: [item.image_url],
            bucket: 'menu-images'
          })
        } catch (error) {
          console.warn('Failed to delete item image:', error)
        }
      }

      toast.success(t('menu.success.itemDeleted'))
    } catch (error) {
      console.error('Failed to delete item:', error)
      toast.error(t('menu.errors.deleteFailed'))
    }
  }

  const handleDuplicateItem = async (itemId: string) => {
    if (!selectedRestaurant?._id) return

    // Find the item to get its category and name
    const item = allItems.find((i) => i._id === itemId)
    if (!item) return

    try {
      await duplicateItemWithOptionsMutation.mutateAsync({
        restaurantId: selectedRestaurant._id as Id<"restaurants">,
        itemId: itemId as Id<"items">,
        categoryId: item.category_id as Id<"categories">,
        newName: `${item.name} (Copia)`,
      })
      toast.success(t('menu.success.itemDuplicated'))
    } catch (error) {
      console.error('Failed to duplicate item:', error)
      toast.error(t('menu.errors.duplicateFailed'))
    }
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event

    if (over && active.id !== over.id) {
      const oldIndex = filteredItems.findIndex((item) => item._id === active.id)
      const newIndex = filteredItems.findIndex((item) => item._id === over.id)

      const reorderedItems = arrayMove(filteredItems, oldIndex, newIndex)

      // Get ordered item IDs
      const orderedItemIds = reorderedItems.map((item) => item._id)

      // Call the reorder mutation
      if (selectedCategory !== "all" && selectedRestaurant?._id) {
        reorderItemsMutation.mutate({
          restaurantId: selectedRestaurant._id as Id<"restaurants">,
          categoryId: selectedCategory as Id<"categories">,
          orderedItemIds: orderedItemIds as Id<"items">[],
        })
      }
    }
  }

  // Count active filters
  const activeFilterCount = [
    filters.availability !== "all",
    filters.priceRange !== "all",
    filters.allergens.length > 0,
    filters.isPopular !== null,
    filters.isMenuOnly !== null,
    filters.hasPreparationTime !== null,
  ].filter(Boolean).length

  const clearFilters = () => {
    setFilters({
      availability: "all",
      priceRange: "all",
      allergens: [],
      isPopular: null,
      isMenuOnly: null,
      hasPreparationTime: null,
    })
  }

  const toggleAllergen = (allergenId: string) => {
    setFilters(prev => ({
      ...prev,
      allergens: prev.allergens.includes(allergenId)
        ? prev.allergens.filter(id => id !== allergenId)
        : [...prev.allergens, allergenId]
    }))
  }

  return (
    <div className="container mx-auto py-6 space-y-6">
      {/* Header */}
      {selectedCategory === "all" ? (
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div>
              <h1 className="text-3xl font-bold">{t('menu.items.title')}</h1>
              <p className="text-gray-600 dark:text-muted-foreground">{t('menu.items.description')}</p>
            </div>
            {!featureLoading && tier === 'basic' && (
              <Badge
                variant="outline"
                className={
                  isAtProductLimit
                    ? "bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800/50"
                    : showLowProductsWarning
                      ? "bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800/50"
                      : "bg-gray-50 dark:bg-gray-900/30 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-800/50"
                }
              >
                {t('upgrade.warning.productsRemaining', { current: counts.products, limit: limits.maxProducts })}
              </Badge>
            )}
          </div>
          <Button
            onClick={() => {
              if (isAtProductLimit) {
                setShowUpgradeModal(true)
              } else {
                setFormType("item")
                setEditingItem(null)
              }
            }}
            size="md"
            className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 flex items-center gap-2 text-white"
          >
            <Plus className="h-4 w-4" />
            {t('menu.items.add')}
          </Button>
        </div>
      ) : (
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                // Find if current category is a subcategory
                const parentCategory = categories.find(c =>
                  c.subcategories?.some(s => s._id === selectedCategory)
                )
                if (parentCategory) {
                  // Go back to parent's subcategory view
                  setSelectedCategory("all")
                  setExpandedParentId(parentCategory._id)
                } else {
                  // Top-level category: go back to all
                  setSelectedCategory("all")
                  setExpandedParentId(null)
                }
                setSearchQuery("")
                setIsReordering(false)
                clearFilters()
              }}
              className="rounded-full"
            >
              <ChevronLeft className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-3xl font-bold">
                {categories.find(c => c._id === selectedCategory)?.name ||
                  categories.flatMap(c => c.subcategories || []).find(s => s._id === selectedCategory)?.name}
              </h1>
              <button
                onClick={() => {
                  setSelectedCategory("all")
                  setExpandedParentId(null)
                  setSearchQuery("")
                  setIsReordering(false)
                  clearFilters()
                }}
                className="text-sm text-gray-500 dark:text-muted-foreground hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
              >
                {t('menu.items.backToCategories')}
              </button>
            </div>
            <Badge variant="outline" className="bg-gray-50 dark:bg-gray-900/30 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-800/50">
              {filteredItems.length} {filteredItems.length === 1 ? t('menu.categories.product') : t('menu.categories.products')}
            </Badge>
          </div>
          <Button
            onClick={() => {
              if (isAtProductLimit) {
                setShowUpgradeModal(true)
              } else {
                setFormType("item")
                setEditingItem(null)
              }
            }}
            size="md"
            className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 flex items-center gap-2 text-white"
          >
            <Plus className="h-4 w-4" />
            {t('menu.items.add')}
          </Button>
        </div>
      )}

      {/* Filters Bar - only shown when viewing items within a category */}
      {selectedCategory !== "all" && (
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex-1 flex gap-2">
            {/* Search */}
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 dark:text-muted-foreground" />
              <Input
                placeholder={t('menu.items.searchProducts')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          <div className="flex gap-2">
            {/* View Toggle */}
            <div className="flex rounded-lg border">
              <Button
                variant={viewMode === "grid" ? "default" : "ghost"}
                size="lg"
                onClick={() => setViewMode("grid")}
                className={`rounded-r-none ${viewMode === "grid" ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 text-white h-16" : ""}`}
              >
                <Grid3x3 className="h-4 w-4" />
              </Button>
              <Button
                variant={viewMode === "list" ? "default" : "ghost"}
                size="lg"
                onClick={() => setViewMode("list")}
                className={`rounded-l-none ${viewMode === "list" ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 text-white h-16" : ""}`}
              >
                <List className="h-4 w-4" />
              </Button>
            </div>

            {/* Reorder Button */}
            <Button
              variant={isReordering ? "default" : "outline"}
              size="lg"
              onClick={() => setIsReordering(!isReordering)}
              className={isReordering ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 text-white" : ""}
            >
              <ArrowUpDown className="h-4 w-4 mr-2" />
              {t('menu.categories.reorder')}
            </Button>

            {/* Filter Button */}
            <Button
              variant={showFilters || activeFilterCount > 0 ? "default" : "outline"}
              size="lg"
              onClick={() => setShowFilters(!showFilters)}
            >
              <Filter className="h-4 w-4 mr-2" />
              {t('menu.items.filters.title')}
              {activeFilterCount > 0 && (
                <Badge variant="secondary" className="ml-2">
                  {activeFilterCount}
                </Badge>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* Active Filters - only shown when viewing items within a category */}
      {selectedCategory !== "all" && activeFilterCount > 0 && (
        <div className="flex flex-wrap gap-2">
          {filters.availability !== "all" && (
            <Badge variant="secondary" className="gap-1">
              {t('menu.items.filters.availability')}: {filters.availability === "available" ? t('menu.items.filters.available') : t('menu.items.filters.unavailable')}
              <button
                onClick={() => setFilters(prev => ({ ...prev, availability: "all" }))}
                className="ml-1 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] rounded-full p-0.5"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          {filters.priceRange !== "all" && (
            <Badge variant="secondary" className="gap-1">
              {t('menu.items.table.price')}: {filters.priceRange === "low" ? "€ (0-10)" : filters.priceRange === "medium" ? "€€ (10-25)" : "€€€ (25+)"}
              <button
                onClick={() => setFilters(prev => ({ ...prev, priceRange: "all" }))}
                className="ml-1 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] rounded-full p-0.5"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          {filters.isPopular !== null && (
            <Badge variant="secondary" className="gap-1">
              {t('menu.items.badges.popular')}
              <button
                onClick={() => setFilters(prev => ({ ...prev, isPopular: null }))}
                className="ml-1 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] rounded-full p-0.5"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          {filters.isMenuOnly !== null && (
            <Badge variant="secondary" className="gap-1">
              {t('menu.items.badges.menuOnly')}
              <button
                onClick={() => setFilters(prev => ({ ...prev, isMenuOnly: null }))}
                className="ml-1 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] rounded-full p-0.5"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          {filters.allergens.length > 0 && (
            <Badge variant="secondary" className="gap-1">
              {t('menu.item.allergens')}: {filters.allergens.length}
              <button
                onClick={() => setFilters(prev => ({ ...prev, allergens: [] }))}
                className="ml-1 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] rounded-full p-0.5"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          )}
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            {t('menu.items.filters.clearAll')}
          </Button>
        </div>
      )}

      {/* Advanced Filters Panel - only shown when viewing items within a category */}
      {selectedCategory !== "all" && showFilters && (
        <div className="border border-gray-200 dark:border-[var(--color-border)] rounded-lg p-6 space-y-6 bg-gray-50 dark:bg-[var(--color-muted)]">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Availability Filter */}
            <div className="space-y-3">
              <Label className="text-sm font-medium">{t('menu.items.filters.availability')}</Label>
              <RadioGroup value={filters.availability} onValueChange={(value) => setFilters(prev => ({ ...prev, availability: value as FilterState["availability"] }))}>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="all" id="avail-all" />
                  <Label htmlFor="avail-all" className="font-normal cursor-pointer">{t('menu.items.filters.all')}</Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="available" id="avail-yes" />
                  <Label htmlFor="avail-yes" className="font-normal cursor-pointer">{t('menu.items.filters.available')}</Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="unavailable" id="avail-no" />
                  <Label htmlFor="avail-no" className="font-normal cursor-pointer">{t('menu.items.filters.unavailable')}</Label>
                </div>
              </RadioGroup>
            </div>

            {/* Price Range Filter */}
            <div className="space-y-3">
              <Label className="text-sm font-medium">{t('menu.items.filters.priceRange')}</Label>
              <RadioGroup value={filters.priceRange} onValueChange={(value) => setFilters(prev => ({ ...prev, priceRange: value as FilterState["priceRange"] }))}>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="all" id="price-all" />
                  <Label htmlFor="price-all" className="font-normal cursor-pointer">{t('menu.items.filters.all')}</Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="low" id="price-low" />
                  <Label htmlFor="price-low" className="font-normal cursor-pointer flex items-center gap-1">
                    <Euro className="h-4 w-4" /> {t('menu.items.filters.priceLow')}
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="medium" id="price-med" />
                  <Label htmlFor="price-med" className="font-normal cursor-pointer flex items-center gap-1">
                    <Euro className="h-4 w-4" /><Euro className="h-4 w-4" /> {t('menu.items.filters.priceMedium')}
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="high" id="price-high" />
                  <Label htmlFor="price-high" className="font-normal cursor-pointer flex items-center gap-1">
                    <Euro className="h-4 w-4" /><Euro className="h-4 w-4" /><Euro className="h-4 w-4" /> {t('menu.items.filters.priceHigh')}
                  </Label>
                </div>
              </RadioGroup>
            </div>

            {/* Special Flags */}
            <div className="space-y-3">
              <Label className="text-sm font-medium">{t('menu.items.filters.features')}</Label>
              <div className="space-y-2">
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="filter-popular"
                    checked={filters.isPopular === true}
                    onCheckedChange={(checked) => setFilters(prev => ({ ...prev, isPopular: checked ? true : null }))}
                  />
                  <Label htmlFor="filter-popular" className="font-normal cursor-pointer flex items-center gap-2">
                    <Star className="h-4 w-4" /> {t('menu.items.badges.popular')}
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="filter-menu-only"
                    checked={filters.isMenuOnly === true}
                    onCheckedChange={(checked) => setFilters(prev => ({ ...prev, isMenuOnly: checked ? true : null }))}
                  />
                  <Label htmlFor="filter-menu-only" className="font-normal cursor-pointer">{t('menu.items.badges.menuOnly')}</Label>
                </div>
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="filter-prep-time"
                    checked={filters.hasPreparationTime === true}
                    onCheckedChange={(checked) => setFilters(prev => ({ ...prev, hasPreparationTime: checked ? true : null }))}
                  />
                  <Label htmlFor="filter-prep-time" className="font-normal cursor-pointer flex items-center gap-2">
                    <Clock className="h-4 w-4" /> {t('menu.items.filters.withPrepTime')}
                  </Label>
                </div>
              </div>
            </div>

            {/* Allergens */}
            <div className="space-y-3">
              <Label className="text-sm font-medium">{t('menu.item.allergens')}</Label>
              <div className="space-y-2 max-h-[200px] overflow-y-auto">
                {allergens.map((allergen) => (
                  <div key={allergen.id} className="flex items-center space-x-2">
                    <Checkbox
                      id={`allergen-${allergen.id}`}
                      checked={filters.allergens.includes(allergen.id)}
                      onCheckedChange={() => toggleAllergen(allergen.id)}
                    />
                    <Label htmlFor={`allergen-${allergen.id}`} className="font-normal cursor-pointer">
                      {allergen.name}
                    </Label>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Items Display */}
      {isLoadingComplete ? (
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
            <p className="text-gray-600 dark:text-muted-foreground">{t('menu.items.loading')}</p>
          </div>
        </div>
      ) : selectedCategory === "all" ? (
        <CategoryCardsGrid
          categories={categories}
          onSelectCategory={setSelectedCategory}
          expandedParentId={expandedParentId}
          onExpandedParentChange={setExpandedParentId}
        />
      ) : filteredItems.length === 0 ? (
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="text-center">
            <p className="text-gray-600 dark:text-muted-foreground mb-2">{t('menu.items.emptyTitle')}</p>
            <p className="text-gray-500 dark:text-muted-foreground text-sm">{t('menu.items.emptyDescription')}</p>
          </div>
        </div>
      ) : viewMode === "grid" ? (
        <MenuItems
          items={filteredItems}
          viewMode="grid"
          onEditItem={(item) => {
            setEditingItem(item)
            setFormType("item")
          }}
          onDuplicateItem={async (item) => handleDuplicateItem(item._id)}
          onDeleteItem={handleDeleteItem}
          categoryId={selectedCategory}
          restaurantId={selectedRestaurant._id}
          isReordering={isReordering}
        />
      ) : (
        <div className="bg-white dark:bg-[var(--color-card)] rounded-lg border border-gray-200 dark:border-[var(--color-border)] shadow-sm">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <ItemsTable
              items={filteredItems}
              categories={categories}
              isReordering={isReordering}
              onEditItem={(item) => {
                setEditingItem(item)
                setFormType("item")
              }}
              onDuplicateItem={handleDuplicateItem}
              onDeleteItem={handleDeleteItem}
            />
          </DndContext>
        </div>
      )}

      {/* Forms */}
      {formType === "item" && (
        <ItemFullscreenForm
          onClose={() => {
            setFormType(null)
            setEditingItem(null)
          }}
          categories={categories}
          selectedCategory={selectedCategory !== "all" ? selectedCategory : ""}
          editingItem={editingItem}
          onCreateItem={handleCreateItem}
          onUpdateItem={handleUpdateItem}
          isCreatingItem={isCreating}
        />
      )}

      {/* Upgrade Modal */}
      <UpgradeModal
        open={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
        resource="products"
        currentCount={counts.products}
        limit={limits.maxProducts}
      />
    </div>
  )
}

export default function ItemsPage() {
  return <ItemsPageContent />
}

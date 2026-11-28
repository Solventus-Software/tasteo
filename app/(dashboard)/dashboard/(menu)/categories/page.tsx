"use client"

import { useState, useEffect } from "react"
import { useSearchParams } from "next/navigation"
import { Search, Plus, ArrowUpDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import {
  useCategoriesAndItemsConvex,
  useCreateCategoryConvex,
  useUpdateCategoryConvex,
  useDeleteCategoryConvex,
  useReorderCategoriesConvex,
} from "@/lib/hooks/use-restaurants"
import { useCleanupEntityImages } from "@/lib/hooks/use-image-upload"
import { DeleteCategoryDialog } from "@/components/menu/categories/delete-category-dialog"
import { CategoryFullscreenForm } from "@/components/menu/categories/category-fullscreen-form"

export type FormType = "category" | null
import { CategoriesTable } from "@/components/menu/categories-table"
import { CategoryFormData } from "@/components/menu/types"
import { toast } from "sonner"
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragEndEvent } from "@dnd-kit/core"
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable"
import { useTranslations } from 'next-intl'
import { Doc, Id } from "@/convex/_generated/dataModel"

// Type for category with nested items, translations, and subcategories
type CategoryWithItems = Doc<"categories"> & {
  items?: Doc<"items">[];
  translations?: Doc<"categories_translations">[];
  subcategories?: CategoryWithItems[];
};

function CategoriesPageContent() {
  const t = useTranslations()
  const searchParams = useSearchParams()
  const [searchQuery, setSearchQuery] = useState("")
  const [isReordering, setIsReordering] = useState(false)

  // Form state
  const [formType, setFormType] = useState<FormType>(null)
  const [editingCategory, setEditingCategory] = useState<CategoryWithItems | null>(null)
  const [parentCategoryForCreate, setParentCategoryForCreate] = useState<string | undefined>(undefined)
  const [isCreating, setIsCreating] = useState(false)
  const [categoryToEmpty, setCategoryToEmpty] = useState<CategoryWithItems | null>(null)

  // Open modal from URL parameter (from onboarding flow)
  useEffect(() => {
    const action = searchParams.get('action')
    if (action === 'create' || action === 'new') {
      setFormType("category")
      setEditingCategory(null)
    }
  }, [searchParams])

  const { selectedRestaurant } = useRestaurantStore()

  // Convex mutation for storage cleanup
  const cleanupEntityImages = useCleanupEntityImages()

  // Fetch categories and items using Convex
  const {
    categories: completeCategories,
    isLoading: isLoadingComplete,
    error: completeError
  } = useCategoriesAndItemsConvex(selectedRestaurant?._id || "")

  // Convex mutation hooks
  const createCategoryMutation = useCreateCategoryConvex()
  const updateCategoryMutation = useUpdateCategoryConvex()
  const deleteCategoryMutation = useDeleteCategoryConvex()
  const reorderCategoriesMutation = useReorderCategoriesConvex()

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

  // Filter categories by search (includes subcategories)
  const filteredCategories = categories.filter((category: CategoryWithItems) => {
    const matchesSearch = category.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      category.description?.toLowerCase().includes(searchQuery.toLowerCase())
    // Also include parent if any subcategory matches
    const subMatches = category.subcategories?.some(
      (sub: CategoryWithItems) =>
        sub.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        sub.description?.toLowerCase().includes(searchQuery.toLowerCase())
    )
    return matchesSearch || subMatches
  })

  const error = completeError

  // Show error state if there's an error
  if (error) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <p className="text-red-600 dark:text-red-400 mb-2">{t('menu.categories.errorLoading')}</p>
          <p className="text-gray-600 dark:text-muted-foreground text-sm">{t('menu.categories.errorUnexpected')}</p>
        </div>
      </div>
    )
  }

  // Form handlers
  const handleCreateCategory = async (data: CategoryFormData) => {
    if (!selectedRestaurant?._id) return

    setIsCreating(true)
    try {
      const createdCategory = await createCategoryMutation.mutateAsync({
        restaurantId: selectedRestaurant._id as Id<"restaurants">,
        name: data.name,
        description: data.description,
        imageUrl: data.imageUrl,
        sortOrder: data.sortOrder,
        // Pass preparationZoneId to the backend (new field)
        preparationZoneId: data.preparationZoneId as Id<"preparation_zones"> | undefined,
        parentCategoryId: data.parentCategoryId as Id<"categories"> | undefined,
        isActive: data.isActive,
      })

      return createdCategory
    } finally {
      setIsCreating(false)
    }
  }

  const handleUpdateCategory = async (id: string, data: CategoryFormData) => {
    await updateCategoryMutation.mutateAsync({
      restaurantId: selectedRestaurant?._id as Id<"restaurants">,
      id: id as Id<"categories">,
      name: data.name,
      description: data.description,
      imageUrl: data.imageUrl,
      sortOrder: data.sortOrder,
      // Pass preparationZoneId to the backend (new field)
      // Pass null to clear the zone if none selected
      preparationZoneId: data.preparationZoneId
        ? (data.preparationZoneId as Id<"preparation_zones">)
        : null,
      parentCategoryId: data.parentCategoryId
        ? (data.parentCategoryId as Id<"categories">)
        : null,
      isActive: data.isActive,
    })
  }

  const handleDeleteCategory = async (categoryId: string) => {
    if (!categoryId) return

    // Search in both top-level and subcategories
    let category: CategoryWithItems | undefined = categories.find((c: CategoryWithItems) => c._id === categoryId)
    if (!category) {
      // Check subcategories
      for (const cat of categories) {
        category = cat.subcategories?.find((sub: CategoryWithItems) => sub._id === categoryId)
        if (category) break
      }
    }
    if (!category) return

    // Check if category has subcategories
    if (category.subcategories && category.subcategories.length > 0) {
      toast.error(t('menu.categories.cannotDeleteHasSubcategories', { name: category.name }))
      return
    }

    // Products never get orphaned: ask where they go
    if (category.items && category.items.length > 0) {
      setCategoryToEmpty(category)
      return
    }

    await deleteCategory(category)
  }

  const deleteCategory = async (category: CategoryWithItems, moveItemsToCategoryId?: string) => {
    try {
      await deleteCategoryMutation.mutateAsync({
        restaurantId: selectedRestaurant?._id as Id<"restaurants">,
        id: category._id,
        moveItemsToCategoryId: moveItemsToCategoryId as Id<"categories"> | undefined,
      })
      setCategoryToEmpty(null)

      if (category.image_url) {
        try {
          await cleanupEntityImages.mutateAsync({
            imageUrls: [category.image_url],
            bucket: 'menu-images'
          })
        } catch (error) {
          console.warn('Failed to delete category image:', error)
        }
      }

      toast.success(t('menu.success.categoryDeleted'))
    } catch (error) {
      console.error('Failed to delete category:', error)
      toast.error(t('menu.errors.deleteFailed'))
    }
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event

    if (over && active.id !== over.id) {
      // Check if we're reordering top-level or subcategories
      const isTopLevel = filteredCategories.some((cat) => cat._id === active.id)

      if (isTopLevel) {
        const oldIndex = filteredCategories.findIndex((cat) => cat._id === active.id)
        const newIndex = filteredCategories.findIndex((cat) => cat._id === over.id)

        const reorderedCategories = arrayMove(filteredCategories, oldIndex, newIndex)
        const orderedCategoryIds = reorderedCategories.map((cat) => cat._id)

        if (selectedRestaurant?._id) {
          reorderCategoriesMutation.mutate({
            restaurantId: selectedRestaurant._id as Id<"restaurants">,
            orderedCategoryIds: orderedCategoryIds as Id<"categories">[],
          })
        }
      } else {
        // Find the parent and reorder subcategories within it
        for (const parent of filteredCategories) {
          const subs = parent.subcategories || []
          const oldIndex = subs.findIndex((sub) => sub._id === active.id)
          if (oldIndex === -1) continue
          const newIndex = subs.findIndex((sub) => sub._id === over.id)
          if (newIndex === -1) continue

          const reorderedSubs = arrayMove(subs, oldIndex, newIndex)
          const orderedSubIds = reorderedSubs.map((sub) => sub._id)

          if (selectedRestaurant?._id) {
            reorderCategoriesMutation.mutate({
              restaurantId: selectedRestaurant._id as Id<"restaurants">,
              orderedCategoryIds: orderedSubIds as Id<"categories">[],
              parentCategoryId: parent._id as Id<"categories">,
            })
          }
          break
        }
      }
    }
  }

  return (
    <div className="container mx-auto py-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">{t('menu.categories.title')}</h1>
          <p className="text-gray-600 dark:text-muted-foreground">{t('menu.categories.description')}</p>
        </div>
        <Button
          onClick={() => {
            setFormType("category")
            setEditingCategory(null)
            setParentCategoryForCreate(undefined)
          }}
          size="md"
          className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 flex items-center gap-2 text-white"
        >
          <Plus className="h-4 w-4" />
          {t('menu.categories.add')}
        </Button>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row gap-4">
        <div className="flex-1">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 dark:text-muted-foreground" />
            <Input
              placeholder={t('menu.categories.search')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>

        <div className="flex gap-2">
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
        </div>
      </div>

      {/* Categories Display */}
      {isLoadingComplete ? (
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
            <p className="text-gray-600 dark:text-muted-foreground">{t('menu.categories.loading')}</p>
          </div>
        </div>
      ) : filteredCategories.length === 0 ? (
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="text-center">
            <p className="text-gray-600 dark:text-muted-foreground mb-2">{t('menu.categories.noCategories')}</p>
            <p className="text-gray-500 dark:text-muted-foreground text-sm">{t('menu.categories.createFirst')}</p>
            {!searchQuery && (
              <Button
                className="mt-5"
                onClick={() => {
                  setEditingCategory(null)
                  setFormType("category")
                }}
              >
                <Plus className="mr-2 h-4 w-4" />
                {t('menu.categories.add')}
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-[var(--color-card)] rounded-lg border border-gray-200 dark:border-[var(--color-border)] shadow-sm">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <CategoriesTable
              categories={filteredCategories}
              isReordering={isReordering}
              onEditCategory={(category) => {
                setEditingCategory(category)
                setParentCategoryForCreate(undefined)
                setFormType("category")
              }}
              onDeleteCategory={handleDeleteCategory}
              onAddSubcategory={(parentId) => {
                setEditingCategory(null)
                setParentCategoryForCreate(parentId)
                setFormType("category")
              }}
            />
          </DndContext>
        </div>
      )}

      {categoryToEmpty && (
        <DeleteCategoryDialog
          name={categoryToEmpty.name}
          itemCount={categoryToEmpty.items?.length ?? 0}
          destinations={categories
            .flatMap((category: CategoryWithItems) => [category, ...(category.subcategories ?? [])])
            .filter((category: CategoryWithItems) => category._id !== categoryToEmpty._id)
            .map((category: CategoryWithItems) => ({ id: category._id, name: category.name }))}
          onCancel={() => setCategoryToEmpty(null)}
          onConfirm={(destinationId) => deleteCategory(categoryToEmpty, destinationId)}
        />
      )}

      {/* Forms */}
      {formType === "category" && (
        <CategoryFullscreenForm
          onClose={() => {
            setFormType(null)
            setEditingCategory(null)
            setParentCategoryForCreate(undefined)
          }}
          editingCategory={editingCategory}
          parentCategoryId={parentCategoryForCreate}
          topLevelCategories={categories}
          onCreateCategory={handleCreateCategory}
          onUpdateCategory={handleUpdateCategory}
          isCreatingCategory={isCreating}
        />
      )}
    </div>
  )
}

export default function CategoriesPage() {
  return <CategoriesPageContent />
}

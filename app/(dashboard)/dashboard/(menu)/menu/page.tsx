"use client"

import { useState, useEffect, useMemo } from "react"
import { useSearchParams } from "next/navigation"
import { Search, Plus, ArrowUpDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import {
  useCategoriesAndItemsConvex,
  useStructuredMenusConvex,
  useCreateStructuredMenuConvex,
  useUpdateStructuredMenuConvex,
  useDeleteStructuredMenuConvex,
  useDuplicateStructuredMenuWithCoursesConvex,
} from "@/lib/hooks/use-restaurants"
import { MenuFullscreenForm } from "@/components/menu/menus/menu-fullscreen-form"

export type FormType = "menu" | null
import { StructuredMenus } from "@/components/menu/structured-menus"
import { StructuredMenuEditor } from "@/components/menu/structured-menu-editor"
import { StructuredMenuFormData } from "@/components/menu/types"
import { toast } from "sonner"
import { useCleanupEntityImages } from "@/lib/hooks/use-image-upload"
import { useTranslations } from 'next-intl'
import { Doc, Id } from "@/convex/_generated/dataModel"

// Types using Convex document structure
type MenuItem = Doc<"items"> & {
  categoryName?: string;
  categoryId?: Id<"categories">;
};

type StructuredMenu = Doc<"structured_menus"> & {
  courses?: (Doc<"menu_courses"> & {
    items?: Doc<"items">[];
  })[];
  translations?: Doc<"structured_menus_translations">[];
};

function MenuPageContent() {
  const t = useTranslations()
  const searchParams = useSearchParams()
  const [searchQuery, setSearchQuery] = useState("")
  const [isReordering, setIsReordering] = useState(false)

  // Form state
  const [formType, setFormType] = useState<FormType>(null)
  // Store only the ID to derive editingMenu from reactive query data
  const [editingMenuId, setEditingMenuId] = useState<string | null>(null)

  const { selectedRestaurant } = useRestaurantStore()

  // Loading state
  const [isCreating, setIsCreating] = useState(false)

  // Open modal from URL parameter (from onboarding flow)
  useEffect(() => {
    const action = searchParams.get('action')
    if (action === 'create-menu') {
      setFormType("menu")
      setEditingMenuId(null)
    }
  }, [searchParams])

  // Convex mutation for storage cleanup
  const cleanupEntityImages = useCleanupEntityImages()

  // Fetch structured menus using Convex
  const {
    structuredMenus: structuredMenusData,
    isLoading: isLoadingMenus,
    error: menusError
  } = useStructuredMenusConvex(selectedRestaurant?._id || "")

  // Fetch categories and items (needed for menu editor) using Convex
  const {
    categories,
    isLoading: isLoadingCategories,
  } = useCategoriesAndItemsConvex(selectedRestaurant?._id || "")

  // Convex mutation hooks
  const createStructuredMenuMutation = useCreateStructuredMenuConvex()
  const updateStructuredMenuMutation = useUpdateStructuredMenuConvex()
  const deleteStructuredMenuMutation = useDeleteStructuredMenuConvex()
  const duplicateStructuredMenuWithCoursesMutation = useDuplicateStructuredMenuWithCoursesConvex()

  const menus = useMemo(() => structuredMenusData || [], [structuredMenusData])

  // Derive editingMenu from reactive query data (instead of storing a stale snapshot)
  // This ensures the StructuredMenuEditor receives updated data when Convex queries refresh
  const editingMenu = useMemo(() => {
    if (!editingMenuId) return null
    return menus.find((m: StructuredMenu) => m._id === editingMenuId) || null
  }, [editingMenuId, menus])

  if (!selectedRestaurant?._id) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <p className="text-gray-600 dark:text-muted-foreground">{t('menu.noRestaurant')}</p>
        </div>
      </div>
    )
  }

  // Flatten all items from categories for menu editor
  const allItems: MenuItem[] = (categories || []).flatMap((category: Doc<"categories"> & { items?: Doc<"items">[] }) =>
    category.items?.map((item: Doc<"items">) => ({
      ...item,
      categoryName: category.name,
      categoryId: category._id
    })) || []
  )

  // Filter menus by search
  const filteredMenus = menus.filter((menu: StructuredMenu) =>
    menu.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    menu.description?.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const isLoadingComplete = isLoadingMenus || isLoadingCategories
  const error = menusError

  // Show error state if there's an error
  if (error) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <p className="text-red-600 dark:text-red-400 mb-2">{t('menu.errors.loadFailed')}</p>
          <p className="text-gray-600 dark:text-muted-foreground text-sm">{t('common.errors.generic')}</p>
        </div>
      </div>
    )
  }

  // Form handlers
  const handleCreateMenu = async (data: StructuredMenuFormData) => {
    if (!selectedRestaurant?._id) return

    setIsCreating(true)
    try {
      const createdMenu = await createStructuredMenuMutation.mutateAsync({
        restaurantId: selectedRestaurant._id as Id<"restaurants">,
        name: data.name,
        description: data.description,
        price: data.price,
        imageUrl: data.imageUrl,
        kind: data.kind,
        isActive: data.isActive,
      })

      return createdMenu
    } finally {
      setIsCreating(false)
    }
  }

  const handleUpdateMenu = async (id: string, data: StructuredMenuFormData) => {
    await updateStructuredMenuMutation.mutateAsync({
      restaurantId: selectedRestaurant?._id as Id<"restaurants">,
      id: id as Id<"structured_menus">,
      name: data.name,
      description: data.description,
      price: data.price,
      kind: data.kind,
      isActive: data.isActive,
    })
  }

  const handleDeleteMenu = async (menu: StructuredMenu) => {
    if (!menu._id) return

    try {
      await deleteStructuredMenuMutation.mutateAsync({
        restaurantId: selectedRestaurant?._id as Id<"restaurants">,
        id: menu._id as Id<"structured_menus">
      })

      if (menu.image_url) {
        try {
          await cleanupEntityImages.mutateAsync({
            imageUrls: [menu.image_url],
            bucket: 'menu-images'
          })
        } catch (error) {
          console.warn('Failed to delete menu image:', error)
        }
      }

      toast.success(t('menu.success.menuDeleted'))
    } catch (error) {
      console.error('Failed to delete menu:', error)
      toast.error(t('menu.errors.deleteFailed'))
    }
  }

  const handleDuplicateMenu = async (menu: StructuredMenu) => {
    if (!selectedRestaurant?._id || !menu._id) return

    try {
      await duplicateStructuredMenuWithCoursesMutation.mutateAsync({
        menuId: menu._id as Id<"structured_menus">,
        restaurantId: selectedRestaurant._id as Id<"restaurants">,
        newName: `${menu.name}${t('menu.structuredMenus.copySuffix')}`,
      })

      toast.success(t('menu.success.menuDuplicated'))
    } catch (error) {
      console.error('Failed to duplicate structured menu:', error)
      toast.error(t('menu.errors.duplicateFailed'))
    }
  }

  const openMenuForm = (menu?: StructuredMenu) => {
    setEditingMenuId(menu?._id || null)
    setFormType("menu")
  }

  const openMenuEditor = (menu: StructuredMenu) => {
    setEditingMenuId(menu._id)
    setFormType(null) // Close any open forms
  }

  return (
    <div className="container mx-auto py-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">{t('menu.structuredMenus.title')}</h1>
          <p className="text-gray-600 dark:text-muted-foreground">{t('menu.structuredMenus.description')}</p>
        </div>
        <Button
          onClick={() => openMenuForm()}
          size="md"
          className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 flex items-center gap-2 text-white"
        >
          <Plus className="h-4 w-4" />
          {t('menu.structuredMenus.add')}
        </Button>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row gap-4">
        <div className="flex-1">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 dark:text-muted-foreground" />
            <Input
              placeholder={t('menu.items.search')}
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
            {t('common.buttons.reorder')}
          </Button>
        </div>
      </div>

      {/* Menus Display */}
      {isLoadingComplete ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="rounded-2xl border-2 p-4 space-y-3">
              <div className="h-6 w-3/4 rounded bg-gray-200 animate-pulse" />
              <div className="h-4 w-1/2 rounded bg-gray-200 animate-pulse" />
              <div className="h-16 w-full rounded bg-gray-200 animate-pulse" />
              <div className="flex gap-2">
                <div className="flex-1 h-10 rounded-full bg-gray-200 animate-pulse" />
                <div className="h-10 w-10 rounded-full bg-gray-200 animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredMenus.length === 0 ? (
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="text-center">
            <p className="text-gray-600 dark:text-muted-foreground mb-2">{t('menu.structuredMenus.noMenus')}</p>
            <p className="text-gray-500 dark:text-muted-foreground text-sm">{t('common.empty.createFirst')}</p>
          </div>
        </div>
      ) : (
        <StructuredMenus
          menus={filteredMenus}
          restaurantId={selectedRestaurant._id}
          onEditMenu={openMenuForm}
          onEditMenuStructure={openMenuEditor}
          onCreateMenu={openMenuForm}
          onDeleteMenu={handleDeleteMenu}
          onDuplicateMenu={handleDuplicateMenu}
          isReordering={isReordering}
        />
      )}

      {/* Menu Editor (for managing courses/items) */}
      <StructuredMenuEditor
        menu={editingMenu}
        allItems={allItems}
        categories={categories || []}
        open={!!editingMenu && formType === null}
        onClose={() => setEditingMenuId(null)}
      />

      {/* Forms */}
      {formType === "menu" && (
        <MenuFullscreenForm
          onClose={() => {
            setFormType(null)
            setEditingMenuId(null)
          }}
          editingMenu={editingMenu}
          onCreateMenu={handleCreateMenu}
          onUpdateMenu={handleUpdateMenu}
          isCreatingMenu={isCreating}
        />
      )}
    </div>
  )
}

export default function MenuPage() {
  return <MenuPageContent />
}

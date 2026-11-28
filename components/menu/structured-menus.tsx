"use client"

import { useState, useEffect } from "react"
import { DndContext, DragEndEvent, PointerSensor, useSensor, useSensors } from "@dnd-kit/core"
import { SortableContext, rectSortingStrategy, arrayMove, useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import {
  Edit,
  Copy,
  Trash2,
  EyeOff,
  Plus,
  BookOpen,
  GripVertical,
} from "lucide-react"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { useReorderStructuredMenusConvex } from "@/lib/hooks/use-restaurants"
import { toast } from "sonner"
import { useTranslations } from 'next-intl'
import { TranslationCountBadge } from "./translations/translation-status-badge"
import { useRestaurantGeneralSettings } from "@/lib/hooks/use-restaurant-settings"
import { type LanguageCode, DEFAULT_LANGUAGE } from "@/lib/types/languages"
import { Doc, Id } from "@/convex/_generated/dataModel"
import { formatCurrency } from "@/lib/utils/currency"

type MenuCourse = Doc<"menu_courses"> & {
  menu_course_items?: Array<{ _id: string; item: Doc<"items"> }>
}
type StructuredMenu = Doc<"structured_menus"> & {
  menu_courses?: MenuCourse[]
  translations?: Doc<"structured_menus_translations">[]
}

interface StructuredMenusProps {
  menus: StructuredMenu[]
  restaurantId: string
  onEditMenu: (menu: StructuredMenu) => void
  onEditMenuStructure: (menu: StructuredMenu) => void
  onCreateMenu: () => void
  onDeleteMenu: (menu: StructuredMenu) => void
  onDuplicateMenu: (menu: StructuredMenu) => Promise<void>
  isReordering?: boolean
}

interface SortableMenuCardProps {
  menu: StructuredMenu
  onEditMenu: (menu: StructuredMenu) => void
  onEditMenuStructure: (menu: StructuredMenu) => void
  onDeleteMenu: (menu: StructuredMenu) => void
  onDuplicateMenu: (menu: StructuredMenu) => Promise<void>
  isOrderingMode: boolean
}

function SortableMenuCard({ menu, onEditMenu, onEditMenuStructure, onDeleteMenu, onDuplicateMenu, isOrderingMode }: SortableMenuCardProps) {
  const t = useTranslations()
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const { restaurant } = useRestaurantGeneralSettings()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: menu._id,
    disabled: !isOrderingMode
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  }

  // Calculate translation status
  const supportedLanguages = (restaurant?.supported_languages as LanguageCode[]) || [DEFAULT_LANGUAGE]
  const defaultLanguage = (restaurant?.default_language as LanguageCode) || DEFAULT_LANGUAGE
  const menuTranslations = menu.translations || []
  const otherLanguages = supportedLanguages.filter(lang => lang !== defaultLanguage)
  const completedTranslations = menuTranslations.filter((t: { language_code: string; name: string }) =>
    otherLanguages.includes(t.language_code as LanguageCode) && t.name
  ).length
  const totalTranslations = otherLanguages.length

  return (
    <div ref={setNodeRef} style={style} {...(isOrderingMode ? { ...attributes, ...listeners } : {})}>
      <Card className={`group overflow-hidden rounded-2xl transition-all duration-300 hover:shadow-2xl ${isOrderingMode ? "cursor-grab active:cursor-grabbing" : ""} ${!menu.is_active ? "opacity-60 bg-gray-50 dark:bg-[var(--color-muted)]" : ""} relative h-full flex flex-col`}>
        {!menu.is_active && (
          <div className="absolute top-0 left-0 right-0 bg-gray-200 dark:bg-[var(--color-muted)] text-gray-600 dark:text-muted-foreground text-xs font-medium py-1 px-3 text-center border-b dark:border-[var(--color-border)]">
            <EyeOff className="inline mr-1 h-3 w-3" />
            {t('menu.structuredMenus.inactive')}
          </div>
        )}
        <CardContent className={`p-6 pt-4 ${!menu.is_active ? "pt-8" : ""} flex-1 flex flex-col`}>
          {/* Header */}
          <div className="mb-4">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 flex-1 min-w-0">
                {isOrderingMode && (
                  <div className="p-1 text-gray-400 dark:text-muted-foreground">
                    <GripVertical className="h-4 w-4" />
                  </div>
                )}
                <h3 className={`font-bold text-xl ${menu.is_active ? "text-gray-900 dark:text-foreground" : "text-gray-600 dark:text-muted-foreground"}`}>{menu.name}</h3>
                {totalTranslations > 0 && (
                  <TranslationCountBadge
                    completedCount={completedTranslations}
                    totalCount={totalTranslations}
                  />
                )}
              </div>
              {!isOrderingMode && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-gray-400 dark:text-muted-foreground hover:text-gray-600 dark:hover:text-foreground hover:bg-gray-100 dark:hover:bg-[var(--color-muted)] flex-shrink-0"
                  onClick={(e) => {
                    e.stopPropagation()
                    onDuplicateMenu(menu)
                  }}
                >
                  <Copy className="h-4 w-4" />
                </Button>
              )}
            </div>
            {menu.description && (
              <p className={`text-sm line-clamp-2 leading-relaxed mb-3 ${menu.is_active ? "text-gray-600 dark:text-muted-foreground" : "text-gray-500 dark:text-muted-foreground"}`}>
                {menu.description}
              </p>
            )}
            {!isOrderingMode && (
              <div className="flex gap-2">
                <Button
                  variant="default"
                  size="default"
                  className="bg-tasteo-gray hover:opacity-90 dark:!bg-gray-50 dark:hover:!bg-white dark:hover:opacity-95 text-white dark:text-gray-900 rounded-full transition-all duration-300 flex-1 h-10 shadow-sm dark:shadow-lg dark:shadow-gray-900/40 font-medium"
                  onClick={(e) => {
                    e.stopPropagation()
                    onEditMenu(menu)
                  }}
                >
                  <Edit className="mr-2 h-4 w-4" />
                  {t('menu.structuredMenus.editButton')}
                </Button>
                <Button
                  variant="outline"
                  size="default"
                  className="rounded-full flex-1 h-10"
                  onClick={(e) => {
                    e.stopPropagation()
                    onEditMenuStructure(menu)
                  }}
                >
                  <BookOpen className="mr-2 h-4 w-4" />
                  {t('menu.structuredMenus.manageCourses')}
                </Button>
              </div>
            )}
          </div>
          
          {/* Price and Details */}
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="text-2xl font-bold text-gray-900 dark:text-foreground">
                {formatCurrency(menu.price)}
              </div>
              <div className="h-4 w-px bg-gray-300 dark:bg-[var(--color-border)]"></div>
              <span className="text-sm text-gray-600 dark:text-muted-foreground">
                {menu.kind === "fixed" ? t('menu.structuredMenus.fixedMenu') : t('menu.structuredMenus.selectionMenu')}
              </span>
            </div>
            {!menu.is_active && (
              <span className="flex items-center gap-1 text-xs text-gray-500 dark:text-muted-foreground">
                <EyeOff className="h-3 w-3" />
                {t('menu.structuredMenus.inactiveStatus')}
              </span>
            )}
          </div>

          {/* Courses preview */}
          {menu.menu_courses && menu.menu_courses.length > 0 && (
            <div className="space-y-3 flex-1">
              <h4 className="text-sm font-medium text-gray-700 dark:text-foreground flex items-center gap-2">
                <BookOpen className="h-4 w-4" />
                {t('menu.structuredMenus.coursesIncluded')}
              </h4>
              <div className="space-y-2">
                {menu.menu_courses
                  .sort((a: MenuCourse, b: MenuCourse) => (a.course_order ?? 0) - (b.course_order ?? 0))
                  .slice(0, 3)
                  .map((course: MenuCourse) => (
                  <div key={course._id} className="bg-gray-50 dark:bg-[var(--color-muted)] rounded-lg p-3 border border-gray-200 dark:border-[var(--color-border)]">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-medium text-sm text-gray-900 dark:text-foreground">{course.name}</span>
                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 dark:bg-[var(--color-card)] text-gray-600 dark:text-muted-foreground">
                        {course.menu_course_items?.length || 0} {t('menu.categories.products')}
                      </span>
                    </div>
                    {course.description && (
                      <p className="text-xs text-gray-500 dark:text-muted-foreground line-clamp-1">{course.description}</p>
                    )}
                  </div>
                ))}
                {menu.menu_courses.length > 3 && (
                  <div className="text-center">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 dark:bg-[var(--color-card)] text-gray-600 dark:text-muted-foreground">
                      +{menu.menu_courses.length - 3} {t('menu.structuredMenus.moreCourses')}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Bottom Action Button */}
          {!isOrderingMode && (
            <div className="flex justify-end items-center mt-4 pt-4 border-t border-gray-200 dark:border-[var(--color-border)]">
              <Button
                variant="ghost"
                size="sm"
                className="text-gray-400 dark:text-muted-foreground hover:text-gray-600 dark:hover:text-foreground hover:bg-gray-100 dark:hover:bg-[var(--color-muted)]"
                onClick={(e) => {
                  e.stopPropagation()
                  setShowDeleteDialog(true)
                }}
              >
                <Trash2 className="mr-2 h-4 w-4" />
                {t('menu.actions.delete')}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={showDeleteDialog}
        onOpenChange={setShowDeleteDialog}
        title={t('menu.structuredMenus.deleteConfirmTitle')}
        description={t('menu.structuredMenus.deleteConfirmDescription', { name: menu.name })}
        onConfirm={() => onDeleteMenu(menu)}
        confirmText={t('menu.actions.delete')}
        cancelText={t('menu.actions.cancel')}
        variant="destructive"
      />
    </div>
  )
}

export function StructuredMenus({ menus, restaurantId, onEditMenu, onEditMenuStructure, onCreateMenu, onDeleteMenu, onDuplicateMenu, isReordering: externalIsReordering }: StructuredMenusProps) {
  const t = useTranslations()
  const [internalIsOrderingMode, setInternalIsOrderingMode] = useState(false)

  // Use external prop if provided, otherwise use internal state
  const isOrderingMode = externalIsReordering !== undefined ? externalIsReordering : internalIsOrderingMode
  const [localMenus, setLocalMenus] = useState<StructuredMenu[]>([])
  const [searchQuery] = useState("")
  const reorderStructuredMenus = useReorderStructuredMenusConvex()

  // Update local menus when props change
  useEffect(() => {
    const sorted = [...menus].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    setLocalMenus(sorted)
  }, [menus])

  // Filter menus based on search query
  const filteredMenus = localMenus.filter((menu: StructuredMenu) => {
    const matchesSearch = menu.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         menu.description?.toLowerCase().includes(searchQuery.toLowerCase())
    return matchesSearch
  })

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  )

  const onDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    
    const oldIndex = localMenus.findIndex((menu) => menu._id === active.id)
    const newIndex = localMenus.findIndex((menu) => menu._id === over.id)

    if (oldIndex === -1 || newIndex === -1) return

    const newOrder = arrayMove(localMenus, oldIndex, newIndex)
    setLocalMenus(newOrder)

    try {
      await reorderStructuredMenus.mutateAsync({
        restaurantId: restaurantId as Id<"restaurants">,
        orderedMenuIds: newOrder.map(menu => menu._id),
      })
      toast.success(t('menu.structuredMenus.reorderSuccess'))
    } catch (error) {
      console.error('Failed to reorder menus:', error)
      toast.error(t('menu.structuredMenus.reorderError'))
      // Revert to original order on error
      const sorted = [...menus].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      setLocalMenus(sorted)
    }
  }

  if (menus.length === 0) {
    return (
      <Card>
        <CardContent className="text-center py-12">
          <div className="flex flex-col items-center space-y-4">
            <div className="p-4 bg-gray-100 dark:bg-[var(--color-muted)] rounded-full">
              <BookOpen className="h-8 w-8 text-gray-600 dark:text-muted-foreground" />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-semibold text-gray-900 dark:text-foreground">{t('menu.structuredMenus.emptyTitle')}</h3>
              <p className="text-gray-600 dark:text-muted-foreground max-w-md">
                {t('menu.structuredMenus.emptyDescription')}
              </p>
            </div>
            <Button onClick={onCreateMenu} className="mt-4">
              <Plus className="mr-2 h-4 w-4" />
              {t('menu.structuredMenus.createFirst')}
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        {/* Active Ordering Mode Helper */}
        {isOrderingMode && externalIsReordering !== undefined && (
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-600 dark:text-muted-foreground">
                {t('menu.structuredMenus.reorderHelper')}
              </span>
            </div>
          </div>
        )}
        
        {/* Internal button only shown when external prop is not provided */}
        {externalIsReordering === undefined && (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Button
                size="default"
                variant={isOrderingMode ? "default" : "outline"}
                onClick={() => setInternalIsOrderingMode(!internalIsOrderingMode)}
                className={`px-6 py-2 ${isOrderingMode ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25" : ""}`}
              >
                {isOrderingMode ? t('menu.structuredMenus.confirmOrder') : t('menu.structuredMenus.reorder')}
              </Button>
            </div>
          </div>
        )}
        
        {/* Active Ordering Mode Helper for internal state */}
        {isOrderingMode && externalIsReordering === undefined && (
          <div className="pt-4">
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-600 dark:text-muted-foreground">
                {t('menu.structuredMenus.reorderHelper')}
              </span>
            </div>
          </div>
        )}
      </CardHeader>
      
      <CardContent>
        <DndContext sensors={sensors} onDragEnd={onDragEnd}>
          <SortableContext items={localMenus.map(menu => menu._id)} strategy={rectSortingStrategy}>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {filteredMenus.map((menu: StructuredMenu) => (
                <SortableMenuCard
                  key={menu._id}
                  menu={menu} 
                  onEditMenu={onEditMenu}
                  onEditMenuStructure={onEditMenuStructure}
                  onDeleteMenu={onDeleteMenu}
                  onDuplicateMenu={onDuplicateMenu}
                  isOrderingMode={isOrderingMode}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      </CardContent>
    </Card>
  )
}

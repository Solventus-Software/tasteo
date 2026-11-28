"use client"
import { formatCurrency } from "@/lib/utils/currency"
import { msg } from "@/lib/i18n/msg"
import { useEffect, useMemo, useState } from "react"
import { DndContext, DragEndEvent, PointerSensor, useSensor, useSensors } from "@dnd-kit/core"
import { SortableContext, verticalListSortingStrategy, arrayMove, useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Badge } from "@/components/ui/badge"
import {
  Plus,
  GripVertical,
  Trash2,
  X,
  Search,
  ChevronDown,
  ChevronRight,
  Utensils,
  Save,
  RotateCcw,
  BookOpen,
  Languages
} from "lucide-react"
import { Doc, Id } from "@/convex/_generated/dataModel"
type MenuItem = Doc<"items"> & {
  option_groups?: (Doc<"item_option_groups"> & {
    options?: Doc<"item_options">[];
  })[];
};
type Category = Doc<"categories">;
type MenuCourseItem = {
  id: string; // Can be temp ID or real ID (mapped from _id)
  _id?: Id<"menu_course_items">;
  item: MenuItem;
  sort_order?: number;
};
type MenuCourse = {
  id: string; // Can be temp ID or real ID (mapped from _id)
  _id?: Id<"menu_courses">;
  name: string;
  description?: string | null;
  course_type: string;
  course_order?: number;
  is_required?: boolean;
  min_selections?: number;
  max_selections?: number;
  menu_course_items?: MenuCourseItem[];
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type StructuredMenuInput = Doc<"structured_menus"> & {
  menu_courses?: (Doc<"menu_courses"> & {
    menu_course_items?: (Doc<"menu_course_items"> & {
      item: MenuItem;
    })[];
  })[];
};
import {
  useCreateMenuCourseConvex,
  useDeleteMenuCourseConvex,
  useUpdateMenuCourseConvex,
  useAddItemToCourseConvex,
  useRemoveItemFromCourseConvex,
  useReorderMenuCoursesConvex,
  useReorderCourseItemsConvex,
} from "@/lib/hooks/use-restaurants"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { TranslationTabs, type TranslationData } from "./translations/translation-tabs"
import { useMenuCourseWithTranslations, useBatchUpdateMenuCourseTranslations } from "@/lib/hooks/use-menu-course-translations"
import { useRestaurantGeneralSettings } from "@/lib/hooks/use-restaurant-settings"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { type LanguageCode, DEFAULT_LANGUAGE } from "@/lib/types/languages"
import { useCallback } from "react"
import { toast } from "sonner"
import { useTranslations } from 'next-intl'
interface StructuredMenuEditorProps {
  menu: StructuredMenuInput | null // Accept Convex data format as input
  allItems: MenuItem[]
  categories: Category[]
  open: boolean
  onClose: () => void
}
interface CourseChange {
  type: 'field_update' | 'item_add' | 'item_remove' | 'item_reorder' | 'course_reorder'
  courseId: string
  field?: string
  value?: string | number | boolean
  itemId?: string
  newOrder?: string[]
  sortOrder?: number
}
interface PendingChanges {
  courseChanges: CourseChange[]
  courseOrder: string[]
}
interface ItemSelectorProps {
  availableItems: MenuItem[]
  categories: Category[]
  onSelectItem: (itemId: string) => void
  onClose: () => void
}
function ItemSelector({ availableItems, categories, onSelectItem, onClose }: ItemSelectorProps) {
  const t = useTranslations()
  const [searchQuery, setSearchQuery] = useState("")
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set())
  const itemsByCategory = useMemo(() => {
    const grouped: Record<string, MenuItem[]> = {}
    categories.forEach(category => {
      grouped[category._id] = []
    })
    availableItems.forEach(item => {
      if (item.category_id && grouped[item.category_id]) {
        grouped[item.category_id].push(item)
      }
    })
    return grouped
  }, [availableItems, categories])
  const filteredItemsByCategory = useMemo(() => {
    if (!searchQuery.trim()) return itemsByCategory
    const filtered: Record<string, MenuItem[]> = {}
    Object.entries(itemsByCategory).forEach(([categoryId, items]) => {
      const filteredItems = items.filter(item =>
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.description?.toLowerCase().includes(searchQuery.toLowerCase())
      )
      if (filteredItems.length > 0) {
        filtered[categoryId] = filteredItems
      }
    })
    return filtered
  }, [itemsByCategory, searchQuery])
  const toggleCategory = (categoryId: string) => {
    const newExpanded = new Set(expandedCategories)
    if (newExpanded.has(categoryId)) {
      newExpanded.delete(categoryId)
    } else {
      newExpanded.add(categoryId)
    }
    setExpandedCategories(newExpanded)
  }
  const handleItemSelect = (itemId: string) => {
    onSelectItem(itemId)
    onClose()
  }
  return (
    <div className="fixed inset-0 z-60 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[var(--color-card)] rounded-lg shadow-xl w-full max-w-2xl max-h-[80vh] flex flex-col border border-gray-200 dark:border-[var(--color-border)]">
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-[var(--color-border)]">
          <h3 className="text-lg font-semibold dark:text-foreground">{t('menu.structuredMenus.editor.selectProduct')}</h3>
          <Button variant="ghost" size="sm" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="p-4 border-b border-gray-200 dark:border-[var(--color-border)]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400 dark:text-muted-foreground" />
            <Input
              placeholder={t('menu.structuredMenus.editor.searchProducts')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          {Object.keys(filteredItemsByCategory).length === 0 ? (
            <div className="text-center py-8">
              <Utensils className="h-12 w-12 text-gray-400 dark:text-muted-foreground mx-auto mb-4" />
              <p className="text-gray-600 dark:text-muted-foreground">
                {searchQuery ? t('menu.structuredMenus.editor.noProductsFound') : t('menu.structuredMenus.editor.noProductsAvailable')}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {categories
                .filter(category => filteredItemsByCategory[category._id]?.length > 0)
                .map(category => {
                  const items = filteredItemsByCategory[category._id] || []
                  const isExpanded = searchQuery.trim() !== "" || expandedCategories.has(category._id)
                  return (
                    <div key={category._id} className="border border-gray-200 dark:border-[var(--color-border)] rounded-lg">
                      <button
                        onClick={() => toggleCategory(category._id)}
                        className="w-full flex items-center justify-between p-3 hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4 text-gray-500 dark:text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-gray-500 dark:text-muted-foreground" />
                          )}
                          <span className="font-medium text-gray-900 dark:text-foreground">{category.name}</span>
                          <Badge variant="secondary" className="text-xs">
                            {items.length} {t('menu.structuredMenus.editor.items')}
                          </Badge>
                        </div>
                      </button>
                      {isExpanded && (
                        <div className="border-t border-gray-200 dark:border-[var(--color-border)] bg-gray-50 dark:bg-[var(--color-muted)]">
                          {items.map(item => (
                            <button
                              key={item._id}
                              onClick={() => handleItemSelect(item._id)}
                              className="w-full flex items-center justify-between p-3 hover:bg-white dark:hover:bg-[var(--color-card)] transition-colors text-left"
                            >
                              <div className="flex-1">
                                <div className="flex items-center gap-2">
                                  <div className="font-medium text-gray-900 dark:text-foreground">{item.name}</div>
                                  {item.is_menu_only && (
                                    <Badge className="bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300 text-xs">
                                      <BookOpen className="h-3 w-3 mr-1" />
                                      {t('menu.structuredMenus.editor.menuOnly')}
                                    </Badge>
                                  )}
                                </div>
                                {item.description && (
                                  <div className="text-sm text-gray-600 dark:text-muted-foreground line-clamp-1">{item.description}</div>
                                )}
                              </div>
                              <Badge variant="outline" className="ml-2">
                                {formatCurrency(Number(item.price))}
                              </Badge>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
export function StructuredMenuEditor({ menu, allItems, categories, open, onClose }: StructuredMenuEditorProps) {
  const t = useTranslations()
  const [localCourses, setLocalCourses] = useState<MenuCourse[]>([])
  const [isOrderingMode, setIsOrderingMode] = useState(false)
  const [showItemSelector, setShowItemSelector] = useState<string | null>(null) // courseId or null
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null) // courseId being edited
  const [pendingChanges, setPendingChanges] = useState<PendingChanges>({
    courseChanges: [],
    courseOrder: []
  })
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [tempItemCounter, setTempItemCounter] = useState(0) // Counter for unique temporary IDs
  const [translationDialogOpen, setTranslationDialogOpen] = useState(false)
  const [selectedCourseForTranslation, setSelectedCourseForTranslation] = useState<string | null>(null)
  const { selectedRestaurant } = useRestaurantStore()
  const { restaurant } = useRestaurantGeneralSettings()
  const [courseTranslations, setCourseTranslations] = useState<TranslationData[]>([])
  const batchUpdateCourseTranslations = useBatchUpdateMenuCourseTranslations()
  const { translations: existingCourseTranslations } = useMenuCourseWithTranslations(
    selectedCourseForTranslation || "",
    selectedRestaurant?._id || "",
  )
  const supportedLanguages = (restaurant?.supported_languages as LanguageCode[]) || [DEFAULT_LANGUAGE]
  const defaultLanguage = (restaurant?.default_language as LanguageCode) || DEFAULT_LANGUAGE
  const createCourse = useCreateMenuCourseConvex()
  const updateCourse = useUpdateMenuCourseConvex()
  const deleteCourse = useDeleteMenuCourseConvex()
  const addItemToCourse = useAddItemToCourseConvex()
  const removeItemFromCourse = useRemoveItemFromCourseConvex()
  const reorderCourses = useReorderMenuCoursesConvex()
  const reorderCourseItems = useReorderCourseItemsConvex()
  const handleCourseTranslationChange = useCallback((languageCode: LanguageCode, field: "name" | "description", value: string) => {
    setCourseTranslations((prev) => {
      const existing = prev.find((t) => t.language_code === languageCode)
      if (existing) {
        return prev.map((t) =>
          t.language_code === languageCode ? { ...t, [field]: value } : t
        )
      } else {
        return [...prev, { language_code: languageCode, name: field === "name" ? value : "", description: field === "description" ? value : "" }]
      }
    })
  }, [])
  const handleCourseTranslationClear = useCallback((languageCode: LanguageCode) => {
    setCourseTranslations((prev) => prev.filter((t) => t.language_code !== languageCode))
  }, [])
  const openTranslationDialog = (courseId: string) => {
    setSelectedCourseForTranslation(courseId)
    setTranslationDialogOpen(true)
  }
  const closeTranslationDialog = () => {
    setTranslationDialogOpen(false)
    setSelectedCourseForTranslation(null)
    setCourseTranslations([])
  }
  const handleSaveCourseTranslations = async () => {
    if (!selectedCourseForTranslation) return
    const selectedCourse = localCourses.find(c => c.id === selectedCourseForTranslation)
    if (!selectedCourse) return
    const translationsToSave = courseTranslations.filter(
      (t) => t.language_code !== defaultLanguage && (t.name || t.description)
    )
    if (translationsToSave.length > 0) {
      try {
        await batchUpdateCourseTranslations.mutateAsync({
          restaurantId: selectedRestaurant?._id || "",
          menuCourseId: selectedCourseForTranslation,
          translations: translationsToSave.map((t) => ({
            languageCode: t.language_code,
            name: t.name,
            description: t.description,
          })),
        })
        toast.success(t('menu.structuredMenus.editor.translationsSaved'))
      } catch (translationError) {
        console.error('Error saving course translations:', translationError)
        toast.error(t('menu.structuredMenus.editor.translationsError'))
      }
    }
    closeTranslationDialog()
  }
  const courseTranslationsKey = useMemo(() => {
    if (!existingCourseTranslations?.length) return null;
    return JSON.stringify(existingCourseTranslations.map(t => ({
      language_code: t.language_code,
      name: t.name,
      description: t.description,
    })));
  }, [existingCourseTranslations]);
  useEffect(() => {
    if (translationDialogOpen && selectedCourseForTranslation && existingCourseTranslations && existingCourseTranslations.length > 0) {
      setCourseTranslations(
        existingCourseTranslations.map((t) => ({
          language_code: t.language_code as LanguageCode,
          name: t.name || "",
          description: t.description || "",
        }))
      )
    } else if (!translationDialogOpen) {
      setCourseTranslations([])
    }
  }, [translationDialogOpen, selectedCourseForTranslation, courseTranslationsKey, existingCourseTranslations])
  useEffect(() => {
    if (menu?.menu_courses) {
      const mappedCourses: MenuCourse[] = menu.menu_courses.map((course) => ({
        ...course,
        id: course._id, // Map Convex _id to local id
        menu_course_items: (course.menu_course_items || []).map((item) => ({
          ...item,
          id: item._id, // Map Convex _id to local id
        })),
      }))
      const sorted = [...mappedCourses].sort((a, b) => (a.course_order ?? 0) - (b.course_order ?? 0))
      setLocalCourses(sorted)
    } else {
      setLocalCourses([])
    }
    setPendingChanges({ courseChanges: [], courseOrder: [] })
    setHasUnsavedChanges(false)
    setTempItemCounter(0) // Reset counter
  }, [menu])
  useEffect(() => {
    if (editingCourseId) {
      const courseElement = document.getElementById(`course-${editingCourseId}`)
      if (courseElement) {
        courseElement.scrollIntoView({ 
          behavior: 'smooth', 
          block: 'center' 
        })
        const nameInput = courseElement.querySelector<HTMLInputElement>('input[data-course-name]')
        if (nameInput) {
          nameInput.focus()
        }
      }
    }
  }, [editingCourseId])
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  )
  const addPendingChange = (change: CourseChange) => {
    setPendingChanges(prev => ({
      ...prev,
      courseChanges: [...prev.courseChanges, change]
    }))
    setHasUnsavedChanges(true)
  }
  const generateTempId = () => {
    const newId = `temp-${Date.now()}-${tempItemCounter}`
    setTempItemCounter(prev => prev + 1)
    return newId
  }
  const handleAddCourse = () => {
    if (!menu) return
    const order = localCourses.length
    const newCourse: MenuCourse = {
      id: generateTempId(),
      name: "",
      description: "",
      course_type: "other",
      course_order: order,
      is_required: true,
      min_selections: 1,
      max_selections: 1,
      menu_course_items: []
    }
    setLocalCourses(prev => [...prev, newCourse])
    setEditingCourseId(newCourse.id)
  }
  const handleSaveCourse = async (courseId: string) => {
    const course = localCourses.find(c => c.id === courseId)
    if (!course || !menu) return
    if (!course.name.trim()) {
      return
    }
    try {
      const result = await createCourse.mutateAsync({
        restaurantId: menu.restaurant_id as Id<"restaurants">,
        structuredMenuId: menu._id,
        name: course.name,
        description: course.description || "",
        courseType: course.course_type,
        courseOrder: course.course_order ?? 0,
        isRequired: course.is_required ?? true,
        minSelections: course.min_selections || 1,
        maxSelections: course.max_selections || 1,
      })
      if (!result) {
        toast.error(msg("Error al crear el plato"))
        return
      }
      const updatedCourse = { ...course, _id: result._id }
      setLocalCourses(prev => prev.map(c => c.id === courseId ? updatedCourse : c))
      const localItems = course.menu_course_items || []
      const tempItems = localItems.filter(item => item.id.startsWith('temp-'))
      if (tempItems.length > 0) {
        for (let i = 0; i < tempItems.length; i++) {
          const item = tempItems[i]
          await addItemToCourse.mutateAsync({
            restaurantId: menu.restaurant_id as Id<"restaurants">,
            courseId: result._id,
            itemId: item.item._id,
            sortOrder: i
          })
        }
      }
      setEditingCourseId(null)
      toast.success(t('menu.structuredMenus.editor.courseSaved'))
    } catch (error) {
      console.error('Failed to save course:', error)
      toast.error(t('menu.structuredMenus.editor.courseSaveError'))
    }
  }
  const handleCancelCourse = (courseId: string) => {
    setLocalCourses(prev => prev.filter(c => c.id !== courseId))
    setEditingCourseId(null)
  }
  const handleDeleteCourse = async (course: MenuCourse) => {
    if (!menu) return
    if (course.id.startsWith('temp-')) {
      setLocalCourses(prev => prev.filter(c => c.id !== course.id))
      if (editingCourseId === course.id) {
        setEditingCourseId(null)
      }
      return
    }
    setLocalCourses(prev => prev.filter(c => c.id !== course.id))
    try {
      await deleteCourse.mutateAsync({
        restaurantId: menu.restaurant_id as Id<"restaurants">,
        id: course._id as Id<"menu_courses">
      })
      const remainingCourses = localCourses.filter(c => c.id !== course.id)
      const updatedCourses = remainingCourses.map((c, index) => ({
        ...c,
        course_order: index
      }))
      setLocalCourses(updatedCourses)
      const courseOrder = updatedCourses.map(c => c.id)
      setPendingChanges(prev => ({
        ...prev,
        courseOrder: courseOrder
      }))
      setHasUnsavedChanges(true)
    } catch {
      setLocalCourses(prev => [...prev, course].sort((a, b) => (a.course_order ?? 0) - (b.course_order ?? 0)))
    }
  }
  const handleUpdateCourseField = (courseId: string, field: keyof MenuCourse, value: string | number | boolean, shouldTrackChange: boolean = true) => {
    const course = localCourses.find(c => c.id === courseId)
    if (!course) return
    setLocalCourses(prev => prev.map(c => 
      c.id === courseId ? { ...c, [field]: value } : c
    ))
    if (!course.id.startsWith('temp-') && shouldTrackChange) {
      let apiField = field as string
      if (field === 'course_type') apiField = 'courseType'
      if (field === 'is_required') apiField = 'isRequired'
      if (field === 'course_order') apiField = 'courseOrder'
      if (field === 'min_selections') apiField = 'minSelections'
      if (field === 'max_selections') apiField = 'maxSelections'
      addPendingChange({
        type: 'field_update',
        courseId: course.id,
        field: apiField,
        value: value
      })
    }
  }
  const handleTextInputChange = (courseId: string, field: keyof MenuCourse, value: string) => {
    handleUpdateCourseField(courseId, field, value, false)
  }
  const handleTextInputBlur = (courseId: string, field: keyof MenuCourse, value: string) => {
    handleUpdateCourseField(courseId, field, value, true)
  }
  const availableItemsByCourseId = useMemo(() => {
    const map: Record<string, MenuItem[]> = {}
    for (const course of localCourses) {
      const usedIds = new Set((course.menu_course_items || []).map(ci => ci.item._id))
      map[course.id] = allItems.filter(i => i.item_type !== "wildcard" && !usedIds.has(i._id))
    }
    return map
  }, [localCourses, allItems])
  const onDragEndCourses = async (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = localCourses.findIndex(c => c.id === active.id)
    const newIndex = localCourses.findIndex(c => c.id === over.id)
    const newCourses = arrayMove(localCourses, oldIndex, newIndex)
    const updatedCourses = newCourses.map((course, index) => ({
      ...course,
      course_order: index
    }))
    setLocalCourses(updatedCourses)
    const courseOrder = updatedCourses.map(c => c.id)
    setPendingChanges(prev => ({
      ...prev,
      courseOrder: courseOrder
    }))
    setHasUnsavedChanges(true)
  }
  const onDragEndItems = async (course: MenuCourse, event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const items = course.menu_course_items || []
    const oldIndex = items.findIndex(ci => ci.id === active.id)
    const newIndex = items.findIndex(ci => ci.id === over.id)
    const newItems = arrayMove(items, oldIndex, newIndex)
    const updatedCourse = { ...course, menu_course_items: newItems }
    setLocalCourses(prev => prev.map(c => c.id === course.id ? updatedCourse : c))
    if (!course.id.startsWith('temp-')) {
      addPendingChange({
        type: 'item_reorder',
        courseId: course.id,
        newOrder: newItems.map(ci => ci.id)
      })
    }
  }
  const handleItemSelect = (courseId: string, itemId: string) => {
    const course = localCourses.find(c => c.id === courseId)
    const item = allItems.find(i => i._id === itemId)
    if (!course || !item) return
    const currentItemCount = course.menu_course_items?.length || 0
    const optimisticCourseItem: MenuCourseItem = {
      id: generateTempId(), // Use unique ID generator
      item: item,
      sort_order: currentItemCount
    }
    const updatedCourse = {
      ...course,
      menu_course_items: [...(course.menu_course_items || []), optimisticCourseItem]
    }
    setLocalCourses(prev => prev.map(c => c.id === courseId ? updatedCourse : c))
    setShowItemSelector(null)
    if (!course.id.startsWith('temp-')) {
      addPendingChange({
        type: 'item_add',
        courseId: course.id,
        itemId: itemId,
        sortOrder: currentItemCount // Track the sort order
      })
    }
  }
  const handleRemoveItem = (courseId: string, courseItemId: string) => {
    const course = localCourses.find(c => c.id === courseId)
    if (!course) return
    const courseItem = course.menu_course_items?.find(ci => ci.id === courseItemId)
    if (!courseItem) return
    const updatedCourse = {
      ...course,
      menu_course_items: course.menu_course_items?.filter(ci => ci.id !== courseItemId) || []
    }
    setLocalCourses(prev => prev.map(c => c.id === courseId ? updatedCourse : c))
    if (!course.id.startsWith('temp-') && !courseItemId.startsWith('temp-')) {
      addPendingChange({
        type: 'item_remove',
        courseId: course.id,
        itemId: courseItemId
      })
    }
  }
  const handleSaveAllChanges = async () => {
    if (!hasUnsavedChanges || !menu) return
    try {
      const fieldUpdates = pendingChanges.courseChanges.filter(change => change.type === 'field_update')
      const itemAdds = pendingChanges.courseChanges.filter(change => change.type === 'item_add')
      const itemRemoves = pendingChanges.courseChanges.filter(change => change.type === 'item_remove')
      const itemReorders = pendingChanges.courseChanges.filter(change => change.type === 'item_reorder')
      for (const change of fieldUpdates) {
        if (change.field && change.value !== undefined) {
          await updateCourse.mutateAsync({
            restaurantId: menu.restaurant_id as Id<"restaurants">,
            id: change.courseId as Id<"menu_courses">,
            [change.field]: change.value
          })
        }
      }
      for (const change of itemAdds) {
        if (change.itemId) {
          await addItemToCourse.mutateAsync({
            restaurantId: menu.restaurant_id as Id<"restaurants">,
            courseId: change.courseId as Id<"menu_courses">,
            itemId: change.itemId as Id<"items">,
            sortOrder: change.sortOrder || 0 // Use tracked sort order
          })
        }
      }
      for (const change of itemRemoves) {
        if (change.itemId) {
          await removeItemFromCourse.mutateAsync({
            restaurantId: menu.restaurant_id as Id<"restaurants">,
            courseItemId: change.itemId as Id<"menu_course_items">
          })
        }
      }
      for (const change of itemReorders) {
        if (change.newOrder) {
          await reorderCourseItems.mutateAsync({
            restaurantId: menu.restaurant_id as Id<"restaurants">,
            courseId: change.courseId as Id<"menu_courses">,
            orderedCourseItemIds: change.newOrder as Id<"menu_course_items">[]
          })
        }
      }
      if (pendingChanges.courseOrder.length > 0) {
        await reorderCourses.mutateAsync({
          restaurantId: menu.restaurant_id as Id<"restaurants">,
          structuredMenuId: menu._id,
          orderedCourseIds: pendingChanges.courseOrder as Id<"menu_courses">[]
        })
      }
      setPendingChanges({ courseChanges: [], courseOrder: [] })
      setHasUnsavedChanges(false)
    } catch (error) {
      console.error('Failed to save changes:', error)
    }
  }
  const handleDiscardChanges = () => {
    if (menu?.menu_courses) {
      const mappedCourses: MenuCourse[] = menu.menu_courses.map((course) => ({
        ...course,
        id: course._id, // Map Convex _id to local id
        menu_course_items: (course.menu_course_items || []).map((item) => ({
          ...item,
          id: item._id, // Map Convex _id to local id
        })),
      }))
      const sorted = [...mappedCourses].sort((a, b) => (a.course_order ?? 0) - (b.course_order ?? 0))
      setLocalCourses(sorted)
    }
    setPendingChanges({ courseChanges: [], courseOrder: [] })
    setHasUnsavedChanges(false)
  }
  if (!menu) return null
  return (
    <div className={`fixed inset-0 z-50 bg-white dark:bg-[var(--color-background)] ${open ? 'block' : 'hidden'}`}>
      <div className="border-b border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)]">
        <div className="flex items-center justify-between p-6">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="md" onClick={onClose}>
              <X className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-foreground">{t('menu.structuredMenus.editor.editTitle', { name: menu.name })}</h1>
              <p className="text-gray-600 dark:text-muted-foreground mt-1">
                {menu.kind === "fixed"
                  ? t('menu.structuredMenus.editor.fixedDescription')
                  : t('menu.structuredMenus.editor.selectionDescription')
                }
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            {hasUnsavedChanges && (
              <>
                <Button
                  variant="outline"
                  size="lg"
                  onClick={handleDiscardChanges}
                  className="px-8 h-12"
                >
                  <RotateCcw className="mr-2 h-4 w-4" />
                  {t('menu.structuredMenus.editor.discard')}
                </Button>
                <Button
                  size="lg"
                  onClick={handleSaveAllChanges}
                  className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 px-8 h-12"
                >
                  <Save className="mr-2 h-4 w-4" />
                  {t('menu.structuredMenus.editor.saveChanges')}
                </Button>
              </>
            )}
            <Button
              variant={isOrderingMode ? "default" : "outline"}
              size="lg"
              onClick={() => setIsOrderingMode(!isOrderingMode)}
              className={`px-8 h-12 ${isOrderingMode ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25" : ""}`}
            >
              {isOrderingMode ? t('menu.structuredMenus.confirmOrder') : t('menu.structuredMenus.reorder')}
            </Button>
          </div>
        </div>
      </div>
      <div className="h-[calc(100dvh-80px)] overflow-y-auto p-4">
        <div className="max-w-4xl mx-auto space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold text-gray-900 dark:text-foreground">{t('menu.structuredMenus.editor.coursesTitle')}</h2>
            <Button
              onClick={handleAddCourse}
              size="lg"
              className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 px-8 h-12"
            >
              <Plus className="mr-2 h-5 w-5" />
              {t('menu.structuredMenus.editor.addCourse')}
            </Button>
        </div>
        <DndContext sensors={sensors} onDragEnd={onDragEndCourses}>
          <SortableContext items={localCourses.map(c => c.id)} strategy={verticalListSortingStrategy}>
              <div className="space-y-4">
                {localCourses.map((course) => {
                  const isPending = course.id.startsWith('temp-')
                  return (
                <SortableRow key={course.id} id={course.id} disabled={!isOrderingMode}>
                      <Card 
                        id={`course-${course.id}`}
                        className={isPending ? "border-2 border-dashed border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/30" : ""}
                      >
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between gap-4 mb-4">
                      <div className="flex items-center gap-3 flex-1">
                        {isOrderingMode && <GripVertical className="h-5 w-5 text-gray-400 dark:text-muted-foreground flex-shrink-0" />}
                        <Input
                          value={course.name}
                          onChange={(e) => handleTextInputChange(course.id, 'name', e.target.value)}
                          onBlur={(e) => handleTextInputBlur(course.id, 'name', e.target.value)}
                          data-course-name
                          placeholder={t('menu.structuredMenus.editor.courseNamePlaceholder')}
                          className={`text-lg font-medium ${isPending ? "border-blue-300 dark:border-blue-700" : ""}`}
                        />
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <Badge variant="outline">{t('menu.structuredMenus.editor.order', { order: course.course_order ?? 0 })}</Badge>
                          {isPending && (
                            <Badge variant="secondary" className="bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300">
                              {t('menu.structuredMenus.editor.new')}
                            </Badge>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        {isPending ? (
                          <>
                            <Button
                              variant="default"
                              size="default"
                              onClick={() => handleSaveCourse(course.id)}
                              disabled={!course.name.trim()}
                              className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
                            >
                              <Save className="h-4 w-4 mr-2" />
                              {t('menu.structuredMenus.editor.save')}
                            </Button>
                            <Button
                              variant="outline"
                              size="default"
                              onClick={() => handleCancelCourse(course.id)}
                            >
                              {t('menu.structuredMenus.editor.cancel')}
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => openTranslationDialog(course.id)}
                              title={t('menu.structuredMenus.editor.translations')}
                            >
                              <Languages className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="icon" onClick={() => handleDeleteCourse(course)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="mb-4">
                      <Textarea
                        value={course.description || ""}
                        onChange={(e) => handleTextInputChange(course.id, 'description', e.target.value)}
                        onBlur={(e) => handleTextInputBlur(course.id, 'description', e.target.value)}
                        placeholder={t('menu.structuredMenus.editor.courseDescriptionPlaceholder')}
                        className={`resize-none ${isPending ? "border-blue-300 dark:border-blue-700" : ""}`}
                        rows={2}
                      />
                    </div>
                    <div className="p-4 bg-gray-50 dark:bg-[var(--color-muted)] rounded-lg border border-gray-200 dark:border-[var(--color-border)]">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                            {t('menu.structuredMenus.editor.type')}
                          </label>
                          <Select
                            value={course.course_type}
                            onValueChange={(v) => handleUpdateCourseField(course.id, 'course_type', v)}
                          >
                            <SelectTrigger className={`bg-white dark:bg-[var(--color-card)] ${isPending ? "border-blue-300 dark:border-blue-700" : ""}`}>
                              <SelectValue placeholder={t('menu.structuredMenus.editor.type')} />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="starter">{t('menu.structuredMenus.editor.starter')}</SelectItem>
                              <SelectItem value="main">{t('menu.structuredMenus.editor.main')}</SelectItem>
                              <SelectItem value="dessert">{t('menu.structuredMenus.editor.dessert')}</SelectItem>
                              <SelectItem value="drink">{t('menu.structuredMenus.editor.drink')}</SelectItem>
                              <SelectItem value="other">{t('menu.structuredMenus.editor.other')}</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                            {t('menu.structuredMenus.editor.required')}
                          </label>
                          <div className="flex items-center h-10 px-3 bg-white dark:bg-[var(--color-card)] rounded-md border border-gray-200 dark:border-[var(--color-border)]">
                            <Switch
                              checked={!!course.is_required}
                              onCheckedChange={(v) => handleUpdateCourseField(course.id, 'is_required', v)}
                            />
                            <span className="ml-3 text-sm text-gray-600 dark:text-gray-400">
                              {course.is_required ? t('menu.structuredMenus.editor.yes') : t('menu.structuredMenus.editor.no')}
                            </span>
                          </div>
                        </div>
                        {menu.kind === "selection" && (
                          <div className="space-y-1.5">
                            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                              {t('menu.structuredMenus.editor.maxSelection')}
                            </label>
                            <Input
                              type="number"
                              min="1"
                              value={course.max_selections || 1}
                              onChange={(e) => handleUpdateCourseField(course.id, 'max_selections', parseInt(e.target.value) || 1)}
                              className="bg-white dark:bg-[var(--color-card)]"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="mt-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-sm text-gray-600 dark:text-muted-foreground">{t('menu.structuredMenus.editor.courseProducts')}</span>
                              <Button
                                variant="outline"
                                size="default"
                                onClick={() => setShowItemSelector(course.id)}
                                disabled={(availableItemsByCourseId[course.id] || []).length === 0}
                                className="h-10 px-6"
                              >
                                <Plus className="mr-2 h-4 w-4" />
                                {t('menu.structuredMenus.editor.addProduct')}
                                {(availableItemsByCourseId[course.id] || []).length > 0 && (
                                  <Badge variant="secondary" className="ml-2">
                                    {(availableItemsByCourseId[course.id] || []).length}
                                  </Badge>
                                )}
                              </Button>
                      </div>
                      <DndContext sensors={sensors} onDragEnd={(e) => onDragEndItems(course, e)}>
                        <SortableContext items={(course.menu_course_items || []).map(ci => ci.id)} strategy={verticalListSortingStrategy}>
                          <div className="space-y-2">
                            {(course.menu_course_items || []).map((ci) => (
                              <SortableRow key={ci.id} id={ci.id} disabled={!isOrderingMode}>
                              <div className="flex items-center justify-between p-2 border rounded">
                                <div className="flex items-center gap-2">
                                  {isOrderingMode && <GripVertical className="h-4 w-4 text-gray-400 dark:text-muted-foreground" />}
                                  <span className="text-sm">{ci.item.name}</span>
                                  <Badge variant="outline">{formatCurrency(Number(ci.item.price))}</Badge>
                                          {ci.id.startsWith('temp-') && (
                                            <Badge variant="secondary" className="text-xs">
                                              {t('menu.structuredMenus.editor.new')}
                                            </Badge>
                                          )}
                                </div>
                                        <Button variant="ghost" size="icon" onClick={() => handleRemoveItem(course.id, ci.id)}>
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                              </SortableRow>
                            ))}
                          </div>
                        </SortableContext>
                      </DndContext>
                    </div>
                  </CardContent>
                </Card>
                </SortableRow>
                  )
                })}
            </div>
          </SortableContext>
        </DndContext>
        <div className="mt-4 flex justify-end">
          <Button variant="outline" onClick={onClose}>{t('menu.structuredMenus.editor.close')}</Button>
        </div>
        </div>
      </div>
      {showItemSelector && (
        <ItemSelector
          availableItems={availableItemsByCourseId[showItemSelector] || []}
          categories={categories}
          onSelectItem={(itemId) => handleItemSelect(showItemSelector, itemId)}
          onClose={() => setShowItemSelector(null)}
        />
      )}
      <Dialog open={translationDialogOpen} onOpenChange={setTranslationDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('menu.structuredMenus.editor.courseTranslationsTitle')}</DialogTitle>
            <DialogDescription>
              {selectedCourseForTranslation && localCourses.find(c => c.id === selectedCourseForTranslation)?.name}
            </DialogDescription>
          </DialogHeader>
          {selectedCourseForTranslation && (
            <div className="space-y-4">
              <TranslationTabs
                defaultName={localCourses.find(c => c.id === selectedCourseForTranslation)?.name || ""}
                defaultDescription={localCourses.find(c => c.id === selectedCourseForTranslation)?.description || ""}
                onDefaultNameChange={() => {}} // Read-only for default language in dialog
                onDefaultDescriptionChange={() => {}} // Read-only for default language in dialog
                translations={courseTranslations}
                onTranslationChange={handleCourseTranslationChange}
                onTranslationClear={handleCourseTranslationClear}
                supportedLanguages={supportedLanguages}
                defaultLanguage={defaultLanguage}
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={closeTranslationDialog}>
              {t('menu.structuredMenus.editor.cancel')}
            </Button>
            <Button onClick={handleSaveCourseTranslations}>
              {t('menu.structuredMenus.editor.saveTranslations')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
function SortableRow({ id, children, disabled }: { id: string, children: React.ReactNode, disabled?: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition/*, isDragging*/ } = useSortable({ id, disabled })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }
  return (
    <div ref={setNodeRef} style={style} {...(disabled ? {} : { ...attributes, ...listeners })}>
      {children}
    </div>
  )
}

"use client"

import { useState, useCallback } from "react"
import { Plus, Trash2, Edit2, X, Loader2, GripVertical, ChefHat, Wine } from "lucide-react"
import { Button } from "@/components/ui/button"
import { InsetInput } from "@/components/ui/inset-input"
import { toast } from "sonner"
import {
  usePreparationZonesWithCounts,
  useCreatePreparationZone,
  useUpdatePreparationZone,
  useDeletePreparationZone,
  useReorderPreparationZones,
  useEnsureDefaultZones,
  useCategoriesForZoneAssignment,
  useUpdateZoneCategoryAssignments,
  type PreparationZoneWithCategoryCount,
} from "@/lib/hooks/use-preparation-zones"
import { Checkbox } from "@/components/ui/checkbox"
import { useTranslations } from 'next-intl'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core"
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"

// Predefined color options for zones
const ZONE_COLORS = [
  { value: "#EF4444", key: "red" },     // red-500
  { value: "#F97316", key: "orange" },  // orange-500
  { value: "#EAB308", key: "yellow" },  // yellow-500
  { value: "#22C55E", key: "green" },   // green-500
  { value: "#14B8A6", key: "teal" },    // teal-500
  { value: "#3B82F6", key: "blue" },    // blue-500
  { value: "#8B5CF6", key: "purple" },  // violet-500
  { value: "#EC4899", key: "pink" },    // pink-500
  { value: "#6B7280", key: "gray" },    // gray-500
] as const

const DEFAULT_ZONE_COLOR = "#6B7280" // gray-500

interface PreparationZonesManagementProps {
  restaurantId: string
}

// Types for category assignment data
interface ZoneAssignmentCategory {
  _id: string
  name: string
  preparation_zone_id: string | null
  preparation_type: string | null
}

// Sortable zone item component
function SortableZoneItem({
  zone,
  isEditing,
  editName,
  editColor,
  editCategoryIds,
  onEditNameChange,
  onEditColorChange,
  onEditCategoryToggle,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onDelete,
  isUpdating,
  isDeleting,
  categories,
  allZones,
  t,
}: {
  zone: PreparationZoneWithCategoryCount
  isEditing: boolean
  editName: string
  editColor: string
  editCategoryIds: string[]
  onEditNameChange: (value: string) => void
  onEditColorChange: (value: string) => void
  onEditCategoryToggle: (categoryId: string) => void
  onStartEdit: () => void
  onSaveEdit: () => void
  onCancelEdit: () => void
  onDelete: () => void
  isUpdating: boolean
  isDeleting: boolean
  categories: ZoneAssignmentCategory[]
  allZones: PreparationZoneWithCategoryCount[]
  t: ReturnType<typeof useTranslations>
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: zone._id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  const zoneColor = zone.color || DEFAULT_ZONE_COLOR

  // Build a map of zone names for "assigned to other zone" labels
  const zoneNameMap = new Map<string, string>(allZones.map((z) => [z._id, z.name]))

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`border border-neutral-200 dark:border-[var(--color-border)] rounded-lg hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] transition-colors bg-white dark:bg-[var(--color-card)] ${
        isDragging ? "opacity-50 shadow-lg" : ""
      }`}
    >
      <div className="p-3 sm:p-4">
      {isEditing ? (
        <div className="space-y-3">
          {/* Color picker */}
          <div className="flex items-center gap-2 flex-wrap">
            {ZONE_COLORS.map((color) => (
              <button
                key={color.value}
                type="button"
                onClick={() => onEditColorChange(color.value)}
                className={`w-6 h-6 rounded-full border-2 transition ${
                  editColor === color.value
                    ? "border-neutral-900 dark:border-white scale-110"
                    : "border-transparent hover:scale-105"
                }`}
                style={{ backgroundColor: color.value }}
                title={t(`tables.preparationZones.colors.${color.key}`)}
              />
            ))}
          </div>
          <div className="flex gap-2 items-center">
            <div className="flex-1">
              <InsetInput
                label={t('tables.preparationZones.zoneName')}
                value={editName}
                onChange={(e) => onEditNameChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    onSaveEdit()
                  } else if (e.key === "Escape") {
                    onCancelEdit()
                  }
                }}
                autoFocus
              />
            </div>
            <Button
              size="md"
              variant="outline"
              onClick={onSaveEdit}
              disabled={isUpdating}
              className="px-4 sm:px-6 text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-[var(--color-border)]"
            >
              {isUpdating ? t('common.saving') : t('common.save')}
            </Button>
            <Button
              size="md"
              variant="outline"
              onClick={onCancelEdit}
              className="px-3 sm:px-6 text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-[var(--color-border)]"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Drag handle */}
          <button
            className="cursor-grab active:cursor-grabbing touch-none text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 shrink-0"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-5 w-5" />
          </button>

          {/* Color indicator */}
          <div
            className="w-4 h-4 rounded-full shrink-0"
            style={{ backgroundColor: zoneColor }}
          />

          {/* Zone icon (if set) */}
          {zone.icon === "wine" ? (
            <Wine className="h-4 w-4 text-neutral-500 shrink-0" />
          ) : zone.icon === "chef-hat" ? (
            <ChefHat className="h-4 w-4 text-neutral-500 shrink-0" />
          ) : null}

          {/* Zone name */}
          <span className="flex-1 text-sm sm:text-base font-medium text-neutral-900 dark:text-foreground truncate min-w-0">
            {zone.name}
          </span>

          {/* Category count badge */}
          {zone.categoryCount > 0 && (
            <span className="hidden sm:inline text-xs text-neutral-500 dark:text-muted-foreground bg-neutral-100 dark:bg-neutral-800 px-2 py-1 rounded-full whitespace-nowrap">
              {zone.categoryCount} {zone.categoryCount === 1 ? t('tables.preparationZones.category') : t('tables.preparationZones.categories')}
            </span>
          )}

          {/* Default badge */}
          {zone.is_default && (
            <span className="hidden sm:inline text-xs text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30 px-2 py-1 rounded-full whitespace-nowrap">
              {t('tables.preparationZones.default')}
            </span>
          )}

          {/* Edit button */}
          <Button
            size="md"
            variant="ghost"
            onClick={onStartEdit}
            className="px-2 sm:px-4 text-neutral-700 dark:text-neutral-200 hover:bg-gray-200 dark:hover:bg-[var(--color-muted)] shrink-0"
          >
            <Edit2 className="h-4 w-4" />
          </Button>

          {/* Delete button */}
          <Button
            size="md"
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              onDelete();
            }}
            disabled={isDeleting || zone.categoryCount > 0}
            title={zone.categoryCount > 0 ? t('tables.preparationZones.cannotDeleteInUse') : undefined}
            className={`px-2 sm:px-4 shrink-0 ${
              zone.categoryCount > 0
                ? "text-neutral-400 cursor-not-allowed"
                : "text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20 dark:text-red-400"
            }`}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      )}
      </div>

      {/* Category assignment checkboxes (edit mode only) */}
      {isEditing && (
        <div className="px-4 pb-4 pt-0 border-t border-neutral-100 dark:border-neutral-800 mt-0">
          <p className="text-sm font-medium text-neutral-600 dark:text-neutral-300 mb-2 pt-3">
            {t('tables.preparationZones.assignCategories')}
          </p>
          {categories.length === 0 ? (
            <p className="text-sm text-neutral-400 dark:text-neutral-500">
              {t('tables.preparationZones.noCategoriesToAssign')}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 max-h-40 overflow-y-auto">
              {categories.map((cat) => {
                const isChecked = editCategoryIds.includes(cat._id)
                const otherZoneId = cat.preparation_zone_id && cat.preparation_zone_id !== zone._id
                  ? cat.preparation_zone_id
                  : null
                const otherZoneName = otherZoneId ? zoneNameMap.get(otherZoneId) : null

                return (
                  <label
                    key={cat._id}
                    className="flex items-center gap-2 py-1 cursor-pointer text-sm"
                  >
                    <Checkbox
                      checked={isChecked}
                      onCheckedChange={() => onEditCategoryToggle(cat._id)}
                    />
                    <span className="text-neutral-700 dark:text-neutral-200 truncate">
                      {cat.name}
                    </span>
                    {otherZoneName && !isChecked && (
                      <span className="text-xs text-amber-600 dark:text-amber-400 shrink-0">
                        ({otherZoneName})
                      </span>
                    )}
                  </label>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function PreparationZonesManagement({
  restaurantId,
}: PreparationZonesManagementProps) {
  const t = useTranslations()

  // State for editing
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState("")
  const [editColor, setEditColor] = useState(DEFAULT_ZONE_COLOR)
  const [editCategoryIds, setEditCategoryIds] = useState<string[]>([])

  // State for creating
  const [newZoneName, setNewZoneName] = useState("")
  const [newZoneColor, setNewZoneColor] = useState(DEFAULT_ZONE_COLOR)

  // Loading states
  const [isCreating, setIsCreating] = useState(false)
  const [isUpdating, setIsUpdating] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isInitializing, setIsInitializing] = useState(false)

  // Hooks
  const { zones, isLoading } = usePreparationZonesWithCounts(restaurantId)
  const { categories: assignmentCategories } = useCategoriesForZoneAssignment(restaurantId)
  const createZone = useCreatePreparationZone()
  const updateZone = useUpdatePreparationZone()
  const deleteZone = useDeletePreparationZone()
  const reorderZones = useReorderPreparationZones()
  const ensureDefaultZones = useEnsureDefaultZones()
  const updateCategoryAssignments = useUpdateZoneCategoryAssignments()

  // DnD sensors
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  // Handle creating a new zone
  const handleCreate = async () => {
    if (!newZoneName.trim()) {
      toast.error(t('common.error'), {
        description: t('tables.preparationZones.nameRequired'),
      })
      return
    }

    setIsCreating(true)
    try {
      await createZone.mutateAsync({
        restaurantId,
        name: newZoneName.trim(),
        color: newZoneColor,
        sortOrder: zones.length,
      })
      setNewZoneName("")
      setNewZoneColor(DEFAULT_ZONE_COLOR)
    } catch {
      // Error toast handled by hook
    } finally {
      setIsCreating(false)
    }
  }

  // Handle starting edit mode
  const handleStartEdit = (zone: PreparationZoneWithCategoryCount) => {
    setEditingId(zone._id)
    setEditName(zone.name)
    setEditColor(zone.color || DEFAULT_ZONE_COLOR)
    // Pre-populate with categories currently assigned to this zone
    const assigned = assignmentCategories
      .filter((cat) => cat.preparation_zone_id === zone._id)
      .map((cat) => cat._id)
    setEditCategoryIds(assigned)
  }

  // Handle saving edit
  const handleSaveEdit = async (id: string) => {
    if (!editName.trim()) {
      toast.error(t('common.error'), {
        description: t('tables.preparationZones.nameRequired'),
      })
      return
    }

    setIsUpdating(true)
    try {
      await updateZone.mutateAsync({
        id,
        name: editName.trim(),
        color: editColor,
      })
      await updateCategoryAssignments.mutateAsync({
        restaurantId,
        zoneId: id,
        categoryIds: editCategoryIds,
      })
      setEditingId(null)
      setEditName("")
      setEditColor(DEFAULT_ZONE_COLOR)
      setEditCategoryIds([])
    } catch {
      // Error toast handled by hook
    } finally {
      setIsUpdating(false)
    }
  }

  // Handle canceling edit
  const handleCancelEdit = () => {
    setEditingId(null)
    setEditName("")
    setEditColor(DEFAULT_ZONE_COLOR)
    setEditCategoryIds([])
  }

  // Handle toggling a category in edit mode
  const handleEditCategoryToggle = (categoryId: string) => {
    setEditCategoryIds((prev) =>
      prev.includes(categoryId)
        ? prev.filter((id) => id !== categoryId)
        : [...prev, categoryId]
    )
  }

  // Handle deleting a zone
  const handleDelete = async (zone: PreparationZoneWithCategoryCount) => {
    if (zone.categoryCount > 0) {
      toast.error(t('common.error'), {
        description: t('tables.preparationZones.cannotDeleteInUse'),
      })
      return
    }

    if (!confirm(t('tables.preparationZones.deleteConfirm'))) {
      return
    }

    setIsDeleting(true)
    try {
      // Pass force=true to allow deleting default zones after user confirmation
      await deleteZone.mutateAsync(zone._id, true)
    } catch {
      // Error toast handled by hook
    } finally {
      setIsDeleting(false)
    }
  }

  // Handle drag end for reordering
  const handleDragEnd = useCallback(async (event: DragEndEvent) => {
    const { active, over } = event

    if (!over || active.id === over.id) {
      return
    }

    const oldIndex = zones.findIndex((z) => z._id === active.id)
    const newIndex = zones.findIndex((z) => z._id === over.id)

    if (oldIndex === -1 || newIndex === -1) {
      return
    }

    const reorderedZones = arrayMove(zones, oldIndex, newIndex)
    const zoneIds = reorderedZones.map((z) => z._id)

    try {
      await reorderZones.mutateAsync({
        restaurantId,
        zoneIds,
      })
    } catch {
      // Error toast handled by hook
    }
  }, [zones, restaurantId, reorderZones])

  // Handle initializing default zones
  const handleInitializeDefaults = async () => {
    setIsInitializing(true)
    try {
      const result = await ensureDefaultZones.mutateAsync(restaurantId)
      if (result?.wasCreated) {
        toast.success(t('tables.preparationZones.defaultsCreated'), {
          description: t('tables.preparationZones.defaultsCreatedDescription'),
        })
      }
    } catch {
      // Error toast handled by hook
    } finally {
      setIsInitializing(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-neutral-400" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Create New Zone */}
      <div>
        <h2 className="text-lg font-semibold text-neutral-900 dark:text-foreground mb-4">
          {t('tables.preparationZones.addZone')}
        </h2>
        <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 sm:items-end">
          {/* Color picker */}
          <div className="flex items-center gap-2 h-auto sm:h-[66px] px-4 py-3 sm:py-0 border border-neutral-200 dark:border-[var(--color-border)] rounded-lg bg-white dark:bg-[var(--color-card)]">
            {ZONE_COLORS.map((color) => (
              <button
                key={color.value}
                type="button"
                onClick={() => setNewZoneColor(color.value)}
                className={`w-6 h-6 rounded-full border-2 transition ${
                  newZoneColor === color.value
                    ? "border-neutral-900 dark:border-white scale-110"
                    : "border-transparent hover:scale-105"
                }`}
                style={{ backgroundColor: color.value }}
                title={t(`tables.preparationZones.colors.${color.key}`)}
              />
            ))}
          </div>
          <div className="flex-1">
            <InsetInput
              label={t('tables.preparationZones.zoneName')}
              value={newZoneName}
              onChange={(e) => setNewZoneName(e.target.value)}
              placeholder={t('tables.preparationZones.zoneNamePlaceholder')}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  handleCreate()
                }
              }}
            />
          </div>
          <Button
            onClick={handleCreate}
            disabled={isCreating || !newZoneName.trim()}
            size="md"
            className="bg-tasteo-gradient-primary text-white h-[50px] sm:h-[66px] px-8 shrink-0"
          >
            {isCreating ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                {t('common.saving')}
              </>
            ) : (
              <>
                <Plus className="h-4 w-4 mr-2" />
                {t('common.add')}
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Zones List */}
      <div className="border-t border-neutral-200 dark:border-[var(--color-border)] pt-6">
        <h2 className="text-lg font-semibold text-neutral-900 dark:text-foreground mb-4">
          {t('tables.preparationZones.existingZones')}
        </h2>

        {zones.length === 0 ? (
          <div className="text-center py-12 space-y-4">
            <p className="text-neutral-500 dark:text-muted-foreground">
              {t('tables.preparationZones.noZones')}
            </p>
            <Button
              onClick={handleInitializeDefaults}
              disabled={isInitializing}
              variant="outline"
              size="md"
              className="text-neutral-700 dark:text-neutral-200"
            >
              {isInitializing ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  {t('common.loading.loading')}
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4 mr-2" />
                  {t('tables.preparationZones.createDefaults')}
                </>
              )}
            </Button>
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={zones.map((z) => z._id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-3">
                {zones.map((zone) => (
                  <SortableZoneItem
                    key={zone._id}
                    zone={zone}
                    isEditing={editingId === zone._id}
                    editName={editName}
                    editColor={editColor}
                    editCategoryIds={editCategoryIds}
                    onEditNameChange={setEditName}
                    onEditColorChange={setEditColor}
                    onEditCategoryToggle={handleEditCategoryToggle}
                    onStartEdit={() => handleStartEdit(zone)}
                    onSaveEdit={() => handleSaveEdit(zone._id)}
                    onCancelEdit={handleCancelEdit}
                    onDelete={() => handleDelete(zone)}
                    isUpdating={isUpdating}
                    isDeleting={isDeleting}
                    categories={assignmentCategories}
                    allZones={zones}
                    t={t}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </div>
    </div>
  )
}

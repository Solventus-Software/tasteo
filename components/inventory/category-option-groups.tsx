"use client"

import { useState, useEffect } from "react"
import { useTranslations } from "next-intl"
import { DndContext, DragEndEvent, PointerSensor, useSensor, useSensors } from "@dnd-kit/core"
import { SortableContext, verticalListSortingStrategy, arrayMove } from "@dnd-kit/sortable"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { Plus } from "lucide-react"
import { toast } from "sonner"
import { Id } from "@/convex/_generated/dataModel"
import {
  useCategoryOptionGroups,
  useCreateCategoryGroup,
  useUpdateCategoryGroup,
  useDeleteCategoryGroup,
  useAddOptionToGroup,
  useUpdateOption,
  useDeleteOption,
} from "@/lib/hooks/use-category-option-groups"
import { OptionRecipeEditor } from "@/components/inventory/option-recipe-editor"
import { Doc } from "@/convex/_generated/dataModel"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { useInventorySettings } from "@/lib/hooks/use-inventory-settings"
import { useRestaurantGeneralSettings } from "@/lib/hooks/use-restaurant-settings"
import { useOptionGroupWithTranslations, useBatchUpdateOptionGroupTranslations } from "@/lib/hooks/use-item-option-group-translations"
import { useOptionWithTranslations, useBatchUpdateOptionTranslations } from "@/lib/hooks/use-item-option-translations"
import { TranslationTabs, type TranslationData } from "@/components/menu/translations/translation-tabs"
import { type LanguageCode, DEFAULT_LANGUAGE } from "@/lib/types/languages"
import { GroupCard, LinkedItemsDialog } from "./category-option-groups/cards"
import { LocalOption, LocalOptionGroup } from "./category-option-groups/types"

interface CategoryOptionGroupsProps {
  categoryId: string
  categoryName: string
}

export function CategoryOptionGroups({ categoryId, categoryName }: CategoryOptionGroupsProps) {
  const t = useTranslations("categoryOptions")
  const { selectedRestaurant } = useRestaurantStore()
  const { inventorySettings } = useInventorySettings(selectedRestaurant?._id)
  const isInventoryEnabled = inventorySettings?.inventory_enabled ?? false
  const { restaurant } = useRestaurantGeneralSettings()
  const supportedLanguages = (restaurant?.supported_languages as LanguageCode[]) || [DEFAULT_LANGUAGE]
  const defaultLanguage = (restaurant?.default_language as LanguageCode) || DEFAULT_LANGUAGE

  // State
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set())
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null)
  const [editingOptionId, setEditingOptionId] = useState<string | null>(null)
  const [isOrderingMode, setIsOrderingMode] = useState(false)
  const [priceInputValues, setPriceInputValues] = useState<Record<string, string>>({})

  // Local state for groups (to handle temp IDs and optimistic updates)
  const [localGroups, setLocalGroups] = useState<LocalOptionGroup[]>([])
  const [isInitialized, setIsInitialized] = useState(false)

  // Linked items dialog state
  const [linkedItemsDialogOpen, setLinkedItemsDialogOpen] = useState(false)
  const [selectedOptionForLinks, setSelectedOptionForLinks] = useState<{id: string, name: string} | null>(null)

  // Recipe dialog state
  const [recipeDialogOpen, setRecipeDialogOpen] = useState(false)
  const [selectedOptionForRecipe, setSelectedOptionForRecipe] = useState<Doc<"item_options"> | null>(null)

  // Translation dialog state
  const [groupTranslationDialogOpen, setGroupTranslationDialogOpen] = useState(false)
  const [optionTranslationDialogOpen, setOptionTranslationDialogOpen] = useState(false)
  const [selectedGroupForTranslation, setSelectedGroupForTranslation] = useState<{id: string, name: string, description?: string} | null>(null)
  const [selectedOptionForTranslation, setSelectedOptionForTranslation] = useState<{id: string, name: string, description?: string} | null>(null)
  const [groupTranslations, setGroupTranslations] = useState<TranslationData[]>([])
  const [optionTranslations, setOptionTranslations] = useState<TranslationData[]>([])
  const [groupTranslationsKey, setGroupTranslationsKey] = useState(0)
  const [optionTranslationsKey, setOptionTranslationsKey] = useState(0)

  // Sensors for drag and drop
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  )

  // Fetch category option groups
  const { groups, isLoading } = useCategoryOptionGroups(categoryId, true)

  // Mutations
  const createGroup = useCreateCategoryGroup()
  const updateGroup = useUpdateCategoryGroup()
  const deleteGroup = useDeleteCategoryGroup()
  const addOption = useAddOptionToGroup()
  const updateOption = useUpdateOption()
  const deleteOption = useDeleteOption()

  // Translation mutations and queries
  const batchUpdateGroupTranslations = useBatchUpdateOptionGroupTranslations()
  const batchUpdateOptionTranslations = useBatchUpdateOptionTranslations()
  const { translations: existingGroupTranslations } = useOptionGroupWithTranslations(
    selectedGroupForTranslation?.id || "",
    selectedRestaurant?._id || ""
  )
  const { translations: existingOptionTranslations } = useOptionWithTranslations(
    selectedOptionForTranslation?.id || "",
    selectedRestaurant?._id || ""
  )

  // Sync local state with server data when groups change
  // This effect runs when the server data changes (e.g., after navigation)
  useEffect(() => {
    if (!groups) return

    // Get current non-temp groups from local state
    setLocalGroups(prevLocalGroups => {
      const nonTempLocalGroups = prevLocalGroups.filter(g => !g.isTemp)
      const localGroupIds = new Set(nonTempLocalGroups.map(g => g._id))
      const serverGroupIds = new Set(groups.map(g => g._id as string))

      // Check if there are new server groups not in local state
      const hasNewServerGroups = groups.some(g => !localGroupIds.has(g._id as string))
      // Check if server groups were deleted
      const hasDeletedGroups = nonTempLocalGroups.some(g => !serverGroupIds.has(g._id))

      // If there are changes or not yet initialized, update local state
      if (hasNewServerGroups || hasDeletedGroups || !isInitialized) {
        // Keep temp groups
        const tempGroups = prevLocalGroups.filter(g => g.isTemp)

        // Map server groups, preserving options from existing local groups
        const serverGroupsMapped = groups.map(g => {
          const existingLocal = prevLocalGroups.find(lg => lg._id === g._id)
          return {
            _id: g._id,
            category_id: g.category_id!,
            restaurant_id: g.restaurant_id,
            name: g.name,
            description: g.description,
            min_selections: g.min_selections,
            max_selections: g.max_selections,
            sort_order: g.sort_order,
            is_active: g.is_active,
            options: existingLocal?.options || [],
          }
        })

        setIsInitialized(true)
        return [...serverGroupsMapped, ...tempGroups]
      }
      return prevLocalGroups
    })
  }, [groups, isInitialized])

  // Generate temporary IDs for new items
  const generateTempId = () => `temp-${Date.now()}-${Math.random()}`

  // Toggle group expansion
  const toggleGroupExpansion = (groupId: string) => {
    setExpandedGroups(prev => {
      const newSet = new Set(prev)
      if (newSet.has(groupId)) {
        newSet.delete(groupId)
      } else {
        newSet.add(groupId)
      }
      return newSet
    })
  }

  // Handle adding a new group
  const handleAddGroup = () => {
    const newGroup: LocalOptionGroup = {
      _id: generateTempId(),
      category_id: categoryId as Id<"categories">,
      name: '',
      description: '',
      min_selections: 0,
      max_selections: 1,
      sort_order: localGroups.length,
      is_active: true,
      options: [],
      isTemp: true,
    }
    setLocalGroups([...localGroups, newGroup])
    setEditingGroupId(newGroup._id)
    setExpandedGroups(new Set([...expandedGroups, newGroup._id]))
  }

  // Handle adding a new option to a group
  const handleAddOption = (groupId: string) => {
    const group = localGroups.find(g => g._id === groupId)
    if (!group) return

    const newOption: LocalOption = {
      _id: generateTempId(),
      option_group_id: groupId as Id<"item_option_groups">,
      name: '',
      description: '',
      price_adjustment: 0,
      is_default: false,
      is_available: true,
      max_quantity: 1,
      sort_order: group.options?.length || 0,
      isTemp: true,
    }

    setLocalGroups(prev => prev.map(g => {
      if (g._id === groupId) {
        return {
          ...g,
          options: [...(g.options || []), newOption]
        }
      }
      return g
    }))
    setEditingOptionId(newOption._id)
  }

  // Handle saving a group
  const handleSaveGroup = async (group: LocalOptionGroup) => {
    if (!group.name.trim()) {
      toast.error(t("toast.groupNameRequired"))
      return
    }

    try {
      if (group.isTemp) {
        // Create new group
        const result = await createGroup.mutateAsync({
          categoryId: categoryId,
          name: group.name,
          description: group.description,
          minSelections: group.min_selections,
          maxSelections: group.max_selections,
          sortOrder: group.sort_order,
        })

        if (result) {
          // Update local state with the real ID
          setLocalGroups(prev => prev.map(g =>
            g._id === group._id
              ? { ...g, _id: result as string, isTemp: false }
              : g
          ))
        }
      } else {
        // Update existing group
        await updateGroup.mutateAsync({
          groupId: group._id,
          name: group.name,
          description: group.description,
          minSelections: group.min_selections,
          maxSelections: group.max_selections,
          isActive: group.is_active,
        })
      }
      setEditingGroupId(null)
    } catch {
      // Error already handled by hook with toast
    }
  }

  // Handle saving an option
  const handleSaveOption = async (option: LocalOption, groupId: string) => {
    if (!option.name.trim()) {
      toast.error(t("toast.optionNameRequired"))
      return
    }

    const group = localGroups.find(g => g._id === groupId)
    if (!group) return

    try {
      // If the group is temp, save it first
      if (group.isTemp) {
        if (!group.name.trim()) {
          toast.error(t("toast.groupNameRequiredForOption"))
          return
        }

        const createdGroup = await createGroup.mutateAsync({
          categoryId: categoryId,
          name: group.name,
          description: group.description,
          minSelections: group.min_selections,
          maxSelections: group.max_selections,
          sortOrder: group.sort_order,
        })

        if (!createdGroup) {
          toast.error(t("toast.groupCreateError"))
          return
        }

        // Update local state with the real group ID
        setLocalGroups(prev => prev.map(g =>
          g._id === groupId
            ? {
                ...g,
                _id: createdGroup as string,
                isTemp: false,
                options: g.options?.map(o => ({
                  ...o,
                  option_group_id: createdGroup as Id<"item_option_groups">
                }))
              }
            : g
        ))

        // Now create the option with the real group ID
        const createdOption = await addOption.mutateAsync({
          groupId: createdGroup as string,
          name: option.name,
          description: option.description,
          priceAdjustment: option.price_adjustment, // Already in euros, hook converts to cents
          isDefault: option.is_default,
          maxQuantity: option.max_quantity,
          sortOrder: option.sort_order,
        })

        if (createdOption) {
          setLocalGroups(prev => prev.map(g =>
            g._id === (createdGroup as string)
              ? {
                  ...g,
                  options: g.options?.map(o =>
                    o._id === option._id
                      ? { ...o, _id: createdOption as string, isTemp: false }
                      : o
                  )
                }
              : g
          ))
        }

        setEditingGroupId(null)
        setEditingOptionId(null)
      } else if (option.isTemp) {
        // Group already exists, just create the option
        const createdOption = await addOption.mutateAsync({
          groupId: groupId,
          name: option.name,
          description: option.description,
          priceAdjustment: option.price_adjustment,
          isDefault: option.is_default,
          maxQuantity: option.max_quantity,
          sortOrder: option.sort_order,
        })

        if (createdOption) {
          setLocalGroups(prev => prev.map(g =>
            g._id === groupId
              ? {
                  ...g,
                  options: g.options?.map(o =>
                    o._id === option._id
                      ? { ...o, _id: createdOption as string, isTemp: false }
                      : o
                  )
                }
              : g
          ))
        }
        setEditingOptionId(null)
      } else {
        // Update existing option
        await updateOption.mutateAsync({
          optionId: option._id,
          name: option.name,
          description: option.description,
          priceAdjustment: option.price_adjustment,
          isDefault: option.is_default,
          isAvailable: option.is_available,
          maxQuantity: option.max_quantity,
        })
        setEditingOptionId(null)
      }
    } catch {
      // Error already handled by hook with toast
    }
  }

  // Handle deleting a group
  const handleDeleteGroup = async (groupId: string) => {
    const group = localGroups.find(g => g._id === groupId)
    if (!group) return

    if (group.isTemp) {
      // For temporary groups, just remove from local state
      setLocalGroups(prev => prev.filter(g => g._id !== groupId))
    } else {
      try {
        await deleteGroup.mutateAsync({ groupId })
        setLocalGroups(prev => prev.filter(g => g._id !== groupId))
      } catch {
        // Error already handled by hook with toast
      }
    }
  }

  // Handle deleting an option
  const handleDeleteOption = async (optionId: string, groupId: string) => {
    const group = localGroups.find(g => g._id === groupId)
    if (!group) return

    const option = group.options?.find(o => o._id === optionId)
    if (!option) return

    if (option.isTemp) {
      // For temporary options, just remove from local state
      setLocalGroups(prev => prev.map(g =>
        g._id === groupId
          ? { ...g, options: g.options?.filter(o => o._id !== optionId) }
          : g
      ))
    } else {
      try {
        await deleteOption.mutateAsync({ optionId })
        setLocalGroups(prev => prev.map(g =>
          g._id === groupId
            ? { ...g, options: g.options?.filter(o => o._id !== optionId) }
            : g
        ))
      } catch {
        // Error already handled by hook with toast
      }
    }
  }

  // Handle drag end for groups
  const onDragEndGroups = async (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return

    const oldIndex = localGroups.findIndex(g => g._id === active.id)
    const newIndex = localGroups.findIndex(g => g._id === over.id)

    const newGroups = arrayMove(localGroups, oldIndex, newIndex)
    const updatedGroups = newGroups.map((group, index) => ({
      ...group,
      sort_order: index
    }))

    setLocalGroups(updatedGroups)

    // Save the new order for non-temp groups
    for (const group of updatedGroups) {
      if (!group.isTemp) {
        try {
          await updateGroup.mutateAsync({
            groupId: group._id,
            sortOrder: group.sort_order,
          })
        } catch {
          // Silent fail for reorder, state is already updated
        }
      }
    }
  }

  // Handle drag end for options
  const onDragEndOptions = async (groupId: string, event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return

    const group = localGroups.find(g => g._id === groupId)
    if (!group) return

    const options = group.options || []
    const oldIndex = options.findIndex(o => o._id === active.id)
    const newIndex = options.findIndex(o => o._id === over.id)

    const newOptions = arrayMove(options, oldIndex, newIndex)
    const updatedOptions = newOptions.map((option, index) => ({
      ...option,
      sort_order: index
    }))

    setLocalGroups(prev => prev.map(g =>
      g._id === groupId
        ? { ...g, options: updatedOptions }
        : g
    ))

    // Save the new order for non-temp options
    for (const option of updatedOptions) {
      if (!option.isTemp) {
        try {
          await updateOption.mutateAsync({
            optionId: option._id,
            sortOrder: option.sort_order,
          })
        } catch {
          // Silent fail for reorder, state is already updated
        }
      }
    }
  }

  // View linked items for an option
  const handleViewLinkedItems = (optionId: string, optionName: string) => {
    setSelectedOptionForLinks({ id: optionId, name: optionName })
    setLinkedItemsDialogOpen(true)
  }

  // Open recipe dialog for an option
  const handleOpenRecipe = (option: LocalOption) => {
    // Convert LocalOption to Doc<"item_options"> format
    const optionDoc: Doc<"item_options"> = {
      _id: option._id as Id<"item_options">,
      _creationTime: Date.now(),
      option_group_id: option.option_group_id,
      name: option.name,
      description: option.description,
      price_adjustment: Math.round(option.price_adjustment * 100), // Convert to cents
      is_default: option.is_default,
      is_available: option.is_available,
      max_quantity: option.max_quantity,
      sort_order: option.sort_order,
      created_at: Date.now(),
      updated_at: Date.now(),
    }
    setSelectedOptionForRecipe(optionDoc)
    setRecipeDialogOpen(true)
  }

  // Translation handlers for groups
  const openGroupTranslationDialog = (group: LocalOptionGroup) => {
    setSelectedGroupForTranslation({
      id: group._id,
      name: group.name,
      description: group.description,
    })
    setGroupTranslations([])
    setGroupTranslationsKey(prev => prev + 1)
    setGroupTranslationDialogOpen(true)
  }

  const handleGroupTranslationChange = (languageCode: string, field: "name" | "description", value: string) => {
    setGroupTranslations(prev => {
      const existing = prev.find(t => t.language_code === languageCode)
      if (existing) {
        return prev.map(t =>
          t.language_code === languageCode ? { ...t, [field]: value } : t
        )
      }
      return [...prev, { language_code: languageCode as LanguageCode, name: "", description: "", [field]: value }]
    })
  }

  const handleGroupTranslationClear = (languageCode: string) => {
    setGroupTranslations(prev => prev.filter(t => t.language_code !== languageCode))
  }

  const handleSaveGroupTranslations = async () => {
    if (!selectedGroupForTranslation?.id || !selectedRestaurant?._id) return

    try {
      const translationsToSave = groupTranslations.filter(
        t => t.language_code !== defaultLanguage && (t.name || t.description)
      )

      await batchUpdateGroupTranslations.mutateAsync({
        optionGroupId: selectedGroupForTranslation.id as Id<"item_option_groups">,
        translations: translationsToSave.map(t => ({
          language_code: t.language_code,
          name: t.name || "",
          description: t.description || "",
        })),
      })

      toast.success(t("translations.saved"))
      setGroupTranslationDialogOpen(false)
    } catch (error) {
      console.error("Error saving group translations:", error)
      toast.error(t("translations.error"))
    }
  }

  // Translation handlers for options
  const openOptionTranslationDialog = (option: LocalOption) => {
    setSelectedOptionForTranslation({
      id: option._id,
      name: option.name,
      description: option.description,
    })
    setOptionTranslations([])
    setOptionTranslationsKey(prev => prev + 1)
    setOptionTranslationDialogOpen(true)
  }

  const handleOptionTranslationChange = (languageCode: string, field: "name" | "description", value: string) => {
    setOptionTranslations(prev => {
      const existing = prev.find(t => t.language_code === languageCode)
      if (existing) {
        return prev.map(t =>
          t.language_code === languageCode ? { ...t, [field]: value } : t
        )
      }
      return [...prev, { language_code: languageCode as LanguageCode, name: "", description: "", [field]: value }]
    })
  }

  const handleOptionTranslationClear = (languageCode: string) => {
    setOptionTranslations(prev => prev.filter(t => t.language_code !== languageCode))
  }

  const handleSaveOptionTranslations = async () => {
    if (!selectedOptionForTranslation?.id || !selectedRestaurant?._id) return

    try {
      const translationsToSave = optionTranslations.filter(
        t => t.language_code !== defaultLanguage && (t.name || t.description)
      )

      await batchUpdateOptionTranslations.mutateAsync({
        optionId: selectedOptionForTranslation.id as Id<"item_options">,
        translations: translationsToSave.map(t => ({
          language_code: t.language_code,
          name: t.name || "",
          description: t.description || "",
        })),
      })

      toast.success(t("translations.saved"))
      setOptionTranslationDialogOpen(false)
    } catch (error) {
      console.error("Error saving option translations:", error)
      toast.error(t("translations.error"))
    }
  }

  // Load existing translations when dialog opens
  useEffect(() => {
    if (groupTranslationDialogOpen && selectedGroupForTranslation && existingGroupTranslations?.length > 0) {
      setGroupTranslations(
        existingGroupTranslations.map(t => ({
          language_code: t.language_code as LanguageCode,
          name: t.name || "",
          description: t.description || "",
        }))
      )
    }
  }, [groupTranslationDialogOpen, selectedGroupForTranslation, groupTranslationsKey, existingGroupTranslations])

  useEffect(() => {
    if (optionTranslationDialogOpen && selectedOptionForTranslation && existingOptionTranslations?.length > 0) {
      setOptionTranslations(
        existingOptionTranslations.map(t => ({
          language_code: t.language_code as LanguageCode,
          name: t.name || "",
          description: t.description || "",
        }))
      )
    }
  }, [optionTranslationDialogOpen, selectedOptionForTranslation, optionTranslationsKey, existingOptionTranslations])

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-foreground">
            {t("title")}
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            {t("description", { categoryName })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant={isOrderingMode ? "default" : "outline"}
            size="sm"
            onClick={() => setIsOrderingMode(!isOrderingMode)}
            className={isOrderingMode ? "bg-tasteo-gradient-primary" : ""}
          >
            {isOrderingMode ? t("confirmOrder") : t("reorder")}
          </Button>
          <Button
            onClick={handleAddGroup}
            size="sm"
            className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
          >
            <Plus className="mr-2 h-4 w-4" />
            {t("addGroup")}
          </Button>
        </div>
      </div>

      {/* Groups List */}
      {localGroups.length === 0 ? (
        <Card className="p-8">
          <div className="text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <Plus className="h-6 w-6 text-muted-foreground" />
            </div>
            <h3 className="mt-4 text-lg font-medium text-foreground">
              {t("empty.title")}
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {t("empty.description")}
            </p>
            <Button
              onClick={handleAddGroup}
              className="mt-4 bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
            >
              <Plus className="mr-2 h-4 w-4" />
              {t("addGroup")}
            </Button>
          </div>
        </Card>
      ) : (
        <DndContext sensors={sensors} onDragEnd={onDragEndGroups}>
          <SortableContext
            items={localGroups.map(g => g._id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="space-y-4">
              {localGroups.map((group) => (
                <GroupCard
                  key={group._id}
                  group={group}
                  isEditing={editingGroupId === group._id}
                  isExpanded={expandedGroups.has(group._id)}
                  isOrderingMode={isOrderingMode}
                  isInventoryEnabled={isInventoryEnabled}
                  editingOptionId={editingOptionId}
                  priceInputValues={priceInputValues}
                  sensors={sensors}
                  onToggleExpand={() => toggleGroupExpansion(group._id)}
                  onEdit={() => setEditingGroupId(group._id)}
                  onSave={() => handleSaveGroup(group)}
                  onCancel={() => {
                    if (group.isTemp) {
                      setLocalGroups(prev => prev.filter(g => g._id !== group._id))
                    }
                    setEditingGroupId(null)
                  }}
                  onDelete={() => handleDeleteGroup(group._id)}
                  onAddOption={() => handleAddOption(group._id)}
                  onEditOption={(optionId) => setEditingOptionId(optionId)}
                  onSaveOption={(option) => handleSaveOption(option, group._id)}
                  onCancelOption={(optionId, isTemp) => {
                    if (isTemp) {
                      setLocalGroups(prev => prev.map(g =>
                        g._id === group._id
                          ? { ...g, options: g.options?.filter(o => o._id !== optionId) }
                          : g
                      ))
                    }
                    setEditingOptionId(null)
                  }}
                  onDeleteOption={(optionId) => handleDeleteOption(optionId, group._id)}
                  onViewLinkedItems={handleViewLinkedItems}
                  onOpenRecipe={handleOpenRecipe}
                  onOpenGroupTranslation={() => openGroupTranslationDialog(group)}
                  onOpenOptionTranslation={openOptionTranslationDialog}
                  onDragEndOptions={(event) => onDragEndOptions(group._id, event)}
                  onUpdateGroup={(updates) => setLocalGroups(prev =>
                    prev.map(g => g._id === group._id ? { ...g, ...updates } : g)
                  )}
                  onUpdateOption={(optionId, updates) => setLocalGroups(prev =>
                    prev.map(g => g._id === group._id
                      ? { ...g, options: g.options?.map(o => o._id === optionId ? { ...o, ...updates } : o) }
                      : g
                    )
                  )}
                  onPriceInputChange={(optionId, value) => setPriceInputValues(prev => ({ ...prev, [optionId]: value }))}
                  onPriceInputClear={(optionId) => setPriceInputValues(prev => {
                    const newValues = { ...prev }
                    delete newValues[optionId]
                    return newValues
                  })}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      {/* Linked Items Dialog */}
      <LinkedItemsDialog
        open={linkedItemsDialogOpen}
        onOpenChange={setLinkedItemsDialogOpen}
        optionId={selectedOptionForLinks?.id ?? null}
        optionName={selectedOptionForLinks?.name ?? ''}
      />

      {/* Option Recipe Dialog */}
      <Dialog open={recipeDialogOpen} onOpenChange={setRecipeDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("recipeDialog.title")}</DialogTitle>
            <DialogDescription>
              {selectedOptionForRecipe?.name}
            </DialogDescription>
          </DialogHeader>
          {selectedOptionForRecipe && (
            <OptionRecipeEditor
              option={selectedOptionForRecipe}
              onClose={() => setRecipeDialogOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Group Translation Dialog */}
      <Dialog open={groupTranslationDialogOpen} onOpenChange={setGroupTranslationDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("translations.groupTitle")}</DialogTitle>
            <DialogDescription>
              {selectedGroupForTranslation?.name}
            </DialogDescription>
          </DialogHeader>
          <TranslationTabs
            defaultName={selectedGroupForTranslation?.name || ""}
            defaultDescription={selectedGroupForTranslation?.description || ""}
            onDefaultNameChange={() => {}}
            onDefaultDescriptionChange={() => {}}
            translations={groupTranslations}
            supportedLanguages={supportedLanguages}
            defaultLanguage={defaultLanguage}
            onTranslationChange={handleGroupTranslationChange}
            onTranslationClear={handleGroupTranslationClear}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setGroupTranslationDialogOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button onClick={handleSaveGroupTranslations}>
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Option Translation Dialog */}
      <Dialog open={optionTranslationDialogOpen} onOpenChange={setOptionTranslationDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("translations.optionTitle")}</DialogTitle>
            <DialogDescription>
              {selectedOptionForTranslation?.name}
            </DialogDescription>
          </DialogHeader>
          <TranslationTabs
            defaultName={selectedOptionForTranslation?.name || ""}
            defaultDescription={selectedOptionForTranslation?.description || ""}
            onDefaultNameChange={() => {}}
            onDefaultDescriptionChange={() => {}}
            translations={optionTranslations}
            supportedLanguages={supportedLanguages}
            defaultLanguage={defaultLanguage}
            onTranslationChange={handleOptionTranslationChange}
            onTranslationClear={handleOptionTranslationClear}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOptionTranslationDialogOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button onClick={handleSaveOptionTranslations}>
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

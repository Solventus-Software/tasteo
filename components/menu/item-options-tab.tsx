"use client"

import { useState, useEffect, useRef, useMemo, useCallback } from "react"
import { DragEndEvent, PointerSensor, useSensor, useSensors } from "@dnd-kit/core"
import { arrayMove, useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { Doc, Id } from "@/convex/_generated/dataModel"
import {
  useItemOptionGroupsConvex,
  useCreateOptionGroupConvex,
  useUpdateOptionGroupConvex,
  useDeleteOptionGroupConvex,
  useCreateOptionConvex,
  useUpdateOptionConvex,
  useDeleteOptionConvex,
  useReorderOptionGroupsConvex,
  useReorderOptionsConvex,
} from "@/lib/hooks/use-restaurants"

type ItemOption = Doc<"item_options">
type ItemOptionGroup = Doc<"item_option_groups"> & {
  options?: ItemOption[]
  translations?: Doc<"item_option_groups_translations">[]
}
import { type TranslationData } from "./translations/translation-tabs"
import { useOptionGroupWithTranslations, useBatchUpdateOptionGroupTranslations } from "@/lib/hooks/use-item-option-group-translations"
import { useOptionWithTranslations, useBatchUpdateOptionTranslations } from "@/lib/hooks/use-item-option-translations"
import { useRestaurantGeneralSettings } from "@/lib/hooks/use-restaurant-settings"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { parseCurrencyInput } from "@/lib/utils/currency"
import { type LanguageCode, DEFAULT_LANGUAGE } from "@/lib/types/languages"
import { useInventorySettings } from "@/lib/hooks/use-inventory-settings"
import { useItemRecipe } from "@/lib/hooks/use-item-recipes"
import {
  useAvailableOptionsForItem,
  useLinkedOptionsForItem,
  useUpdateLinkOverrides,
  useUnlinkOptionFromItem,
  type LinkedOption,
} from "@/lib/hooks/use-category-option-groups"
import { ItemOptionsTabView } from "./item-options-tab-view"

interface ItemOptionsTabProps {
  itemId: string
  itemName: string
  categoryId?: string
  categoryName?: string
}

/** Groups and options that exist only on this screen. */
const isDraft = (id: string) => id.startsWith("temp-")

// Sortable Row Component for Groups
function SortableGroupRow({
  id,
  children,
  disabled
}: {
  id: string
  children: React.ReactNode
  disabled?: boolean
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  return (
    <div ref={setNodeRef} style={style} {...(disabled ? {} : { ...attributes, ...listeners })}>
      {children}
    </div>
  )
}

// Sortable Row Component for Options
function SortableOptionRow({
  id,
  children,
  disabled
}: {
  id: string
  children: React.ReactNode
  disabled?: boolean
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  return (
    <div ref={setNodeRef} style={style} {...(disabled ? {} : { ...attributes, ...listeners })}>
      {children}
    </div>
  )
}

export function ItemOptionsTab({ itemId, itemName, categoryId, categoryName }: ItemOptionsTabProps) {
  const t = useTranslations("itemForm.itemOptions")

  const [optionGroups, setOptionGroups] = useState<ItemOptionGroup[]>([])
  const [isOrderingMode, setIsOrderingMode] = useState(false)
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set())
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null)
  const [editingOptionId, setEditingOptionId] = useState<string | null>(null)
  const [priceInputValues, setPriceInputValues] = useState<Record<string, string>>({})

  // Translation dialog state
  const [groupTranslationDialogOpen, setGroupTranslationDialogOpen] = useState(false)
  const [optionTranslationDialogOpen, setOptionTranslationDialogOpen] = useState(false)
  const [selectedGroupForTranslation, setSelectedGroupForTranslation] = useState<string | null>(null)
  const [selectedOptionForTranslation, setSelectedOptionForTranslation] = useState<string | null>(null)
  const { selectedRestaurant } = useRestaurantStore()
  const { restaurant } = useRestaurantGeneralSettings()

  // Recipe editor dialog state
  const [recipeDialogOpen, setRecipeDialogOpen] = useState(false)
  const [selectedOptionForRecipe, setSelectedOptionForRecipe] = useState<ItemOption | null>(null)

  // Inventory settings
  const { inventorySettings } = useInventorySettings(selectedRestaurant?._id)
  const isInventoryEnabled = inventorySettings?.inventory_enabled ?? false

  // Fetch linked and available category options for this item.
  // Available options include inherited parent-category groups (backend query).
  const { linkedOptions } = useLinkedOptionsForItem(
    categoryId ? itemId : undefined
  )
  const { availableOptions } = useAvailableOptionsForItem(
    categoryId ? itemId : undefined
  )
  const hasCategoryOptions = linkedOptions.length > 0 || availableOptions.length > 0

  // Mutations for linked options
  const updateLinkOverrides = useUpdateLinkOverrides()
  const unlinkOption = useUnlinkOptionFromItem()

  // State for editing linked options
  const [editingLinkedOptionId, setEditingLinkedOptionId] = useState<string | null>(null)
  const [linkedOptionOverrides, setLinkedOptionOverrides] = useState<Record<string, {
    price?: string
    maxQty?: string
    isDefault?: boolean
  }>>({})

  // Handle saving linked option overrides
  const handleSaveLinkedOptionOverrides = async (optionId: string) => {
    const overrides = linkedOptionOverrides[optionId]
    try {
      const priceValue = overrides?.price
      // Convert euros input to cents for backend storage
      const priceOverride = priceValue === '' || priceValue === undefined
        ? undefined
        : parseCurrencyInput(priceValue)
      const maxQtyValue = overrides?.maxQty
      const maxQtyOverride = maxQtyValue === '' || maxQtyValue === undefined
        ? undefined
        : parseInt(maxQtyValue)

      await updateLinkOverrides.mutateAsync({
        itemId,
        optionId,
        priceAdjustmentOverride: priceOverride,
        isDefaultOverride: overrides?.isDefault,
        maxQuantityOverride: isNaN(maxQtyOverride ?? NaN) ? undefined : maxQtyOverride,
      })
      setEditingLinkedOptionId(null)
      setLinkedOptionOverrides((prev) => {
        const newValues = { ...prev }
        delete newValues[optionId]
        return newValues
      })
    } catch {
      // Error handled by hook
    }
  }

  // Handle unlinking an option
  const handleUnlinkOption = async (optionId: string) => {
    try {
      await unlinkOption.mutateAsync({
        itemId,
        optionId,
      })
    } catch {
      // Error handled by hook
    }
  }

  // Combined groups: item-specific + linked category groups
  // Type for combined groups that can be either item-specific or linked
  type CombinedGroup = {
    _id: string
    name: string
    description?: string
    min_selections: number
    max_selections: number
    is_active: boolean
    sort_order: number
    isLinkedGroup: boolean
    options: Array<ItemOption & { linkedOption?: LinkedOption }>
  }

  const combinedGroups = useMemo((): CombinedGroup[] => {
    // Convert option groups - both item-specific and category groups come from optionGroups
    // Category groups have is_category_group: true and their options have effective_* fields
    return optionGroups.map((g) => {
      const isCategoryGroup = (g as ItemOptionGroup & { is_category_group?: boolean }).is_category_group === true

      if (isCategoryGroup) {
        // For category groups, find the linked option data to get override information
        return {
          _id: g._id,
          name: g.name,
          description: g.description,
          min_selections: g.min_selections,
          max_selections: g.max_selections,
          is_active: g.is_active,
          sort_order: g.sort_order,
          isLinkedGroup: true,
          options: (g.options || []).map((o) => {
            // Find the linked option data for this option to get override info
            const linkedOpt = linkedOptions.find((lo) => lo._id === o._id)
            // Use effective values from API response
            const optionWithEffective = o as ItemOption & {
              effective_price_adjustment?: number
              effective_is_default?: boolean
              effective_max_quantity?: number
            }
            return {
              ...o,
              // Use effective values for display (already calculated by API)
              price_adjustment: optionWithEffective.effective_price_adjustment ?? o.price_adjustment,
              is_default: optionWithEffective.effective_is_default ?? o.is_default,
              max_quantity: optionWithEffective.effective_max_quantity ?? o.max_quantity,
              linkedOption: linkedOpt,
            }
          }),
        }
      }

      // Item-specific groups
      return {
        _id: g._id,
        name: g.name,
        description: g.description,
        min_selections: g.min_selections,
        max_selections: g.max_selections,
        is_active: g.is_active,
        sort_order: g.sort_order,
        isLinkedGroup: false,
        options: (g.options || []).map((o) => ({ ...o, linkedOption: undefined })),
      }
    })
  }, [optionGroups, linkedOptions])

  // Fetch item recipe to get base ingredients for option recipe editor
  const { recipe: itemRecipe } = useItemRecipe(itemId, selectedRestaurant?._id)

  // Base ingredients from item recipe (for REPLACE operations in option recipes)
  const baseIngredients = useMemo(() => {
    if (!itemRecipe?.items) return []
    return itemRecipe.items.map((item) => ({
      id: item.ingredientId as string,
      name: item.ingredientName,
      unit: item.ingredientUnit,
    }))
  }, [itemRecipe])

  // Translation management for groups
  const [groupTranslations, setGroupTranslations] = useState<TranslationData[]>([])
  const batchUpdateGroupTranslations = useBatchUpdateOptionGroupTranslations()

  // Translation management for options
  const [optionTranslations, setOptionTranslations] = useState<TranslationData[]>([])
  const batchUpdateOptionTranslations = useBatchUpdateOptionTranslations()

  // Fetch existing translations when group/option is selected
  const { translations: existingGroupTranslations } = useOptionGroupWithTranslations(
    selectedGroupForTranslation || "",
    selectedRestaurant?._id || "",
  )

  const { translations: existingOptionTranslations } = useOptionWithTranslations(
    selectedOptionForTranslation || "",
    selectedRestaurant?._id || "",
  )

  // Get supported languages from restaurant settings
  const supportedLanguages = (restaurant?.supported_languages as LanguageCode[]) || [DEFAULT_LANGUAGE]
  const defaultLanguage = (restaurant?.default_language as LanguageCode) || DEFAULT_LANGUAGE

  // Sensors for drag and drop
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  )

  // Use centralized hooks
  const { optionGroups: groups, isLoading } = useItemOptionGroupsConvex(itemId, {
    includeUnavailable: true,
  })
  const createGroup = useCreateOptionGroupConvex()
  const updateGroup = useUpdateOptionGroupConvex()
  const deleteGroup = useDeleteOptionGroupConvex()
  const createOption = useCreateOptionConvex()
  const updateOption = useUpdateOptionConvex()
  const deleteOption = useDeleteOptionConvex()
  const reorderGroups = useReorderOptionGroupsConvex()
  const reorderOptions = useReorderOptionsConvex()

  // Use ref to track previous groups to prevent infinite re-renders
  const previousGroupsRef = useRef<ItemOptionGroup[]>([])

  // Initialize local state when data loads
  useEffect(() => {
    if (groups && JSON.stringify(groups) !== JSON.stringify(previousGroupsRef.current)) {
      // Keep what is still being typed: the server knows nothing about drafts.
      setOptionGroups((prev) => [
        ...groups.map((group) => {
          const drafts = prev.find((p) => p._id === group._id)?.options?.filter((o) => isDraft(o._id)) ?? []
          return drafts.length > 0 ? { ...group, options: [...(group.options ?? []), ...drafts] } : group
        }),
        ...prev.filter((group) => isDraft(group._id)),
      ])
      previousGroupsRef.current = groups
    }
  }, [groups])

  // Translation handlers for groups
  const handleGroupTranslationChange = useCallback((languageCode: LanguageCode, field: "name" | "description", value: string) => {
    setGroupTranslations((prev) => {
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

  const handleGroupTranslationClear = useCallback((languageCode: LanguageCode) => {
    setGroupTranslations((prev) => prev.filter((t) => t.language_code !== languageCode))
  }, [])

  const openGroupTranslationDialog = (groupId: string) => {
    setSelectedGroupForTranslation(groupId)
    setGroupTranslationDialogOpen(true)
  }

  const closeGroupTranslationDialog = () => {
    setGroupTranslationDialogOpen(false)
    setSelectedGroupForTranslation(null)
    setGroupTranslations([])
  }

  const handleSaveGroupTranslations = async () => {
    if (!selectedGroupForTranslation) return

    const selectedGroup = optionGroups.find(g => g._id === selectedGroupForTranslation)
    if (!selectedGroup) return

    const translationsToSave = groupTranslations.filter(
      (t) => t.language_code !== defaultLanguage && (t.name || t.description)
    )

    if (translationsToSave.length > 0) {
      try {
        await batchUpdateGroupTranslations.mutateAsync({
          optionGroupId: selectedGroupForTranslation as Id<"item_option_groups">,
          translations: translationsToSave.map((t) => ({
            language_code: t.language_code as "es" | "en" | "fr" | "it" | "de" | "pt",
            name: t.name,
            description: t.description,
          })),
        })
        toast.success(t("toast.translationsSaved"))
      } catch (translationError) {
        console.error('Error saving group translations:', translationError)
        toast.error(t("toast.translationsError"))
      }
    }

    closeGroupTranslationDialog()
  }

  // Translation handlers for options
  const handleOptionTranslationChange = useCallback((languageCode: LanguageCode, field: "name" | "description", value: string) => {
    setOptionTranslations((prev) => {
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

  const handleOptionTranslationClear = useCallback((languageCode: LanguageCode) => {
    setOptionTranslations((prev) => prev.filter((t) => t.language_code !== languageCode))
  }, [])

  const openOptionTranslationDialog = (optionId: string) => {
    setSelectedOptionForTranslation(optionId)
    setOptionTranslationDialogOpen(true)
  }

  const closeOptionTranslationDialog = () => {
    setOptionTranslationDialogOpen(false)
    setSelectedOptionForTranslation(null)
    setOptionTranslations([])
  }

  // Recipe dialog handlers
  const openRecipeDialog = (option: ItemOption) => {
    setSelectedOptionForRecipe(option)
    setRecipeDialogOpen(true)
  }

  const closeRecipeDialog = () => {
    setRecipeDialogOpen(false)
    setSelectedOptionForRecipe(null)
  }

  const handleSaveOptionTranslations = async () => {
    if (!selectedOptionForTranslation) return

    let selectedOption: ItemOption | null = null
    for (const group of optionGroups) {
      const option = group.options?.find(o => o._id === selectedOptionForTranslation)
      if (option) {
        selectedOption = option
        break
      }
    }
    if (!selectedOption) return

    const translationsToSave = optionTranslations.filter(
      (t) => t.language_code !== defaultLanguage && (t.name || t.description)
    )

    if (translationsToSave.length > 0 && selectedOptionForTranslation) {
      try {
        await batchUpdateOptionTranslations.mutateAsync({
          optionId: selectedOptionForTranslation as Id<"item_options">,
          translations: translationsToSave.map((t) => ({
            language_code: t.language_code as "es" | "en" | "fr" | "it" | "de" | "pt",
            name: t.name,
            description: t.description,
          })),
        })
        toast.success(t("toast.translationsSaved"))
      } catch (translationError) {
        console.error('Error saving option translations:', translationError)
        toast.error(t("toast.translationsError"))
      }
    }

    closeOptionTranslationDialog()
  }

  // Load existing translations when dialogs open
  const groupTranslationsKey = useMemo(() => {
    if (!existingGroupTranslations?.length) return null
    return JSON.stringify(existingGroupTranslations.map(t => ({
      language_code: t.language_code,
      name: t.name,
      description: t.description,
    })))
  }, [existingGroupTranslations])

  useEffect(() => {
    if (groupTranslationDialogOpen && selectedGroupForTranslation && existingGroupTranslations && existingGroupTranslations.length > 0) {
      setGroupTranslations(
        existingGroupTranslations.map((t) => ({
          language_code: t.language_code as LanguageCode,
          name: t.name || "",
          description: t.description || "",
        }))
      )
    }
  }, [groupTranslationDialogOpen, selectedGroupForTranslation, groupTranslationsKey, existingGroupTranslations])

  const optionTranslationsKey = useMemo(() => {
    if (!existingOptionTranslations?.length) return null
    return JSON.stringify(existingOptionTranslations.map(t => ({
      language_code: t.language_code,
      name: t.name,
      description: t.description,
    })))
  }, [existingOptionTranslations])

  useEffect(() => {
    if (optionTranslationDialogOpen && selectedOptionForTranslation && existingOptionTranslations && existingOptionTranslations.length > 0) {
      setOptionTranslations(
        existingOptionTranslations.map((t) => ({
          language_code: t.language_code as LanguageCode,
          name: t.name || "",
          description: t.description || "",
        }))
      )
    }
  }, [optionTranslationDialogOpen, selectedOptionForTranslation, optionTranslationsKey, existingOptionTranslations])

  const generateTempId = () => `temp-${Date.now()}-${Math.random()}`

  const handleAddGroup = () => {
    const newGroup = {
      _id: generateTempId(),
      item_id: itemId as Id<"items">,
      name: '',
      description: '',
      min_selections: 0,
      max_selections: 1,
      sort_order: optionGroups.length,
      is_active: true,
      options: []
    } as unknown as ItemOptionGroup
    setOptionGroups([...optionGroups, newGroup])
    setEditingGroupId(newGroup._id)
    setExpandedGroups(new Set([...expandedGroups, newGroup._id]))
  }

  const handleAddOption = (groupId: string) => {
    const group = optionGroups.find(g => g._id === groupId)
    if (!group) return

    const newOption = {
      _id: generateTempId(),
      option_group_id: groupId as Id<"item_option_groups">,
      name: '',
      description: '',
      price_adjustment: 0,
      is_default: false,
      is_available: true,
      sort_order: group.options?.length || 0,
      max_quantity: 1
    } as unknown as ItemOption

    setOptionGroups(prev => prev.map(g => {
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

  const removeDraftOption = (optionId: string) =>
    setOptionGroups(prev => prev.map(g => ({ ...g, options: g.options?.filter(o => o._id !== optionId) })))

  const createDraftOption = async (option: ItemOption, groupId: Id<"item_option_groups">) => {
    await createOption.mutateAsync({
      groupId,
      name: option.name,
      description: option.description,
      priceAdjustment: option.price_adjustment,
      isDefault: option.is_default,
      isAvailable: option.is_available,
      sortOrder: option.sort_order,
      maxQuantity: option.max_quantity
    })
    removeDraftOption(option._id)
  }

  const updateSavedOption = (option: ItemOption) =>
    updateOption.mutateAsync({
      id: option._id as Id<"item_options">,
      name: option.name,
      description: option.description,
      priceAdjustment: option.price_adjustment,
      isDefault: option.is_default,
      isAvailable: option.is_available,
      maxQuantity: option.max_quantity
    })

  // Saves the group and every option typed inside it.
  const handleSaveGroup = async (group: ItemOptionGroup) => {
    if (!group.name.trim()) {
      toast.error(t("toast.groupNameRequired"))
      return
    }
    const drafts = (group.options ?? []).filter(o => isDraft(o._id) && (o.name.trim() || o.price_adjustment))
    const editedOption = group.options?.find(o => o._id === editingOptionId && !isDraft(o._id))
    if ([...drafts, ...(editedOption ? [editedOption] : [])].some(o => !o.name.trim())) {
      toast.error(t("toast.optionNameRequired"))
      return
    }

    let groupId: Id<"item_option_groups">
    try {
      if (isDraft(group._id)) {
        const createdGroup = await createGroup.mutateAsync({
          itemId: itemId as Id<"items">,
          name: group.name,
          description: group.description,
          minSelections: group.min_selections,
          maxSelections: group.max_selections,
          sortOrder: group.sort_order,
          isActive: group.is_active
        })
        if (!createdGroup) {
          toast.error(t("toast.groupSaveError"))
          return
        }
        groupId = createdGroup._id
        // The drafts move to the saved group, so a failure below keeps them.
        setOptionGroups(prev => {
          const moved = drafts.map(o => ({ ...o, option_group_id: createdGroup._id }))
          const rest = prev.filter(g => g._id !== group._id)
          return rest.some(g => g._id === createdGroup._id)
            ? rest.map(g => g._id === createdGroup._id ? { ...g, options: [...(g.options ?? []), ...moved] } : g)
            : [...rest, { ...createdGroup, options: moved }]
        })
        setExpandedGroups(prev => new Set([...prev, createdGroup._id]))
      } else {
        groupId = group._id as Id<"item_option_groups">
        await updateGroup.mutateAsync({
          id: groupId,
          name: group.name,
          description: group.description,
          minSelections: group.min_selections,
          maxSelections: group.max_selections,
          isActive: group.is_active
        })
      }
      setEditingGroupId(null)
    } catch {
      toast.error(t("toast.groupSaveError"))
      return
    }

    try {
      if (editedOption) await updateSavedOption(editedOption)
      for (const draft of drafts) await createDraftOption(draft, groupId)
      setEditingOptionId(null)
    } catch (error) {
      toast.error(t("toast.optionSaveError"))
      console.error('Failed to save option:', error)
    }
  }

  const handleSaveOption = async (option: ItemOption) => {
    if (!option.name.trim()) {
      toast.error(t("toast.optionNameRequired"))
      return
    }

    const group = optionGroups.find(g => g._id === option.option_group_id)
    if (group && isDraft(group._id)) {
      await handleSaveGroup(group)
      return
    }

    try {
      if (isDraft(option._id)) {
        await createDraftOption(option, option.option_group_id)
      } else {
        await updateSavedOption(option)
      }
      setEditingOptionId(null)
    } catch (error) {
      toast.error(t("toast.optionSaveError"))
      console.error('Failed to save option:', error)
    }
  }

  const handleDeleteGroup = async (groupId: string) => {
    if (groupId.startsWith('temp-')) {
      setOptionGroups(prev => prev.filter(g => g._id !== groupId))
    } else {
      const deletedGroup = optionGroups.find(g => g._id === groupId)
      if (!deletedGroup) return

      try {
        await deleteGroup.mutateAsync({ id: groupId as Id<"item_option_groups"> })

        const remainingGroups = optionGroups
          .filter(g => g._id !== groupId)
          .map((group, index) => ({
            ...group,
            sort_order: index
          }))

        setOptionGroups(remainingGroups)

        const groupIds = remainingGroups.map(g => g._id).filter(id => !id.startsWith('temp-'))
        if (groupIds.length > 0) {
          await reorderGroups.mutateAsync({ itemId: itemId as Id<"items">, orderedGroupIds: groupIds as Id<"item_option_groups">[] })
        }
      } catch (error) {
        toast.error(t("toast.groupDeleteError"))
        console.error('Failed to delete group:', error)
      }
    }
  }

  const handleDeleteOption = async (optionId: string, groupId: string) => {
    if (optionId.startsWith('temp-')) {
      setOptionGroups(prev => prev.map(group => {
        if (group._id === groupId) {
          const remainingOptions = (group.options || [])
            .filter(o => o._id !== optionId)
            .map((option, index) => ({
              ...option,
              sort_order: index
            }))

          return {
            ...group,
            options: remainingOptions
          }
        }
        return group
      }))
    } else {
      const group = optionGroups.find(g => g._id === groupId)
      if (!group) return

      try {
        await deleteOption.mutateAsync({ id: optionId as Id<"item_options"> })

        const remainingOptions = (group.options || [])
          .filter(o => o._id !== optionId)
          .map((option, index) => ({
            ...option,
            sort_order: index
          }))

        setOptionGroups(prev => prev.map(g =>
          g._id === groupId
            ? { ...g, options: remainingOptions }
            : g
        ))

        const optionIds = remainingOptions.map(o => o._id).filter(id => !id.startsWith('temp-'))
        if (optionIds.length > 0) {
          await reorderOptions.mutateAsync({ groupId: groupId as Id<"item_option_groups">, orderedOptionIds: optionIds as Id<"item_options">[] })
        }
      } catch (error) {
        toast.error(t("toast.optionDeleteError"))
        console.error('Failed to delete option:', error)
      }
    }
  }

  const onDragEndGroups = async (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return

    const oldIndex = optionGroups.findIndex(g => g._id === active.id)
    const newIndex = optionGroups.findIndex(g => g._id === over.id)

    const newGroups = arrayMove(optionGroups, oldIndex, newIndex)
    const updatedGroups = newGroups.map((group, index) => ({
      ...group,
      sort_order: index
    }))

    setOptionGroups(updatedGroups)

    const groupIds = updatedGroups.map(g => g._id).filter(id => !id.startsWith('temp-'))
    if (groupIds.length > 0) {
      try {
        await reorderGroups.mutateAsync({ itemId: itemId as Id<"items">, orderedGroupIds: groupIds as Id<"item_option_groups">[] })
      } catch (error) {
        toast.error(t("toast.reorderGroupsError"))
        console.error('Failed to reorder groups:', error)
        if (groups) {
          setOptionGroups(groups)
        }
      }
    }
  }

  const onDragEndOptions = async (groupId: string, event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return

    const group = optionGroups.find(g => g._id === groupId)
    if (!group) return

    const options = group.options || []
    const oldIndex = options.findIndex(o => o._id === active.id)
    const newIndex = options.findIndex(o => o._id === over.id)

    const newOptions = arrayMove(options, oldIndex, newIndex)
    const updatedOptions = newOptions.map((option, index) => ({
      ...option,
      sort_order: index
    }))

    setOptionGroups(prev => prev.map(g =>
      g._id === groupId
        ? { ...g, options: updatedOptions }
        : g
    ))

    const optionIds = updatedOptions.map(o => o._id).filter(id => !id.startsWith('temp-'))
    if (optionIds.length > 0) {
      try {
        await reorderOptions.mutateAsync({ groupId: groupId as Id<"item_option_groups">, orderedOptionIds: optionIds as Id<"item_options">[] })
      } catch (error) {
        toast.error(t("toast.reorderOptionsError"))
        console.error('Failed to reorder options:', error)
        if (groups) {
          const originalGroup = groups.find(g => g._id === groupId)
          if (originalGroup) {
            setOptionGroups(prev => prev.map(g =>
              g._id === groupId
                ? { ...g, options: originalGroup.options }
                : g
            ))
          }
        }
      }
    }
  }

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

  return (
    <ItemOptionsTabView
      hasCategoryOptions={hasCategoryOptions}
      categoryId={categoryId}
      categoryName={categoryName}
      itemId={itemId}
      itemName={itemName}
      t={t}
      handleAddGroup={handleAddGroup}
      isOrderingMode={isOrderingMode}
      setIsOrderingMode={setIsOrderingMode}
      isLoading={isLoading}
      combinedGroups={combinedGroups}
      sensors={sensors}
      optionGroups={optionGroups}
      onDragEndGroups={onDragEndGroups}
      editingGroupId={editingGroupId}
      expandedGroups={expandedGroups}
      toggleGroupExpansion={toggleGroupExpansion}
      SortableGroupRow={SortableGroupRow}
      handleSaveGroup={handleSaveGroup}
      setOptionGroups={setOptionGroups}
      setEditingGroupId={setEditingGroupId}
      openGroupTranslationDialog={openGroupTranslationDialog}
      handleDeleteGroup={handleDeleteGroup}
      handleAddOption={handleAddOption}
      onDragEndOptions={onDragEndOptions}
      SortableOptionRow={SortableOptionRow}
      editingLinkedOptionId={editingLinkedOptionId}
      setEditingLinkedOptionId={setEditingLinkedOptionId}
      linkedOptionOverrides={linkedOptionOverrides}
      setLinkedOptionOverrides={setLinkedOptionOverrides}
      handleSaveLinkedOptionOverrides={handleSaveLinkedOptionOverrides}
      editingOptionId={editingOptionId}
      setEditingOptionId={setEditingOptionId}
      priceInputValues={priceInputValues}
      setPriceInputValues={setPriceInputValues}
      handleSaveOption={handleSaveOption}
      openOptionTranslationDialog={openOptionTranslationDialog}
      isInventoryEnabled={isInventoryEnabled}
      openRecipeDialog={openRecipeDialog}
      handleUnlinkOption={handleUnlinkOption}
      handleDeleteOption={handleDeleteOption}
      groupTranslationDialogOpen={groupTranslationDialogOpen}
      setGroupTranslationDialogOpen={setGroupTranslationDialogOpen}
      selectedGroupForTranslation={selectedGroupForTranslation}
      groupTranslations={groupTranslations}
      handleGroupTranslationChange={handleGroupTranslationChange}
      handleGroupTranslationClear={handleGroupTranslationClear}
      supportedLanguages={supportedLanguages}
      defaultLanguage={defaultLanguage}
      closeGroupTranslationDialog={closeGroupTranslationDialog}
      handleSaveGroupTranslations={handleSaveGroupTranslations}
      optionTranslationDialogOpen={optionTranslationDialogOpen}
      setOptionTranslationDialogOpen={setOptionTranslationDialogOpen}
      selectedOptionForTranslation={selectedOptionForTranslation}
      optionTranslations={optionTranslations}
      handleOptionTranslationChange={handleOptionTranslationChange}
      handleOptionTranslationClear={handleOptionTranslationClear}
      closeOptionTranslationDialog={closeOptionTranslationDialog}
      handleSaveOptionTranslations={handleSaveOptionTranslations}
      recipeDialogOpen={recipeDialogOpen}
      setRecipeDialogOpen={setRecipeDialogOpen}
      selectedOptionForRecipe={selectedOptionForRecipe}
      baseIngredients={baseIngredients}
      closeRecipeDialog={closeRecipeDialog}
    />
  )
}

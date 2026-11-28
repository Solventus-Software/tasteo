"use client"
/* eslint-disable @typescript-eslint/no-explicit-any */
import React from "react"
import { DndContext, type DragEndEvent } from "@dnd-kit/core"
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { Doc } from "@/convex/_generated/dataModel"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Plus, GripVertical, Trash2, X, Save, ChevronDown, ChevronRight, Edit2, Languages, ChefHat } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { TranslationTabs, type TranslationData } from "./translations/translation-tabs"
import { OptionRecipeEditor } from "@/components/inventory/option-recipe-editor"
import { ItemOptionLinker } from "@/components/inventory/item-option-linker"
import { type LanguageCode } from "@/lib/types/languages"
import { type LinkedOption } from "@/lib/hooks/use-category-option-groups"
import { centsToEuros, formatCurrency, parseCurrencyInput } from "@/lib/utils/currency"

type ItemOption = Doc<"item_options">
type ItemOptionGroup = Doc<"item_option_groups"> & {
  options?: ItemOption[]
  translations?: Doc<"item_option_groups_translations">[]
}

type CombinedOption = {
  _id: string
  name: string
  description?: string
  price_adjustment: number
  max_quantity: number
  is_default: boolean
  is_available: boolean
  linkedOption?: LinkedOption
  calculated_cost?: number
  has_recipe?: boolean
}

type CombinedGroup = {
  _id: string
  name: string
  description?: string
  min_selections: number
  max_selections: number
  is_active: boolean
  isLinkedGroup?: boolean
  options?: CombinedOption[]
}

type SortableRowProps = {
  id: string
  children: React.ReactNode
  disabled?: boolean
}

type SensorsProp = React.ComponentProps<typeof DndContext>["sensors"]

type LinkedOptionOverride = {
  price?: string
  maxQty?: string
  isDefault?: boolean
}

interface ItemOptionsTabViewProps {
  hasCategoryOptions: boolean
  categoryId?: string
  categoryName?: string
  itemId: string
  itemName: string
  t: (...args: any[]) => string
  handleAddGroup: () => void
  isOrderingMode: boolean
  setIsOrderingMode: React.Dispatch<React.SetStateAction<boolean>>
  isLoading: boolean
  combinedGroups: CombinedGroup[]
  sensors: SensorsProp
  optionGroups: ItemOptionGroup[]
  onDragEndGroups: (event: DragEndEvent) => void
  editingGroupId: string | null
  expandedGroups: Set<string>
  toggleGroupExpansion: (groupId: string) => void
  SortableGroupRow: React.ComponentType<SortableRowProps>
  handleSaveGroup: (group: ItemOptionGroup) => Promise<void> | void
  setOptionGroups: React.Dispatch<React.SetStateAction<ItemOptionGroup[]>>
  setEditingGroupId: React.Dispatch<React.SetStateAction<string | null>>
  openGroupTranslationDialog: (groupId: string) => void
  handleDeleteGroup: (groupId: string) => Promise<void> | void
  handleAddOption: (groupId: string) => void
  onDragEndOptions: (groupId: string, event: DragEndEvent) => void
  SortableOptionRow: React.ComponentType<SortableRowProps>
  editingLinkedOptionId: string | null
  setEditingLinkedOptionId: React.Dispatch<React.SetStateAction<string | null>>
  linkedOptionOverrides: Record<string, LinkedOptionOverride>
  setLinkedOptionOverrides: React.Dispatch<React.SetStateAction<Record<string, LinkedOptionOverride>>>
  handleSaveLinkedOptionOverrides: (optionId: string) => Promise<void> | void
  editingOptionId: string | null
  setEditingOptionId: React.Dispatch<React.SetStateAction<string | null>>
  priceInputValues: Record<string, string>
  setPriceInputValues: React.Dispatch<React.SetStateAction<Record<string, string>>>
  handleSaveOption: (option: ItemOption) => Promise<void> | void
  openOptionTranslationDialog: (optionId: string) => void
  isInventoryEnabled: boolean
  openRecipeDialog: (option: ItemOption) => void
  handleUnlinkOption: (optionId: string) => Promise<void> | void
  handleDeleteOption: (optionId: string, groupId: string) => Promise<void> | void
  groupTranslationDialogOpen: boolean
  setGroupTranslationDialogOpen: React.Dispatch<React.SetStateAction<boolean>>
  selectedGroupForTranslation: string | null
  groupTranslations: TranslationData[]
  handleGroupTranslationChange: (languageCode: LanguageCode, field: "name" | "description", value: string) => void
  handleGroupTranslationClear: (languageCode: LanguageCode) => void
  supportedLanguages: LanguageCode[]
  defaultLanguage: LanguageCode
  closeGroupTranslationDialog: () => void
  handleSaveGroupTranslations: () => Promise<void> | void
  optionTranslationDialogOpen: boolean
  setOptionTranslationDialogOpen: React.Dispatch<React.SetStateAction<boolean>>
  selectedOptionForTranslation: string | null
  optionTranslations: TranslationData[]
  handleOptionTranslationChange: (languageCode: LanguageCode, field: "name" | "description", value: string) => void
  handleOptionTranslationClear: (languageCode: LanguageCode) => void
  closeOptionTranslationDialog: () => void
  handleSaveOptionTranslations: () => Promise<void> | void
  recipeDialogOpen: boolean
  setRecipeDialogOpen: React.Dispatch<React.SetStateAction<boolean>>
  selectedOptionForRecipe: ItemOption | null
  baseIngredients: Array<{ id: string; name: string; unit: string }>
  closeRecipeDialog: () => void
}

export function ItemOptionsTabView(props: ItemOptionsTabViewProps) {
  const { hasCategoryOptions, categoryId, categoryName, itemId, itemName, t, handleAddGroup, isOrderingMode, setIsOrderingMode, isLoading, combinedGroups, sensors, optionGroups, onDragEndGroups, editingGroupId, expandedGroups, toggleGroupExpansion, SortableGroupRow, handleSaveGroup, setOptionGroups, setEditingGroupId, openGroupTranslationDialog, handleDeleteGroup, handleAddOption, onDragEndOptions, SortableOptionRow, editingLinkedOptionId, setEditingLinkedOptionId, linkedOptionOverrides, setLinkedOptionOverrides, handleSaveLinkedOptionOverrides, editingOptionId, setEditingOptionId, priceInputValues, setPriceInputValues, handleSaveOption, openOptionTranslationDialog, isInventoryEnabled, openRecipeDialog, handleUnlinkOption, handleDeleteOption, groupTranslationDialogOpen, setGroupTranslationDialogOpen, selectedGroupForTranslation, groupTranslations, handleGroupTranslationChange, handleGroupTranslationClear, supportedLanguages, defaultLanguage, closeGroupTranslationDialog, handleSaveGroupTranslations, optionTranslationDialogOpen, setOptionTranslationDialogOpen, selectedOptionForTranslation, optionTranslations, handleOptionTranslationChange, handleOptionTranslationClear, closeOptionTranslationDialog, handleSaveOptionTranslations, recipeDialogOpen, setRecipeDialogOpen, selectedOptionForRecipe, baseIngredients, closeRecipeDialog } = props
  return (
    <div className="space-y-8">
      {hasCategoryOptions && categoryId && (
        <div className="space-y-4">
          <ItemOptionLinker
            itemId={itemId}
            categoryId={categoryId}
            categoryName={categoryName || ""}
          />
        </div>
      )}
      {hasCategoryOptions && (
        <div className="border-t border-border" />
      )}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-xl font-semibold text-foreground">{t("title")}</h3>
          <p className="text-muted-foreground mt-1">{itemName}</p>
        </div>
        <div className="flex items-center gap-3">
          <Button
            onClick={handleAddGroup}
            className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
          >
            <Plus className="mr-2 h-4 w-4" />
            {t("addGroup")}
          </Button>
          <Button
            variant={isOrderingMode ? "default" : "outline"}
            onClick={() => setIsOrderingMode(!isOrderingMode)}
            className={isOrderingMode ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25" : ""}
          >
            {isOrderingMode ? t("confirmOrder") : t("reorder")}
          </Button>
        </div>
      </div>
      <div className="space-y-4">
        {isLoading ? (
          <div className="text-center py-8 text-muted-foreground">{t("loading")}</div>
        ) : combinedGroups.length === 0 ? (
          <div className="text-center py-12 bg-muted/50 rounded-lg border border-border">
            <p className="text-muted-foreground mb-4">{t("empty.title")}</p>
            <Button onClick={handleAddGroup} variant="outline">
              <Plus className="mr-2 h-4 w-4" />
              {t("empty.addFirst")}
            </Button>
          </div>
        ) : (
          <DndContext sensors={sensors} onDragEnd={onDragEndGroups}>
            <SortableContext
              items={optionGroups.map(g => g._id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-4">
                {combinedGroups.map((group) => {
                  const isLinkedGroup = group.isLinkedGroup
                  const isEditing = !isLinkedGroup && editingGroupId === group._id
                  const isExpanded = expandedGroups.has(group._id)
                  const isPending = !isLinkedGroup && group._id.startsWith('temp-')
                  return (
                    <SortableGroupRow key={group._id} id={group._id} disabled={!isOrderingMode || isLinkedGroup}>
                      <Card className={`${isPending ? "border-2 border-dashed border-secondary/50" : ""} ${isLinkedGroup ? "border-secondary/30" : ""}`}>
                        <CardHeader
                          className={`${isExpanded || isEditing ? 'pb-3' : 'py-4'} ${!isEditing && !isExpanded ? 'cursor-pointer hover:bg-muted/50 transition-colors' : ''}`}
                          onClick={!isEditing && !isExpanded ? () => toggleGroupExpansion(group._id) : undefined}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 flex-1">
                              {isOrderingMode && !isPending && !isLinkedGroup && (
                                <GripVertical className="h-4 w-4 text-muted-foreground" />
                              )}
                              <Button
                                variant="ghost"
                                size="sm"
                                className="p-1 h-auto rounded-md"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  toggleGroupExpansion(group._id)
                                }}
                              >
                                {isExpanded ? (
                                  <ChevronDown className="h-4 w-4" />
                                ) : (
                                  <ChevronRight className="h-4 w-4" />
                                )}
                              </Button>
                              {isEditing ? (
                                <div className="flex-1">
                                  <Label htmlFor={`group-name-${group._id}`} className="text-sm font-medium mb-1 block">
                                    {t("group.nameLabel")}
                                  </Label>
                                  <Input
                                    id={`group-name-${group._id}`}
                                    value={group.name}
                                    onChange={(e) => setOptionGroups(prev =>
                                      prev.map(g => g._id === group._id
                                        ? { ...g, name: e.target.value }
                                        : g
                                      )
                                    )}
                                    placeholder={t("group.namePlaceholder")}
                                    className="max-w-xs"
                                    autoFocus
                                  />
                                </div>
                              ) : (
                                <div className="flex items-center gap-3">
                                  {!isExpanded && group.options && group.options.length > 0 && (
                                    <span className={`text-sm font-medium tabular-nums ${isLinkedGroup ? "text-secondary" : "text-muted-foreground"}`}>
                                      {group.options.length}
                                    </span>
                                  )}
                                  <div className="flex items-baseline gap-3">
                                    <span className="font-semibold text-base text-foreground">{group.name || t("group.untitled")}</span>
                                    <span className="text-xs text-muted-foreground/70 flex items-center gap-3">
                                      {isLinkedGroup && (
                                        <span className="text-secondary">{t("linkedOptions.categoryBadge")}</span>
                                      )}
                                      {group.min_selections === 0 && group.max_selections === 1 && (
                                        <span>{t("badges.optional")}</span>
                                      )}
                                      {group.min_selections === 1 && group.max_selections === 1 && (
                                        <span className="text-primary">{t("badges.required")}</span>
                                      )}
                                      {group.max_selections > 1 && (
                                        <span>{t("badges.multiple", { min: group.min_selections, max: group.max_selections })}</span>
                                      )}
                                      {!group.is_active && (
                                        <span className="text-muted-foreground/40 line-through">{t("badges.inactive")}</span>
                                      )}
                                    </span>
                                  </div>
                                </div>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              {isEditing ? (
                                <>
                                  <Button
                                    size="default"
                                    onClick={() => handleSaveGroup(group as unknown as ItemOptionGroup)}
                                    className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
                                  >
                                    <Save className="h-4 w-4 mr-2" />
                                    {t("group.save")}
                                  </Button>
                                  <Button
                                    size="default"
                                    variant="outline"
                                    onClick={() => {
                                      if (isPending) {
                                        setOptionGroups(prev => prev.filter(g => g._id !== group._id))
                                      }
                                      setEditingGroupId(null)
                                    }}
                                  >
                                    <X className="h-4 w-4 mr-2" />
                                    {t("group.cancel")}
                                  </Button>
                                </>
                              ) : !isLinkedGroup ? (
                                <>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      openGroupTranslationDialog(group._id)
                                    }}
                                    title={t("group.translations")}
                                  >
                                    <Languages className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setEditingGroupId(group._id)
                                    }}
                                  >
                                    <Edit2 className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      handleDeleteGroup(group._id)
                                    }}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </>
                              ) : null}
                            </div>
                          </div>
                        </CardHeader>
                        {isEditing && (
                          <CardContent>
                            <div className="space-y-6 mb-4 p-4 bg-muted/50 border border-border rounded-lg">
                              <div className="space-y-4">
                                <h4 className="text-sm font-semibold text-muted-foreground border-b border-border pb-2">{t("group.basicInfo")}</h4>
                                <div>
                                  <Label htmlFor={`group-desc-${group._id}`} className="text-sm font-medium">
                                    {t("group.descriptionLabel")}
                                  </Label>
                                  <Textarea
                                    id={`group-desc-${group._id}`}
                                    value={group.description || ''}
                                    onChange={(e) => setOptionGroups(prev =>
                                      prev.map(g => g._id === group._id
                                        ? { ...g, description: e.target.value }
                                        : g
                                      )
                                    )}
                                    placeholder={t("group.descriptionPlaceholder")}
                                    rows={2}
                                    className="mt-1"
                                  />
                                </div>
                              </div>
                              <div className="space-y-4">
                                <h4 className="text-sm font-semibold text-muted-foreground border-b border-border pb-2">{t("group.selectionRules")}</h4>
                                <div className="grid grid-cols-2 gap-4">
                                  <div>
                                    <Label htmlFor={`group-min-${group._id}`} className="text-sm font-medium">
                                      {t("group.minSelections")}
                                    </Label>
                                    <Input
                                      id={`group-min-${group._id}`}
                                      type="text"
                                      value={group.min_selections.toString()}
                                      onChange={(e) => {
                                        const value = e.target.value
                                        if (value === '' || /^\d+$/.test(value)) {
                                          setOptionGroups(prev =>
                                            prev.map(g => g._id === group._id
                                              ? { ...g, min_selections: parseInt(value) || 0 }
                                              : g
                                            )
                                          )
                                        }
                                      }}
                                      className="mt-1"
                                    />
                                    <p className="text-xs text-muted-foreground mt-1">
                                      {t("group.minSelectionsHelp")}
                                    </p>
                                  </div>
                                  <div>
                                    <Label htmlFor={`group-max-${group._id}`} className="text-sm font-medium">
                                      {t("group.maxSelections")}
                                    </Label>
                                    <Input
                                      id={`group-max-${group._id}`}
                                      type="text"
                                      value={group.max_selections.toString()}
                                      onChange={(e) => {
                                        const value = e.target.value
                                        if (value === '' || /^\d+$/.test(value)) {
                                          setOptionGroups(prev =>
                                            prev.map(g => g._id === group._id
                                              ? { ...g, max_selections: parseInt(value) || 1 }
                                              : g
                                            )
                                          )
                                        }
                                      }}
                                      className="mt-1"
                                    />
                                    <p className="text-xs text-muted-foreground mt-1">
                                      {t("group.maxSelectionsHelp")}
                                    </p>
                                  </div>
                                </div>
                              </div>
                              <div className="space-y-4">
                                <h4 className="text-sm font-semibold text-muted-foreground border-b border-border pb-2">{t("group.status")}</h4>
                                <div className="flex items-center gap-3">
                                  <Switch
                                    id={`group-active-${group._id}`}
                                    checked={group.is_active}
                                    onCheckedChange={(checked) => setOptionGroups(prev =>
                                      prev.map(g => g._id === group._id
                                        ? { ...g, is_active: checked }
                                        : g
                                      )
                                    )}
                                  />
                                  <div>
                                    <Label htmlFor={`group-active-${group._id}`} className="text-sm font-medium">
                                      {t("group.activeLabel")}
                                    </Label>
                                    <p className="text-xs text-muted-foreground">
                                      {t("group.activeHelp")}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </CardContent>
                        )}
                        {isExpanded && (
                          <CardContent>
                            <div className="space-y-2">
                              <div className="flex items-center justify-between mb-4">
                                <span className="text-base font-semibold text-foreground">{t("group.options")}</span>
                                {!isLinkedGroup && (
                                  <Button
                                    size="default"
                                    variant="outline"
                                    onClick={() => handleAddOption(group._id)}
                                  >
                                    <Plus className="mr-2 h-4 w-4" />
                                    {t("option.addOption")}
                                  </Button>
                                )}
                              </div>
                              <DndContext
                                sensors={sensors}
                                onDragEnd={(event) => onDragEndOptions(group._id, event)}
                              >
                                <SortableContext
                                  items={(group.options || []).map(o => o._id)}
                                  strategy={verticalListSortingStrategy}
                                >
                                  <div className="space-y-2">
                                    {(group.options || []).map((option) => {
                                      const linkedOpt = (option as ItemOption & { linkedOption?: LinkedOption }).linkedOption
                                      const isLinkedOpt = group.isLinkedGroup
                                      const isEditingOption = isLinkedOpt ? editingLinkedOptionId === option._id : editingOptionId === option._id
                                      const isPendingOption = !isLinkedOpt && option._id.startsWith('temp-')
                                      const hasOverride = isLinkedOpt && linkedOpt && linkedOpt.link && (
                                        linkedOpt.link.price_adjustment_override !== undefined ||
                                        linkedOpt.link.is_default_override !== undefined ||
                                        linkedOpt.link.max_quantity_override !== undefined
                                      )
                                      return (
                                        <SortableOptionRow
                                          key={option._id}
                                          id={option._id}
                                          disabled={!isOrderingMode || isLinkedOpt}
                                        >
                                          <div className={`p-3 border rounded-lg ${
                                            isPendingOption
                                              ? 'border-dashed border-secondary/50 bg-secondary/5'
                                              : hasOverride
                                                ? 'bg-primary/5 border-primary/20'
                                                : 'bg-muted/50 border-border'
                                          }`}>
                                            {isEditingOption && isLinkedOpt && (!linkedOpt || !linkedOpt.link) ? (
                                              /* Loading state for linked option edit */
                                              <div className="p-3 bg-card border border-border rounded-lg">
                                                <p className="text-sm text-muted-foreground">{t("linkedOptions.loading")}</p>
                                              </div>
                                            ) : isEditingOption && isLinkedOpt && linkedOpt && linkedOpt.link ? (
                                              /* Linked Option Override Edit Form */
                                              <div className="space-y-4 p-3 bg-card border border-border rounded-lg">
                                                <div className="space-y-3">
                                                  <h5 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                                                    {t("linkedOptions.customize")}
                                                  </h5>
                                                  <p className="text-xs text-muted-foreground">
                                                    {t("linkedOptions.customizeDescription", { name: option.name })}
                                                  </p>
                                                  <div className="grid grid-cols-2 gap-3">
                                                    <div>
                                                      <Label htmlFor={`linked-option-price-${option._id}`} className="text-sm font-medium">
                                                        {t("option.priceLabel")}
                                                      </Label>
                                                      <Input
                                                        id={`linked-option-price-${option._id}`}
                                                        type="text"
                                                        value={linkedOptionOverrides[option._id]?.price ?? ''}
                                                        onChange={(e) => {
                                                          const value = e.target.value
                                                          if (value === '' || /^-?\d*[.,]?\d*$/.test(value)) {
                                                            setLinkedOptionOverrides((prev) => ({
                                                              ...prev,
                                                              [option._id]: {
                                                                ...prev[option._id],
                                                                price: value,
                                                              },
                                                            }))
                                                          }
                                                        }}
                                                        placeholder={centsToEuros(linkedOpt.price_adjustment).toString()}
                                                        className="mt-1"
                                                      />
                                                      <p className="text-xs text-muted-foreground mt-1">
                                                        {t("linkedOptions.originalPrice")}: {formatCurrency(linkedOpt.price_adjustment)}
                                                      </p>
                                                    </div>
                                                    <div>
                                                      <Label htmlFor={`linked-option-max-qty-${option._id}`} className="text-sm font-medium">
                                                        {t("option.maxQtyLabel")}
                                                      </Label>
                                                      <Input
                                                        id={`linked-option-max-qty-${option._id}`}
                                                        type="text"
                                                        value={linkedOptionOverrides[option._id]?.maxQty ?? ''}
                                                        onChange={(e) => {
                                                          const value = e.target.value
                                                          if (value === '' || /^\d*$/.test(value)) {
                                                            setLinkedOptionOverrides((prev) => ({
                                                              ...prev,
                                                              [option._id]: {
                                                                ...prev[option._id],
                                                                maxQty: value,
                                                              },
                                                            }))
                                                          }
                                                        }}
                                                        placeholder={linkedOpt.max_quantity.toString()}
                                                        className="mt-1"
                                                      />
                                                      <p className="text-xs text-muted-foreground mt-1">
                                                        {t("linkedOptions.originalMaxQty")}: {linkedOpt.max_quantity}
                                                      </p>
                                                    </div>
                                                  </div>
                                                  <div className="flex items-center gap-2">
                                                    <Switch
                                                      id={`linked-option-default-${option._id}`}
                                                      checked={linkedOptionOverrides[option._id]?.isDefault ?? false}
                                                      onCheckedChange={(checked) => {
                                                        setLinkedOptionOverrides((prev) => ({
                                                          ...prev,
                                                          [option._id]: {
                                                            ...prev[option._id],
                                                            isDefault: checked,
                                                          },
                                                        }))
                                                      }}
                                                    />
                                                    <Label htmlFor={`linked-option-default-${option._id}`} className="text-sm">
                                                      {t("option.defaultLabel")}
                                                    </Label>
                                                  </div>
                                                </div>
                                                <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
                                                  <Button
                                                    size="default"
                                                    variant="outline"
                                                    onClick={() => {
                                                      setEditingLinkedOptionId(null)
                                                      setLinkedOptionOverrides((prev) => {
                                                        const newValues = { ...prev }
                                                        delete newValues[option._id]
                                                        return newValues
                                                      })
                                                    }}
                                                  >
                                                    <X className="h-4 w-4 mr-2" />
                                                    {t("option.cancel")}
                                                  </Button>
                                                  <Button
                                                    size="default"
                                                    onClick={() => handleSaveLinkedOptionOverrides(option._id)}
                                                    className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
                                                  >
                                                    <Save className="h-4 w-4 mr-2" />
                                                    {t("option.save")}
                                                  </Button>
                                                </div>
                                              </div>
                                            ) : isEditingOption && !isLinkedOpt ? (
                                              /* Item-Specific Option Edit Form */
                                              <div className="space-y-4 p-3 bg-card border border-border rounded-lg">
                                                <div className="space-y-3">
                                                  <h5 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{t("option.basicInfo")}</h5>
                                                  <div className="grid grid-cols-2 gap-3">
                                                    <div>
                                                      <Label htmlFor={`option-name-${option._id}`} className="text-sm font-medium">
                                                        {t("option.nameLabel")}
                                                      </Label>
                                                      <Input
                                                        id={`option-name-${option._id}`}
                                                        value={option.name}
                                                        onChange={(e) => setOptionGroups(prev =>
                                                          prev.map(g => g._id === group._id
                                                            ? {
                                                                ...g,
                                                                options: g.options?.map(o =>
                                                                  o._id === option._id
                                                                    ? { ...o, name: e.target.value }
                                                                    : o
                                                                )
                                                              }
                                                            : g
                                                          )
                                                        )}
                                                        placeholder={t("option.namePlaceholder")}
                                                        className="mt-1"
                                                        autoFocus
                                                      />
                                                    </div>
                                                    <div>
                                                      <Label htmlFor={`option-price-${option._id}`} className="text-sm font-medium">
                                                        {t("option.priceLabel")}
                                                      </Label>
                                                      <Input
                                                        id={`option-price-${option._id}`}
                                                        type="text"
                                                        value={priceInputValues[option._id] ?? (option.price_adjustment === 0 ? '' : centsToEuros(option.price_adjustment).toString())}
                                                        onChange={(e) => {
                                                          const value = e.target.value
                                                          if (value === '' || /^-?\d*[.,]?\d*$/.test(value)) {
                                                            setPriceInputValues(prev => ({
                                                              ...prev,
                                                              [option._id]: value
                                                            }))
                                                            setOptionGroups(prev =>
                                                              prev.map(g => g._id === group._id
                                                                ? {
                                                                    ...g,
                                                                    options: g.options?.map(o =>
                                                                      o._id === option._id
                                                                        ? {
                                                                            ...o,
                                                                            price_adjustment: parseCurrencyInput(value)
                                                                          }
                                                                        : o
                                                                    )
                                                                  }
                                                                : g
                                                              )
                                                            )
                                                          }
                                                        }}
                                                        onBlur={(e) => {
                                                          const value = e.target.value
                                                          if (value === '' || value === '.' || value === ',' || value === '-' || value === '-.') {
                                                            setPriceInputValues(prev => ({
                                                              ...prev,
                                                              [option._id]: ''
                                                            }))
                                                          } else {
                                                            setPriceInputValues(prev => {
                                                              const newValues = { ...prev }
                                                              delete newValues[option._id]
                                                              return newValues
                                                            })
                                                          }
                                                        }}
                                                        placeholder="0.00"
                                                        className="mt-1"
                                                      />
                                                    </div>
                                                  </div>
                                                  <div>
                                                    <Label htmlFor={`option-desc-${option._id}`} className="text-sm font-medium">
                                                      {t("option.descriptionLabel")}
                                                    </Label>
                                                    <Textarea
                                                      id={`option-desc-${option._id}`}
                                                      value={option.description || ''}
                                                      onChange={(e) => setOptionGroups(prev =>
                                                        prev.map(g => g._id === group._id
                                                          ? {
                                                              ...g,
                                                              options: g.options?.map(o =>
                                                                o._id === option._id
                                                                  ? { ...o, description: e.target.value }
                                                                  : o
                                                              )
                                                            }
                                                          : g
                                                        )
                                                      )}
                                                      placeholder={t("option.descriptionPlaceholder")}
                                                      rows={1}
                                                      className="mt-1"
                                                    />
                                                  </div>
                                                </div>
                                                <div className="space-y-3">
                                                  <h5 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{t("option.configuration")}</h5>
                                                  <div className="grid grid-cols-2 gap-3">
                                                    <div>
                                                      <Label htmlFor={`option-max-qty-${option._id}`} className="text-sm font-medium">
                                                        {t("option.maxQtyLabel")}
                                                      </Label>
                                                      <Input
                                                        id={`option-max-qty-${option._id}`}
                                                        type="text"
                                                        value={option.max_quantity.toString()}
                                                        onChange={(e) => {
                                                          const value = e.target.value
                                                          if (value === '' || /^\d+$/.test(value)) {
                                                            setOptionGroups(prev =>
                                                              prev.map(g => g._id === group._id
                                                                ? {
                                                                    ...g,
                                                                    options: g.options?.map(o =>
                                                                      o._id === option._id
                                                                        ? { ...o, max_quantity: parseInt(value) || 1 }
                                                                        : o
                                                                    )
                                                                  }
                                                                : g
                                                              )
                                                            )
                                                          }
                                                        }}
                                                        placeholder="1"
                                                        className="mt-1"
                                                      />
                                                    </div>
                                                    <div className="flex items-center justify-center">
                                                      <div className="space-y-2">
                                                        <div className="flex items-center gap-2">
                                                          <Switch
                                                            id={`option-default-${option._id}`}
                                                            checked={option.is_default}
                                                            onCheckedChange={(checked) => setOptionGroups(prev =>
                                                              prev.map(g => g._id === group._id
                                                                ? {
                                                                    ...g,
                                                                    options: g.options?.map(o =>
                                                                      o._id === option._id
                                                                        ? { ...o, is_default: checked }
                                                                        : o
                                                                    )
                                                                  }
                                                                : g
                                                              )
                                                            )}
                                                          />
                                                          <Label htmlFor={`option-default-${option._id}`} className="text-sm">
                                                            {t("option.defaultLabel")}
                                                          </Label>
                                                        </div>
                                                        <div className="flex items-center gap-2">
                                                          <Switch
                                                            id={`option-available-${option._id}`}
                                                            checked={option.is_available}
                                                            onCheckedChange={(checked) => setOptionGroups(prev =>
                                                              prev.map(g => g._id === group._id
                                                                ? {
                                                                    ...g,
                                                                    options: g.options?.map(o =>
                                                                      o._id === option._id
                                                                        ? { ...o, is_available: checked }
                                                                        : o
                                                                    )
                                                                  }
                                                                : g
                                                              )
                                                            )}
                                                          />
                                                          <Label htmlFor={`option-available-${option._id}`} className="text-sm">
                                                            {t("option.availableLabel")}
                                                          </Label>
                                                        </div>
                                                      </div>
                                                    </div>
                                                  </div>
                                                </div>
                                                <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
                                                  <Button
                                                    size="default"
                                                    variant="outline"
                                                    onClick={() => {
                                                      if (isPendingOption) {
                                                        setOptionGroups(prev =>
                                                          prev.map(g => g._id === group._id
                                                            ? {
                                                                ...g,
                                                                options: g.options?.filter(o => o._id !== option._id)
                                                              }
                                                            : g
                                                          )
                                                        )
                                                      }
                                                      setEditingOptionId(null)
                                                    }}
                                                  >
                                                    <X className="h-4 w-4 mr-2" />
                                                    {t("option.cancel")}
                                                  </Button>
                                                  <Button
                                                    size="default"
                                                    onClick={() => handleSaveOption(option as ItemOption)}
                                                    className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
                                                  >
                                                    <Save className="h-4 w-4 mr-2" />
                                                    {t("option.save")}
                                                  </Button>
                                                </div>
                                              </div>
                                            ) : (
                                              /* Non-editing display */
                                              <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-2 flex-1">
                                                  {isOrderingMode && !isPendingOption && !isLinkedOpt && (
                                                    <GripVertical className="h-3 w-3 text-muted-foreground" />
                                                  )}
                                                  <div className="flex-1">
                                                    <div className="flex items-baseline gap-3 mb-1">
                                                      <span className={`font-medium text-sm ${!option.is_available ? 'text-muted-foreground/50 line-through' : 'text-foreground'}`}>
                                                        {option.name || t("option.untitled")}
                                                      </span>
                                                      {option.price_adjustment !== 0 && (
                                                        <span className={`text-xs font-medium tabular-nums ${
                                                          option.price_adjustment > 0 ? 'text-success' : 'text-primary'
                                                        }`}>
                                                          {option.price_adjustment > 0 ? '+' : ''}{formatCurrency(option.price_adjustment)}
                                                        </span>
                                                      )}
                                                      {option.has_recipe && option.calculated_cost !== undefined && option.calculated_cost > 0 && (
                                                        <span className={`text-[11px] tabular-nums ${
                                                          (option.price_adjustment - option.calculated_cost) >= 0 ? 'text-success/70' : 'text-primary/70'
                                                        }`}>
                                                          {(option.price_adjustment - option.calculated_cost) >= 0 ? '+' : ''}{formatCurrency(option.price_adjustment - option.calculated_cost)} {t("badges.margin")}
                                                        </span>
                                                      )}
                                                      {(option.is_default || option.max_quantity > 1 || hasOverride) && (
                                                        <span className="text-[11px] text-muted-foreground/70 flex items-center gap-2">
                                                          {option.is_default && (
                                                            <span>{t("badges.default")}</span>
                                                          )}
                                                          {option.max_quantity > 1 && (
                                                            <span>{t("badges.maxQty", { qty: option.max_quantity })}</span>
                                                          )}
                                                          {hasOverride && (
                                                            <span className="text-primary">{t("linkedOptions.customizedBadge")}</span>
                                                          )}
                                                        </span>
                                                      )}
                                                    </div>
                                                    {option.description && (
                                                      <p className="text-xs text-muted-foreground">
                                                        {option.description}
                                                      </p>
                                                    )}
                                                  </div>
                                                </div>
                                                <div className="flex items-center gap-1">
                                                  {!isLinkedOpt && (
                                                    <>
                                                      <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        onClick={() => openOptionTranslationDialog(option._id)}
                                                        title={t("option.translations")}
                                                      >
                                                        <Languages className="h-3 w-3" />
                                                      </Button>
                                                      {isInventoryEnabled && !isPendingOption && (
                                                        <Button
                                                          size="sm"
                                                          variant="ghost"
                                                          onClick={() => openRecipeDialog(option as ItemOption)}
                                                          title={t("option.recipe")}
                                                        >
                                                          <ChefHat className="h-3 w-3" />
                                                        </Button>
                                                      )}
                                                    </>
                                                  )}
                                                  <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    onClick={() => {
                                                      if (isLinkedOpt && linkedOpt) {
                                                        setLinkedOptionOverrides((prev) => ({
                                                          ...prev,
                                                          [option._id]: {
                                                            price: linkedOpt.link.price_adjustment_override !== undefined
                                                              ? centsToEuros(linkedOpt.link.price_adjustment_override).toString()
                                                              : '',
                                                            maxQty: linkedOpt.link.max_quantity_override?.toString() ?? '',
                                                            isDefault: linkedOpt.link.is_default_override ?? linkedOpt.is_default,
                                                          },
                                                        }))
                                                        setEditingLinkedOptionId(option._id)
                                                      } else {
                                                        setEditingOptionId(option._id)
                                                      }
                                                    }}
                                                    title={isLinkedOpt ? t("linkedOptions.customize") : undefined}
                                                  >
                                                    <Edit2 className="h-3 w-3" />
                                                  </Button>
                                                  <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    onClick={() => {
                                                      if (isLinkedOpt) {
                                                        handleUnlinkOption(option._id)
                                                      } else {
                                                        handleDeleteOption(option._id, group._id)
                                                      }
                                                    }}
                                                    title={isLinkedOpt ? t("linkedOptions.unlink") : undefined}
                                                  >
                                                    <Trash2 className="h-3 w-3" />
                                                  </Button>
                                                </div>
                                              </div>
                                            )}
                                          </div>
                                        </SortableOptionRow>
                                      )
                                    })}
                                  </div>
                                </SortableContext>
                              </DndContext>
                            </div>
                          </CardContent>
                        )}
                      </Card>
                    </SortableGroupRow>
                  )
                })}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </div>
      <Dialog open={groupTranslationDialogOpen} onOpenChange={setGroupTranslationDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("translationDialog.groupTitle")}</DialogTitle>
            <DialogDescription>
              {selectedGroupForTranslation && optionGroups.find(g => g._id === selectedGroupForTranslation)?.name}
            </DialogDescription>
          </DialogHeader>
          {selectedGroupForTranslation && (
            <div className="space-y-4">
              <TranslationTabs
                defaultName={optionGroups.find(g => g._id === selectedGroupForTranslation)?.name || ""}
                defaultDescription={optionGroups.find(g => g._id === selectedGroupForTranslation)?.description || ""}
                onDefaultNameChange={() => {}}
                onDefaultDescriptionChange={() => {}}
                translations={groupTranslations}
                onTranslationChange={handleGroupTranslationChange}
                onTranslationClear={handleGroupTranslationClear}
                supportedLanguages={supportedLanguages}
                defaultLanguage={defaultLanguage}
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={closeGroupTranslationDialog}>
              {t("translationDialog.cancel")}
            </Button>
            <Button onClick={handleSaveGroupTranslations}>
              {t("translationDialog.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={optionTranslationDialogOpen} onOpenChange={setOptionTranslationDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("translationDialog.optionTitle")}</DialogTitle>
            <DialogDescription>
              {selectedOptionForTranslation && (() => {
                for (const group of optionGroups) {
                  const option = group.options?.find(o => o._id === selectedOptionForTranslation)
                  if (option) return option.name
                }
                return ""
              })()}
            </DialogDescription>
          </DialogHeader>
          {selectedOptionForTranslation && (() => {
            let selectedOption: ItemOption | null = null
            for (const group of optionGroups) {
              const option = group.options?.find(o => o._id === selectedOptionForTranslation)
              if (option) {
                selectedOption = option
                break
              }
            }
            return selectedOption ? (
              <div className="space-y-4">
                <TranslationTabs
                  defaultName={selectedOption.name || ""}
                  defaultDescription={selectedOption.description || ""}
                  onDefaultNameChange={() => {}}
                  onDefaultDescriptionChange={() => {}}
                  translations={optionTranslations}
                  onTranslationChange={handleOptionTranslationChange}
                  onTranslationClear={handleOptionTranslationClear}
                  supportedLanguages={supportedLanguages}
                  defaultLanguage={defaultLanguage}
                />
              </div>
            ) : null
          })()}
          <DialogFooter>
            <Button variant="outline" onClick={closeOptionTranslationDialog}>
              {t("translationDialog.cancel")}
            </Button>
            <Button onClick={handleSaveOptionTranslations}>
              {t("translationDialog.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
              baseIngredients={baseIngredients}
              onClose={closeRecipeDialog}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

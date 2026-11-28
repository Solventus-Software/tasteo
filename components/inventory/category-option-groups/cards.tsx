"use client"

import { ReactNode, useEffect } from "react"
import { useTranslations } from "next-intl"
import { DndContext, DragEndEvent, useSensors } from "@dnd-kit/core"
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import {
  ChevronDown,
  ChevronRight,
  ChefHat,
  Edit2,
  GripVertical,
  Languages,
  Link as LinkIcon,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react"
import { useCategoryGroupWithOptions, useItemsLinkedToOption } from "@/lib/hooks/use-category-option-groups"
import { LocalOption, LocalOptionGroup } from "./types"

function SortableGroupRow({
  id,
  children,
  disabled,
}: {
  id: string
  children: ReactNode
  disabled?: boolean
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled })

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

function SortableOptionRow({
  id,
  children,
  disabled,
}: {
  id: string
  children: ReactNode
  disabled?: boolean
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled })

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

export function LinkedItemsDialog({
  open,
  onOpenChange,
  optionId,
  optionName,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  optionId: string | null
  optionName: string
}) {
  const t = useTranslations("categoryOptions")
  const { items, isLoading } = useItemsLinkedToOption(optionId ?? undefined)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[60vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("linkedItems.title")}</DialogTitle>
          <DialogDescription>{t("linkedItems.description", { optionName })}</DialogDescription>
        </DialogHeader>

        <div className="space-y-2 py-4">
          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">{t("linkedItems.empty")}</p>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => (
                <li key={item._id} className="flex items-baseline gap-3 p-2 rounded-lg bg-muted">
                  <span className="text-sm font-medium">{item.name}</span>
                  {item.link.price_adjustment_override !== undefined && (
                    <span className="text-[11px] text-primary">{t("linkedItems.customPrice")}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

interface GroupCardProps {
  group: LocalOptionGroup
  isEditing: boolean
  isExpanded: boolean
  isOrderingMode: boolean
  isInventoryEnabled: boolean
  editingOptionId: string | null
  priceInputValues: Record<string, string>
  sensors: ReturnType<typeof useSensors>
  onToggleExpand: () => void
  onEdit: () => void
  onSave: () => void
  onCancel: () => void
  onDelete: () => void
  onAddOption: () => void
  onEditOption: (optionId: string) => void
  onSaveOption: (option: LocalOption) => void
  onCancelOption: (optionId: string, isTemp: boolean) => void
  onDeleteOption: (optionId: string) => void
  onViewLinkedItems: (optionId: string, optionName: string) => void
  onOpenRecipe: (option: LocalOption) => void
  onOpenGroupTranslation: () => void
  onOpenOptionTranslation: (option: LocalOption) => void
  onDragEndOptions: (event: DragEndEvent) => void
  onUpdateGroup: (updates: Partial<LocalOptionGroup>) => void
  onUpdateOption: (optionId: string, updates: Partial<LocalOption>) => void
  onPriceInputChange: (optionId: string, value: string) => void
  onPriceInputClear: (optionId: string) => void
}

export function GroupCard({
  group,
  isEditing,
  isExpanded,
  isOrderingMode,
  isInventoryEnabled,
  editingOptionId,
  priceInputValues,
  sensors,
  onToggleExpand,
  onEdit,
  onSave,
  onCancel,
  onDelete,
  onAddOption,
  onEditOption,
  onSaveOption,
  onCancelOption,
  onDeleteOption,
  onViewLinkedItems,
  onOpenRecipe,
  onOpenGroupTranslation,
  onOpenOptionTranslation,
  onDragEndOptions,
  onUpdateGroup,
  onUpdateOption,
  onPriceInputChange,
  onPriceInputClear,
}: GroupCardProps) {
  const t = useTranslations("categoryOptions")

  const { group: groupWithOptions, isLoading: isLoadingOptions } = useCategoryGroupWithOptions(
    isExpanded && !group.isTemp ? group._id : undefined,
    true
  )

  useEffect(() => {
    if (groupWithOptions && groupWithOptions.options && !group.isTemp) {
      const serverOptions = groupWithOptions.options.map((o) => ({
        _id: o._id,
        option_group_id: o.option_group_id,
        name: o.name,
        description: o.description,
        price_adjustment: o.price_adjustment_euros,
        is_default: o.is_default,
        is_available: o.is_available,
        max_quantity: o.max_quantity,
        sort_order: o.sort_order,
        isTemp: false,
      }))

      const tempOptions = group.options.filter((o) => o.isTemp)
      if (JSON.stringify(serverOptions) !== JSON.stringify(group.options.filter((o) => !o.isTemp))) {
        onUpdateGroup({ options: [...serverOptions, ...tempOptions] })
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupWithOptions, group.isTemp])

  const isPending = group.isTemp

  return (
    <SortableGroupRow id={group._id} disabled={!isOrderingMode}>
      <Card className={isPending ? "border-2 border-dashed border-blue-300" : ""}>
        <CardHeader
          className={`${isExpanded || isEditing ? "pb-3" : "py-4"} ${!isEditing && !isExpanded ? "cursor-pointer hover:bg-muted/50 transition-colors" : ""}`}
          onClick={!isEditing && !isExpanded ? onToggleExpand : undefined}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 flex-1">
              {isOrderingMode && !isPending && <GripVertical className="h-4 w-4 text-muted-foreground" />}
              <Button
                variant="ghost"
                size="sm"
                className={`p-1 h-auto rounded-md transition-colors ${
                  !isEditing ? "hover:bg-muted text-muted-foreground hover:text-foreground" : "text-muted-foreground"
                }`}
                onClick={(e) => {
                  e.stopPropagation()
                  onToggleExpand()
                }}
              >
                {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              </Button>
              {isEditing ? (
                <div className="flex-1">
                  <Label htmlFor={`group-name-${group._id}`} className="text-sm font-medium mb-1 block">
                    {t("group.nameLabel")}
                  </Label>
                  <Input
                    id={`group-name-${group._id}`}
                    value={group.name}
                    onChange={(e) => onUpdateGroup({ name: e.target.value })}
                    placeholder={t("group.namePlaceholder")}
                    className="max-w-xs bg-background"
                    autoFocus
                  />
                  <p className="text-xs text-muted-foreground mt-1">{t("group.nameHint")}</p>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  {!isExpanded && group.options && group.options.length > 0 && (
                    <span className="text-sm font-medium tabular-nums text-muted-foreground">{group.options.length}</span>
                  )}
                  <div className="flex items-baseline gap-3">
                    <span className="font-semibold text-base">{group.name || t("group.untitled")}</span>
                    <span className="text-xs text-muted-foreground/70 flex items-center gap-3">
                      {group.min_selections === 0 && group.max_selections === 1 && <span>{t("badges.optional")}</span>}
                      {group.min_selections === 1 && group.max_selections === 1 && (
                        <span className="text-primary">{t("badges.required")}</span>
                      )}
                      {group.max_selections > 1 && (
                        <span>{t("badges.multiple", { min: group.min_selections, max: group.max_selections })}</span>
                      )}
                      {!group.is_active && <span className="text-muted-foreground/40 line-through">{t("badges.inactive")}</span>}
                    </span>
                  </div>
                </div>
              )}
            </div>
            <div className="flex items-center gap-1">
              {isEditing ? (
                <>
                  <Button size="default" onClick={onSave} className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 px-6 h-10">
                    <Save className="h-4 w-4 mr-2" />
                    {t("common.save")}
                  </Button>
                  <Button size="default" variant="outline" onClick={onCancel} className="px-6 h-10">
                    <X className="h-4 w-4 mr-2" />
                    {t("common.cancel")}
                  </Button>
                </>
              ) : (
                <>
                  {!isPending && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpenGroupTranslation()
                      }}
                      title={t("translations.group")}
                    >
                      <Languages className="h-4 w-4" />
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={(e) => {
                      e.stopPropagation()
                      onEdit()
                    }}
                  >
                    <Edit2 className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={(e) => {
                      e.stopPropagation()
                      onDelete()
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </>
              )}
            </div>
          </div>
        </CardHeader>

        {isEditing && (
          <CardContent>
            <div className="space-y-6 mb-4 p-4 bg-muted/50 border rounded-lg">
              <div className="space-y-4">
                <h4 className="text-sm font-semibold text-foreground border-b pb-2">{t("group.basicInfo")}</h4>
                <div>
                  <Label htmlFor={`group-desc-${group._id}`} className="text-sm font-medium">
                    {t("group.descriptionLabel")}
                  </Label>
                  <Textarea
                    id={`group-desc-${group._id}`}
                    value={group.description || ""}
                    onChange={(e) => onUpdateGroup({ description: e.target.value })}
                    placeholder={t("group.descriptionPlaceholder")}
                    rows={2}
                    className="bg-background mt-1"
                  />
                  <p className="text-xs text-muted-foreground mt-1">{t("group.descriptionHint")}</p>
                </div>
              </div>

              <div className="space-y-4">
                <h4 className="text-sm font-semibold text-foreground border-b pb-2">{t("group.selectionRules")}</h4>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor={`group-min-${group._id}`} className="text-sm font-medium">
                      {t("group.minSelectionsLabel")}
                    </Label>
                    <Input
                      id={`group-min-${group._id}`}
                      type="text"
                      value={group.min_selections.toString()}
                      onChange={(e) => {
                        const value = e.target.value
                        if (value === "" || /^\d+$/.test(value)) {
                          onUpdateGroup({ min_selections: parseInt(value) || 0 })
                        }
                      }}
                      className="bg-background mt-1"
                    />
                    <p className="text-xs text-muted-foreground mt-1">{t("group.minSelectionsHint")}</p>
                  </div>
                  <div>
                    <Label htmlFor={`group-max-${group._id}`} className="text-sm font-medium">
                      {t("group.maxSelectionsLabel")}
                    </Label>
                    <Input
                      id={`group-max-${group._id}`}
                      type="text"
                      value={group.max_selections.toString()}
                      onChange={(e) => {
                        const value = e.target.value
                        if (value === "" || /^\d+$/.test(value)) {
                          onUpdateGroup({ max_selections: parseInt(value) || 1 })
                        }
                      }}
                      className="bg-background mt-1"
                    />
                    <p className="text-xs text-muted-foreground mt-1">{t("group.maxSelectionsHint")}</p>
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <h4 className="text-sm font-semibold text-foreground border-b pb-2">{t("group.status")}</h4>
                <div className="flex items-center gap-3">
                  <Switch
                    id={`group-active-${group._id}`}
                    checked={group.is_active}
                    onCheckedChange={(checked) => onUpdateGroup({ is_active: checked })}
                  />
                  <div>
                    <Label htmlFor={`group-active-${group._id}`} className="text-sm font-medium">
                      {t("group.activeLabel")}
                    </Label>
                    <p className="text-xs text-muted-foreground">{t("group.activeHint")}</p>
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
                <span className="text-base font-semibold text-foreground">{t("options.title")}</span>
                <Button size="default" variant="outline" onClick={onAddOption} className="px-6 h-10">
                  <Plus className="mr-2 h-4 w-4" />
                  {t("options.addOption")}
                </Button>
              </div>

              {isLoadingOptions && !group.isTemp ? (
                <div className="space-y-2">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : group.options.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">{t("options.empty")}</p>
              ) : (
                <DndContext sensors={sensors} onDragEnd={onDragEndOptions}>
                  <SortableContext items={group.options.map((o) => o._id)} strategy={verticalListSortingStrategy}>
                    <div className="space-y-2">
                      {group.options.map((option) => (
                        <OptionCard
                          key={option._id}
                          option={option}
                          isEditing={editingOptionId === option._id}
                          isOrderingMode={isOrderingMode}
                          isInventoryEnabled={isInventoryEnabled}
                          priceInputValue={priceInputValues[option._id]}
                          onEdit={() => onEditOption(option._id)}
                          onSave={() => onSaveOption(option)}
                          onCancel={() => onCancelOption(option._id, option.isTemp ?? false)}
                          onDelete={() => onDeleteOption(option._id)}
                          onViewLinkedItems={() => onViewLinkedItems(option._id, option.name)}
                          onOpenRecipe={() => onOpenRecipe(option)}
                          onOpenTranslation={() => onOpenOptionTranslation(option)}
                          onUpdateOption={(updates) => onUpdateOption(option._id, updates)}
                          onPriceInputChange={(value) => onPriceInputChange(option._id, value)}
                          onPriceInputClear={() => onPriceInputClear(option._id)}
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              )}
            </div>
          </CardContent>
        )}
      </Card>
    </SortableGroupRow>
  )
}

interface OptionCardProps {
  option: LocalOption
  isEditing: boolean
  isOrderingMode: boolean
  isInventoryEnabled: boolean
  priceInputValue?: string
  onEdit: () => void
  onSave: () => void
  onCancel: () => void
  onDelete: () => void
  onViewLinkedItems: () => void
  onOpenRecipe: () => void
  onOpenTranslation: () => void
  onUpdateOption: (updates: Partial<LocalOption>) => void
  onPriceInputChange: (value: string) => void
  onPriceInputClear: () => void
}

function OptionCard({
  option,
  isEditing,
  isOrderingMode,
  isInventoryEnabled,
  priceInputValue,
  onEdit,
  onSave,
  onCancel,
  onDelete,
  onViewLinkedItems,
  onOpenRecipe,
  onOpenTranslation,
  onUpdateOption,
  onPriceInputChange,
  onPriceInputClear,
}: OptionCardProps) {
  const t = useTranslations("categoryOptions")
  const isPending = option.isTemp

  return (
    <SortableOptionRow id={option._id} disabled={!isOrderingMode}>
      <div
        className={`p-3 border rounded-lg ${
          isPending ? "border-dashed border-blue-300 bg-blue-50 dark:bg-blue-900/20" : "bg-muted/50"
        }`}
      >
        {isEditing ? (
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
                    onChange={(e) => onUpdateOption({ name: e.target.value })}
                    placeholder={t("option.namePlaceholder")}
                    className="bg-background mt-1"
                    autoFocus
                  />
                  <p className="text-xs text-muted-foreground mt-1">{t("option.nameHint")}</p>
                </div>
                <div>
                  <Label htmlFor={`option-price-${option._id}`} className="text-sm font-medium">
                    {t("option.priceLabel")}
                  </Label>
                  <Input
                    id={`option-price-${option._id}`}
                    type="text"
                    value={priceInputValue ?? (option.price_adjustment === 0 ? "" : option.price_adjustment.toString())}
                    onChange={(e) => {
                      const value = e.target.value.replace(",", ".")
                      if (value === "" || /^-?\d*\.?\d*$/.test(value)) {
                        onPriceInputChange(value)
                        const numericValue = value === "" || value === "." || value === "-" || value === "-." ? 0 : parseFloat(value) || 0
                        onUpdateOption({ price_adjustment: numericValue })
                      }
                    }}
                    onBlur={(e) => {
                      const value = e.target.value.replace(",", ".")
                      if (value === "" || value === "." || value === "-" || value === "-.") {
                        onPriceInputChange("")
                      } else {
                        onPriceInputClear()
                      }
                    }}
                    placeholder="0.00"
                    className="bg-background mt-1"
                  />
                  <p className="text-xs text-muted-foreground mt-1">{t("option.priceHint")}</p>
                </div>
              </div>
              <div>
                <Label htmlFor={`option-desc-${option._id}`} className="text-sm font-medium">
                  {t("option.descriptionLabel")}
                </Label>
                <Textarea
                  id={`option-desc-${option._id}`}
                  value={option.description || ""}
                  onChange={(e) => onUpdateOption({ description: e.target.value })}
                  placeholder={t("option.descriptionPlaceholder")}
                  rows={1}
                  className="bg-background mt-1"
                />
                <p className="text-xs text-muted-foreground mt-1">{t("option.descriptionHint")}</p>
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
                      if (value === "" || /^\d+$/.test(value)) {
                        onUpdateOption({ max_quantity: parseInt(value) || 1 })
                      }
                    }}
                    placeholder="1"
                    className="bg-background mt-1"
                  />
                  <p className="text-xs text-muted-foreground mt-1">{t("option.maxQtyHint")}</p>
                </div>
                <div className="flex items-center justify-center">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Switch
                        id={`option-default-${option._id}`}
                        checked={option.is_default}
                        onCheckedChange={(checked) => onUpdateOption({ is_default: checked })}
                      />
                      <Label htmlFor={`option-default-${option._id}`} className="text-sm">
                        {t("option.defaultLabel")}
                      </Label>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        id={`option-available-${option._id}`}
                        checked={option.is_available}
                        onCheckedChange={(checked) => onUpdateOption({ is_available: checked })}
                      />
                      <Label htmlFor={`option-available-${option._id}`} className="text-sm">
                        {t("option.availableLabel")}
                      </Label>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t">
              <Button size="default" variant="outline" onClick={onCancel} className="px-6 h-10">
                <X className="h-4 w-4 mr-2" />
                {t("common.cancel")}
              </Button>
              <Button
                size="default"
                onClick={onSave}
                className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 px-6 h-10"
              >
                <Save className="h-4 w-4 mr-2" />
                {t("common.save")}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 flex-1">
              {isOrderingMode && !isPending && <GripVertical className="h-3 w-3 text-muted-foreground" />}
              <div className="flex-1">
                <div className="flex items-baseline gap-3 mb-1">
                  <span className={`font-medium text-sm ${!option.is_available ? "text-muted-foreground/50 line-through" : ""}`}>
                    {option.name || t("option.untitled")}
                  </span>
                  {option.price_adjustment !== 0 && (
                    <span className={`text-xs font-medium tabular-nums ${option.price_adjustment > 0 ? "text-success" : "text-primary"}`}>
                      {option.price_adjustment > 0 ? "+" : ""}€{option.price_adjustment.toFixed(2)}
                    </span>
                  )}
                  {option.has_recipe && option.calculated_cost !== undefined && option.calculated_cost > 0 && (
                    <span
                      className={`text-[11px] tabular-nums ${
                        option.price_adjustment - option.calculated_cost / 100 >= 0 ? "text-success/70" : "text-primary/70"
                      }`}
                    >
                      {option.price_adjustment - option.calculated_cost / 100 >= 0 ? "+" : ""}€
                      {(option.price_adjustment - option.calculated_cost / 100).toFixed(2)} {t("option.margin")}
                    </span>
                  )}
                  {(option.is_default || option.max_quantity > 1) && (
                    <span className="text-[11px] text-muted-foreground/70 flex items-center gap-2">
                      {option.is_default && <span>{t("option.default")}</span>}
                      {option.max_quantity > 1 && <span>{t("option.maxQty", { qty: option.max_quantity })}</span>}
                    </span>
                  )}
                </div>
                {option.description && <p className="text-xs text-muted-foreground dark:text-muted-foreground">{option.description}</p>}
              </div>
            </div>
            <div className="flex items-center gap-1">
              {!isPending && (
                <>
                  <Button size="sm" variant="ghost" onClick={onOpenTranslation} title={t("translations.option")}>
                    <Languages className="h-3 w-3" />
                  </Button>
                  {isInventoryEnabled && (
                    <Button size="sm" variant="ghost" onClick={onOpenRecipe} title={t("option.recipe")}>
                      <ChefHat className="h-3 w-3" />
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={onViewLinkedItems} title={t("option.viewLinkedItems")}>
                    <LinkIcon className="h-3 w-3" />
                  </Button>
                </>
              )}
              <Button size="sm" variant="ghost" onClick={onEdit}>
                <Edit2 className="h-3 w-3" />
              </Button>
              <Button size="sm" variant="ghost" onClick={onDelete}>
                <Trash2 className="h-3 w-3" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </SortableOptionRow>
  )
}

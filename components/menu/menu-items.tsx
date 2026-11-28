"use client"

import { msg } from "@/lib/i18n/msg"
import { useState, useEffect } from "react"
import { useTranslations } from "next-intl"
import {
  Edit,
  Copy,
  Trash2,
  EyeOff,
  Star,
  Clock,
  Euro,
  GripVertical,
  BookOpen
} from "lucide-react"
import { DndContext, DragEndEvent, PointerSensor, useSensor, useSensors } from "@dnd-kit/core"
import { SortableContext, verticalListSortingStrategy, rectSortingStrategy, arrayMove, useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip"
import { useReorderItemsConvex } from "@/lib/hooks/use-restaurants"
import { toast } from "sonner"
import { TranslationCountBadge } from "./translations/translation-status-badge"
import { formatCurrency } from "@/lib/utils/currency"
import { useRestaurantGeneralSettings } from "@/lib/hooks/use-restaurant-settings"
import { type LanguageCode, DEFAULT_LANGUAGE } from "@/lib/types/languages"

import { Doc, Id } from "@/convex/_generated/dataModel"

// Extend MenuItem with optional fields that may be joined from related tables
// Using partial Doc<"items_translations"> for flexibility (queries may return subset of fields)
type MenuItemTranslation = {
  language_code: string;
  name: string;
  description?: string;
};

type MenuItem = Doc<"items"> & {
  option_groups?: Doc<"item_option_groups">[];
  translations?: (Doc<"items_translations"> | MenuItemTranslation)[];
  categoryName?: string;
}
import Image from "next/image"
import { ImageIcon } from "lucide-react"

// Placeholder component for menu items without images
function MenuItemPlaceholder({ className = "", height = "180px" }: { className?: string; height?: string }) {
  const t = useTranslations("menu.items")
  const isSmall = height === "64px"
  
  return (
    <div className={`flex items-center justify-center bg-gradient-to-br from-gray-50 to-gray-100 dark:from-[var(--color-muted)] dark:to-[var(--color-muted)] ${className}`} style={{ height }}>
      <div className={`flex flex-col items-center text-gray-400 dark:text-muted-foreground ${isSmall ? 'gap-1' : 'gap-3'}`}>
        <ImageIcon className={isSmall ? "h-6 w-6" : "h-12 w-12"} />
        {!isSmall && <span className="text-sm font-medium">{t("noImage")}</span>}
      </div>
    </div>
  )
}

interface MenuItemsProps {
  items: MenuItem[]
  viewMode: "grid" | "list"
  onEditItem: (item: MenuItem) => void
  onDeleteItem: (item: MenuItem) => Promise<void>
  onDuplicateItem: (item: MenuItem) => Promise<void>
  categoryId?: string
  restaurantId?: string
  isReordering?: boolean
}

interface SortableItemCardProps {
  item: MenuItem
  onEditItem: (item: MenuItem) => void
  onDeleteItem: (item: MenuItem) => Promise<void>
  onDuplicateItem: (item: MenuItem) => Promise<void>
  isOrderingMode: boolean
}

function SortableItemCard({ item, onEditItem, onDeleteItem, onDuplicateItem, isOrderingMode }: SortableItemCardProps) {
  const t = useTranslations("menu.items")
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item._id,
    disabled: !isOrderingMode
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  }

  return (
    <div ref={setNodeRef} style={style} {...(isOrderingMode ? { ...attributes, ...listeners } : {})}>
      <Card
        className={`group overflow-hidden rounded-2xl transition-all duration-300 hover:shadow-2xl relative p-3 gap-0`}
      >
        {/* Image Section with rounded corners and margin */}
        <div className="relative aspect-[4/3] overflow-hidden bg-gray-100 dark:bg-[var(--color-muted)] rounded-xl">
          {item.image_url ? (
            <Image
              src={item.image_url}
              alt={item.name}
              className="object-cover w-full h-full"
              width={400}
              height={300}
            />
          ) : (
            <MenuItemPlaceholder className="w-full h-full rounded-xl" height="100%" />
          )}

          {/* Status Badge - Top Left */}
          {(item.is_popular || item.is_menu_only || !item.is_available || isOrderingMode) && (
            <div className="absolute top-3 left-3">
              {isOrderingMode && <GripVertical className="h-5 w-5 text-white drop-shadow-lg mb-2" />}
              {item.is_popular && (
                <Badge className="bg-yellow-400/90 text-yellow-900 hover:bg-yellow-400/90 backdrop-blur-sm">
                  <Star className="h-3 w-3 mr-1 fill-current" />
                  {t("badges.popular")}
                </Badge>
              )}
              {item.is_menu_only && (
                <Badge className="bg-blue-500/90 text-white hover:bg-blue-500/90 backdrop-blur-sm">
                  <BookOpen className="h-3 w-3 mr-1" />
                  {t("badges.menu")}
                </Badge>
              )}
              {!item.is_available && (
                <Badge className="bg-red-500/90 text-white hover:bg-red-500/90 backdrop-blur-sm">
                  <EyeOff className="h-3 w-3 mr-1" />
                  {t("badges.hidden")}
                </Badge>
              )}
            </div>
          )}
        </div>

        {/* Price and Details Section */}
        <div className="px-1 py-3">
          {/* Price - Large and prominent */}
          <div className="text-2xl font-bold text-gray-900 dark:text-foreground mb-2">
            {formatCurrency(item.price)}
          </div>

          {/* Producto Name */}
          <h3 className="font-semibold text-sm text-gray-900 dark:text-foreground mb-1 truncate">{item.name}</h3>

          {/* Category and Details */}
          <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-muted-foreground mb-2">
            <span>{item.categoryName}</span>
            {item.preparation_time !== undefined && item.preparation_time !== null && item.preparation_time > 0 && (
              <>
                <span>•</span>
                <div className="flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  <span>{item.preparation_time} min</span>
                </div>
              </>
            )}
          </div>

          {/* Cost and Margin - Only show when item has a recipe */}
          {item.has_recipe && item.calculated_cost !== undefined && item.calculated_cost > 0 && (
            <div className="flex items-center gap-2 text-xs mb-3">
              <span className="text-gray-500 dark:text-muted-foreground">
                {t("table.cost")}: {formatCurrency(item.calculated_cost)}
              </span>
              {item.cost_margin !== undefined && (
                <Badge
                  variant="outline"
                  className={`text-[10px] px-1.5 py-0 h-4 ${
                    item.cost_margin < 30
                      ? "bg-red-100 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800"
                      : item.cost_margin < 50
                        ? "bg-yellow-100 text-yellow-700 border-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-300 dark:border-yellow-800"
                        : "bg-green-100 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-300 dark:border-green-800"
                  }`}
                >
                  {item.cost_margin.toFixed(0)}%
                </Badge>
              )}
            </div>
          )}

          {/* Action Buttons */}
          {!isOrderingMode && (
            <TooltipProvider>
              <div className="flex gap-2">
                <Button
                  variant="default"
                  className="flex-1 bg-tasteo-gray hover:opacity-90 dark:!bg-gray-50 dark:hover:!bg-white dark:hover:opacity-95 text-white dark:text-gray-900 rounded-full transition-all duration-300 shadow-sm dark:shadow-lg dark:shadow-gray-900/40 font-medium"
                  onClick={(e) => {
                    e.stopPropagation()
                    onEditItem(item)
                  }}
                >
                  <Edit className="mr-2 h-4 w-4" />
                  {t("edit")}
                </Button>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      size="icon"
                      className="rounded-full h-9 w-9"
                      onClick={(e) => {
                        e.stopPropagation()
                        onDuplicateItem(item)
                      }}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t("duplicateTooltip")}</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      size="icon"
                      className="rounded-full h-9 w-9 hover:text-red-600 hover:border-red-600 dark:hover:text-red-400 dark:hover:border-red-400"
                      onClick={(e) => {
                        e.stopPropagation()
                        onDeleteItem(item)
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t("deleteTooltip")}</TooltipContent>
                </Tooltip>
              </div>
            </TooltipProvider>
          )}
        </div>
      </Card>
    </div>
  )
}

interface SortableItemRowProps {
  item: MenuItem
  onEditItem: (item: MenuItem) => void
  onDeleteItem: (item: MenuItem) => Promise<void>
  onDuplicateItem: (item: MenuItem) => Promise<void>
  isOrderingMode: boolean
}

function SortableItemRow({ item, onEditItem, onDeleteItem, onDuplicateItem, isOrderingMode }: SortableItemRowProps) {
  const t = useTranslations("menu.items")
  const { restaurant } = useRestaurantGeneralSettings()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item._id,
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
  const itemTranslations = item.translations || []
  const otherLanguages = supportedLanguages.filter(lang => lang !== defaultLanguage)
  const completedTranslations = itemTranslations.filter((t: { language_code: string; name: string }) =>
    otherLanguages.includes(t.language_code as LanguageCode) && t.name
  ).length
  const totalTranslations = otherLanguages.length

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(isOrderingMode ? { ...attributes, ...listeners } : {})}
      className={`group border-2 rounded-lg hover:shadow-lg transition-all duration-300 ease-in-out hover:border-tasteo-brand-primary/30 ${isOrderingMode ? "cursor-grab active:cursor-grabbing" : ""}`}
    >
      <div className="flex items-center gap-4 p-4">
        <div className="w-16 h-16 rounded-lg flex-shrink-0 overflow-hidden">
          {item.image_url ? (
            <Image
              src={item.image_url}
              alt={item.name}
              className="w-full h-full object-cover"
              width={64}
              height={64}
            />
          ) : (
            <MenuItemPlaceholder className="w-full h-full rounded-lg" height="64px" />
          )}
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            {isOrderingMode && <GripVertical className="h-4 w-4 text-gray-400 dark:text-muted-foreground" />}
            <h3 className="font-medium">{item.name}</h3>
            {totalTranslations > 0 && (
              <TranslationCountBadge
                completedCount={completedTranslations}
                totalCount={totalTranslations}
              />
            )}
            {item.is_popular && (
              <Badge className="bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300 hover:bg-yellow-100 dark:hover:bg-yellow-900/40">
                <Star className="h-3 w-3" />
                {t("badges.popular")}
              </Badge>
            )}
            {item.is_menu_only && (
              <Badge className="bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/40">
                <BookOpen className="h-3 w-3" />
                {t("badges.menuOnly")}
              </Badge>
            )}
            {!item.is_available && (
              <Badge variant="destructive">
                <EyeOff className="h-3 w-3" />
                {t("badges.hidden")}
              </Badge>
            )}
          </div>
          <p className="text-sm text-gray-600 dark:text-muted-foreground">{item.description}</p>
          <div className="flex items-center gap-4 mt-2">
            {item.preparation_time !== undefined && item.preparation_time !== null && item.preparation_time > 0 && (
              <Badge variant="outline">
                <Clock className="mr-1 h-3 w-3" />
                {item.preparation_time} min
              </Badge>
            )}
            <Badge variant="outline">
              <Euro className="mr-1 h-3 w-3" />
              {formatCurrency(item.price)}
            </Badge>
            {/* Cost and Margin - Only show when item has a recipe */}
            {item.has_recipe && item.calculated_cost !== undefined && item.calculated_cost > 0 && (
              <>
                <Badge variant="outline" className="text-gray-600 dark:text-muted-foreground">
                  {t("table.cost")}: {formatCurrency(item.calculated_cost)}
                </Badge>
                {item.cost_margin !== undefined && (
                  <Badge
                    variant="outline"
                    className={
                      item.cost_margin < 30
                        ? "bg-red-100 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800"
                        : item.cost_margin < 50
                          ? "bg-yellow-100 text-yellow-700 border-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-300 dark:border-yellow-800"
                          : "bg-green-100 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-300 dark:border-green-800"
                    }
                  >
                    {t("table.margin")}: {item.cost_margin.toFixed(0)}%
                  </Badge>
                )}
              </>
            )}
            <span className="text-sm text-gray-500 dark:text-muted-foreground">
              {item.categoryName}
            </span>
          </div>
        </div>

        {/* Actions */}
        {!isOrderingMode && (
          <TooltipProvider>
            <div className="flex items-center gap-1">
              <Button
                variant="default"
                size="sm"
                className="bg-tasteo-gray hover:opacity-90 dark:!bg-gray-50 dark:hover:!bg-white dark:hover:opacity-95 text-white dark:text-gray-900 shadow-sm dark:shadow-lg dark:shadow-gray-900/40 font-medium transition-all"
                onClick={(e) => {
                  e.stopPropagation()
                  onEditItem(item)
                }}
              >
                <Edit className="mr-2 h-4 w-4" />
                {t("edit")}
              </Button>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={(e) => {
                      e.stopPropagation()
                      onDuplicateItem(item)
                    }}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t("duplicateTooltip")}</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8 hover:text-red-600 hover:border-red-600 dark:hover:text-red-400 dark:hover:border-red-400"
                    onClick={(e) => {
                      e.stopPropagation()
                      onDeleteItem(item)
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t("deleteTooltip")}</TooltipContent>
              </Tooltip>
            </div>
          </TooltipProvider>
        )}
      </div>
    </div>
  )
}

export function MenuItems({ 
  items, 
  viewMode, 
  onEditItem, 
  onDeleteItem, 
  onDuplicateItem,
  categoryId,
  restaurantId,
  isReordering: externalIsReordering
}: MenuItemsProps) {
  const t = useTranslations("menu.items")
  const [internalIsOrderingMode, setInternalIsOrderingMode] = useState(false)
  
  // Use external prop if provided, otherwise use internal state
  const isOrderingMode = externalIsReordering !== undefined ? externalIsReordering : internalIsOrderingMode
  const [localItems, setLocalItems] = useState<MenuItem[]>([])
  const reorderItems = useReorderItemsConvex()

  // Update local items when props change
  useEffect(() => {
    const sorted = [...items].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    setLocalItems(sorted)
  }, [items])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  )

  const onDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id || !categoryId || !restaurantId) return
    
    const oldIndex = localItems.findIndex((item) => item._id === active.id)
    const newIndex = localItems.findIndex((item) => item._id === over.id)
    const newOrder = arrayMove(localItems, oldIndex, newIndex)
    
    setLocalItems(newOrder)
    
    try {
      await reorderItems.mutateAsync({
        restaurantId: restaurantId as Id<"restaurants">,
        categoryId: categoryId as Id<"categories">,
        orderedItemIds: newOrder.map(item => item._id),
      })
      toast.success(msg("Items reordenados correctamente"))
    } catch (error) {
      console.error('Failed to reorder items:', error)
      toast.error(msg("Error al reordenar items"))
      // Revert to original order on error
      const sorted = [...items].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      setLocalItems(sorted)
    }
  }

  // Determine if reordering is available (only when viewing a specific category)
  const canReorder = categoryId && categoryId !== "all"

  if (items.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="text-gray-500 dark:text-muted-foreground">{t("noResults")}</p>
      </div>
    )
  }

  return (
    <>
      {viewMode === "grid" ? (
        <div className="space-y-4">
          {canReorder && externalIsReordering === undefined && (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Button
                  size="default"
                  variant={isOrderingMode ? "default" : "outline"}
                  onClick={() => setInternalIsOrderingMode(!internalIsOrderingMode)}
                  className={isOrderingMode ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 px-6" : "px-6"}
                >
                  {isOrderingMode ? t("confirmOrder") : t("reorder")}
                </Button>
                {isOrderingMode && (
                  <span className="text-sm text-gray-600 dark:text-muted-foreground">
                    {t("dragToReorder")}
                  </span>
                )}
              </div>
            </div>
          )}
          {canReorder && externalIsReordering !== undefined && isOrderingMode && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-600">
                {t("dragToReorder")}
              </span>
            </div>
          )}
          
          <DndContext sensors={sensors} onDragEnd={onDragEnd}>
            <SortableContext items={localItems.map(item => item._id)} strategy={rectSortingStrategy}>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {localItems.map((item: MenuItem) => (
                  <SortableItemCard
                    key={item._id}
                    item={item}
                    onEditItem={onEditItem}
                    onDeleteItem={onDeleteItem}
                    onDuplicateItem={onDuplicateItem}
                    isOrderingMode={isOrderingMode}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        </div>
      ) : (
        <div className="space-y-4">
          {canReorder && externalIsReordering === undefined && (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Button
                  size="default"
                  variant={isOrderingMode ? "default" : "outline"}
                  onClick={() => setInternalIsOrderingMode(!internalIsOrderingMode)}
                  className={isOrderingMode ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 px-6" : "px-6"}
                >
                  {isOrderingMode ? t("confirmOrder") : t("reorder")}
                </Button>
                {isOrderingMode && (
                  <span className="text-sm text-gray-600 dark:text-muted-foreground">
                    {t("dragToReorder")}
                  </span>
                )}
              </div>
            </div>
          )}
          {canReorder && externalIsReordering !== undefined && isOrderingMode && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-600">
                {t("dragToReorder")}
              </span>
            </div>
          )}
          
          <DndContext sensors={sensors} onDragEnd={onDragEnd}>
            <SortableContext items={localItems.map(item => item._id)} strategy={verticalListSortingStrategy}>
              <div className="space-y-2">
                {localItems.map((item: MenuItem) => (
                  <SortableItemRow
                    key={item._id}
                    item={item}
                    onEditItem={onEditItem}
                    onDeleteItem={onDeleteItem}
                    onDuplicateItem={onDuplicateItem}
                    isOrderingMode={isOrderingMode}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        </div>
      )}

    </>
  )
}
"use client"

import { useId, useState } from "react"
import { PencilIcon, Trash2Icon, GripVerticalIcon, ChevronDownIcon, ChevronRightIcon, PlusIcon } from "lucide-react"
import { useSortable, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { useTranslations } from 'next-intl'

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { TranslationCountBadge } from "./translations/translation-status-badge"
import { useRestaurantGeneralSettings } from "@/lib/hooks/use-restaurant-settings"
import { type LanguageCode, DEFAULT_LANGUAGE } from "@/lib/types/languages"
import { Doc } from "@/convex/_generated/dataModel"

// Type for category with nested items, translations, and subcategories
type CategoryWithItems = Doc<"categories"> & {
  items?: Doc<"items">[];
  translations?: Doc<"categories_translations">[];
  subcategories?: CategoryWithItems[];
};

interface CategoriesTableProps {
  categories: CategoryWithItems[]
  isReordering: boolean
  onEditCategory: (category: CategoryWithItems) => void
  onDeleteCategory: (categoryId: string) => void
  onAddSubcategory?: (parentCategoryId: string) => void
}

function SortableTableRow({
  category,
  isReordering,
  onEdit,
  onDelete,
  supportedLanguages,
  defaultLanguage,
  isSubcategory = false,
  subcategoryCount,
  isExpanded,
  onToggleExpand,
  onAddSubcategory,
}: {
  category: CategoryWithItems
  isReordering: boolean
  onEdit: () => void
  onDelete: () => void
  supportedLanguages: LanguageCode[]
  defaultLanguage: LanguageCode
  isSubcategory?: boolean
  subcategoryCount?: number
  isExpanded?: boolean
  onToggleExpand?: () => void
  onAddSubcategory?: () => void
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: category._id, disabled: !isReordering })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  const categoryFallback = category.name
    .split(" ")
    .map((word) => word[0])
    .join("")
    .toUpperCase()
    .slice(0, 2)

  const itemCount = category.items?.length || 0
  const t = useTranslations()

  // Calculate translation status
  const categoryTranslations = category.translations || []
  const otherLanguages = supportedLanguages.filter(lang => lang !== defaultLanguage)
  const completedTranslations = categoryTranslations.filter(t =>
    otherLanguages.includes(t.language_code as LanguageCode) && t.name
  ).length
  const totalTranslations = otherLanguages.length

  return (
    <TableRow
      ref={setNodeRef}
      style={style}
      className={`has-data-[state=checked]:bg-muted/50 ${isReordering ? "cursor-move" : ""} ${!category.is_active ? "[&>td]:opacity-50" : ""} ${isSubcategory ? "bg-muted/20" : ""}`}
    >
      {isReordering && (
        <TableCell className="w-8">
          <div {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing">
            <GripVerticalIcon className="h-5 w-5 text-neutral-400" />
          </div>
        </TableCell>
      )}
      <TableCell>
        <Checkbox id={`table-checkbox-${category._id}`} aria-label={t('menu.categories.selectCategory', { name: category.name })} />
      </TableCell>
      <TableCell>
        <div className={`flex items-center gap-3 ${isSubcategory ? "pl-6" : ""}`}>
          {/* Expand/collapse for top-level categories with subcategories */}
          {!isSubcategory && subcategoryCount !== undefined && subcategoryCount > 0 ? (
            <button
              onClick={onToggleExpand}
              className="flex-shrink-0 p-0.5 rounded hover:bg-muted transition-colors"
              aria-label={isExpanded ? t('menu.categories.collapseSubcategories') : t('menu.categories.expandSubcategories')}
            >
              {isExpanded ? (
                <ChevronDownIcon className="h-4 w-4 text-muted-foreground" />
              ) : (
                <ChevronRightIcon className="h-4 w-4 text-muted-foreground" />
              )}
            </button>
          ) : !isSubcategory ? (
            <div className="w-5" />
          ) : (
            <div className="flex items-center gap-2">
              <div className="w-px h-6 bg-border" />
              <div className="w-2 h-px bg-border" />
            </div>
          )}
          <Avatar className={`rounded-sm ${isSubcategory ? "h-8 w-8" : "h-10 w-10"}`}>
            <AvatarImage src={category.image_url} alt={category.name} />
            <AvatarFallback className={`rounded-sm ${isSubcategory ? "text-[10px]" : "text-xs"}`}>{categoryFallback}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <div className={`truncate ${isSubcategory ? "text-sm text-muted-foreground font-normal" : "font-medium"}`}>
              {category.name}
            </div>
            {category.description && (
              <span className="text-muted-foreground mt-0.5 text-xs line-clamp-1">
                {category.description}
              </span>
            )}
          </div>
        </div>
      </TableCell>
      <TableCell>
        <div className="flex flex-col gap-0.5">
          <span className={`text-muted-foreground ${isSubcategory ? "text-xs" : "text-sm"}`}>
            {itemCount} {itemCount === 1 ? t('menu.categories.product') : t('menu.categories.products')}
          </span>
          {!isSubcategory && subcategoryCount !== undefined && subcategoryCount > 0 && (
            <Badge variant="outline" className="w-fit text-[10px] px-1.5 py-0 h-4 font-normal text-muted-foreground">
              {subcategoryCount} {subcategoryCount === 1 ? t('menu.categories.subcategory') : t('menu.categories.subcategories')}
            </Badge>
          )}
        </div>
      </TableCell>
      <TableCell>
        {category.is_active ? (
          <Badge variant="outline" className="bg-green-50 dark:bg-green-900/30 text-green-600 dark:text-green-300 border-green-200 dark:border-green-800/50">
            {t('menu.categories.status.active')}
          </Badge>
        ) : (
          <Badge variant="outline" className="bg-gray-50 dark:bg-[var(--color-muted)] text-gray-600 dark:text-muted-foreground border-gray-200 dark:border-[var(--color-border)]">
            {t('menu.categories.status.inactive')}
          </Badge>
        )}
      </TableCell>
      <TableCell>
        {totalTranslations > 0 ? (
          <TranslationCountBadge
            completedCount={completedTranslations}
            totalCount={totalTranslations}
          />
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell className="w-0">
        <div className="flex items-center gap-1">
          {!isSubcategory && onAddSubcategory && (
            <Button
              variant="ghost"
              size="icon"
              className="rounded-full h-8 w-8"
              aria-label={t('menu.categories.addSubcategory')}
              title={t('menu.categories.addSubcategory')}
              onClick={onAddSubcategory}
            >
              <PlusIcon className="h-4 w-4" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full h-8 w-8"
            aria-label={t('menu.categories.edit')}
            onClick={onEdit}
          >
            <PencilIcon className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full h-8 w-8 hover:text-red-600 dark:hover:text-red-400"
            aria-label={t('menu.categories.delete')}
            onClick={onDelete}
          >
            <Trash2Icon className="h-4 w-4" />
          </Button>
        </div>
      </TableCell>
    </TableRow>
  )
}

export function CategoriesTable({
  categories,
  isReordering,
  onEditCategory,
  onDeleteCategory,
  onAddSubcategory,
}: CategoriesTableProps) {
  const id = useId()
  const t = useTranslations()
  const { restaurant } = useRestaurantGeneralSettings()

  // Track expanded state for parent categories
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set())

  const toggleExpand = (categoryId: string) => {
    setExpandedCategories((prev) => {
      const next = new Set(prev)
      if (next.has(categoryId)) {
        next.delete(categoryId)
      } else {
        next.add(categoryId)
      }
      return next
    })
  }

  // Get supported languages from restaurant settings
  const supportedLanguages = (restaurant?.supported_languages as LanguageCode[]) || [DEFAULT_LANGUAGE]
  const defaultLanguage = (restaurant?.default_language as LanguageCode) || DEFAULT_LANGUAGE

  const sortedCategories = [...categories].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))

  // Build flat list of IDs for sortable context (top-level + expanded subcategories)
  const allSortableIds: string[] = []
  for (const cat of sortedCategories) {
    allSortableIds.push(cat._id)
    if (expandedCategories.has(cat._id) && cat.subcategories) {
      const sortedSubs = [...cat.subcategories].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
      for (const sub of sortedSubs) {
        allSortableIds.push(sub._id)
      }
    }
  }

  return (
    <div className="w-full">
      <div className="[&>div]:rounded-sm [&>div]:border">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {isReordering && <TableHead className="w-8"></TableHead>}
              <TableHead className="w-8">
                <Checkbox id={id} aria-label={t('menu.items.selectAll')} />
              </TableHead>
              <TableHead>{t('menu.categories.table.category')}</TableHead>
              <TableHead>{t('menu.categories.table.products')}</TableHead>
              <TableHead>{t('menu.categories.table.status')}</TableHead>
              <TableHead>{t('menu.categories.table.translations')}</TableHead>
              <TableHead className="w-0">{t('menu.categories.table.actions')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <SortableContext items={allSortableIds} strategy={verticalListSortingStrategy}>
              {sortedCategories.flatMap((category) => {
                const isExpanded = expandedCategories.has(category._id)
                const subcategoryCount = category.subcategories?.length || 0
                const sortedSubs = isExpanded && category.subcategories
                  ? [...category.subcategories].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
                  : []

                return [
                  <SortableTableRow
                    key={category._id}
                    category={category}
                    isReordering={isReordering}
                    onEdit={() => onEditCategory(category)}
                    onDelete={() => onDeleteCategory(category._id)}
                    supportedLanguages={supportedLanguages}
                    defaultLanguage={defaultLanguage}
                    subcategoryCount={subcategoryCount}
                    isExpanded={isExpanded}
                    onToggleExpand={() => toggleExpand(category._id)}
                    onAddSubcategory={onAddSubcategory ? () => onAddSubcategory(category._id) : undefined}
                  />,
                  ...sortedSubs.map((sub) => (
                    <SortableTableRow
                      key={sub._id}
                      category={sub}
                      isReordering={isReordering}
                      isSubcategory
                      onEdit={() => onEditCategory(sub)}
                      onDelete={() => onDeleteCategory(sub._id)}
                      supportedLanguages={supportedLanguages}
                      defaultLanguage={defaultLanguage}
                    />
                  )),
                ]
              })}
            </SortableContext>
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

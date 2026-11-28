"use client"

import { useId } from "react"
import { useTranslations } from "next-intl"
import { PencilIcon, Trash2Icon, CopyIcon, GripVerticalIcon } from "lucide-react"
import { useSortable, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip"
import { Doc } from "@/convex/_generated/dataModel"
import { formatCurrency } from "@/lib/utils/currency"

type MenuItem = Doc<"items">
type Category = Doc<"categories">

interface ItemsTableProps {
  items: MenuItem[]
  categories: Category[]
  isReordering: boolean
  onEditItem: (item: MenuItem) => void
  onDuplicateItem: (itemId: string) => void
  onDeleteItem: (item: MenuItem) => void
}

function SortableTableRow({
  item,
  category,
  isReordering,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  item: MenuItem
  category?: Category
  isReordering: boolean
  onEdit: () => void
  onDuplicate: () => void
  onDelete: () => void
}) {
  const t = useTranslations("menu.items")
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item._id, disabled: !isReordering })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  const itemFallback = item.name
    .split(" ")
    .map((word: string) => word[0])
    .join("")
    .toUpperCase()
    .slice(0, 2)

  return (
    <TableRow
      ref={setNodeRef}
      style={style}
      className={`has-data-[state=checked]:bg-muted/50 ${isReordering ? "cursor-move" : ""}`}
    >
      {isReordering && (
        <TableCell className="w-8">
          <div {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing">
            <GripVerticalIcon className="h-5 w-5 text-neutral-400" />
          </div>
        </TableCell>
      )}
      <TableCell>
        <Checkbox id={`table-checkbox-${item._id}`} aria-label={t("selectItem", { name: item.name })} />
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-3">
          <Avatar className="rounded-sm h-10 w-10">
            <AvatarImage src={item.image_url} alt={item.name} />
            <AvatarFallback className="text-xs rounded-sm">{itemFallback}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <div className="font-medium truncate">{item.name}</div>
            {item.description && (
              <span className="text-muted-foreground mt-0.5 text-xs line-clamp-1">
                {item.description}
              </span>
            )}
            <div className="flex gap-1 mt-1">
              {!item.is_available && (
                <Badge variant="outline" className="text-xs bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800/50">
                  {t("badges.hidden")}
                </Badge>
              )}
              {item.is_popular && (
                <Badge variant="outline" className="text-xs bg-yellow-50 dark:bg-yellow-900/30 text-yellow-600 dark:text-yellow-300 border-yellow-200 dark:border-yellow-800/50">
                  {t("badges.popular")}
                </Badge>
              )}
              {item.is_menu_only && (
                <Badge variant="outline" className="text-xs bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-300 border-blue-200 dark:border-blue-800/50">
                  {t("badges.menuOnly")}
                </Badge>
              )}
            </div>
          </div>
        </div>
      </TableCell>
      <TableCell>
        <Badge variant="secondary" className="font-normal">
          {category?.name || t("noCategory")}
        </Badge>
      </TableCell>
      <TableCell className="font-medium">{formatCurrency(item.price)}</TableCell>
      <TableCell>
        {item.has_recipe && item.calculated_cost !== undefined && item.calculated_cost > 0 ? (
          formatCurrency(item.calculated_cost)
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell>
        {item.has_recipe && item.cost_margin !== undefined ? (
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
            {item.cost_margin.toFixed(0)}%
          </Badge>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell className="w-0">
        <TooltipProvider>
          <div className="flex items-center gap-0.5">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label={t("editTooltip")}
                  onClick={onEdit}
                >
                  <PencilIcon className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("editTooltip")}</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label={t("duplicateTooltip")}
                  onClick={onDuplicate}
                >
                  <CopyIcon className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("duplicateTooltip")}</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 hover:text-red-600 dark:hover:text-red-400"
                  aria-label={t("deleteTooltip")}
                  onClick={onDelete}
                >
                  <Trash2Icon className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("deleteTooltip")}</TooltipContent>
            </Tooltip>
          </div>
        </TooltipProvider>
      </TableCell>
    </TableRow>
  )
}

export function ItemsTable({
  items,
  categories,
  isReordering,
  onEditItem,
  onDuplicateItem,
  onDeleteItem,
}: ItemsTableProps) {
  const t = useTranslations("menu.items")
  const id = useId()

  const getCategoryForItem = (item: MenuItem) => {
    return categories.find((cat) => cat._id === item.category_id)
  }

  const sortedItems = [...items].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))

  return (
    <div className="w-full">
      <div className="[&>div]:rounded-sm [&>div]:border">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {isReordering && <TableHead className="w-8"></TableHead>}
              <TableHead className="w-8">
                <Checkbox id={id} aria-label={t("selectAll")} />
              </TableHead>
              <TableHead>{t("table.product")}</TableHead>
              <TableHead>{t("table.category")}</TableHead>
              <TableHead>{t("table.price")}</TableHead>
              <TableHead>{t("table.cost")}</TableHead>
              <TableHead>{t("table.margin")}</TableHead>
              <TableHead className="w-0">{t("table.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <SortableContext items={sortedItems.map((item) => item._id)} strategy={verticalListSortingStrategy}>
              {sortedItems.map((item) => (
                <SortableTableRow
                  key={item._id}
                  item={item}
                  category={getCategoryForItem(item)}
                  isReordering={isReordering}
                  onEdit={() => onEditItem(item)}
                  onDuplicate={() => onDuplicateItem(item._id)}
                  onDelete={() => onDeleteItem(item)}
                />
              ))}
            </SortableContext>
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

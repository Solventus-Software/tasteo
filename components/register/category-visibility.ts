import type { Category, MenuItem } from "@/components/menu/types"

/** Wildcards have their own button and menu-only dishes are sold inside a set menu. */
export function isSoldAlone(item: Pick<MenuItem, "item_type" | "is_menu_only">): boolean {
  return item.item_type !== "wildcard" && !item.is_menu_only
}

function hasOrderableItems(items?: MenuItem[] | null): boolean {
  return items?.some(isSoldAlone) ?? false
}

export function getVisibleSubcategories(category: Category): Category[] {
  return (category.subcategories ?? []).filter((subcategory) =>
    hasOrderableItems(subcategory.items)
  )
}

export function isVisibleTopLevelCategory(category: Category): boolean {
  return hasOrderableItems(category.items) || getVisibleSubcategories(category).length > 0
}

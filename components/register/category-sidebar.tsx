"use client"

import { memo, useEffect, useMemo, useRef, useState } from "react"
import { useTranslations } from "next-intl"
import { IconToolsKitchen2 } from "@tabler/icons-react"
import { cn } from "@/lib/utils"
import type { Category } from "@/components/menu/types"
import { isVisibleTopLevelCategory } from "@/components/register/category-visibility"

const categoryColors = [
  "bg-orange-500", "bg-green-500", "bg-blue-500", "bg-red-500",
  "bg-purple-500", "bg-teal-500", "bg-yellow-500", "bg-pink-500",
  "bg-indigo-500", "bg-cyan-500", "bg-amber-500", "bg-emerald-500",
]

interface RegisterCategorySidebarProps {
  categories: Category[]
  activeCategoryId: string | null
  onCategorySelect: (categoryId: string) => void
  onCategoryPointerDown?: (categoryId: string) => void
  /** Set menus get their own entry on top */
  hasMenus?: boolean
  menusActive?: boolean
  onMenusSelect?: () => void
}

export const RegisterCategorySidebar = memo(function RegisterCategorySidebar({
  categories,
  activeCategoryId,
  onCategorySelect,
  onCategoryPointerDown,
  hasMenus = false,
  menusActive = false,
  onMenusSelect,
}: RegisterCategorySidebarProps) {
  const t = useTranslations("register.setMenus")
  const [pressedCategoryId, setPressedCategoryId] = useState<string | null>(null)
  const pressedCategoryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const filteredCategories = useMemo(
    () => categories.filter(isVisibleTopLevelCategory),
    [categories]
  )

  useEffect(() => {
    return () => {
      if (pressedCategoryTimerRef.current) {
        clearTimeout(pressedCategoryTimerRef.current)
      }
    }
  }, [])

  return (
    <div className="hidden md:flex w-[140px] flex-shrink-0 flex-col bg-gray-50 dark:bg-[var(--color-muted)] border-r border-gray-200 dark:border-[var(--color-border)] h-full">
      <div className="flex-1 overflow-y-auto py-2 px-2 space-y-1.5">
        {hasMenus && (
          <button
            onClick={onMenusSelect}
            aria-pressed={menusActive}
            className={cn(
              "w-full rounded-lg px-2 py-3.5 flex items-center justify-center gap-1.5 transition text-xs font-bold leading-tight text-center",
              menusActive
                ? "bg-violet-600 text-white shadow-lg"
                : "bg-white dark:bg-[var(--color-card)] text-violet-700 dark:text-violet-300 border border-violet-300 dark:border-violet-700 hover:bg-violet-50 dark:hover:bg-violet-900/20"
            )}
          >
            <IconToolsKitchen2 className="h-4 w-4 shrink-0" />
            <span>{t("title")}</span>
          </button>
        )}
        {filteredCategories.map((category, index) => {
          const isActive = activeCategoryId === category._id
          const colorClass = categoryColors[index % categoryColors.length]

          return (
            <button
              key={category._id}
              onPointerDown={() => {
                setPressedCategoryId(category._id)
                onCategoryPointerDown?.(category._id)
              }}
              onClick={() => {
                if (pressedCategoryTimerRef.current) {
                  clearTimeout(pressedCategoryTimerRef.current)
                }
                pressedCategoryTimerRef.current = setTimeout(() => {
                  setPressedCategoryId((prev) => (prev === category._id ? null : prev))
                }, 240)
                onCategorySelect(category._id)
              }}
              aria-pressed={pressedCategoryId === category._id || isActive}
              className={cn(
                "w-full rounded-lg px-2 py-3.5 flex items-center justify-center transition text-xs font-bold leading-tight text-center",
                isActive
                  ? `${colorClass} text-white shadow-lg`
                  : "bg-white dark:bg-[var(--color-card)] text-gray-700 dark:text-foreground border border-gray-200 dark:border-[var(--color-border)] hover:bg-gray-50 dark:hover:bg-[var(--color-card)]",
                pressedCategoryId === category._id && "ring-2 ring-primary/50 scale-[0.99]"
              )}
              title={category.name}
            >
              <span className="line-clamp-3 w-full break-words">{category.name}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
})

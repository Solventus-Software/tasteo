"use client"

import { memo } from "react"
import { IconArrowLeft } from "@tabler/icons-react"
import { useTranslations } from "next-intl"
import { formatCurrency } from "@/lib/utils/currency"
import type { RegisterMenu } from "./types"

interface RegisterMenusViewProps {
  menus: RegisterMenu[]
  onMenuClick: (menu: RegisterMenu) => void
  onBack: () => void
  hasBottomBar?: boolean
}

export const RegisterMenusView = memo(function RegisterMenusView({
  menus,
  onMenuClick,
  onBack,
  hasBottomBar = false,
}: RegisterMenusViewProps) {
  const t = useTranslations("register")

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[var(--color-background)]">
      <div className={`flex-1 overflow-y-auto p-4 sm:p-5 md:p-6 ${hasBottomBar ? "pb-20 md:pb-4" : ""}`}>
        <button
          onClick={onBack}
          className="w-full h-12 sm:h-14 mb-2 sm:mb-3 rounded-xl sm:rounded-2xl border-2 border-dashed border-gray-300 dark:border-[var(--color-border)] flex items-center justify-center gap-2 text-gray-600 dark:text-muted-foreground text-sm font-semibold transition-[color,border-color,transform,filter] hover:border-gray-400 hover:text-gray-900 dark:hover:text-foreground active:brightness-95 active:scale-[0.99]"
        >
          <IconArrowLeft className="h-5 w-5" />
          <span>{t("actions.back")}</span>
        </button>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3 md:gap-4">
          {menus.map((menu) => (
            <button
              key={menu._id}
              type="button"
              onClick={() => onMenuClick(menu)}
              className="min-h-28 rounded-2xl p-4 text-left flex flex-col justify-between gap-3 bg-white dark:bg-[var(--color-card)] border border-gray-200 dark:border-[var(--color-border)] shadow-sm transition-[box-shadow,border-color,filter,transform] duration-200 hover:border-primary/50 active:brightness-95 active:scale-[0.99]"
            >
              <div className="min-w-0 w-full">
                <p className="font-semibold text-base text-gray-900 dark:text-foreground line-clamp-2 break-words">
                  {menu.name}
                </p>
                <p className="mt-1 text-xs text-gray-500 dark:text-muted-foreground line-clamp-2">
                  {menu.courses.map((course) => course.name).join(" · ")}
                </p>
              </div>
              <p className="text-lg font-bold text-gray-900 dark:text-foreground">{formatCurrency(menu.price)}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
})

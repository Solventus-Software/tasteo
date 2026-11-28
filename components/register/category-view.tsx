"use client"

import { memo, useEffect, useMemo, useRef, useState } from "react"
import Image from "next/image"
import { useTranslations } from "next-intl"
import { IconPlus, IconArrowLeft, IconShoppingCart, IconToolsKitchen2 } from "@tabler/icons-react"
import { formatCurrency } from "@/lib/utils/currency"
import { eurosToCents } from "@/convex/lib/currency"
import type { Category, MenuItem } from "@/components/menu/types"
import {
  getVisibleSubcategories,
  isSoldAlone,
  isVisibleTopLevelCategory,
} from "@/components/register/category-visibility"

interface PreparationZone {
  _id: string
  name: string
  color?: string
}

interface RegisterCategoryViewProps {
  categories: Category[]
  onCategoryClick: (categoryId: string) => void
  onCategoryPointerDown?: (categoryId: string) => void
  onItemClick?: (item: MenuItem) => void
  onItemPointerDown?: (item: MenuItem) => void
  onBack: () => void
  onAddWildcard?: (priceCents: number, quantity: number, name?: string, preparationZoneId?: string) => void
  onOpenWildcardDialog?: () => void
  preparationZones?: PreparationZone[]
  recentItems?: MenuItem[]
  tableNumber: string | null
  numberOfGuests: number | null
  showBackButton?: boolean
  hasBottomBar?: boolean
  /** Controlled parent category selection (lifted from sidebar) */
  selectedParentCategory?: Category | null
  /** Callback when parent category changes (for lifting state) */
  onParentCategoryChange?: (category: Category | null) => void
  /** Opens the set menus; absent when there are none */
  onMenusClick?: () => void
}

export const RegisterCategoryView = memo(function RegisterCategoryView({
  categories,
  onCategoryClick,
  onCategoryPointerDown,
  onItemClick,
  onItemPointerDown,
  onBack,
  onAddWildcard,
  onOpenWildcardDialog,
  preparationZones,
  recentItems = [],
  showBackButton = true,
  hasBottomBar = false,
  selectedParentCategory: controlledParent,
  onParentCategoryChange,
  onMenusClick,
}: RegisterCategoryViewProps) {
  const t = useTranslations("register")
  const [showWildcardInput, setShowWildcardInput] = useState(false)
  const [wildcardPrice, setWildcardPrice] = useState("")
  const [wildcardName, setWildcardName] = useState("")
  const [wildcardQuantity, setWildcardQuantity] = useState(1)
  const [wildcardZoneId, setWildcardZoneId] = useState<string | undefined>(undefined)
  const [pressedCategoryId, setPressedCategoryId] = useState<string | null>(null)
  const [pressedItemId, setPressedItemId] = useState<string | null>(null)
  const pressedCategoryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pressedItemTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const canUseWildcard = Boolean(onAddWildcard || onOpenWildcardDialog)

  useEffect(() => {
    return () => {
      if (pressedCategoryTimerRef.current) clearTimeout(pressedCategoryTimerRef.current)
      if (pressedItemTimerRef.current) clearTimeout(pressedItemTimerRef.current)
    }
  }, [])

  // Use controlled parent if provided, otherwise use internal state
  const [internalParent, setInternalParent] = useState<Category | null>(null)
  const selectedParentCategory = controlledParent !== undefined ? controlledParent : internalParent
  const setSelectedParentCategory = (cat: Category | null) => {
    if (onParentCategoryChange) {
      onParentCategoryChange(cat)
    } else {
      setInternalParent(cat)
    }
  }

  const handleAddWildcard = () => {
    const priceEuros = parseFloat(wildcardPrice)
    if (isNaN(priceEuros) || priceEuros <= 0 || !onAddWildcard) return
    onAddWildcard(eurosToCents(priceEuros), wildcardQuantity, wildcardName.trim() || undefined, wildcardZoneId)
    setShowWildcardInput(false)
    setWildcardPrice("")
    setWildcardName("")
    setWildcardQuantity(1)
    setWildcardZoneId(undefined)
  }
  const handleWildcardClick = () => {
    if (onOpenWildcardDialog) {
      onOpenWildcardDialog()
      return
    }
    if (onAddWildcard) {
      setShowWildcardInput(true)
    }
  }

  const categoryColors = [
    "bg-orange-500", "bg-green-500", "bg-blue-500", "bg-red-500",
    "bg-purple-500", "bg-teal-500", "bg-yellow-500", "bg-pink-500",
    "bg-indigo-500", "bg-cyan-500", "bg-amber-500", "bg-emerald-500",
  ]

  const registerCategoryPress = (categoryId: string) => {
    setPressedCategoryId(categoryId)
    if (pressedCategoryTimerRef.current) clearTimeout(pressedCategoryTimerRef.current)
    pressedCategoryTimerRef.current = setTimeout(() => {
      setPressedCategoryId((prev) => (prev === categoryId ? null : prev))
    }, 260)
  }

  const registerItemPress = (itemId: string) => {
    setPressedItemId(itemId)
    if (pressedItemTimerRef.current) clearTimeout(pressedItemTimerRef.current)
    pressedItemTimerRef.current = setTimeout(() => {
      setPressedItemId((prev) => (prev === itemId ? null : prev))
    }, 260)
  }

  const visibleTopLevelCategories = useMemo(
    () => categories.filter(isVisibleTopLevelCategory),
    [categories]
  )
  const visibleSubcategories = useMemo(
    () => (selectedParentCategory ? getVisibleSubcategories(selectedParentCategory) : []),
    [selectedParentCategory]
  )

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[var(--color-background)]">
      {/* Category Grid */}
      <div className={`flex-1 overflow-y-auto p-4 sm:p-5 md:px-6 ${hasBottomBar ? "pb-20 md:pb-4" : ""}`}>
        {showBackButton && !selectedParentCategory && (
          <button
            onClick={onBack}
            className="md:hidden w-full h-12 sm:h-14 mb-2 sm:mb-3 rounded-xl sm:rounded-2xl border-2 border-dashed border-gray-300 dark:border-[var(--color-border)] flex items-center justify-center gap-2 text-gray-600 dark:text-muted-foreground text-sm font-semibold transition-[color,border-color,transform,filter] hover:border-gray-400 hover:text-gray-900 dark:hover:text-foreground active:brightness-95 active:scale-[0.99]"
          >
            <IconArrowLeft className="h-5 w-5" />
            <span>{t("actions.back")}</span>
          </button>
        )}

        {/* Wildcard price input (expanded) */}
        {showWildcardInput && onAddWildcard && !onOpenWildcardDialog && (
          <div className="mb-4 p-4 rounded-2xl border-2 border-dashed border-gray-300 dark:border-[var(--color-border)] bg-gray-50 dark:bg-[var(--color-muted)] space-y-3">
            <div className="font-semibold text-gray-900 dark:text-foreground text-sm">{t("wildcard.title")}</div>
            <div>
              <label className="text-xs text-gray-600 dark:text-muted-foreground block mb-1">{t("wildcard.name")}</label>
              <input
                type="text"
                placeholder={t("wildcard.namePlaceholder")}
                value={wildcardName}
                onChange={(e) => setWildcardName(e.target.value)}
                autoFocus
                className="w-full h-10 px-3 rounded-lg border border-gray-300 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] text-gray-900 dark:text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div className="flex items-end gap-3">
              <div className="flex-1">
                <label className="text-xs text-gray-600 dark:text-muted-foreground block mb-1">{t("wildcard.price")}</label>
                <input
                  type="text"
                  inputMode="decimal"
                  pattern="[0-9]*[.,]?[0-9]*"
                  placeholder="0.00"
                  value={wildcardPrice}
                  onChange={(e) => {
                    const val = e.target.value.replace(",", ".")
                    if (val === "" || /^\d*\.?\d*$/.test(val)) {
                      setWildcardPrice(val)
                    }
                  }}
                  className="w-full h-10 px-3 rounded-lg border border-gray-300 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] text-gray-900 dark:text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div className="w-28">
                <label className="text-xs text-gray-600 dark:text-muted-foreground block mb-1">{t("itemConfig.quantity")}</label>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setWildcardQuantity(Math.max(1, wildcardQuantity - 1))}
                    className="h-10 w-10 rounded-lg border border-gray-300 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] text-gray-700 dark:text-foreground font-medium hover:bg-gray-100 dark:hover:bg-[var(--color-muted)]"
                  >
                    -
                  </button>
                  <span className="w-8 text-center text-sm font-medium text-gray-900 dark:text-foreground">{wildcardQuantity}</span>
                  <button
                    onClick={() => setWildcardQuantity(wildcardQuantity + 1)}
                    className="h-10 w-10 rounded-lg border border-gray-300 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] text-gray-700 dark:text-foreground font-medium hover:bg-gray-100 dark:hover:bg-[var(--color-muted)]"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
            {/* Zone selector */}
            {preparationZones && preparationZones.length > 0 && (
              <div>
                <label className="text-xs text-gray-600 dark:text-muted-foreground block mb-1">{t("wildcard.zone")}</label>
                <div className="flex flex-wrap gap-2">
                  {preparationZones.map((zone) => (
                    <button
                      key={zone._id}
                      type="button"
                      onClick={() => setWildcardZoneId(wildcardZoneId === zone._id ? undefined : zone._id)}
                      className={`
                        h-9 px-3 rounded-lg text-xs font-medium transition-colors
                        ${wildcardZoneId === zone._id
                          ? "bg-primary text-white shadow-sm"
                          : "border border-gray-300 dark:border-[var(--color-border)] text-gray-700 dark:text-foreground hover:bg-gray-100 dark:hover:bg-[var(--color-muted)]"
                        }
                      `}
                    >
                      {zone.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {wildcardPrice && parseFloat(wildcardPrice) > 0 && (
              <div className="text-xs text-gray-500 dark:text-muted-foreground">
                {t("wildcard.total", { amount: formatCurrency(eurosToCents(parseFloat(wildcardPrice)) * wildcardQuantity) })}
              </div>
            )}
            <div className="flex gap-2">
              <button
                onClick={handleAddWildcard}
                disabled={!wildcardPrice || parseFloat(wildcardPrice) <= 0}
                className="flex-1 h-10 rounded-lg bg-primary text-white font-medium text-sm disabled:opacity-50 hover:brightness-110 transition-[filter,opacity]"
              >
                {t("wildcard.add")}
              </button>
              <button
                onClick={() => {
                  setShowWildcardInput(false)
                  setWildcardPrice("")
                  setWildcardName("")
                  setWildcardQuantity(1)
                  setWildcardZoneId(undefined)
                }}
                className="h-10 px-4 rounded-lg border border-gray-300 dark:border-[var(--color-border)] text-gray-700 dark:text-foreground text-sm hover:bg-gray-100 dark:hover:bg-[var(--color-muted)] transition-colors"
              >
                {t("actions.cancel")}
              </button>
            </div>
          </div>
        )}

        {/* Subcategory drill-down: show subcategories FIRST, then parent's direct items */}
        {selectedParentCategory ? (
          <>
            {/* Keep personalized item always available */}
            {canUseWildcard && (
              <button
                onClick={handleWildcardClick}
                className="
                  w-full h-12 sm:h-14 mb-2 sm:mb-3 rounded-xl sm:rounded-2xl border-2 border-dashed border-gray-300 dark:border-[var(--color-border)]
                  flex items-center justify-center gap-2 text-gray-700 dark:text-foreground text-sm font-semibold
                  transition-[color,border-color,background-color,transform] hover:border-primary hover:text-primary hover:bg-primary/5 active:scale-[0.99]
                "
              >
                <IconPlus className="h-5 w-5" />
                <span>{t("wildcard.button")}</span>
              </button>
            )}

            {/* Mobile back card (desktop uses sidebar) */}
            <button
              onClick={() => setSelectedParentCategory(null)}
              className="md:hidden w-full h-12 sm:h-14 mb-2 sm:mb-3 rounded-xl sm:rounded-2xl border-2 border-dashed border-gray-300 dark:border-[var(--color-border)] flex items-center justify-center gap-2 text-gray-600 dark:text-muted-foreground text-sm font-semibold transition-[color,border-color,transform,filter] hover:border-gray-400 hover:text-gray-900 dark:hover:text-foreground active:brightness-95 active:scale-[0.99]"
            >
              <IconArrowLeft className="h-5 w-5" />
              <span>{t("actions.back")}</span>
            </button>

            {/* Subcategory buttons FIRST */}
            {visibleSubcategories.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-2 sm:gap-3 md:gap-4">
                {visibleSubcategories.map((subcategory, index) => (
                  <button
                    key={subcategory._id}
                    onPointerDown={() => {
                      registerCategoryPress(subcategory._id)
                      onCategoryPointerDown?.(subcategory._id)
                    }}
                    onClick={() => onCategoryClick(subcategory._id)}
                    aria-pressed={pressedCategoryId === subcategory._id}
                    className={`
                      ${categoryColors[index % categoryColors.length]}
                      h-20 sm:h-24 md:h-28 lg:h-32 rounded-xl sm:rounded-2xl p-2 sm:p-3 md:p-4 flex items-center justify-center
                      text-white text-xs sm:text-sm md:text-base lg:text-base font-semibold shadow-md
                      transition-[box-shadow,filter,transform] duration-200 hover:brightness-110 active:brightness-95 active:scale-[0.99]
                      ${pressedCategoryId === subcategory._id ? "ring-2 ring-white/80 scale-[0.99] shadow-xl" : ""}
                      break-words text-center px-2 w-full
                    `}
                  >
                    <span className="line-clamp-2 w-full">{subcategory.name}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Parent category's direct items AFTER subcategories - consistent card style */}
            {(() => {
              const parentItems = (selectedParentCategory.items || []).filter(
                item => isSoldAlone(item) && item.is_available !== false
              )
              if (parentItems.length === 0) return null
              return (
                <div className="mt-4">
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3 md:gap-4">
                    {parentItems.map((item) => (
                      <button
                        key={item._id}
                        onPointerDown={() => {
                          registerItemPress(item._id)
                          onItemPointerDown?.(item)
                        }}
                        onClick={() => onItemClick?.(item)}
                        aria-pressed={pressedItemId === item._id}
                        className={`
                          bg-white dark:bg-[var(--color-card)] rounded-xl sm:rounded-2xl overflow-hidden text-left border border-gray-200 dark:border-[var(--color-border)] shadow-sm transition-[box-shadow,border-color,filter,transform] duration-200 hover:border-primary/50 active:brightness-95 active:scale-[0.99]
                          ${pressedItemId === item._id ? "ring-2 ring-primary/60 border-primary/60 shadow-lg" : ""}
                        `}
                      >
                        {item.image_url ? (
                          <div className="aspect-square w-full overflow-hidden bg-gray-100 dark:bg-[var(--color-muted)] relative">
                            <Image
                              src={item.image_url}
                              alt={item.name}
                              fill
                              className="object-cover"
                            />
                          </div>
                        ) : (
                          <div className="aspect-square w-full bg-gray-100 dark:bg-[var(--color-muted)] flex items-center justify-center">
                            <IconShoppingCart className="h-8 w-8 text-gray-300 dark:text-muted-foreground" />
                          </div>
                        )}
                        <div className="p-2 sm:p-3">
                          <div className="font-semibold text-xs sm:text-sm text-gray-900 dark:text-foreground line-clamp-2 mb-0.5 break-words">
                            {item.name}
                          </div>
                          <div className="text-sm sm:text-base font-bold text-gray-900 dark:text-foreground">
                            {formatCurrency(item.price)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )
            })()}
          </>
        ) : (
          <div className="space-y-4">
            {recentItems.length > 0 && (
              <div className="hidden md:block">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-muted-foreground mb-2">
                  {t("categories.recent")}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3 md:gap-4">
                  {recentItems.slice(0, 10).map((item) => (
                    <button
                      key={`recent-${item._id}`}
                      onPointerDown={() => {
                        registerItemPress(item._id)
                        onItemPointerDown?.(item)
                      }}
                      onClick={() => onItemClick?.(item)}
                      aria-pressed={pressedItemId === item._id}
                      className={`
                        bg-white dark:bg-[var(--color-card)] rounded-xl sm:rounded-2xl overflow-hidden text-left border border-gray-200 dark:border-[var(--color-border)] shadow-sm transition-[box-shadow,border-color,filter,transform] duration-200 hover:border-primary/50 active:brightness-95 active:scale-[0.99]
                        ${pressedItemId === item._id ? "ring-2 ring-primary/60 border-primary/60 shadow-lg" : ""}
                      `}
                    >
                      {item.image_url ? (
                        <div className="aspect-square w-full overflow-hidden bg-gray-100 dark:bg-[var(--color-muted)] relative">
                          <Image
                            src={item.image_url}
                            alt={item.name}
                            fill
                            className="object-cover"
                          />
                        </div>
                      ) : (
                        <div className="aspect-square w-full bg-gray-100 dark:bg-[var(--color-muted)] flex items-center justify-center">
                          <IconShoppingCart className="h-8 w-8 text-gray-300 dark:text-muted-foreground" />
                        </div>
                      )}
                      <div className="p-2 sm:p-3">
                        <div className="font-semibold text-xs sm:text-sm text-gray-900 dark:text-foreground line-clamp-2 mb-0.5 break-words">
                          {item.name}
                        </div>
                        <div className="text-sm sm:text-base font-bold text-gray-900 dark:text-foreground">
                          {formatCurrency(item.price)}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-muted-foreground mb-2">
                {t("categories.title")}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-2 sm:gap-3 md:gap-4">
                {/* Wildcard button */}
                {canUseWildcard && (
                  <button
                    onClick={handleWildcardClick}
                    className="
                      h-20 sm:h-24 md:h-28 lg:h-32 rounded-xl sm:rounded-2xl p-2 sm:p-3 md:p-4 flex flex-col items-center justify-center
                      border-2 border-dashed border-gray-400 dark:border-[var(--color-border)] text-gray-600 dark:text-muted-foreground
                      text-xs sm:text-sm font-semibold
                      transition-[color,border-color,background-color,transform] duration-200 hover:border-primary hover:text-primary hover:bg-primary/5 active:scale-[0.99]
                      break-words text-center px-2 w-full
                    "
                  >
                    <IconPlus className="h-6 w-6 sm:h-7 sm:w-7 mb-1" />
                    <span className="line-clamp-2 w-full">{t("wildcard.button")}</span>
                  </button>
                )}

                {onMenusClick && (
                  <button
                    onClick={onMenusClick}
                    className="
                      bg-violet-600 h-20 sm:h-24 md:h-28 lg:h-32 rounded-xl sm:rounded-2xl p-2 sm:p-3 md:p-4 flex flex-col items-center justify-center gap-1
                      text-white text-xs sm:text-sm md:text-base font-semibold shadow-md
                      transition-[box-shadow,filter,transform] duration-200 hover:brightness-110 active:brightness-95 active:scale-[0.99]
                    "
                  >
                    <IconToolsKitchen2 className="h-6 w-6 sm:h-7 sm:w-7" />
                    <span>{t("setMenus.title")}</span>
                  </button>
                )}

                {visibleTopLevelCategories.map((category, index) => (
                  <button
                    key={category._id}
                    onPointerDown={() => {
                      registerCategoryPress(category._id)
                      onCategoryPointerDown?.(category._id)
                    }}
                    onClick={() => {
                      if (category.subcategories && category.subcategories.length > 0) {
                        setSelectedParentCategory(category)
                      } else {
                        onCategoryClick(category._id)
                      }
                    }}
                    aria-pressed={pressedCategoryId === category._id}
                    className={`
                      ${categoryColors[index % categoryColors.length]}
                      h-20 sm:h-24 md:h-28 lg:h-32 rounded-xl sm:rounded-2xl p-2 sm:p-3 md:p-4 flex items-center justify-center
                      text-white text-xs sm:text-sm md:text-base lg:text-base font-semibold shadow-md
                      transition-[box-shadow,filter,transform] duration-200 hover:brightness-110 active:brightness-95 active:scale-[0.99]
                      ${pressedCategoryId === category._id ? "ring-2 ring-white/80 scale-[0.99] shadow-xl" : ""}
                      break-words text-center px-2 w-full
                    `}
                  >
                    <span className="line-clamp-2 w-full">{category.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
})

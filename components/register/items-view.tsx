"use client"

import { memo, useEffect, useMemo, useRef, useState } from "react"
import Image from "next/image"
import { useTranslations } from "next-intl"
import { IconShoppingCart, IconArrowLeft, IconPlus } from "@tabler/icons-react"
import { formatCurrency } from "@/lib/utils/currency"
import { eurosToCents } from "@/convex/lib/currency"
import type { MenuItem } from "@/components/menu/types"

interface PreparationZone {
  _id: string
  name: string
  color?: string
}

interface RegisterItemsViewProps {
  items: MenuItem[]
  isLoading: boolean
  searchQuery: string
  onSearchChange: (query: string) => void
  onItemClick: (item: MenuItem) => void
  onItemPointerDown?: (item: MenuItem) => void
  onOpenWildcardDialog?: () => void
  onBack: () => void
  onAddWildcard?: (priceCents: number, quantity: number, name?: string, preparationZoneId?: string) => void
  preparationZones?: PreparationZone[]
  categoryName?: string
  hasBottomBar?: boolean
}

export const RegisterItemsView = memo(function RegisterItemsView({
  items,
  isLoading,
  onItemClick,
  onItemPointerDown,
  onOpenWildcardDialog,
  onBack,
  onAddWildcard,
  preparationZones,
  hasBottomBar = false,
}: RegisterItemsViewProps) {
  const t = useTranslations("register")
  const [showWildcardInput, setShowWildcardInput] = useState(false)
  const [wildcardPrice, setWildcardPrice] = useState("")
  const [wildcardName, setWildcardName] = useState("")
  const [wildcardQuantity, setWildcardQuantity] = useState(1)
  const [wildcardZoneId, setWildcardZoneId] = useState<string | undefined>(undefined)
  const [pressedItemId, setPressedItemId] = useState<string | null>(null)
  const pressedItemTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [visibleItemCount, setVisibleItemCount] = useState(36)

  useEffect(() => {
    return () => {
      if (pressedItemTimerRef.current) {
        clearTimeout(pressedItemTimerRef.current)
      }
    }
  }, [])

  const handleItemPointerDown = (item: MenuItem) => {
    setPressedItemId(item._id)
    if (pressedItemTimerRef.current) {
      clearTimeout(pressedItemTimerRef.current)
    }
    pressedItemTimerRef.current = setTimeout(() => {
      setPressedItemId((prev) => (prev === item._id ? null : prev))
    }, 260)
    onItemPointerDown?.(item)
  }

  // Stable fingerprint that changes only when the actual list of items changes
  // (e.g. different category selected, items added/removed), not on every
  // parent re-render from Convex subscription updates.
  const itemsFingerprint = useMemo(() => {
    if (items.length === 0) return "empty"
    return `${items.length}:${items[0]._id}:${items[items.length - 1]._id}`
  }, [items])

  useEffect(() => {
    const totalItems = items.length
    const initialCount = Math.min(36, totalItems)
    setVisibleItemCount(initialCount)

    if (totalItems <= initialCount || typeof window === "undefined") return

    let cancelled = false
    let timer: number | undefined
    const grow = () => {
      if (cancelled) return
      setVisibleItemCount((prev) => {
        const next = Math.min(totalItems, prev + 24)
        if (next < totalItems && !cancelled) {
          timer = window.setTimeout(grow, 16)
        }
        return next
      })
    }

    timer = window.setTimeout(grow, 16)
    return () => {
      cancelled = true
      if (timer !== undefined) {
        window.clearTimeout(timer)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsFingerprint])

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

  const canUseWildcard = Boolean(onOpenWildcardDialog || onAddWildcard)
  const visibleItems = items.slice(0, visibleItemCount)

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[var(--color-background)]">
      {/* Items Grid */}
      <div className={`flex-1 overflow-y-auto p-4 sm:p-5 md:p-6 ${hasBottomBar ? "pb-20 md:pb-4" : ""}`}>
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

        {isLoading ? (
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          </div>
        ) : items.length === 0 ? (
          <div className="space-y-3">
            {canUseWildcard && (
              <button
                onClick={handleWildcardClick}
                className="w-full h-12 sm:h-14 rounded-xl sm:rounded-2xl border-2 border-dashed border-gray-300 dark:border-[var(--color-border)] flex items-center justify-center gap-2 text-gray-700 dark:text-foreground text-sm font-semibold transition-[color,border-color,background-color,transform] hover:border-primary hover:text-primary hover:bg-primary/5 active:scale-[0.99]"
              >
                <IconPlus className="h-5 w-5" />
                <span>{t("wildcard.button")}</span>
              </button>
            )}
            <div className="text-center py-12 text-gray-400 dark:text-muted-foreground">
              <IconShoppingCart className="h-16 w-16 mx-auto mb-4 opacity-30" />
              <p className="text-lg font-medium">{t("items.noResults")}</p>
            </div>
          </div>
        ) : (
          <>
            {canUseWildcard && (
              <button
                onClick={handleWildcardClick}
                className="w-full h-12 sm:h-14 mb-2 sm:mb-3 rounded-xl sm:rounded-2xl border-2 border-dashed border-gray-300 dark:border-[var(--color-border)] flex items-center justify-center gap-2 text-gray-700 dark:text-foreground text-sm font-semibold transition-[color,border-color,background-color,transform] hover:border-primary hover:text-primary hover:bg-primary/5 active:scale-[0.99]"
              >
                <IconPlus className="h-5 w-5" />
                <span>{t("wildcard.button")}</span>
              </button>
            )}

            {/* Mobile back card */}
            <button
              onClick={onBack}
              className="md:hidden w-full h-12 sm:h-14 mb-2 sm:mb-3 rounded-xl sm:rounded-2xl border-2 border-dashed border-gray-300 dark:border-[var(--color-border)] flex items-center justify-center gap-2 text-gray-600 dark:text-muted-foreground text-sm font-semibold transition-[color,border-color,transform,filter] hover:border-gray-400 hover:text-gray-900 dark:hover:text-foreground active:brightness-95 active:scale-[0.99]"
            >
              <IconArrowLeft className="h-5 w-5" />
              <span>{t("actions.back")}</span>
            </button>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3 md:gap-4">
              {visibleItems.map((item) => (
                <button
                  key={item._id}
                  onClick={() => onItemClick(item)}
                  onPointerDown={() => {
                    handleItemPointerDown(item)
                  }}
                  disabled={!item.is_available}
                  aria-pressed={pressedItemId === item._id}
                  className={`
                    bg-white dark:bg-[var(--color-card)] rounded-2xl overflow-hidden text-left border border-gray-200 dark:border-[var(--color-border)] shadow-lg transition-[box-shadow,transform,opacity] duration-150
                    ${item.is_available
                      ? "cursor-pointer active:scale-[0.99]"
                      : "opacity-50 cursor-not-allowed"
                    }
                    ${pressedItemId === item._id ? "ring-2 ring-primary/60 border-primary/60 shadow-xl scale-[0.99]" : ""}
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
                      <IconShoppingCart className="h-12 w-12 text-gray-400 dark:text-muted-foreground" />
                    </div>
                  )}
                  <div className="p-3">
                    <div className="font-semibold text-sm text-gray-900 dark:text-foreground line-clamp-2 mb-1 break-words">
                      {item.name}
                    </div>
                    <div className="text-base font-bold text-gray-900 dark:text-foreground">
                      {formatCurrency(item.price)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
})

"use client"

import { useCallback, useMemo, useRef, useState } from "react"
import Image from "next/image"
import { useTranslations } from "next-intl"
import { IconArrowLeft, IconMinus, IconPlus, IconShoppingCart, IconNote, IconAlertCircleFilled, IconCircleCheckFilled } from "@tabler/icons-react"
import { formatCurrency } from "@/lib/utils/currency"
import type { MenuItem, ItemOptionGroup } from "@/components/menu/types"
import {
  describeOptions,
  findMissingGroup,
  OptionGroupPicker,
  orderOptionGroups,
  toggleOption,
} from "@/components/register/option-group-picker"

export interface RegisterItemConfigDraft {
  selectedOptions: { [optionGroupId: string]: string[] }
  quantity: number
  notes: string
}

interface RegisterItemConfigViewProps {
  item: MenuItem
  optionGroups: ItemOptionGroup[]
  isOptionsLoading?: boolean
  selectedOptions: { [optionGroupId: string]: string[] }
  quantity: number
  notes: string
  onConfirm: (draft: RegisterItemConfigDraft) => void | Promise<void>
  onBack: () => void
  confirmLabel?: string
  cartCount?: number
  cartTotal?: number
  onViewOrder?: () => void
}

export function RegisterItemConfigView({
  item,
  optionGroups,
  isOptionsLoading = false,
  selectedOptions,
  quantity,
  notes,
  onConfirm,
  onBack,
  confirmLabel,
  cartCount = 0,
  cartTotal = 0,
  onViewOrder,
}: RegisterItemConfigViewProps) {
  const t = useTranslations("register")
  const [localSelectedOptions, setLocalSelectedOptions] = useState(selectedOptions)
  const [localQuantity, setLocalQuantity] = useState(quantity)
  const [localNotes, setLocalNotes] = useState(notes)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [notesExpanded, setNotesExpanded] = useState(!!notes)
  const skipNextClickRef = useRef(false)
  const totalPrice = useMemo(
    () => (item.price + describeOptions(optionGroups, localSelectedOptions).price) * localQuantity,
    [item.price, localQuantity, localSelectedOptions, optionGroups]
  )
  const orderedOptionGroups = useMemo(() => orderOptionGroups(optionGroups), [optionGroups])
  const missingHint = useMemo(
    () => findMissingGroup(orderedOptionGroups, localSelectedOptions),
    [localSelectedOptions, orderedOptionGroups]
  )
  const hasMissingRequirements = missingHint !== undefined

  const handleToggleOption = useCallback((groupId: string, optionId: string, maxSelections: number) => {
    setLocalSelectedOptions((prev) => toggleOption(prev, groupId, optionId, maxSelections))
  }, [])

  const runInstantAction = useCallback((action: () => void, source: "pointer" | "click") => {
    if (source === "pointer") {
      skipNextClickRef.current = true
      action()
      return
    }
    if (skipNextClickRef.current) {
      skipNextClickRef.current = false
      return
    }
    action()
  }, [])

  const submitDraft = async () => {
    if (isSubmitting || hasMissingRequirements) return
    setIsSubmitting(true)
    try {
      await onConfirm({
        selectedOptions: localSelectedOptions,
        quantity: localQuantity,
        notes: localNotes,
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="flex-1 flex flex-col bg-gray-50 dark:bg-[var(--color-background)] min-h-0">
      {/* Scrollable content */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="pb-28">
          {/* Item hero section */}
          <div className="bg-white dark:bg-[var(--color-card)] border-b border-gray-200 dark:border-[var(--color-border)]">
            <div className="p-3 sm:p-4">
              <div className="flex items-center gap-3">
                <button
                  onClick={onBack}
                  className="shrink-0 h-10 w-10 rounded-xl bg-gray-100 dark:bg-[var(--color-muted)] flex items-center justify-center text-gray-500 dark:text-muted-foreground hover:text-gray-900 dark:hover:text-foreground hover:bg-gray-200 dark:hover:bg-[var(--color-border)] active:scale-95 transition-[color,background-color,transform]"
                >
                  <IconArrowLeft className="h-5 w-5" />
                </button>
                {item.image_url ? (
                  <div className="shrink-0 h-14 w-14 sm:h-16 sm:w-16 rounded-xl overflow-hidden bg-gray-100 dark:bg-[var(--color-muted)] relative shadow-sm">
                    <Image src={item.image_url} alt={item.name} fill className="object-cover" />
                  </div>
                ) : (
                  <div className="shrink-0 h-14 w-14 sm:h-16 sm:w-16 rounded-xl bg-gray-100 dark:bg-[var(--color-muted)] flex items-center justify-center shadow-sm">
                    <IconShoppingCart className="h-6 w-6 text-gray-300 dark:text-gray-600" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <h2 className="font-bold text-base sm:text-lg text-gray-900 dark:text-foreground truncate leading-tight">
                    {item.name}
                  </h2>
                  <div className="text-sm sm:text-base font-bold text-orange-600 dark:text-orange-400 mt-0.5">
                    {formatCurrency(item.price)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Option groups */}
          <div className="p-3 sm:p-4 space-y-2.5">
            {/* Loading skeleton */}
            {isOptionsLoading && optionGroups.length === 0 && (
              <div className="rounded-xl border border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] overflow-hidden">
                <div className="px-3.5 py-2.5">
                  <div className="h-4 w-32 rounded bg-gray-200 dark:bg-[var(--color-muted)] animate-pulse" />
                </div>
                <div className="px-3 pb-3 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {[0, 1, 2, 3, 4, 5].map((index) => (
                    <div
                      key={index}
                      className="h-11 sm:h-12 rounded-lg bg-gray-100 dark:bg-[var(--color-muted)] animate-pulse"
                      style={{ animationDelay: `${index * 80}ms` }}
                    />
                  ))}
                </div>
              </div>
            )}

            <OptionGroupPicker
              groups={orderedOptionGroups}
              selected={localSelectedOptions}
              onToggle={handleToggleOption}
            />

            {/* Notes toggle/input */}
            {notesExpanded ? (
              <div className="rounded-xl border border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] overflow-hidden">
                <div className="px-3.5 py-2.5 flex items-center gap-2">
                  <IconNote className="h-4 w-4 text-gray-400 dark:text-gray-500 shrink-0" />
                  <span className="text-[13px] sm:text-sm font-semibold text-gray-900 dark:text-foreground">
                    {t("itemConfig.notes")}
                  </span>
                </div>
                <div className="px-3 pb-3">
                  <input
                    type="text"
                    value={localNotes}
                    onChange={(e) => setLocalNotes(e.target.value)}
                    placeholder={t("itemConfig.notesPlaceholder")}
                    autoFocus={!notes}
                    className="w-full h-11 px-3 rounded-lg border border-gray-200 dark:border-[var(--color-border)] bg-gray-50 dark:bg-[var(--color-muted)] text-gray-900 dark:text-foreground text-sm placeholder:text-gray-400 dark:placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500/50 transition-colors"
                  />
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setNotesExpanded(true)}
                className="w-full h-11 rounded-xl border border-dashed border-gray-300 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] flex items-center justify-center gap-2 text-gray-500 dark:text-muted-foreground text-sm font-medium hover:border-gray-400 dark:hover:border-gray-500 hover:text-gray-700 dark:hover:text-foreground transition-colors"
              >
                <IconNote className="h-4 w-4" />
                {t("itemConfig.addNote")}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Sticky footer */}
      <div className="border-t border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] p-3 sm:p-4 space-y-2.5 shadow-[0_-4px_20px_-4px_rgba(0,0,0,0.08)] dark:shadow-[0_-4px_20px_-4px_rgba(0,0,0,0.3)]">
        {/* Status line + view order */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {hasMissingRequirements && missingHint ? (
              <>
                <IconAlertCircleFilled className="h-3.5 w-3.5 text-red-500 dark:text-red-400 shrink-0" />
                <p className="text-xs font-medium text-red-600 dark:text-red-400">
                  {t("setMenus.missing", { count: missingHint.missing, name: missingHint.group.name })}
                </p>
              </>
            ) : (
              <>
                <IconCircleCheckFilled className="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400 shrink-0" />
                <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  {t("setMenus.ready")}
                </p>
              </>
            )}
          </div>
          {onViewOrder && cartCount > 0 && (
            <button
              type="button"
              onClick={onViewOrder}
              className="md:hidden text-xs font-semibold text-orange-600 dark:text-orange-400 hover:opacity-80 transition-opacity"
            >
              {t("cart.viewOrder")} ({cartCount}) · {formatCurrency(cartTotal)}
            </button>
          )}
        </div>

        {/* Quantity + CTA */}
        <div className="flex items-center gap-2.5">
          <div className="flex items-center border border-gray-200 dark:border-[var(--color-border)] rounded-xl bg-gray-50 dark:bg-[var(--color-muted)] shrink-0 overflow-hidden">
            <button
              type="button"
              onPointerDown={() => runInstantAction(() => setLocalQuantity((prev) => Math.max(1, prev - 1)), "pointer")}
              onClick={() => runInstantAction(() => setLocalQuantity((prev) => Math.max(1, prev - 1)), "click")}
              className="h-12 w-11 flex items-center justify-center text-gray-500 dark:text-muted-foreground hover:text-gray-900 dark:hover:text-foreground hover:bg-gray-100 dark:hover:bg-[var(--color-border)] active:bg-gray-200 transition-colors"
            >
              <IconMinus className="h-4 w-4" strokeWidth={2.5} />
            </button>
            <span className="w-8 text-center text-base font-bold text-gray-900 dark:text-foreground tabular-nums select-none">
              {localQuantity}
            </span>
            <button
              type="button"
              onPointerDown={() => runInstantAction(() => setLocalQuantity((prev) => prev + 1), "pointer")}
              onClick={() => runInstantAction(() => setLocalQuantity((prev) => prev + 1), "click")}
              className="h-12 w-11 flex items-center justify-center text-gray-500 dark:text-muted-foreground hover:text-gray-900 dark:hover:text-foreground hover:bg-gray-100 dark:hover:bg-[var(--color-border)] active:bg-gray-200 transition-colors"
            >
              <IconPlus className="h-4 w-4" strokeWidth={2.5} />
            </button>
          </div>
          <button
            onClick={() => {
              void submitDraft()
            }}
            disabled={isSubmitting || hasMissingRequirements}
            className={`
              flex-1 h-12 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-[background-color,transform] shadow-sm select-none
              ${hasMissingRequirements || isSubmitting
                ? "bg-gray-200 dark:bg-gray-700 text-gray-400 dark:text-gray-500 cursor-not-allowed"
                : "bg-orange-500 hover:bg-orange-600 active:bg-orange-700 text-white shadow-orange-500/25 dark:shadow-orange-500/15 active:scale-[0.99]"
              }
            `}
          >
            <span>{isSubmitting ? t("actions.saving") : confirmLabel ?? t("itemConfig.addToCart")}</span>
            <span className={hasMissingRequirements || isSubmitting ? "text-gray-300 dark:text-gray-600" : "text-white/60"}>·</span>
            <span className={hasMissingRequirements || isSubmitting ? "" : "font-bold"}>{formatCurrency(totalPrice)}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

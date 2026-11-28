"use client"

import { memo, useEffect, useMemo, useRef, useState } from "react"
import { IconCheck, IconCircleCheckFilled } from "@tabler/icons-react"
import { useTranslations } from "next-intl"
import { optionPrice } from "@/lib/utils/option-price"
import { formatCurrency } from "@/lib/utils/currency"
import type { ItemOption, ItemOptionGroup } from "@/components/menu/types"

export type SelectedOptions = { [optionGroupId: string]: string[] }

/** Groups worth showing, required ones first. */
export function orderOptionGroups(groups: ItemOptionGroup[]): ItemOptionGroup[] {
  return groups
    // An optional group with nothing to pick is only an empty heading.
    .filter((group) => (group.options?.length ?? 0) > 0 || group.min_selections > 0)
    .sort((a, b) => Number(b.min_selections > 0) - Number(a.min_selections > 0))
}

/** First required group that still needs choices. */
export function findMissingGroup(groups: ItemOptionGroup[], selected: SelectedOptions) {
  for (const group of groups) {
    const missing = group.min_selections - (selected[group._id]?.length ?? 0)
    if (group.min_selections > 0 && missing > 0) return { group, missing }
  }
  return undefined
}

export function toggleOption(
  selected: SelectedOptions,
  groupId: string,
  optionId: string,
  maxSelections: number
): SelectedOptions {
  const current = selected[groupId] || []
  if (current.includes(optionId)) {
    return { ...selected, [groupId]: current.filter((id) => id !== optionId) }
  }
  if (maxSelections <= 1) return { ...selected, [groupId]: [optionId] }
  if (current.length >= maxSelections) return selected
  return { ...selected, [groupId]: [...current, optionId] }
}

/** Names and supplements of the chosen options. */
export function describeOptions(groups: ItemOptionGroup[], selected: SelectedOptions) {
  const chosen = groups.flatMap((group) =>
    (selected[group._id] ?? []).flatMap((id) => group.options?.find((option) => option._id === id) ?? [])
  )
  return {
    names: chosen.map((option) => option.name),
    price: chosen.reduce((sum, option) => sum + optionPrice(option), 0),
  }
}

interface OptionGroupPickerProps {
  /** From `orderOptionGroups` */
  groups: ItemOptionGroup[]
  selected: SelectedOptions
  onToggle: (groupId: string, optionId: string, maxSelections: number) => void
}

export const OptionGroupPicker = memo(function OptionGroupPicker({
  groups,
  selected,
  onToggle,
}: OptionGroupPickerProps) {
  const t = useTranslations("register")
  const [pressedOptionId, setPressedOptionId] = useState<string | null>(null)
  const pressedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const skipNextClickRef = useRef(false)

  useEffect(() => {
    return () => {
      if (pressedTimerRef.current) clearTimeout(pressedTimerRef.current)
    }
  }, [])

  return useMemo(() => {
    const press = (groupId: string, optionId: string, maxSelections: number) => {
      setPressedOptionId(optionId)
      if (pressedTimerRef.current) clearTimeout(pressedTimerRef.current)
      pressedTimerRef.current = setTimeout(() => {
        setPressedOptionId((prev) => (prev === optionId ? null : prev))
      }, 220)
      onToggle(groupId, optionId, maxSelections)
    }

    return groups.map((group) => {
      const selectedCount = selected[group._id]?.length || 0
      const maxSelections = Math.max(1, group.max_selections)
      const hasMinConstraint = group.min_selections > 0
      const missingRequired = hasMinConstraint && selectedCount < group.min_selections
      const isGroupComplete = hasMinConstraint && selectedCount >= group.min_selections

      return (
        <div
          key={group._id}
          className={`
            rounded-xl border overflow-hidden transition-colors
            ${missingRequired
              ? "border-red-200 dark:border-red-500/30 bg-red-50/40 dark:bg-red-950/10"
              : isGroupComplete
                ? "border-emerald-200 dark:border-emerald-500/20 bg-emerald-50/30 dark:bg-emerald-950/10"
                : "border-gray-200 dark:border-[var(--color-border)] bg-gray-50/50 dark:bg-[var(--color-muted)]/30"
            }
          `}
        >
          {/* Group header */}
          <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[13px] sm:text-sm font-semibold text-gray-900 dark:text-foreground truncate">
                {group.name}
              </span>
              {hasMinConstraint && (
                missingRequired ? (
                  <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400 bg-red-100 dark:bg-red-500/15 px-1.5 py-0.5 rounded-md">
                    {t("setMenus.required")}
                  </span>
                ) : (
                  <IconCircleCheckFilled className="shrink-0 h-4 w-4 text-emerald-500 dark:text-emerald-400" />
                )
              )}
            </div>
            <div className="shrink-0 flex items-center gap-1.5">
              {/* Progress dots based on max selections */}
              {maxSelections <= 8 && (
                <div className="flex items-center gap-0.5">
                  {Array.from({ length: maxSelections }).map((_, i) => (
                    <div
                      key={i}
                      className={`h-1.5 w-1.5 rounded-full transition-colors ${
                        i < selectedCount
                          ? missingRequired
                            ? "bg-red-400 dark:bg-red-400"
                            : "bg-emerald-500 dark:bg-emerald-400"
                          : "bg-gray-300 dark:bg-gray-600"
                      }`}
                    />
                  ))}
                </div>
              )}
              <span className={`text-[11px] font-semibold tabular-nums ${
                missingRequired
                  ? "text-red-500 dark:text-red-400"
                  : selectedCount > 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-gray-400 dark:text-gray-500"
              }`}>
                {selectedCount}/{maxSelections}
              </span>
            </div>
          </div>

          {/* Options grid */}
          <div className="px-3 pb-3 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {(group.options || []).map((option: ItemOption) => {
              const isSelected = selected[group._id]?.includes(option._id) || false
              return (
                <button
                  key={option._id}
                  type="button"
                  onPointerDown={() => {
                    skipNextClickRef.current = true
                    press(group._id, option._id, maxSelections)
                  }}
                  onClick={() => {
                    // Already handled on pointer down; keyboards only send the click.
                    if (skipNextClickRef.current) {
                      skipNextClickRef.current = false
                      return
                    }
                    press(group._id, option._id, maxSelections)
                  }}
                  aria-pressed={isSelected}
                  className={`
                    relative h-11 sm:h-12 px-3 rounded-lg text-[13px] sm:text-sm font-medium transition-[color,background-color,box-shadow,transform] duration-150
                    flex items-center justify-center gap-1.5 select-none
                    ${isSelected
                      ? "bg-orange-500 dark:bg-orange-500 text-white shadow-sm shadow-orange-500/25 dark:shadow-orange-500/20"
                      : "bg-white dark:bg-[var(--color-card)] text-gray-700 dark:text-foreground border border-gray-200 dark:border-[var(--color-border)] hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] active:bg-gray-100 dark:active:bg-[var(--color-muted)]"
                    }
                    ${pressedOptionId === option._id ? "scale-[0.97]" : ""}
                  `}
                >
                  {isSelected && (
                    <IconCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={3} />
                  )}
                  <span className="truncate">{option.name}</span>
                  {optionPrice(option) !== 0 && (
                    <span className={`shrink-0 text-[11px] sm:text-xs ${isSelected ? "opacity-75" : "text-gray-400 dark:text-gray-500"}`}>
                      {optionPrice(option) > 0 ? "+" : ""}{formatCurrency(optionPrice(option))}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )
    })
  }, [groups, onToggle, pressedOptionId, selected, t])
})

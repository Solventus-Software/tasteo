"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  IconAlertCircleFilled,
  IconArrowLeft,
  IconCheck,
  IconCircleCheckFilled,
  IconMinus,
  IconPlus,
} from "@tabler/icons-react"
import { useTranslations } from "next-intl"
import { courseMinimum } from "@/convex/lib/menuCourses"
import { formatCurrency } from "@/lib/utils/currency"
import { useItemOptionGroupsConvex } from "@/lib/hooks/use-restaurants"
import type { ItemOptionGroup } from "@/components/menu/types"
import {
  describeOptions,
  findMissingGroup,
  OptionGroupPicker,
  orderOptionGroups,
  toggleOption,
  type SelectedOptions,
} from "./option-group-picker"
import type { MenuChoice, RegisterMenu } from "./types"

type Course = RegisterMenu["courses"][number]

export interface RegisterMenuDraft {
  choices: MenuChoice[]
  quantity: number
  notes: string
  unitPrice: number
}

interface RegisterMenuConfigViewProps {
  menu: RegisterMenu
  initial?: { choices: MenuChoice[]; quantity: number; notes: string }
  onConfirm: (draft: RegisterMenuDraft) => void
  onBack: () => void
}

const choiceKey = (courseId: string, itemId: string) => `${courseId}:${itemId}`

/** Dishes there is nothing to decide about. */
function presetDishes(menu: RegisterMenu, course: Course): string[] {
  const available = course.dishes.filter((dish) => dish.is_available).map((dish) => dish._id as string)
  if (menu.kind === "fixed") return available.slice(0, course.max_selections || available.length)
  return available.length === 1 && courseMinimum(course, 0) > 0 ? available : []
}

/** Options of one chosen dish. Loads them and reports them to the screen. */
function DishOptions({
  itemId,
  itemName,
  selected,
  onLoaded,
  onToggle,
}: {
  itemId: string
  itemName: string
  selected: SelectedOptions
  onLoaded: (itemId: string, groups: ItemOptionGroup[]) => void
  onToggle: (groupId: string, optionId: string, maxSelections: number) => void
}) {
  const { optionGroups, isLoading } = useItemOptionGroupsConvex(itemId)
  const groups = useMemo(() => orderOptionGroups(optionGroups as ItemOptionGroup[]), [optionGroups])

  useEffect(() => {
    if (!isLoading) onLoaded(itemId, groups)
  }, [groups, isLoading, itemId, onLoaded])

  if (isLoading) {
    return <div className="h-12 rounded-lg bg-gray-100 dark:bg-[var(--color-muted)] animate-pulse" />
  }
  if (groups.length === 0) return null
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-gray-500 dark:text-muted-foreground">{itemName}</p>
      <OptionGroupPicker groups={groups} selected={selected} onToggle={onToggle} />
    </div>
  )
}

export function RegisterMenuConfigView({ menu, initial, onConfirm, onBack }: RegisterMenuConfigViewProps) {
  const t = useTranslations("register")
  const [chosen, setChosen] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(
      menu.courses.map((course) => [
        course._id,
        initial
          ? initial.choices.filter((choice) => choice.courseId === course._id).map((choice) => choice.itemId)
          : presetDishes(menu, course),
      ])
    )
  )
  const [options, setOptions] = useState<Record<string, SelectedOptions>>(() =>
    Object.fromEntries(
      (initial?.choices ?? []).map((choice) => [choiceKey(choice.courseId, choice.itemId), choice.selectedOptions])
    )
  )
  const [groupsByItem, setGroupsByItem] = useState<Record<string, ItemOptionGroup[]>>({})
  const [quantity, setQuantity] = useState(initial?.quantity ?? 1)
  const [notes, setNotes] = useState(initial?.notes ?? "")

  const handleLoaded = useCallback((itemId: string, groups: ItemOptionGroup[]) => {
    setGroupsByItem((prev) => (prev[itemId] === groups ? prev : { ...prev, [itemId]: groups }))
  }, [])

  const toggleDish = (course: Course, itemId: string) => {
    setChosen((prev) => {
      const current = prev[course._id] ?? []
      if (current.includes(itemId)) {
        return { ...prev, [course._id]: current.filter((id) => id !== itemId) }
      }
      const max = course.max_selections || course.dishes.length
      // A full course swaps its oldest dish, so one tap is enough to change it.
      return { ...prev, [course._id]: [...current, itemId].slice(-max) }
    })
  }

  // Everything below follows from the choices: what is missing, and the price.
  let missing: string | undefined
  let unitPrice = menu.price
  const choices: MenuChoice[] = []
  for (const course of menu.courses) {
    const itemIds = chosen[course._id] ?? []
    const lacking = courseMinimum(course, itemIds.length) - itemIds.length
    if (lacking > 0) missing ??= t("setMenus.missing", { count: lacking, name: course.name })
    for (const dish of course.dishes) {
      if (!itemIds.includes(dish._id)) continue
      const selectedOptions = options[choiceKey(course._id, dish._id)] ?? {}
      const groups = groupsByItem[dish._id]
      if (dish.has_option_groups && !groups) missing ??= t("setMenus.loading")
      const missingGroup = findMissingGroup(groups ?? [], selectedOptions)
      if (missingGroup) {
        missing ??= t("setMenus.missing", {
          count: missingGroup.missing,
          name: `${dish.name} · ${missingGroup.group.name}`,
        })
      }
      const { names, price } = describeOptions(groups ?? [], selectedOptions)
      unitPrice += price
      choices.push({ courseId: course._id, itemId: dish._id, name: dish.name, selectedOptions, optionNames: names })
    }
  }
  if (choices.length === 0) missing ??= t("setMenus.empty")
  const canConfirm = missing === undefined

  return (
    <div className="flex-1 flex flex-col bg-gray-50 dark:bg-[var(--color-background)] min-h-0">
      <div className="bg-white dark:bg-[var(--color-card)] border-b border-gray-200 dark:border-[var(--color-border)] p-3 sm:p-4 flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label={t("actions.back")}
          className="shrink-0 h-10 w-10 rounded-xl bg-gray-100 dark:bg-[var(--color-muted)] flex items-center justify-center text-gray-500 dark:text-muted-foreground hover:text-gray-900 dark:hover:text-foreground active:scale-95 transition-[color,transform]"
        >
          <IconArrowLeft className="h-5 w-5" />
        </button>
        <div className="flex-1 min-w-0">
          <h2 className="font-bold text-base sm:text-lg text-gray-900 dark:text-foreground truncate leading-tight">
            {menu.name}
          </h2>
          <p className="text-sm sm:text-base font-bold text-orange-600 dark:text-orange-400 mt-0.5">
            {formatCurrency(menu.price)}
          </p>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-2.5">
        {menu.courses.map((course) => {
          const itemIds = chosen[course._id] ?? []
          const min = courseMinimum(course, itemIds.length)
          const lacking = itemIds.length < min
          const max = course.max_selections || course.dishes.length
          return (
            <section
              key={course._id}
              className={`rounded-xl border overflow-hidden ${
                lacking
                  ? "border-red-200 dark:border-red-500/30 bg-red-50/40 dark:bg-red-950/10"
                  : itemIds.length > 0
                    ? "border-emerald-200 dark:border-emerald-500/20 bg-emerald-50/30 dark:bg-emerald-950/10"
                    : "border-gray-200 dark:border-[var(--color-border)] bg-gray-50/50 dark:bg-[var(--color-muted)]/30"
              }`}
            >
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-[13px] sm:text-sm font-semibold text-gray-900 dark:text-foreground truncate">
                    {course.name}
                  </h3>
                  {lacking ? (
                    <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400 bg-red-100 dark:bg-red-500/15 px-1.5 py-0.5 rounded-md">
                      {t("setMenus.required")}
                    </span>
                  ) : itemIds.length > 0 ? (
                    <IconCircleCheckFilled className="shrink-0 h-4 w-4 text-emerald-500 dark:text-emerald-400" />
                  ) : (
                    <span className="shrink-0 text-[11px] text-gray-500 dark:text-muted-foreground">
                      {t("setMenus.optional")}
                    </span>
                  )}
                </div>
                <span className="shrink-0 text-[11px] font-semibold tabular-nums text-gray-500 dark:text-muted-foreground">
                  {itemIds.length}/{max}
                </span>
              </div>

              <div className="px-3 pb-3 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {course.dishes.map((dish) => {
                  const isSelected = itemIds.includes(dish._id)
                  return (
                    <button
                      key={dish._id}
                      type="button"
                      onClick={() => toggleDish(course, dish._id)}
                      disabled={!dish.is_available && !isSelected}
                      aria-pressed={isSelected}
                      className={`min-h-12 px-3 py-2 rounded-lg text-[13px] sm:text-sm font-medium flex items-center justify-center gap-1.5 select-none disabled:opacity-50 disabled:cursor-not-allowed ${
                        isSelected
                          ? "bg-orange-500 text-white shadow-sm"
                          : "bg-white dark:bg-[var(--color-card)] text-gray-700 dark:text-foreground border border-gray-200 dark:border-[var(--color-border)] active:bg-gray-100 dark:active:bg-[var(--color-muted)]"
                      }`}
                    >
                      {isSelected && <IconCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={3} />}
                      <span className="line-clamp-2 break-words">
                        {dish.name}
                        {!dish.is_available && ` (${t("setMenus.soldOut")})`}
                      </span>
                    </button>
                  )
                })}
              </div>

              {course.dishes
                .filter((dish) => dish.has_option_groups && itemIds.includes(dish._id))
                .map((dish) => {
                  const key = choiceKey(course._id, dish._id)
                  return (
                    <div key={key} className="px-3 pb-3">
                      <DishOptions
                        itemId={dish._id}
                        itemName={dish.name}
                        selected={options[key] ?? {}}
                        onLoaded={handleLoaded}
                        onToggle={(groupId, optionId, maxSelections) =>
                          setOptions((prev) => ({
                            ...prev,
                            [key]: toggleOption(prev[key] ?? {}, groupId, optionId, maxSelections),
                          }))
                        }
                      />
                    </div>
                  )
                })}
            </section>
          )
        })}

        <input
          type="text"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder={t("setMenus.notes")}
          aria-label={t("setMenus.notes")}
          className="w-full h-11 px-3 rounded-xl border border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] text-gray-900 dark:text-foreground text-sm placeholder:text-gray-400 dark:placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500/50"
        />
      </div>

      <div className="border-t border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] p-3 sm:p-4 space-y-2.5">
        <p
          className={`flex items-center gap-1.5 text-xs font-medium ${
            canConfirm ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"
          }`}
        >
          {canConfirm ? (
            <IconCircleCheckFilled className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <IconAlertCircleFilled className="h-3.5 w-3.5 shrink-0" />
          )}
          {missing ?? t("setMenus.ready")}
        </p>
        <div className="flex items-center gap-2.5">
          <div className="flex items-center border border-gray-200 dark:border-[var(--color-border)] rounded-xl bg-gray-50 dark:bg-[var(--color-muted)] shrink-0 overflow-hidden">
            <button
              type="button"
              aria-label={t("setMenus.less")}
              onClick={() => setQuantity((prev) => Math.max(1, prev - 1))}
              className="h-12 w-11 flex items-center justify-center text-gray-500 dark:text-muted-foreground active:bg-gray-200"
            >
              <IconMinus className="h-4 w-4" strokeWidth={2.5} />
            </button>
            <span className="w-8 text-center text-base font-bold text-gray-900 dark:text-foreground tabular-nums select-none">
              {quantity}
            </span>
            <button
              type="button"
              aria-label={t("setMenus.more")}
              onClick={() => setQuantity((prev) => prev + 1)}
              className="h-12 w-11 flex items-center justify-center text-gray-500 dark:text-muted-foreground active:bg-gray-200"
            >
              <IconPlus className="h-4 w-4" strokeWidth={2.5} />
            </button>
          </div>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={() => onConfirm({ choices, quantity, notes: notes.trim(), unitPrice })}
            className={`flex-1 h-12 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 select-none ${
              canConfirm
                ? "bg-orange-500 hover:bg-orange-600 active:bg-orange-700 text-white shadow-sm"
                : "bg-gray-200 dark:bg-gray-700 text-gray-400 dark:text-gray-500 cursor-not-allowed"
            }`}
          >
            <span>{initial ? t("setMenus.save") : t("setMenus.add")}</span>
            <span aria-hidden>·</span>
            <span className="font-bold">{formatCurrency(unitPrice * quantity)}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

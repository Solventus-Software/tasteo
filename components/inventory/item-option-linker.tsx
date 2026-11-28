"use client"

import { useState, useMemo, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import {
  ChevronDown,
  ChevronRight,
  CheckSquare,
  Square,
  Layers,
} from "lucide-react"
import {
  useLinkedOptionsForItem,
  useAvailableOptionsForItem,
  useLinkOptionToItem,
  useUnlinkOptionFromItem,
  useBulkLinkOptionsToItem,
  type LinkedOption,
  type AvailableOption,
} from "@/lib/hooks/use-category-option-groups"
import { useTranslations } from "next-intl"
import { formatCurrency } from "@/lib/utils/currency"

interface ItemOptionLinkerProps {
  itemId: string
  categoryId: string
  categoryName: string
}

// Type for grouped options (either available or linked)
interface OptionGroup {
  groupId: string
  groupName: string
  description?: string
  minSelections: number
  maxSelections: number
  isActive: boolean
  sortOrder: number
  options: Array<LinkedOption | AvailableOption>
  isLinkedGroup: boolean
}

export function ItemOptionLinker({
  itemId,
  categoryName,
}: ItemOptionLinkerProps) {
  const t = useTranslations("itemForm")

  // State
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set())

  // Fetch data
  const { linkedOptions, isLoading: isLoadingLinked } = useLinkedOptionsForItem(itemId)
  const { availableOptions, isLoading: isLoadingAvailable } = useAvailableOptionsForItem(itemId)

  // Mutations
  const linkOption = useLinkOptionToItem()
  const unlinkOption = useUnlinkOptionFromItem()
  const bulkLinkOptions = useBulkLinkOptionsToItem()

  const isLoading = isLoadingLinked || isLoadingAvailable

  // Group options by their option group
  const groupedOptions = useMemo(() => {
    const groups = new Map<string, OptionGroup>()

    // Add linked options to their groups
    linkedOptions.forEach((option) => {
      const groupId = option.group._id
      if (!groups.has(groupId)) {
        groups.set(groupId, {
          groupId,
          groupName: option.group.name,
          description: option.group.description,
          minSelections: option.group.min_selections,
          maxSelections: option.group.max_selections,
          isActive: option.group.is_active,
          sortOrder: option.group.sort_order,
          options: [],
          isLinkedGroup: true,
        })
      }
      groups.get(groupId)!.options.push(option)
    })

    // Add available (unlinked) options to their groups
    availableOptions.forEach((option) => {
      const groupId = option.group._id
      if (!groups.has(groupId)) {
        groups.set(groupId, {
          groupId,
          groupName: option.group.name,
          description: option.group.description,
          minSelections: option.group.min_selections,
          maxSelections: option.group.max_selections,
          isActive: option.group.is_active,
          sortOrder: option.group.sort_order,
          options: [],
          isLinkedGroup: false,
        })
      }
      groups.get(groupId)!.options.push(option)
    })

    // Sort groups by sort_order
    return Array.from(groups.values()).sort((a, b) => a.sortOrder - b.sortOrder)
  }, [linkedOptions, availableOptions])

  // Check if an option is linked
  const isOptionLinked = useCallback(
    (optionId: string) => {
      return linkedOptions.some((o) => o._id === optionId)
    },
    [linkedOptions]
  )

  // Toggle group expansion
  const toggleGroupExpansion = (groupId: string) => {
    setExpandedGroups((prev) => {
      const newSet = new Set(prev)
      if (newSet.has(groupId)) {
        newSet.delete(groupId)
      } else {
        newSet.add(groupId)
      }
      return newSet
    })
  }

  // Handle linking a single option
  const handleLinkOption = async (optionId: string) => {
    try {
      await linkOption.mutateAsync({
        itemId,
        optionId,
      })
    } catch {
      // Error handled by hook
    }
  }

  // Handle unlinking a single option
  const handleUnlinkOption = async (optionId: string) => {
    try {
      await unlinkOption.mutateAsync({
        itemId,
        optionId,
      })
    } catch {
      // Error handled by hook
    }
  }

  // Handle toggling an option link
  const handleToggleOption = async (optionId: string, currentlyLinked: boolean) => {
    if (currentlyLinked) {
      await handleUnlinkOption(optionId)
    } else {
      await handleLinkOption(optionId)
    }
  }

  // Handle select all in a group
  const handleSelectAllInGroup = async (group: OptionGroup) => {
    const unlinkedOptions = group.options.filter((o) => !isOptionLinked(o._id))
    if (unlinkedOptions.length === 0) return

    try {
      await bulkLinkOptions.mutateAsync({
        itemId,
        optionIds: unlinkedOptions.map((o) => o._id),
      })
    } catch {
      // Error handled by hook
    }
  }

  // Handle deselect all in a group
  const handleDeselectAllInGroup = async (group: OptionGroup) => {
    const linkedInGroup = group.options.filter((o) => isOptionLinked(o._id))
    if (linkedInGroup.length === 0) return

    // Unlink each option one by one
    for (const option of linkedInGroup) {
      try {
        await unlinkOption.mutateAsync({
          itemId,
          optionId: option._id,
        })
      } catch {
        // Continue with others
      }
    }
  }

  // Count linked options in a group
  const getLinkedCountInGroup = (group: OptionGroup) => {
    return group.options.filter((o) => isOptionLinked(o._id)).length
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    )
  }

  // No category options available
  if (groupedOptions.length === 0) {
    return (
      <Card className="p-8">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <Layers className="h-6 w-6 text-muted-foreground" />
          </div>
          <h3 className="mt-4 text-lg font-medium text-foreground">
            {t("categoryOptions.noOptionsAvailable.title")}
          </h3>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("categoryOptions.noOptionsAvailable.description", { categoryName })}
          </p>
        </div>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-foreground">
            {t("categoryOptions.title")}
          </h3>
          <p className="text-sm text-muted-foreground mt-1">
            {t("categoryOptions.description", { categoryName })}
          </p>
        </div>
      </div>

      {/* Option Groups */}
      <div className="space-y-4">
        {groupedOptions.map((group) => {
          const isExpanded = expandedGroups.has(group.groupId)
          const linkedCount = getLinkedCountInGroup(group)
          const totalCount = group.options.length
          const allLinked = linkedCount === totalCount
          const noneLinked = linkedCount === 0

          return (
            <Card key={group.groupId} className={!group.isActive ? "opacity-60" : ""}>
              <CardHeader
                className={`py-4 cursor-pointer hover:bg-muted/50 transition-colors`}
                onClick={() => toggleGroupExpansion(group.groupId)}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3 flex-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="p-1 h-auto rounded-md transition-colors hover:bg-muted"
                      onClick={(e) => {
                        e.stopPropagation()
                        toggleGroupExpansion(group.groupId)
                      }}
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </Button>

                    <div className="flex items-baseline gap-3">
                      {/* Linked count indicator */}
                      <span
                        className={`text-sm font-medium tabular-nums ${
                          allLinked
                            ? "text-success"
                            : noneLinked
                            ? "text-muted-foreground"
                            : "text-primary"
                        }`}
                      >
                        {linkedCount}/{totalCount}
                      </span>

                      <span className="font-semibold text-base">{group.groupName}</span>

                      <span className="text-xs text-muted-foreground/70 flex items-center gap-3">
                        {group.minSelections === 0 && group.maxSelections === 1 && (
                          <span>{t("categoryOptions.badges.optional")}</span>
                        )}
                        {group.minSelections === 1 && group.maxSelections === 1 && (
                          <span className="text-primary">{t("categoryOptions.badges.required")}</span>
                        )}
                        {group.maxSelections > 1 && (
                          <span>
                            {t("categoryOptions.badges.multiple", {
                              min: group.minSelections,
                              max: group.maxSelections,
                            })}
                          </span>
                        )}
                        {!group.isActive && (
                          <span className="text-muted-foreground/40 line-through">{t("categoryOptions.badges.inactive")}</span>
                        )}
                      </span>
                    </div>
                  </div>

                  {/* Quick actions */}
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleSelectAllInGroup(group)
                      }}
                      disabled={allLinked}
                      className="h-8 px-3"
                    >
                      <CheckSquare className="h-3.5 w-3.5 mr-1.5" />
                      {t("categoryOptions.selectAll")}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleDeselectAllInGroup(group)
                      }}
                      disabled={noneLinked}
                      className="h-8 px-3"
                    >
                      <Square className="h-3.5 w-3.5 mr-1.5" />
                      {t("categoryOptions.deselectAll")}
                    </Button>
                  </div>
                </div>
              </CardHeader>

              {isExpanded && (
                <CardContent className="pt-0">
                  <div className="space-y-2">
                    {group.options.map((option) => {
                      const linked = isOptionLinked(option._id)
                      const priceAdjustment = option.price_adjustment

                      return (
                        <div
                          key={option._id}
                          className={`p-3 border rounded-lg transition-colors ${
                            linked
                              ? "bg-success/5 border-success/20"
                              : "bg-muted/50 border-border hover:bg-muted"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3 flex-1">
                              <Checkbox
                                id={`option-${option._id}`}
                                checked={linked}
                                onCheckedChange={() => handleToggleOption(option._id, linked)}
                                className="h-5 w-5"
                              />

                              <Label
                                htmlFor={`option-${option._id}`}
                                className="flex-1 cursor-pointer"
                              >
                                <div className="flex items-baseline gap-3">
                                  <span className={`font-medium text-sm ${linked ? "text-foreground" : ""}`}>
                                    {option.name}
                                  </span>

                                  {priceAdjustment !== 0 && (
                                    <span className={`text-xs font-medium tabular-nums ${
                                      priceAdjustment > 0 ? "text-success" : "text-primary"
                                    }`}>
                                      {priceAdjustment > 0 ? "+" : ""}{formatCurrency(priceAdjustment)}
                                    </span>
                                  )}

                                  {option.has_recipe && option.calculated_cost !== undefined && option.calculated_cost > 0 && (
                                    <span className={`text-[11px] tabular-nums ${
                                      (priceAdjustment - option.calculated_cost) >= 0 ? "text-success/70" : "text-primary/70"
                                    }`}>
                                      {(priceAdjustment - option.calculated_cost) >= 0 ? "+" : ""}{formatCurrency(priceAdjustment - option.calculated_cost)} {t("categoryOptions.badges.margin")}
                                    </span>
                                  )}

                                  {(option.is_default || option.max_quantity > 1) && (
                                    <span className="text-[11px] text-muted-foreground/70 flex items-center gap-2">
                                      {option.is_default && (
                                        <span>{t("categoryOptions.badges.default")}</span>
                                      )}
                                      {option.max_quantity > 1 && (
                                        <span>{t("categoryOptions.badges.maxQty", { qty: option.max_quantity })}</span>
                                      )}
                                    </span>
                                  )}
                                </div>

                                {option.description && (
                                  <p className="text-xs text-muted-foreground mt-1">
                                    {option.description}
                                  </p>
                                )}
                              </Label>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </CardContent>
              )}
            </Card>
          )
        })}
      </div>
    </div>
  )
}

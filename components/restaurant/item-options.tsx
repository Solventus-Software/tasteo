"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePublicItemOptionsConvex, type PublicItemOptionGroup } from "@/lib/hooks/use-public-menu";
import { formatCurrency } from "@/lib/utils/currency";

// Types derived from public API response
// The public API returns 'id' instead of '_id' for backward compatibility
type PublicItemOption = NonNullable<PublicItemOptionGroup['options']>[number];

interface ItemOptionsProps {
  itemId: string;
  restaurantSlug: string;
  languageCode?: string;
  disabled?: boolean;
  initialSelections?: OptionGroupSelections;
  onSelectionChange?: (
    selections: OptionGroupSelections,
    totalPriceAdjustment: number,
    isValid: boolean,
  ) => void;
}

interface OptionSelection {
  optionId: string;
  quantity: number;
}

interface OptionGroupSelections {
  [groupId: string]: OptionSelection[];
}

export function ItemOptions({
  itemId,
  restaurantSlug,
  languageCode = 'es',
  disabled = false,
  initialSelections,
  onSelectionChange,
}: ItemOptionsProps) {
  const t = useTranslations("itemOptions");
  const [selections, setSelections] = useState<OptionGroupSelections>({});
  const hasInitialized = useRef(false);
  const initialSelectionsRef = useRef(initialSelections);
  const onSelectionChangeRef = useRef(onSelectionChange);

  // Keep refs updated
  useEffect(() => {
    initialSelectionsRef.current = initialSelections;
  }, [initialSelections]);

  useEffect(() => {
    onSelectionChangeRef.current = onSelectionChange;
  }, [onSelectionChange]);

  const {
    optionGroups,
    isLoading,
    error,
  } = usePublicItemOptionsConvex(restaurantSlug, itemId, languageCode);

  // Initialize selections when data loads
  useEffect(() => {
    if (optionGroups && optionGroups.length > 0) {
      const currentInitialSelections = initialSelectionsRef.current;

      // If we have initial selections, use them
      if (currentInitialSelections && Object.keys(currentInitialSelections).length > 0) {
        setSelections(currentInitialSelections);
        return;
      }

      // Otherwise, use default selections
      const defaultSelections: OptionGroupSelections = {};

      optionGroups.forEach((group: PublicItemOptionGroup) => {
        const groupId = group.id;
        defaultSelections[groupId] = [];

        // Set default options for each group
        group.options?.forEach((option: PublicItemOption) => {
          if (option.is_default && option.is_available) {
            defaultSelections[groupId].push({
              optionId: option.id,
              quantity: 1,
            });
          }
        });
      });

      setSelections(defaultSelections);
    }
  }, [optionGroups]);

  // Initialize selections only once when component mounts or itemId changes
  useEffect(() => {
    // Reset initialization flag when itemId changes
    hasInitialized.current = false;
    const currentInitialSelections = initialSelectionsRef.current;

    if (currentInitialSelections && Object.keys(currentInitialSelections).length > 0) {
      setSelections(currentInitialSelections);
      hasInitialized.current = true;
    }
  }, [itemId])

  // Calculate total price adjustment
  const totalPriceAdjustment = useMemo(() => {
    if (!optionGroups) return 0;

    let total = 0;
    Object.entries(selections).forEach(([groupId, groupSelections]) => {
      const group = optionGroups.find((g: PublicItemOptionGroup) => g.id === groupId);
      if (!group) return;

      groupSelections.forEach(({ optionId, quantity }) => {
        const option = group.options?.find((o: PublicItemOption) => o.id === optionId);
        if (option) {
          total += option.price_adjustment * quantity;
        }
      });
    });

    return total;
  }, [selections, optionGroups]);

  // Check if all required option groups have valid selections
  const isValidSelection = useMemo(() => {
    if (!optionGroups) return false;

    return optionGroups.every((group: PublicItemOptionGroup) => {
      const groupSelections = selections[group.id] || [];
      const selectionCount = groupSelections.length;

      // Check minimum selections
      if (group.min_selections && selectionCount < group.min_selections) {
        return false;
      }

      // Check maximum selections
      if (group.max_selections && selectionCount > group.max_selections) {
        return false;
      }

      return true;
    });
  }, [selections, optionGroups]);


  // Notify parent of selection changes
  useEffect(() => {
    if (onSelectionChangeRef.current) {
      onSelectionChangeRef.current(selections, totalPriceAdjustment, isValidSelection);
    }
  }, [selections, totalPriceAdjustment, isValidSelection]);

  const handleOptionToggle = (groupId: string, option: PublicItemOption) => {
    setSelections((prev) => {
      const newSelections = { ...prev };
      const groupSelections = [...(newSelections[groupId] || [])];
      const optionId = option.id;

      const existingIndex = groupSelections.findIndex(
        (s) => s.optionId === optionId,
      );

      if (existingIndex >= 0) {
        // Remove selection
        groupSelections.splice(existingIndex, 1);
      } else {
        // Add selection
        const group = optionGroups?.find((g: PublicItemOptionGroup) => g.id === groupId);
        if (group) {
          // If at max selections, remove the last (newest) selection to make room
          if (groupSelections.length >= group.max_selections) {
            groupSelections.pop(); // Remove last element
          }

          groupSelections.push({
            optionId: optionId,
            quantity: 1,
          });
        }
      }

      newSelections[groupId] = groupSelections;
      return newSelections;
    });
  };

  const isOptionSelected = (groupId: string, optionId: string): boolean => {
    return selections[groupId]?.some((s) => s.optionId === optionId) || false;
  };

  const isGroupValid = (group: PublicItemOptionGroup): boolean => {
    const selectionCount = selections[group.id]?.length || 0;
    return (
      selectionCount >= group.min_selections &&
      selectionCount <= group.max_selections
    );
  };

  const getGroupType = (group: PublicItemOptionGroup): "optional" | "required" => {
    return group.min_selections === 0 ? "optional" : "required";
  };

  if (isLoading) {
    return (
      <div className="px-4 py-6">
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-gray-200 rounded w-1/3"></div>
          <div className="space-y-2">
            <div className="h-10 bg-gray-200 rounded"></div>
            <div className="h-10 bg-gray-200 rounded"></div>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return null; // Silently fail for items without options
  }

  if (!optionGroups || optionGroups.length === 0) {
    return null; // No options available
  }

  return (
    <div className="px-4 py-6 space-y-6">
      {optionGroups.map((group: PublicItemOptionGroup) => (
        <div key={group.id} className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3
                className="font-semibold text-lg"
                style={{
                  color: "rgb(var(--restaurant-text-primary))",
                }}
              >
                {group.name}
              </h3>
              {group.description && (
                <p
                  className="text-sm"
                  style={{
                    color: "rgb(var(--restaurant-text-secondary))",
                  }}
                >
                  {group.description}
                </p>
              )}
              <div className="flex items-center gap-2 text-xs mt-1">
                {getGroupType(group) === "required" && (
                  <span
                    className="px-2 py-1 rounded text-xs font-medium"
                    style={{
                      backgroundColor:
                        "rgba(var(--restaurant-brand-primary), 0.1)",
                      color: "rgb(var(--restaurant-brand-primary))",
                      border:
                        "1px solid rgba(var(--restaurant-brand-primary), 0.2)",
                    }}
                  >
                    {t("required")}
                  </span>
                )}
                {/*{getGroupType(group) === "optional" && (
                  <span
                    className="px-2 py-1 rounded text-xs font-medium"
                    style={{
                      backgroundColor:
                        "rgba(var(--restaurant-brand-secondary), 0.1)",
                      color: "rgb(var(--restaurant-brand-secondary))",
                      border:
                        "1px solid rgba(var(--restaurant-brand-secondary), 0.2)",
                    }}
                  >
                    {t("optional")}
                  </span>
                )}*/}
                <span
                  style={{
                    color: "rgb(var(--restaurant-text-muted))",
                  }}
                >
                  {group.min_selections === 0
                    ? t("selectUpTo", { max: group.max_selections })
                    : group.min_selections === group.max_selections
                      ? group.min_selections === 1
                        ? "" // Don't show anything for "Select exactly 1"
                        : t("selectExactly", { count: group.min_selections })
                      : group.max_selections - group.min_selections === 1
                        ? t("selectAtLeast", { min: group.min_selections })
                        : t("selectRange", {
                            min: group.min_selections,
                            max: group.max_selections,
                          })}
                </span>
              </div>
            </div>
            {!isGroupValid(group) && getGroupType(group) === "required" && (
              <span
                className="text-red-500 font-bold text-lg leading-none"
                style={{
                  color: "rgb(239, 68, 68)", // red-500
                }}
              >
                *
              </span>
            )}
          </div>

          <div className="space-y-3">
            {group.options?.map((option: PublicItemOption) => {
              const groupId = group.id;
              const optionId = option.id;
              const isSelected = isOptionSelected(groupId, optionId);

              return (
                <div
                  key={optionId}
                  className={`flex items-center justify-between p-4 rounded-lg border transition-all duration-300 ease-out ${
                    !disabled && option.is_available
                      ? "active:scale-[0.98] active:shadow-sm active:transition-all active:duration-150 active:ease-in"
                      : ""
                  }`}
                  style={{
                    borderColor: isSelected
                      ? "rgba(var(--restaurant-text-primary), 0.6)"
                      : "rgba(var(--restaurant-text-primary), 0.15)",
                    borderWidth: "1px",
                    backgroundColor: "white",
                    opacity: !option.is_available ? 0.5 : 1,
                    cursor: !option.is_available
                      ? "not-allowed"
                      : disabled
                        ? "default"
                        : "pointer",
                  }}
                  onClick={() => {
                    if (!option.is_available || disabled) return;
                    handleOptionToggle(groupId, option);
                  }}
                >
                  <div className="flex-1">
                    <div className="flex items-center gap-3">
                      {/* Show check indicator for selected options - only when not disabled */}
                      {!disabled && (
                        <div
                          className="w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all duration-300 ease-out"
                          style={{
                            borderColor: isSelected
                              ? "rgb(var(--restaurant-brand-primary))"
                              : "rgb(var(--restaurant-border-light))",
                            backgroundColor: isSelected
                              ? "rgb(var(--restaurant-brand-primary))"
                              : "transparent",
                          }}
                        >
                          {isSelected && (
                            <Check
                              className="w-3 h-3"
                              style={{
                                color: "rgb(var(--restaurant-text-inverse))",
                              }}
                            />
                          )}
                        </div>
                      )}
                      <div>
                        <p
                          className="font-medium"
                          style={{
                            color: "rgb(var(--restaurant-text-primary))",
                          }}
                        >
                          {option.name}
                        </p>
                        {option.description && (
                          <p
                            className="text-sm"
                            style={{
                              color: "rgb(var(--restaurant-text-secondary))",
                            }}
                          >
                            {option.description}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    {option.price_adjustment !== 0 && (
                      <span
                        className="text-sm font-bold"
                        style={{
                          color:
                            option.price_adjustment > 0
                              ? "rgb(22, 163, 74)" // Strong green for positive
                              : "rgb(185, 28, 28)", // Strong red for negative
                        }}
                      >
                        {option.price_adjustment > 0 ? "+" : ""}
                        {formatCurrency(option.price_adjustment)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

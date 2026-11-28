"use client";

import { useAllergens, type AllergenInfo } from "@/lib/data/allergens-i18n";
import { AllergenIcon } from "./allergen-icon";
import { cn } from "@/lib/utils";

interface AllergenBoardProps {
  selectedAllergens?: string[];
  onAllergenClick?: (allergen: AllergenInfo) => void;
  className?: string;
  showLabels?: boolean;
  iconSize?: number;
}

export function AllergenBoard({
  selectedAllergens = [],
  onAllergenClick,
  className,
  showLabels = true,
  iconSize = 32
}: AllergenBoardProps) {
  const allergens = useAllergens();

  return (
    <div className={cn("grid grid-cols-3 gap-3", className)}>
      {allergens.map((allergen) => {
        const isSelected = selectedAllergens.includes(allergen.id);
        return (
          <button
            key={allergen.id}
            onClick={() => onAllergenClick?.(allergen)}
            className={cn(
              "flex flex-col items-center gap-2 p-2 rounded-lg transition-all duration-200",
              "hover:bg-gray-50/80 focus:outline-none",
              isSelected 
                ? "bg-orange-100 text-orange-700 border border-orange-200" 
                : "bg-gray-50/50 text-gray-700 hover:bg-gray-100/80",
              onAllergenClick ? "cursor-pointer" : "cursor-default"
            )}
            disabled={!onAllergenClick}
            type="button"
          >
            <div className="flex items-center justify-center">
              <AllergenIcon
                allergen={allergen.id}
                size={iconSize}
                className="text-gray-600"
              />
            </div>
            {showLabels && (
              <span className="text-xs font-medium text-center leading-tight">
                {allergen.name}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
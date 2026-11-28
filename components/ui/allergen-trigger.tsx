"use client";

import { useState } from "react";
import { Info } from "lucide-react";
import { useTranslations } from 'next-intl';
import { Button } from "./button";
import { AllergenModal } from "./allergen-modal";
import { AllergenIcon } from "./allergen-icon";
import { useAllergensByIds, ALLERGEN_IDS } from "@/lib/data/allergens-i18n";
import { cn } from "@/lib/utils";

interface AllergenTriggerProps {
  allergens: string[];
  variant?: "icons" | "button" | "info";
  className?: string;
  showCount?: boolean;
  iconSize?: number;
}

export function AllergenTrigger({
  allergens,
  variant = "icons",
  className,
  showCount = false,
  iconSize = 20
}: AllergenTriggerProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const allergenData = useAllergensByIds(allergens);
  const t = useTranslations('allergens');

  // Sort allergens by their standard order
  const sortedAllergenData = allergenData.sort((a, b) => {
    const indexA = ALLERGEN_IDS.indexOf(a.id as (typeof ALLERGEN_IDS)[number]);
    const indexB = ALLERGEN_IDS.indexOf(b.id as (typeof ALLERGEN_IDS)[number]);
    return indexA - indexB;
  });

  if (allergens.length === 0) {
    return null;
  }

  const handleClick = () => {
    setModalOpen(true);
  };

  if (variant === "button") {
    return (
      <>
        <Button
          variant="outline"
          size="sm"
          onClick={handleClick}
          className={cn("gap-2", className)}
        >
          <Info className="h-4 w-4" />
          {t('title')} {showCount && `(${allergens.length})`}
        </Button>
        <AllergenModal
          open={modalOpen}
          onOpenChange={setModalOpen}
          selectedAllergens={allergens}
        />
      </>
    );
  }

  if (variant === "info") {
    return (
      <>
        <button
          onClick={handleClick}
          className={cn(
            "flex items-center gap-1 text-sm text-gray-600 hover:text-gray-800 transition-colors",
            className
          )}
        >
          <Info className="h-4 w-4" />
          <span>{t('title')} {showCount && `(${allergens.length})`}</span>
        </button>
        <AllergenModal
          open={modalOpen}
          onOpenChange={setModalOpen}
          selectedAllergens={allergens}
        />
      </>
    );
  }

  // Default icons variant
  return (
    <>
      <button
        onClick={handleClick}
        className={cn(
          "flex items-center gap-1 p-1 rounded hover:bg-gray-100 transition-colors",
          className
        )}
        title={t('viewInfo')}
      >
        {sortedAllergenData.map((allergen) => (
          <AllergenIcon
            key={allergen.id}
            allergen={allergen.id}
            size={iconSize}
            className="opacity-80 hover:opacity-100"
          />
        ))}
      </button>
      <AllergenModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        selectedAllergens={allergens}
      />
    </>
  );
}
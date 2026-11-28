import { useTranslations } from "next-intl";

export interface DietaryFilterInfo {
    id: string;
    name: string;
    description: string;
    iconName: string;
    color: string;
}

// List of all dietary filter IDs in order
export const DIETARY_FILTER_IDS = [
    "vegetarian",
    "vegan",
    "glutenFree",
    "highProtein",
    "lowCarb",
    "keto",
    "paleo",
    "dairyFree",
] as const;

// Icon mapping for dietary filters
const DIETARY_FILTER_ICON_MAP: Record<string, string> = {
    vegetarian: "Leaf",
    vegan: "Heart",
    glutenFree: "Wheat",
    highProtein: "Dumbbell",
    lowCarb: "Zap",
    keto: "Zap",
    paleo: "Leaf",
    dairyFree: "Heart",
};

// Color mapping for dietary filters
const DIETARY_FILTER_COLOR_MAP: Record<string, string> = {
    vegetarian: "green",
    vegan: "emerald",
    glutenFree: "yellow",
    highProtein: "blue",
    lowCarb: "purple",
    keto: "indigo",
    paleo: "orange",
    dairyFree: "pink",
};

// Hook to get localized dietary filter data
export function useDietaryFilters(): DietaryFilterInfo[] {
    const t = useTranslations("dietaryFilters.items");

    return DIETARY_FILTER_IDS.map((id) => ({
        id,
        name: t(`${id}.name`),
        description: t(`${id}.description`),
        iconName: DIETARY_FILTER_ICON_MAP[id] || "Filter",
        color: DIETARY_FILTER_COLOR_MAP[id] || "gray",
    }));
}

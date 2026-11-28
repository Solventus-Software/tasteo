import { useTranslations } from 'next-intl';

export interface AllergenInfo {
  id: string;
  name: string;
  description: string;
  iconName: string;
  order: number;
}

export interface AllergenMetadata {
  title: string;
  description: string;
  disclaimer: string;
  regulation: string;
}

// List of all allergen IDs in order
export const ALLERGEN_IDS = [
  'gluten',
  'crustaceans', 
  'eggs',
  'fish',
  'peanuts',
  'soy',
  'milk',
  'nuts',
  'celery',
  'mustard',
  'sesame',
  'sulphites',
  'lupin',
  'molluscs'
] as const;

// Icon mapping (this doesn't change between languages)
export const ALLERGEN_ICON_MAP: Record<string, string> = {
  celery: "celery",
  crustaceans: "crustaceans",
  eggs: "eggs",
  fish: "fish",
  gluten: "gluten",
  lupin: "lupin",
  milk: "milk",
  molluscs: "molluscs",
  mustard: "mustard",
  nuts: "tree-nuts", // Tree nuts (frutos de cáscara)
  peanuts: "nuts", // Peanuts (cacahuetes) - different from tree nuts
  sesame: "sesame",
  soy: "soy",
  sulphites: "sulphites",
};

// Hook to get localized allergen data
export function useAllergens(): AllergenInfo[] {
  const t = useTranslations('allergens.items');
  
  return ALLERGEN_IDS.map((id, index) => ({
    id,
    name: t(`${id}.name`),
    description: t(`${id}.description`),
    iconName: ALLERGEN_ICON_MAP[id] || id,
    order: index + 1
  }));
}

// Hook to get localized allergen metadata
export function useAllergenMetadata(): AllergenMetadata {
  const t = useTranslations('allergens.modal');
  
  return {
    title: t('title'),
    description: t('description'),
    disclaimer: t('disclaimer'),
    regulation: t('regulation')
  };
}

// Utility function to get multiple allergens by IDs
export function useAllergensByIds(allergenIds: string[]): AllergenInfo[] {
  const allergens = useAllergens();
  return allergenIds
    .map(id => allergens.find(allergen => allergen.id === id))
    .filter(Boolean) as AllergenInfo[];
}
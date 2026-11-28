import { useMemo } from 'react'
import {
  useOptionGroupWithTranslationsConvex,
  useBatchUpdateOptionGroupTranslationsConvex,
} from '@/lib/hooks/use-restaurants';

// Get option group with all its translations
export function useOptionGroupWithTranslations(optionGroupId: string, restaurantId: string) {
  const { optionGroup, isLoading, error } = useOptionGroupWithTranslationsConvex(
    optionGroupId,
    restaurantId
  );

  // Memoize to prevent creating new references (Anti-Pattern #2 fix)
  const translations = useMemo(
    () => optionGroup?.translations || [],
    [optionGroup?.translations]
  );

  return {
    optionGroup,
    translations,
    isLoading,
    error,
    refetch: () => {}, // Convex queries are reactive, no manual refetch needed
  };
}

// Batch update translations for an option group
export function useBatchUpdateOptionGroupTranslations() {
  return useBatchUpdateOptionGroupTranslationsConvex();
}



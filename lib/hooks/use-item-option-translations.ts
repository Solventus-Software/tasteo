import { useMemo } from 'react'
import {
  useOptionWithTranslationsConvex,
  useBatchUpdateOptionTranslationsConvex,
} from '@/lib/hooks/use-restaurants';

// Get option with all its translations
export function useOptionWithTranslations(optionId: string, restaurantId: string) {
  const { option, isLoading, error } = useOptionWithTranslationsConvex(
    optionId,
    restaurantId
  );

  // Memoize to prevent creating new references (Anti-Pattern #2 fix)
  const translations = useMemo(
    () => option?.translations || [],
    [option?.translations]
  );

  return {
    option,
    translations,
    isLoading,
    error,
    refetch: () => {}, // Convex queries are reactive, no manual refetch needed
  };
}

// Batch update translations for an option
export function useBatchUpdateOptionTranslations() {
  return useBatchUpdateOptionTranslationsConvex();
}



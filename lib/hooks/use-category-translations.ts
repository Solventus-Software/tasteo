'use client';

import { useMemo, useCallback } from 'react';
import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Doc, Id } from '@/convex/_generated/dataModel';
import { useConvexAuth } from 'convex/react';

type CategoryTranslation = Doc<"categories_translations">;

// Get category with all its translations
export function useCategoryWithTranslations(categoryId: string, restaurantId: string) {
  const { isAuthenticated } = useConvexAuth();

  const category = useQuery(
    api.menus.getCategoryWithTranslations,
    isAuthenticated && categoryId && restaurantId
      ? {
          categoryId: categoryId as Id<'categories'>,
          restaurantId: restaurantId as Id<'restaurants'>,
        }
      : 'skip'
  );

  const isLoading = category === undefined && !!categoryId && !!restaurantId;

  // Memoize translations array to prevent creating new references on every render
  const translations = useMemo(
    () => (category?.translations as CategoryTranslation[]) || [],
    [category?.translations]
  );

  return {
    category,
    translations,
    isLoading,
    error: null, // Convex throws errors, doesn't return them
    refetch: () => {}, // Convex queries are reactive
  };
}

// Batch update translations for a category
export function useBatchUpdateCategoryTranslations() {
  const batchUpdate = useMutation(api.menus.batchUpdateCategoryTranslations);

  const mutateAsync = useCallback(
    async (data: {
      restaurantId: string;
      categoryId: string;
      translations: Array<{
        languageCode: string;
        name: string;
        description?: string;
      }>;
    }) => {
      return batchUpdate({
        restaurantId: data.restaurantId as Id<'restaurants'>,
        categoryId: data.categoryId as Id<'categories'>,
        translations: data.translations.map(t => ({
          language_code: t.languageCode as "es" | "en" | "fr" | "it" | "de" | "pt",
          name: t.name,
          description: t.description,
        })),
      });
    },
    [batchUpdate]
  );

  return {
    mutate: mutateAsync,
    mutateAsync,
    isPending: false,
    isLoading: false,
  };
}

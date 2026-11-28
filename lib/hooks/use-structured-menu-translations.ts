'use client';

import { useMemo, useCallback } from 'react';
import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Doc, Id } from '@/convex/_generated/dataModel';
import { useConvexAuth } from 'convex/react';

type StructuredMenuTranslation = Doc<"structured_menus_translations">;

// Get structured menu with all its translations
export function useStructuredMenuWithTranslations(structuredMenuId: string, restaurantId: string) {
  const { isAuthenticated } = useConvexAuth();

  const structuredMenu = useQuery(
    api.menus.getStructuredMenuWithTranslations,
    isAuthenticated && structuredMenuId && restaurantId
      ? {
          structuredMenuId: structuredMenuId as Id<'structured_menus'>,
          restaurantId: restaurantId as Id<'restaurants'>,
        }
      : 'skip'
  );

  const isLoading = structuredMenu === undefined && !!structuredMenuId && !!restaurantId;

  // Memoize to prevent creating new array references every render
  const translations = useMemo(
    () => (structuredMenu?.translations as StructuredMenuTranslation[]) || [],
    [structuredMenu?.translations]
  );

  return {
    structuredMenu,
    translations,
    isLoading,
    error: null, // Convex throws errors, doesn't return them
    refetch: () => {}, // Convex queries are reactive
  };
}

// Batch update translations for a structured menu
export function useBatchUpdateStructuredMenuTranslations() {
  const batchUpdate = useMutation(api.menus.batchUpdateStructuredMenuTranslations);

  const mutateAsync = useCallback(
    async (data: {
      restaurantId: string;
      structuredMenuId: string;
      translations: Array<{
        languageCode: string;
        name: string;
        description?: string;
      }>;
    }) => {
      return batchUpdate({
        restaurantId: data.restaurantId as Id<'restaurants'>,
        structuredMenuId: data.structuredMenuId as Id<'structured_menus'>,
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

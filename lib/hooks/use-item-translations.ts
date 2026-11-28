'use client';

import { useMemo, useCallback } from 'react';
import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Doc, Id } from '@/convex/_generated/dataModel';
import { useConvexAuth } from 'convex/react';

type ItemTranslation = Doc<"items_translations">;

// Get item with all its translations
export function useItemWithTranslations(itemId: string, restaurantId: string) {
  const { isAuthenticated } = useConvexAuth();

  const item = useQuery(
    api.menus.getItemWithTranslations,
    isAuthenticated && itemId && restaurantId
      ? {
          itemId: itemId as Id<'items'>,
          restaurantId: restaurantId as Id<'restaurants'>,
        }
      : 'skip'
  );

  const isLoading = item === undefined && !!itemId && !!restaurantId;

  // Memoize translations array to prevent creating new references on every render
  const translations = useMemo(
    () => (item?.translations as ItemTranslation[]) || [],
    [item?.translations]
  );

  return {
    item,
    translations,
    isLoading,
    error: null, // Convex throws errors, doesn't return them
    refetch: () => {}, // Convex queries are reactive
  };
}

// Batch update translations for an item
export function useBatchUpdateItemTranslations() {
  const batchUpdate = useMutation(api.menus.batchUpdateItemTranslations);

  const mutateAsync = useCallback(
    async (data: {
      restaurantId: string;
      itemId: string;
      translations: Array<{
        languageCode: string;
        name: string;
        description?: string;
      }>;
    }) => {
      return batchUpdate({
        restaurantId: data.restaurantId as Id<'restaurants'>,
        itemId: data.itemId as Id<'items'>,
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

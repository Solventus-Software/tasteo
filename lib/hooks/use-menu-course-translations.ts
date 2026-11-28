'use client';

import { useMemo, useCallback } from 'react';
import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Doc, Id } from '@/convex/_generated/dataModel';
import { useConvexAuth } from 'convex/react';

type MenuCourseTranslation = Doc<"menu_courses_translations">;

// Get menu course with all its translations
export function useMenuCourseWithTranslations(menuCourseId: string, restaurantId: string) {
  const { isAuthenticated } = useConvexAuth();

  const menuCourse = useQuery(
    api.menus.getMenuCourseWithTranslations,
    isAuthenticated && menuCourseId && restaurantId
      ? {
          menuCourseId: menuCourseId as Id<'menu_courses'>,
          restaurantId: restaurantId as Id<'restaurants'>,
        }
      : 'skip'
  );

  const isLoading = menuCourse === undefined && !!menuCourseId && !!restaurantId;

  // Memoize translations array to prevent creating new references on every render
  const translations = useMemo(
    () => (menuCourse?.translations as MenuCourseTranslation[]) || [],
    [menuCourse?.translations]
  );

  return {
    menuCourse,
    translations,
    isLoading,
    error: null, // Convex throws errors, doesn't return them
    refetch: () => {}, // Convex queries are reactive
  };
}

// Batch update translations for a menu course
export function useBatchUpdateMenuCourseTranslations() {
  const batchUpdate = useMutation(api.menus.batchUpdateMenuCourseTranslations);

  const mutateAsync = useCallback(
    async (data: {
      restaurantId: string;
      menuCourseId: string;
      translations: Array<{
        languageCode: string;
        name: string;
        description?: string;
      }>;
    }) => {
      return batchUpdate({
        restaurantId: data.restaurantId as Id<'restaurants'>,
        menuCourseId: data.menuCourseId as Id<'menu_courses'>,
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

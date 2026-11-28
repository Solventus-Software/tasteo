'use client';

import { useMemo } from 'react';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { FunctionReturnType } from 'convex/server';

// Export types derived from Convex API return types
export type PublicMenuCategory = NonNullable<FunctionReturnType<typeof api.public.getMenu>>[number];
export type PublicMenuItemType = PublicMenuCategory['items'][number];
export type PublicStructuredMenuType = NonNullable<FunctionReturnType<typeof api.public.getStructuredMenus>>[number];
export type PublicItemOptionGroup = NonNullable<FunctionReturnType<typeof api.public.getItemOptions>>[number];

/**
 * Get restaurant by slug (public).
 */
export function usePublicRestaurantConvex(
  slug: string | undefined,
  languageCode?: string
) {
  const data = useQuery(
    api.public.getRestaurant,
    slug ? { slug, languageCode } : 'skip'
  );

  return {
    restaurant: data ?? null,
    isLoading: data === undefined && !!slug,
    error: null,
  };
}

/**
 * Get menu by restaurant slug (public).
 * Returns categories with items and translations.
 */
export function usePublicMenuConvex(
  restaurantSlug: string | undefined,
  languageCode?: string
) {
  const data = useQuery(
    api.public.getMenu,
    restaurantSlug ? { restaurantSlug, languageCode } : 'skip'
  );

  return {
    categories: data ?? [],
    isLoading: data === undefined && !!restaurantSlug,
    error: null,
  };
}

/**
 * Get structured menus (fixed-price menus) for a restaurant (public).
 */
export function usePublicStructuredMenusConvex(
  restaurantSlug: string | undefined,
  languageCode?: string
) {
  const data = useQuery(
    api.public.getStructuredMenus,
    restaurantSlug ? { restaurantSlug, languageCode } : 'skip'
  );

  return {
    menus: data ?? [],
    isLoading: data === undefined && !!restaurantSlug,
    error: null,
  };
}

/**
 * Get item options (option groups with options) for a menu item (public).
 */
export function usePublicItemOptionsConvex(
  restaurantSlug: string | undefined,
  itemId: string | undefined,
  languageCode?: string
) {
  const data = useQuery(
    api.public.getItemOptions,
    restaurantSlug && itemId
      ? { restaurantSlug, itemId: itemId as Id<'items'>, languageCode }
      : 'skip'
  );

  // An optional group with nothing left to pick is only an empty heading.
  const optionGroups = useMemo(
    () => (data ?? []).filter((group) => (group.options?.length ?? 0) > 0 || group.min_selections > 0),
    [data]
  );

  return {
    optionGroups,
    isLoading: data === undefined && !!restaurantSlug && !!itemId,
    error: null,
  };
}

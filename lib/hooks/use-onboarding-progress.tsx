'use client';

import { useLocale } from 'next-intl';
import {
  useOnboardingProgressConvex,
  useGroupedCardsConvex,
  type ActionCardConvex,
} from '@/lib/hooks/use-action-cards';

/**
 * Custom hook to fetch onboarding progress and grouped action cards
 * with translation support based on user's current locale
 *
 * @param restaurantId - The restaurant ID to fetch onboarding data for
 * @returns Object containing progress, grouped cards, loading state, errors, and refetch function
 */
export function useOnboardingProgress(restaurantId: string) {
  const locale = useLocale() as 'en' | 'es';

  // Fetch overall progress using Convex
  const { progress, isLoading: progressLoading, error: progressError } =
    useOnboardingProgressConvex(restaurantId, locale);

  // Fetch grouped cards using Convex
  const { groupedCards, isLoading: groupedLoading, error: groupedError } =
    useGroupedCardsConvex(restaurantId, locale);

  return {
    progress,
    groups: groupedCards as Record<string, ActionCardConvex[]>,
    isLoading: progressLoading || groupedLoading,
    error: progressError || groupedError,
    // Convex queries are reactive, no manual refetch needed
    // but we keep the function for API compatibility
    refetch: () => {},
  };
}

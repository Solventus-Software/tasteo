'use client';

import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';

// =============================================================================
// TYPES
// =============================================================================

export type ActionCardStatus = 'pending' | 'in_progress' | 'completed';

export interface ActionCardConvex {
  id: string;
  restaurantId: string;
  cardType: string;
  status: ActionCardStatus;
  priority: number;
  title: string;
  description: string;
  actionUrl: string | null;
  actionText: string;
  metadata?: Record<string, unknown>;
  completedAt: number | null;
  isSubTask?: boolean;
  parentId?: string;
  stepOrder?: number;
  groupKey?: string;
  createdAt: number;
  updatedAt: number;
}

export interface OnboardingProgress {
  progress: number;
  totalCards: number;
  completedCards: number;
  isComplete: boolean;
  nextStep: {
    id: string;
    title: string;
    actionUrl?: string;
    groupKey?: string;
  } | null;
}

// =============================================================================
// QUERY HOOKS
// =============================================================================

/**
 * Get active (non-completed) action cards via Convex.
 */
export function useActiveCardsConvex(
  restaurantId: string | undefined,
  languageCode?: string
) {
  const data = useQuery(
    api.actionCards.getActiveCards,
    restaurantId
      ? {
          restaurantId: restaurantId as Id<'restaurants'>,
          languageCode: languageCode ?? 'es',
        }
      : 'skip'
  );

  return {
    activeCards: data ?? [],
    isLoading: data === undefined && !!restaurantId,
    error: null,
  };
}

/**
 * Get cards grouped by workflow stage via Convex.
 */
export function useGroupedCardsConvex(
  restaurantId: string | undefined,
  languageCode?: string
) {
  const data = useQuery(
    api.actionCards.getGroupedCards,
    restaurantId
      ? {
          restaurantId: restaurantId as Id<'restaurants'>,
          languageCode: languageCode ?? 'es',
        }
      : 'skip'
  );

  return {
    groupedCards: data ?? {},
    isLoading: data === undefined && !!restaurantId,
    error: null,
  };
}

/**
 * Get onboarding progress via Convex.
 */
export function useOnboardingProgressConvex(
  restaurantId: string | undefined,
  languageCode?: string
) {
  const data = useQuery(
    api.actionCards.getOnboardingProgress,
    restaurantId
      ? {
          restaurantId: restaurantId as Id<'restaurants'>,
          languageCode: languageCode ?? 'es',
        }
      : 'skip'
  );

  return {
    progress: data ?? null,
    isLoading: data === undefined && !!restaurantId,
    error: null,
  };
}

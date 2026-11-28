'use client';

import { useConvexAuth, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import type { Feature } from '@/convex/lib/planLimits';
import { useRestaurantStore } from '@/lib/store/restaurant-store';

export type { Feature };
export type LockedFeature = Exclude<Feature, 'menu'>;

/**
 * What the selected restaurant's plan includes (free menu tier and paid
 * plans). Until it loads `has` answers false, so screens skip queries the
 * server would refuse; check `isLoading` before showing a lock.
 */
export function usePlanAccess(restaurantId?: string) {
  const { isAuthenticated } = useConvexAuth();
  const selectedId = useRestaurantStore((state) => state.selectedRestaurant?._id);
  const id = restaurantId ?? selectedId;
  const data = useQuery(
    api.planAccess.get,
    isAuthenticated && id ? { restaurantId: id as Id<'restaurants'> } : 'skip'
  );
  return {
    tier: data?.tier ?? null,
    freeTier: data?.freeTier ?? null,
    earlyAccess: data?.earlyAccess ?? false,
    requested: (data?.requested ?? []) as LockedFeature[],
    currentTool: data?.currentTool ?? null,
    isLoading: Boolean(id) && data === undefined,
    has: (feature: Feature) => (feature === 'menu' ? true : data?.features[feature] === true),
  };
}

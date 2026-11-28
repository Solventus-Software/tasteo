'use client';

import { useQuery } from 'convex/react';
import { useConvexAuth } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { useRestaurantStore } from '@/lib/store/restaurant-store';
import { useCurrentSubscriptionConvex } from './use-subscriptions';

// =============================================================================
// Types
// =============================================================================

/**
 * Resource types that have plan limits.
 */
export type ResourceType = 'products' | 'staff' | 'tables' | 'menus' | 'ingredients';

/**
 * Feature flags available in plans.
 */
export type FeatureFlag =
  | 'canAccessDashboard'
  | 'canCreateStructuredMenus'
  | 'canCreatePreparationZones'
  | 'canManageInventory'
  | 'hasAdvancedAnalytics'
  | 'hasPrioritySupport';

/**
 * Plan tier identifier.
 */
export type PlanTier = 'none' | 'basic' | 'pro';

/**
 * Complete feature access state including limits, counts, and features.
 */
export interface FeatureAccessState {
  /** Current plan tier */
  tier: PlanTier;

  /** Whether data is still loading */
  isLoading: boolean;

  /** Current resource counts */
  counts: {
    products: number;
    staff: number;
    tables: number;
    menus: number;
    ingredients: number;
  };

  /** Plan limits for each resource */
  limits: {
    maxProducts: number;
    maxStaff: number;
    maxTables: number;
    maxMenus: number;
    maxIngredients: number;
  };

  /** Feature flags from plan */
  features: {
    canAccessDashboard: boolean;
    canCreateStructuredMenus: boolean;
    canCreatePreparationZones: boolean;
    canManageInventory: boolean;
    hasAdvancedAnalytics: boolean;
    hasPrioritySupport: boolean;
    dataRetentionDays: number;
  };

  /** Subscription status */
  subscription: {
    hasSubscription: boolean;
    status: string | null;
    isTrialing: boolean;
    isPastDue: boolean;
  };
}

// =============================================================================
// Default Values (fail-closed for security)
// =============================================================================

const DEFAULT_COUNTS = {
  products: 0,
  staff: 0,
  tables: 0,
  menus: 0,
  ingredients: 0,
};

const DEFAULT_LIMITS = {
  maxProducts: 0,
  maxStaff: 0,
  maxTables: 0,
  maxMenus: 0,
  maxIngredients: 0,
};

const DEFAULT_FEATURES = {
  canAccessDashboard: false,
  canCreateStructuredMenus: false,
  canCreatePreparationZones: false,
  canManageInventory: false,
  hasAdvancedAnalytics: false,
  hasPrioritySupport: false,
  dataRetentionDays: 0,
};

// =============================================================================
// Main Hook: useFeatureAccess
// =============================================================================

/**
 * Get comprehensive feature access state for the current restaurant.
 *
 * Returns plan limits, current resource counts, feature flags, and subscription status.
 * While loading, returns sensible defaults that deny access (fail-closed).
 *
 * @returns FeatureAccessState object with all access information
 *
 * @example
 * ```tsx
 * function MyComponent() {
 *   const { tier, limits, counts, isLoading } = useFeatureAccess();
 *
 *   if (isLoading) return <Skeleton />;
 *
 *   const remaining = limits.maxProducts - counts.products;
 *   return <div>Products: {counts.products}/{limits.maxProducts} ({remaining} remaining)</div>;
 * }
 * ```
 */
export function useFeatureAccess(): FeatureAccessState {
  const { selectedRestaurant } = useRestaurantStore();
  const restaurantId = selectedRestaurant?._id;

  // Get subscription status
  const { hasSubscription, status, isTrialing, isPastDue, isLoading: subscriptionLoading } =
    useCurrentSubscriptionConvex(restaurantId);

  // Get resource usage and limits
  const { isAuthenticated } = useConvexAuth();
  const resourceData = useQuery(
    api.subscriptions.getResourceUsage,
    isAuthenticated && restaurantId
      ? { restaurantId: restaurantId as Id<'restaurants'> }
      : 'skip'
  );

  const isLoading = subscriptionLoading || (!!restaurantId && resourceData === undefined);

  // Return defaults while loading or if no restaurant
  if (!restaurantId || !resourceData) {
    return {
      tier: 'none',
      isLoading,
      counts: DEFAULT_COUNTS,
      limits: DEFAULT_LIMITS,
      features: DEFAULT_FEATURES,
      subscription: {
        hasSubscription,
        status,
        isTrialing,
        isPastDue,
      },
    };
  }

  return {
    tier: resourceData.tier as PlanTier,
    isLoading: false,
    counts: resourceData.counts,
    limits: resourceData.limits,
    features: resourceData.features,
    subscription: {
      hasSubscription,
      status,
      isTrialing,
      isPastDue,
    },
  };
}

// =============================================================================
// Helper Hook: useRemainingSlots
// =============================================================================

/**
 * Get the number of remaining slots for a resource type.
 *
 * Returns 0 while loading (prevents accidental over-creation).
 * Returns Infinity for unlimited resources (Pro tier).
 *
 * @param resource - The resource type to check ('products', 'staff', 'tables', 'menus')
 * @returns number of remaining slots (Infinity for unlimited)
 *
 * @example
 * ```tsx
 * function ProductCounter() {
 *   const remaining = useRemainingSlots('products');
 *
 *   if (remaining === Infinity) {
 *     return <span>Unlimited products</span>;
 *   }
 *
 *   if (remaining <= 0) {
 *     return <UpgradePrompt resource="products" />;
 *   }
 *
 *   return <span>{remaining} products remaining</span>;
 * }
 * ```
 */
export function useRemainingSlots(resource: ResourceType): number {
  const { counts, limits, isLoading } = useFeatureAccess();

  // Return 0 while loading (fail-closed)
  if (isLoading) {
    return 0;
  }

  const resourceToLimitKey: Record<ResourceType, keyof typeof limits> = {
    products: 'maxProducts',
    staff: 'maxStaff',
    tables: 'maxTables',
    menus: 'maxMenus',
    ingredients: 'maxIngredients',
  };

  const limitKey = resourceToLimitKey[resource];
  const limit = limits[limitKey];
  const count = counts[resource];

  // Handle unlimited (Infinity)
  if (limit === Infinity || !Number.isFinite(limit)) {
    return Infinity;
  }

  return Math.max(0, limit - count);
}

// =============================================================================
// Additional Helpers
// =============================================================================

/**
 * Get formatted limit display text for a resource.
 *
 * @param limit - The numeric limit
 * @param unlimitedText - Text to display for unlimited (default: "∞")
 * @returns Formatted string for display
 */
export function formatLimit(limit: number, unlimitedText: string = '∞'): string {
  if (limit === Infinity || !Number.isFinite(limit)) {
    return unlimitedText;
  }
  return limit.toString();
}

/**
 * Check if a limit is unlimited (Infinity).
 *
 * @param limit - The limit value to check
 * @returns true if unlimited
 */
export function isUnlimited(limit: number): boolean {
  return limit === Infinity || !Number.isFinite(limit);
}

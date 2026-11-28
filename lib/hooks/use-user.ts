
import { useQuery, useMutation, useConvexAuth } from 'convex/react';
import { api } from '@/convex/_generated/api';

// =============================================================================
// CONVEX HOOKS (preferred - use these for new code)
// =============================================================================

/**
 * Get complete user data in a single query using Convex.
 *
 * This is the preferred hook for fetching user data. It:
 * - Uses Convex's reactive queries (automatically updates when data changes)
 * - Combines user, profile, preferences, and restaurant roles in one query
 * - Only queries when the user is authenticated
 *
 * @returns Object with user data, loading state, and helper properties
 */
export function useUserComplete() {
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();

  const data = useQuery(
    api.users.getUserComplete,
    isAuthenticated ? {} : "skip"
  );

  // null: signed in, but the Tasteo user is still being created.
  const isLoading = authLoading || data === undefined || data === null;

  return {
    // User data
    user: data?.user,
    userProfile: data?.profile,
    userPreferences: data?.preferences,
    userRestaurantRoles: data?.restaurantRoles,

    // Staff membership info
    hasStaffMemberships: data?.hasStaffMemberships ?? false,
    staffMembershipsCount: data?.staffMembershipsCount ?? 0,
    hasInactiveStaffMemberships: data?.hasInactiveStaffMemberships ?? false,
    inactiveStaffMembershipsCount: data?.inactiveStaffMembershipsCount ?? 0,

    // Loading states
    isLoading,
    isLoadingProfile: isLoading,
    isLoadingPreferences: isLoading,
    isLoadingRestaurantRoles: isLoading,

    // Error state (Convex throws errors, doesn't return them)
    error: null,

    // Refetch function (Convex queries are reactive, no manual refetch needed)
    refetch: () => {},
  };
}

export function useUserPreferences() {
  const { userPreferences, isLoading, error, refetch } = useUserComplete();

  return {
    userPreferences,
    isLoading,
    error,
    refetch,
  };
}

/**
 * Update the current user's profile using Convex.
 *
 * @returns Convex mutation function with React Query compatible interface
 */
function useUpdateUserProfile() {
  const updateProfile = useMutation(api.users.updateUserProfile);

  return {
    mutate: updateProfile,
    mutateAsync: updateProfile,
    isPending: false,
    isLoading: false,
  };
}

/**
 * Update the current user's preferences using Convex.
 *
 * @returns Convex mutation function with React Query compatible interface
 */
export function useUpdateUserPreferences() {
  const updatePreferences = useMutation(api.users.updateUserPreferences);

  return {
    mutate: updatePreferences,
    mutateAsync: updatePreferences,
    isPending: false,
    isLoading: false,
  };
}

// Combined hook for all user data (maintains backward compatibility)
export function useUser() {
  const {
    user,
    userProfile,
    userPreferences,
    userRestaurantRoles,
    isLoading,
    error,
    refetch,
  } = useUserComplete();

  const updateProfile = useUpdateUserProfile();
  const updatePreferences = useUpdateUserPreferences();

  return {
    // Data
    user,
    userProfile,
    userPreferences,
    userRestaurantRoles,

    // Loading states
    isLoading,
    isLoadingProfile: isLoading,
    isLoadingPreferences: isLoading,
    isLoadingRestaurantRoles: isLoading,

    // Error states
    error,

    // Actions
    updateProfile,
    updatePreferences,

    // Refetch functions
    refetch,
  };
}

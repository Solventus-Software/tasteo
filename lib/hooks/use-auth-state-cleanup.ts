/**
 * Hook to automatically clear user-specific data when authentication state changes
 * This provides an additional safety net to prevent cross-user data leakage
 *
 * Note: With Convex, query cache is automatically invalidated when auth state changes
 * via ConvexProviderWithClerk, so we only need to clear local storage and Zustand stores.
 */

import { useEffect } from 'react';
import { useUser } from '@clerk/nextjs';
import { clearAllUserData } from '@/lib/utils/clear-user-data';

export function useAuthStateCleanup() {
  const { isSignedIn, isLoaded } = useUser();

  useEffect(() => {
    // Only run cleanup when auth state is loaded
    if (!isLoaded) return;

    // If user is not signed in, clear all user data as a safety measure
    if (!isSignedIn) {
      try {
        clearAllUserData();
        // Note: Convex cache is automatically cleared when auth state changes
        // via ConvexProviderWithClerk, so no manual cache clearing is needed
      } catch (error) {
        console.error('Error during auth state cleanup:', error);
      }
    }
  }, [isSignedIn, isLoaded]);
}

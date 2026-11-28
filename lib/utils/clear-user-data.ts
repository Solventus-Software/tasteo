/**
 * Utility functions to clear user-specific data when signing out or switching accounts
 *
 * Note: With Convex, query cache is automatically invalidated when auth state changes
 * via ConvexProviderWithClerk, so we only need to handle local storage and Zustand stores.
 */

import { useRestaurantStore } from '@/lib/store/restaurant-store';
import { useCartStore } from '@/lib/store/cart-store';

/**
 * Clear all localStorage items that are user-specific
 */
export function clearUserLocalStorage(): void {
  try {
    // Clear Zustand store states first (this also clears localStorage)
    try {
      // Clear restaurant store state
      useRestaurantStore.getState().clearSelectedRestaurant();
      useRestaurantStore.getState().clearPOSNavigationState();

      // Clear cart store state
      useCartStore.getState().clearCart();
    } catch (storeError) {
      console.error('Error clearing Zustand stores:', storeError);
    }

    // Clear specific localStorage items as backup
    const itemsToRemove = [
      'selected-restaurant', // Restaurant store
      'tasteo-cart-storage', // Cart store
      'auto_select_restaurant_id',
      'sidebar-collapsed',
    ];
    itemsToRemove.forEach((key) => {
      localStorage.removeItem(key);
    });

    // Clear any guest tokens for public restaurant visits
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('guest_token_')) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => localStorage.removeItem(key));

    // Clear any other app-specific localStorage items
    const appKeys = [
      'preferred-locale',
      'clerk-language-preference',
      // Add any other app-specific keys here
    ];
    appKeys.forEach((key) => localStorage.removeItem(key));
  } catch (error) {
    console.error('Error clearing localStorage:', error);
  }
}

/**
 * Clear all sessionStorage items that are user-specific
 */
function clearUserSessionStorage(): void {
  try {
    sessionStorage.clear();
  } catch (error) {
    console.error('Error clearing sessionStorage:', error);
  }
}

/**
 * Clear all user-specific data from both localStorage and sessionStorage
 */
export function clearAllUserData(): void {
  clearUserLocalStorage();
  clearUserSessionStorage();
}

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { Doc, Id } from '@/convex/_generated/dataModel';

/**
 * Restaurant type from Convex schema.
 *
 * Uses Doc<'restaurants'> directly from Convex's generated types.
 * The _id field is the Convex document ID used throughout the application.
 */
export type Restaurant = Doc<'restaurants'>;

/**
 * Minimal restaurant data persisted to localStorage.
 * Only essential fields needed for restaurant selection.
 */
export type PersistedRestaurant = {
  _id: Id<'restaurants'>;
  name: string;
  slug: string;
  owner_id: Id<'users'>;
};

interface RestaurantStore {
  selectedRestaurant: Restaurant | null;
  setSelectedRestaurant: (restaurant: Restaurant | null) => void;
  clearSelectedRestaurant: () => void;
  // POS navigation state
  posNavigationState: {
    selectedTableId: string | null;
    selectedOrderId: string | null;
  } | null;
  setPOSNavigationState: (state: { selectedTableId: string | null; selectedOrderId: string | null } | null) => void;
  clearPOSNavigationState: () => void;
}

export const useRestaurantStore = create<RestaurantStore>()(
  persist(
    (set) => ({
      selectedRestaurant: null,
      setSelectedRestaurant: (restaurant) => set({ selectedRestaurant: restaurant }),
      clearSelectedRestaurant: () => set({ selectedRestaurant: null }),
      // POS navigation state
      posNavigationState: null,
      setPOSNavigationState: (state) => set({ posNavigationState: state }),
      clearPOSNavigationState: () => set({ posNavigationState: null }),
    }),
    {
      name: 'selected-restaurant',
      // Only persist the essential fields to avoid serialization issues
      partialize: (state) => ({
        selectedRestaurant: state.selectedRestaurant ? {
          _id: state.selectedRestaurant._id,
          name: state.selectedRestaurant.name,
          slug: state.selectedRestaurant.slug,
          owner_id: state.selectedRestaurant.owner_id,
        } as PersistedRestaurant : null,
      }),
    }
  )
);

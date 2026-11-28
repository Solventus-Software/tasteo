import { useEffect } from 'react';
import { useRestaurants } from '@/lib/hooks/use-restaurants';
import { useRestaurantStore } from '@/lib/store/restaurant-store';

const PENDING_KEY = 'auto_select_restaurant_id';

/**
 * Pick a restaurant when this device remembers none, or one the user can no
 * longer open. It runs above the permission checks: permissions belong to the
 * selected restaurant, so nothing below can be allowed before there is one.
 *
 * Returns true while the choice is still pending.
 */
export function useEnsureSelectedRestaurant(): boolean {
  const { restaurants, isLoading } = useRestaurants();
  const { selectedRestaurant, setSelectedRestaurant } = useRestaurantStore();

  useEffect(() => {
    if (isLoading || restaurants.length === 0) return;
    if (selectedRestaurant && restaurants.some((r) => r._id === selectedRestaurant._id)) return;
    // An accepted invitation asks for its own restaurant.
    const pendingId = localStorage.getItem(PENDING_KEY);
    const pending = restaurants.find((r) => r._id === pendingId);
    if (pending) localStorage.removeItem(PENDING_KEY);
    setSelectedRestaurant(pending ?? restaurants[0]);
  }, [isLoading, restaurants, selectedRestaurant, setSelectedRestaurant]);

  return !selectedRestaurant && (isLoading || restaurants.length > 0);
}

import { useState } from 'react';
import { useQuery, useMutation } from 'convex/react';
import { useConvexAuth } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';

/**
 * Inventory settings data type
 */
export interface InventorySettings {
  inventory_enabled: boolean;
  inventory_auto_deduct: boolean;
  inventory_low_stock_alerts: boolean;
  inventory_auto_86: boolean;
}

/**
 * Hook to get inventory settings for a restaurant
 */
export function useInventorySettings(restaurantId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.restaurantSettings.getInventorySettings,
    isAuthenticated && restaurantId
      ? { restaurantId: restaurantId as Id<'restaurants'> }
      : 'skip'
  );

  return {
    inventorySettings: data ?? null,
    isLoading: data === undefined && !!restaurantId,
  };
}

/**
 * Input type for updating inventory settings
 */
export interface UpdateInventorySettingsInput {
  restaurantId: string;
  inventory_enabled?: boolean;
  inventory_auto_deduct?: boolean;
  inventory_low_stock_alerts?: boolean;
  inventory_auto_86?: boolean;
}

/**
 * Hook to update inventory settings for a restaurant
 */
export function useUpdateInventorySettings() {
  const [isPending, setIsPending] = useState(false);
  const updateSettings = useMutation(api.restaurantSettings.updateInventorySettings);

  const performUpdate = async (input: UpdateInventorySettingsInput) => {
    setIsPending(true);
    try {
      const result = await updateSettings({
        restaurantId: input.restaurantId as Id<'restaurants'>,
        inventory_enabled: input.inventory_enabled,
        inventory_auto_deduct: input.inventory_auto_deduct,
        inventory_low_stock_alerts: input.inventory_low_stock_alerts,
        inventory_auto_86: input.inventory_auto_86,
      });
      return result;
    } finally {
      setIsPending(false);
    }
  };

  return {
    mutate: performUpdate,
    mutateAsync: performUpdate,
    isPending,
  };
}

/**
 * Cart item for stock validation
 */
export interface CartItemForStockCheck {
  itemId: string;
  quantity: number;
  selectedOptions?: Array<{
    optionId: string;
    quantity: number;
  }>;
}

/**
 * Stock shortage result
 */
export interface StockShortage {
  ingredientId: string;
  ingredientName: string;
  required: number;
  available: number;
  shortage: number;
  unit: string;
}

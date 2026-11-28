import { useState } from 'react';
import { useQuery, useMutation } from 'convex/react';
import { useConvexAuth } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';

/**
 * Fiscal settings data type
 */
export interface FiscalSettings {
  nif?: string;
  legal_name?: string;
  fiscal_address?: string;
  fiscal_city?: string;
  fiscal_postal_code?: string;
  fiscal_province?: string;
  invoicing_enabled?: boolean;
  default_vat_rate?: number;
  business_day_start_hour?: number;
}

/**
 * Hook to get fiscal settings for a restaurant
 */
export function useFiscalSettings(restaurantId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.restaurantSettings.getFiscalSettings,
    isAuthenticated && restaurantId
      ? { restaurantId: restaurantId as Id<'restaurants'> }
      : 'skip'
  );

  return {
    fiscalSettings: data ?? null,
    isLoading: data === undefined && !!restaurantId,
  };
}

/**
 * Input type for updating fiscal settings
 */
export interface UpdateFiscalSettingsInput {
  restaurantId: string;
  nif?: string;
  legal_name?: string;
  fiscal_address?: string;
  fiscal_city?: string;
  fiscal_postal_code?: string;
  fiscal_province?: string;
  invoicing_enabled?: boolean;
  default_vat_rate?: number;
  business_day_start_hour?: number;
}

/**
 * Hook to update fiscal settings for a restaurant
 */
export function useUpdateFiscalSettings() {
  const [isPending, setIsPending] = useState(false);
  const updateSettings = useMutation(api.restaurantSettings.updateFiscalSettings);

  const performUpdate = async (input: UpdateFiscalSettingsInput) => {
    setIsPending(true);
    try {
      const result = await updateSettings({
        restaurantId: input.restaurantId as Id<'restaurants'>,
        nif: input.nif,
        legal_name: input.legal_name,
        fiscal_address: input.fiscal_address,
        fiscal_city: input.fiscal_city,
        fiscal_postal_code: input.fiscal_postal_code,
        fiscal_province: input.fiscal_province,
        invoicing_enabled: input.invoicing_enabled,
        default_vat_rate: input.default_vat_rate,
        business_day_start_hour: input.business_day_start_hour,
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

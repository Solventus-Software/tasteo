import { getErrorMessage } from '@/lib/hooks/convex-mutation-helpers';
import { msg } from '@/lib/i18n/msg';
import { useMemo, useState } from 'react';
import { useRestaurantStore } from '@/lib/store/restaurant-store'
import { useQuery, useMutation } from 'convex/react';
import { useConvexAuth } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { toast } from 'sonner';
import { useTrackConvexQueryDiagnostics } from '@/lib/diagnostics/convex-query-diagnostics';

// =============================================================================
// BACKWARD COMPATIBILITY HOOKS (delegate to Convex implementations)
// =============================================================================

// Get restaurant settings - wrapper using Convex
export function useRestaurantGeneralSettings() {
  const { selectedRestaurant } = useRestaurantStore()
  const result = useRestaurantGeneralSettingsConvex(selectedRestaurant?._id)

  return {
    restaurant: result.restaurant,
    operatingHours: result.operatingHours || [],
    isLoading: result.isLoading,
    error: null,
    refetch: () => {}, // Convex is reactive
  }
}

// Update restaurant settings - wrapper using Convex
export function useUpdateRestaurantGeneralSettings() {
  return useUpdateRestaurantGeneralSettingsConvex()
}

// Combined hook for all restaurant settings
export function useRestaurantSettingsManagement() {
  const { selectedRestaurant } = useRestaurantStore()
  const restaurantId = selectedRestaurant?._id

  const generalSettings = useRestaurantGeneralSettingsConvex(restaurantId)
  const personalizationSettings = useRestaurantPersonalizationSettingsConvex(restaurantId)
  const paymentSettings = useRestaurantPaymentSettingsConvex(restaurantId)

  const updateRestaurantGeneralSettings = useUpdateRestaurantGeneralSettingsConvex()
  const updateOperatingHours = useUpdateOperatingHoursConvex()
  const updateRestaurantPersonalizationSettings = useUpdatePersonalizationSettingsConvex()
  const updateRestaurantPaymentSettings = useUpdatePaymentSettingsConvex()

  return {
    // Data
    restaurantGeneralSettings: generalSettings.restaurant,
    operatingHours: generalSettings.operatingHours,
    restaurantPersonalizationSettings: personalizationSettings.restaurant,
    restaurantPaymentSettings: paymentSettings.restaurant,

    // Loading states
    isLoading: generalSettings.isLoading || personalizationSettings.isLoading || paymentSettings.isLoading,
    isUpdatingRestaurant: false,
    isUpdatingHours: false,
    isUpdatingPersonalization: false,
    isUpdatingPayment: false,

    // Error states
    error: null,
    updateError: null,

    // Actions
    updateRestaurantGeneralSettings,
    updateOperatingHours,
    updateRestaurantPersonalizationSettings,
    updateRestaurantPaymentSettings,

    // Refetch function (no-op for Convex)
    refetch: () => {},
  }
}

// =============================================================================
// CONVEX HOOKS
// =============================================================================
// The following hooks use Convex for real-time data and mutations.
// They provide restaurant settings functionality via Convex's reactive data layer.

// ===== CONVEX QUERY HOOKS =====

/**
 * Get restaurant general settings (Convex).
 */
function useRestaurantGeneralSettingsConvex(restaurantId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && restaurantId
        ? { restaurantId: restaurantId as Id<'restaurants'> }
        : 'skip',
    [isAuthenticated, restaurantId]
  );

  const data = useQuery(
    api.restaurantSettings.getRestaurantGeneralSettings,
    queryArgs
  );

  return {
    restaurant: data?.restaurant ?? null,
    operatingHours: data?.operatingHours ?? [],
    isLoading: data === undefined && !!restaurantId,
  };
}

/**
 * Get restaurant personalization settings (Convex).
 */
function useRestaurantPersonalizationSettingsConvex(restaurantId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && restaurantId
        ? { restaurantId: restaurantId as Id<'restaurants'> }
        : 'skip',
    [isAuthenticated, restaurantId]
  );

  const data = useQuery(
    api.restaurantSettings.getRestaurantPersonalizationSettings,
    queryArgs
  );

  return {
    restaurant: data?.restaurant ?? null,
    isLoading: data === undefined && !!restaurantId,
  };
}

/**
 * Get restaurant payment settings (Convex).
 */
export function useRestaurantPaymentSettingsConvex(restaurantId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && restaurantId
        ? { restaurantId: restaurantId as Id<'restaurants'> }
        : 'skip',
    [isAuthenticated, restaurantId]
  );

  const data = useQuery(
    api.restaurantSettings.getRestaurantPaymentSettings,
    queryArgs
  );
  const isSubscribed = queryArgs !== "skip";
  const isLoading = data === undefined && !!restaurantId;

  useTrackConvexQueryDiagnostics({
    scope: "register",
    queryName: "restaurantSettings.getRestaurantPaymentSettings",
    args: queryArgs,
    data,
    isLoading,
    isSubscribed,
  });

  return {
    restaurant: data?.restaurant ?? null,
    isLoading,
  };
}

// ===== CONVEX MUTATION HOOKS =====

// Define input type for general settings update
// Uses nullish pattern to match form schema (string | null | undefined)
type UpdateGeneralSettingsInput = {
  restaurantId: string;
  name?: string;
  slug?: string;
  description?: string | null;
  address?: string | null;
  city?: string | null;
  province?: string | null;
  postal_code?: string | null;
  country?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  can_order?: boolean;
  can_pay_table?: boolean;
  supported_languages?: string[];
  default_language?: string;
};

/**
 * Update restaurant general settings (Convex).
 */
function useUpdateRestaurantGeneralSettingsConvex() {
  const [isPending, setIsPending] = useState(false);
  const updateSettings = useMutation(api.restaurantSettings.updateRestaurantGeneralSettings);

  const performUpdate = async (input: UpdateGeneralSettingsInput) => {
    setIsPending(true);
    try {
      // Transform null to undefined for Convex args (accepts undefined but not null)
      const nullToUndefined = <T>(value: T | null | undefined): T | undefined =>
        value === null ? undefined : value;

      const result = await updateSettings({
        restaurantId: input.restaurantId as Id<'restaurants'>,
        name: input.name,
        slug: input.slug,
        description: nullToUndefined(input.description),
        address: nullToUndefined(input.address),
        city: nullToUndefined(input.city),
        province: nullToUndefined(input.province),
        postal_code: nullToUndefined(input.postal_code),
        country: nullToUndefined(input.country),
        phone: nullToUndefined(input.phone),
        email: nullToUndefined(input.email),
        website: nullToUndefined(input.website),
        can_order: input.can_order,
        can_pay_table: input.can_pay_table,
        supported_languages: input.supported_languages,
        default_language: input.default_language,
      });
      toast.success(msg("Configuración actualizada correctamente"));
      return result;
    } catch (error) {
      const message = getErrorMessage(error);
      toast.error(msg("Error al actualizar la configuración: {message}", { message }));
      throw error;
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
 * Update restaurant personalization settings (Convex).
 */
function useUpdatePersonalizationSettingsConvex() {
  const updateSettings = useMutation(api.restaurantSettings.updatePersonalizationSettings);

  return {
    mutate: async (input: {
      restaurantId: string;
      logo_url?: string;
      cover_image_url?: string;
      brand_color?: string | null;
    }) => {
      try {
        const result = await updateSettings({
          restaurantId: input.restaurantId as Id<'restaurants'>,
          logo_url: input.logo_url,
          cover_image_url: input.cover_image_url,
          brand_color: input.brand_color,
        });
        toast.success(msg("Personalización actualizada correctamente"));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al actualizar la personalización: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      restaurantId: string;
      logo_url?: string;
      cover_image_url?: string;
      brand_color?: string | null;
    }) => {
      const result = await updateSettings({
        restaurantId: input.restaurantId as Id<'restaurants'>,
        logo_url: input.logo_url,
        cover_image_url: input.cover_image_url,
        brand_color: input.brand_color,
      });
      toast.success(msg("Personalización actualizada correctamente"));
      return result;
    },
  };
}

/**
 * Update restaurant payment settings (Convex).
 */
function useUpdatePaymentSettingsConvex() {
  const updateSettings = useMutation(api.restaurantSettings.updatePaymentSettings);

  return {
    mutate: async (input: {
      restaurantId: string;
      can_order?: boolean;
      can_pay_cash?: boolean;
      can_pay_card?: boolean;
      can_pay_table?: boolean;
      skip_delivered_step?: boolean;
      auto_send_orders_without_confirmation?: boolean;
      table_session_bill_mode?: "separate_orders" | "combined_bill";
    }) => {
      try {
        const result = await updateSettings({
          restaurantId: input.restaurantId as Id<'restaurants'>,
          can_order: input.can_order,
          can_pay_cash: input.can_pay_cash,
          can_pay_card: input.can_pay_card,
          can_pay_table: input.can_pay_table,
          skip_delivered_step: input.skip_delivered_step,
          auto_send_orders_without_confirmation:
            input.auto_send_orders_without_confirmation,
          table_session_bill_mode: input.table_session_bill_mode,
        });
        toast.success(msg("Configuración de pagos actualizada correctamente"));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al actualizar la configuración de pagos: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      restaurantId: string;
      can_order?: boolean;
      can_pay_cash?: boolean;
      can_pay_card?: boolean;
      can_pay_table?: boolean;
      skip_delivered_step?: boolean;
      auto_send_orders_without_confirmation?: boolean;
      table_session_bill_mode?: "separate_orders" | "combined_bill";
    }) => {
      const result = await updateSettings({
        restaurantId: input.restaurantId as Id<'restaurants'>,
        can_order: input.can_order,
        can_pay_cash: input.can_pay_cash,
        can_pay_card: input.can_pay_card,
        can_pay_table: input.can_pay_table,
        skip_delivered_step: input.skip_delivered_step,
        auto_send_orders_without_confirmation:
          input.auto_send_orders_without_confirmation,
        table_session_bill_mode: input.table_session_bill_mode,
      });
      toast.success(msg("Configuración de pagos actualizada correctamente"));
      return result;
    },
  };
}

/**
 * Update operating hours (Convex).
 */
export function useUpdateOperatingHoursConvex() {
  const updateHours = useMutation(api.restaurantSettings.updateOperatingHours);

  return {
    mutate: async (input: {
      restaurantId: string;
      hours: {
        day_of_week: number;
        open_time?: string;
        close_time?: string;
        is_closed: boolean;
        is_24_hours: boolean;
      }[];
    }) => {
      try {
        const result = await updateHours({
          restaurantId: input.restaurantId as Id<'restaurants'>,
          hours: input.hours,
        });
        toast.success(msg("Horarios actualizados correctamente"));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al actualizar los horarios: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      restaurantId: string;
      hours: {
        day_of_week: number;
        open_time?: string;
        close_time?: string;
        is_closed: boolean;
        is_24_hours: boolean;
      }[];
    }) => {
      const result = await updateHours({
        restaurantId: input.restaurantId as Id<'restaurants'>,
        hours: input.hours,
      });
      toast.success(msg("Horarios actualizados correctamente"));
      return result;
    },
  };
}

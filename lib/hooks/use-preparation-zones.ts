/**
 * React Hooks for Preparation Zones
 *
 * Provides hooks for fetching and mutating preparation zones data.
 * Used by the preparation zones management UI and category forms.
 */

import { msg } from "@/lib/i18n/msg";
import { useMemo } from "react";
import { useQuery, useMutation } from "convex/react";
import { useConvexAuth } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id, Doc } from "@/convex/_generated/dataModel";
import { toast } from "sonner";
import { ConvexError } from "convex/values";
import { useTrackConvexQueryDiagnostics } from "@/lib/diagnostics/convex-query-diagnostics";

// Helper to extract user-friendly error message from Convex errors
function getErrorMessage(error: unknown): string {
  if (error instanceof ConvexError) {
    const data = error.data as { message?: string };
    if (data?.message) {
      return data.message;
    }
  }
  if (error instanceof Error) {
    // Try to parse JSON from the error message
    try {
      const match = error.message.match(/ConvexError: ({.*})/);
      if (match) {
        const parsed = JSON.parse(match[1]);
        if (parsed.message) {
          return parsed.message;
        }
      }
    } catch {
      // Ignore parsing errors
    }
    return error.message;
  }
  return msg("Error desconocido");
}

// =============================================================================
// TYPES
// =============================================================================

export type PreparationZone = Doc<"preparation_zones">;

export type PreparationZoneWithCategoryCount = PreparationZone & {
  categoryCount: number;
};

export interface CreatePreparationZoneInput {
  restaurantId: string;
  name: string;
  color?: string;
  icon?: string;
  sortOrder?: number;
}

export interface UpdatePreparationZoneInput {
  id: string;
  name?: string;
  color?: string;
  icon?: string;
  sortOrder?: number;
  isActive?: boolean;
}

const EMPTY_PREPARATION_ZONES: PreparationZone[] = [];
const EMPTY_PREPARATION_ZONES_WITH_COUNT: PreparationZoneWithCategoryCount[] = [];
const EMPTY_ZONE_ASSIGNMENT_CATEGORIES: never[] = [];

// =============================================================================
// QUERY HOOKS
// =============================================================================

/**
 * Get all active preparation zones for a restaurant.
 * Returns zones sorted by sort_order.
 */
export function usePreparationZones(restaurantId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && restaurantId
        ? { restaurantId: restaurantId as Id<"restaurants"> }
        : "skip",
    [isAuthenticated, restaurantId]
  );

  const data = useQuery(
    api.preparationZones.getByRestaurant,
    queryArgs
  );
  const isSubscribed = queryArgs !== "skip";
  const isLoading = data === undefined && !!restaurantId;

  useTrackConvexQueryDiagnostics({
    scope: "register",
    queryName: "preparationZones.getByRestaurant",
    args: queryArgs,
    data,
    isLoading,
    isSubscribed,
  });

  return {
    zones: (data ?? EMPTY_PREPARATION_ZONES) as PreparationZone[],
    isLoading,
    error: null,
  };
}

/**
 * Get preparation zones with category counts.
 * Useful for showing which zones are in use.
 */
export function usePreparationZonesWithCounts(restaurantId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && restaurantId
        ? { restaurantId: restaurantId as Id<"restaurants"> }
        : "skip",
    [isAuthenticated, restaurantId]
  );

  const data = useQuery(
    api.preparationZones.getWithCategoryCounts,
    queryArgs
  );
  const isSubscribed = queryArgs !== "skip";
  const isLoading = data === undefined && !!restaurantId;

  useTrackConvexQueryDiagnostics({
    scope: "register",
    queryName: "preparationZones.getWithCategoryCounts",
    args: queryArgs,
    data,
    isLoading,
    isSubscribed,
  });

  return {
    zones: (data ?? EMPTY_PREPARATION_ZONES_WITH_COUNT) as PreparationZoneWithCategoryCount[],
    isLoading,
    error: null,
  };
}

/**
 * Get categories for zone assignment (lightweight: id, name, zone assignment).
 */
export function useCategoriesForZoneAssignment(restaurantId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && restaurantId
        ? { restaurantId: restaurantId as Id<"restaurants"> }
        : "skip",
    [isAuthenticated, restaurantId]
  );

  const data = useQuery(
    api.preparationZones.getCategoriesForZoneAssignment,
    queryArgs
  );

  return {
    categories: data ?? EMPTY_ZONE_ASSIGNMENT_CATEGORIES,
    isLoading: data === undefined && !!restaurantId,
  };
}

// =============================================================================
// MUTATION HOOKS
// =============================================================================

/**
 * Create a new preparation zone.
 */
export function useCreatePreparationZone() {
  const createZone = useMutation(api.preparationZones.create);

  return {
    mutate: async (input: CreatePreparationZoneInput) => {
      try {
        const result = await createZone({
          restaurantId: input.restaurantId as Id<"restaurants">,
          name: input.name,
          color: input.color,
          icon: input.icon,
          sortOrder: input.sortOrder,
        });
        toast.success(msg("Zona de preparación creada"));
        return result;
      } catch (error) {
        toast.error(getErrorMessage(error));
        return null;
      }
    },
    mutateAsync: async (input: CreatePreparationZoneInput) => {
      try {
        const result = await createZone({
          restaurantId: input.restaurantId as Id<"restaurants">,
          name: input.name,
          color: input.color,
          icon: input.icon,
          sortOrder: input.sortOrder,
        });
        toast.success(msg("Zona de preparación creada"));
        return result;
      } catch (error) {
        toast.error(getErrorMessage(error));
        return null;
      }
    },
  };
}

/**
 * Update a preparation zone.
 */
export function useUpdatePreparationZone() {
  const updateZone = useMutation(api.preparationZones.update);

  return {
    mutate: async (input: UpdatePreparationZoneInput) => {
      try {
        const result = await updateZone({
          id: input.id as Id<"preparation_zones">,
          name: input.name,
          color: input.color,
          icon: input.icon,
          sortOrder: input.sortOrder,
          isActive: input.isActive,
        });
        toast.success(msg("Zona de preparación actualizada"));
        return result;
      } catch (error) {
        toast.error(getErrorMessage(error));
        return null;
      }
    },
    mutateAsync: async (input: UpdatePreparationZoneInput) => {
      try {
        const result = await updateZone({
          id: input.id as Id<"preparation_zones">,
          name: input.name,
          color: input.color,
          icon: input.icon,
          sortOrder: input.sortOrder,
          isActive: input.isActive,
        });
        toast.success(msg("Zona de preparación actualizada"));
        return result;
      } catch (error) {
        toast.error(getErrorMessage(error));
        return null;
      }
    },
  };
}

/**
 * Delete (soft-delete) a preparation zone.
 * Will fail if categories are using this zone.
 * Pass force=true to delete default zones.
 */
export function useDeletePreparationZone() {
  const deleteZone = useMutation(api.preparationZones.deleteZone);

  return {
    mutate: async (id: string, force?: boolean) => {
      try {
        const result = await deleteZone({
          id: id as Id<"preparation_zones">,
          force,
        });
        toast.success(msg("Zona de preparación eliminada"));
        return result;
      } catch (error) {
        toast.error(getErrorMessage(error));
        return null;
      }
    },
    mutateAsync: async (id: string, force?: boolean) => {
      try {
        const result = await deleteZone({
          id: id as Id<"preparation_zones">,
          force,
        });
        toast.success(msg("Zona de preparación eliminada"));
        return result;
      } catch (error) {
        toast.error(getErrorMessage(error));
        return null;
      }
    },
  };
}

/**
 * Reorder preparation zones.
 * Pass an array of zone IDs in the desired order.
 */
export function useReorderPreparationZones() {
  const reorderZones = useMutation(api.preparationZones.reorder);

  return {
    mutate: async (input: { restaurantId: string; zoneIds: string[] }) => {
      try {
        const result = await reorderZones({
          restaurantId: input.restaurantId as Id<"restaurants">,
          zoneIds: input.zoneIds as Id<"preparation_zones">[],
        });
        // No toast for reorder - too noisy during drag operations
        return result;
      } catch (error) {
        toast.error(getErrorMessage(error));
        return null;
      }
    },
    mutateAsync: async (input: { restaurantId: string; zoneIds: string[] }) => {
      try {
        const result = await reorderZones({
          restaurantId: input.restaurantId as Id<"restaurants">,
          zoneIds: input.zoneIds as Id<"preparation_zones">[],
        });
        return result;
      } catch (error) {
        toast.error(getErrorMessage(error));
        return null;
      }
    },
  };
}

/**
 * Update which categories are assigned to a preparation zone.
 */
export function useUpdateZoneCategoryAssignments() {
  const updateAssignments = useMutation(api.preparationZones.updateZoneCategoryAssignments);

  return {
    mutateAsync: async (input: { restaurantId: string; zoneId: string; categoryIds: string[] }) => {
      try {
        const result = await updateAssignments({
          restaurantId: input.restaurantId as Id<"restaurants">,
          zoneId: input.zoneId as Id<"preparation_zones">,
          categoryIds: input.categoryIds as Id<"categories">[],
        });
        return result;
      } catch (error) {
        toast.error(getErrorMessage(error));
        return null;
      }
    },
  };
}

/**
 * Ensure default zones exist for a restaurant.
 * Creates "Bar" and "Cocina" zones if none exist.
 */
export function useEnsureDefaultZones() {
  const ensureZones = useMutation(api.preparationZones.ensureDefaultZones);

  return {
    mutate: async (restaurantId: string) => {
      try {
        const result = await ensureZones({
          restaurantId: restaurantId as Id<"restaurants">,
        });
        return result;
      } catch (error) {
        toast.error(getErrorMessage(error));
        return null;
      }
    },
    mutateAsync: async (restaurantId: string) => {
      try {
        const result = await ensureZones({
          restaurantId: restaurantId as Id<"restaurants">,
        });
        return result;
      } catch (error) {
        toast.error(getErrorMessage(error));
        return null;
      }
    },
  };
}

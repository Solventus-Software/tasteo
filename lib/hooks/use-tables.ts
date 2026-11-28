import { getErrorMessage } from "@/lib/hooks/convex-mutation-helpers";
import { msg } from "@/lib/i18n/msg";
import { useMemo } from "react";
import { useQuery, useMutation } from 'convex/react';
import { useConvexAuth } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Id, Doc } from '@/convex/_generated/dataModel';
import { toast } from 'sonner';
import { type TableWithOrders, type OrderSummary } from '@/components/tables/types';
import { useTrackConvexQueryDiagnostics } from '@/lib/diagnostics/convex-query-diagnostics';
export type RegisterGridTableStats = Record<
  string,
  {
    activeOrdersCount: number;
    unpaidTotal: number;
  }
>;

// Re-export types from the centralized types file
export type { TableWithOrders, OrderSummary };

export interface RegisterGridSessionData {
  _id: string;
  table?: { _id: string; tableNumber: string } | null;
  sessionCode: string;
  status: string;
  startedAt: number;
  lastActivityAt: number;
  memberCount?: number;
  orderCount?: number;
  totalAmount?: number;
  paidAmount?: number;
  totalDiscount?: number;
  hasUnpaidOrders: boolean;
  isPrimary?: boolean;
  primarySessionId?: string | null;
  linkedTables?: Array<{ _id: string; tableNumber: string }>;
  linkedTableCount?: number;
}

const EMPTY_TABLES: TableWithOrders[] = [];
const EMPTY_SECTIONS: Doc<'restaurant_sections'>[] = [];
const EMPTY_REGISTER_GRID_SESSIONS: RegisterGridSessionData[] = [];
const EMPTY_TABLE_STATS: RegisterGridTableStats = {};

// =============================================================================
// CONVEX HOOKS
// =============================================================================
// The following hooks use Convex for real-time data and mutations.

// ===== CONVEX QUERY HOOKS =====

/**
 * Get all tables for a restaurant (Convex).
 */
export function useTablesConvex(restaurantId: string): {
  tables: TableWithOrders[];
  isLoading: boolean;
  error: null;
  refetch: () => void;
} {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && restaurantId
        ? { restaurantId: restaurantId as Id<'restaurants'> }
        : 'skip',
    [isAuthenticated, restaurantId]
  );

  const data = useQuery(
    api.tables.getAll,
    queryArgs
  );
  const isSubscribed = queryArgs !== "skip";
  const isLoading = data === undefined && !!restaurantId;

  useTrackConvexQueryDiagnostics({
    scope: "register",
    queryName: "tables.getAll",
    args: queryArgs,
    data,
    isLoading,
    isSubscribed,
  });

  return {
    tables: (data ?? EMPTY_TABLES) as TableWithOrders[],
    isLoading,
    error: null,
    refetch: () => {}, // Convex is reactive - no refetch needed
  };
}

/**
 * Get a single register table-grid snapshot (Convex).
 * Reduces listener count by combining tables/tableStats/sections/sessions in one query.
 */
export function useRegisterGridSnapshotConvex(
  restaurantId: string,
  options?: {
    excludeCompletedPaid?: boolean;
    excludeCancelled?: boolean;
    limit?: number;
  }
): {
  tables: TableWithOrders[];
  sections: Doc<'restaurant_sections'>[];
  tableStats: RegisterGridTableStats;
  sessions: RegisterGridSessionData[];
  isLoading: boolean;
  error: null;
} {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && restaurantId
        ? {
            restaurantId: restaurantId as Id<'restaurants'>,
            excludeCompletedPaid: options?.excludeCompletedPaid,
            excludeCancelled: options?.excludeCancelled,
            limit: options?.limit,
          }
        : 'skip',
    [
      isAuthenticated,
      options?.excludeCancelled,
      options?.excludeCompletedPaid,
      options?.limit,
      restaurantId,
    ]
  );

  const data = useQuery(
    api.tables.getRegisterGridSnapshot,
    queryArgs
  );
  const isSubscribed = queryArgs !== "skip";
  const isLoading = data === undefined && !!restaurantId;

  useTrackConvexQueryDiagnostics({
    scope: "register",
    queryName: "tables.getRegisterGridSnapshot",
    args: queryArgs,
    data,
    isLoading,
    isSubscribed,
  });

  return {
    tables: (data?.tables ?? EMPTY_TABLES) as TableWithOrders[],
    sections: data?.sections ?? EMPTY_SECTIONS,
    tableStats: data?.tableStats ?? EMPTY_TABLE_STATS,
    sessions: (data?.sessions ?? EMPTY_REGISTER_GRID_SESSIONS) as RegisterGridSessionData[],
    isLoading,
    error: null,
  };
}

// ===== CONVEX MUTATION HOOKS =====

/**
 * Create a new table (Convex).
 */
export function useCreateTableConvex() {
  const createTable = useMutation(api.tables.create);

  return {
    mutate: async (input: {
      restaurantId: string;
      tableNumber: string;
      capacity: number;
      positionX?: number;
      positionY?: number;
      sectionId?: string | null;
      shape?: string;
      notes?: string;
    }) => {
      try {
        const result = await createTable({
          restaurantId: input.restaurantId as Id<'restaurants'>,
          tableNumber: input.tableNumber,
          capacity: input.capacity,
          positionX: input.positionX,
          positionY: input.positionY,
          sectionId: input.sectionId as Id<'restaurant_sections'> | null | undefined,
          shape: input.shape,
          notes: input.notes,
        });
        toast.success(msg("Mesa creada exitosamente"));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al crear mesa: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      restaurantId: string;
      tableNumber: string;
      capacity: number;
      positionX?: number;
      positionY?: number;
      sectionId?: string | null;
      shape?: string;
      notes?: string;
    }) => {
      const result = await createTable({
        restaurantId: input.restaurantId as Id<'restaurants'>,
        tableNumber: input.tableNumber,
        capacity: input.capacity,
        positionX: input.positionX,
        positionY: input.positionY,
        sectionId: input.sectionId as Id<'restaurant_sections'> | null | undefined,
        shape: input.shape,
        notes: input.notes,
      });
      toast.success(msg("Mesa creada exitosamente"));
      return result;
    },
  };
}

/**
 * Update a table (Convex).
 */
export function useUpdateTableConvex() {
  const updateTable = useMutation(api.tables.update);

  return {
    mutate: async (input: {
      id: string;
      tableNumber?: string;
      capacity?: number;
      status?: Doc<'restaurant_tables'>['status'];
      positionX?: number;
      positionY?: number;
      sectionId?: string | null;
      shape?: string;
      notes?: string;
    }) => {
      try {
        const result = await updateTable({
          id: input.id as Id<'restaurant_tables'>,
          tableNumber: input.tableNumber,
          capacity: input.capacity,
          status: input.status,
          positionX: input.positionX,
          positionY: input.positionY,
          sectionId: input.sectionId as Id<'restaurant_sections'> | null | undefined,
          shape: input.shape,
          notes: input.notes,
        });
        toast.success(msg("Mesa actualizada exitosamente"));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al actualizar mesa: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      id: string;
      tableNumber?: string;
      capacity?: number;
      status?: Doc<'restaurant_tables'>['status'];
      positionX?: number;
      positionY?: number;
      sectionId?: string | null;
      shape?: string;
      notes?: string;
    }) => {
      const result = await updateTable({
        id: input.id as Id<'restaurant_tables'>,
        tableNumber: input.tableNumber,
        capacity: input.capacity,
        status: input.status,
        positionX: input.positionX,
        positionY: input.positionY,
        sectionId: input.sectionId as Id<'restaurant_sections'> | null | undefined,
        shape: input.shape,
        notes: input.notes,
      });
      toast.success(msg("Mesa actualizada exitosamente"));
      return result;
    },
  };
}

/**
 * Update table position (Convex) - for floor plan drag-and-drop.
 */
export function useUpdateTablePositionConvex() {
  const updatePosition = useMutation(api.tables.updatePosition);

  return {
    mutate: async (input: { id: string; positionX: number; positionY: number }) => {
      try {
        return await updatePosition({
          id: input.id as Id<'restaurant_tables'>,
          positionX: input.positionX,
          positionY: input.positionY,
        });
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al actualizar posición: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: { id: string; positionX: number; positionY: number }) => {
      return await updatePosition({
        id: input.id as Id<'restaurant_tables'>,
        positionX: input.positionX,
        positionY: input.positionY,
      });
    },
  };
}

/**
 * Update table status (Convex).
 */
export function useUpdateTableStatusConvex() {
  const updateStatus = useMutation(api.tables.updateStatus);

  return {
    mutate: async (input: {
      id: string;
      status: Doc<'restaurant_tables'>['status'];
    }) => {
      try {
        const result = await updateStatus({
          id: input.id as Id<'restaurant_tables'>,
          status: input.status,
        });
        toast.success(msg("Estado de mesa actualizado"));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al actualizar estado: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: {
      id: string;
      status: Doc<'restaurant_tables'>['status'];
    }) => {
      const result = await updateStatus({
        id: input.id as Id<'restaurant_tables'>,
        status: input.status,
      });
      toast.success(msg("Estado de mesa actualizado"));
      return result;
    },
  };
}

/**
 * Delete a table (Convex).
 */
export function useDeleteTableConvex() {
  const deleteTable = useMutation(api.tables.deleteTable);

  return {
    mutate: async (input: { id: string }) => {
      try {
        const result = await deleteTable({
          id: input.id as Id<'restaurant_tables'>,
        });
        toast.success(msg("Mesa eliminada exitosamente"));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al eliminar mesa: {message}", { message }));
        throw error;
      }
    },
    mutateAsync: async (input: { id: string }) => {
      const result = await deleteTable({
        id: input.id as Id<'restaurant_tables'>,
      });
      toast.success(msg("Mesa eliminada exitosamente"));
      return result;
    },
  };
}

// =============================================================================
// CONVEX SECTION HOOKS
// =============================================================================

/**
 * Get all sections for a restaurant (Convex).
 */
export function useSectionsConvex(restaurantId: string) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && restaurantId
        ? { restaurantId: restaurantId as Id<'restaurants'> }
        : 'skip',
    [isAuthenticated, restaurantId]
  );

  const data = useQuery(
    api.sections.getAll,
    queryArgs
  );

  return {
    sections: data ?? EMPTY_SECTIONS,
    isLoading: data === undefined && !!restaurantId,
    error: null,
  };
}

/**
 * Create a section (Convex).
 * Note: Does not show toast notifications - callers should handle UI feedback.
 */
export function useCreateSectionConvex() {
  const createSection = useMutation(api.sections.create);

  return {
    mutate: async (input: {
      restaurantId: string;
      name: string;
      sortOrder?: number;
    }) => {
      return await createSection({
        restaurantId: input.restaurantId as Id<'restaurants'>,
        name: input.name,
        sortOrder: input.sortOrder,
      });
    },
    mutateAsync: async (input: {
      restaurantId: string;
      name: string;
      sortOrder?: number;
    }) => {
      return await createSection({
        restaurantId: input.restaurantId as Id<'restaurants'>,
        name: input.name,
        sortOrder: input.sortOrder,
      });
    },
  };
}

/**
 * Update a section (Convex).
 * Note: Does not show toast notifications - callers should handle UI feedback.
 */
export function useUpdateSectionConvex() {
  const updateSection = useMutation(api.sections.update);

  return {
    mutate: async (input: {
      id: string;
      name?: string;
      sortOrder?: number;
    }) => {
      return await updateSection({
        id: input.id as Id<'restaurant_sections'>,
        name: input.name,
        sortOrder: input.sortOrder,
      });
    },
    mutateAsync: async (input: {
      id: string;
      name?: string;
      sortOrder?: number;
    }) => {
      return await updateSection({
        id: input.id as Id<'restaurant_sections'>,
        name: input.name,
        sortOrder: input.sortOrder,
      });
    },
  };
}

/**
 * Delete a section (Convex).
 * Note: Does not show toast notifications - callers should handle UI feedback.
 */
export function useDeleteSectionConvex() {
  const deleteSection = useMutation(api.sections.deleteSection);

  return {
    mutate: async (input: { id: string }) => {
      try {
        return await deleteSection({
          id: input.id as Id<'restaurant_sections'>,
        });
      } catch (error) {
        console.error('Failed to delete section:', error);
        throw error;
      }
    },
    mutateAsync: async (input: { id: string }) => {
      try {
        return await deleteSection({
          id: input.id as Id<'restaurant_sections'>,
        });
      } catch (error) {
        console.error('Failed to delete section:', error);
        throw error;
      }
    },
  };
}

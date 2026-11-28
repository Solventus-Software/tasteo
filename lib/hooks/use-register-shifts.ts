import { getErrorMessage } from '@/lib/hooks/convex-mutation-helpers';
import { msg } from '@/lib/i18n/msg';
import { useMemo } from 'react';
import { toast } from 'sonner';
import { useQuery, useMutation } from 'convex/react';
import { useConvexAuth } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';

// =============================================================================
// QUERY HOOKS
// =============================================================================

/**
 * Get the currently open shift for a restaurant.
 */
export function useCurrentShift(restaurantId: string) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && restaurantId
        ? { restaurantId: restaurantId as Id<'restaurants'> }
        : 'skip',
    [isAuthenticated, restaurantId]
  );

  const data = useQuery(
    api.registerShifts.getCurrentShift,
    queryArgs
  );

  return {
    shift: data ?? null,
    isLoading: data === undefined && !!restaurantId,
  };
}

/**
 * Get real-time sales summary for a shift.
 */
export function useShiftSalesSummary(
  restaurantId: string,
  shiftId?: string
) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && restaurantId
        ? {
            restaurantId: restaurantId as Id<'restaurants'>,
            shiftId: shiftId as Id<'register_shifts'> | undefined,
          }
        : 'skip',
    [isAuthenticated, restaurantId, shiftId]
  );

  const data = useQuery(
    api.registerShifts.getShiftSalesSummary,
    queryArgs
  );

  return {
    summary: data ?? null,
    isLoading: data === undefined && !!restaurantId,
  };
}

/**
 * Get shift history for a restaurant.
 */
export function useShiftHistory(restaurantId: string, limit?: number) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && restaurantId
        ? {
            restaurantId: restaurantId as Id<'restaurants'>,
            limit,
          }
        : 'skip',
    [isAuthenticated, limit, restaurantId]
  );

  const data = useQuery(
    api.registerShifts.getShiftHistory,
    queryArgs
  );

  return {
    shifts: data ?? [],
    isLoading: data === undefined && !!restaurantId,
  };
}

/**
 * Get full detail of a shift including its reports.
 */
export function useShiftDetail(shiftId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && shiftId
        ? { shiftId: shiftId as Id<'register_shifts'> }
        : 'skip',
    [isAuthenticated, shiftId]
  );

  const data = useQuery(
    api.registerShifts.getShiftDetail,
    queryArgs
  );

  return {
    shift: data ?? null,
    isLoading: data === undefined && !!shiftId,
  };
}

/**
 * Get reports for a shift.
 */
export function useShiftReports(shiftId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && shiftId
        ? { shiftId: shiftId as Id<'register_shifts'> }
        : 'skip',
    [isAuthenticated, shiftId]
  );

  const data = useQuery(
    api.registerShifts.getReportsByShift,
    queryArgs
  );

  return {
    reports: data ?? [],
    isLoading: data === undefined && !!shiftId,
  };
}

/**
 * Get cash exits ("salidas") for a shift.
 */
export function useShiftCashExits(shiftId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && shiftId
        ? { shiftId: shiftId as Id<'register_shifts'> }
        : 'skip',
    [isAuthenticated, shiftId]
  );

  const data = useQuery(
    api.registerShifts.getCashExitsByShift,
    queryArgs
  );

  return {
    exits: data?.exits ?? [],
    totalAmount: data?.totalAmount ?? 0,
    isLoading: data === undefined && !!shiftId,
  };
}

/**
 * Get cash entries ("entradas") for a shift.
 */
export function useShiftCashEntries(shiftId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();
  const queryArgs = useMemo(
    () =>
      isAuthenticated && shiftId
        ? { shiftId: shiftId as Id<'register_shifts'> }
        : 'skip',
    [isAuthenticated, shiftId]
  );

  const data = useQuery(
    api.registerShifts.getCashEntriesByShift,
    queryArgs
  );

  return {
    entries: data?.entries ?? [],
    totalAmount: data?.totalAmount ?? 0,
    isLoading: data === undefined && !!shiftId,
  };
}

// =============================================================================
// MUTATION HOOKS
// =============================================================================

/**
 * Open a new register shift.
 */
export function useOpenShift() {
  const openShift = useMutation(api.registerShifts.openShift);

  return {
    mutate: async (input: { restaurantId: string; openingCash: number }) => {
      try {
        const result = await openShift({
          restaurantId: input.restaurantId as Id<'restaurants'>,
          openingCash: input.openingCash,
        });
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(message);
        throw error;
      }
    },
  };
}

/**
 * Generate an X report.
 */
export function useGenerateXReport() {
  const generateXReport = useMutation(api.registerShifts.generateXReport);

  return {
    mutate: async (input: { restaurantId: string; shiftId: string }) => {
      try {
        const result = await generateXReport({
          restaurantId: input.restaurantId as Id<'restaurants'>,
          shiftId: input.shiftId as Id<'register_shifts'>,
        });
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(message);
        throw error;
      }
    },
  };
}

/**
 * Close a shift (Z closing).
 */
export function useCloseShift() {
  const closeShift = useMutation(api.registerShifts.closeShift);

  return {
    mutate: async (input: {
      restaurantId: string;
      shiftId: string;
      cashDenominationBreakdown: {
        bill_500: number;
        bill_200: number;
        bill_100: number;
        bill_50: number;
        bill_20: number;
        bill_10: number;
        bill_5: number;
        coin_2: number;
        coin_1: number;
        coin_050: number;
        coin_020: number;
        coin_010: number;
        coin_005: number;
        coin_002: number;
        coin_001: number;
      };
      countedCardTotal: number;
      notes?: string;
      /** Close despite open tables or unpaid orders; the reason goes on the Z report. */
      force?: { reason: string };
    }) => {
      try {
        const result = await closeShift({
          restaurantId: input.restaurantId as Id<'restaurants'>,
          shiftId: input.shiftId as Id<'register_shifts'>,
          cashDenominationBreakdown: input.cashDenominationBreakdown,
          countedCardTotal: input.countedCardTotal,
          notes: input.notes,
          force: input.force,
        });
        return result;
      } catch (error) {
        // Open tables or unpaid orders: the dialog explains and offers to close anyway.
        if ((error as { data?: { code?: string } } | null)?.data?.code !== 'SHIFT_HAS_OPEN_WORK') {
          toast.error(getErrorMessage(error));
        }
        throw error;
      }
    },
  };
}

/**
 * Create a cash entry ("entrada") in the current shift.
 */
export function useCreateCashEntry() {
  const createCashEntry = useMutation(api.registerShifts.createCashEntry);

  return {
    mutate: async (input: {
      restaurantId: string;
      shiftId: string;
      amount: number;
      description: string;
      notes?: string;
    }) => {
      try {
        const result = await createCashEntry({
          restaurantId: input.restaurantId as Id<'restaurants'>,
          shiftId: input.shiftId as Id<'register_shifts'>,
          amount: input.amount,
          description: input.description,
          notes: input.notes,
        });
        toast.success(msg("Entrada registrada correctamente"));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(message);
        throw error;
      }
    },
    mutateAsync: async (input: {
      restaurantId: string;
      shiftId: string;
      amount: number;
      description: string;
      notes?: string;
    }) => {
      const result = await createCashEntry({
        restaurantId: input.restaurantId as Id<'restaurants'>,
        shiftId: input.shiftId as Id<'register_shifts'>,
        amount: input.amount,
        description: input.description,
        notes: input.notes,
      });
      toast.success(msg("Entrada registrada correctamente"));
      return result;
    },
  };
}

/**
 * Create a cash exit ("salida") in the current shift.
 */
export function useCreateCashExit() {
  const createCashExit = useMutation(api.registerShifts.createCashExit);

  return {
    mutate: async (input: {
      restaurantId: string;
      shiftId: string;
      amount: number;
      description: string;
      notes?: string;
    }) => {
      try {
        const result = await createCashExit({
          restaurantId: input.restaurantId as Id<'restaurants'>,
          shiftId: input.shiftId as Id<'register_shifts'>,
          amount: input.amount,
          description: input.description,
          notes: input.notes,
        });
        toast.success(msg("Salida registrada correctamente"));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(message);
        throw error;
      }
    },
    mutateAsync: async (input: {
      restaurantId: string;
      shiftId: string;
      amount: number;
      description: string;
      notes?: string;
    }) => {
      const result = await createCashExit({
        restaurantId: input.restaurantId as Id<'restaurants'>,
        shiftId: input.shiftId as Id<'register_shifts'>,
        amount: input.amount,
        description: input.description,
        notes: input.notes,
      });
      toast.success(msg("Salida registrada correctamente"));
      return result;
    },
  };
}

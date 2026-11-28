'use client';

import { useEffect, useRef } from 'react';
import { useConvexAuth, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { toConvexId } from '@/lib/utils/convex-id';
import { useServices } from '@/lib/hooks/use-services';

const platformTechnicalApi = api.platformTechnical;
type RestaurantId = Id<'restaurants'>;

interface QueryCompletionTelemetryOptions {
  queryKey: string;
  isLoading: boolean;
  restaurantId?: string;
  enabled?: boolean;
}

export function useQueryCompletionTelemetry(options: QueryCompletionTelemetryOptions) {
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const ingestTiming = useMutation(platformTechnicalApi.ingestClientQueryTiming);
  const startRef = useRef<number | null>(null);
  const { telemetry } = useServices();

  useEffect(() => {
    if (authLoading || !isAuthenticated || !telemetry) {
      startRef.current = null;
      return;
    }

    if (options.enabled === false) {
      startRef.current = null;
      return;
    }

    if (options.isLoading) {
      if (startRef.current === null) {
        startRef.current = Date.now();
      }
      return;
    }

    if (startRef.current === null) {
      return;
    }

    const durationMs = Math.max(0, Date.now() - startRef.current);
    startRef.current = null;
    const restaurantId = toConvexId<'restaurants'>(options.restaurantId) as RestaurantId | undefined;

    void ingestTiming({
      queryKey: options.queryKey,
      durationMs,
      restaurantId,
    }).catch(() => undefined);
  }, [
    authLoading,
    ingestTiming,
    isAuthenticated,
    options.enabled,
    options.isLoading,
    options.queryKey,
    options.restaurantId,
    telemetry,
  ]);
}

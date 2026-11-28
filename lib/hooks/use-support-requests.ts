'use client';

import { useMutation, useQuery } from 'convex/react';
import { Id } from '@/convex/_generated/dataModel';
import { api } from '@/convex/_generated/api';
import { FunctionReturnType } from 'convex/server';

type SupportRequestStatus = 'open' | 'triaged' | 'planned' | 'in_progress' | 'resolved' | 'closed';
type SupportRequestCategory = 'bug' | 'question' | 'feature';

const supportRequestsApi = api.supportRequests;
export type SupportRequestListItem = NonNullable<
  FunctionReturnType<typeof supportRequestsApi.listRequests>
>[number];
export type SupportRequestDetail = NonNullable<
  FunctionReturnType<typeof supportRequestsApi.getRequestDetail>
>;
export type SupportRequestEvent = SupportRequestDetail['events'][number];

export function useSupportRequests(args: {
  restaurantId?: string;
  status?: 'all' | SupportRequestStatus;
  category?: 'all' | SupportRequestCategory;
  search?: string;
  limit?: number;
  enabled?: boolean;
}) {
  const data = useQuery(
    supportRequestsApi.listRequests,
    args.enabled === false || !args.restaurantId
      ? 'skip'
      : {
          restaurantId: args.restaurantId as Id<'restaurants'>,
          status: args.status,
          category: args.category,
          search: args.search || undefined,
          limit: args.limit,
        }
  );

  return {
    items: data ?? [],
    isLoading: data === undefined && !!args.restaurantId && args.enabled !== false,
  };
}

export function useSupportRequestDetail(args: {
  restaurantId?: string;
  requestId?: string;
  enabled?: boolean;
}) {
  const data = useQuery(
    supportRequestsApi.getRequestDetail,
    args.enabled === false || !args.restaurantId || !args.requestId
      ? 'skip'
      : {
          restaurantId: args.restaurantId as Id<'restaurants'>,
          requestId: args.requestId as Id<'restaurant_support_requests'>,
        }
  );

  return {
    data,
    isLoading:
      data === undefined &&
      !!args.restaurantId &&
      !!args.requestId &&
      args.enabled !== false,
  };
}

export function useSupportRequestMutations() {
  return {
    createRequest: useMutation(supportRequestsApi.createRequest),
    addRequestComment: useMutation(supportRequestsApi.addRequestComment),
  };
}

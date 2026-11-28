'use client';

import { useCallback } from 'react';
import { useAction, useConvex, useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { toConvexId } from '@/lib/utils/convex-id';

export type AdminRestaurantStatusFilter = 'all' | 'active' | 'suspended' | 'archived';
export type AdminSubscriptionStatusFilter =
  | 'all'
  | 'none'
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'canceled'
  | 'unpaid'
  | 'incomplete'
  | 'incomplete_expired'
  | 'paused';

export type AdminUserRoleFilter = 'all' | 'platform_admin' | 'member';
export type AdminMembershipFilter = 'all' | 'with_memberships' | 'without_memberships';
export type AdminUserActiveFilter = 'all' | 'active' | 'inactive';
export type AdminFinancialGroupBy = 'day' | 'week' | 'month';
export type AdminSupportStatus = 'open' | 'triaged' | 'planned' | 'in_progress' | 'resolved' | 'closed';
export type AdminSupportPriority = 'low' | 'normal' | 'high' | 'urgent';
export type AdminOrderType = 'dine_in' | 'takeaway' | 'delivery';
export type AdminOrderStatus =
  | 'pending'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'delivered'
  | 'cancelled'
  | 'completed';
export type AdminPaymentStatus = 'pending' | 'paid' | 'refunded' | 'cancelled';
const platformAdminApi = api.platformAdmin;
const platformTechnicalApi = api.platformTechnical;

export function usePlatformAdminAccess() {
  const access = useQuery(api.platformAdmin.getAccess, {});

  return {
    access,
    hasAccess: access?.hasAccess ?? false,
    isLoading: access === undefined,
  };
}

export function usePlatformDashboardMetrics(enabled: boolean = true) {
  const metrics = useQuery(api.platformAdmin.getDashboardMetrics, enabled ? {} : 'skip');

  return {
    metrics,
    isLoading: metrics === undefined && enabled,
  };
}

export function usePlatformOwnerAnalytics(args: {
  from?: number;
  to?: number;
  enabled?: boolean;
}) {
  const data = useQuery(
    platformAdminApi.getPlatformOwnerAnalytics,
    args.enabled === false
      ? 'skip'
      : {
          from: args.from,
          to: args.to,
        }
  );

  return {
    data,
    isLoading: data === undefined && args.enabled !== false,
  };
}

export function usePlatformRestaurantOptions(args?: {
  includeArchived?: boolean;
  enabled?: boolean;
}) {
  const data = useQuery(
    api.platformAdmin.listRestaurantOptions,
    args?.enabled === false
      ? 'skip'
      : {
          includeArchived: args?.includeArchived,
        }
  );

  return {
    options: data ?? [],
    isLoading: data === undefined && args?.enabled !== false,
  };
}

export function usePlatformFinancialDashboard(args: {
  from?: number;
  to?: number;
  restaurantId?: string;
  groupBy?: AdminFinancialGroupBy;
  enabled?: boolean;
}) {
  const restaurantId = toConvexId<'restaurants'>(args.restaurantId);

  const data = useQuery(
    api.platformAdmin.getFinancialDashboard,
    args.enabled === false
      ? 'skip'
      : {
          from: args.from,
          to: args.to,
          restaurantId,
          groupBy: args.groupBy,
        }
  );

  return {
    data,
    summary: data?.summary ?? null,
    timeline: data?.timeline ?? [],
    restaurantBreakdown: data?.restaurantBreakdown ?? [],
    isLoading: data === undefined && args.enabled !== false,
  };
}

export function usePlatformTechnicalDashboard(args: {
  from?: number;
  to?: number;
  restaurantId?: string;
  enabled?: boolean;
}) {
  const restaurantId = toConvexId<'restaurants'>(args.restaurantId);

  const data = useQuery(
    platformTechnicalApi.getTechnicalDashboard,
    args.enabled === false
      ? 'skip'
      : {
          from: args.from,
          to: args.to,
          restaurantId,
        }
  );

  return {
    data,
    isLoading: data === undefined && args.enabled !== false,
  };
}

export function usePlatformCostDashboard(args: {
  from?: number;
  to?: number;
  enabled?: boolean;
}) {
  const data = useQuery(
    platformTechnicalApi.getPlatformCostDashboard,
    args.enabled === false
      ? 'skip'
      : {
          from: args.from,
          to: args.to,
        }
  );

  return {
    data,
    isLoading: data === undefined && args.enabled !== false,
  };
}

export function usePlatformRestaurants(args: {
  search?: string;
  status?: AdminRestaurantStatusFilter;
  subscriptionStatus?: AdminSubscriptionStatusFilter;
  createdFrom?: number;
  createdTo?: number;
  limit?: number;
  cursor?: string;
  enabled?: boolean;
}) {
  const data = useQuery(
    api.platformAdmin.listRestaurants,
    args.enabled === false
      ? 'skip'
      : {
          search: args.search || undefined,
          status: args.status,
          subscriptionStatus: args.subscriptionStatus,
          createdFrom: args.createdFrom,
          createdTo: args.createdTo,
          limit: args.limit,
          cursor: args.cursor,
        }
  );

  return {
    data,
    items: data?.items ?? [],
    totalCount: data?.totalCount ?? 0,
    nextCursor: data?.nextCursor ?? null,
    isLoading: data === undefined && args.enabled !== false,
  };
}

export function usePlatformRestaurantDetail(restaurantId: string | undefined, enabled: boolean = true) {
  const data = useQuery(
    api.platformAdmin.getRestaurantDetail,
    enabled && restaurantId ? { restaurantId } : 'skip'
  );

  return {
    data,
    isLoading: data === undefined && !!restaurantId && enabled,
    isNotFound: data === null && !!restaurantId && enabled,
  };
}

export function usePlatformRestaurantOrders(args: {
  restaurantId?: string;
  limit?: number;
  enabled?: boolean;
}) {
  const restaurantId = toConvexId<'restaurants'>(args.restaurantId);

  const data = useQuery(
    api.platformAdmin.listRestaurantOrders,
    args.enabled === false || !restaurantId
      ? 'skip'
      : {
          restaurantId,
          limit: args.limit,
        }
  );

  return {
    items: data ?? [],
    isLoading: data === undefined && args.enabled !== false && !!restaurantId,
  };
}

export function usePlatformUsers(args: {
  search?: string;
  platformRole?: AdminUserRoleFilter;
  membership?: AdminMembershipFilter;
  isActive?: AdminUserActiveFilter;
  limit?: number;
  cursor?: string;
  enabled?: boolean;
}) {
  const data = useQuery(
    api.platformAdmin.listUsers,
    args.enabled === false
      ? 'skip'
      : {
          search: args.search || undefined,
          platformRole: args.platformRole,
          membership: args.membership,
          isActive: args.isActive,
          limit: args.limit,
          cursor: args.cursor,
        }
  );

  return {
    data,
    items: data?.items ?? [],
    totalCount: data?.totalCount ?? 0,
    nextCursor: data?.nextCursor ?? null,
    isLoading: data === undefined && args.enabled !== false,
  };
}

export function usePlatformUserDetail(userId: string | undefined, enabled: boolean = true) {
  const normalizedUserId = toConvexId<'users'>(userId);

  const data = useQuery(
    api.platformAdmin.getUserDetail,
    enabled && normalizedUserId ? { userId: normalizedUserId } : 'skip'
  );

  return {
    data,
    isLoading: data === undefined && !!normalizedUserId && enabled,
    isNotFound: data === null && !!normalizedUserId && enabled,
    hasInvalidId: !!userId && !normalizedUserId,
  };
}

export function usePlatformAdmins(enabled: boolean = true) {
  const admins = useQuery(api.platformAdmin.listAdmins, enabled ? {} : 'skip');

  return {
    admins: admins ?? [],
    isLoading: admins === undefined && enabled,
  };
}

export function usePlatformClientOwnerInvites(args: {
  search?: string;
  status?: 'all' | 'pending' | 'accepted' | 'expired' | 'cancelled';
  limit?: number;
  cursor?: string;
  enabled?: boolean;
}) {
  const data = useQuery(
    api.platformAdmin.listClientOwnerInvites,
    args.enabled === false
      ? 'skip'
      : {
          search: args.search || undefined,
          status: args.status,
          limit: args.limit,
          cursor: args.cursor,
        }
  );

  return {
    data,
    items: data?.items ?? [],
    totalCount: data?.totalCount ?? 0,
    nextCursor: data?.nextCursor ?? null,
    isLoading: data === undefined && args.enabled !== false,
  };
}

export function usePlatformSupportRequests(args: {
  search?: string;
  status?: 'all' | AdminSupportStatus;
  category?: 'all' | 'bug' | 'question' | 'feature';
  restaurantId?: string;
  createdFrom?: number;
  createdTo?: number;
  limit?: number;
  cursor?: string;
  enabled?: boolean;
}) {
  const restaurantId = toConvexId<'restaurants'>(args.restaurantId);

  const data = useQuery(
    platformAdminApi.listSupportRequests,
    args.enabled === false
      ? 'skip'
      : {
          search: args.search || undefined,
          status: args.status,
          category: args.category,
          restaurantId,
          createdFrom: args.createdFrom,
          createdTo: args.createdTo,
          limit: args.limit,
          cursor: args.cursor,
        }
  );

  return {
    data,
    items: data?.items ?? [],
    totalCount: data?.totalCount ?? 0,
    nextCursor: data?.nextCursor ?? null,
    isLoading: data === undefined && args.enabled !== false,
  };
}

export function usePlatformSupportRequestDetail(requestId: string | undefined, enabled: boolean = true) {
  const normalizedRequestId = toConvexId<'restaurant_support_requests'>(requestId);

  const data = useQuery(
    platformAdminApi.getSupportRequestDetail,
    enabled && normalizedRequestId ? { requestId: normalizedRequestId } : 'skip'
  );

  return {
    data,
    isLoading: data === undefined && !!normalizedRequestId && enabled,
  };
}

export function usePlatformAdminMutations() {
  return {
    setUserPlatformRole: useMutation(api.platformAdmin.setUserPlatformRole),
    suspendRestaurant: useMutation(api.platformAdmin.suspendRestaurant),
    reactivateRestaurant: useMutation(api.platformAdmin.reactivateRestaurant),
    archiveRestaurant: useMutation(api.platformAdmin.archiveRestaurant),
    unarchiveRestaurant: useMutation(api.platformAdmin.unarchiveRestaurant),
    hardDeleteRestaurantGuarded: useMutation(api.platformAdmin.hardDeleteRestaurantGuarded),
    updateRestaurantOrderData: useMutation(api.platformAdmin.updateRestaurantOrderData),
    transferRestaurantOwnership: useMutation(api.platformAdmin.transferRestaurantOwnership),
    setRestaurantDbTransactionLogging: useMutation(
      api.platformAdmin.setRestaurantDbTransactionLogging
    ),
    hardDeleteUserGuarded: useMutation(api.platformAdmin.hardDeleteUserGuarded),
    createClientOwnerInvite: useMutation(api.platformAdmin.createClientOwnerInvite),
    resendClientOwnerInvite: useMutation(api.platformAdmin.resendClientOwnerInvite),
    getClientOwnerInviteLink: useMutation(api.platformAdmin.getClientOwnerInviteLink),
    cancelClientOwnerInvite: useMutation(api.platformAdmin.cancelClientOwnerInvite),
    updateSupportRequestStatus: useMutation(platformAdminApi.updateSupportRequestStatus),
    updateSupportRequestPriority: useMutation(platformAdminApi.updateSupportRequestPriority),
    addSupportRequestAdminReply: useMutation(platformAdminApi.addSupportRequestAdminReply),
    cleanupTelemetryData: useMutation(platformTechnicalApi.cleanupTelemetryData),
  };
}

export function usePlatformAdminActions() {
  return {
    createRestaurantPortalSession: useAction(api.platformAdmin.createRestaurantPortalSession),
    updateRestaurantSubscriptionPlan: useAction(api.platformAdmin.updateRestaurantSubscriptionPlan),
    refreshRestaurantInvoiceUrls: useAction(api.platformAdmin.refreshRestaurantInvoiceUrls),
    syncPlansFromStripeAdmin: useAction(api.platformAdmin.syncPlansFromStripeAdmin),
    cancelRestaurantSubscription: useAction(api.platformAdmin.cancelRestaurantSubscription),
    resumeRestaurantSubscription: useAction(api.platformAdmin.resumeRestaurantSubscription),
    getStripeAccountCostSnapshot: useAction(platformAdminApi.getStripeAccountCostSnapshot),
    refreshProviderCostSnapshots: useAction(platformTechnicalApi.refreshProviderCostSnapshots),
  };
}

export function usePlatformAdminExports() {
  const convex = useConvex();

  const exportRestaurants = useCallback(
    async (args: {
      search?: string;
      status?: AdminRestaurantStatusFilter;
      subscriptionStatus?: AdminSubscriptionStatusFilter;
      createdFrom?: number;
      createdTo?: number;
    }) => {
      return convex.query(api.platformAdmin.exportRestaurantsDataset, {
        search: args.search || undefined,
        status: args.status,
        subscriptionStatus: args.subscriptionStatus,
        createdFrom: args.createdFrom,
        createdTo: args.createdTo,
      });
    },
    [convex]
  );

  const exportUsers = useCallback(
    async (args: {
      search?: string;
      platformRole?: AdminUserRoleFilter;
      membership?: AdminMembershipFilter;
      isActive?: AdminUserActiveFilter;
    }) => {
      return convex.query(api.platformAdmin.exportUsersDataset, {
        search: args.search || undefined,
        platformRole: args.platformRole,
        membership: args.membership,
        isActive: args.isActive,
      });
    },
    [convex]
  );

  return {
    exportRestaurants,
    exportUsers,
  };
}

export function buildCsv(rows: Record<string, string>[]) {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const escapeCell = (value: string) => {
    const normalized = value ?? '';
    if (/[",\n]/.test(normalized)) {
      return `"${normalized.replace(/"/g, '""')}"`;
    }
    return normalized;
  };

  const lines = [
    headers.join(','),
    ...rows.map((row) => headers.map((header) => escapeCell(String(row[header] ?? ''))).join(',')),
  ];

  return lines.join('\n');
}

export function downloadCsv(content: string, fileName: string) {
  const blob = new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

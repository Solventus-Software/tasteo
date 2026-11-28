/* eslint-disable @typescript-eslint/no-explicit-any */

import {
  getAccess as getAccessQuery,
  getDashboardMetrics as getDashboardMetricsQuery,
  getPlatformOwnerAnalytics as getPlatformOwnerAnalyticsQuery,
  listRestaurantOptions as listRestaurantOptionsQuery,
  getFinancialDashboard as getFinancialDashboardQuery,
  listRestaurants as listRestaurantsQuery,
  listUsers as listUsersQuery,
  listAdmins as listAdminsQuery,
  listClientOwnerInvites as listClientOwnerInvitesQuery,
} from "./lib/platformAdminQueryHandlers";
import {
  listSupportRequests as listSupportRequestsQuery,
  getSupportRequestDetail as getSupportRequestDetailQuery,
} from "./lib/platformAdminSupportQueryHandlers";
import {
  updateSupportRequestStatus as updateSupportRequestStatusMutation,
  updateSupportRequestPriority as updateSupportRequestPriorityMutation,
  addSupportRequestAdminReply as addSupportRequestAdminReplyMutation,
  getRestaurantDetail as getRestaurantDetailQuery,
  listRestaurantOrders as listRestaurantOrdersQuery,
  getUserDetail as getUserDetailQuery,
  exportRestaurantsDataset as exportRestaurantsDatasetQuery,
  exportUsersDataset as exportUsersDatasetQuery,
  setUserPlatformRole as setUserPlatformRoleMutation,
  updateRestaurantOrderData as updateRestaurantOrderDataMutation,
  suspendRestaurant as suspendRestaurantMutation,
  reactivateRestaurant as reactivateRestaurantMutation,
  setRestaurantDbTransactionLogging as setRestaurantDbTransactionLoggingMutation,
  archiveRestaurant as archiveRestaurantMutation,
  unarchiveRestaurant as unarchiveRestaurantMutation,
} from "./lib/platformAdminModerationMutationHandlers";
import {
  transferRestaurantOwnership as transferRestaurantOwnershipMutation,
  hardDeleteRestaurantGuarded as hardDeleteRestaurantGuardedMutation,
  hardDeleteUserGuarded as hardDeleteUserGuardedMutation,
  createClientOwnerInvite as createClientOwnerInviteMutation,
  resendClientOwnerInvite as resendClientOwnerInviteMutation,
  getClientOwnerInviteLink as getClientOwnerInviteLinkMutation,
  cancelClientOwnerInvite as cancelClientOwnerInviteMutation,
  createClientInvitationExchangeToken as createClientInvitationExchangeTokenMutation,
  getClientInviteByExchangeToken as getClientInviteByExchangeTokenQuery,
  acceptClientInviteWithExchangeToken as acceptClientInviteWithExchangeTokenMutation,
} from "./lib/platformAdminLifecycleMutationHandlers";
import {
  getStripeAccountCostSnapshot as getStripeAccountCostSnapshotAction,
  createRestaurantPortalSession as createRestaurantPortalSessionAction,
  updateRestaurantSubscriptionPlan as updateRestaurantSubscriptionPlanAction,
  refreshRestaurantInvoiceUrls as refreshRestaurantInvoiceUrlsAction,
  syncPlansFromStripeAdmin as syncPlansFromStripeAdminAction,
  cancelRestaurantSubscription as cancelRestaurantSubscriptionAction,
  resumeRestaurantSubscription as resumeRestaurantSubscriptionAction,
} from "./lib/platformAdminActionHandlers";
import {
  getClientInviteByToken as getClientInviteByTokenQuery,
  recordAuditLogInternal as recordAuditLogInternalMutation,
  getCurrentUserForAction as getCurrentUserForActionQuery,
} from "./lib/platformAdminInternalHandlers";

export const getAccess = getAccessQuery;
export const getDashboardMetrics = getDashboardMetricsQuery;
export const getPlatformOwnerAnalytics = getPlatformOwnerAnalyticsQuery;
export const listRestaurantOptions = listRestaurantOptionsQuery;
export const getFinancialDashboard = getFinancialDashboardQuery;
export const listRestaurants = listRestaurantsQuery;
export const listUsers = listUsersQuery;
export const listAdmins = listAdminsQuery;
export const listClientOwnerInvites = listClientOwnerInvitesQuery;
export const listSupportRequests = listSupportRequestsQuery;
export const getSupportRequestDetail = getSupportRequestDetailQuery;
export const getRestaurantDetail = getRestaurantDetailQuery;
export const listRestaurantOrders = listRestaurantOrdersQuery;
export const getUserDetail = getUserDetailQuery;
export const exportRestaurantsDataset = exportRestaurantsDatasetQuery;
export const exportUsersDataset = exportUsersDatasetQuery;

export const updateSupportRequestStatus = updateSupportRequestStatusMutation;
export const updateSupportRequestPriority = updateSupportRequestPriorityMutation;
export const addSupportRequestAdminReply = addSupportRequestAdminReplyMutation;
export const setUserPlatformRole = setUserPlatformRoleMutation;
export const updateRestaurantOrderData = updateRestaurantOrderDataMutation;
export const suspendRestaurant = suspendRestaurantMutation;
export const reactivateRestaurant = reactivateRestaurantMutation;
export const setRestaurantDbTransactionLogging =
  setRestaurantDbTransactionLoggingMutation;
export const archiveRestaurant = archiveRestaurantMutation;
export const unarchiveRestaurant = unarchiveRestaurantMutation;

export const transferRestaurantOwnership = transferRestaurantOwnershipMutation;
export const hardDeleteRestaurantGuarded = hardDeleteRestaurantGuardedMutation;
export const hardDeleteUserGuarded = hardDeleteUserGuardedMutation;
export const createClientOwnerInvite = createClientOwnerInviteMutation;
export const resendClientOwnerInvite = resendClientOwnerInviteMutation;
export const getClientOwnerInviteLink = getClientOwnerInviteLinkMutation;
export const cancelClientOwnerInvite = cancelClientOwnerInviteMutation;
export const createClientInvitationExchangeToken = createClientInvitationExchangeTokenMutation;
export const getClientInviteByExchangeToken = getClientInviteByExchangeTokenQuery;
export const acceptClientInviteWithExchangeToken = acceptClientInviteWithExchangeTokenMutation;

export const getStripeAccountCostSnapshot = getStripeAccountCostSnapshotAction;
export const createRestaurantPortalSession = createRestaurantPortalSessionAction;
export const updateRestaurantSubscriptionPlan = updateRestaurantSubscriptionPlanAction;
export const refreshRestaurantInvoiceUrls = refreshRestaurantInvoiceUrlsAction;
export const syncPlansFromStripeAdmin = syncPlansFromStripeAdminAction;
export const cancelRestaurantSubscription = cancelRestaurantSubscriptionAction;
export const resumeRestaurantSubscription = resumeRestaurantSubscriptionAction;

export const getClientInviteByToken = getClientInviteByTokenQuery;
export const recordAuditLogInternal = recordAuditLogInternalMutation;
export const getCurrentUserForAction = getCurrentUserForActionQuery;

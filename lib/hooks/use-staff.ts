/**
 * Staff Hooks
 *
 * This file provides hooks for staff management operations using Convex.
 * Staff data uses Convex Doc types directly - _id is the primary identifier.
 */

import { useCallback } from 'react';
import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { useRestaurantStore } from '@/lib/store/restaurant-store';
import { StaffRole, AddStaffMemberFormData } from '@/components/staff';

// =============================================================================
// Types
// =============================================================================

/** Permissions type matching Convex staffPermissionsValidator */
export type StaffPermissions = {
  dashboard: boolean;
  register: boolean;
  menu: boolean;
  orders: boolean;
  tables: boolean;
  analytics: boolean;
  staff: boolean;
  settings: boolean;
};

export interface StaffFilters {
  search?: string;
  role?: StaffRole | 'all';
  status?: 'active' | 'inactive' | 'all';
}

export interface InvitationFilters {
  status?: 'pending' | 'accepted' | 'expired' | 'cancelled' | 'all';
}

/**
 * Combined hook for staff page data (staff + statistics).
 * Convex handles batching automatically.
 * Returns StaffMemberWithRelations[] directly - uses _id as identifier.
 */
export function useStaffPageData(filters?: StaffFilters) {
  const { selectedRestaurant } = useRestaurantStore();
  const restaurantId = selectedRestaurant?._id;

  const staffMembers = useQuery(
    api.staff.getStaffMembers,
    restaurantId
      ? {
          restaurantId,
          search: filters?.search || undefined,
          role: filters?.role !== 'all' ? filters?.role : undefined,
          status: filters?.status !== 'all' ? filters?.status : undefined,
        }
      : 'skip'
  );

  const statistics = useQuery(
    api.staff.getStaffStatistics,
    restaurantId ? { restaurantId } : 'skip'
  );

  const isLoadingStaff = staffMembers === undefined && !!restaurantId;
  const isLoadingStats = statistics === undefined && !!restaurantId;

  return {
    staffMembers: staffMembers ?? [],
    statistics,
    isLoading: isLoadingStaff || isLoadingStats,
    isLoadingStaff,
    isLoadingStats,
    // Legacy aliases for backward compatibility
    staffLoading: isLoadingStaff,
    statsLoading: isLoadingStats,
    // Convex doesn't have error state like React Query - errors are thrown
    // and caught by error boundaries. We return null for API compatibility.
    error: null as Error | null,
    staffError: null as Error | null,
    statsError: null as Error | null,
    refetch: () => {}, // Convex auto-refetches
    refetchStaff: () => {},
    refetchStats: () => {},
    restaurantId: selectedRestaurant?._id,
    selectedRestaurant,
  };
}

// =============================================================================
// Convex Hooks - Staff Mutations
// =============================================================================

/**
 * Add a new staff member by email.
 */
export function useAddStaffMember() {
  const { selectedRestaurant } = useRestaurantStore();
  const addMutation = useMutation(api.staff.addStaffMember);

  const addStaffMember = useCallback(
    async (data: AddStaffMemberFormData) => {
      const restaurantId = selectedRestaurant?._id;
      if (!restaurantId) {
        throw new Error('No restaurant selected');
      }

      return addMutation({
        restaurantId,
        email: data.email,
        role: data.role,
        permissions: data.permissions as StaffPermissions,
      });
    },
    [addMutation, selectedRestaurant?._id]
  );

  return {
    addStaffMember,
    isLoading: false, // Convex doesn't expose pending state the same way
  };
}

/**
 * Update a staff member's role, permissions, or status.
 */
export function useUpdateStaffMember() {
  const { selectedRestaurant } = useRestaurantStore();
  const updateMutation = useMutation(api.staff.updateStaffMember);

  const updateStaffMember = useCallback(
    async (
      id: string,
      data: {
        role?: StaffRole;
        permissions?: StaffPermissions;
        is_active?: boolean;
      }
    ) => {
      const restaurantId = selectedRestaurant?._id;

      if (!restaurantId || !id) {
        throw new Error('No restaurant selected or invalid staff ID');
      }

      return updateMutation({
        restaurantId,
        staffId: id as Id<'restaurant_staff'>,
        role: data.role,
        permissions: data.permissions,
        is_active: data.is_active,
      });
    },
    [updateMutation, selectedRestaurant?._id]
  );

  return {
    updateStaffMember,
    isLoading: false,
  };
}

/**
 * Remove a staff member from a restaurant.
 */
export function useRemoveStaffMember() {
  const { selectedRestaurant } = useRestaurantStore();
  const removeMutation = useMutation(api.staff.removeStaffMember);

  const removeStaffMember = useCallback(
    async (id: string) => {
      const restaurantId = selectedRestaurant?._id;

      if (!restaurantId || !id) {
        throw new Error('No restaurant selected or invalid staff ID');
      }

      return removeMutation({
        restaurantId,
        staffId: id as Id<'restaurant_staff'>,
      });
    },
    [removeMutation, selectedRestaurant?._id]
  );

  return {
    removeStaffMember,
    isLoading: false,
  };
}

// =============================================================================
// Convex Hooks - Invitation Queries
// =============================================================================

/**
 * Get all invitations for the selected restaurant.
 * Returns InvitationWithRelations[] directly - uses _id as identifier.
 */
export function useInvitations(filters?: InvitationFilters) {
  const { selectedRestaurant } = useRestaurantStore();
  const restaurantId = selectedRestaurant?._id;

  const invitations = useQuery(
    api.staff.getInvitations,
    restaurantId
      ? {
          restaurantId,
          status: filters?.status !== 'all' ? filters?.status : undefined,
        }
      : 'skip'
  );

  return {
    invitations: invitations ?? [],
    isLoading: invitations === undefined && !!restaurantId,
    refetch: () => {},
  };
}

/**
 * Exchange a raw invitation token for a short-lived one-time token.
 */
export function useCreateInvitationExchangeToken() {
  const exchangeMutation = useMutation(api.staff.createInvitationExchangeToken);

  const createExchangeToken = useCallback(
    async (token: string) => {
      return exchangeMutation({ token });
    },
    [exchangeMutation]
  );

  return {
    createExchangeToken,
    isLoading: false,
  };
}

/**
 * Get invitation details using a short-lived exchange token.
 */
export function useInvitationByExchangeToken(exchangeToken: string | undefined) {
  const result = useQuery(
    api.staff.getInvitationByExchangeToken,
    exchangeToken ? { exchangeToken } : 'skip'
  );

  return {
    invitation: result ?? null,
    isLoading: result === undefined && !!exchangeToken,
  };
}

// =============================================================================
// Convex Hooks - Invitation Mutations
// =============================================================================

/**
 * Create a new staff invitation and send email.
 */
export function useCreateInvitation() {
  const { selectedRestaurant } = useRestaurantStore();
  const createMutation = useMutation(api.staff.createInvitation);

  const createInvitation = useCallback(
    async (data: {
      email: string;
      role: StaffRole;
      permissions: Record<string, boolean>;
    }) => {
      const restaurantId = selectedRestaurant?._id;
      if (!restaurantId) {
        throw new Error('No restaurant selected');
      }

      // Create invitation in Convex
      const invitation = await createMutation({
        restaurantId,
        email: data.email,
        role: data.role,
        permissions: data.permissions as {
          dashboard: boolean;
          register: boolean;
          menu: boolean;
          orders: boolean;
          tables: boolean;
          analytics: boolean;
          staff: boolean;
          settings: boolean;
        },
      });

      // The email is sent server-side by the StaffInvited policy.
      return invitation;
    },
    [createMutation, selectedRestaurant?._id]
  );

  return {
    createInvitation,
    isLoading: false,
  };
}

/**
 * Resend an invitation with a new token.
 */
export function useResendInvitation() {
  const { selectedRestaurant } = useRestaurantStore();
  const resendMutation = useMutation(api.staff.resendInvitation);

  const resendInvitation = useCallback(
    async (invitationId: string) => {
      const restaurantId = selectedRestaurant?._id;

      if (!restaurantId || !invitationId) {
        throw new Error('No restaurant selected or invalid invitation ID');
      }

      // Resend invitation in Convex (generates new token)
      const result = await resendMutation({
        restaurantId,
        invitationId: invitationId as Id<'staff_invitations'>,
      });

      // The email is sent server-side by the StaffInvitationResent policy.
      return result;
    },
    [resendMutation, selectedRestaurant?._id]
  );

  return {
    resendInvitation,
    isLoading: false,
  };
}

/** Link of a pending invitation, to share without email. */
export function useInvitationLink() {
  const { selectedRestaurant } = useRestaurantStore();
  const linkMutation = useMutation(api.staff.getInvitationLink);

  return useCallback(
    async (invitationId: string) => {
      const restaurantId = selectedRestaurant?._id;
      if (!restaurantId) throw new Error('No restaurant selected');
      const { url } = await linkMutation({
        restaurantId,
        invitationId: invitationId as Id<'staff_invitations'>,
      });
      return url;
    },
    [linkMutation, selectedRestaurant?._id]
  );
}

/**
 * Cancel a pending invitation.
 */
export function useCancelInvitation() {
  const { selectedRestaurant } = useRestaurantStore();
  const cancelMutation = useMutation(api.staff.cancelInvitation);

  const cancelInvitation = useCallback(
    async (invitationId: string) => {
      const restaurantId = selectedRestaurant?._id;

      if (!restaurantId || !invitationId) {
        throw new Error('No restaurant selected or invalid invitation ID');
      }

      return cancelMutation({
        restaurantId,
        invitationId: invitationId as Id<'staff_invitations'>,
      });
    },
    [cancelMutation, selectedRestaurant?._id]
  );

  return {
    cancelInvitation,
    isLoading: false,
  };
}

/**
 * Revoke an accepted invitation (removes staff member and cancels invitation).
 */
export function useRevokeInvitation() {
  const { selectedRestaurant } = useRestaurantStore();
  const revokeMutation = useMutation(api.staff.revokeInvitation);

  const revokeInvitation = useCallback(
    async (invitationId: string) => {
      const restaurantId = selectedRestaurant?._id;

      if (!restaurantId || !invitationId) {
        throw new Error('No restaurant selected or invalid invitation ID');
      }

      return revokeMutation({
        restaurantId,
        invitationId: invitationId as Id<'staff_invitations'>,
      });
    },
    [revokeMutation, selectedRestaurant?._id]
  );

  return {
    revokeInvitation,
    isLoading: false,
  };
}

/**
 * Accept an invitation using short-lived exchange token.
 */
export function useAcceptInvitationWithExchangeToken() {
  const acceptMutation = useMutation(api.staff.acceptInvitationWithExchangeToken);

  const acceptInvitationWithExchangeToken = useCallback(
    async (exchangeToken: string, userId: string) => {
      return acceptMutation({
        exchangeToken,
        userId: userId as Id<'users'>,
      });
    },
    [acceptMutation]
  );

  return {
    acceptInvitationWithExchangeToken,
    isLoading: false,
  };
}

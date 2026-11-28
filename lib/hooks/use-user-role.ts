"use client";

import { useMemo } from 'react';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useConvexAuth } from 'convex/react';
import { useRestaurantStore } from '@/lib/store/restaurant-store';
import { useUser } from './use-user';
import { StaffRole, PermissionSet } from '@/lib/rbac/permissions';

/**
 * Hook to get the current user's role and permissions in the selected restaurant
 * Returns:
 * - role: Job title (informational) from restaurant_staff table
 * - permissions: Access control (authoritative) from restaurant_staff table
 */
export function useUserRole() {
  const { isAuthenticated } = useConvexAuth();
  const { user } = useUser();
  const { selectedRestaurant } = useRestaurantStore();
  const queryArgs = useMemo(
    () =>
      selectedRestaurant?._id && user && isAuthenticated
        ? { restaurantId: selectedRestaurant._id }
        : 'skip',
    [selectedRestaurant?._id, user, isAuthenticated]
  );

  // Fetch user's role and permissions in the current restaurant using Convex
  const staffMember = useQuery(
    api.staff.getCurrentUserStaff,
    queryArgs
  );

  const isLoading = staffMember === undefined && !!selectedRestaurant?._id && !!user && isAuthenticated;

  // Extract role (job title) and permissions (access control)
  const role: StaffRole | null = (staffMember?.role as StaffRole) || null;
  const permissions: PermissionSet | null = (staffMember?.permissions as PermissionSet) || null;

  return {
    role, // Job title (e.g., "waiter", "manager") - informational
    permissions, // Access control from database - authoritative
    isLoading,
    isActive: staffMember?.is_active ?? false,
    staffMember: staffMember,
  };
}

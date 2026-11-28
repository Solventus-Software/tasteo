"use client";

import { useRBAC } from '@/lib/rbac/rbac-context';

/**
 * Custom hook to access user permissions
 * Provides convenient methods for checking permissions throughout the app
 */
export function usePermissions() {
  const rbac = useRBAC();

  return {
    // Core permission data
    role: rbac.role, // Job title (informational)
    permissions: rbac.permissions, // Access control (authoritative)
    isLoading: rbac.isLoading,

    // Permission checks
    hasPermission: rbac.hasPermission,
    canAccessRoute: rbac.canAccessRoute,

    // Convenience methods for common permission checks
    can: {
      // Permission keys match database structure
      orders: rbac.hasPermission('orders'),
      menu: rbac.hasPermission('menu'),
      tables: rbac.hasPermission('tables'),
      analytics: rbac.hasPermission('analytics'),
      staff: rbac.hasPermission('staff'),
      settings: rbac.hasPermission('settings'),
    },
  };
}

"use client";

import React, { createContext, useContext, useMemo } from 'react';
import {
  StaffRole,
  PermissionKey,
  PermissionSet,
  hasPermission as checkPermission,
  canAccessRoute as checkRouteAccess,
} from './permissions';

interface RBACContextValue {
  role: StaffRole | null; // Job title (informational)
  permissions: PermissionSet; // Access control (authoritative)
  hasPermission: (permission: PermissionKey) => boolean;
  canAccessRoute: (route: string) => boolean;
  isLoading: boolean;
}

const RBACContext = createContext<RBACContextValue | null>(null);

interface RBACProviderProps {
  children: React.ReactNode;
  role: StaffRole | null; // Job title
  permissions: PermissionSet | null; // Access control
  isLoading?: boolean;
}

export function RBACProvider({ children, role, permissions, isLoading = false }: RBACProviderProps) {
  const contextValue = useMemo<RBACContextValue>(() => {
    // If no permissions provided, create empty set (deny all access)
    const effectivePermissions: PermissionSet = permissions || {
      dashboard: false,
      register: false,
      orders: false,
      menu: false,
      tables: false,
      analytics: false,
      staff: false,
      settings: false,
    };

    return {
      role,
      permissions: effectivePermissions,
      hasPermission: (permission: PermissionKey) => checkPermission(effectivePermissions, permission),
      canAccessRoute: (route: string) => checkRouteAccess(effectivePermissions, route),
      isLoading,
    };
  }, [role, permissions, isLoading]);

  return <RBACContext.Provider value={contextValue}>{children}</RBACContext.Provider>;
}

/**
 * Hook to access RBAC context
 * Throws an error if used outside of RBACProvider
 */
export function useRBAC(): RBACContextValue {
  const context = useContext(RBACContext);

  if (!context) {
    throw new Error('useRBAC must be used within RBACProvider');
  }

  return context;
}

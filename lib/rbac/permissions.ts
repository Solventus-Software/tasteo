/**
 * Permission-Based Access Control System
 *
 * This module defines the permission system for the restaurant dashboard.
 * IMPORTANT: Roles (manager, waiter, etc.) are informational job titles only.
 * Permissions (stored in database) control actual access.
 *
 * Security Model:
 * - Role = Job title (e.g., "Waiter", "Manager") - displayed in UI
 * - Permissions = Access control (e.g., {orders: true, settings: false}) - enforced by system
 */

// Job roles (informational labels, not used for authorization)
export type StaffRole = 'admin' | 'restaurant_owner' | 'manager' | 'employee';

// Dashboard routes that need protection
export type DashboardRoute =
  | '/dashboard'
  | '/dashboard/pos'
  | '/dashboard/register'
  | '/dashboard/orders'
  | '/dashboard/facturas'
  | '/dashboard/menu'
  | '/dashboard/items'
  | '/dashboard/categories'
  | '/dashboard/register/closings'
  | '/dashboard/register/exits'
  | '/dashboard/register/entries'
  | '/dashboard/register/internal-consumption'
  | '/dashboard/inventory'
  | '/dashboard/inventory/ingredients'
  | '/dashboard/tables'
  | '/dashboard/analytics'
  | '/dashboard/staff'
  | '/dashboard/settings'
  | '/dashboard/profile'
  | '/dashboard/notifications';

// Permission keys stored in database
export type PermissionKey = 'dashboard' | 'register' | 'orders' | 'menu' | 'tables' | 'analytics' | 'staff' | 'settings' | 'inventory';

// Permission object structure (stored in restaurant_staff.permissions as JSONB)
// Note: inventory is optional for backward compatibility with existing staff records
export type PermissionSet = Omit<Record<PermissionKey, boolean>, 'inventory'> & { inventory?: boolean };

/**
 * Route Permission Matrix: Maps dashboard routes to required permission keys
 */
const ROUTE_PERMISSIONS: Record<DashboardRoute, PermissionKey | null> = {
  '/dashboard': 'dashboard', // Dashboard requires dashboard permission
  '/dashboard/pos': 'orders', // POS requires orders permission
  '/dashboard/register': 'register', // Register/Caja requires register permission
  '/dashboard/register/closings': 'register', // Closings requires register permission
  '/dashboard/register/exits': 'register', // Cash exits requires register permission
  '/dashboard/register/entries': 'register', // Cash entries requires register permission
  '/dashboard/register/internal-consumption': 'register', // Internal consumption requires register permission
  '/dashboard/orders': 'orders',
  '/dashboard/facturas': 'register', // Facturas requires register permission (financial data)
  '/dashboard/menu': 'menu',
  '/dashboard/items': 'menu',
  '/dashboard/categories': 'menu',
  '/dashboard/inventory': 'inventory', // Inventory requires dedicated inventory permission
  '/dashboard/inventory/ingredients': 'inventory', // Inventory ingredients requires inventory permission
  '/dashboard/tables': 'tables',
  '/dashboard/analytics': 'analytics',
  '/dashboard/staff': 'staff',
  '/dashboard/settings': 'settings',
  '/dashboard/profile': null, // Everyone can view their profile
  '/dashboard/notifications': null, // Everyone can view notifications
};

/**
 * Permission Templates: Default permissions for each job role
 * These are used as presets when creating new staff members
 * NOT used for authorization - actual permissions come from database
 */
export const PERMISSION_TEMPLATES: Record<StaffRole, PermissionSet> = {
  admin: {
    dashboard: true,
    register: true,
    orders: true,
    menu: true,
    tables: true,
    analytics: true,
    staff: true,
    settings: true,
    inventory: true,
  },
  restaurant_owner: {
    dashboard: true,
    register: true,
    orders: true,
    menu: true,
    tables: true,
    analytics: true,
    staff: true,
    settings: true,
    inventory: true,
  },
  manager: {
    dashboard: true,
    register: true,
    orders: true,
    menu: true,
    tables: true,
    analytics: true,
    staff: true,
    settings: false, // Managers typically can't change settings
    inventory: true, // Managers can manage inventory
  },
  employee: {
    dashboard: true,
    register: false,
    orders: true,
    menu: false,
    tables: true,
    analytics: false,
    staff: false,
    settings: false,
    inventory: false, // Employees don't have inventory access by default
  },
};

/**
 * Check if a permission set grants access to a specific route
 * This is the core authorization function
 */
export function canAccessRoute(permissions: PermissionSet | null | undefined, route: string): boolean {
  // If no permissions provided, deny access (fail closed)
  if (!permissions) {
    return false;
  }

  // Normalize the route to match our route definitions
  const normalizedRoute = route.split('?')[0]; // Remove query params

  // Try exact match first
  const dashboardRoute = normalizedRoute as DashboardRoute;
  let requiredPermission = ROUTE_PERMISSIONS[dashboardRoute];

  // If no exact match, try to match the base route for dynamic routes
  // For example: /dashboard/orders/123 -> /dashboard/orders
  if (requiredPermission === undefined) {
    const routeParts = normalizedRoute.split('/').filter(Boolean);

    // For routes like /dashboard/orders/[id], check if user has access to /dashboard/orders
    if (routeParts.length > 2) {
      const baseRoute = `/${routeParts.slice(0, 2).join('/')}` as DashboardRoute;
      requiredPermission = ROUTE_PERMISSIONS[baseRoute];
    }
  }

  // If route doesn't require a permission (null), allow access
  if (requiredPermission === null) {
    return true;
  }

  // If route is not in our permission map, deny access (fail closed)
  if (requiredPermission === undefined) {
    return false;
  }

  // Check if user has the required permission
  return permissions[requiredPermission] === true;
}

/**
 * Check if a permission set includes a specific permission
 */
export function hasPermission(permissions: PermissionSet | null | undefined, permission: PermissionKey): boolean {
  if (!permissions) return false;
  return permissions[permission] === true;
}

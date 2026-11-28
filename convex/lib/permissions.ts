/**
 * Convex Permission and Access Control Utilities
 *
 * This module provides helper functions for multi-tenant access control in Convex.
 * Application-level permission checks are enforced in all Convex functions.
 *
 * Security Model:
 * - Role = Job title (e.g., "manager", "employee") - informational
 * - Permissions = Access control (e.g., {orders: true, settings: false}) - enforced
 *
 * All functions that verify access throw ConvexError on failure (fail closed).
 *
 * @see lib/rbac/permissions.ts for shared types and permission templates
 */

import { QueryCtx, MutationCtx } from "../lib/server";
import { Doc, Id } from "../_generated/dataModel";
import { ConvexError } from "convex/values";
import { requireCurrentUser } from "./auth";
import { decideRestaurantAccess } from "./domain/tenancy/access";
import { getRestaurantPlanTier } from "./featureGates";
import { type Feature, tierAllows } from "./planLimits";

// =============================================================================
// Permission Types (mirrored from lib/rbac/permissions.ts)
// =============================================================================

/**
 * Staff role types (informational job titles)
 */
export type StaffRole = "admin" | "restaurant_owner" | "manager" | "employee";

/**
 * Permission keys that control access to features
 */
export type PermissionKey =
  | "dashboard"
  | "register"
  | "orders"
  | "menu"
  | "tables"
  | "analytics"
  | "staff"
  | "settings"
  | "inventory";

/**
 * Permission set stored in restaurant_staff.permissions
 * Note: inventory is optional for backward compatibility with existing staff records
 */
export type PermissionSet = Omit<Record<PermissionKey, boolean>, "inventory"> & {
  inventory?: boolean;
};

/**
 * All valid permission keys
 */
const VALID_PERMISSION_KEYS: PermissionKey[] = [
  "dashboard",
  "register",
  "orders",
  "menu",
  "tables",
  "analytics",
  "staff",
  "settings",
  "inventory",
];

// =============================================================================
// Type Aliases
// =============================================================================

/**
 * Context types that support database queries
 */
type DbCtx = QueryCtx | MutationCtx;

/**
 * Restaurant staff document type
 */
type StaffDoc = Doc<"restaurant_staff">;

/**
 * Result type for staff access verification
 */
export interface StaffAccessResult {
  staff: StaffDoc;
  user: Doc<"users">;
  permissions: PermissionSet;
  role: StaffRole;
}

// =============================================================================
// Permission Validation Utilities
// =============================================================================

/**
 * Validate that a permission set contains valid permission keys and boolean values.
 *
 * @param permissions - The permissions object to validate
 * @returns True if valid, false otherwise
 */
export function isValidPermissionSet(
  permissions: unknown
): permissions is PermissionSet {
  if (typeof permissions !== "object" || permissions === null) {
    return false;
  }

  const permissionObj = permissions as Record<string, unknown>;
  const keys = Object.keys(permissionObj);

  // Check all keys are valid permission keys
  const hasValidKeys = keys.every((key) =>
    VALID_PERMISSION_KEYS.includes(key as PermissionKey)
  );

  if (!hasValidKeys) {
    return false;
  }

  // Check all values are booleans
  return keys.every((key) => typeof permissionObj[key] === "boolean");
}

/**
 * Check if a permission set grants a specific permission.
 *
 * @param permissions - The permission set to check
 * @param permission - The permission key to check for
 * @returns True if the permission is granted
 */
export function hasPermission(
  permissions: PermissionSet | null | undefined,
  permission: PermissionKey
): boolean {
  if (!permissions) return false;
  return permissions[permission] === true;
}

// =============================================================================
// Staff Lookup Functions
// =============================================================================

/**
 * Get all restaurant_staff records for a user.
 *
 * This retrieves all restaurants the user has access to, along with their
 * roles and permissions for each restaurant.
 *
 * @param ctx - Convex query or mutation context
 * @param userId - The Convex user ID
 * @returns Array of staff records for the user
 *
 * @example
 * ```typescript
 * const staffRecords = await getUserRestaurantStaff(ctx, user._id);
 * // Returns all restaurants the user has access to
 * ```
 */
export async function getUserRestaurantStaff(
  ctx: DbCtx,
  userId: Id<"users">
): Promise<StaffDoc[]> {
  const staffRecords = await ctx.db
    .query("restaurant_staff")
    .withIndex("by_user_id", (q) => q.eq("user_id", userId))
    .filter((q) => q.eq(q.field("is_active"), true))
    .collect();

  return staffRecords;
}

/**
 * Get the current user's restaurant staff records.
 *
 * Combines authentication and staff lookup for convenience.
 *
 * @param ctx - Convex query or mutation context
 * @returns Array of staff records for the current user
 * @throws ConvexError if not authenticated or user not found
 */
export async function getCurrentUserRestaurantStaff(
  ctx: DbCtx
): Promise<StaffDoc[]> {
  const user = await requireCurrentUser(ctx);
  return getUserRestaurantStaff(ctx, user._id);
}

/**
 * Get the staff record for a user at a specific restaurant.
 *
 * @param ctx - Convex query or mutation context
 * @param userId - The Convex user ID
 * @param restaurantId - The restaurant ID to check
 * @returns The staff record if found and active, null otherwise
 */
export async function getStaffRecord(
  ctx: DbCtx,
  userId: Id<"users">,
  restaurantId: Id<"restaurants">
): Promise<StaffDoc | null> {
  const staffRecord = await ctx.db
    .query("restaurant_staff")
    .withIndex("by_user_and_restaurant", (q) =>
      q.eq("user_id", userId).eq("restaurant_id", restaurantId)
    )
    .unique();

  // Return null if no record or inactive
  if (!staffRecord || !staffRecord.is_active) {
    return null;
  }

  return staffRecord;
}

// =============================================================================
// Access Control Functions (throw on failure)
// =============================================================================

/**
 * Verify the current user has access to a restaurant.
 *
 * This is the primary access control function. It checks that:
 * 1. User is authenticated
 * 2. User exists in the database
 * 3. User has an active staff record for the restaurant
 *
 * @param ctx - Convex query or mutation context
 * @param restaurantId - The restaurant ID to verify access to
 * @returns The staff access result with user, staff record, and permissions
 * @throws ConvexError if access is denied
 *
 * @example
 * ```typescript
 * export const getOrders = query({
 *   args: { restaurantId: v.id("restaurants") },
 *   handler: async (ctx, args) => {
 *     const { staff } = await requireRestaurantAccess(ctx, args.restaurantId);
 *     // User is verified to have access to this restaurant
 *     return ctx.db
 *       .query("orders")
 *       .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
 *       .collect();
 *   },
 * });
 * ```
 */
export async function requireRestaurantAccess(
  ctx: DbCtx,
  restaurantId: Id<"restaurants">
): Promise<StaffAccessResult> {
  // Step 1: Get authenticated user
  const user = await requireCurrentUser(ctx);

  // Step 2: Check staff membership
  const staffRecord = await getStaffRecord(ctx, user._id, restaurantId);

  if (!staffRecord) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "No access to this restaurant. You must be a staff member.",
    });
  }

  // Step 3: Validate permissions structure
  if (!isValidPermissionSet(staffRecord.permissions)) {
    throw new ConvexError({
      code: "INTERNAL_ERROR",
      message:
        "Invalid permission structure. Please contact support to fix your account.",
    });
  }

  // Step 4: Restaurant state (spec 5.7). A suspended restaurant refuses
  // everything; a lapsed subscription refuses writes but keeps reads working
  // so the settings and billing screens can still render.
  const restaurant = await ctx.db.get(restaurantId);
  if (!restaurant) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Restaurant not found" });
  }
  const access = decideRestaurantAccess(restaurant);
  if (!access.allowed && (access.code === "RESTAURANT_SUSPENDED" || isMutationCtx(ctx))) {
    throw new ConvexError({
      code: access.code,
      message: access.message,
      graceUntil: access.graceUntil,
    });
  }

  return {
    staff: staffRecord,
    user,
    permissions: staffRecord.permissions as PermissionSet,
    role: staffRecord.role as StaffRole,
  };
}

/** Mutations carry a scheduler; queries do not. */
function isMutationCtx(ctx: DbCtx): ctx is MutationCtx {
  return "scheduler" in ctx && ctx.scheduler !== undefined;
}

/**
 * Verify the current user has a specific permission for a restaurant.
 *
 * Use this when an operation requires a specific permission beyond just
 * restaurant access (e.g., editing the menu requires 'menu' permission).
 *
 * @param ctx - Convex query or mutation context
 * @param restaurantId - The restaurant ID to verify access to
 * @param permission - The permission key required
 * @returns The staff access result with user, staff record, and permissions
 * @throws ConvexError if permission is denied
 *
 * @example
 * ```typescript
 * export const updateMenuItem = mutation({
 *   args: { restaurantId: v.id("restaurants"), itemId: v.id("items"), ... },
 *   handler: async (ctx, args) => {
 *     await requirePermission(ctx, args.restaurantId, "menu");
 *     // User has 'menu' permission - can edit menu items
 *     await ctx.db.patch(args.itemId, { ... });
 *   },
 * });
 * ```
 */
export async function requirePermission(
  ctx: DbCtx,
  restaurantId: Id<"restaurants">,
  permission: PermissionKey
): Promise<StaffAccessResult> {
  // First verify restaurant access
  const result = await requireRestaurantAccess(ctx, restaurantId);

  // Then check specific permission
  if (!hasPermission(result.permissions, permission)) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: `Missing required permission: ${permission}`,
    });
  }

  await assertFeature(ctx, restaurantId, PERMISSION_FEATURE[permission]);
  return result;
}

/**
 * Verify the current user is the owner of a restaurant.
 *
 * Some operations should only be available to the restaurant owner
 * (e.g., transferring ownership, deleting the restaurant).
 *
 * @param ctx - Convex query or mutation context
 * @param restaurantId - The restaurant ID to verify ownership of
 * @returns The staff access result with user, staff record, and permissions
 * @throws ConvexError if user is not the owner
 *
 * @example
 * ```typescript
 * export const deleteRestaurant = mutation({
 *   args: { restaurantId: v.id("restaurants") },
 *   handler: async (ctx, args) => {
 *     await requireOwner(ctx, args.restaurantId);
 *     // Only restaurant owner can delete
 *     await ctx.db.delete(args.restaurantId);
 *   },
 * });
 * ```
 */
export async function requireOwner(
  ctx: DbCtx,
  restaurantId: Id<"restaurants">
): Promise<StaffAccessResult> {
  // First verify restaurant access
  const result = await requireRestaurantAccess(ctx, restaurantId);

  // Get the restaurant to check owner_id
  const restaurant = await ctx.db.get(restaurantId);

  if (!restaurant) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Restaurant not found",
    });
  }

  // Check if user is the owner
  if (restaurant.owner_id !== result.user._id) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "This operation requires restaurant ownership",
    });
  }

  return result;
}

/**
 * Verify the current user has one of multiple permissions.
 *
 * Useful when an operation can be performed by users with different roles.
 * For example, both 'orders' and 'register' permissions might allow
 * creating orders.
 *
 * @param ctx - Convex query or mutation context
 * @param restaurantId - The restaurant ID to verify access to
 * @param permissions - Array of permission keys (user needs at least one)
 * @returns The staff access result with user, staff record, and permissions
 * @throws ConvexError if none of the permissions are granted
 *
 * @example
 * ```typescript
 * await requireAnyPermission(ctx, restaurantId, ["orders", "register"]);
 * // User has either 'orders' or 'register' permission
 * ```
 */
export async function requireAnyPermission(
  ctx: DbCtx,
  restaurantId: Id<"restaurants">,
  permissions: PermissionKey[]
): Promise<StaffAccessResult> {
  const result = await requireRestaurantAccess(ctx, restaurantId);

  const granted = permissions.filter((p) => hasPermission(result.permissions, p));

  if (granted.length === 0) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: `Missing required permission. Need one of: ${permissions.join(", ")}`,
    });
  }

  // Allowed when the plan includes the area of any permission the user holds.
  const features = [...new Set(granted.map((p) => PERMISSION_FEATURE[p]))];
  if (!features.includes("menu")) {
    const tier = await getRestaurantPlanTier(ctx, restaurantId);
    if (!features.some((feature) => tierAllows(tier, feature))) throw featureLocked(features[0]);
  }
  return result;
}

/**
 * Verify the current user has all of the specified permissions.
 *
 * Useful when an operation requires multiple permissions at once.
 *
 * @param ctx - Convex query or mutation context
 * @param restaurantId - The restaurant ID to verify access to
 * @param permissions - Array of permission keys (user needs all)
 * @returns The staff access result with user, staff record, and permissions
 * @throws ConvexError if any permission is missing
 *
 * @example
 * ```typescript
 * await requireAllPermissions(ctx, restaurantId, ["staff", "settings"]);
 * // User has both 'staff' AND 'settings' permissions
 * ```
 */
export async function requireAllPermissions(
  ctx: DbCtx,
  restaurantId: Id<"restaurants">,
  permissions: PermissionKey[]
): Promise<StaffAccessResult> {
  const result = await requireRestaurantAccess(ctx, restaurantId);

  const missing = permissions.filter(
    (p) => !hasPermission(result.permissions, p)
  );

  if (missing.length > 0) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: `Missing required permissions: ${missing.join(", ")}`,
    });
  }
  for (const permission of permissions) await assertFeature(ctx, restaurantId, PERMISSION_FEATURE[permission]);

  return result;
}

// =============================================================================
// Convenience Functions (non-throwing)
// =============================================================================

/**
 * Check if the current user has access to a restaurant without throwing.
 *
 * Use this when you need to conditionally show/hide UI elements or
 * when access denial is not an error condition.
 *
 * @param ctx - Convex query or mutation context
 * @param restaurantId - The restaurant ID to check
 * @returns The staff record if access is granted, null otherwise
 *
 * @example
 * ```typescript
 * const staff = await checkRestaurantAccess(ctx, restaurantId);
 * if (staff) {
 *   // User has access
 * } else {
 *   // User does not have access
 * }
 * ```
 */
export async function checkRestaurantAccess(
  ctx: DbCtx,
  restaurantId: Id<"restaurants">
): Promise<StaffDoc | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;

  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerk_id", identity.subject))
    .unique();

  if (!user) return null;

  return getStaffRecord(ctx, user._id, restaurantId);
}

/**
 * Check if the current user has a specific permission without throwing.
 *
 * @param ctx - Convex query or mutation context
 * @param restaurantId - The restaurant ID to check
 * @param permission - The permission key to check
 * @returns True if permission is granted, false otherwise
 */
export async function checkPermission(
  ctx: DbCtx,
  restaurantId: Id<"restaurants">,
  permission: PermissionKey
): Promise<boolean> {
  const staff = await checkRestaurantAccess(ctx, restaurantId);
  if (!staff) return false;

  if (!isValidPermissionSet(staff.permissions)) return false;

  return hasPermission(staff.permissions as PermissionSet, permission);
}

/**
 * Get all restaurants the current user has access to.
 *
 * @param ctx - Convex query or mutation context
 * @returns Array of restaurant IDs the user can access
 */
export async function getUserAccessibleRestaurants(
  ctx: DbCtx
): Promise<Id<"restaurants">[]> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return [];

  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerk_id", identity.subject))
    .unique();

  if (!user) return [];

  const staffRecords = await getUserRestaurantStaff(ctx, user._id);
  return staffRecords.map((s) => s.restaurant_id);
}

// =============================================================================
// Plan features (free menu tier)
// =============================================================================

/** The product area each staff permission belongs to. */
const PERMISSION_FEATURE: Record<PermissionKey, Feature> = {
  dashboard: "analytics",
  analytics: "analytics",
  register: "ordering",
  orders: "ordering",
  tables: "tables",
  staff: "staff",
  inventory: "inventory",
  menu: "menu",
  settings: "menu",
};

export function featureLocked(feature: Feature): ConvexError<{ code: string; message: string; feature: Feature }> {
  return new ConvexError({
    code: "FEATURE_LOCKED",
    message: `This restaurant's plan does not include ${feature}. It is in early access.`,
    feature,
  });
}

async function assertFeature(ctx: DbCtx, restaurantId: Id<"restaurants">, feature: Feature): Promise<void> {
  if (feature === "menu") return;
  if (!tierAllows(await getRestaurantPlanTier(ctx, restaurantId), feature)) throw featureLocked(feature);
}

/**
 * Restaurant access plus a plan check, for functions that only need
 * membership: a restaurant on the free menu tier cannot reach the rest by
 * calling Convex directly.
 */
export async function requireFeature(
  ctx: DbCtx,
  restaurantId: Id<"restaurants">,
  feature: Feature
): Promise<StaffAccessResult> {
  const result = await requireRestaurantAccess(ctx, restaurantId);
  await assertFeature(ctx, restaurantId, feature);
  return result;
}

/** The plan check alone, for public endpoints (guest ordering, QR tables). */
export async function requireRestaurantFeature(
  ctx: DbCtx,
  restaurantId: Id<"restaurants">,
  feature: Feature
): Promise<void> {
  await assertFeature(ctx, restaurantId, feature);
}

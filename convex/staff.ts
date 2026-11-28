/**
 * Convex Staff Queries and Mutations
 *
 * This module provides all staff management operations for the Tasteo platform.
 *
 * Security:
 * - Staff mutations require 'staff' permission
 * - Owner protection: only actual owner can modify users with restaurant_owner role
 * - Multi-tenant isolation via restaurant_staff table membership
 *
 * Features:
 * - Staff CRUD (add, update, remove)
 * - Invitation management (create, resend, cancel, revoke)
 * - Statistics and activity tracking
 */

import { query, mutation, internalMutation } from "./lib/server";
import { tenancy } from "./lib/domain";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { requireCurrentUser } from "./lib/auth";
import {
  requireRestaurantAccess,
  requireFeature,
  requirePermission,
  type StaffRole,
  type PermissionSet,
} from "./lib/permissions";
import { Id } from "./_generated/dataModel";
import { checkResourceLimit } from "./lib/featureGates";
import {
  acceptInvitationHandler,
  acceptInvitationWithExchangeTokenHandler,
  cancelInvitationHandler,
  canModifyStaff,
  createInvitationExchangeTokenHandler,
  createInvitationHandler,
  deleteUserByEmailHandler,
  getInvitationByExchangeTokenHandler,
  getInvitationByTokenHandler,
  resendInvitationHandler,
  getInvitationLinkHandler,
  revokeInvitationHandler,
} from "./lib/staffInvitationHandlers";

// =============================================================================
// Types
// =============================================================================

/**
 * Staff member with joined user and restaurant data
 */
export interface StaffMemberWithRelations {
  _id: Id<"restaurant_staff">;
  user_id: Id<"users">;
  restaurant_id: Id<"restaurants">;
  role: StaffRole;
  permissions: PermissionSet;
  is_active: boolean;
  created_at: number;
  updated_at: number;
  user: {
    _id: Id<"users">;
    first_name: string | null;
    last_name: string | null;
    email: string;
    avatar_url?: string | null;
    phone?: string | null;
    is_active: boolean;
    created_at: number;
    updated_at: number;
  } | null;
  restaurant: {
    _id: Id<"restaurants">;
    name: string;
    slug: string;
  } | null;
}

/**
 * Invitation with joined user data
 */
export interface InvitationWithRelations {
  _id: Id<"staff_invitations">;
  restaurant_id: Id<"restaurants">;
  email: string;
  role: StaffRole;
  permissions: PermissionSet;
  status: "pending" | "accepted" | "expired" | "cancelled";
  expires_at: number;
  accepted_at?: number;
  created_at: number;
  updated_at: number;
  invited_by_user: {
    first_name: string | null;
    last_name: string | null;
    email: string;
    avatar_url?: string | null;
  } | null;
}

// =============================================================================
// Validators (re-export from schema for convenience)
// =============================================================================

const staffRoleValidator = v.union(
  v.literal("admin"),
  v.literal("restaurant_owner"),
  v.literal("manager"),
  v.literal("employee")
);

const staffPermissionsValidator = v.object({
  dashboard: v.boolean(),
  register: v.boolean(),
  menu: v.boolean(),
  orders: v.boolean(),
  tables: v.boolean(),
  analytics: v.boolean(),
  staff: v.boolean(),
  settings: v.boolean(),
  inventory: v.optional(v.boolean()), // Optional for backward compatibility with existing staff records
});

// =============================================================================
// Helper Functions
// =============================================================================

// =============================================================================
// Staff Queries
// =============================================================================

/**
 * Get current user's staff record for a specific restaurant.
 */
export const getCurrentUserStaff = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    const staffRecord = await ctx.db
      .query("restaurant_staff")
      .withIndex("by_user_and_restaurant", (q) =>
        q.eq("user_id", user._id).eq("restaurant_id", args.restaurantId)
      )
      .unique();

    return staffRecord;
  },
});

/**
 * Check if current user has any staff memberships (for onboarding guards).
 */
export const hasStaffMemberships = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireCurrentUser(ctx);

    const staffRecords = await ctx.db
      .query("restaurant_staff")
      .withIndex("by_user_id", (q) => q.eq("user_id", user._id))
      .collect();

    return {
      hasStaffMemberships: staffRecords.length > 0,
      count: staffRecords.length,
    };
  },
});

/**
 * Get all staff members for a restaurant with optional filtering.
 */
export const getStaffMembers = query({
  args: {
    restaurantId: v.id("restaurants"),
    search: v.optional(v.string()),
    role: v.optional(
      v.union(
        v.literal("admin"),
        v.literal("restaurant_owner"),
        v.literal("manager"),
        v.literal("employee"),
        v.literal("all")
      )
    ),
    status: v.optional(
      v.union(v.literal("active"), v.literal("inactive"), v.literal("all"))
    ),
  },
  handler: async (ctx, args) => {
    // Verify user has access to this restaurant
    await requireRestaurantAccess(ctx, args.restaurantId);

    // Query staff members
    const staffQuery = ctx.db
      .query("restaurant_staff")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      );

    const staffRecords = await staffQuery.collect();

    // Apply filters
    let filteredStaff = staffRecords;

    // Role filter
    if (args.role && args.role !== "all") {
      filteredStaff = filteredStaff.filter((s) => s.role === args.role);
    }

    // Status filter
    if (args.status && args.status !== "all") {
      const isActive = args.status === "active";
      filteredStaff = filteredStaff.filter((s) => s.is_active === isActive);
    }

    // Fetch related user and restaurant data
    const result: StaffMemberWithRelations[] = [];
    const restaurant = await ctx.db.get(args.restaurantId);

    for (const staff of filteredStaff) {
      const user = await ctx.db.get(staff.user_id);

      // Skip if user not found
      if (!user) continue;

      // Apply search filter if provided
      if (args.search) {
        const searchTerm = args.search.toLowerCase();
        const matchesSearch =
          user.first_name?.toLowerCase().includes(searchTerm) ||
          user.last_name?.toLowerCase().includes(searchTerm) ||
          user.email?.toLowerCase().includes(searchTerm);

        if (!matchesSearch) continue;
      }

      result.push({
        _id: staff._id,
        user_id: staff.user_id,
        restaurant_id: staff.restaurant_id,
        role: staff.role as StaffRole,
        permissions: staff.permissions as PermissionSet,
        is_active: staff.is_active,
        created_at: staff.created_at,
        updated_at: staff.updated_at,
        user: {
          _id: user._id,
          first_name: user.first_name ?? null,
          last_name: user.last_name ?? null,
          email: user.email,
          avatar_url: user.avatar_url,
          phone: user.phone,
          is_active: user.is_active,
          created_at: user.created_at,
          updated_at: user.updated_at,
        },
        restaurant: restaurant
          ? {
              _id: restaurant._id,
              name: restaurant.name,
              slug: restaurant.slug,
            }
          : null,
      });
    }

    // Sort by created_at descending (newest first)
    result.sort((a, b) => b.created_at - a.created_at);

    return result;
  },
});

/**
 * Get staff statistics for a restaurant.
 */
export const getStaffStatistics = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    // Verify user has access to this restaurant
    await requireFeature(ctx, args.restaurantId, "staff");

    const staffMembers = await ctx.db
      .query("restaurant_staff")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .collect();

    const total = staffMembers.length;
    const active = staffMembers.filter((m) => m.is_active).length;
    const inactive = total - active;

    // Count by role
    const byRole: Record<string, number> = {};
    for (const member of staffMembers) {
      byRole[member.role] = (byRole[member.role] || 0) + 1;
    }

    return {
      total,
      active,
      inactive,
      online: 0, // TODO: Implement online status tracking
      byRole,
    };
  },
});

/**
 * Get recent staff activity for a restaurant.
 */
export const getStaffActivity = query({
  args: {
    restaurantId: v.id("restaurants"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    // Verify user has access to this restaurant
    await requireFeature(ctx, args.restaurantId, "staff");

    const limit = Math.min(Math.max(args.limit ?? 10, 1), 100);

    const activities = await ctx.db
      .query("activity_logs")
      .withIndex("by_restaurant_id", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .order("desc")
      .take(limit);

    // Fetch user data for each activity
    const result = [];
    for (const activity of activities) {
      const user = await ctx.db.get(activity.user_id);
      result.push({
        ...activity,
        user: user
          ? {
              first_name: user.first_name,
              last_name: user.last_name,
              avatar_url: user.avatar_url,
            }
          : null,
      });
    }

    return result;
  },
});

// =============================================================================
// Staff Mutations
// =============================================================================

/**
 * Add a new staff member by email.
 */
export const addStaffMember = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    email: v.string(),
    role: staffRoleValidator,
    permissions: staffPermissionsValidator,
  },
  handler: async (ctx, args) => {
    // Verify user has staff permission
    await requirePermission(ctx, args.restaurantId, "staff");

    // Check plan limit for staff
    const { canAdd, currentCount, limit, tier } = await checkResourceLimit(
      ctx,
      args.restaurantId,
      "staff"
    );
    if (!canAdd) {
      throw new ConvexError({
        code: "PLAN_LIMIT_EXCEEDED",
        message: `Has alcanzado el límite de empleados (${currentCount}/${limit}). Actualiza a Pro para empleados ilimitados.`,
        currentCount,
        limit,
        tier,
        upgradeRequired: true,
      });
    }

    // Find user by email
    const targetUser = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", args.email.toLowerCase()))
      .unique();

    if (!targetUser) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "User not found with this email address",
      });
    }

    // Check if user is already staff
    const existingStaff = await ctx.db
      .query("restaurant_staff")
      .withIndex("by_user_and_restaurant", (q) =>
        q
          .eq("user_id", targetUser._id)
          .eq("restaurant_id", args.restaurantId)
      )
      .unique();

    if (existingStaff) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "User is already a staff member in this restaurant",
      });
    }

    const now = Date.now();

    // Add the staff member
    const staffId = await ctx.db.insert("restaurant_staff", {
      user_id: targetUser._id,
      restaurant_id: args.restaurantId,
      role: args.role,
      permissions: args.permissions,
      is_active: true,
      created_at: now,
      updated_at: now,
    });

    // Return the created staff member with relations
    const staff = await ctx.db.get(staffId);
    const restaurant = await ctx.db.get(args.restaurantId);

    if (!staff) {
      throw new ConvexError({
        code: "INTERNAL_ERROR",
        message: "Failed to create staff member",
      });
    }

    return {
      _id: staff._id,
      user_id: staff.user_id,
      restaurant_id: staff.restaurant_id,
      role: staff.role,
      permissions: staff.permissions,
      is_active: staff.is_active,
      created_at: staff.created_at,
      updated_at: staff.updated_at,
      user: {
        _id: targetUser._id,
        first_name: targetUser.first_name ?? null,
        last_name: targetUser.last_name ?? null,
        email: targetUser.email,
        avatar_url: targetUser.avatar_url,
        phone: targetUser.phone,
        is_active: targetUser.is_active,
        created_at: targetUser.created_at,
        updated_at: targetUser.updated_at,
      },
      restaurant: restaurant
        ? {
            _id: restaurant._id,
            name: restaurant.name,
            slug: restaurant.slug,
          }
        : null,
    };
  },
});

/**
 * Update a staff member's role, permissions, or status.
 */
export const updateStaffMember = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    staffId: v.id("restaurant_staff"),
    role: v.optional(staffRoleValidator),
    permissions: v.optional(staffPermissionsValidator),
    is_active: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    // Verify user has staff permission
    const { user: currentUser } = await requirePermission(
      ctx,
      args.restaurantId,
      "staff"
    );

    // Get the staff member
    const staffMember = await ctx.db.get(args.staffId);
    if (
      !staffMember ||
      staffMember.restaurant_id !== args.restaurantId
    ) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Staff member not found",
      });
    }

    // Check owner protection
    const canModify = await canModifyStaff(
      ctx,
      args.restaurantId,
      staffMember.user_id,
      staffMember.role as StaffRole,
      currentUser._id
    );

    if (!canModify.allowed) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: canModify.reason || "Cannot modify this staff member",
      });
    }

    // Build update object
    const updatedStaff = await tenancy.changeMembership(ctx, {
      restaurantId: args.restaurantId,
      staffId: args.staffId,
      role: args.role,
      permissions: args.permissions,
      isActive: args.is_active,
      actor: { kind: "user", userId: currentUser._id },
    });
    const user = await ctx.db.get(staffMember.user_id);
    const restaurant = await ctx.db.get(args.restaurantId);

    if (!updatedStaff) {
      throw new ConvexError({
        code: "INTERNAL_ERROR",
        message: "Failed to update staff member",
      });
    }

    return {
      _id: updatedStaff._id,
      user_id: updatedStaff.user_id,
      restaurant_id: updatedStaff.restaurant_id,
      role: updatedStaff.role,
      permissions: updatedStaff.permissions,
      is_active: updatedStaff.is_active,
      created_at: updatedStaff.created_at,
      updated_at: updatedStaff.updated_at,
      user: user
        ? {
            _id: user._id,
            first_name: user.first_name ?? null,
            last_name: user.last_name ?? null,
            email: user.email,
            avatar_url: user.avatar_url,
            phone: user.phone,
            is_active: user.is_active,
            created_at: user.created_at,
            updated_at: user.updated_at,
          }
        : null,
      restaurant: restaurant
        ? {
            _id: restaurant._id,
            name: restaurant.name,
            slug: restaurant.slug,
          }
        : null,
    };
  },
});

/**
 * Remove a staff member from a restaurant.
 */
export const removeStaffMember = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    staffId: v.id("restaurant_staff"),
  },
  handler: async (ctx, args) => {
    // Verify user has staff permission
    const { user: currentUser } = await requirePermission(
      ctx,
      args.restaurantId,
      "staff"
    );

    // Get the staff member
    const staffMember = await ctx.db.get(args.staffId);
    if (
      !staffMember ||
      staffMember.restaurant_id !== args.restaurantId
    ) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Staff member not found",
      });
    }

    // Check owner protection
    const canModify = await canModifyStaff(
      ctx,
      args.restaurantId,
      staffMember.user_id,
      staffMember.role as StaffRole,
      currentUser._id
    );

    if (!canModify.allowed) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: canModify.reason || "Cannot remove this staff member",
      });
    }

    // Get the user's email to find related invitations
    await tenancy.removeMembership(ctx, {
      restaurantId: args.restaurantId,
      staffId: args.staffId,
      actor: { kind: "user", userId: currentUser._id },
    });
    return { success: true };
  },
});

// =============================================================================
// Invitation Queries
// =============================================================================

/**
 * Get all invitations for a restaurant with optional status filter.
 */
export const getInvitations = query({
  args: {
    restaurantId: v.id("restaurants"),
    status: v.optional(
      v.union(
        v.literal("pending"),
        v.literal("accepted"),
        v.literal("expired"),
        v.literal("cancelled"),
        v.literal("all")
      )
    ),
  },
  handler: async (ctx, args) => {
    // Verify user has staff permission
    await requirePermission(ctx, args.restaurantId, "staff");

    // Query invitations
    let invitations;
    const statusFilter = args.status;
    if (statusFilter && statusFilter !== "all") {
      // At this point, statusFilter is narrowed to "pending" | "accepted" | "expired" | "cancelled"
      const filteredStatus = statusFilter as "pending" | "accepted" | "expired" | "cancelled";
      invitations = await ctx.db
        .query("staff_invitations")
        .withIndex("by_restaurant_and_status", (q) =>
          q.eq("restaurant_id", args.restaurantId).eq("status", filteredStatus)
        )
        .collect();
    } else {
      invitations = await ctx.db
        .query("staff_invitations")
        .withIndex("by_restaurant_id", (q) =>
          q.eq("restaurant_id", args.restaurantId)
        )
        .collect();
    }

    // Fetch invited_by user data
    const result: InvitationWithRelations[] = [];
    for (const invitation of invitations) {
      const invitedByUser = await ctx.db.get(invitation.invited_by);
      result.push({
        _id: invitation._id,
        restaurant_id: invitation.restaurant_id,
        email: invitation.email,
        role: invitation.role as StaffRole,
        permissions: invitation.permissions as PermissionSet,
        status: invitation.status as "pending" | "accepted" | "expired" | "cancelled",
        expires_at: invitation.expires_at,
        accepted_at: invitation.accepted_at,
        created_at: invitation.created_at,
        updated_at: invitation.updated_at,
        invited_by_user: invitedByUser
          ? {
              first_name: invitedByUser.first_name ?? null,
              last_name: invitedByUser.last_name ?? null,
              email: invitedByUser.email,
              avatar_url: invitedByUser.avatar_url,
            }
          : null,
      });
    }

    // Sort by created_at descending
    result.sort((a, b) => b.created_at - a.created_at);

    return result;
  },
});

/**
 * Get invitation by token (public - for invitation acceptance page).
 */
export const getInvitationByToken = query({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => getInvitationByTokenHandler(ctx, args),
});

/**
 * Get invitation by short-lived exchange token (public).
 */
export const getInvitationByExchangeToken = query({
  args: {
    exchangeToken: v.string(),
  },
  handler: async (ctx, args) => getInvitationByExchangeTokenHandler(ctx, args),
});

// =============================================================================
// Invitation Mutations
// =============================================================================

/**
 * Exchange a long-lived invitation token for a short-lived one-time token.
 *
 * This mutation invalidates the raw invitation token after successful exchange
 * to reduce replay/leakage risk from URL query parameters.
 */
export const createInvitationExchangeToken = mutation({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => createInvitationExchangeTokenHandler(ctx, args),
});

/** Create a staff invitation. The email, if this installation sends any, is a policy. */
export const createInvitation = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    email: v.string(),
    role: staffRoleValidator,
    permissions: staffPermissionsValidator,
  },
  handler: async (ctx, args) => createInvitationHandler(ctx, args),
});

/**
 * Resend an invitation with a new token and extended expiration.
 */
export const resendInvitation = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    invitationId: v.id("staff_invitations"),
  },
  handler: async (ctx, args) => resendInvitationHandler(ctx, args),
});

/** Link of a pending invitation, to share without email. */
export const getInvitationLink = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    invitationId: v.id("staff_invitations"),
  },
  handler: async (ctx, args) => getInvitationLinkHandler(ctx, args),
});

/**
 * Cancel a pending invitation.
 */
export const cancelInvitation = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    invitationId: v.id("staff_invitations"),
  },
  handler: async (ctx, args) => cancelInvitationHandler(ctx, args),
});

/**
 * Revoke an accepted invitation (removes staff member and cancels invitation).
 */
export const revokeInvitation = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    invitationId: v.id("staff_invitations"),
  },
  handler: async (ctx, args) => revokeInvitationHandler(ctx, args),
});

/**
 * Delete user by email (for users stuck in signup process).
 */
export const deleteUserByEmail = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    email: v.string(),
  },
  handler: async (ctx, args) => deleteUserByEmailHandler(ctx, args),
});

/**
 * Accept an invitation (called after user signs up via Clerk).
 * This is a public mutation (no auth required) but validates the token.
 */
export const acceptInvitation = mutation({
  args: {
    token: v.string(),
    userId: v.id("users"),
  },
  handler: async (ctx, args) => acceptInvitationHandler(ctx, args),
});

/**
 * Accept invitation with short-lived one-time exchange token.
 */
export const acceptInvitationWithExchangeToken = mutation({
  args: {
    exchangeToken: v.string(),
    userId: v.id("users"),
  },
  handler: async (ctx, args) =>
    acceptInvitationWithExchangeTokenHandler(ctx, args),
});

/**
 * Daily cron (spec 5.8): pending invitations past `expires_at` become
 * `expired` instead of staying "pending but unusable".
 */
export const expirePendingInvitationsInternal = internalMutation({
  args: {},
  handler: async (ctx) => tenancy.expirePendingInvitations(ctx),
});

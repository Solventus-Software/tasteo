/**
 * Convex User Queries and Mutations
 *
 * This module provides all user-related operations for the Tasteo platform.
 *
 * Security:
 * - All operations require authentication via requireCurrentUser
 * - Users can only access/modify their own profile data
 * - Public queries (email check) are rate limited at application level
 */

import { query, mutation } from "./lib/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { Id } from "./_generated/dataModel";
import { requireCurrentUser, getCurrentUser } from "./lib/auth";
import {
  getUserRestaurantStaff,
  requirePermission,
} from "./lib/permissions";
import { enforceRateLimit } from "./lib/securityControls";
import { createUserRecord } from "./clerkWebhook";
import {
  themePreferenceValidator,
  languagePreferenceValidator,
  notificationPreferencesValidator,
} from "./schema";

// =============================================================================
// User Profile Queries
// =============================================================================

/**
 * Get the current authenticated user's basic information.
 *
 * Returns the full user document from the database.
 *
 * @returns The user document or null if not authenticated/found
 */
export const getCurrentUserQuery = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    return user;
  },
});

/**
 * Get the current user's profile information.
 *
 * Returns a subset of user data suitable for profile display.
 *
 * @returns Profile object with id, name, email, avatar, phone, role, timestamps
 * @throws ConvexError if not authenticated or user not found
 */
export const getUserProfile = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireCurrentUser(ctx);

    return {
      id: user._id,
      first_name: user.first_name,
      last_name: user.last_name,
      email: user.email,
      avatar_url: user.avatar_url ?? null,
      phone: user.phone ?? null,
      role: user.role,
      created_at: user.created_at,
      updated_at: user.updated_at,
    };
  },
});

/**
 * Get the current user's restaurant roles.
 *
 * Returns restaurants owned by the user and restaurants where they are staff.
 *
 * @returns Object with 'owned' array (restaurants owned) and 'staff' array (restaurants as staff)
 * @throws ConvexError if not authenticated or user not found
 */
export const getUserRestaurantRoles = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireCurrentUser(ctx);

    // Get restaurants owned by user
    const ownedRestaurants = await ctx.db
      .query("restaurants")
      .withIndex("by_owner_id", (q) => q.eq("owner_id", user._id))
      .collect();

    // Get staff records for user (active only)
    const staffRecords = await getUserRestaurantStaff(ctx, user._id);

    // Fetch restaurant details for each staff record
    const staffRestaurantsPromises = staffRecords.map(async (staff) => {
      const restaurant = await ctx.db.get(staff.restaurant_id);
      if (!restaurant) return null;

      return {
        role: staff.role,
        permissions: staff.permissions,
        restaurant: {
          id: restaurant._id,
          name: restaurant.name,
          slug: restaurant.slug,
          description: restaurant.description ?? null,
          logo_url: restaurant.logo_url ?? null,
          is_active: restaurant.is_active,
        },
      };
    });

    const staffResults = await Promise.all(staffRestaurantsPromises);
    const staffRestaurants = staffResults.filter(
      (r): r is NonNullable<typeof r> => r !== null
    );

    return {
      owned: ownedRestaurants.map((r) => ({
        id: r._id,
        name: r.name,
        slug: r.slug,
        description: r.description ?? null,
        logo_url: r.logo_url ?? null,
        is_active: r.is_active,
      })),
      staff: staffRestaurants,
    };
  },
});

/**
 * Get the current user's preferences.
 *
 * Returns user preferences including theme, language, timezone, currency, and notifications.
 *
 * @returns Preferences object
 * @throws ConvexError if not authenticated or user not found
 */
export const getUserPreferences = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireCurrentUser(ctx);

    return {
      theme_preference: user.theme_preference ?? null,
      language_preference: user.language_preference ?? null,
      timezone_preference: user.timezone_preference ?? null,
      currency_preference: user.currency_preference ?? null,
      notification_preferences: user.notification_preferences ?? null,
    };
  },
});

/**
 * Get complete user data in a single query.
 *
 * Combines getCurrentUser, getUserProfile, getUserPreferences, and getUserRestaurantRoles
 * into a single optimized query to reduce round trips.
 *
 * @returns Complete user data including profile, preferences, and restaurant roles
 * @throws ConvexError if not authenticated or user not found
 */
export const getUserComplete = query({
  args: {},
  handler: async (ctx) => {
    // Right after sign-up the Tasteo user may not exist yet (the Clerk webhook
    // or EnsureConvexUser creates it a moment later): null means "not yet",
    // and the query updates by itself once the row appears.
    const user = await getCurrentUser(ctx);
    if (!user) return null;

    // Get restaurants owned by user
    const ownedRestaurants = await ctx.db
      .query("restaurants")
      .withIndex("by_owner_id", (q) => q.eq("owner_id", user._id))
      .collect();

    // Get all staff records for user
    const allStaffRecords = await ctx.db
      .query("restaurant_staff")
      .withIndex("by_user_id", (q) => q.eq("user_id", user._id))
      .collect();

    // Separate active and inactive staff memberships
    const activeStaffRecords = allStaffRecords.filter((s) => s.is_active);
    const inactiveStaffRecords = allStaffRecords.filter((s) => !s.is_active);

    // Fetch restaurant details for active staff records
    const staffRestaurantsPromises = activeStaffRecords.map(async (staff) => {
      const restaurant = await ctx.db.get(staff.restaurant_id);
      if (!restaurant) return null;

      return {
        id: staff._id,
        role: staff.role,
        permissions: staff.permissions,
        is_active: staff.is_active,
        restaurant_id: staff.restaurant_id,
        user_id: staff.user_id,
        restaurant: {
          id: restaurant._id,
          name: restaurant.name,
          slug: restaurant.slug,
          description: restaurant.description ?? null,
          logo_url: restaurant.logo_url ?? null,
          is_active: restaurant.is_active,
        },
      };
    });

    const staffResults = await Promise.all(staffRestaurantsPromises);
    const activeStaffRestaurants = staffResults.filter(
      (r): r is NonNullable<typeof r> => r !== null
    );

    const ownedCount = ownedRestaurants.length;
    const activeStaffCount = activeStaffRestaurants.length;

    return {
      // Current user data (replaces getCurrentUser)
      user: {
        _id: user._id,
        id: user._id, // Alias for _id for compatibility with frontend comparisons
        clerk_id: user.clerk_id,
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        avatar_url: user.avatar_url ?? null,
        phone: user.phone ?? null,
        role: user.role,
        is_active: user.is_active,
        created_at: user.created_at,
        updated_at: user.updated_at,
      },

      // Profile data (replaces getUserProfile)
      profile: {
        id: user._id,
        first_name: user.first_name,
        last_name: user.last_name,
        email: user.email,
        avatar_url: user.avatar_url ?? null,
        phone: user.phone ?? null,
        role: user.role,
        created_at: user.created_at,
        updated_at: user.updated_at,
      },

      // Preferences (replaces getUserPreferences)
      preferences: {
        theme_preference: user.theme_preference ?? null,
        language_preference: user.language_preference ?? null,
        timezone_preference: user.timezone_preference ?? null,
        currency_preference: user.currency_preference ?? null,
        notification_preferences: user.notification_preferences ?? null,
      },

      // Restaurant roles (replaces getUserRestaurantRoles)
      restaurantRoles: {
        owned: ownedRestaurants.map((r) => ({
          id: r._id,
          name: r.name,
          slug: r.slug,
          description: r.description ?? null,
          logo_url: r.logo_url ?? null,
          is_active: r.is_active,
        })),
        staff: activeStaffRestaurants,
      },

      // Staff membership status
      hasStaffMemberships: ownedCount > 0 || activeStaffCount > 0,
      staffMembershipsCount: ownedCount + activeStaffCount,

      // Inactive staff memberships info
      hasInactiveStaffMemberships: inactiveStaffRecords.length > 0,
      inactiveStaffMembershipsCount: inactiveStaffRecords.length,
    };
  },
});

// =============================================================================
// User Profile Mutations
// =============================================================================

/**
 * Update the current user's profile information.
 *
 * Note: Email changes must be done through Clerk's UI (handles verification).
 *
 * @param first_name - Optional new first name
 * @param last_name - Optional new last name
 * @param phone - Optional new phone number
 * @param avatar_url - Optional new avatar URL (can be null to clear)
 * @returns The updated user document
 * @throws ConvexError if not authenticated or user not found
 */
export const updateUserProfile = mutation({
  args: {
    first_name: v.optional(v.string()),
    last_name: v.optional(v.string()),
    phone: v.optional(v.string()),
    avatar_url: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    // Build update object with only provided fields
    const updates: Record<string, unknown> = {
      updated_at: Date.now(),
    };

    if (args.first_name !== undefined) {
      updates.first_name = args.first_name;
    }
    if (args.last_name !== undefined) {
      updates.last_name = args.last_name;
    }
    if (args.phone !== undefined) {
      updates.phone = args.phone;
    }
    if (args.avatar_url !== undefined) {
      updates.avatar_url = args.avatar_url ?? undefined;
    }

    await ctx.db.patch(user._id, updates);

    // Return updated user
    const updatedUser = await ctx.db.get(user._id);
    return updatedUser;
  },
});

/**
 * Update the current user's preferences.
 *
 * @param theme_preference - Optional theme preference ('light' or 'dark')
 * @param language_preference - Optional language preference ('es', 'en', 'fr', 'it')
 * @param timezone_preference - Optional timezone string
 * @param currency_preference - Optional currency code string
 * @param notification_preferences - Optional notification settings
 * @returns The updated user document
 * @throws ConvexError if not authenticated or user not found
 */
export const updateUserPreferences = mutation({
  args: {
    theme_preference: v.optional(themePreferenceValidator),
    language_preference: v.optional(languagePreferenceValidator),
    timezone_preference: v.optional(v.string()),
    currency_preference: v.optional(v.string()),
    notification_preferences: v.optional(notificationPreferencesValidator),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    // Build update object with only provided fields
    const updates: Record<string, unknown> = {
      updated_at: Date.now(),
    };

    if (args.theme_preference !== undefined) {
      updates.theme_preference = args.theme_preference;
    }
    if (args.language_preference !== undefined) {
      updates.language_preference = args.language_preference;
    }
    if (args.timezone_preference !== undefined) {
      updates.timezone_preference = args.timezone_preference;
    }
    if (args.currency_preference !== undefined) {
      updates.currency_preference = args.currency_preference;
    }
    if (args.notification_preferences !== undefined) {
      updates.notification_preferences = args.notification_preferences;
    }

    await ctx.db.patch(user._id, updates);

    // Return updated user
    const updatedUser = await ctx.db.get(user._id);
    return updatedUser;
  },
});

// =============================================================================
// Public Queries (no auth required)
// =============================================================================

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function generateDataSubjectRequestReference(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return `DSR-${toHex(bytes).slice(0, 12).toUpperCase()}`;
}

/**
 * Check if an email exists in the database.
 *
 * This is a public query used for pre-signup validation to prevent
 * creating a Clerk account when the email already exists in the database.
 *
 * @param email - The email address to check
 * @returns Object with 'exists' boolean
 */
export const checkEmailExists = mutation({
  args: {
    email: v.string(),
  },
  handler: async (ctx, args) => {
    const normalizedEmail = args.email.trim().toLowerCase();
    if (!normalizedEmail) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Email is required",
      });
    }

    await enforceRateLimit(ctx, {
      scope: "users.checkEmailExists.global",
      key: "global",
      maxAttempts: 120,
      windowMs: 10 * 60 * 1000,
      blockMs: 10 * 60 * 1000,
      metadata: { endpoint: "users.checkEmailExists" },
    });

    await enforceRateLimit(ctx, {
      scope: "users.checkEmailExists.target",
      key: normalizedEmail,
      maxAttempts: 8,
      windowMs: 60 * 60 * 1000,
      blockMs: 60 * 60 * 1000,
      metadata: { endpoint: "users.checkEmailExists" },
    });

    // Neutral response to avoid account enumeration.
    // Sign-up flow should rely on Clerk errors (e.g. identifier already exists).
    return { exists: false };
  },
});

// =============================================================================
// Legal Acceptance Evidence
// =============================================================================

/**
 * Get the latest legal acceptance evidence for the current user.
 */
export const getMyLegalAcceptanceEvidence = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireCurrentUser(ctx);

    const events = await ctx.db
      .query("legal_acceptance_events")
      .withIndex("by_user_id", (q) => q.eq("user_id", user._id))
      .collect();

    if (events.length === 0) {
      return null;
    }

    const latest = events.sort((a, b) => b.accepted_at - a.accepted_at)[0];
    return {
      email: latest.email,
      accepted: latest.accepted,
      acceptanceType: latest.acceptance_type,
      policyVersion: latest.policy_version,
      locale: latest.locale,
      sourceFlow: latest.source_flow,
      legalTextChecksum: latest.legal_text_checksum,
      acceptedAt: latest.accepted_at,
    };
  },
});

// =============================================================================
// Data Subject Request (DSAR) Workflow
// =============================================================================

/**
 * Submit a new data subject request (GDPR/LOPDGDD rights intake).
 */
export const submitDataSubjectRequest = mutation({
  args: {
    email: v.string(),
    requestType: v.union(
      v.literal("access"),
      v.literal("rectification"),
      v.literal("erasure"),
      v.literal("portability"),
      v.literal("restriction"),
      v.literal("objection")
    ),
    details: v.optional(v.string()),
    locale: v.optional(v.string()),
    restaurantId: v.optional(v.id("restaurants")),
  },
  handler: async (ctx, args) => {
    const normalizedEmail = args.email.trim().toLowerCase();
    if (!normalizedEmail) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Email is required",
      });
    }

    await enforceRateLimit(ctx, {
      scope: "users.submitDataSubjectRequest.global",
      key: "global",
      maxAttempts: 120,
      windowMs: 10 * 60 * 1000,
      blockMs: 10 * 60 * 1000,
      metadata: { endpoint: "users.submitDataSubjectRequest" },
    });

    await enforceRateLimit(ctx, {
      scope: "users.submitDataSubjectRequest.email",
      key: normalizedEmail,
      maxAttempts: 6,
      windowMs: 24 * 60 * 60 * 1000,
      blockMs: 24 * 60 * 60 * 1000,
      metadata: { endpoint: "users.submitDataSubjectRequest" },
    });

    const existingUser = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
      .unique();

    const now = Date.now();
    const dueAt = now + 30 * 24 * 60 * 60 * 1000;
    const requestReference = generateDataSubjectRequestReference();

    const requestId = await ctx.db.insert("data_subject_requests", {
      request_reference: requestReference,
      request_type: args.requestType,
      status: "received",
      email: normalizedEmail,
      user_id: existingUser?._id,
      restaurant_id: args.restaurantId,
      locale: args.locale,
      details: args.details?.trim() || undefined,
      due_at: dueAt,
      created_at: now,
      updated_at: now,
    });

    await ctx.db.insert("data_subject_request_events", {
      request_id: requestId,
      actor_user_id: existingUser?._id,
      event_type: "submitted",
      metadata: {
        source: "self_service",
      },
      created_at: now,
    });

    return {
      requestId,
      requestReference,
      status: "received" as const,
      dueAt,
    };
  },
});

/**
 * Public status lookup for a submitted data subject request.
 */
export const getDataSubjectRequestStatus = query({
  args: {
    requestReference: v.string(),
    email: v.string(),
  },
  handler: async (ctx, args) => {
    const normalizedEmail = args.email.trim().toLowerCase();
    const request = await ctx.db
      .query("data_subject_requests")
      .withIndex("by_reference", (q) => q.eq("request_reference", args.requestReference))
      .unique();

    if (!request || request.email !== normalizedEmail) {
      return null;
    }

    return {
      requestReference: request.request_reference,
      requestType: request.request_type,
      status: request.status,
      dueAt: request.due_at,
      completedAt: request.completed_at ?? null,
      updatedAt: request.updated_at,
    };
  },
});

/**
 * List DSAR requests for a restaurant (settings permission required).
 */
export const listDataSubjectRequests = query({
  args: {
    restaurantId: v.id("restaurants"),
    status: v.optional(
      v.union(
        v.literal("received"),
        v.literal("identity_verification_required"),
        v.literal("in_progress"),
        v.literal("completed"),
        v.literal("rejected")
      )
    ),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "settings");

    const limit = Math.min(Math.max(args.limit ?? 100, 1), 500);
    const requests = await ctx.db
      .query("data_subject_requests")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();

    const filtered = requests
      .filter((request) => (args.status ? request.status === args.status : true))
      .sort((a, b) => b.created_at - a.created_at)
      .slice(0, limit);

    return filtered.map((request) => ({
      id: request._id,
      requestReference: request.request_reference,
      requestType: request.request_type,
      status: request.status,
      email: request.email,
      dueAt: request.due_at,
      completedAt: request.completed_at ?? null,
      legalHoldActive: request.legal_hold_active ?? false,
      createdAt: request.created_at,
      updatedAt: request.updated_at,
    }));
  },
});

/**
 * Update DSAR lifecycle state and append an audit event.
 */
export const updateDataSubjectRequest = mutation({
  args: {
    requestId: v.id("data_subject_requests"),
    restaurantId: v.id("restaurants"),
    status: v.union(
      v.literal("received"),
      v.literal("identity_verification_required"),
      v.literal("in_progress"),
      v.literal("completed"),
      v.literal("rejected")
    ),
    notes: v.optional(v.string()),
    responseSummary: v.optional(v.string()),
    rejectionReason: v.optional(v.string()),
    verificationMethod: v.optional(v.string()),
    legalHoldActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { user } = await requirePermission(ctx, args.restaurantId, "settings");

    const request = await ctx.db.get(args.requestId);
    if (!request) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Data subject request not found",
      });
    }

    if (request.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Not authorized to update this request",
      });
    }

    const now = Date.now();
    const patch: {
      status: typeof args.status;
      updated_at: number;
      response_summary?: string;
      rejection_reason?: string;
      verification_method?: string;
      identity_verified_at?: number;
      completed_at?: number;
      legal_hold_active?: boolean;
    } = {
      status: args.status,
      updated_at: now,
    };

    if (args.responseSummary !== undefined) {
      patch.response_summary = args.responseSummary.trim() || undefined;
    }
    if (args.rejectionReason !== undefined) {
      patch.rejection_reason = args.rejectionReason.trim() || undefined;
    }
    if (args.verificationMethod !== undefined) {
      patch.verification_method = args.verificationMethod.trim() || undefined;
      patch.identity_verified_at = args.verificationMethod ? now : undefined;
    }
    if (args.status === "completed") {
      patch.completed_at = now;
    }
    if (args.legalHoldActive !== undefined) {
      patch.legal_hold_active = args.legalHoldActive;
    }

    await ctx.db.patch(args.requestId, patch);

    await ctx.db.insert("data_subject_request_events", {
      request_id: args.requestId,
      actor_user_id: user._id,
      event_type: "status_updated",
      notes: args.notes?.trim() || undefined,
      metadata: {
        nextStatus: args.status,
      },
      created_at: now,
    });

    return {
      success: true,
      requestId: args.requestId,
      status: args.status,
    };
  },
});

// =============================================================================
// Retention Framework (MVP)
// =============================================================================

/**
 * Create or update a retention policy for a restaurant/table pair.
 */
export const upsertRetentionPolicy = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    tableName: v.string(),
    purpose: v.string(),
    retentionDays: v.number(),
    action: v.union(v.literal("delete"), v.literal("anonymize")),
    isActive: v.boolean(),
    legalHoldExempt: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { user } = await requirePermission(ctx, args.restaurantId, "settings");

    if (args.retentionDays < 1) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Retention days must be greater than zero",
      });
    }

    const now = Date.now();
    const existing = await ctx.db
      .query("retention_policies")
      .withIndex("by_restaurant_and_table", (q) =>
        q.eq("restaurant_id", args.restaurantId).eq("table_name", args.tableName)
      )
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        purpose: args.purpose.trim(),
        retention_days: Math.floor(args.retentionDays),
        action: args.action,
        is_active: args.isActive,
        legal_hold_exempt: args.legalHoldExempt,
        updated_by: user._id,
        updated_at: now,
      });
      return { policyId: existing._id, updated: true };
    }

    const policyId = await ctx.db.insert("retention_policies", {
      restaurant_id: args.restaurantId,
      table_name: args.tableName,
      purpose: args.purpose.trim(),
      retention_days: Math.floor(args.retentionDays),
      action: args.action,
      is_active: args.isActive,
      legal_hold_exempt: args.legalHoldExempt,
      created_by: user._id,
      updated_by: user._id,
      created_at: now,
      updated_at: now,
    });

    return { policyId, updated: false };
  },
});

/**
 * List configured retention policies for a restaurant.
 */
export const listRetentionPolicies = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "settings");

    const policies = await ctx.db
      .query("retention_policies")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();

    return policies
      .sort((a, b) => a.table_name.localeCompare(b.table_name))
      .map((policy) => ({
        id: policy._id,
        tableName: policy.table_name,
        purpose: policy.purpose,
        retentionDays: policy.retention_days,
        action: policy.action,
        isActive: policy.is_active,
        legalHoldExempt: policy.legal_hold_exempt ?? false,
        updatedAt: policy.updated_at,
      }));
  },
});

/**
 * Execute retention policies (dry-run or apply) and store execution evidence.
 *
 * MVP scope intentionally limits operations to `data_subject_requests`.
 */
export const runRetentionJob = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    mode: v.union(v.literal("dry_run"), v.literal("execute")),
  },
  handler: async (ctx, args) => {
    const { user } = await requirePermission(ctx, args.restaurantId, "settings");
    const now = Date.now();

    const policies = await ctx.db
      .query("retention_policies")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();

    const activePolicies = policies.filter((policy) => policy.is_active);
    const summary: Array<{
      policyId: Id<"retention_policies">;
      tableName: string;
      action: "delete" | "anonymize";
      candidates: number;
      processed: number;
      skippedReason?: string;
    }> = [];

    for (const policy of activePolicies) {
      if (policy.table_name !== "data_subject_requests") {
        summary.push({
          policyId: policy._id,
          tableName: policy.table_name,
          action: policy.action,
          candidates: 0,
          processed: 0,
          skippedReason: "unsupported_table_in_mvp",
        });
        continue;
      }

      const cutoff = now - policy.retention_days * 24 * 60 * 60 * 1000;
      const requests = await ctx.db
        .query("data_subject_requests")
        .withIndex("by_restaurant_id", (q) =>
          q.eq("restaurant_id", args.restaurantId)
        )
        .collect();

      const candidates = requests.filter(
        (request) =>
          request.created_at < cutoff &&
          request.legal_hold_active !== true &&
          (request.status === "completed" || request.status === "rejected")
      );

      let processed = 0;
      if (args.mode === "execute") {
        for (const request of candidates) {
          if (policy.action === "delete") {
            const events = await ctx.db
              .query("data_subject_request_events")
              .withIndex("by_request_id", (q) => q.eq("request_id", request._id))
              .collect();

            for (const event of events) {
              await ctx.db.delete(event._id);
            }
            await ctx.db.delete(request._id);
            processed += 1;
          } else {
            await ctx.db.patch(request._id, {
              email: `redacted+${request._id}@example.invalid`,
              details: undefined,
              response_summary: undefined,
              rejection_reason: undefined,
              updated_at: now,
            });
            processed += 1;
          }
        }
      }

      summary.push({
        policyId: policy._id,
        tableName: policy.table_name,
        action: policy.action,
        candidates: candidates.length,
        processed,
      });
    }

    await ctx.db.insert("retention_job_runs", {
      restaurant_id: args.restaurantId,
      mode: args.mode,
      status: "completed",
      summary,
      triggered_by: user._id,
      created_at: now,
    });

    return {
      success: true,
      mode: args.mode,
      policiesEvaluated: activePolicies.length,
      summary,
    };
  },
});

/**
 * Creates the signed-in person's Tasteo user from their Clerk session when the
 * Clerk webhook has not (a local backend Clerk cannot reach, or a webhook that
 * is late). Does nothing when the user already exists, so it is safe to call
 * on every sign-in alongside the webhook.
 */
export const ensureCurrentUser = mutation({
  args: {
    legalAcceptance: v.optional(
      v.object({
        accepted: v.boolean(),
        policyVersion: v.string(),
        locale: v.string(),
        sourceFlow: v.string(),
        legalTextChecksum: v.string(),
        acceptedAt: v.number(),
      })
    ),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new ConvexError({ code: "UNAUTHORIZED", message: "Sign in first" });
    }
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerk_id", identity.subject))
      .unique();
    if (existing) return { userId: existing._id, created: false };

    if (!identity.email) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "The sign-in token has no email. Add email to the Clerk JWT template named convex.",
      });
    }
    if (identity.emailVerified === false) {
      throw new ConvexError({ code: "EMAIL_NOT_VERIFIED", message: "Verify your email address first." });
    }

    const result = await createUserRecord(ctx, {
      clerkId: identity.subject,
      email: identity.email,
      firstName: identity.givenName ?? "",
      lastName: identity.familyName ?? "",
      phone: identity.phoneNumber ?? null,
      avatarUrl: identity.pictureUrl ?? null,
      invitationToken: null,
      legalAcceptance: args.legalAcceptance ?? null,
    });
    if (!result.success) {
      throw new ConvexError({ code: result.code ?? "CONFLICT", message: result.error ?? "Could not create the user" });
    }
    return { userId: result.userId, created: true };
  },
});

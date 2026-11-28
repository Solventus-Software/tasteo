/**
 * Internal Mutations for Clerk Webhook Processing
 *
 * These mutations are called by the HTTP action handler for Clerk webhooks.
 * They are internal (not exposed to clients) and don't require user authentication
 * since they're called by the webhook handler after signature verification.
 *
 * Security: These functions are only accessible from other Convex functions
 * (marked as `internal`), not from external clients.
 */

import { internalMutation, type MutationCtx } from "./lib/server";
import { v } from "convex/values";
import { Id } from "./_generated/dataModel";
import { findInvitationByRawToken } from "./lib/staffInvitationHandlers";
import { tenancy } from "./lib/domain";

// =============================================================================
// User Creation (user.created webhook)
// =============================================================================

/**
 * Create a new user from Clerk webhook.
 *
 * Handles:
 * - Duplicate email detection
 * - User record creation
 * - Staff invitation processing (if invitationToken provided)
 *
 * @param clerkId - Clerk user ID
 * @param email - User's email address
 * @param firstName - User's first name
 * @param lastName - User's last name
 * @param phone - Optional phone number
 * @param avatarUrl - Optional avatar URL
 * @param invitationToken - Optional staff invitation token
 */
export const createUser = internalMutation({
  args: {
    clerkId: v.string(),
    email: v.string(),
    firstName: v.string(),
    lastName: v.string(),
    phone: v.union(v.string(), v.null()),
    avatarUrl: v.union(v.string(), v.null()),
    invitationToken: v.union(v.string(), v.null()),
    legalAcceptance: v.union(
      v.object({
        accepted: v.boolean(),
        policyVersion: v.string(),
        locale: v.string(),
        sourceFlow: v.string(),
        legalTextChecksum: v.string(),
        acceptedAt: v.number(),
        metadata: v.optional(v.any()),
      }),
      v.null()
    ),
  },
  handler: async (ctx, args): Promise<CreateUserResult> => createUserRecord(ctx, args),
});

export type CreateUserArgs = {
  clerkId: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  avatarUrl: string | null;
  invitationToken: string | null;
  legalAcceptance: {
    accepted: boolean;
    policyVersion: string;
    locale: string;
    sourceFlow: string;
    legalTextChecksum: string;
    acceptedAt: number;
    metadata?: unknown;
  } | null;
};

/**
 * Creates the Convex user for a Clerk account. Shared by the Clerk webhook and
 * `users.ensureCurrentUser`, which covers installations the webhook cannot
 * reach (a local backend).
 */
export async function createUserRecord(ctx: MutationCtx, args: CreateUserArgs): Promise<CreateUserResult> {
  const normalizedEmail = args.email.trim().toLowerCase();

  // Already created for this Clerk account (the webhook and the sign-in
  // fallback can both arrive): nothing to do.
  const sameAccount = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerk_id", args.clerkId))
    .unique();
  if (sameAccount) {
    if (args.invitationToken) {
      try {
        await processInvitation(ctx, sameAccount._id, sameAccount.email, args.invitationToken);
      } catch (inviteProcessError) {
        console.error("❌ Error processing invitation:", inviteProcessError);
      }
    }
    return { success: true, userId: sameAccount._id };
  }

  // Check if email already exists in database
  if (normalizedEmail) {
    const existingUser = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
      .unique();

    if (existingUser) {
      console.error("❌ Email already exists in database:", {
        email: normalizedEmail,
        existingUserId: existingUser._id,
        existingClerkId: existingUser.clerk_id,
        newClerkId: args.clerkId,
      });

      return {
        success: false,
        error: "Email already exists in database",
        code: "DUPLICATE_EMAIL",
        details: {
          email: normalizedEmail,
          message: "A user with this email already exists in the system",
        },
      };
    }
  }

  const now = Date.now();

  // Create user in Convex
  const userId = await ctx.db.insert("users", {
    clerk_id: args.clerkId,
    email: normalizedEmail,
    first_name: args.firstName,
    last_name: args.lastName,
    phone: args.phone ?? undefined,
    avatar_url: args.avatarUrl ?? undefined,
    role: "restaurant_owner", // Default role for new signups (will be overridden if invitation exists)
    is_active: true,
    created_at: now,
    updated_at: now,
  });

  if (args.legalAcceptance) {
    await ctx.db.insert("legal_acceptance_events", {
      email: normalizedEmail,
      user_id: userId,
      acceptance_type: "terms_and_privacy",
      accepted: args.legalAcceptance.accepted,
      policy_version: args.legalAcceptance.policyVersion,
      locale: args.legalAcceptance.locale,
      source_flow: args.legalAcceptance.sourceFlow,
      legal_text_checksum: args.legalAcceptance.legalTextChecksum,
      accepted_at: args.legalAcceptance.acceptedAt,
      metadata: args.legalAcceptance.metadata,
      created_at: now,
    });
  }

  // Process invitation token if provided
  if (args.invitationToken) {

    try {
      await processInvitation(ctx, userId, normalizedEmail, args.invitationToken);
    } catch (inviteProcessError) {
      console.error("❌ Error processing invitation:", inviteProcessError);
      // Don't fail the user creation if invitation processing fails
    }
  }

  return {
    success: true,
    userId: userId,
  };
}

/**
 * Process a staff invitation for a newly created user.
 */
async function processInvitation(
  ctx: MutationCtx,
  userId: Id<"users">,
  userEmail: string,
  invitationToken: string
): Promise<void> {
  const normalizedToken = invitationToken.trim();
  if (!normalizedToken) {
    console.error("❌ Invalid invitation token");
    return;
  }

  const invitation = await findInvitationByRawToken(ctx, normalizedToken);

  if (!invitation) {
    console.error("❌ Invitation not found for token");
    return;
  }

  if (invitation.status !== "pending") {
    return;
  }

  // Verify email matches (case-insensitive)
  if (invitation.email.toLowerCase() !== userEmail.toLowerCase()) {
    return;
  }

  // Check if not expired
  const now = Date.now();
  if (invitation.expires_at < now) {
    return;
  }

  // Add user to restaurant_staff
  try {
    await ctx.db.insert("restaurant_staff", {
      user_id: userId,
      restaurant_id: invitation.restaurant_id,
      role: invitation.role,
      permissions: invitation.permissions,
      is_active: true,
      created_at: now,
      updated_at: now,
    });

    // Update user role to employee since they joined via invitation
    await ctx.db.patch(userId, {
      role: "employee",
      updated_at: now,
    });

    // Mark invitation as accepted
    await ctx.db.patch(invitation._id, {
      status: "accepted",
      accepted_at: now,
      updated_at: now,
    });
  } catch (staffError) {
    console.error("❌ Failed to add user to restaurant_staff:", staffError);
    throw staffError;
  }
}

// =============================================================================
// User Update (user.updated webhook)
// =============================================================================

/**
 * Update an existing user from Clerk webhook.
 *
 * @param clerkId - Clerk user ID
 * @param email - User's email address
 * @param firstName - User's first name
 * @param lastName - User's last name
 * @param phone - Optional phone number
 * @param avatarUrl - Optional avatar URL
 */
export const updateUser = internalMutation({
  args: {
    clerkId: v.string(),
    email: v.string(),
    firstName: v.union(v.string(), v.null()),
    lastName: v.union(v.string(), v.null()),
    phone: v.union(v.string(), v.null()),
    avatarUrl: v.union(v.string(), v.null()),
  },
  handler: async (ctx, args): Promise<UpdateUserResult> => {

    const normalizedEmail = args.email.trim().toLowerCase();
    const now = Date.now();

    // Find user by Clerk ID
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerk_id", args.clerkId))
      .unique();

    if (!user) {

      // Check if email already exists
      if (normalizedEmail) {
        const existingUser = await ctx.db
          .query("users")
          .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
          .unique();

        if (existingUser) {
          console.error("❌ Email already exists in database:", normalizedEmail);
          return {
            success: false,
            error: "Email already exists",
          };
        }
      }

      const userId = await ctx.db.insert("users", {
        clerk_id: args.clerkId,
        email: normalizedEmail,
        first_name: args.firstName ?? "",
        last_name: args.lastName ?? "",
        phone: args.phone ?? undefined,
        avatar_url: args.avatarUrl ?? undefined,
        role: "restaurant_owner",
        is_active: true,
        created_at: now,
        updated_at: now,
      });

      return {
        success: true,
        userId: userId,
      };
    }

    // Update existing user
    await ctx.db.patch(user._id, {
      email: normalizedEmail,
      first_name: args.firstName ?? user.first_name,
      last_name: args.lastName ?? user.last_name,
      phone: args.phone ?? undefined,
      avatar_url: args.avatarUrl ?? undefined,
      updated_at: now,
    });

    return {
      success: true,
      userId: user._id,
    };
  },
});

// =============================================================================
// User Deletion (user.deleted webhook)
// =============================================================================

/**
 * Delete a user from Clerk webhook.
 *
 * Note: In a production system, you might want to soft delete or anonymize
 * data instead of hard deleting due to data retention requirements.
 *
 * @param clerkId - Clerk user ID
 */
export const deleteUser = internalMutation({
  args: {
    clerkId: v.string(),
  },
  handler: async (ctx, args): Promise<DeleteUserResult> => {

    // Find user by Clerk ID
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerk_id", args.clerkId))
      .unique();

    if (!user) {
      console.error("❌ User not found for Clerk ID:", args.clerkId);
      // Return success even if user doesn't exist (idempotent)
      return {
        success: true,
        message: "User not found, nothing to delete",
      };
    }

    // Orders, shifts, invoices and audit rows reference the user: anonymize
    // and deactivate instead of deleting (spec 6.7 UserDeleted).
    await tenancy.deactivateUser(ctx, { userId: user._id, reason: "clerk_user_deleted" });

    return {
      success: true,
      userId: user._id,
    };
  },
});

// =============================================================================
// Type Definitions
// =============================================================================

interface CreateUserResult {
  success: boolean;
  userId?: Id<"users">;
  error?: string;
  code?: string;
  details?: {
    email: string;
    message: string;
  };
}

interface UpdateUserResult {
  success: boolean;
  userId?: Id<"users">;
  error?: string;
}

interface DeleteUserResult {
  success: boolean;
  userId?: Id<"users">;
  message?: string;
  error?: string;
}

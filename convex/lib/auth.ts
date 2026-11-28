/**
 * Convex Authentication Utilities
 *
 * This module provides helper functions for working with Clerk authentication
 * in Convex functions. It extracts user identity from the Convex auth context
 * and looks up users in the Convex database.
 *
 * @see https://docs.convex.dev/auth
 */

import {
  QueryCtx,
  MutationCtx,
  ActionCtx,
} from "../lib/server";
import { Doc, Id } from "../_generated/dataModel";
import { ConvexError } from "convex/values";

/**
 * Type alias for any Convex context that has auth capability
 */
type AuthCtx = QueryCtx | MutationCtx | ActionCtx;

/**
 * User identity returned from Clerk via Convex auth
 *
 * The Clerk JWT template provides these fields:
 * - subject: Clerk user ID (e.g., "user_abc123")
 * - tokenIdentifier: Unique identifier combining issuer and subject
 * - email, name, etc. from Clerk profile
 */
export interface ClerkUserIdentity {
  tokenIdentifier: string;
  subject: string; // This is the Clerk user ID
  issuer: string;
  name?: string;
  email?: string;
  pictureUrl?: string;
}

/**
 * Get the current user's Clerk identity from the auth context.
 *
 * This function retrieves the JWT claims from the authenticated request.
 * It does NOT query the database - use getCurrentUser() for that.
 *
 * @param ctx - The Convex function context (query, mutation, or action)
 * @returns The user identity from Clerk, or null if not authenticated
 *
 * @example
 * ```typescript
 * const identity = await getUserIdentity(ctx);
 * if (!identity) {
 *   throw new ConvexError("Not authenticated");
 * }
 * console.log(identity.subject); // Clerk user ID
 * console.log(identity.email); // User's email
 * ```
 */
export async function getUserIdentity(
  ctx: AuthCtx
): Promise<ClerkUserIdentity | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    return null;
  }

  return identity as ClerkUserIdentity;
}

/**
 * Get the current user's Clerk identity or throw if not authenticated.
 *
 * Use this in authenticated-only endpoints to get the identity
 * with a guaranteed non-null result.
 *
 * @param ctx - The Convex function context
 * @returns The user identity from Clerk
 * @throws ConvexError if not authenticated
 *
 * @example
 * ```typescript
 * const identity = await requireUserIdentity(ctx);
 * // identity is guaranteed to be non-null here
 * ```
 */
export async function requireUserIdentity(
  ctx: AuthCtx
): Promise<ClerkUserIdentity> {
  const identity = await getUserIdentity(ctx);
  if (!identity) {
    throw new ConvexError({
      code: "UNAUTHORIZED",
      message: "Authentication required",
    });
  }
  return identity;
}

/**
 * Get the current user record from the database by their Clerk ID.
 *
 * This queries the users table using the Clerk subject (user ID) from
 * the authenticated JWT.
 *
 * @param ctx - The Convex query or mutation context
 * @returns The user document from the database, or null if not found/authenticated
 *
 * @example
 * ```typescript
 * const user = await getCurrentUser(ctx);
 * if (!user) {
 *   // User is either not authenticated or not yet in database
 *   return null;
 * }
 * // Use user._id for queries, user.email, etc.
 * ```
 */
export async function getCurrentUser(
  ctx: QueryCtx | MutationCtx
): Promise<Doc<"users"> | null> {
  const identity = await getUserIdentity(ctx);
  if (!identity) {
    return null;
  }

  // Look up user by Clerk ID (stored as clerk_id in our schema)
  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerk_id", identity.subject))
    .unique();

  return user;
}

/**
 * Get the current user record or throw if not found/authenticated.
 *
 * Use this in endpoints that require a user record in the database
 * (not just JWT authentication).
 *
 * @param ctx - The Convex query or mutation context
 * @returns The user document from the database
 * @throws ConvexError if not authenticated or user not found
 *
 * @example
 * ```typescript
 * export const updateProfile = mutation({
 *   args: { name: v.string() },
 *   handler: async (ctx, args) => {
 *     const user = await requireCurrentUser(ctx);
 *     // User is guaranteed to exist
 *     await ctx.db.patch(user._id, { first_name: args.name });
 *   },
 * });
 * ```
 */
export async function requireCurrentUser(
  ctx: QueryCtx | MutationCtx
): Promise<Doc<"users">> {
  const identity = await requireUserIdentity(ctx);
  const user = await getCurrentUser(ctx);

  if (!user) {
    throw new ConvexError({
      code: "USER_NOT_FOUND",
      message: "User not found. Please try again in a moment or sign out and sign back in.",
    });
  }

  return user;
}

/**
 * Get a user by their internal Convex ID.
 *
 * @param ctx - The Convex query or mutation context
 * @param userId - The Convex user ID
 * @returns The user document, or null if not found
 */
export async function getUserById(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">
): Promise<Doc<"users"> | null> {
  return await ctx.db.get(userId);
}

/**
 * Get a user by their Clerk ID.
 *
 * @param ctx - The Convex query or mutation context
 * @param clerkId - The Clerk user ID (e.g., "user_abc123")
 * @returns The user document, or null if not found
 */
export async function getUserByClerkId(
  ctx: QueryCtx | MutationCtx,
  clerkId: string
): Promise<Doc<"users"> | null> {
  return await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerk_id", clerkId))
    .unique();
}

/**
 * Authentication-related Convex queries and mutations
 *
 * These functions allow the frontend to verify authentication status
 * and retrieve user information via Convex hooks.
 */

import { query } from "./lib/server";
import { getUserIdentity, getCurrentUser } from "./lib/auth";

/**
 * Get the current authenticated user's identity from Clerk.
 *
 * Returns the JWT claims including Clerk user ID, email, and name.
 * Returns null if not authenticated.
 *
 * Usage:
 * ```typescript
 * const identity = useQuery(api.auth.getIdentity);
 * ```
 */
export const getIdentity = query({
  args: {},
  handler: async (ctx) => {
    const identity = await getUserIdentity(ctx);

    if (!identity) {
      return null;
    }

    return {
      clerkId: identity.subject,
      tokenIdentifier: identity.tokenIdentifier,
      email: identity.email,
      name: identity.name,
      pictureUrl: identity.pictureUrl,
    };
  },
});

/**
 * Get the current authenticated user's database record.
 *
 * Returns the full user document from the users table.
 * Returns null if not authenticated or user not found in database.
 *
 * Usage:
 * ```typescript
 * const user = useQuery(api.auth.getCurrentUser);
 * ```
 */
export const getUser = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    return user;
  },
});

/**
 * Check if the current user is authenticated.
 *
 * A simple boolean check for authentication status.
 * More efficient than fetching full user data when you just need to know if logged in.
 *
 * Usage:
 * ```typescript
 * const isAuthenticated = useQuery(api.auth.isAuthenticated);
 * ```
 */
export const isAuthenticated = query({
  args: {},
  handler: async (ctx) => {
    const identity = await getUserIdentity(ctx);
    return identity !== null;
  },
});

/**
 * Check if the current user exists in the database.
 *
 * Returns true if the user is both authenticated AND has a record in the users table.
 * This is useful for checking if the Clerk webhook has processed the user creation.
 *
 * Usage:
 * ```typescript
 * const hasUserRecord = useQuery(api.auth.hasUserRecord);
 * ```
 */
export const hasUserRecord = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    return user !== null;
  },
});

/**
 * Convex Authentication Configuration for Clerk Integration
 *
 * This file configures Convex to accept JWTs from Clerk for authentication.
 * The JWT template in Clerk must be named "convex" (this is the applicationID).
 *
 * Setup requirements:
 * 1. In Clerk Dashboard → Configure → JWT Templates → Create "Convex" template
 * 2. Copy the Issuer URL from the JWT template (e.g., https://verb-noun-00.clerk.accounts.dev)
 * 3. Set CLERK_JWT_ISSUER_DOMAIN in the Convex dashboard environment variables
 *    (Settings → Environment Variables in the Convex dashboard)
 *
 * Note: This env var is read from the Convex dashboard, NOT from .env.local
 *
 * @see https://docs.convex.dev/auth/clerk
 */

import { AuthConfig } from "convex/server";

export default {
  providers: [
    {
      // The Clerk JWT template must be named "convex"
      // This is used by ConvexProviderWithClerk to fetch the correct token
      applicationID: "convex",
      // The Clerk Frontend API URL (issuer domain)
      // Set CLERK_JWT_ISSUER_DOMAIN in Convex dashboard Settings → Environment Variables
      // Format: https://verb-noun-00.clerk.accounts.dev (dev)
      // Format: https://clerk.yourdomain.com (prod)
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN!,
    },
  ],
} satisfies AuthConfig;

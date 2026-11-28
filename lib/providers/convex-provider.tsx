"use client";

import { ReactNode } from "react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { ConvexReactClient } from "convex/react";
import { useAuth } from "@clerk/nextjs";
import { EnsureConvexUser } from "./ensure-convex-user";

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;

if (!convexUrl) {
  throw new Error("NEXT_PUBLIC_CONVEX_URL environment variable is not set");
}

const convex = new ConvexReactClient(convexUrl);

interface ConvexClientProviderProps {
  children: ReactNode;
}

/**
 * Convex Provider with Clerk authentication integration.
 *
 * This provider wraps the app to provide Convex database access with
 * automatic authentication via Clerk. The useAuth hook from Clerk
 * provides the authentication state to Convex.
 *
 * Usage:
 * - Wrap inside ClerkProvider in the app layout
 * - Use useQuery, useMutation, useAction hooks from "convex/react" in components
 * - ctx.auth.getUserIdentity() is available in Convex functions for authenticated access
 */
export function ConvexClientProvider({ children }: ConvexClientProviderProps) {
  return (
    <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
      <EnsureConvexUser />
      {children}
    </ConvexProviderWithClerk>
  );
}

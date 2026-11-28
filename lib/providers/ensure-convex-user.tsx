"use client";

import { useEffect, useRef } from "react";
import { useUser } from "@clerk/nextjs";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

type LegalAcceptance = {
  accepted: boolean;
  policyVersion: string;
  locale: string;
  sourceFlow: string;
  legalTextChecksum: string;
  acceptedAt: number;
};

function legalAcceptanceFrom(metadata: unknown): LegalAcceptance | undefined {
  const value = (metadata as { legalAcceptance?: Record<string, unknown> } | undefined)?.legalAcceptance;
  if (!value) return undefined;
  const { accepted, policyVersion, locale, sourceFlow, legalTextChecksum, acceptedAt } = value;
  if (
    typeof accepted !== "boolean" ||
    typeof policyVersion !== "string" ||
    typeof locale !== "string" ||
    typeof sourceFlow !== "string" ||
    typeof legalTextChecksum !== "string" ||
    typeof acceptedAt !== "number"
  ) {
    return undefined;
  }
  return { accepted, policyVersion, locale, sourceFlow, legalTextChecksum, acceptedAt };
}

/**
 * After sign-in, creates the Tasteo user when the Clerk webhook has not
 * (a local backend Clerk cannot reach). Harmless when the webhook did.
 */
export function EnsureConvexUser() {
  const { isAuthenticated } = useConvexAuth();
  const { user } = useUser();
  const hasRecord = useQuery(api.auth.hasUserRecord, isAuthenticated ? {} : "skip");
  const ensureCurrentUser = useMutation(api.users.ensureCurrentUser);
  const attemptedFor = useRef<string | null>(null);

  useEffect(() => {
    if (hasRecord !== false || !user || attemptedFor.current === user.id) return;
    attemptedFor.current = user.id;
    ensureCurrentUser({ legalAcceptance: legalAcceptanceFrom(user.unsafeMetadata) }).catch((error) => {
      console.warn("Could not create the Tasteo user from the session:", error);
    });
  }, [hasRecord, user, ensureCurrentUser]);

  return null;
}

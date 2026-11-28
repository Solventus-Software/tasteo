import { ConvexError } from "convex/values";

const INVITATION_TOKEN_BYTES = 32;

function getInvitationTokenSecret(): string {
  const secret = process.env.INVITATION_TOKEN_SECRET ?? process.env.JWT_SECRET;
  if (!secret) {
    throw new ConvexError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Invitation token secret is not configured",
    });
  }
  return secret;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function generateInvitationToken(): string {
  const bytes = new Uint8Array(INVITATION_TOKEN_BYTES);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

export async function hashInvitationToken(token: string): Promise<string> {
  const normalizedToken = token.trim();
  if (!normalizedToken) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Invalid invitation token",
    });
  }

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(getInvitationTokenSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(normalizedToken)
  );

  return toHex(new Uint8Array(digest));
}

// ---------------------------------------------------------------------------
// Copyable links
//
// The emailed token is random and only its hash is stored, so it cannot be
// shown again. A copied link is derived instead from the invitation id and its
// `link_seed`: copying twice gives the same link, and neither copying nor an
// email retry breaks the other. Clearing the seed revokes it.
// ---------------------------------------------------------------------------

async function linkSignature(invitationId: string, seed: string): Promise<string> {
  return hashInvitationToken(`invitation-link:${invitationId}:${seed}`);
}

export async function invitationLinkToken(invitationId: string, seed: string): Promise<string> {
  return `${invitationId}.${await linkSignature(invitationId, seed)}`;
}

/** The invitation id a link token names, or null for an emailed token. */
export function linkTokenInvitationId(token: string): string | null {
  const dot = token.indexOf(".");
  return dot > 0 ? token.slice(0, dot) : null;
}

export async function isValidLinkToken(token: string, invitationId: string, seed: string | undefined): Promise<boolean> {
  if (!seed) return false;
  const expected = await invitationLinkToken(invitationId, seed);
  if (expected.length !== token.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  return difference === 0;
}

function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || process.env.BASE_URL || "http://localhost:3000";
}

export function staffInvitationUrl(token: string): string {
  const base = process.env.NEXT_PUBLIC_INVITE_ACCEPT_URL?.replace(/\/accept$/, "") || `${appUrl()}/invite`;
  return `${base}/accept?token=${encodeURIComponent(token)}`;
}

export function clientInvitationUrl(token: string): string {
  const url = process.env.NEXT_PUBLIC_CLIENT_OWNER_INVITE_ACCEPT_URL || `${appUrl()}/invite/client/accept`;
  return `${url}?token=${encodeURIComponent(token)}`;
}

import { ConvexError } from "convex/values";
import { MutationCtx } from "../lib/server";

export interface RateLimitConfig {
  scope: string;
  key: string;
  maxAttempts: number;
  windowMs: number;
  blockMs: number;
  metadata?: Record<string, unknown>;
}

export interface SecurityEventInput {
  eventType: string;
  scope?: string;
  key?: string;
  metadata?: Record<string, unknown>;
}

function getSecuritySecret(): string {
  const secret = process.env.SECURITY_EVENT_SECRET ?? process.env.JWT_SECRET;
  if (!secret) {
    throw new ConvexError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Security controls secret is not configured",
    });
  }
  return secret;
}

function normalizeKey(key: string): string {
  return key.trim().toLowerCase();
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function hashSecurityKey(key: string): Promise<string> {
  const normalized = normalizeKey(key);
  if (!normalized) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Invalid security key",
    });
  }

  const secret = getSecuritySecret();
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const digest = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    new TextEncoder().encode(normalized)
  );

  return toHex(new Uint8Array(digest));
}

export async function recordSecurityEvent(
  ctx: MutationCtx,
  input: SecurityEventInput
): Promise<void> {
  const keyHash = input.key ? await hashSecurityKey(input.key) : undefined;

  await ctx.db.insert("security_events", {
    event_type: input.eventType,
    scope: input.scope,
    key_hash: keyHash,
    metadata: input.metadata,
    created_at: Date.now(),
  });
}

export async function enforceRateLimit(
  ctx: MutationCtx,
  config: RateLimitConfig
): Promise<void> {
  const now = Date.now();
  const keyHash = await hashSecurityKey(config.key);

  const existing = await ctx.db
    .query("security_rate_limits")
    .withIndex("by_scope_and_key", (q) =>
      q.eq("scope", config.scope).eq("key_hash", keyHash)
    )
    .unique();

  if (!existing) {
    await ctx.db.insert("security_rate_limits", {
      scope: config.scope,
      key_hash: keyHash,
      status: "active",
      window_ms: config.windowMs,
      max_attempts: config.maxAttempts,
      count: 1,
      window_started_at: now,
      last_seen_at: now,
      created_at: now,
      updated_at: now,
    });
    return;
  }

  if (existing.blocked_until && existing.blocked_until > now) {
    await ctx.db.patch(existing._id, {
      last_seen_at: now,
      updated_at: now,
    });
    throw new ConvexError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many requests. Please try again later.",
    });
  }

  const shouldResetWindow = now - existing.window_started_at >= config.windowMs;
  const nextCount = shouldResetWindow ? 1 : existing.count + 1;
  const nextWindowStartedAt = shouldResetWindow ? now : existing.window_started_at;
  const shouldBlock = nextCount > config.maxAttempts;

  await ctx.db.patch(existing._id, {
    status: shouldBlock ? "blocked" : "active",
    window_ms: config.windowMs,
    max_attempts: config.maxAttempts,
    count: nextCount,
    window_started_at: nextWindowStartedAt,
    last_seen_at: now,
    blocked_until: shouldBlock ? now + config.blockMs : undefined,
    updated_at: now,
  });

  if (shouldBlock) {
    await recordSecurityEvent(ctx, {
      eventType: "rate_limit_blocked",
      scope: config.scope,
      key: config.key,
      metadata: {
        maxAttempts: config.maxAttempts,
        windowMs: config.windowMs,
        blockMs: config.blockMs,
        ...config.metadata,
      },
    });

    throw new ConvexError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many requests. Please try again later.",
    });
  }
}

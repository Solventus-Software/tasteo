import { ConvexError } from "convex/values";
import { ActionCtx, MutationCtx, QueryCtx } from "../lib/server";
import { Doc } from "../_generated/dataModel";
import { api } from "../_generated/api";
import { requireCurrentUser } from "./auth";

type DbCtx = QueryCtx | MutationCtx;

function normalizeEmail(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

export function getPlatformAdminAllowlist(): string[] {
  const raw = process.env.PLATFORM_ADMIN_EMAILS ?? "";
  if (!raw.trim()) return [];

  return raw
    .split(",")
    .map((entry) => normalizeEmail(entry))
    .filter((entry) => entry.length > 0);
}

export function isAllowlistedAdminEmail(email: string | null | undefined): boolean {
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  return getPlatformAdminAllowlist().includes(normalized);
}

export function hasPlatformAdminAccess(user: Doc<"users"> | null | undefined): boolean {
  if (!user) return false;

  const role = (user as any).platform_role as string | undefined;
  if (role === "platform_admin") {
    return true;
  }

  return isAllowlistedAdminEmail(user.email);
}

export async function requirePlatformAdmin(ctx: DbCtx): Promise<Doc<"users">> {
  const user = await requireCurrentUser(ctx);

  if (!hasPlatformAdminAccess(user)) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Platform admin access required",
    });
  }

  return user;
}

export async function requirePlatformAdminAction(ctx: ActionCtx): Promise<Doc<"users">> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError({
      code: "UNAUTHORIZED",
      message: "Authentication required",
    });
  }

  const user = (await ctx.runQuery(api.users.getCurrentUserQuery, {})) as Doc<"users"> | null;

  if (!user) {
    throw new ConvexError({
      code: "USER_NOT_FOUND",
      message: "User not found",
    });
  }

  if (!hasPlatformAdminAccess(user)) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Platform admin access required",
    });
  }

  return user;
}

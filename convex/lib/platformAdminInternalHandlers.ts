/* eslint-disable @typescript-eslint/no-explicit-any */

import { internalMutation, internalQuery, query } from "../lib/server";
import { v } from "convex/values";
import {
  PLATFORM_ADMIN_AUDIT_TABLE,
  findClientInviteByRawToken,
  formatClientInvitePublicView,
} from "./platformAdminCore";

export const getClientInviteByToken = query({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => {
    const invite = await findClientInviteByRawToken(ctx, args.token);
    if (!invite) return null;
    return await formatClientInvitePublicView(ctx, invite);
  },
});

export const recordAuditLogInternal = internalMutation({
  args: {
    actorUserId: v.id("users"),
    action: v.string(),
    targetType: v.string(),
    targetId: v.optional(v.string()),
    reason: v.optional(v.string()),
    before: v.optional(v.any()),
    after: v.optional(v.any()),
    metadata: v.optional(v.any()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert(PLATFORM_ADMIN_AUDIT_TABLE, {
      actor_user_id: args.actorUserId,
      action: args.action,
      target_type: args.targetType,
      target_id: args.targetId,
      reason: args.reason,
      before: args.before,
      after: args.after,
      metadata: args.metadata,
      created_at: Date.now(),
    } as any);
  },
});

export const getCurrentUserForAction = internalQuery({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    return await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerk_id", identity.subject))
      .unique();
  },
});

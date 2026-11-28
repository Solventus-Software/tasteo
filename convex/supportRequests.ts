/* eslint-disable @typescript-eslint/no-explicit-any */

import { recordSupportRequest } from "./lib/domain";
import { mutation, query } from "./lib/server";
import { ConvexError, v } from "convex/values";
import { requireRestaurantAccess } from "./lib/permissions";

const SUPPORT_REQUESTS_TABLE = "restaurant_support_requests" as any;
const SUPPORT_REQUEST_EVENTS_TABLE = "restaurant_support_request_events" as any;
const PLATFORM_ADMIN_AUDIT_TABLE = "platform_admin_audit_logs" as any;

function assertSupportRequesterRole(role: string) {
  if (role !== "restaurant_owner" && role !== "admin") {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Only restaurant owners or admins can manage support requests",
    });
  }
}

async function requireRestaurantSupportAccess(ctx: any, restaurantId: any) {
  const access = await requireRestaurantAccess(ctx, restaurantId);
  assertSupportRequesterRole(access.role);
  return access;
}

function normalizeSearch(value: string | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

export const listRequests = query({
  args: {
    restaurantId: v.id("restaurants"),
    status: v.optional(
      v.union(
        v.literal("all"),
        v.literal("open"),
        v.literal("triaged"),
        v.literal("planned"),
        v.literal("in_progress"),
        v.literal("resolved"),
        v.literal("closed")
      )
    ),
    category: v.optional(
      v.union(v.literal("all"), v.literal("bug"), v.literal("question"), v.literal("feature"))
    ),
    search: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireRestaurantSupportAccess(ctx, args.restaurantId);

    const normalizedSearch = normalizeSearch(args.search);
    const limit = Math.min(Math.max(args.limit ?? 50, 1), 200);

    const requests = (await ctx.db
      .query(SUPPORT_REQUESTS_TABLE)
      .withIndex("by_restaurant_id", (q: any) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .order("desc")
      .take(250)) as any[];

    const filtered = requests
      .filter((request) => {
        if (args.status && args.status !== "all" && request.status !== args.status) return false;
        if (args.category && args.category !== "all" && request.category !== args.category) return false;

        if (!normalizedSearch) return true;

        return [request.subject, request.body, request.category]
          .join(" ")
          .toLowerCase()
          .includes(normalizedSearch);
      })
      .slice(0, limit);

    const requesterIds = [...new Set(filtered.map((request) => request.requester_user_id))];
    const requesterRows = await Promise.all(requesterIds.map((userId) => ctx.db.get(userId)));
    const requesterMap = new Map<string, any>();
    requesterIds.forEach((userId, index) => {
      requesterMap.set(String(userId), requesterRows[index]);
    });

    return filtered.map((request) => ({
      ...request,
      requester: requesterMap.get(String(request.requester_user_id))
        ? {
            _id: requesterMap.get(String(request.requester_user_id))._id,
            email: requesterMap.get(String(request.requester_user_id)).email,
            first_name: requesterMap.get(String(request.requester_user_id)).first_name,
            last_name: requesterMap.get(String(request.requester_user_id)).last_name,
          }
        : null,
    }));
  },
});

export const getRequestDetail = query({
  args: {
    restaurantId: v.id("restaurants"),
    requestId: v.id("restaurant_support_requests"),
  },
  handler: async (ctx, args) => {
    await requireRestaurantSupportAccess(ctx, args.restaurantId);

    const request = (await ctx.db.get(args.requestId as any)) as any;
    if (!request || request.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Support request not found",
      });
    }

    const requester = (await ctx.db.get(request.requester_user_id)) as any;

    const events = (await ctx.db
      .query(SUPPORT_REQUEST_EVENTS_TABLE)
      .withIndex("by_request_and_created", (q: any) => q.eq("request_id", args.requestId))
      .order("asc")
      .collect()) as any[];

    const visibleEvents = events.filter((event) => event.visibility !== "internal");
    const actorIds = [...new Set(visibleEvents.map((event) => event.actor_user_id).filter(Boolean))];
    const actorRows = await Promise.all(actorIds.map((userId) => ctx.db.get(userId)));
    const actorMap = new Map<string, any>();
    actorIds.forEach((userId, index) => {
      actorMap.set(String(userId), actorRows[index]);
    });

    return {
      request,
      requester: requester
        ? {
            _id: requester._id,
            email: requester.email,
            first_name: requester.first_name,
            last_name: requester.last_name,
          }
        : null,
      events: visibleEvents.map((event) => ({
        ...event,
        actor:
          event.actor_user_id && actorMap.get(String(event.actor_user_id))
            ? {
                _id: actorMap.get(String(event.actor_user_id))._id,
                email: actorMap.get(String(event.actor_user_id)).email,
                first_name: actorMap.get(String(event.actor_user_id)).first_name,
                last_name: actorMap.get(String(event.actor_user_id)).last_name,
              }
            : null,
      })),
    };
  },
});

export const createRequest = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    category: v.union(v.literal("bug"), v.literal("question"), v.literal("feature")),
    subject: v.string(),
    body: v.string(),
    attachments: v.optional(v.array(v.any())),
  },
  handler: async (ctx, args) => {
    const access = await requireRestaurantSupportAccess(ctx, args.restaurantId);
    const now = Date.now();

    const subject = args.subject.trim();
    const body = args.body.trim();
    if (!subject || !body) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Subject and body are required",
      });
    }

    const requestId = await ctx.db.insert(SUPPORT_REQUESTS_TABLE, {
      restaurant_id: args.restaurantId,
      requester_user_id: access.user._id,
      category: args.category,
      subject,
      body,
      status: "open",
      priority: "normal",
      last_event_at: now,
      created_at: now,
      updated_at: now,
    });

    await ctx.db.insert(SUPPORT_REQUEST_EVENTS_TABLE, {
      request_id: requestId,
      actor_user_id: access.user._id,
      actor_type: "restaurant_user",
      event_type: "created",
      visibility: "restaurant",
      body,
      attachments: args.attachments,
      metadata: {
        category: args.category,
        subject,
      },
      created_at: now,
    });

    await ctx.db.insert(PLATFORM_ADMIN_AUDIT_TABLE, {
      actor_user_id: access.user._id,
      action: "restaurant_support_request_created",
      target_type: "support_request",
      target_id: String(requestId),
      after: {
        restaurantId: args.restaurantId,
        category: args.category,
        subject,
      },
      created_at: now,
    });

    await recordSupportRequest(ctx, {
      requestId,
      restaurantId: args.restaurantId,
      actor: { kind: "user", userId: access.user._id },
    });

    return {
      requestId,
      status: "open",
      category: args.category,
      subject,
    };
  },
});

export const addRequestComment = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    requestId: v.id("restaurant_support_requests"),
    body: v.string(),
    attachments: v.optional(v.array(v.any())),
  },
  handler: async (ctx, args) => {
    const access = await requireRestaurantSupportAccess(ctx, args.restaurantId);
    const now = Date.now();

    const request = (await ctx.db.get(args.requestId as any)) as any;
    if (!request || request.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Support request not found",
      });
    }

    const body = args.body.trim();
    if (!body) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Comment body is required",
      });
    }

    await ctx.db.insert(SUPPORT_REQUEST_EVENTS_TABLE, {
      request_id: args.requestId,
      actor_user_id: access.user._id,
      actor_type: "restaurant_user",
      event_type: "comment",
      visibility: "restaurant",
      body,
      attachments: args.attachments,
      created_at: now,
    });

    await ctx.db.patch(args.requestId as any, {
      last_event_at: now,
      updated_at: now,
    });

    await ctx.db.insert(PLATFORM_ADMIN_AUDIT_TABLE, {
      actor_user_id: access.user._id,
      action: "restaurant_support_request_comment_added",
      target_type: "support_request",
      target_id: String(args.requestId),
      metadata: {
        restaurantId: args.restaurantId,
      },
      created_at: now,
    });

    return {
      success: true,
    };
  },
});

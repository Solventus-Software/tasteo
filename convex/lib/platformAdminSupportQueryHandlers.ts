/* eslint-disable @typescript-eslint/no-explicit-any */

import { query } from "../lib/server";
import { ConvexError, v } from "convex/values";
import { requirePlatformAdmin } from "./platformAdmin";
import { minuteBucketStart } from "./telemetry";
import {
  SUPPORT_REQUESTS_TABLE,
  SUPPORT_REQUEST_EVENTS_TABLE,
  clampLimit,
  matchesCursor,
  normalizeSearch,
  toCursorValue,
} from "./platformAdminCore";

export const listSupportRequests = query({
  args: {
    search: v.optional(v.string()),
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
    restaurantId: v.optional(v.id("restaurants")),
    createdFrom: v.optional(v.number()),
    createdTo: v.optional(v.number()),
    limit: v.optional(v.number()),
    cursor: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);

    const normalizedSearch = normalizeSearch(args.search);
    const requests = (await ctx.db.query(SUPPORT_REQUESTS_TABLE).collect()) as any[];

    const filtered = requests
      .filter((request) => {
        if (args.status && args.status !== "all" && request.status !== args.status) {
          return false;
        }
        if (args.category && args.category !== "all" && request.category !== args.category) {
          return false;
        }
        if (args.restaurantId && request.restaurant_id !== args.restaurantId) {
          return false;
        }
        if (args.createdFrom !== undefined && request.created_at < args.createdFrom) {
          return false;
        }
        if (args.createdTo !== undefined && request.created_at > args.createdTo) {
          return false;
        }

        if (!normalizedSearch) return true;
        return [request.subject, request.body, request.category]
          .join(" ")
          .toLowerCase()
          .includes(normalizedSearch);
      })
      .sort((a, b) => b.created_at - a.created_at);

    const restaurantIds = [...new Set(filtered.map((request) => request.restaurant_id))];
    const requesterIds = [...new Set(filtered.map((request) => request.requester_user_id))];

    const [restaurantRows, requesterRows] = await Promise.all([
      Promise.all(restaurantIds.map((id) => ctx.db.get(id))),
      Promise.all(requesterIds.map((id) => ctx.db.get(id))),
    ]);

    const restaurantMap = new Map<string, any>();
    restaurantIds.forEach((id, index) => {
      restaurantMap.set(String(id), restaurantRows[index]);
    });

    const requesterMap = new Map<string, any>();
    requesterIds.forEach((id, index) => {
      requesterMap.set(String(id), requesterRows[index]);
    });

    const rows = filtered.map((request) => ({
      ...request,
      restaurant: restaurantMap.get(String(request.restaurant_id))
        ? {
            _id: restaurantMap.get(String(request.restaurant_id))._id,
            name: restaurantMap.get(String(request.restaurant_id)).name,
            slug: restaurantMap.get(String(request.restaurant_id)).slug,
          }
        : null,
      requester: requesterMap.get(String(request.requester_user_id))
        ? {
            _id: requesterMap.get(String(request.requester_user_id))._id,
            email: requesterMap.get(String(request.requester_user_id)).email,
            first_name: requesterMap.get(String(request.requester_user_id)).first_name,
            last_name: requesterMap.get(String(request.requester_user_id)).last_name,
          }
        : null,
    }));

    const limit = clampLimit(args.limit);
    const startIndex = matchesCursor(rows as Array<{ _id: string }>, toCursorValue(args.cursor));
    const page = rows.slice(startIndex, startIndex + limit);
    const nextCursor = startIndex + limit < rows.length ? String(page[page.length - 1]?._id) : null;

    return {
      items: page,
      totalCount: rows.length,
      nextCursor,
    };
  },
});

export const getSupportRequestDetail = query({
  args: {
    requestId: v.id("restaurant_support_requests"),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);

    const request = (await ctx.db.get(args.requestId as any)) as any;
    if (!request) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Support request not found",
      });
    }

    const [restaurant, requester] = (await Promise.all([
      ctx.db.get(request.restaurant_id),
      ctx.db.get(request.requester_user_id),
    ])) as any[];

    const events = (await ctx.db
      .query(SUPPORT_REQUEST_EVENTS_TABLE)
      .withIndex("by_request_and_created", (q: any) => q.eq("request_id", args.requestId))
      .order("asc")
      .collect()) as any[];

    const actorIds = [...new Set(events.map((event) => event.actor_user_id).filter(Boolean))];
    const actorRows = await Promise.all(actorIds.map((id) => ctx.db.get(id)));
    const actorMap = new Map<string, any>();
    actorIds.forEach((id, index) => {
      actorMap.set(String(id), actorRows[index]);
    });

    const lastHour = Date.now() - 60 * 60 * 1000;
    const recentRequestMetrics = (await ctx.db
      .query("platform_request_minute_metrics" as any)
      .withIndex("by_restaurant_and_minute", (q: any) =>
        q.eq("restaurant_id", request.restaurant_id).gte("minute_bucket", minuteBucketStart(lastHour))
      )
      .collect()) as any[];

    const technicalSummary = recentRequestMetrics.reduce(
      (acc, row) => {
        acc.requestCount += row.request_count ?? 0;
        acc.errorCount += row.error_count ?? 0;
        acc.totalDuration += row.total_duration_ms ?? 0;
        return acc;
      },
      { requestCount: 0, errorCount: 0, totalDuration: 0 }
    );

    return {
      request,
      restaurant: restaurant
        ? {
            _id: restaurant._id,
            name: restaurant.name,
            slug: restaurant.slug,
          }
        : null,
      requester: requester
        ? {
            _id: requester._id,
            email: requester.email,
            first_name: requester.first_name,
            last_name: requester.last_name,
          }
        : null,
      events: events.map((event) => ({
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
      technicalSummary: {
        ...technicalSummary,
        avgCompletionMs:
          technicalSummary.requestCount > 0
            ? technicalSummary.totalDuration / technicalSummary.requestCount
            : null,
        errorRate:
          technicalSummary.requestCount > 0
            ? technicalSummary.errorCount / technicalSummary.requestCount
            : 0,
      },
    };
  },
});

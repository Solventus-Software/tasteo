/* eslint-disable @typescript-eslint/no-explicit-any */

import { recordSupportRequest } from "./domain";
import { mutation, query } from "../lib/server";
import { tenancy } from "./domain";
import { ConvexError, v } from "convex/values";
import { Doc, Id } from "../_generated/dataModel";
import {
  orderTypeValidator,
  orderStatusValidator,
  paymentStatusValidator,
} from "../schema";
import {
  hasPlatformAdminAccess,
  isAllowlistedAdminEmail,
  requirePlatformAdmin,
} from "./platformAdmin";
import {
  PLATFORM_ADMIN_AUDIT_TABLE,
  SUPPORT_REQUEST_EVENTS_TABLE,
  type RestaurantRow,
  type SupportRequestPriority,
  type SupportRequestStatus,
  type UserRow,
  assertSupportStatusTransition,
  buildRestaurantsDataset,
  buildUsersDataset,
  createSupportNotification,
  getEffectiveAdminUsers,
  getSupportRequestOrThrow,
  logPlatformAdminAction,
} from "./platformAdminCore";

export const updateSupportRequestStatus = mutation({
  args: {
    requestId: v.id("restaurant_support_requests"),
    status: v.union(
      v.literal("open"),
      v.literal("triaged"),
      v.literal("planned"),
      v.literal("in_progress"),
      v.literal("resolved"),
      v.literal("closed")
    ),
    reason: v.optional(v.string()),
    note: v.optional(v.string()),
    visibility: v.optional(v.union(v.literal("restaurant"), v.literal("internal"))),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdmin(ctx);
    const request = await getSupportRequestOrThrow(ctx, args.requestId);
    const now = Date.now();

    const fromStatus = request.status as SupportRequestStatus;
    const toStatus = args.status as SupportRequestStatus;
    assertSupportStatusTransition(fromStatus, toStatus);

    const nextResolvedAt =
      toStatus === "resolved" || toStatus === "closed" ? request.resolved_at ?? now : undefined;

    await ctx.db.patch(args.requestId as any, {
      status: toStatus,
      resolved_at: nextResolvedAt,
      last_event_at: now,
      updated_at: now,
    });

    await ctx.db.insert(SUPPORT_REQUEST_EVENTS_TABLE, {
      request_id: args.requestId,
      actor_user_id: actor._id,
      actor_type: "platform_admin",
      event_type: "status_changed",
      visibility: args.visibility ?? "internal",
      body:
        args.note?.trim() ||
        `Status changed from ${fromStatus.replace(/_/g, " ")} to ${toStatus.replace(/_/g, " ")}`,
      metadata: {
        fromStatus,
        toStatus,
        reason: args.reason,
      },
      created_at: now,
    } as any);

    await logPlatformAdminAction(ctx, {
      actorUserId: actor._id,
      action: "support_request_status_updated",
      targetType: "support_request",
      targetId: String(args.requestId),
      reason: args.reason,
      before: {
        status: fromStatus,
      },
      after: {
        status: toStatus,
      },
      metadata: {
        visibility: args.visibility ?? "internal",
      },
    });

    if (args.visibility === "restaurant" || toStatus === "resolved" || toStatus === "closed") {
      await createSupportNotification(ctx, {
        restaurantId: request.restaurant_id,
        title: "Support request status updated",
        message: `${request.subject} is now ${toStatus.replace(/_/g, " ")}.`,
        actionUrl: `/dashboard/analytics?supportRequestId=${request._id}`,
      });
    }

    if (args.visibility === "restaurant") {
      await recordSupportRequest(ctx, {
        requestId: args.requestId,
        restaurantId: request.restaurant_id,
        actor: { kind: "user", userId: actor._id },
        update: { updateType: "status", status: toStatus, message: args.note?.trim() || undefined },
      });
    }

    return {
      success: true,
      requestId: args.requestId,
      status: toStatus,
      fromStatus,
    };
  },
});

export const updateSupportRequestPriority = mutation({
  args: {
    requestId: v.id("restaurant_support_requests"),
    priority: v.union(
      v.literal("low"),
      v.literal("normal"),
      v.literal("high"),
      v.literal("urgent")
    ),
    reason: v.optional(v.string()),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdmin(ctx);
    const request = await getSupportRequestOrThrow(ctx, args.requestId);
    const now = Date.now();
    const fromPriority = request.priority as SupportRequestPriority;
    const toPriority = args.priority as SupportRequestPriority;

    if (fromPriority === toPriority) {
      return {
        success: true,
        requestId: args.requestId,
        priority: toPriority,
        unchanged: true,
      };
    }

    await ctx.db.patch(args.requestId as any, {
      priority: toPriority,
      last_event_at: now,
      updated_at: now,
    });

    await ctx.db.insert(SUPPORT_REQUEST_EVENTS_TABLE, {
      request_id: args.requestId,
      actor_user_id: actor._id,
      actor_type: "platform_admin",
      event_type: "priority_changed",
      visibility: "internal",
      body:
        args.note?.trim() ||
        `Priority changed from ${fromPriority} to ${toPriority}`,
      metadata: {
        fromPriority,
        toPriority,
        reason: args.reason,
      },
      created_at: now,
    } as any);

    await logPlatformAdminAction(ctx, {
      actorUserId: actor._id,
      action: "support_request_priority_updated",
      targetType: "support_request",
      targetId: String(args.requestId),
      reason: args.reason,
      before: {
        priority: fromPriority,
      },
      after: {
        priority: toPriority,
      },
    });

    return {
      success: true,
      requestId: args.requestId,
      priority: toPriority,
      fromPriority,
    };
  },
});

export const addSupportRequestAdminReply = mutation({
  args: {
    requestId: v.id("restaurant_support_requests"),
    body: v.string(),
    attachments: v.optional(v.array(v.any())),
    visibility: v.optional(v.union(v.literal("restaurant"), v.literal("internal"))),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdmin(ctx);
    const request = await getSupportRequestOrThrow(ctx, args.requestId);
    const now = Date.now();
    const body = args.body.trim();

    if (!body) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Reply body is required",
      });
    }

    const visibility = args.visibility ?? "restaurant";

    await ctx.db.insert(SUPPORT_REQUEST_EVENTS_TABLE, {
      request_id: args.requestId,
      actor_user_id: actor._id,
      actor_type: "platform_admin",
      event_type: "admin_reply",
      visibility,
      body,
      attachments: args.attachments,
      created_at: now,
    } as any);

    await ctx.db.patch(args.requestId as any, {
      last_event_at: now,
      first_response_at:
        visibility === "restaurant" ? request.first_response_at ?? now : request.first_response_at,
      updated_at: now,
    });

    await logPlatformAdminAction(ctx, {
      actorUserId: actor._id,
      action: "support_request_admin_reply_added",
      targetType: "support_request",
      targetId: String(args.requestId),
      metadata: {
        visibility,
      },
    });

    if (visibility === "restaurant") {
      await createSupportNotification(ctx, {
        restaurantId: request.restaurant_id,
        title: "Support team replied",
        message: `New reply on "${request.subject}".`,
        actionUrl: `/dashboard/analytics?supportRequestId=${request._id}`,
      });
      await recordSupportRequest(ctx, {
        requestId: args.requestId,
        restaurantId: request.restaurant_id,
        actor: { kind: "user", userId: actor._id },
        update: { updateType: "reply", message: body },
      });
    }

    return {
      success: true,
      requestId: args.requestId,
      visibility,
    };
  },
});

export const getRestaurantDetail = query({
  args: {
    restaurantId: v.string(),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);

    const restaurantId = args.restaurantId as Id<"restaurants">;
    let restaurantDoc: Doc<"restaurants"> | Doc<"users"> | null = null;
    try {
      restaurantDoc = (await ctx.db.get(restaurantId)) as Doc<"restaurants"> | Doc<"users"> | null;
    } catch {
      return null;
    }

    if (
      !restaurantDoc ||
      typeof (restaurantDoc as any).owner_id !== "string" ||
      typeof (restaurantDoc as any).slug !== "string"
    ) {
      return null;
    }
    const restaurant = restaurantDoc as RestaurantRow;

    const owner = (await ctx.db.get(restaurant.owner_id)) as UserRow | null;

    const staff = await ctx.db
      .query("restaurant_staff")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
      .collect();

    const staffWithUsers = await Promise.all(
      staff.map(async (member) => {
        const user = (await ctx.db.get(member.user_id)) as UserRow | null;
        return {
          _id: member._id,
          user_id: member.user_id,
          role: member.role,
          permissions: member.permissions,
          is_active: member.is_active,
          created_at: member.created_at,
          updated_at: member.updated_at,
          user: user
            ? {
                _id: user._id,
                email: user.email,
                first_name: user.first_name,
                last_name: user.last_name,
                is_active: user.is_active,
              }
            : null,
        };
      })
    );

    const subscriptions = await ctx.db
      .query("restaurant_subscriptions")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
      .collect();

    const planIds = [...new Set(subscriptions.map((sub) => sub.subscription_plan_id))];
    const planMap = new Map<Id<"subscription_plans">, Doc<"subscription_plans">>();
    for (const planId of planIds) {
      const plan = await ctx.db.get(planId);
      if (plan) {
        planMap.set(planId, plan);
      }
    }

    const enrichedSubscriptions = subscriptions
      .sort((a, b) => b.created_at - a.created_at)
      .map((subscription) => ({
        ...subscription,
        subscription_plan: planMap.get(subscription.subscription_plan_id) ?? null,
      }));

    const recentAuditWindow = (await ctx.db
      .query(PLATFORM_ADMIN_AUDIT_TABLE)
      .withIndex("by_created_at")
      .order("desc")
      .take(500)) as any[];

    const audit = recentAuditWindow
      .filter(
        (entry) =>
          entry?.target_type === "restaurant" &&
          entry?.target_id === String(restaurantId)
      )
      .slice(0, 30);

    return {
      restaurant,
      owner,
      staff: staffWithUsers,
      subscriptions: enrichedSubscriptions,
      recentAudit: audit,
    };
  },
});

export const listRestaurantOrders = query({
  args: {
    restaurantId: v.id("restaurants"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);

    const limit = Math.min(Math.max(args.limit ?? 30, 1), 200);
    const orders = await ctx.db
      .query("orders")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .order("desc")
      .take(limit);

    const tableIds = [...new Set(
      orders
        .map((order) => order.table_id)
        .filter((tableId): tableId is Id<"restaurant_tables"> => Boolean(tableId))
    )];
    const tableRows = await Promise.all(tableIds.map((tableId) => ctx.db.get(tableId)));
    const tableNumberById = new Map(
      tableRows
        .filter((table): table is Doc<"restaurant_tables"> => table !== null)
        .map((table) => [table._id, table.table_number])
    );

    return orders.map((order) => ({
      _id: order._id,
      code: order.code ?? null,
      order_type: order.order_type,
      status: order.status,
      payment_status: order.payment_status,
      total_amount: order.total_amount,
      customer_name: order.customer_name ?? null,
      customer_phone: order.customer_phone ?? null,
      customer_email: order.customer_email ?? null,
      notes: order.notes ?? null,
      table_id: order.table_id ?? null,
      table_number: order.table_id ? tableNumberById.get(order.table_id) ?? null : null,
      created_at: order.created_at,
      updated_at: order.updated_at,
    }));
  },
});

export const updateRestaurantOrderData = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    orderId: v.id("orders"),
    customerName: v.optional(v.string()),
    customerPhone: v.optional(v.string()),
    customerEmail: v.optional(v.string()),
    orderType: v.optional(orderTypeValidator),
    status: v.optional(orderStatusValidator),
    paymentStatus: v.optional(paymentStatusValidator),
    notes: v.optional(v.string()),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdmin(ctx);

    const order = await ctx.db.get(args.orderId);
    if (!order) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order not found",
      });
    }

    if (order.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Order does not belong to restaurant",
      });
    }

    const normalizedCustomerName =
      args.customerName === undefined ? undefined : args.customerName.trim() || undefined;
    const normalizedCustomerPhone =
      args.customerPhone === undefined ? undefined : args.customerPhone.trim() || undefined;
    const normalizedCustomerEmail =
      args.customerEmail === undefined ? undefined : args.customerEmail.trim() || undefined;
    const normalizedNotes = args.notes === undefined ? undefined : args.notes.trim() || undefined;

    const updateData: Partial<Doc<"orders">> = {
      updated_at: Date.now(),
      updated_by: actor._id,
    };
    const changedFields: string[] = [];

    if (args.customerName !== undefined && normalizedCustomerName !== order.customer_name) {
      updateData.customer_name = normalizedCustomerName;
      changedFields.push("customer_name");
    }

    if (args.customerPhone !== undefined && normalizedCustomerPhone !== order.customer_phone) {
      updateData.customer_phone = normalizedCustomerPhone;
      changedFields.push("customer_phone");
    }

    if (args.customerEmail !== undefined && normalizedCustomerEmail !== order.customer_email) {
      updateData.customer_email = normalizedCustomerEmail;
      changedFields.push("customer_email");
    }

    if (args.orderType !== undefined && args.orderType !== order.order_type) {
      updateData.order_type = args.orderType;
      changedFields.push("order_type");
    }

    if (args.status !== undefined && args.status !== order.status) {
      updateData.status = args.status;
      changedFields.push("status");
    }

    if (
      args.paymentStatus !== undefined &&
      args.paymentStatus !== order.payment_status
    ) {
      updateData.payment_status = args.paymentStatus;
      changedFields.push("payment_status");
      if (args.paymentStatus === "paid" && !order.paid_at) {
        updateData.paid_at = Date.now();
      }
    }

    if (args.notes !== undefined && normalizedNotes !== order.notes) {
      updateData.notes = normalizedNotes;
      changedFields.push("notes");
    }

    if (changedFields.length === 0) {
      return {
        success: true,
        orderId: args.orderId,
        changedFields,
      };
    }

    await ctx.db.patch(args.orderId, updateData);

    const updatedOrder = await ctx.db.get(args.orderId);
    await logPlatformAdminAction(ctx, {
      actorUserId: actor._id,
      action: "restaurant_order_data_updated",
      targetType: "order",
      targetId: String(args.orderId),
      reason: args.reason,
      before: {
        customer_name: order.customer_name ?? null,
        customer_phone: order.customer_phone ?? null,
        customer_email: order.customer_email ?? null,
        order_type: order.order_type,
        status: order.status,
        payment_status: order.payment_status,
        notes: order.notes ?? null,
      },
      after: {
        customer_name: updatedOrder?.customer_name ?? null,
        customer_phone: updatedOrder?.customer_phone ?? null,
        customer_email: updatedOrder?.customer_email ?? null,
        order_type: updatedOrder?.order_type ?? null,
        status: updatedOrder?.status ?? null,
        payment_status: updatedOrder?.payment_status ?? null,
        notes: updatedOrder?.notes ?? null,
      },
      metadata: {
        restaurantId: String(args.restaurantId),
        orderCode: order.code ?? null,
        changedFields,
      },
    });

    return {
      success: true,
      orderId: args.orderId,
      changedFields,
    };
  },
});

export const getUserDetail = query({
  args: {
    userId: v.string(),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);

    const userId = args.userId as Id<"users">;
    let userDoc: Doc<"users"> | Doc<"restaurants"> | null = null;
    try {
      userDoc = (await ctx.db.get(userId)) as Doc<"users"> | Doc<"restaurants"> | null;
    } catch {
      return null;
    }

    if (!userDoc || typeof (userDoc as any).email !== "string") {
      return null;
    }
    const user = userDoc as UserRow;

    const ownedRestaurants = (await ctx.db
      .query("restaurants")
      .withIndex("by_owner_id", (q) => q.eq("owner_id", userId))
      .collect()) as RestaurantRow[];

    const memberships = await ctx.db
      .query("restaurant_staff")
      .withIndex("by_user_id", (q) => q.eq("user_id", userId))
      .collect();

    const membershipsWithRestaurant = await Promise.all(
      memberships.map(async (membership) => {
        const restaurant = await ctx.db.get(membership.restaurant_id);
        return {
          ...membership,
          restaurant,
        };
      })
    );

    const recentAuditWindow = (await ctx.db
      .query(PLATFORM_ADMIN_AUDIT_TABLE)
      .withIndex("by_created_at")
      .order("desc")
      .take(500)) as any[];

    const audit = recentAuditWindow
      .filter(
        (entry) =>
          entry?.target_type === "user" &&
          entry?.target_id === String(userId)
      )
      .slice(0, 30);

    return {
      user,
      ownedRestaurants,
      memberships: membershipsWithRestaurant,
      recentAudit: audit,
      isAllowlistedAdmin: isAllowlistedAdminEmail(user.email),
      isEffectivePlatformAdmin: hasPlatformAdminAccess(user),
    };
  },
});

export const exportRestaurantsDataset = query({
  args: {
    search: v.optional(v.string()),
    status: v.optional(
      v.union(
        v.literal("all"),
        v.literal("active"),
        v.literal("suspended"),
        v.literal("archived")
      )
    ),
    subscriptionStatus: v.optional(
      v.union(
        v.literal("all"),
        v.literal("none"),
        v.literal("active"),
        v.literal("trialing"),
        v.literal("past_due"),
        v.literal("canceled"),
        v.literal("unpaid"),
        v.literal("incomplete"),
        v.literal("incomplete_expired"),
        v.literal("paused")
      )
    ),
    createdFrom: v.optional(v.number()),
    createdTo: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);

    const rows = await buildRestaurantsDataset(ctx, {
      search: args.search,
      status: args.status,
      subscriptionStatus: args.subscriptionStatus,
      createdFrom: args.createdFrom,
      createdTo: args.createdTo,
    });

    return rows.map((row) => ({
      id: String(row._id),
      name: row.name,
      slug: row.slug,
      email: row.email ?? "",
      ownerEmail: row.owner?.email ?? "",
      ownerName: `${row.owner?.first_name ?? ""} ${row.owner?.last_name ?? ""}`.trim(),
      isActive: row.is_active ? "true" : "false",
      archivedAt: row.archived_at ? new Date(row.archived_at).toISOString() : "",
      subscriptionStatus: row.subscription?.status ?? "none",
      subscriptionPlan: row.subscription?.planName ?? "",
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    }));
  },
});

export const exportUsersDataset = query({
  args: {
    search: v.optional(v.string()),
    platformRole: v.optional(
      v.union(v.literal("all"), v.literal("platform_admin"), v.literal("member"))
    ),
    membership: v.optional(
      v.union(v.literal("all"), v.literal("with_memberships"), v.literal("without_memberships"))
    ),
    isActive: v.optional(v.union(v.literal("all"), v.literal("active"), v.literal("inactive"))),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);

    const rows = await buildUsersDataset(ctx, {
      search: args.search,
      platformRole: args.platformRole,
      membership: args.membership,
      isActive: args.isActive,
    });

    return rows.map((row) => ({
      id: String(row._id),
      email: row.email,
      firstName: row.first_name,
      lastName: row.last_name,
      phone: row.phone ?? "",
      isActive: row.is_active ? "true" : "false",
      platformRole: row.platform_role,
      effectivePlatformAdmin: row.is_effective_platform_admin ? "true" : "false",
      allowlistedAdmin: row.is_allowlisted_admin ? "true" : "false",
      membershipsTotal: String(row.memberships.total),
      membershipsActive: String(row.memberships.active),
      ownedRestaurantsCount: String(row.owned_restaurants_count),
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    }));
  },
});

export const setUserPlatformRole = mutation({
  args: {
    userId: v.id("users"),
    role: v.union(v.literal("platform_admin"), v.literal("member")),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdmin(ctx);

    const target = (await ctx.db.get(args.userId)) as UserRow | null;
    if (!target) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "User not found",
      });
    }

    const targetIsEffectiveAdmin = hasPlatformAdminAccess(target);

    if (args.role === "member") {
      if (isAllowlistedAdminEmail(target.email)) {
        throw new ConvexError({
          code: "FORBIDDEN",
          message: "Cannot revoke admin role from allowlisted admin account",
        });
      }

      if (targetIsEffectiveAdmin) {
        const effectiveAdmins = await getEffectiveAdminUsers(ctx);
        if (effectiveAdmins.length <= 1) {
          throw new ConvexError({
            code: "FORBIDDEN",
            message: "Cannot remove the last effective platform admin",
          });
        }
      }
    }

    const before = {
      platform_role: (target as any).platform_role ?? "member",
      effective_admin: targetIsEffectiveAdmin,
    };

    await ctx.db.patch(args.userId, {
      platform_role: args.role,
      updated_at: Date.now(),
    } as any);

    const updated = (await ctx.db.get(args.userId)) as UserRow | null;

    await logPlatformAdminAction(ctx, {
      actorUserId: actor._id,
      action: "platform_role_updated",
      targetType: "user",
      targetId: String(args.userId),
      reason: args.reason,
      before,
      after: {
        platform_role: args.role,
        effective_admin: hasPlatformAdminAccess(updated),
      },
      metadata: {
        targetEmail: target.email,
      },
    });

    return {
      success: true,
      userId: args.userId,
      role: args.role,
    };
  },
});

export const suspendRestaurant = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdmin(ctx);

    const restaurant = (await ctx.db.get(args.restaurantId)) as RestaurantRow | null;
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    const outcome = await tenancy.suspendRestaurant(ctx, {
      restaurantId: args.restaurantId,
      reason: args.reason,
      actor: { kind: "user", userId: actor._id },
    });
    await logPlatformAdminAction(ctx, {
      actorUserId: actor._id,
      action: "restaurant_suspended",
      metadata: outcome,
      targetType: "restaurant",
      targetId: String(args.restaurantId),
      reason: args.reason,
      before: {
        is_active: restaurant.is_active,
      },
      after: {
        is_active: false,
      },
    });

    return { success: true, sessionsLeftOpen: outcome.sessionsLeftOpen };
  },
});

export const reactivateRestaurant = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdmin(ctx);

    const restaurant = (await ctx.db.get(args.restaurantId)) as RestaurantRow | null;
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    const outcome = await tenancy.reactivateRestaurant(ctx, {
      restaurantId: args.restaurantId,
      reason: args.reason,
      actor: { kind: "user", userId: actor._id },
    });
    await logPlatformAdminAction(ctx, {
      actorUserId: actor._id,
      action: "restaurant_reactivated",
      metadata: outcome,
      targetType: "restaurant",
      targetId: String(args.restaurantId),
      reason: args.reason,
      before: {
        is_active: restaurant.is_active,
      },
      after: {
        is_active: true,
      },
    });

    return { success: true };
  },
});

export const setRestaurantDbTransactionLogging = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    enabled: v.boolean(),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdmin(ctx);

    const restaurant = (await ctx.db.get(args.restaurantId)) as RestaurantRow | null;
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    const previousValue = restaurant.db_transaction_logging_enabled ?? false;
    if (previousValue === args.enabled) {
      return {
        success: true,
        restaurantId: args.restaurantId,
        enabled: args.enabled,
      };
    }

    await ctx.db.patch(args.restaurantId, {
      db_transaction_logging_enabled: args.enabled,
      updated_at: Date.now(),
    } as any);

    await logPlatformAdminAction(ctx, {
      actorUserId: actor._id,
      action: "restaurant_db_transaction_logging_updated",
      targetType: "restaurant",
      targetId: String(args.restaurantId),
      reason: args.reason,
      before: {
        db_transaction_logging_enabled: previousValue,
      },
      after: {
        db_transaction_logging_enabled: args.enabled,
      },
    });

    return {
      success: true,
      restaurantId: args.restaurantId,
      enabled: args.enabled,
    };
  },
});

export const archiveRestaurant = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdmin(ctx);

    const restaurant = (await ctx.db.get(args.restaurantId)) as RestaurantRow | null;
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    const now = Date.now();

    await ctx.db.patch(args.restaurantId, {
      is_active: false,
      archived_at: now,
      archived_by: actor._id,
      archive_reason: args.reason?.trim() || "Archived by platform admin",
      updated_at: now,
    } as any);

    const staffRecords = await ctx.db
      .query("restaurant_staff")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();

    for (const record of staffRecords) {
      await ctx.db.patch(record._id, {
        is_active: false,
        updated_at: now,
      });
    }

    await logPlatformAdminAction(ctx, {
      actorUserId: actor._id,
      action: "restaurant_archived",
      targetType: "restaurant",
      targetId: String(args.restaurantId),
      reason: args.reason,
      before: {
        is_active: restaurant.is_active,
        archived_at: (restaurant as any).archived_at ?? null,
      },
      after: {
        is_active: false,
        archived_at: now,
      },
    });

    return { success: true };
  },
});

export const unarchiveRestaurant = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requirePlatformAdmin(ctx);

    const restaurant = (await ctx.db.get(args.restaurantId)) as RestaurantRow | null;
    if (!restaurant) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    const now = Date.now();

    await ctx.db.patch(args.restaurantId, {
      is_active: true,
      archived_at: undefined,
      archived_by: undefined,
      archive_reason: undefined,
      updated_at: now,
    } as any);

    const staffRecords = await ctx.db
      .query("restaurant_staff")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();

    for (const record of staffRecords) {
      await ctx.db.patch(record._id, {
        is_active: true,
        updated_at: now,
      });
    }

    await logPlatformAdminAction(ctx, {
      actorUserId: actor._id,
      action: "restaurant_unarchived",
      targetType: "restaurant",
      targetId: String(args.restaurantId),
      reason: args.reason,
      before: {
        is_active: restaurant.is_active,
        archived_at: (restaurant as any).archived_at ?? null,
      },
      after: {
        is_active: true,
        archived_at: null,
      },
    });

    return { success: true };
  },
});

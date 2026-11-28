/**
 * Convex Notifications Queries and Mutations
 *
 * This module provides all notification operations for the Tasteo platform.
 * Handles in-app notifications with real-time updates via Convex reactivity.
 *
 * Features:
 * - Get all notifications with pagination and unread count
 * - Get unread count for badge display
 * - Mark single notification as read
 * - Mark all notifications as read
 * - Create notifications (for system use)
 * - Delete notifications
 * - Delete all read notifications (cleanup)
 *
 * Security:
 * - All operations require authentication
 * - Access control via restaurant_staff membership
 * - Notifications filtered by user's accessible restaurants
 */

import { query, mutation, QueryCtx, MutationCtx } from "./lib/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { requireCurrentUser } from "./lib/auth";
import { Doc, Id } from "./_generated/dataModel";

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

/**
 * Get restaurant IDs that the user has access to.
 */
async function getUserAccessibleRestaurantIds(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">
): Promise<Id<"restaurants">[]> {
  const staffRecords = await ctx.db
    .query("restaurant_staff")
    .withIndex("by_user_id", (q) => q.eq("user_id", userId))
    .collect();

  // Inactive memberships grant nothing (spec 6.7 NotificationCreated).
  return staffRecords.filter((staff) => staff.is_active).map((staff) => staff.restaurant_id);
}

/**
 * Check if user has access to a specific notification's restaurant.
 */
async function checkNotificationAccess(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  notificationId: Id<"restaurant_notifications">
): Promise<Doc<"restaurant_notifications"> | null> {
  const notification = await ctx.db.get(notificationId);
  if (!notification) {
    return null;
  }

  const accessibleRestaurants = await getUserAccessibleRestaurantIds(
    ctx,
    userId
  );
  if (!accessibleRestaurants.includes(notification.restaurant_id)) {
    return null;
  }

  return notification;
}

// =============================================================================
// QUERIES
// =============================================================================

/**
 * Get all notifications with unread count.
 * Returns notifications paginated and the total unread count for badges.
 */
export const getAll = query({
  args: {
    restaurantId: v.optional(v.id("restaurants")),
    limit: v.optional(v.number()),
    offset: v.optional(v.number()),
    unreadOnly: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    const limit = Math.min(Math.max(args.limit ?? 50, 1), 100);
    const offset = args.offset ?? 0;
    const unreadOnly = args.unreadOnly ?? false;

    // Get restaurants the user has access to
    const accessibleRestaurants = await getUserAccessibleRestaurantIds(
      ctx,
      user._id
    );

    if (accessibleRestaurants.length === 0) {
      return { notifications: [], unreadCount: 0 };
    }

    // Filter by specific restaurant if provided
    const targetRestaurantIds = args.restaurantId
      ? accessibleRestaurants.filter((id) => id === args.restaurantId)
      : accessibleRestaurants;

    if (targetRestaurantIds.length === 0) {
      return { notifications: [], unreadCount: 0 };
    }

    // Get all notifications for accessible restaurants
    // Newest first, bounded per restaurant by what the page can show.
    const allNotifications: Doc<"restaurant_notifications">[] = [];
    for (const restaurantId of targetRestaurantIds) {
      const restaurantNotifications = unreadOnly
        ? await ctx.db
            .query("restaurant_notifications")
            .withIndex("by_restaurant_and_read", (q) => q.eq("restaurant_id", restaurantId).eq("is_read", false))
            .order("desc")
            .take(offset + limit)
        : await ctx.db
            .query("restaurant_notifications")
            .withIndex("by_restaurant_and_created", (q) => q.eq("restaurant_id", restaurantId))
            .order("desc")
            .take(offset + limit);
      allNotifications.push(...restaurantNotifications);
    }

    // Filter by read status if needed
    let filteredNotifications = unreadOnly
      ? allNotifications.filter((n) => !n.is_read)
      : allNotifications;

    // Sort by created_at descending
    filteredNotifications.sort((a, b) => b.created_at - a.created_at);

    // Apply pagination
    const paginatedNotifications = filteredNotifications.slice(
      offset,
      offset + limit
    );

    // Count unread
    const unreadCount = allNotifications.filter((n) => !n.is_read).length;

    // Format notifications for response
    const notifications = paginatedNotifications.map((n) => ({
      id: n._id,
      restaurantId: n.restaurant_id,
      userId: n.user_id,
      title: n.title,
      message: n.message,
      notificationType: n.notification_type,
      priority: n.priority,
      isRead: n.is_read,
      readAt: n.read_at,
      actionUrl: n.action_url,
      actionText: n.action_text,
      metadata: n.metadata,
      expiresAt: n.expires_at,
      createdAt: n.created_at,
    }));

    return {
      notifications,
      unreadCount,
    };
  },
});

/**
 * Get unread notification count.
 * Lightweight query for badge display.
 */
export const getUnreadCount = query({
  args: {
    restaurantId: v.optional(v.id("restaurants")),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    // Get restaurants the user has access to
    const accessibleRestaurants = await getUserAccessibleRestaurantIds(
      ctx,
      user._id
    );

    if (accessibleRestaurants.length === 0) {
      return 0;
    }

    // Filter by specific restaurant if provided
    const targetRestaurantIds = args.restaurantId
      ? accessibleRestaurants.filter((id) => id === args.restaurantId)
      : accessibleRestaurants;

    if (targetRestaurantIds.length === 0) {
      return 0;
    }

    // Count unread notifications
    let unreadCount = 0;
    for (const restaurantId of targetRestaurantIds) {
      // Badge count: capped, the UI shows "99+" past that anyway.
      const notifications = await ctx.db
        .query("restaurant_notifications")
        .withIndex("by_restaurant_and_read", (q) => q.eq("restaurant_id", restaurantId).eq("is_read", false))
        .take(100);
      unreadCount += notifications.length;
    }

    return unreadCount;
  },
});

/**
 * Get a single notification by ID.
 */
export const getById = query({
  args: {
    notificationId: v.id("restaurant_notifications"),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    const notification = await checkNotificationAccess(
      ctx,
      user._id,
      args.notificationId
    );

    if (!notification) {
      return null;
    }

    return {
      id: notification._id,
      restaurantId: notification.restaurant_id,
      userId: notification.user_id,
      title: notification.title,
      message: notification.message,
      notificationType: notification.notification_type,
      priority: notification.priority,
      isRead: notification.is_read,
      readAt: notification.read_at,
      actionUrl: notification.action_url,
      actionText: notification.action_text,
      metadata: notification.metadata,
      expiresAt: notification.expires_at,
      createdAt: notification.created_at,
    };
  },
});

// =============================================================================
// MUTATIONS
// =============================================================================

/**
 * Mark a single notification as read.
 */
export const markAsRead = mutation({
  args: {
    notificationId: v.id("restaurant_notifications"),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    const notification = await checkNotificationAccess(
      ctx,
      user._id,
      args.notificationId
    );

    if (!notification) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Notification not found or access denied",
      });
    }

    // Mark as read
    await ctx.db.patch(args.notificationId, {
      is_read: true,
      read_at: Date.now(),
    });

    return await ctx.db.get(args.notificationId);
  },
});

/**
 * Mark all notifications as read for a restaurant.
 */
export const markAllAsRead = mutation({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    // Verify access to restaurant
    const accessibleRestaurants = await getUserAccessibleRestaurantIds(
      ctx,
      user._id
    );

    if (!accessibleRestaurants.includes(args.restaurantId)) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Access denied to this restaurant",
      });
    }

    // Get all unread notifications for this restaurant
    const unreadNotifications = await ctx.db
      .query("restaurant_notifications")
      .withIndex("by_restaurant_and_read", (q) => q.eq("restaurant_id", args.restaurantId).eq("is_read", false))
      .take(500);

    const now = Date.now();

    // Mark all as read
    for (const notification of unreadNotifications) {
      await ctx.db.patch(notification._id, {
        is_read: true,
        read_at: now,
      });
    }

    return {
      success: true,
      count: unreadNotifications.length,
    };
  },
});

/**
 * Create a new notification.
 * Used by system processes (order updates, alerts, etc.).
 */
export const create = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    userId: v.optional(v.id("users")),
    title: v.string(),
    message: v.string(),
    notificationType: v.union(
      v.literal("order"),
      v.literal("system"),
      v.literal("warning"),
      v.literal("info"),
      v.literal("success"),
      v.literal("error")
    ),
    priority: v.optional(
      v.union(
        v.literal("low"),
        v.literal("medium"),
        v.literal("high"),
        v.literal("urgent")
      )
    ),
    actionUrl: v.optional(v.string()),
    actionText: v.optional(v.string()),
    metadata: v.optional(v.any()),
    expiresAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    // Verify access to restaurant
    const accessibleRestaurants = await getUserAccessibleRestaurantIds(
      ctx,
      user._id
    );

    if (!accessibleRestaurants.includes(args.restaurantId)) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Access denied to this restaurant",
      });
    }

    const now = Date.now();

    const notificationId = await ctx.db.insert("restaurant_notifications", {
      restaurant_id: args.restaurantId,
      user_id: args.userId,
      title: args.title,
      message: args.message,
      notification_type: args.notificationType,
      priority: args.priority ?? "medium",
      is_read: false,
      action_url: args.actionUrl,
      action_text: args.actionText,
      metadata: args.metadata,
      expires_at: args.expiresAt,
      created_at: now,
      updated_at: now,
    });

    return await ctx.db.get(notificationId);
  },
});

/**
 * Delete a single notification.
 */
export const deleteNotification = mutation({
  args: {
    notificationId: v.id("restaurant_notifications"),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    const notification = await checkNotificationAccess(
      ctx,
      user._id,
      args.notificationId
    );

    if (!notification) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Notification not found or access denied",
      });
    }

    await ctx.db.delete(args.notificationId);

    return { success: true };
  },
});

/**
 * Delete all read notifications for a restaurant.
 * Cleanup operation for reducing clutter.
 */
export const deleteAllRead = mutation({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    // Verify access to restaurant
    const accessibleRestaurants = await getUserAccessibleRestaurantIds(
      ctx,
      user._id
    );

    if (!accessibleRestaurants.includes(args.restaurantId)) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Access denied to this restaurant",
      });
    }

    // Get all read notifications for this restaurant
    const readNotifications = await ctx.db
      .query("restaurant_notifications")
      .withIndex("by_restaurant_and_read", (q) => q.eq("restaurant_id", args.restaurantId).eq("is_read", true))
      .take(500);

    // Delete all read notifications
    for (const notification of readNotifications) {
      await ctx.db.delete(notification._id);
    }

    return {
      success: true,
      count: readNotifications.length,
    };
  },
});

/**
 * Delete expired notifications.
 * Can be called via a scheduled job.
 */
export const deleteExpired = mutation({
  args: {
    restaurantId: v.optional(v.id("restaurants")),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    // Get restaurants the user has access to
    const accessibleRestaurants = await getUserAccessibleRestaurantIds(
      ctx,
      user._id
    );

    if (accessibleRestaurants.length === 0) {
      return { success: true, count: 0 };
    }

    // Filter by specific restaurant if provided
    const targetRestaurantIds = args.restaurantId
      ? accessibleRestaurants.filter((id) => id === args.restaurantId)
      : accessibleRestaurants;

    if (targetRestaurantIds.length === 0) {
      return { success: true, count: 0 };
    }

    const now = Date.now();
    let deletedCount = 0;
    // The retention cron owns this table-wide; here only a bounded pass over
    // expired rows of the restaurants this user can see.
    const targets = new Set(targetRestaurantIds);
    const expired = await ctx.db
      .query("restaurant_notifications")
      .withIndex("by_expires_at", (q) => q.lt("expires_at", now))
      .take(500);
    for (const notification of expired) {
      if (!targets.has(notification.restaurant_id)) continue;
      await ctx.db.delete(notification._id);
      deletedCount++;
    }
    return {
      success: true,
      count: deletedCount,
    };
  },
});

/**
 * Notification Types for Tasteo Platform
 *
 * This file consolidates all notification-related types.
 * Types are derived from Convex schema and query return types.
 *
 * The Convex query handlers transform database fields (snake_case)
 * to camelCase for the frontend. This file defines the frontend types.
 */

import type { Id } from "@/convex/_generated/dataModel";

// =============================================================================
// NOTIFICATION TYPE AND PRIORITY ENUMS
// =============================================================================

/**
 * Notification type values matching Convex schema.
 */
export type NotificationType =
  | "order"
  | "system"
  | "warning"
  | "info"
  | "success"
  | "error";

/**
 * Notification priority values matching Convex schema.
 */
export type NotificationPriority = "low" | "medium" | "high" | "urgent";

// =============================================================================
// NOTIFICATION DOCUMENT TYPE (as returned by Convex queries)
// =============================================================================

/**
 * Notification document as returned by Convex queries.
 *
 * Convex transforms snake_case DB fields to camelCase:
 * - _id → id (as string for component compatibility)
 * - notification_type → notificationType
 * - is_read → isRead
 * - created_at → createdAt (number - Unix timestamp in ms)
 * - etc.
 */
export interface Notification {
  /** Document ID (Convex _id converted to string) */
  id: string;
  /** Restaurant this notification belongs to */
  restaurantId: string;
  /** Optional user this notification is targeted to */
  userId?: string;
  /** Notification title */
  title: string;
  /** Notification message/body */
  message: string;
  /** Type of notification */
  notificationType: NotificationType;
  /** Priority level */
  priority: NotificationPriority;
  /** Whether the notification has been read */
  isRead: boolean;
  /** Timestamp when notification was read (Unix ms) */
  readAt?: number;
  /** Optional action URL to navigate to */
  actionUrl?: string;
  /** Optional action button text */
  actionText?: string;
  /** Additional metadata (order info, table info, etc.) */
  metadata?: Record<string, unknown>;
  /** Optional expiration timestamp (Unix ms) */
  expiresAt?: number;
  /** Creation timestamp (Unix ms) */
  createdAt: number;
}

// =============================================================================
// NOTIFICATION INPUT TYPES (for creating notifications)
// =============================================================================

/**
 * Metadata that can be attached to a notification.
 * Used to store contextual information like order/table IDs.
 */
export interface NotificationMetadata {
  orderId?: string;
  orderType?: string;
  customerName?: string;
  tableId?: string;
  amount?: number;
  [key: string]: unknown;
}

/**
 * Input for creating a new notification.
 * Used by hooks and notification templates.
 */
export interface CreateNotificationInput {
  restaurantId: string;
  userId?: string;
  title: string;
  message: string;
  notificationType: NotificationType;
  priority?: NotificationPriority;
  actionUrl?: string;
  actionText?: string;
  metadata?: NotificationMetadata;
  expiresAt?: Date | number | string;
  idempotencyKey?: string;
}

// =============================================================================
// COMPONENT PROPS TYPES
// =============================================================================

/**
 * Props for NotificationDropdown component.
 */
export interface NotificationDropdownProps {
  restaurantId?: string;
}

/**
 * Props for NotificationItem component.
 */
export interface NotificationItemProps {
  notification: Notification;
  onDelete: (id: string) => void;
}

/**
 * Props for NotificationList component.
 */
export interface NotificationListProps {
  notifications: Notification[];
  onMarkAsRead: (id: string) => void;
  onDelete: (id: string) => void;
  onMarkAllAsRead: () => void;
  isLoading?: boolean;
}

// =============================================================================
// FILTER TYPES
// =============================================================================

/**
 * Filters for querying notifications.
 */
export interface NotificationFilters {
  notificationType?: NotificationType;
  priority?: NotificationPriority;
  isRead?: boolean;
}

// =============================================================================
// CONVEX ID TYPE HELPERS
// =============================================================================

/**
 * Convex ID for restaurant_notifications table.
 * Use this when you need the typed Convex ID.
 */
export type NotificationId = Id<"restaurant_notifications">;

/**
 * Convex ID for restaurants table.
 */
export type RestaurantId = Id<"restaurants">;

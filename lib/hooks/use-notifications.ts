"use client"

import { getErrorMessage } from '@/lib/hooks/convex-mutation-helpers';
import { msg } from '@/lib/i18n/msg';
import { useCallback, useMemo } from 'react'
import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { toast } from 'sonner';
import type {
  Notification,
  NotificationType,
  NotificationPriority,
  CreateNotificationInput,
} from '@/components/notifications/types';

// Re-export for backwards compatibility
export type { Notification, NotificationType, NotificationPriority };

/**
 * Parameters for creating a notification via the hook.
 * Extends CreateNotificationInput but requires restaurantId.
 */
export interface CreateNotificationParams extends Omit<CreateNotificationInput, 'expiresAt'> {
  expiresAt?: string;
}

/**
 * Main notifications hook using Convex.
 * Provides reactive notification data and mutation methods.
 */
export function useNotifications(restaurantId?: string) {
  // Query notifications from Convex
  const notificationsData = useQuery(
    api.notifications.getAll,
    restaurantId
      ? {
          restaurantId: restaurantId as Id<'restaurants'>,
          limit: 50,
          offset: 0,
          unreadOnly: false,
        }
      : 'skip'
  );

  // Mutations
  const markAsReadMutation = useMutation(api.notifications.markAsRead);
  const markAllAsReadMutation = useMutation(api.notifications.markAllAsRead);
  const deleteNotificationMutation = useMutation(api.notifications.deleteNotification);
  const createNotificationMutation = useMutation(api.notifications.create);

  // Extract data - memoized to prevent unnecessary re-renders
  const notifications = useMemo(() => {
    return notificationsData?.notifications || [];
  }, [notificationsData?.notifications]);

  const unreadCount = notificationsData?.unreadCount || 0;
  const isLoadingNotifications = notificationsData === undefined && !!restaurantId;

  // Actions
  const markAsRead = useCallback(
    async (notificationId: string) => {
      try {
        await markAsReadMutation({
          notificationId: notificationId as Id<'restaurant_notifications'>,
        });
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al marcar como leída: {message}", { message }));
      }
    },
    [markAsReadMutation]
  );

  const markAllAsRead = useCallback(async () => {
    if (!restaurantId) return;
    try {
      await markAllAsReadMutation({
        restaurantId: restaurantId as Id<'restaurants'>,
      });
      toast.success(msg("Todas las notificaciones marcadas como leídas"));
    } catch (error) {
      const message = getErrorMessage(error);
      toast.error(msg("Error: {message}", { message }));
    }
  }, [markAllAsReadMutation, restaurantId]);

  const deleteNotification = useCallback(
    async (notificationId: string) => {
      try {
        await deleteNotificationMutation({
          notificationId: notificationId as Id<'restaurant_notifications'>,
        });
        toast.success(msg("Notificación eliminada"));
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al eliminar: {message}", { message }));
      }
    },
    [deleteNotificationMutation]
  );

  const createNotification = useCallback(
    async (params: CreateNotificationParams) => {
      try {
        const result = await createNotificationMutation({
          restaurantId: params.restaurantId as Id<'restaurants'>,
          userId: params.userId ? (params.userId as Id<'users'>) : undefined,
          title: params.title,
          message: params.message,
          notificationType: params.notificationType,
          priority: params.priority,
          actionUrl: params.actionUrl,
          actionText: params.actionText,
          metadata: params.metadata,
          expiresAt: params.expiresAt ? new Date(params.expiresAt).getTime() : undefined,
        });
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al crear notificación: {message}", { message }));
        throw error;
      }
    },
    [createNotificationMutation]
  );

  // Calculate stats
  const stats = useMemo(() => {
    const byType = (notifications as Notification[]).reduce<Record<string, number>>((acc, notification) => {
      const type = notification.notificationType || 'info';
      acc[type] = (acc[type] || 0) + 1;
      return acc;
    }, {});

    const byPriority = (notifications as Notification[]).reduce<Record<string, number>>((acc, notification) => {
      acc[notification.priority] = (acc[notification.priority] || 0) + 1;
      return acc;
    }, {});

    return {
      unread: unreadCount,
      total: notifications.length,
      read: notifications.length - unreadCount,
      by_type: {
        order: byType.order || 0,
        system: byType.system || 0,
        warning: byType.warning || 0,
        info: byType.info || 0,
        success: byType.success || 0,
        error: byType.error || 0,
      },
      by_priority: {
        urgent: byPriority.urgent || 0,
        high: byPriority.high || 0,
        medium: byPriority.medium || 0,
        low: byPriority.low || 0,
      },
    };
  }, [notifications, unreadCount]);

  // Convex queries are reactive, so refetch is a no-op
  const refetchNotifications = useCallback(() => {
    // Convex queries are reactive - no manual refetch needed
  }, []);

  return {
    // Data
    notifications,
    unreadCount,
    stats,
    isLoadingNotifications,

    // Actions
    markAsRead,
    markAllAsRead,
    deleteNotification,
    createNotification,

    // Refetch functions (no-op for Convex - queries are reactive)
    refetchNotifications,
    refreshNotifications: refetchNotifications,
    refetchUnreadCount: refetchNotifications,

    // Mutation states (Convex doesn't provide isPending, use local state if needed)
    isMarkingAsRead: false,
    isMarkingAllAsRead: false,
    isDeleting: false,
    isCreating: false,
  };
}

// =============================================================================
// CONVEX TYPE ALIASES (for backwards compatibility)
// =============================================================================

/**
 * @deprecated Use Notification from @/components/notifications/types
 */
export type NotificationConvex = Notification;

/**
 * @deprecated Use NotificationType from @/components/notifications/types
 */
export type NotificationTypeConvex = NotificationType;

/**
 * @deprecated Use NotificationPriority from @/components/notifications/types
 */
export type NotificationPriorityConvex = NotificationPriority;
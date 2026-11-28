"use client"

import { notificationPriorityLabel, notificationText, notificationTypeLabel } from '@/lib/utils/notification-labels';
import { useState } from "react"
import { useTranslations } from "next-intl"
import { useRouter } from "next/navigation"
import { 
  Bell, 
  CheckCheck, 
  Trash2, 
  RefreshCw,
  AlertCircle,
  Info,
  CheckCircle,
  AlertTriangle,
  ShoppingBag,
  Settings
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuTrigger,
  DropdownMenuSeparator
} from "@/components/ui/dropdown-menu"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"
import { useNotifications } from "@/lib/hooks/use-notifications"
import { NotificationDropdownProps, Notification } from "./types"

const getNotificationIcon = (type: Notification['notificationType']) => {
  switch (type) {
    case 'order':
      return <ShoppingBag className="h-4 w-4" />;
    case 'error':
      return <AlertCircle className="h-4 w-4 text-red-500" />;
    case 'warning':
      return <AlertTriangle className="h-4 w-4 text-yellow-500" />;
    case 'success':
      return <CheckCircle className="h-4 w-4 text-green-500" />;
    case 'system':
      return <Settings className="h-4 w-4 text-blue-500" />;
    default:
      return <Info className="h-4 w-4 text-blue-500" />;
  }
};

const getNotificationTypeColor = (type: Notification['notificationType']) => {
  switch (type) {
    case 'error': return 'destructive';
    case 'warning': return 'secondary';
    case 'success': return 'default';
    case 'order': return 'outline';
    default: return 'secondary';
  }
};

const getPriorityColor = (priority: Notification['priority']) => {
  switch (priority) {
    case 'urgent': return 'destructive';
    case 'high': return 'default';
    case 'medium': return 'secondary';
    case 'low': return 'outline';
    default: return 'secondary';
  }
};

const formatTimeAgo = (dateValue: string | number, t: ReturnType<typeof useTranslations<'notifications'>>) => {
  const date = new Date(dateValue);
  const now = new Date();
  const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffInSeconds < 60) return t('time.now');
  if (diffInSeconds < 3600) return t('time.minutesShort', { count: Math.floor(diffInSeconds / 60) });
  if (diffInSeconds < 86400) return t('time.hoursShort', { count: Math.floor(diffInSeconds / 3600) });
  return t('time.daysShort', { count: Math.floor(diffInSeconds / 86400) });
};

export function NotificationDropdown({ restaurantId }: NotificationDropdownProps) {
  const t = useTranslations('notifications')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const [isOpen, setIsOpen] = useState(false)
  
  const {
    notifications,
    unreadCount,
    isLoadingNotifications,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    refetchNotifications
  } = useNotifications(restaurantId)

  const handleNotificationClick = async (notification: Notification) => {
    // Mark as read if not already read
    if (!notification.isRead) {
      await markAsRead(notification.id)
    }

    // Navigate to action URL if available
    if (notification.actionUrl) {
      router.push(notification.actionUrl)
      setIsOpen(false)
    }
  }

  const handleMarkAllAsRead = async () => {
    await markAllAsRead()
  }

  const handleDeleteNotification = async (notificationId: string, event: React.MouseEvent) => {
    event.stopPropagation()
    await deleteNotification(notificationId)
  }

  const handleRefresh = async () => {
    await refetchNotifications()
  }

  return (
    <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="relative">
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <Badge className="absolute -top-1 -right-1 h-5 w-5 rounded-full p-0 text-xs">
              <span className="text-xs absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            </Badge>
          )}
        </Button>
      </DropdownMenuTrigger>
      
      <DropdownMenuContent align="end" className="w-80">
        <div className="flex items-center justify-between p-3 border-b">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold text-sm">{t('title')}</h3>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleRefresh}
              disabled={isLoadingNotifications}
              className="h-6 w-6 p-0"
            >
              <RefreshCw className={cn("h-3 w-3", isLoadingNotifications && "animate-spin")} />
            </Button>
            {unreadCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleMarkAllAsRead}
                className="h-6 px-2 text-xs"
              >
                <CheckCheck className="h-3 w-3 mr-1" />
                {t('markAll')}
              </Button>
            )}
          </div>
        </div>

        <ScrollArea className="max-h-96">
          {isLoadingNotifications ? (
            <div className="flex items-center justify-center py-8">
              <RefreshCw className="h-4 w-4 animate-spin mr-2" />
              <span className="text-sm text-muted-foreground">{tCommon('loading.loading')}</span>
            </div>
          ) : notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <Bell className="h-8 w-8 text-muted-foreground mb-2" />
              <p className="text-sm text-muted-foreground">{t('empty')}</p>
            </div>
          ) : (
            <div className="space-y-1 p-1">
              {notifications.map((notification) => (
                <div
                  key={notification.id}
                  className={cn(
                    "flex items-start gap-3 p-3 rounded-lg cursor-pointer transition-colors group",
                    "hover:bg-muted/50",
                    !notification.isRead && "bg-blue-50/50 border-l-2 border-l-blue-500"
                  )}
                  onClick={() => handleNotificationClick(notification)}
                >
                  <div className="flex-shrink-0 mt-0.5">
                    {getNotificationIcon(notification.notificationType)}
                  </div>
                  
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <p className={cn(
                          "text-sm font-medium truncate",
                          !notification.isRead && "font-semibold"
                        )}>
                          {notificationText(notification.title)}
                        </p>
                        <p className="text-xs text-muted-foreground line-clamp-2 mt-1">
                          {notificationText(notification.message)}
                        </p>
                      </div>
                      
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(e) => handleDeleteNotification(notification.id, e)}
                          className="h-6 w-6 p-0 opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                    
                    <div className="flex items-center gap-2 mt-2">
                      <Badge variant={getNotificationTypeColor(notification.notificationType)} className="text-xs">
                        {notificationTypeLabel(notification.notificationType)}
                      </Badge>
                      <Badge variant={getPriorityColor(notification.priority)} className="text-xs">
                        {notificationPriorityLabel(notification.priority)}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {formatTimeAgo(notification.createdAt, t)}
                      </span>
                    </div>
                    
                    {notification.actionText && (
                      <div className="mt-2">
                        <span className="text-xs text-blue-600 font-medium">
                          {notificationText(notification.actionText)} →
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>

        {notifications.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <div className="p-2">
              <Button
                variant="ghost"
                size="sm"
                className="w-full text-xs"
                onClick={() => {
                  router.push('/dashboard/notifications');
                  setIsOpen(false);
                }}
              >
                {t('viewAll')}
              </Button>
            </div>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
'use client';

import { notificationPriorityLabel, notificationText, notificationTypeLabel } from '@/lib/utils/notification-labels';
import { dateLocale } from '@/lib/utils/date-fns-locale';
import { useState, useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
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
  Settings,
  Search
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from '@/components/ui/select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { useNotifications } from '@/lib/hooks/use-notifications';
import { useRestaurantStore } from '@/lib/store/restaurant-store';
import type { Notification, NotificationFilters } from './types';

const getNotificationIcon = (type: Notification['notificationType']) => {
  switch (type) {
    case 'order':
      return <ShoppingBag className="h-5 w-5" />;
    case 'error':
      return <AlertCircle className="h-5 w-5 text-red-500" />;
    case 'warning':
      return <AlertTriangle className="h-5 w-5 text-yellow-500" />;
    case 'success':
      return <CheckCircle className="h-5 w-5 text-green-500" />;
    case 'system':
      return <Settings className="h-5 w-5 text-blue-500" />;
    default:
      return <Info className="h-5 w-5 text-blue-500" />;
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

const formatTimeAgo = (
  dateValue: string | number,
  t: ReturnType<typeof useTranslations<'notifications'>>,
  locale: string
) => {
  const date = new Date(dateValue);
  const now = new Date();
  const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffInSeconds < 60) return t('time.justNow');
  if (diffInSeconds < 3600) return t('time.minutesAgo', { count: Math.floor(diffInSeconds / 60) });
  if (diffInSeconds < 86400) return t('time.hoursAgo', { count: Math.floor(diffInSeconds / 3600) });
  if (diffInSeconds < 2592000) return t('time.daysAgo', { count: Math.floor(diffInSeconds / 86400) });
  return date.toLocaleDateString(dateLocale(locale));
};

export function NotificationPage() {
  const t = useTranslations('notifications');
  const locale = useLocale();
  const [filters, setFilters] = useState<NotificationFilters>({});
  const [searchTerm, setSearchTerm] = useState('');
  
  // Get restaurant ID from store
  const { selectedRestaurant } = useRestaurantStore();
  
  const {
    notifications,
    stats,
    isLoadingNotifications,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    refreshNotifications
  } = useNotifications(selectedRestaurant?._id);

  // Client-side filtering
  const filteredNotifications = useMemo(() => {
    return notifications.filter(notification => {
      // Search filter
      const matchesSearch = searchTerm === '' || 
        notificationText(notification.title).toLowerCase().includes(searchTerm.toLowerCase()) ||
        notificationText(notification.message).toLowerCase().includes(searchTerm.toLowerCase());
      
      // Type filter
      const matchesType = !filters.notificationType || 
        notification.notificationType === filters.notificationType;
      
      // Priority filter
      const matchesPriority = !filters.priority || 
        notification.priority === filters.priority;
      
      // Read status filter
      const matchesReadStatus = filters.isRead === undefined || 
        notification.isRead === filters.isRead;
      
      return matchesSearch && matchesType && matchesPriority && matchesReadStatus;
    });
  }, [notifications, searchTerm, filters]);

  const handleMarkAsRead = async (notificationId: string) => {
    await markAsRead(notificationId);
  };

  const handleMarkAllAsRead = async () => {
    await markAllAsRead();
  };

  const handleDeleteNotification = async (notificationId: string) => {
    await deleteNotification(notificationId);
  };

  const handleRefresh = async () => {
    await refreshNotifications();
  };

  const handleFilterChange = (key: keyof NotificationFilters, value: string | undefined) => {
    setFilters(prev => ({
      ...prev,
      [key]: value === 'all' ? undefined : value
    }));
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">{t('title')}</h1>
          <p className="text-muted-foreground">
            {t('description')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="md"
            onClick={handleRefresh}
            disabled={isLoadingNotifications}
            className="flex items-center gap-2"
          >
            <RefreshCw className={cn("h-4 w-4", isLoadingNotifications && "animate-spin")} />
            {t('refresh')}
          </Button>
          {stats.unread > 0 && (
            <Button
              size="md"
              onClick={handleMarkAllAsRead}
              className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 flex items-center gap-2 text-white"
            >
              <CheckCheck className="h-4 w-4" />
              {t('markAllAsRead')}
            </Button>
          )}
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t('stats.total')}</CardTitle>
            <Bell className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.total}</div>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t('stats.unread')}</CardTitle>
            <AlertCircle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">{stats.unread}</div>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t('stats.orders')}</CardTitle>
            <ShoppingBag className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.by_type.order}</div>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t('stats.urgent')}</CardTitle>
            <AlertTriangle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">{stats.by_priority.urgent}</div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('filters.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex-1">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder={t('filters.search')}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>
            
            <Select value={filters.notificationType || 'all'} onValueChange={(value) => handleFilterChange('notificationType', value)}>
              <SelectTrigger className="w-full sm:w-48">
                <SelectValue placeholder={t('filters.type')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('filters.allTypes')}</SelectItem>
                <SelectItem value="order">{t('filters.order')}</SelectItem>
                <SelectItem value="system">{notificationTypeLabel('system')}</SelectItem>
                <SelectItem value="warning">{t('filters.warning')}</SelectItem>
                <SelectItem value="info">{notificationTypeLabel('info')}</SelectItem>
                <SelectItem value="success">{notificationTypeLabel('success')}</SelectItem>
                <SelectItem value="error">{t('filters.error')}</SelectItem>
              </SelectContent>
            </Select>
            
            <Select value={filters.priority || 'all'} onValueChange={(value) => handleFilterChange('priority', value)}>
              <SelectTrigger className="w-full sm:w-48">
                <SelectValue placeholder={t('filters.priority')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('filters.allPriorities')}</SelectItem>
                <SelectItem value="urgent">{notificationPriorityLabel('urgent')}</SelectItem>
                <SelectItem value="high">{notificationPriorityLabel('high')}</SelectItem>
                <SelectItem value="medium">{notificationPriorityLabel('medium')}</SelectItem>
                <SelectItem value="low">{notificationPriorityLabel('low')}</SelectItem>
              </SelectContent>
            </Select>
            
            <Select value={filters.isRead === undefined ? 'all' : filters.isRead ? 'read' : 'unread'} onValueChange={(value) => {
              if (value === 'all') {
                setFilters(prev => ({ ...prev, isRead: undefined }));
              } else {
                setFilters(prev => ({ ...prev, isRead: value === 'read' }));
              }
            }}>
              <SelectTrigger className="w-full sm:w-48">
                <SelectValue placeholder={t('filters.status')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('filters.allStatuses')}</SelectItem>
                <SelectItem value="unread">{t('filters.unread')}</SelectItem>
                <SelectItem value="read">{t('filters.read')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Notifications List */}
      <Card>
        <CardHeader>
          <CardTitle>{t('titleWithCount', { count: filteredNotifications.length })}</CardTitle>
          <CardDescription>
            {isLoadingNotifications ? t('loading') : t('listDescription')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoadingNotifications ? (
            <div className="flex items-center justify-center py-12">
              <RefreshCw className="h-6 w-6 animate-spin mr-2" />
              <span>{t('loading')}</span>
            </div>
          ) : filteredNotifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Bell className="h-12 w-12 text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">{t('empty')}</h3>
              <p className="text-muted-foreground">
                {searchTerm || Object.values(filters).some(f => f !== undefined)
                  ? t('emptyFiltered')
                  : t('emptyDescription')
                }
              </p>
            </div>
          ) : (
            <ScrollArea className="h-[600px]">
              <div className="space-y-4">
                {filteredNotifications.map((notification) => (
                  <div
                    key={notification.id}
                    className={cn(
                      "flex items-start gap-4 p-4 rounded-lg border transition-colors",
                      "hover:bg-muted/50",
                      !notification.isRead && "bg-blue-50/50 border-l-4 border-l-blue-500"
                    )}
                  >
                    <div className="flex-shrink-0 mt-1">
                      {getNotificationIcon(notification.notificationType)}
                    </div>
                    
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1 min-w-0">
                          <h3 className={cn(
                            "font-medium truncate",
                            !notification.isRead && "font-semibold"
                          )}>
                            {notificationText(notification.title)}
                          </h3>
                          <p className="text-sm text-muted-foreground mt-1">
                            {notificationText(notification.message)}
                          </p>
                        </div>
                        
                        <div className="flex items-center gap-2 flex-shrink-0">
                          {!notification.isRead && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleMarkAsRead(notification.id)}
                              className="h-8 px-2 text-xs"
                            >
                              <CheckCheck className="h-3 w-3 mr-1" />
                              {t('mark')}
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDeleteNotification(notification.id)}
                            className="h-8 w-8 p-0 text-red-600 hover:text-red-700"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-2 mt-3">
                        <Badge variant={getNotificationTypeColor(notification.notificationType)}>
                          {notificationTypeLabel(notification.notificationType)}
                        </Badge>
                        <Badge variant={getPriorityColor(notification.priority)}>
                          {notificationPriorityLabel(notification.priority)}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {formatTimeAgo(notification.createdAt, t, locale)}
                        </span>
                        {notification.actionText && (
                          <span className="text-xs text-blue-600 font-medium">
                            {notificationText(notification.actionText)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

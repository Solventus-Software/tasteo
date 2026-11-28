'use client';

import { format, isSameDay } from 'date-fns';
import { useLocale, useTranslations } from 'next-intl';
import {
  Clock,
  CheckCircle,
  AlertCircle,
  Truck,
  XCircle,
  DollarSign,
  User,
} from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { useOrderHistoryConvex } from '@/lib/hooks/use-orders';
import { dateFnsLocale } from '@/lib/utils/date-fns-locale';

type OrderTimelineProps = {
  orderId: string;
};

const eventIcons: Record<string, React.ComponentType<{ className?: string }>> = {
  created: Clock,
  status_changed: AlertCircle,
  payment_received: DollarSign,
  payment_refunded: DollarSign,
};

const eventColors: Record<string, string> = {
  payment_refunded: 'text-orange-500',
};

const statusIcons: Record<string, React.ComponentType<{ className?: string }>> = {
  pending: Clock,
  accepted: CheckCircle,
  preparing: AlertCircle,
  ready: CheckCircle,
  delivered: Truck,
  completed: CheckCircle,
  cancelled: XCircle,
};

const statusColors: Record<string, string> = {
  pending: 'text-yellow-500',
  accepted: 'text-indigo-500',
  preparing: 'text-blue-500',
  ready: 'text-green-500',
  delivered: 'text-purple-500',
  completed: 'text-green-600',
  cancelled: 'text-red-500',
};

export function OrderTimeline({ orderId }: OrderTimelineProps) {
  const t = useTranslations('orders.timeline');
  const locale = dateFnsLocale(useLocale());
  const { timeline, isLoading } = useOrderHistoryConvex(orderId);

  const getEventLabel = (event: (typeof timeline)[number]) => {
    if (event.status) {
      const key = `statuses.${event.status}`;
      return t.has(key) ? t(key) : event.event;
    }
    const key = `events.${event.event}`;
    return t.has(key) ? t(key) : t('events.created');
  };

  if (isLoading) {
    return (
      <div>
        <p className="text-sm font-medium text-gray-500 dark:text-muted-foreground uppercase tracking-wider mb-3">{t('title')}</p>
        <p className="text-sm text-muted-foreground">{t('loading')}</p>
      </div>
    );
  }

  if (timeline.length === 0) {
    return (
      <div>
        <p className="text-sm font-medium text-gray-500 dark:text-muted-foreground uppercase tracking-wider mb-3">{t('title')}</p>
        <p className="text-sm text-muted-foreground">
          {t('empty')}
        </p>
      </div>
    );
  }

  // Group events by day
  const groupedByDay: Array<{ date: Date; events: typeof timeline }> = [];
  let currentDay: Date | null = null;
  let currentDayEvents: typeof timeline = [];

  timeline.forEach((event: (typeof timeline)[number]) => {
    const eventDate = new Date(event.timestamp);

    if (!currentDay || !isSameDay(currentDay, eventDate)) {
      if (currentDay && currentDayEvents.length > 0) {
        groupedByDay.push({ date: currentDay, events: currentDayEvents });
      }
      currentDay = eventDate;
      currentDayEvents = [event];
    } else {
      currentDayEvents.push(event);
    }
  });

  if (currentDay && currentDayEvents.length > 0) {
    groupedByDay.push({ date: currentDay, events: currentDayEvents });
  }

  return (
    <div>
      <p className="text-sm font-medium text-gray-500 dark:text-muted-foreground uppercase tracking-wider mb-4">{t('title')}</p>
      <div className="space-y-6">
        {groupedByDay.map((dayGroup, dayIndex) => {
          const isLastDay = dayIndex === groupedByDay.length - 1;

          return (
            <div key={dayIndex} className="relative">
              {/* Day Header */}
              <div className="flex items-center gap-3 mb-4">
                <div className="h-px flex-1 bg-border" />
                <div className="px-4 py-1.5 bg-muted rounded-full">
                  <p className="text-sm font-semibold dark:text-foreground">
                    {format(dayGroup.date, 'EEEE, dd MMMM yyyy', { locale })}
                  </p>
                </div>
                <div className="h-px flex-1 bg-border" />
              </div>

              {/* Events for this day */}
              <div className="relative pl-8 space-y-4">
                {/* Vertical line */}
                <div className={`absolute left-[15px] top-0 ${isLastDay ? 'bottom-0' : 'bottom-[-1.5rem]'} w-[2px] bg-border`} />

                {dayGroup.events.map((event: (typeof timeline)[number], eventIndex: number) => {
                  const Icon = event.status
                    ? statusIcons[event.status] || AlertCircle
                    : eventIcons[event.event] || Clock;

                  const iconColor = event.status
                    ? statusColors[event.status] || 'text-gray-500'
                    : eventColors[event.event] || 'text-gray-500';

                  const label = getEventLabel(event);

                  const isLastEvent = eventIndex === dayGroup.events.length - 1 && isLastDay;

                  return (
                    <div key={eventIndex} className="relative flex items-start gap-4">
                      {/* Icon */}
                      <div
                        className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full bg-background border-2 ${
                          isLastEvent
                            ? 'border-primary shadow-md'
                            : 'border-border'
                        }`}
                      >
                        <Icon className={`h-4 w-4 ${iconColor}`} />
                      </div>

                      {/* Content */}
                      <div className="flex-1 pt-1 pb-6">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex-1">
                            <p className="text-base font-semibold dark:text-foreground mb-1">{label}</p>
                            {event.user && (
                              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
                                <User className="h-4 w-4" />
                                <span className="font-medium">{event.user.name}</span>
                              </div>
                            )}
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-medium dark:text-foreground">
                              {format(new Date(event.timestamp), 'HH:mm', { locale })}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Separator between days */}
              {!isLastDay && (
                <div className="mt-6">
                  <Separator />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

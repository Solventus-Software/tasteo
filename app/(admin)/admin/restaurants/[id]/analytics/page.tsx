'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */

import Link from 'next/link';
import { Component, ReactNode, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  AdminFinancialGroupBy,
  usePlatformFinancialDashboard,
  usePlatformRestaurantDetail,
  usePlatformTechnicalDashboard,
} from '@/lib/hooks/use-platform-admin';

const CURRENCY = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 2,
});
const MAX_ANALYTICS_RANGE_DAYS = 31;

function formatDateInput(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function toStartTimestamp(value: string): number | undefined {
  if (!value) return undefined;
  const timestamp = new Date(`${value}T00:00:00.000Z`).getTime();
  return Number.isFinite(timestamp) ? timestamp : undefined;
}

function toEndTimestamp(value: string): number | undefined {
  if (!value) return undefined;
  const timestamp = new Date(`${value}T23:59:59.999Z`).getTime();
  return Number.isFinite(timestamp) ? timestamp : undefined;
}

function formatMoney(cents: number): string {
  return CURRENCY.format((cents ?? 0) / 100);
}

function formatPercent(value: number | null): string {
  if (value === null || Number.isNaN(value)) return '-';
  return `${value.toFixed(1)}%`;
}

function isRangeTooLarge(from?: number, to?: number, maxDays: number = MAX_ANALYTICS_RANGE_DAYS): boolean {
  if (!from || !to || from > to) return false;
  const days = Math.ceil((to - from) / (24 * 60 * 60 * 1000));
  return days > maxDays;
}

type SectionErrorBoundaryProps = {
  children: ReactNode;
  title: string;
  description?: string;
};

type SectionErrorBoundaryState = {
  hasError: boolean;
  message?: string;
};

class SectionErrorBoundary extends Component<SectionErrorBoundaryProps, SectionErrorBoundaryState> {
  constructor(props: SectionErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: unknown): SectionErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Unknown analytics query error',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <Card>
          <CardHeader>
            <CardTitle>{this.props.title}</CardTitle>
            {this.props.description ? <CardDescription>{this.props.description}</CardDescription> : null}
          </CardHeader>
          <CardContent className="text-sm text-amber-700">
            Analytics section is temporarily unavailable: {this.state.message}
          </CardContent>
        </Card>
      );
    }
    return this.props.children;
  }
}

function TechnicalTabContent({
  from,
  to,
  enabled,
  restaurantId,
}: {
  from?: number;
  to?: number;
  enabled: boolean;
  restaurantId?: string;
}) {
  const { data: technicalData, isLoading: loadingTechnical } = usePlatformTechnicalDashboard({
    from,
    to,
    restaurantId,
    enabled,
  });

  const technicalMinuteSeries = useMemo(
    () =>
      (technicalData?.minuteSeries ?? []).map((point: any) => ({
        minute: new Date(point.minuteBucket).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
        requestCount: point.requestCount,
        errorCount: point.errorCount,
        avgCompletionMs: Math.round(point.avgCompletionMs ?? 0),
      })),
    [technicalData]
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Live Requests (60s)', value: String(technicalData?.liveRequestsRolling60s ?? 0) },
          { label: 'Requests (15m)', value: String(technicalData?.requestsLast15m ?? 0) },
          {
            label: 'Error Rate',
            value:
              technicalData?.errorRate !== undefined
                ? `${(technicalData.errorRate * 100).toFixed(1)}%`
                : '-',
          },
          {
            label: 'Avg Completion',
            value:
              technicalData?.avgCompletionMs !== null && technicalData?.avgCompletionMs !== undefined
                ? `${Math.round(technicalData.avgCompletionMs)}ms`
                : '-',
          },
          {
            label: 'p95 Completion',
            value:
              technicalData?.p95CompletionMs !== null && technicalData?.p95CompletionMs !== undefined
                ? `${Math.round(technicalData.p95CompletionMs)}ms`
                : '-',
          },
          {
            label: 'Slow Request Rate',
            value:
              technicalData?.slowRequestRate !== undefined
                ? `${(technicalData.slowRequestRate * 100).toFixed(1)}%`
                : '-',
          },
          { label: 'Client Errors', value: String(technicalData?.clientErrors?.totalClientErrors ?? 0) },
          {
            label: 'LCP p75',
            value:
              technicalData?.webVitals?.lcpP75 !== null && technicalData?.webVitals?.lcpP75 !== undefined
                ? `${Math.round(technicalData.webVitals.lcpP75)}ms`
                : '-',
          },
        ].map((card) => (
          <Card key={card.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-slate-600">{card.label}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-lg font-semibold">{loadingTechnical ? '...' : card.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Request / Error Trend</CardTitle>
          </CardHeader>
          <CardContent className="h-80">
            {loadingTechnical ? (
              <p className="text-sm text-slate-500">Loading technical series...</p>
            ) : technicalMinuteSeries.length === 0 ? (
              <p className="text-sm text-slate-500">No telemetry for selected range.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={technicalMinuteSeries}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="minute" tick={{ fontSize: 12 }} minTickGap={24} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="requestCount" stroke="#1d4ed8" dot={false} strokeWidth={2} />
                  <Line type="monotone" dataKey="errorCount" stroke="#dc2626" dot={false} strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Top Slow Routes</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {(technicalData?.topSlowRoutes ?? []).length === 0 ? (
              <p className="text-sm text-slate-500">No route breakdown data.</p>
            ) : (
              (technicalData?.topSlowRoutes ?? []).slice(0, 10).map((entry: any) => (
                <div
                  key={entry.routeKey}
                  className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-sm"
                >
                  <span className="truncate pr-2">{entry.routeKey}</span>
                  <span className="text-slate-600">
                    {entry.avgCompletionMs ? `${Math.round(entry.avgCompletionMs)}ms` : '-'} ·{' '}
                    {((entry.slowRate ?? 0) * 100).toFixed(1)}%
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function AdminRestaurantAnalyticsPage() {
  const params = useParams();
  const restaurantParam = params.id;
  const restaurantId = typeof restaurantParam === 'string' ? restaurantParam : restaurantParam?.[0];

  const now = useMemo(() => new Date(), []);
  const defaultTo = formatDateInput(now);
  const defaultFromDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const defaultFrom = formatDateInput(defaultFromDate);

  const [fromDate, setFromDate] = useState(defaultFrom);
  const [toDate, setToDate] = useState(defaultTo);
  const [groupBy, setGroupBy] = useState<AdminFinancialGroupBy>('day');

  const { data: restaurantDetail, isLoading: restaurantLoading, isNotFound: restaurantNotFound } = usePlatformRestaurantDetail(
    restaurantId,
    Boolean(restaurantId)
  );

  const from = useMemo(() => toStartTimestamp(fromDate), [fromDate]);
  const to = useMemo(() => toEndTimestamp(toDate), [toDate]);
  const hasInvalidRange = Boolean(from && to && from > to);
  const hasTooLargeRange = isRangeTooLarge(from, to);
  const hasRangeError = hasInvalidRange || hasTooLargeRange;

  const analyticsEnabled = Boolean(restaurantDetail) && !hasRangeError;

  const {
    summary: businessSummary,
    timeline: businessTimeline,
    isLoading: loadingBusiness,
  } = usePlatformFinancialDashboard({
    from,
    to,
    restaurantId: restaurantDetail ? restaurantId : undefined,
    groupBy,
    enabled: analyticsEnabled,
  });

  const businessChartData = useMemo(
    () =>
      (businessTimeline as any[]).map((point) => ({
        label: point.label,
        netRevenue: point.netRevenue / 100,
        totalExpenses: point.totalExpenses / 100,
        estimatedProfit: point.estimatedProfit / 100,
      })),
    [businessTimeline]
  );

  if (!restaurantId) {
    return <p className="text-sm text-slate-500">Invalid restaurant id.</p>;
  }

  if (restaurantLoading) {
    return <p className="text-sm text-slate-500">Loading restaurant analytics...</p>;
  }

  if (restaurantNotFound || !restaurantDetail) {
    return <p className="text-sm text-slate-500">Restaurant not found.</p>;
  }

  const restaurantName = (restaurantDetail as any).restaurant?.name ?? 'Restaurant';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{restaurantName} Analytics</h1>
          <p className="text-sm text-slate-600">
            Business and technical visibility for this restaurant.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline">
            <Link href={`/admin/restaurants/${restaurantId}`}>Overview</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/admin/restaurants">All Restaurants</Link>
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-500">From</label>
            <Input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-500">To</label>
            <Input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-500">Business group by</label>
            <select
              className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              value={groupBy}
              onChange={(event) => setGroupBy(event.target.value as AdminFinancialGroupBy)}
            >
              <option value="day">Day</option>
              <option value="week">Week</option>
              <option value="month">Month</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {hasRangeError ? (
        <Card>
          <CardContent className="py-6">
            <p className="text-sm text-red-600">
              {hasInvalidRange
                ? 'The selected date range is invalid. "From" must be before "To".'
                : `Date range cannot exceed ${MAX_ANALYTICS_RANGE_DAYS} days.`}
            </p>
          </CardContent>
        </Card>
      ) : null}

      <Tabs defaultValue="business" className="space-y-4">
        <TabsList>
          <TabsTrigger value="business">Business</TabsTrigger>
          <TabsTrigger value="technical">Technical</TabsTrigger>
        </TabsList>

        <TabsContent value="business" className="space-y-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
            {[
              { label: 'Net Revenue', value: formatMoney(businessSummary?.netRevenue ?? 0) },
              { label: 'Total Expenses', value: formatMoney(businessSummary?.totalExpenses ?? 0) },
              { label: 'Estimated Profit', value: formatMoney(businessSummary?.estimatedProfit ?? 0) },
              { label: 'Gross Revenue', value: formatMoney(businessSummary?.grossRevenue ?? 0) },
              { label: 'Refunds', value: formatMoney(businessSummary?.refunds ?? 0) },
              { label: 'Estimated COGS', value: formatMoney(businessSummary?.estimatedCogs ?? 0) },
              { label: 'Waste Expense', value: formatMoney(businessSummary?.estimatedWaste ?? 0) },
              {
                label: 'Subscription Expense',
                value: formatMoney(businessSummary?.subscriptionExpenses ?? 0),
              },
              { label: 'Cash Exit Expense', value: formatMoney(businessSummary?.cashExpenses ?? 0) },
              {
                label: 'Profit Margin',
                value: formatPercent(businessSummary?.profitMarginPercent ?? null),
              },
            ].map((card) => (
              <Card key={card.label}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs font-medium text-slate-600">{card.label}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-lg font-semibold">{loadingBusiness ? '...' : card.value}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Revenue vs Expenses</CardTitle>
                <CardDescription>Net revenue compared to total expenses.</CardDescription>
              </CardHeader>
              <CardContent className="h-80">
                {loadingBusiness ? (
                  <p className="text-sm text-slate-500">Loading chart data...</p>
                ) : businessChartData.length === 0 ? (
                  <p className="text-sm text-slate-500">No data for the selected range.</p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={businessChartData}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 12 }} minTickGap={24} />
                      <YAxis tickFormatter={(value) => `€${value}`} tick={{ fontSize: 12 }} />
                      <Tooltip formatter={(value: number) => CURRENCY.format(value)} />
                      <Area
                        type="monotone"
                        dataKey="netRevenue"
                        stroke="#0f766e"
                        fill="#0f766e22"
                        strokeWidth={2}
                      />
                      <Area
                        type="monotone"
                        dataKey="totalExpenses"
                        stroke="#b91c1c"
                        fill="#b91c1c1f"
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Estimated Profit Trend</CardTitle>
                <CardDescription>Profitability trend by selected bucket.</CardDescription>
              </CardHeader>
              <CardContent className="h-80">
                {loadingBusiness ? (
                  <p className="text-sm text-slate-500">Loading chart data...</p>
                ) : businessChartData.length === 0 ? (
                  <p className="text-sm text-slate-500">No data for the selected range.</p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={businessChartData}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 12 }} minTickGap={24} />
                      <YAxis tickFormatter={(value) => `€${value}`} tick={{ fontSize: 12 }} />
                      <Tooltip formatter={(value: number) => CURRENCY.format(value)} />
                      <Bar dataKey="estimatedProfit" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="technical" className="space-y-6">
          <SectionErrorBoundary
            title="Technical Analytics"
            description="This section requires the latest Convex telemetry schema and functions."
          >
            <TechnicalTabContent
              from={from}
              to={to}
              enabled={analyticsEnabled}
              restaurantId={restaurantDetail ? restaurantId : undefined}
            />
          </SectionErrorBoundary>
        </TabsContent>
      </Tabs>

      <p className="text-xs text-slate-500">
        Estimated COGS and waste are derived from inventory adjustments multiplied by each ingredient&apos;s current
        cost per unit at query time.
      </p>
    </div>
  );
}

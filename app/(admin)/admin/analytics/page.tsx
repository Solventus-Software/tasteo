'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */

import { Component, ReactNode, useMemo, useState } from 'react';
import {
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
  usePlatformAdminActions,
  usePlatformCostDashboard,
  usePlatformOwnerAnalytics,
  usePlatformTechnicalDashboard,
} from '@/lib/hooks/use-platform-admin';

const CURRENCY_EUR = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 2,
});
const MAX_ANALYTICS_RANGE_DAYS = 31;

function formatMoney(cents: number): string {
  return CURRENCY_EUR.format((cents ?? 0) / 100);
}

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

function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '-';
  return `${(value * 100).toFixed(1)}%`;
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

function TechnicalTabContent({ from, to, hasInvalidRange }: { from?: number; to?: number; hasInvalidRange: boolean }) {
  const { data: technicalData, isLoading: loadingTechnical } = usePlatformTechnicalDashboard({
    from,
    to,
    enabled: !hasInvalidRange,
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
          { label: 'Error Rate', value: formatPercent(technicalData?.errorRate) },
          { label: 'Slow Request Rate', value: formatPercent(technicalData?.slowRequestRate) },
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
          { label: 'Client Errors', value: String(technicalData?.clientErrors?.totalClientErrors ?? 0) },
          {
            label: 'Web Vital LCP p75',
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
            <CardDescription>Minute-level throughput and error count.</CardDescription>
          </CardHeader>
          <CardContent className="h-80">
            {loadingTechnical ? (
              <p className="text-sm text-slate-500">Loading technical series...</p>
            ) : technicalMinuteSeries.length === 0 ? (
              <p className="text-sm text-slate-500">No technical telemetry for selected range.</p>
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
            <CardTitle>Top Error Routes</CardTitle>
            <CardDescription>Routes with highest observed error rates.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {(technicalData?.topErrorRoutes ?? []).length === 0 ? (
              <p className="text-sm text-slate-500">No error route data available.</p>
            ) : (
              (technicalData?.topErrorRoutes ?? []).slice(0, 10).map((entry: any) => (
                <div
                  key={entry.routeKey}
                  className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-sm"
                >
                  <span className="truncate pr-2">{entry.routeKey}</span>
                  <span className="text-slate-600">
                    {entry.errorCount} ({formatPercent(entry.errorRate)})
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

function CostsTabContent({ from, to, hasInvalidRange }: { from?: number; to?: number; hasInvalidRange: boolean }) {
  const { data: costData, isLoading: loadingCosts } = usePlatformCostDashboard({
    from,
    to,
    enabled: !hasInvalidRange,
  });
  const { refreshProviderCostSnapshots } = usePlatformAdminActions();
  const [refreshingCosts, setRefreshingCosts] = useState(false);

  const costProviders = [
    { key: 'stripe', label: 'Stripe', data: (costData as any)?.providers?.stripe },
    { key: 'vercel', label: 'Vercel', data: (costData as any)?.providers?.vercel },
    { key: 'convex', label: 'Convex', data: (costData as any)?.providers?.convex },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            if (!from || !to || hasInvalidRange) return;
            setRefreshingCosts(true);
            try {
              await refreshProviderCostSnapshots({ from, to });
            } finally {
              setRefreshingCosts(false);
            }
          }}
          disabled={refreshingCosts || hasInvalidRange}
        >
          {refreshingCosts ? 'Refreshing costs...' : 'Refresh Provider Costs'}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'Infra Cost (Range)',
            value: formatMoney((costData as any)?.totalInfraCostCents ?? 0),
          },
          {
            label: 'Projected Infra Cost (Month End)',
            value: formatMoney((costData as any)?.projectedMonthEndInfraCostCents ?? 0),
          },
          {
            label: 'Paid Revenue (Range)',
            value: formatMoney((costData as any)?.paidRevenueInRangeCents ?? 0),
          },
          {
            label: 'Projected Net (Range)',
            value: formatMoney((costData as any)?.projectedNetInRangeCents ?? 0),
          },
        ].map((card) => (
          <Card key={card.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-slate-600">{card.label}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-lg font-semibold">{loadingCosts ? '...' : card.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Provider Connector Status</CardTitle>
          <CardDescription>Real provider snapshots only. Unavailable connectors are explicit.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {costProviders.map((provider) => (
            <div key={provider.key} className="rounded-md border border-slate-200 p-3 text-sm">
              <div className="flex items-center justify-between">
                <p className="font-medium">{provider.label}</p>
                <span className="text-slate-600">{provider.data?.status ?? 'unavailable'}</span>
              </div>
              <p className="mt-1 text-slate-600">
                Cost: {provider.data?.status === 'ok' ? formatMoney(provider.data?.cost_cents ?? 0) : '-'}
              </p>
              <p className="text-slate-500">
                Last updated: {provider.data?.updated_at ? new Date(provider.data.updated_at).toLocaleString() : 'Never'}
              </p>
              {provider.data?.error_message ? (
                <p className="mt-1 text-amber-700">{provider.data.error_message}</p>
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

export default function AdminAnalyticsPage() {
  const now = useMemo(() => new Date(), []);
  const defaultTo = formatDateInput(now);
  const defaultFrom = formatDateInput(new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000));

  const [fromDate, setFromDate] = useState(defaultFrom);
  const [toDate, setToDate] = useState(defaultTo);

  const from = useMemo(() => toStartTimestamp(fromDate), [fromDate]);
  const to = useMemo(() => toEndTimestamp(toDate), [toDate]);
  const hasInvalidRange = Boolean(from && to && from > to);
  const hasTooLargeRange = isRangeTooLarge(from, to);
  const hasRangeError = hasInvalidRange || hasTooLargeRange;

  const { data: businessData, isLoading: loadingBusiness } = usePlatformOwnerAnalytics({
    from,
    to,
    enabled: !hasRangeError,
  });

  const subscriptionStatusData = useMemo(
    () =>
      (businessData?.subscriptions?.statusBreakdown ?? []).map((entry: any) => ({
        status: entry.status,
        count: entry.count,
      })),
    [businessData]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Platform Analytics</h1>
        <p className="text-sm text-slate-600">
          Business KPIs, platform technical performance, and infrastructure cost tracking.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Date Range</CardTitle>
          <CardDescription>Applies to business, technical, and cost dashboards.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-500">From</label>
            <Input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-500">To</label>
            <Input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
          </div>
        </CardContent>
      </Card>

      {hasRangeError ? (
        <Card>
          <CardContent className="py-6 text-sm text-red-600">
            {hasInvalidRange
              ? 'Invalid range: "From" must be earlier than "To".'
              : `Date range cannot exceed ${MAX_ANALYTICS_RANGE_DAYS} days.`}
          </CardContent>
        </Card>
      ) : null}

      <Tabs defaultValue="business" className="space-y-4">
        <TabsList>
          <TabsTrigger value="business">Business</TabsTrigger>
          <TabsTrigger value="technical">Technical</TabsTrigger>
          <TabsTrigger value="costs">Costs</TabsTrigger>
        </TabsList>

        <TabsContent value="business" className="space-y-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
            {[
              { label: 'Total Users', value: String(businessData?.users?.total ?? 0) },
              { label: 'Total Restaurants', value: String(businessData?.restaurants?.total ?? 0) },
              {
                label: 'Revenue Subscriptions',
                value: String(businessData?.subscriptions?.revenueGeneratingCount ?? 0),
              },
              {
                label: 'Paid Invoices (Range)',
                value: formatMoney(businessData?.revenue?.paidInvoicesInRangeCents ?? 0),
              },
              {
                label: 'Projected MRR',
                value: formatMoney(businessData?.revenue?.projectedMrrCents ?? 0),
              },
              {
                label: 'Projected ARR',
                value: formatMoney(businessData?.revenue?.projectedArrCents ?? 0),
              },
              {
                label: 'Projected Revenue (Range)',
                value: formatMoney(businessData?.revenue?.projectedRevenueForRangeCents ?? 0),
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

          <Card>
            <CardHeader>
              <CardTitle>Subscription Status Mix</CardTitle>
              <CardDescription>Latest status per restaurant subscription.</CardDescription>
            </CardHeader>
            <CardContent className="h-80">
              {loadingBusiness ? (
                <p className="text-sm text-slate-500">Loading subscription status...</p>
              ) : subscriptionStatusData.length === 0 ? (
                <p className="text-sm text-slate-500">No subscription data for selected range.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={subscriptionStatusData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="status" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#0f766e" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="technical" className="space-y-6">
          <SectionErrorBoundary
            title="Technical Analytics"
            description="This section requires the latest Convex telemetry schema and functions."
          >
            <TechnicalTabContent from={from} to={to} hasInvalidRange={hasRangeError} />
          </SectionErrorBoundary>
        </TabsContent>

        <TabsContent value="costs" className="space-y-6">
          <SectionErrorBoundary
            title="Cost Analytics"
            description="This section requires the latest Convex cost snapshot schema and functions."
          >
            <CostsTabContent from={from} to={to} hasInvalidRange={hasRangeError} />
          </SectionErrorBoundary>
        </TabsContent>
      </Tabs>
    </div>
  );
}

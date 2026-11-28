"use client";

import { msg } from "@/lib/i18n/msg"
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  TrendingUp,
  TrendingDown,
  Clock,
  Users,
  Euro,
  ShoppingBag,
  Grid3x3,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
} from "recharts";
import { useDashboardPageData } from "@/lib/hooks/use-dashboard-optimized";
import { useRestaurantStore } from "@/lib/store/restaurant-store";
import { ActionCardsSection } from "@/components/dashboard/action-cards-section";
import { useTranslations } from 'next-intl';
import { formatCurrency, centsToEuros } from "@/lib/utils/currency";
import { cn } from "@/lib/utils";


const getStatusColor = (status: string) => {
  switch (status) {
    case "pending":
      return "bg-yellow-100 text-yellow-800 hover:bg-yellow-100";
    case "accepted":
      return "bg-indigo-100 text-indigo-800 hover:bg-indigo-100";
    case "preparing":
      return "bg-tasteo-primary text-tasteo-white hover:bg-tasteo-primary";
    case "ready":
      return "bg-tasteo-secondary text-tasteo-white hover:bg-tasteo-secondary";
    case "delivered":
      return "bg-tasteo-accent text-tasteo-white hover:bg-tasteo-accent";
    case "completed":
      return "bg-green-100 text-green-800 hover:bg-green-100";
    case "cancelled":
      return "bg-red-100 text-red-800 hover:bg-red-100";
    default:
      return "bg-gray-100 text-gray-800 hover:bg-gray-100";
  }
};

const getStatusText = (status: string, t: ReturnType<typeof useTranslations>) => {
  switch (status) {
    case "pending":
      return t('common.status.pending');
    case "accepted":
      return t('common.status.accepted');
    case "preparing":
      return t('common.status.preparing');
    case "ready":
      return t('common.status.ready');
    case "delivered":
      return t('common.status.delivered');
    case "completed":
      return t('common.status.completed');
    case "cancelled":
      return t('common.status.cancelled');
    default:
      return status;
  }
};

export default function DashboardPage() {
  const [timeRange, setTimeRange] = useState<"week" | "month">("week");
  const [isDark, setIsDark] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const { selectedRestaurant } = useRestaurantStore();
  const router = useRouter();
  const t = useTranslations();

  // Detect mobile viewport for chart sizing
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    setIsMobile(mq.matches);
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Detect dark mode for chart tooltips
  useEffect(() => {
    const checkDarkMode = () => {
      setIsDark(document.documentElement.classList.contains('dark'));
    };
    checkDarkMode();
    const observer = new MutationObserver(checkDarkMode);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class']
    });
    return () => observer.disconnect();
  }, []);

  // Fetch dashboard data using optimized hook
  const {
    stats,
    revenueData,
    popularItems,
    recentOrders,
    isLoadingStats,
    isLoadingRevenue,
    isLoadingPopularItems,
    isLoadingRecentOrders,
    error,
  } = useDashboardPageData(selectedRestaurant?._id || "", { period: timeRange });

  // Convert revenue data from cents to euros for chart display
  const revenueDataInEuros = (revenueData || []).map((day: { name: string; revenue: number; orders: number }) => ({
    ...day,
    revenue: centsToEuros(day.revenue)
  }));

  // Show error state
  if (error) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <p className="text-red-600 mb-2">
            {t('dashboard.errors.loadFailed')}
          </p>
          <p className="text-sm text-muted-foreground">{(error as Error)?.message || String(error)}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 overflow-x-hidden">
      {/* Action Cards Section - Keep as is */}
      {selectedRestaurant?._id && (
        <ActionCardsSection restaurantId={selectedRestaurant._id} />
      )}

      {/* Overview Section Container */}
      <Card className="rounded-xl shadow-sm">
        <CardHeader className="pb-4">
          <CardTitle className="text-xl font-bold">{msg("Resumen")}</CardTitle>
          <CardDescription>{t('dashboard.pageDescription')}</CardDescription>
        </CardHeader>
        <CardContent>
          {/* KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Card className="shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">{t('dashboard.kpis.salesToday')}</CardTitle>
                <Euro className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {isLoadingStats ? (
                    <div className="h-8 w-28 rounded bg-muted animate-pulse" />
                  ) : (
                    formatCurrency(stats?.todayRevenue ?? 0)
                  )}
                </div>
                <div className="flex items-center text-xs text-muted-foreground mt-1">
                  {stats?.revenueChange !== undefined && (
                    <>
                      {stats.revenueChange >= 0 ? (
                        <TrendingUp className="mr-1 h-3 w-3 text-green-600" />
                      ) : (
                        <TrendingDown className="mr-1 h-3 w-3 text-red-600" />
                      )}
                      {stats.revenueChange >= 0 ? "+" : ""}
                      {stats.revenueChange.toFixed(1)}% {msg("vs ayer")}
                    </>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {t('dashboard.kpis.activeOrders')}
                </CardTitle>
                <ShoppingBag className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {isLoadingStats ? (
                    <div className="h-8 w-16 rounded bg-gray-200 animate-pulse" />
                  ) : (
                    stats?.totalActiveOrders || 0
                  )}
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground mt-1">
                  {(stats?.acceptedOrders ?? 0) > 0 && (
                    <span className="flex items-center">
                      <span className="mr-1 h-2 w-2 rounded-full bg-indigo-500 inline-block" />
                      {stats?.acceptedOrders} {t('common.status.accepted').toLowerCase()}
                    </span>
                  )}
                  <span className="flex items-center">
                    <Clock className="mr-1 h-3 w-3 text-blue-600" />
                    {stats?.preparingOrders || 0} {t('common.status.preparing').toLowerCase()}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {t('dashboard.kpis.occupiedTables')}
                </CardTitle>
                <Grid3x3 className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {isLoadingStats ? (
                    <div className="h-8 w-20 rounded bg-gray-200 animate-pulse" />
                  ) : (
                    `${stats?.occupiedTables || 0}/${stats?.totalTables || 0}`
                  )}
                </div>
                <div className="flex items-center text-xs text-muted-foreground mt-1">
                  <Users className="mr-1 h-3 w-3 text-green-600" />
                  {stats?.occupancyRate.toFixed(0) || 0}% {msg("de ocupación")}
                </div>
              </CardContent>
            </Card>
          </div>
        </CardContent>
      </Card>

      {/* Data Analysis Section Container */}
      <Card className="rounded-xl shadow-sm">
        <CardHeader className="pb-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <CardTitle className="text-xl font-bold">{t('dashboard.chartsTitle')}</CardTitle>
              <CardDescription>
                {timeRange === "week" ? t('dashboard.timeRanges.last7Days') : t('dashboard.timeRanges.lastMonth')}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2 shrink-0 sm:gap-3">
              <Button
                variant={timeRange === "week" ? "default" : "outline"}
                size="sm"
                onClick={() => setTimeRange("week")}
                className={
                  timeRange === "week"
                    ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
                    : ""
                }
              >
                {t('dashboard.timeRanges.week')}
              </Button>
              <Button
                variant={timeRange === "month" ? "default" : "outline"}
                size="sm"
                onClick={() => setTimeRange("month")}
                className={
                  timeRange === "month"
                    ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
                    : ""
                }
              >
                {t('dashboard.timeRanges.month')}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {/* Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Revenue Chart */}
            <Card className="shadow-sm">
              <CardHeader>
                <div>
                  <CardTitle>{t('dashboard.charts.revenue.title')}</CardTitle>
                  <CardDescription>
                    {timeRange === "week" ? t('dashboard.charts.revenue.description') : t('dashboard.charts.revenue.description').replace("7 days", "month")}
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="px-0 sm:px-2 sm:pr-12">
                {isLoadingRevenue ? (
                  <div className="h-[300px] flex items-center justify-center">
                    <div className="h-[280px] w-full rounded bg-muted animate-pulse" />
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={300}>
                    <AreaChart data={revenueDataInEuros}>
                      <defs>
                        <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.8}/>
                          <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.1}/>
                        </linearGradient>
                      </defs>
                      <XAxis
                        dataKey="name"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: isMobile ? 10 : 12, fill: '#9CA3AF' }}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: isMobile ? 10 : 12, fill: '#9CA3AF' }}
                        width={isMobile ? 35 : undefined}
                      />
                      <Tooltip
                        formatter={(value) => [`€${value}`, t('dashboard.charts.revenue.title')]}
                        labelFormatter={(label) => `${label}`}
                        contentStyle={{
                          backgroundColor: isDark ? 'hsl(0, 2%, 13%)' : 'white',
                          border: isDark ? '1px solid hsl(0, 2%, 22%)' : '1px solid #E5E7EB',
                          borderRadius: '8px',
                          boxShadow: isDark ? '0 4px 6px -1px rgba(0, 0, 0, 0.3)' : '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                          color: isDark ? 'hsl(0, 0%, 95%)' : undefined
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="revenue"
                        stroke="#3B82F6"
                        strokeWidth={2}
                        fill="url(#colorRevenue)"
                        dot={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            {/* Popular Items */}
            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle>{t('dashboard.charts.popularItems.title')}</CardTitle>
                <CardDescription>
                  {timeRange === "week" ? t('dashboard.charts.popularItems.description') : t('dashboard.charts.popularItems.description').replace("week", "month")}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {isLoadingPopularItems ? (
                  <div className="h-[300px] flex items-center justify-center">
                    <div className="h-[280px] w-full rounded bg-muted animate-pulse" />
                  </div>
                ) : popularItems.length === 0 ? (
                  <div className="flex items-center justify-center h-[300px] text-muted-foreground">
                    {t('common.empty.noData')}
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart
                      data={popularItems.slice(0, 5).map((item: { name: string; sales: number }) => ({
                        name: item.name.length > 15 && isMobile ? item.name.slice(0, 13) + '…' : item.name,
                        value: item.sales
                      }))}
                      layout="vertical"
                      barCategoryGap={1}
                      margin={{ top: 0, right: isMobile ? 20 : 50, left: 0, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="barGradient" x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stopColor="#3B82F6" stopOpacity={0.2}/>
                          <stop offset="100%" stopColor="#3B82F6" stopOpacity={0.8}/>
                        </linearGradient>
                      </defs>
                      <XAxis type="number" hide />
                      <YAxis
                        type="category"
                        width={isMobile ? 90 : 150}
                        dataKey="name"
                        tick={{ fontSize: isMobile ? 10 : 11, fill: '#6B7280' }}
                      />
                      <Tooltip
                        formatter={(value) => [`${value} sales`]}
                        labelFormatter={(label) => label}
                        contentStyle={{
                          backgroundColor: isDark ? 'hsl(0, 2%, 13%)' : 'white',
                          border: isDark ? '1px solid hsl(0, 2%, 22%)' : '1px solid #E5E7EB',
                          borderRadius: '8px',
                          boxShadow: isDark ? '0 4px 6px -1px rgba(0, 0, 0, 0.3)' : '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                          color: isDark ? 'hsl(0, 0%, 95%)' : undefined
                        }}
                      />
                      <Bar
                        dataKey="value"
                        fill="url(#barGradient)"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>
        </CardContent>
      </Card>

      {/* Recent Orders Section Container */}
      <Card className="rounded-xl shadow-sm">
        <CardHeader className="pb-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <CardTitle className="text-xl font-bold">{t('dashboard.recentOrders.title')}</CardTitle>
              <CardDescription>{t('dashboard.recentOrders.description')}</CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={() => router.push('/dashboard/orders')}
            >
              {t('dashboard.recentOrders.viewAll')}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoadingRecentOrders ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-12 w-full rounded bg-gray-200 animate-pulse" />
              ))}
            </div>
          ) : recentOrders.length === 0 ? (
                <div className="flex items-center justify-center h-32 text-muted-foreground">
              {t('dashboard.recentOrders.noOrders')}
            </div>
          ) : (
            <>
              {/* Mobile card layout */}
              <div className="space-y-3 sm:hidden">
                {recentOrders.map(
                  (order: {
                    id: string;
                    code?: string;
                    customer: string;
                    items: string;
                    status: string;
                    time: string;
                    total: number;
                  }) => (
                    <div key={order.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm">#{order.code}</span>
                          <Badge className={cn("text-xs", getStatusColor(order.status))}>
                            {getStatusText(order.status, t)}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground truncate">{order.customer} &middot; {order.items}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-medium text-sm">{formatCurrency(order.total)}</p>
                        <p className="text-xs text-muted-foreground">{order.time}</p>
                      </div>
                    </div>
                  ),
                )}
              </div>

              {/* Desktop table layout */}
              <div className="hidden sm:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('dashboard.recentOrders.columns.order')}</TableHead>
                      <TableHead>{t('dashboard.recentOrders.columns.customer')}</TableHead>
                      <TableHead>{t('dashboard.recentOrders.columns.items')}</TableHead>
                      <TableHead>{t('dashboard.recentOrders.columns.status')}</TableHead>
                      <TableHead>{t('dashboard.recentOrders.columns.time')}</TableHead>
                      <TableHead>{t('dashboard.recentOrders.columns.total')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {recentOrders.map(
                      (order: {
                        id: string;
                        code?: string;
                        customer: string;
                        items: string;
                        status: string;
                        time: string;
                        total: number;
                      }) => (
                        <TableRow key={order.id}>
                          <TableCell className="font-medium">
                            #{order.code}
                          </TableCell>
                          <TableCell>{order.customer}</TableCell>
                          <TableCell className="max-w-[200px] truncate">
                            {order.items}
                          </TableCell>
                          <TableCell>
                            <Badge className={getStatusColor(order.status)}>
                              {getStatusText(order.status, t)}
                            </Badge>
                          </TableCell>
                          <TableCell>{order.time}</TableCell>
                          <TableCell className="font-medium">
                            {formatCurrency(order.total)}
                          </TableCell>
                        </TableRow>
                      ),
                    )}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

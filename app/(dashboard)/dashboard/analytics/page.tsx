"use client"

import { msg } from "@/lib/i18n/msg"
import { useState, useEffect } from "react"
import {
  TrendingUp,
  TrendingDown,
  Euro,
  ShoppingBag
} from "lucide-react"
import { toast } from "sonner"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell
} from "recharts"
import { useDashboard } from "@/lib/hooks/use-dashboard"
import { useDayOfWeekAnalytics } from "@/lib/hooks/use-dashboard"
import type { RevenueDataPoint, DayOfWeekAnalytics } from "@/lib/hooks/use-analytics"
import { Id } from "@/convex/_generated/dataModel"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { useSearchParams } from "next/navigation"
import { useTranslations, useLocale } from 'next-intl'
import { formatCurrency, centsToEuros } from "@/lib/utils/currency"
import { dateLocale } from "@/lib/utils/date-fns-locale"
import { DateRangeSelector, type DateRangeSelection } from "@/components/dashboard/date-range-selector"
import { ProductAnalyticsTable } from "@/components/dashboard/product-analytics-table"
import {
  useSupportRequestDetail,
  useSupportRequestMutations,
  useSupportRequests,
} from "@/lib/hooks/use-support-requests"
import { usePermissions } from "@/lib/hooks/use-permissions"

export default function AnalyticsPage() {
  const t = useTranslations()
  const locale = useLocale()
  const [timeRange, setTimeRange] = useState<"week" | "month">("week")
  const [customRange, setCustomRange] = useState<DateRangeSelection | null>(null)
  const [selectedMetric, setSelectedMetric] = useState("revenue")
  const [dayOfWeekMetric, setDayOfWeekMetric] = useState<"revenue" | "orders">("revenue")
  const [isDark, setIsDark] = useState(false)
  const [supportDialogOpen, setSupportDialogOpen] = useState(false)
  const [supportCategory, setSupportCategory] = useState<"bug" | "question" | "feature">("question")
  const [supportSubject, setSupportSubject] = useState("")
  const [supportBody, setSupportBody] = useState("")
  const [supportAttachments, setSupportAttachments] = useState("")
  const [supportComment, setSupportComment] = useState("")
  const [supportCommentAttachments, setSupportCommentAttachments] = useState("")
  const searchParams = useSearchParams()
  const supportRequestFromUrl = searchParams.get('supportRequestId') || undefined
  const [selectedSupportRequestId, setSelectedSupportRequestId] = useState<string | undefined>(supportRequestFromUrl)
  const { selectedRestaurant } = useRestaurantStore()
  const { role } = usePermissions()
  const canManageSupportRequests = role === "admin" || role === "restaurant_owner"

  // Detect dark mode for chart tooltips
  useEffect(() => {
    const checkDarkMode = () => {
      setIsDark(document.documentElement.classList.contains('dark'))
    }
    checkDarkMode()
    const observer = new MutationObserver(checkDarkMode)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    })
    return () => observer.disconnect()
  }, [])

  // Determine which date range to use
  const dateRangeConfig = customRange
    ? { startDate: customRange.startDate, endDate: customRange.endDate }
    : { period: timeRange }

  // Fetch analytics data
  const {
    revenueData,
    popularItems,
    hourlyData,
    isLoadingRevenue,
    isLoadingPopularItems,
    isLoadingHourly,
    error
  } = useDashboard(selectedRestaurant?._id || '', { ...dateRangeConfig, includeHourly: true, locale })

  // Fetch day-of-week analytics
  const {
    dayOfWeekData,
    isLoading: isLoadingDayOfWeek,
  } = useDayOfWeekAnalytics(selectedRestaurant?._id || '', { ...dateRangeConfig, locale })

  const { items: supportRequests, isLoading: isLoadingSupportRequests } = useSupportRequests({
    restaurantId: selectedRestaurant?._id,
    limit: 20,
    enabled: canManageSupportRequests && !!selectedRestaurant?._id,
  })
  const { data: supportDetail, isLoading: isLoadingSupportDetail } = useSupportRequestDetail({
    restaurantId: selectedRestaurant?._id,
    requestId: selectedSupportRequestId,
    enabled: canManageSupportRequests && !!selectedSupportRequestId && !!selectedRestaurant?._id,
  })
  const { createRequest, addRequestComment } = useSupportRequestMutations()

  useEffect(() => {
    if (supportRequestFromUrl) {
      setSelectedSupportRequestId(supportRequestFromUrl)
      return
    }
    if (!selectedSupportRequestId && supportRequests.length > 0) {
      setSelectedSupportRequestId(String(supportRequests[0]._id))
    }
  }, [selectedSupportRequestId, supportRequestFromUrl, supportRequests])

  // Add small padding value to ensure all days show in pie chart (even with 0 values)
  // Calculate padding as a percentage of the maximum value for consistent sizing
  // Revenue is in cents, so we work with cents for chart display
  const maxRevenueCents = Math.max(...dayOfWeekData.map((d: DayOfWeekAnalytics) => d.revenue), 1)
  const maxOrders = Math.max(...dayOfWeekData.map((d: DayOfWeekAnalytics) => d.orders), 1)
  const minRevenuePadding = maxRevenueCents * 0.02 // 2% of max for values near 0
  const minOrdersPadding = maxOrders * 0.02 // 2% of max for values near 0

  const dayOfWeekDataWithPadding = dayOfWeekData.map((day: DayOfWeekAnalytics) => {
    // Add variance: 0 gets 2%, values 0.1-100 get interpolated between 2-5%
    // Revenue is in cents, so threshold is 100 (1 euro)
    const getRevenueDisplay = (revenue: number) => {
      if (revenue === 0) return minRevenuePadding;
      if (revenue < 100 && revenue > 0) {
        // Interpolate between 2% and actual value for small values
        return Math.max(revenue, minRevenuePadding * (1 + revenue / 100));
      }
      return revenue;
    };

    const getOrdersDisplay = (orders: number) => {
      if (orders === 0) return minOrdersPadding;
      if (orders < 2 && orders > 0) {
        return Math.max(orders, minOrdersPadding * (1 + orders));
      }
      return orders;
    };

    return {
      ...day,
      // Convert revenue to euros for display in chart
      revenueEuros: centsToEuros(day.revenue),
      displayRevenue: getRevenueDisplay(day.revenue),
      displayOrders: getOrdersDisplay(day.orders),
    };
  })

  const handleCustomRangeApply = (selection: DateRangeSelection) => {
    setCustomRange(selection)
  }

  const handleQuickRangeSelect = (range: "week" | "month") => {
    setTimeRange(range)
    setCustomRange(null) // Clear custom range when using quick select
  }

  const getTimeRangeLabel = () => {
    if (customRange?.startDate && customRange?.endDate) {
      return `${customRange.startDate.toLocaleDateString(dateLocale(locale))} - ${customRange.endDate.toLocaleDateString(dateLocale(locale))}`
    }
    return timeRange === "week" ? t('analytics.timeRanges.last7Days') : t('analytics.timeRanges.lastMonth')
  }

  const getChartDescription = (type: 'revenue' | 'orders') => {
    if (customRange) {
      return type === 'revenue'
        ? t('analytics.charts.revenue.descriptionCustom')
        : t('analytics.charts.orders.descriptionCustom')
    }
    if (timeRange === "week") {
      return type === 'revenue'
        ? t('analytics.charts.revenue.description')
        : t('analytics.charts.orders.description')
    }
    return type === 'revenue'
      ? t('analytics.charts.revenue.descriptionMonth')
      : t('analytics.charts.orders.descriptionMonth')
  }

  // Calculate totals from real data (revenue is in cents)
  const totalRevenueCents = revenueData.reduce((sum: number, day: RevenueDataPoint) => sum + day.revenue, 0)
  const totalOrders = revenueData.reduce((sum: number, day: RevenueDataPoint) => sum + day.orders, 0)
  const avgTicketCents = totalOrders > 0 ? Math.round(totalRevenueCents / totalOrders) : 0

  // Calculate growth (simplified - comparing first half vs second half of period)
  const midPoint = Math.floor(revenueData.length / 2)
  const firstHalfRevenueCents = revenueData.slice(0, midPoint).reduce((sum: number, day: RevenueDataPoint) => sum + day.revenue, 0)
  const secondHalfRevenueCents = revenueData.slice(midPoint).reduce((sum: number, day: RevenueDataPoint) => sum + day.revenue, 0)
  const revenueGrowth = firstHalfRevenueCents > 0 ? ((secondHalfRevenueCents - firstHalfRevenueCents) / firstHalfRevenueCents * 100) : 0

  const firstHalfOrders = revenueData.slice(0, midPoint).reduce((sum: number, day: RevenueDataPoint) => sum + day.orders, 0)
  const secondHalfOrders = revenueData.slice(midPoint).reduce((sum: number, day: RevenueDataPoint) => sum + day.orders, 0)
  const ordersGrowth = firstHalfOrders > 0 ? ((secondHalfOrders - firstHalfOrders) / firstHalfOrders * 100) : 0

  // Convert revenue data to euros for chart display
  const revenueDataInEuros = revenueData.map((day: RevenueDataPoint) => ({
    ...day,
    revenue: centsToEuros(day.revenue)
  }))

  const selectedSupportRequest = supportDetail?.request
  const selectedSupportEvents = supportDetail?.events ?? []

  const parseAttachmentUrls = (value: string) =>
    value
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((url) => ({ type: "url", url }))

  const parseAttachmentUrl = (attachment: unknown) => {
    if (typeof attachment === "string") {
      return attachment
    }
    if (typeof attachment === "object" && attachment !== null && "url" in attachment) {
      const maybeUrl = (attachment as { url?: unknown }).url
      return typeof maybeUrl === "string" ? maybeUrl : null
    }
    return null
  }

  const handleCreateSupportRequest = async () => {
    if (!canManageSupportRequests) {
      toast.error(msg("Solo los propietarios o administradores pueden gestionar solicitudes de soporte"))
      return
    }

    if (!selectedRestaurant?._id) {
      toast.error(msg("Selecciona primero un restaurante"))
      return
    }

    if (!supportSubject.trim() || !supportBody.trim()) {
      toast.error(msg("El asunto y el mensaje son obligatorios"))
      return
    }

    try {
      const result = await createRequest({
        restaurantId: selectedRestaurant._id,
        category: supportCategory,
        subject: supportSubject.trim(),
        body: supportBody.trim(),
        attachments: parseAttachmentUrls(supportAttachments),
      })

      setSupportDialogOpen(false)
      setSupportSubject("")
      setSupportBody("")
      setSupportAttachments("")
      setSelectedSupportRequestId(String(result.requestId))
      toast.success(msg("Solicitud de soporte creada"))
    } catch (error) {
      toast.error((error as Error)?.message || msg('No se pudo crear la solicitud de soporte'))
    }
  }

  const handleAddSupportComment = async () => {
    if (!canManageSupportRequests) {
      toast.error(msg("Solo los propietarios o administradores pueden gestionar solicitudes de soporte"))
      return
    }

    if (!selectedRestaurant?._id || !selectedSupportRequestId || !supportComment.trim()) {
      return
    }

    try {
      await addRequestComment({
        restaurantId: selectedRestaurant._id,
        requestId: selectedSupportRequestId as Id<'restaurant_support_requests'>,
        body: supportComment.trim(),
        attachments: parseAttachmentUrls(supportCommentAttachments),
      })
      setSupportComment("")
      setSupportCommentAttachments("")
      toast.success(msg("Comentario añadido"))
    } catch (error) {
      toast.error((error as Error)?.message || msg('No se pudo añadir el comentario'))
    }
  }

  // Show error state
  if (error) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <p className="text-red-600 mb-2">{t('analytics.errors.loadFailed')}</p>
          <p className="text-sm text-gray-600 dark:text-muted-foreground">{(error as Error)?.message || String(error)}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-foreground">{t('analytics.pageTitle')}</h1>
          <p className="text-gray-600 dark:text-muted-foreground">{t('analytics.pageDescription')}</p>
        </div>
        {canManageSupportRequests ? (
          <Dialog open={supportDialogOpen} onOpenChange={setSupportDialogOpen}>
            <DialogTrigger asChild>
              <Button type="button" variant="outline">{msg("Enviar solicitud o pregunta")}</Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[560px]">
              <DialogHeader>
                <DialogTitle>{msg("Enviar solicitud o pregunta")}</DialogTitle>
                <DialogDescription>
                  {msg("Envía sugerencias, informa de errores o pide ayuda sobre la plataforma.")}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="space-y-1">
                  <Label>{msg("Categoría")}</Label>
                  <select
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={supportCategory}
                    onChange={(event) => setSupportCategory(event.target.value as "bug" | "question" | "feature")}
                  >
                    <option value="question">{msg("Pregunta")}</option>
                    <option value="bug">{msg("Fallo")}</option>
                    <option value="feature">{msg("Mejora")}</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label>{msg("Asunto")}</Label>
                  <input
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={supportSubject}
                    onChange={(event) => setSupportSubject(event.target.value)}
                    placeholder={msg("Resumen breve")}
                  />
                </div>
                <div className="space-y-1">
                  <Label>{msg("Mensaje")}</Label>
                  <Textarea
                    value={supportBody}
                    onChange={(event) => setSupportBody(event.target.value)}
                    rows={5}
                    placeholder={msg("Describe el problema, la pregunta o la solicitud")}
                  />
                </div>
                <div className="space-y-1">
                  <Label>{msg("Adjuntos (enlaces opcionales)")}</Label>
                  <input
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={supportAttachments}
                    onChange={(event) => setSupportAttachments(event.target.value)}
                    placeholder="https://... , https://..."
                  />
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setSupportDialogOpen(false)}>
                  {msg("Cancelar")}
                </Button>
                <Button type="button" onClick={() => void handleCreateSupportRequest()}>
                  {msg("Enviar solicitud")}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : null}
      </div>

      {/* Charts Section Header with Date Range Selector */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-foreground">{t('analytics.dataAnalysis.title')}</h2>
          <p className="text-sm text-gray-600 dark:text-muted-foreground">
            {getTimeRangeLabel()}
          </p>
        </div>
        <div className="flex flex-col items-end gap-2 sm:flex-row sm:items-center sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3">
            <Button
              variant={timeRange === "week" && !customRange ? "default" : "outline"}
              size="md"
              onClick={() => handleQuickRangeSelect("week")}
              className={
                timeRange === "week" && !customRange
                  ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
                  : ""
              }
            >
              {t('analytics.timeRanges.week')}
            </Button>
            <Button
              variant={timeRange === "month" && !customRange ? "default" : "outline"}
              size="md"
              onClick={() => handleQuickRangeSelect("month")}
              className={
                timeRange === "month" && !customRange
                  ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
                  : ""
              }
            >
              {t('analytics.timeRanges.month')}
            </Button>
          </div>
          <DateRangeSelector
            onApply={handleCustomRangeApply}
            currentSelection={customRange || undefined}
          />
        </div>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t('analytics.metrics.totalRevenue.title')}</CardTitle>
            <Euro className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {isLoadingRevenue ? (
                <div className="h-8 w-28 rounded bg-gray-200 animate-pulse" />
              ) : (
                formatCurrency(totalRevenueCents)
              )}
            </div>
            <div className="flex items-center text-xs text-muted-foreground">
              {revenueGrowth > 0 ? (
                <TrendingUp className="mr-1 h-3 w-3 text-green-600" />
              ) : (
                <TrendingDown className="mr-1 h-3 w-3 text-red-600" />
              )}
              {revenueGrowth.toFixed(1)}% {t('analytics.metrics.totalRevenue.vsPrevious')}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t('analytics.metrics.totalOrders.title')}</CardTitle>
            <ShoppingBag className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {isLoadingRevenue ? (
                <div className="h-8 w-16 rounded bg-gray-200 animate-pulse" />
              ) : (
                totalOrders
              )}
            </div>
            <div className="flex items-center text-xs text-muted-foreground">
              {ordersGrowth > 0 ? (
                <TrendingUp className="mr-1 h-3 w-3 text-green-600" />
              ) : (
                <TrendingDown className="mr-1 h-3 w-3 text-red-600" />
              )}
              {ordersGrowth.toFixed(1)}% {t('analytics.metrics.totalOrders.vsPrevious')}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t('analytics.metrics.avgTicket.title')}</CardTitle>
            <Euro className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {isLoadingRevenue ? (
                <div className="h-8 w-24 rounded bg-gray-200 animate-pulse" />
              ) : (
                formatCurrency(avgTicketCents)
              )}
            </div>
            <div className="flex items-center text-xs text-muted-foreground">
              <TrendingUp className="mr-1 h-3 w-3 text-green-600" />
              {t('analytics.metrics.avgTicket.calculated')}
            </div>
          </CardContent>
        </Card>

      </div>

      {/* Support Requests */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>{msg("Tus solicitudes de soporte")}</CardTitle>
            <CardDescription>{msg("Consulta el estado de las solicitudes de este restaurante.")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {!canManageSupportRequests ? (
              <p className="text-sm text-gray-500 dark:text-muted-foreground">
                {msg("Solo los propietarios o administradores pueden ver las solicitudes.")}
              </p>
            ) : isLoadingSupportRequests ? (
              <p className="text-sm text-gray-500 dark:text-muted-foreground">{msg("Cargando solicitudes...")}</p>
            ) : supportRequests.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-muted-foreground">{msg("Aún no hay solicitudes.")}</p>
            ) : (
              supportRequests.map((request) => (
                <button
                  key={request._id}
                  type="button"
                  onClick={() => setSelectedSupportRequestId(String(request._id))}
                  className={`w-full rounded-md border p-3 text-left transition ${
                    selectedSupportRequestId === String(request._id)
                      ? 'border-primary bg-primary/5'
                      : 'border-border hover:bg-muted/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate font-medium">{request.subject}</p>
                    <span className="text-xs text-muted-foreground">{t(`analytics.support.statuses.${request.status}`)}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t(`analytics.support.categories.${request.category}`)} · {new Date(request.created_at).toLocaleDateString(dateLocale(locale))}
                  </p>
                </button>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{msg("Historial de la solicitud")}</CardTitle>
            <CardDescription>
              {selectedSupportRequest ? selectedSupportRequest.subject : msg("Selecciona una solicitud para ver los detalles")}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {!canManageSupportRequests ? (
              <p className="text-sm text-gray-500 dark:text-muted-foreground">
                {msg("Solo los propietarios o administradores pueden ver el historial.")}
              </p>
            ) : !selectedSupportRequestId ? (
              <p className="text-sm text-gray-500 dark:text-muted-foreground">{msg("Selecciona una solicitud de la lista.")}</p>
            ) : isLoadingSupportDetail ? (
              <p className="text-sm text-gray-500 dark:text-muted-foreground">{msg("Cargando historial...")}</p>
            ) : (
              <>
                {selectedSupportRequest ? (
                  <div className="rounded-md bg-muted p-3 text-sm">
                    <p><span className="font-medium">{msg("Estado:")}</span> {t(`analytics.support.statuses.${selectedSupportRequest.status}`)}</p>
                    <p><span className="font-medium">{msg("Prioridad:")}</span> {t(`analytics.support.priorities.${selectedSupportRequest.priority}`)}</p>
                    <p className="mt-2 whitespace-pre-wrap">{selectedSupportRequest.body}</p>
                  </div>
                ) : null}

                <div className="space-y-2">
                  {selectedSupportEvents.length === 0 ? (
                    <p className="text-sm text-gray-500 dark:text-muted-foreground">{msg("Aún no hay movimientos.")}</p>
                  ) : (
                    selectedSupportEvents.map((event) => (
                      <div key={event._id} className="rounded-md border border-border p-3 text-sm">
                        <p className="text-xs text-muted-foreground">
                          {new Date(event.created_at).toLocaleString(dateLocale(locale))} · {t(`analytics.support.events.${event.event_type}`)}
                        </p>
                        {event.body ? <p className="mt-1 whitespace-pre-wrap">{event.body}</p> : null}
                        {Array.isArray(event.attachments) && event.attachments.length > 0 ? (
                          <div className="mt-2 space-y-1 text-xs">
                            {event.attachments.map((attachment: unknown, index: number) => {
                              const attachmentUrl = parseAttachmentUrl(attachment)
                              if (!attachmentUrl) {
                                return null
                              }

                              return (
                                <a
                                  key={`${event._id}-${index}`}
                                  className="block text-blue-600 hover:underline"
                                  href={attachmentUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {attachmentUrl}
                                </a>
                              )
                            })}
                          </div>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>

                {selectedSupportRequest ? (
                  <div className="space-y-2">
                    <Label>{msg("Añadir comentario")}</Label>
                    <Textarea
                      value={supportComment}
                      onChange={(event) => setSupportComment(event.target.value)}
                      rows={3}
                      placeholder={msg("Añade más detalles o información")}
                    />
                    <input
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                      value={supportCommentAttachments}
                      onChange={(event) => setSupportCommentAttachments(event.target.value)}
                      placeholder={msg("Enlaces adjuntos (opcional)")}
                    />
                    <Button type="button" onClick={() => void handleAddSupportComment()} disabled={!supportComment.trim()}>
                      {msg("Añadir comentario")}
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Revenue Chart */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>
                  {selectedMetric === "revenue"
                    ? t('analytics.charts.revenue.title')
                    : t('analytics.charts.orders.title')
                  }
                </CardTitle>
                <CardDescription>
                  {getChartDescription(selectedMetric as 'revenue' | 'orders')}
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant={selectedMetric === "revenue" ? "default" : "outline"}
                  size="md"
                  onClick={() => setSelectedMetric("revenue")}
                  className={selectedMetric === "revenue" ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25" : ""}
                >
                  {t('analytics.charts.revenue.button')}
                </Button>
                <Button
                  variant={selectedMetric === "orders" ? "default" : "outline"}
                  size="md"
                  onClick={() => setSelectedMetric("orders")}
                  className={selectedMetric === "orders" ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25" : ""}
                >
                  {t('analytics.charts.orders.button')}
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="px-2 pr-12">
            {isLoadingRevenue ? (
              <div className="flex items-center justify-center h-[300px]">
                <div className="h-[280px] w-full rounded bg-gray-200 animate-pulse" />
              </div>
            ) : revenueData.length === 0 ? (
              <div className="flex items-center justify-center h-[300px] text-gray-500 dark:text-muted-foreground">
                {t('analytics.empty.revenue')}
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
                    tick={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }}
                  />
                  <Tooltip
                    formatter={(value) => [
                      selectedMetric === "revenue" ? `${value}€` : value,
                      selectedMetric === "revenue"
                        ? t('analytics.charts.revenue.label')
                        : t('analytics.charts.orders.label')
                    ]}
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
                    dataKey={selectedMetric}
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

        {/* Orders by Hour */}
        <Card>
          <CardHeader>
            <CardTitle>{t('analytics.charts.hourly.title')}</CardTitle>
            <CardDescription>{t('analytics.charts.hourly.description')}</CardDescription>
          </CardHeader>
          <CardContent className="px-2 pr-12">
            {isLoadingHourly ? (
              <div className="flex items-center justify-center h-[300px]">
                <div className="h-[280px] w-full rounded bg-gray-200 animate-pulse" />
              </div>
            ) : !hourlyData || hourlyData.length === 0 ? (
              <div className="flex items-center justify-center h-[300px] text-gray-500 dark:text-muted-foreground">
                {t('analytics.empty.hourly')}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={hourlyData}>
                  <XAxis
                    dataKey="hour"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 10, fill: 'var(--color-muted-foreground)' }}
                    interval={2}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }}
                    allowDecimals={false}
                  />
                  <Tooltip
                    formatter={(value) => [`${value} ${t('analytics.charts.hourly.tooltipLabel')}`]}
                    contentStyle={{
                      backgroundColor: isDark ? 'hsl(0, 2%, 13%)' : 'white',
                      border: isDark ? '1px solid hsl(0, 2%, 22%)' : '1px solid #E5E7EB',
                      borderRadius: '8px',
                      boxShadow: isDark ? '0 4px 6px -1px rgba(0, 0, 0, 0.3)' : '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                      color: isDark ? 'hsl(0, 0%, 95%)' : undefined
                    }}
                  />
                  <Bar dataKey="orders" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Additional Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Top Selling Items */}
        <Card>
          <CardHeader>
            <CardTitle>{t('analytics.charts.popularItems.title')}</CardTitle>
            <CardDescription>
              {customRange
                ? t('analytics.charts.popularItems.descriptionCustom')
                : timeRange === "week"
                ? t('analytics.charts.popularItems.description')
                : t('analytics.charts.popularItems.descriptionMonth')
              }
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoadingPopularItems ? (
              <div className="flex items-center justify-center h-[300px]">
                <div className="h-[280px] w-full rounded bg-gray-200 animate-pulse" />
              </div>
            ) : popularItems.length === 0 ? (
              <div className="flex items-center justify-center h-[300px] text-gray-500 dark:text-muted-foreground">
                {t('analytics.empty.popularItems')}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <BarChart
                  data={popularItems.slice(0, 5).map((item: { name: string; sales: number }) => ({
                    name: item.name,
                    value: item.sales
                  }))}
                  layout="vertical"
                  barCategoryGap={1}
                  margin={{ top: 0, right: 50, left: 0, bottom: 0 }}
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
                    width={150}
                    dataKey="name"
                    tick={{ fontSize: 11, fill: 'var(--color-muted-foreground)' }}
                  />
                  <Tooltip
                    formatter={(value) => [`${value} ${t('analytics.charts.popularItems.tooltipLabel')}`]}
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
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Day of Week Performance */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>{t('analytics.charts.dayOfWeek.title')}</CardTitle>
                <CardDescription>{t('analytics.charts.dayOfWeek.description')}</CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant={dayOfWeekMetric === "revenue" ? "default" : "outline"}
                  size="md"
                  onClick={() => setDayOfWeekMetric("revenue")}
                  className={dayOfWeekMetric === "revenue" ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25" : ""}
                >
                  {t('analytics.charts.revenue.button')}
                </Button>
                <Button
                  variant={dayOfWeekMetric === "orders" ? "default" : "outline"}
                  size="md"
                  onClick={() => setDayOfWeekMetric("orders")}
                  className={dayOfWeekMetric === "orders" ? "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25" : ""}
                >
                  {t('analytics.charts.orders.button')}
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="px-2 pr-12">
            {isLoadingDayOfWeek ? (
              <div className="flex items-center justify-center h-[300px]">
                <div className="h-[280px] w-full rounded bg-gray-200 animate-pulse" />
              </div>
            ) : !dayOfWeekData || dayOfWeekData.length === 0 ? (
              <div className="flex items-center justify-center h-[300px] text-gray-500 dark:text-muted-foreground">
                {t('analytics.empty.dayOfWeek')}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <PieChart margin={{ top: 20, right: 20, bottom: 20, left: 20 }}>
                  <Pie
                    data={dayOfWeekDataWithPadding}
                    cx="50%"
                    cy="50%"
                    innerRadius={70}
                    outerRadius={110}
                    fill="#3B82F6"
                    dataKey={dayOfWeekMetric === "revenue" ? "displayRevenue" : "displayOrders"}
                    label={({ day }) => day}
                    labelLine={false}
                    minAngle={5}
                    paddingAngle={1}
                  >
                    {dayOfWeekDataWithPadding.map((entry: DayOfWeekAnalytics & { displayRevenue: number; displayOrders: number }, index: number) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={`hsl(${220 + index * 15}, 80%, ${55 + index * 5}%)`}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload[0]) return null;
                      const data = payload[0].payload;
                      // Revenue is in cents, format it; orders is a count
                      const formattedValue = dayOfWeekMetric === "revenue"
                        ? formatCurrency(data.revenue)
                        : data.orders;

                      return (
                        <div style={{
                          backgroundColor: isDark ? 'hsl(0, 2%, 13%)' : 'white',
                          border: isDark ? '1px solid hsl(0, 2%, 22%)' : '1px solid #E5E7EB',
                          borderRadius: '8px',
                          boxShadow: isDark ? '0 4px 6px -1px rgba(0, 0, 0, 0.3)' : '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                          padding: '8px 12px',
                          color: isDark ? 'hsl(0, 0%, 95%)' : undefined
                        }}>
                          <div style={{ fontWeight: 600, marginBottom: '4px', color: isDark ? 'hsl(0, 0%, 95%)' : undefined }}>
                            {data.dayFull}
                          </div>
                          <div style={{ color: isDark ? 'hsl(0, 0%, 70%)' : '#6B7280', fontSize: '14px' }}>
                            {dayOfWeekMetric === "revenue"
                              ? t('analytics.charts.revenue.label')
                              : t('analytics.charts.orders.label')
                            }: {formattedValue}
                          </div>
                        </div>
                      );
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

      </div>

      {/* Product Analytics Table */}
      <ProductAnalyticsTable
        restaurantId={selectedRestaurant?._id || ''}
        period={customRange ? undefined : timeRange}
        startDate={customRange?.startDate}
        endDate={customRange?.endDate}
      />

    </div>
  )
} 

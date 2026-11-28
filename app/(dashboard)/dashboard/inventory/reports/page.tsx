"use client";

import { useState, useEffect, useMemo } from "react";
import { useTranslations, useLocale } from "next-intl";
import {
  TrendingUp,
  TrendingDown,
  Download,
  AlertTriangle,
  DollarSign,
  Trash2,
  BarChart3,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { useRestaurantStore } from "@/lib/store/restaurant-store";
import {
  useInventoryValuation,
  usePourCostAnalysis,
  useLowMarginItems,
  useCostTrends,
  useWasteReport,
  type CategoryValuation,
  type PourCostItem,
  type LowMarginItem,
} from "@/lib/hooks/use-inventory-analytics";
import { formatCurrency, centsToEuros } from "@/lib/utils/currency";
import { dateLocale } from "@/lib/utils/date-fns-locale";
import {
  DateRangeSelector,
  type DateRangeSelection,
} from "@/components/dashboard/date-range-selector";

// Color palette for charts
const CHART_COLORS = [
  "#3B82F6", // blue
  "#10B981", // green
  "#F59E0B", // amber
  "#EF4444", // red
  "#8B5CF6", // purple
  "#EC4899", // pink
  "#06B6D4", // cyan
  "#84CC16", // lime
];

// Chart data types
interface CategoryChartDataPoint {
  name: string;
  value: number;
  percentage: number;
}

// Margin threshold for low margin warnings
const LOW_MARGIN_THRESHOLD = 30;

export default function InventoryReportsPage() {
  const { selectedRestaurant } = useRestaurantStore();
  const t = useTranslations("inventory.reports");
  const tCategories = useTranslations("inventory.ingredientForm.categories");
  const tUnits = useTranslations("inventory.units");
  const locale = useLocale();

  // Date range state
  const [customRange, setCustomRange] = useState<DateRangeSelection | null>(
    null
  );
  const [timeRange, setTimeRange] = useState<"week" | "month">("month");

  // Dark mode detection for chart styling
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const checkDarkMode = () => {
      setIsDark(document.documentElement.classList.contains("dark"));
    };
    checkDarkMode();
    const observer = new MutationObserver(checkDarkMode);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  // Calculate date range
  const dateRange = useMemo(() => {
    if (customRange) {
      return {
        startDate: customRange.startDate.getTime(),
        endDate: customRange.endDate.getTime(),
      };
    }
    const now = Date.now();
    const daysBack = timeRange === "week" ? 7 : 30;
    return {
      startDate: now - daysBack * 24 * 60 * 60 * 1000,
      endDate: now,
    };
  }, [customRange, timeRange]);

  // Fetch analytics data
  const { valuation, isLoading: isLoadingValuation } = useInventoryValuation(
    selectedRestaurant?._id
  );
  const { items: pourCostItems, isLoading: isLoadingPourCost } =
    usePourCostAnalysis(selectedRestaurant?._id, { sortBy: "pourCost" });
  const { items: lowMarginItems, isLoading: isLoadingLowMargin } =
    useLowMarginItems(selectedRestaurant?._id, LOW_MARGIN_THRESHOLD);
  const { trends: costTrends, isLoading: isLoadingCostTrends } = useCostTrends(
    selectedRestaurant?._id,
    dateRange.startDate,
    dateRange.endDate
  );
  const { report: wasteReport, isLoading: isLoadingWaste } = useWasteReport(
    selectedRestaurant?._id,
    dateRange.startDate,
    dateRange.endDate
  );

  // Calculate average pour cost
  const averagePourCost = useMemo(() => {
    if (!pourCostItems || pourCostItems.length === 0) return 0;
    const total = pourCostItems.reduce(
      (acc, item) => acc + item.pourCostPercent,
      0
    );
    return total / pourCostItems.length;
  }, [pourCostItems]);

  // Prepare category valuation data for pie chart
  const categoryChartData: CategoryChartDataPoint[] = useMemo(() => {
    return valuation.categories.slice(0, 8).map((cat: CategoryValuation) => ({
      name: tCategories(cat.category),
      value: centsToEuros(cat.totalValue),
      percentage: cat.percentOfTotal,
    }));
  }, [valuation.categories, tCategories]);

  // Prepare cost trend data for line chart
  const costTrendChartData = useMemo(() => {
    return costTrends.map((point) => ({
      date: point.date,
      averageCost: centsToEuros(point.averageCost),
      changes: point.totalChanges,
      increased: point.increasedCount,
      decreased: point.decreasedCount,
    }));
  }, [costTrends]);

  // Prepare waste data for bar chart
  const wasteChartData = useMemo(() => {
    return wasteReport.byIngredient.slice(0, 10).map((item) => ({
      name:
        item.ingredientName.length > 15
          ? item.ingredientName.substring(0, 15) + "..."
          : item.ingredientName,
      fullName: item.ingredientName,
      cost: centsToEuros(item.totalWasteCost),
      incidents: item.wasteIncidents,
    }));
  }, [wasteReport.byIngredient]);

  // CSV Export function
  const exportToCSV = () => {
    const rows: string[][] = [];

    // Header section
    rows.push([t("csv.title")]);
    rows.push([t("csv.generated", { date: new Date().toLocaleString(dateLocale(locale)) })]);
    rows.push([
      t("csv.period", {
        start: new Date(dateRange.startDate).toLocaleDateString(dateLocale(locale)),
        end: new Date(dateRange.endDate).toLocaleDateString(dateLocale(locale)),
      }),
    ]);
    rows.push([]);

    // Inventory Valuation
    rows.push([`=== ${t("csv.valuation")} ===`]);
    rows.push([t("csv.totalValue"), formatCurrency(valuation.totalValue)]);
    rows.push([t("csv.totalIngredients"), valuation.ingredientCount.toString()]);
    rows.push([]);
    rows.push([t("csv.category"), t("csv.value"), t("csv.percentage")]);
    valuation.categories.forEach((cat: CategoryValuation) => {
      rows.push([
        tCategories(cat.category),
        formatCurrency(cat.totalValue),
        `${cat.percentOfTotal.toFixed(1)}%`,
      ]);
    });
    rows.push([]);

    // Pour Cost Analysis
    rows.push([`=== ${t("csv.pourCost")} ===`]);
    rows.push([t("csv.averagePourCost"), `${averagePourCost.toFixed(1)}%`]);
    rows.push([]);
    rows.push([t("csv.item"), t("csv.price"), t("csv.cost"), t("csv.pourCostPercent"), t("csv.margin")]);
    pourCostItems.forEach((item: PourCostItem) => {
      rows.push([
        item.itemName,
        formatCurrency(item.itemPrice),
        formatCurrency(item.recipeCost),
        `${item.pourCostPercent.toFixed(1)}%`,
        formatCurrency(item.profitMargin),
      ]);
    });
    rows.push([]);

    // Low Margin Items
    rows.push([`=== ${t("csv.lowMargin")} ===`]);
    rows.push([t("csv.item"), t("csv.category"), t("csv.price"), t("csv.cost"), t("csv.marginPercent")]);
    lowMarginItems.forEach((item: LowMarginItem) => {
      rows.push([
        item.itemName,
        item.categoryName || t("csv.notAvailable"),
        formatCurrency(item.price),
        formatCurrency(item.cost),
        `${item.marginPercent.toFixed(1)}%`,
      ]);
    });
    rows.push([]);

    // Waste Report
    rows.push([`=== ${t("csv.waste")} ===`]);
    rows.push([t("csv.totalWasteCost"), formatCurrency(wasteReport.totalWasteCost)]);
    rows.push([t("csv.totalIncidents"), wasteReport.wasteIncidents.toString()]);
    rows.push([]);
    rows.push([t("csv.ingredient"), t("csv.category"), t("csv.quantity"), t("csv.cost"), t("csv.incidents")]);
    wasteReport.byIngredient.forEach((item) => {
      rows.push([
        item.ingredientName,
        tCategories(item.category),
        `${item.totalWasteQuantity.toFixed(2)} ${tUnits(item.baseUnit)}`,
        formatCurrency(item.totalWasteCost),
        item.wasteIncidents.toString(),
      ]);
    });

    // Convert to CSV string
    const csvContent = rows
      .map((row) =>
        row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")
      )
      .join("\n");

    // Download file
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute(
      "download",
      `inventory-report-${new Date().toISOString().split("T")[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Event handlers
  const handleCustomRangeApply = (selection: DateRangeSelection) => {
    setCustomRange(selection);
  };

  const handleQuickRangeSelect = (range: "week" | "month") => {
    setTimeRange(range);
    setCustomRange(null);
  };

  // Tooltip styles for dark mode
  const tooltipStyle = {
    backgroundColor: isDark ? "hsl(0, 2%, 13%)" : "white",
    border: isDark ? "1px solid hsl(0, 2%, 22%)" : "1px solid #E5E7EB",
    borderRadius: "8px",
    boxShadow: isDark
      ? "0 4px 6px -1px rgba(0, 0, 0, 0.3)"
      : "0 4px 6px -1px rgba(0, 0, 0, 0.1)",
    color: isDark ? "hsl(0, 0%, 95%)" : undefined,
  };

  if (!selectedRestaurant) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <p className="text-muted-foreground">{t("noRestaurant")}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            {t("pageTitle")}
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            {t("pageDescription")}
          </p>
        </div>
        <Button onClick={exportToCSV} variant="outline" className="gap-2">
          <Download className="h-4 w-4" />
          {t("exportCSV")}
        </Button>
      </div>

      {/* Date Range Selector */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-foreground">
            {t("dateRange.title")}
          </h2>
          <p className="text-sm text-gray-600 dark:text-muted-foreground">
            {customRange
              ? `${customRange.startDate.toLocaleDateString(dateLocale(locale))} - ${customRange.endDate.toLocaleDateString(dateLocale(locale))}`
              : t(`dateRange.${timeRange}`)}
          </p>
        </div>
        <div className="flex items-center gap-3">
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
            {t("dateRange.week")}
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
            {t("dateRange.month")}
          </Button>
          <DateRangeSelector
            onApply={handleCustomRangeApply}
            currentSelection={customRange || undefined}
          />
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
        {/* Total Inventory Value */}
        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {t("metrics.totalValue")}
            </CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {isLoadingValuation ? (
              <div className="h-8 w-32 rounded bg-muted animate-pulse" />
            ) : (
              <div className="text-2xl font-bold">
                {formatCurrency(valuation.totalValue)}
              </div>
            )}
            <p className="text-xs text-muted-foreground mt-1">
              {valuation.ingredientCount} {t("metrics.ingredients")}
            </p>
          </CardContent>
        </Card>

        {/* Average Pour Cost */}
        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {t("metrics.avgPourCost")}
            </CardTitle>
            <BarChart3 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {isLoadingPourCost ? (
              <div className="h-8 w-24 rounded bg-muted animate-pulse" />
            ) : pourCostItems.length === 0 ? (
              <div className="text-2xl font-bold text-muted-foreground">—</div>
            ) : (
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold">
                  {averagePourCost.toFixed(1)}%
                </span>
                {averagePourCost > 30 && (
                  <TrendingUp className="h-4 w-4 text-amber-500" />
                )}
              </div>
            )}
            <p className="text-xs text-muted-foreground mt-1">
              {pourCostItems.length} {t("metrics.itemsWithRecipes")}
            </p>
          </CardContent>
        </Card>

        {/* Low Margin Items */}
        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {t("metrics.lowMarginItems")}
            </CardTitle>
            <AlertTriangle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {isLoadingLowMargin ? (
              <div className="h-8 w-16 rounded bg-muted animate-pulse" />
            ) : (
              <div className="flex items-baseline gap-2">
                <span
                  className={`text-2xl font-bold ${lowMarginItems.length > 0 ? "text-amber-600" : "text-green-600"}`}
                >
                  {lowMarginItems.length}
                </span>
                {lowMarginItems.length > 0 && (
                  <TrendingDown className="h-4 w-4 text-amber-500" />
                )}
              </div>
            )}
            <p className="text-xs text-muted-foreground mt-1">
              {t("metrics.belowThreshold", { threshold: LOW_MARGIN_THRESHOLD })}
            </p>
          </CardContent>
        </Card>

        {/* Waste Cost */}
        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {t("metrics.wasteCost")}
            </CardTitle>
            <Trash2 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {isLoadingWaste ? (
              <div className="h-8 w-24 rounded bg-muted animate-pulse" />
            ) : (
              <div className="text-2xl font-bold">
                {formatCurrency(wasteReport.totalWasteCost)}
              </div>
            )}
            <p className="text-xs text-muted-foreground mt-1">
              {wasteReport.wasteIncidents} {t("metrics.incidents")}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row 1: Pour Cost and Category Valuation */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Pour Cost Analysis Chart */}
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>{t("pourCost.title")}</CardTitle>
            <CardDescription>{t("pourCost.description")}</CardDescription>
          </CardHeader>
          <CardContent className="px-2 pr-6">
            {isLoadingPourCost ? (
              <div className="flex items-center justify-center h-[300px]">
                <div className="h-[280px] w-full rounded bg-muted animate-pulse" />
              </div>
            ) : pourCostItems.length === 0 ? (
              <div className="flex items-center justify-center h-[300px] text-muted-foreground">
                {t("pourCost.noData")}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <BarChart
                  data={pourCostItems.slice(0, 10).map((item: PourCostItem) => ({
                    name:
                      item.itemName.length > 12
                        ? item.itemName.substring(0, 12) + "..."
                        : item.itemName,
                    fullName: item.itemName,
                    pourCost: item.pourCostPercent,
                    margin: item.profitMargin / 100, // Convert cents to euros for display
                  }))}
                  layout="vertical"
                  margin={{ top: 0, right: 30, left: 0, bottom: 0 }}
                >
                  <XAxis type="number" domain={[0, 100]} unit="%" />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={100}
                    tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }}
                  />
                  <Tooltip
                    formatter={(value, name) => [
                      name === "pourCost"
                        ? `${Number(value).toFixed(1)}%`
                        : formatCurrency(Number(value) * 100),
                      name === "pourCost"
                        ? t("pourCost.pourCostLabel")
                        : t("pourCost.marginLabel"),
                    ]}
                    labelFormatter={(label, payload) => {
                      if (payload && payload.length > 0) {
                        return payload[0].payload.fullName;
                      }
                      return label;
                    }}
                    contentStyle={tooltipStyle}
                  />
                  <Bar dataKey="pourCost" fill="#3B82F6" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Stock Valuation by Category */}
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>{t("valuation.title")}</CardTitle>
            <CardDescription>{t("valuation.description")}</CardDescription>
          </CardHeader>
          <CardContent className="px-2">
            {isLoadingValuation ? (
              <div className="flex items-center justify-center h-[300px]">
                <div className="h-[280px] w-full rounded bg-muted animate-pulse" />
              </div>
            ) : categoryChartData.length === 0 ? (
              <div className="flex items-center justify-center h-[300px] text-muted-foreground">
                {t("valuation.noData")}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <PieChart>
                  <Pie
                    data={categoryChartData}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={100}
                    dataKey="value"
                    label={({ name, percentage }) =>
                      `${name} (${percentage.toFixed(0)}%)`
                    }
                    labelLine={false}
                  >
                    {categoryChartData.map((_entry, index: number) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={CHART_COLORS[index % CHART_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) => [
                      `${Number(value).toFixed(2)}€`,
                      t("valuation.value"),
                    ]}
                    contentStyle={tooltipStyle}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Charts Row 2: Cost Trends and Waste Report */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Cost Trend Line Chart */}
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>{t("costTrend.title")}</CardTitle>
            <CardDescription>{t("costTrend.description")}</CardDescription>
          </CardHeader>
          <CardContent className="px-2 pr-6">
            {isLoadingCostTrends ? (
              <div className="flex items-center justify-center h-[300px]">
                <div className="h-[280px] w-full rounded bg-muted animate-pulse" />
              </div>
            ) : costTrendChartData.length === 0 ? (
              <div className="flex items-center justify-center h-[300px] text-muted-foreground">
                {t("costTrend.noData")}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={costTrendChartData}>
                  <XAxis
                    dataKey="date"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }}
                  />
                  <Tooltip
                    formatter={(value) => [
                      `${Number(value).toFixed(2)}€`,
                      t("costTrend.avgCost"),
                    ]}
                    contentStyle={tooltipStyle}
                  />
                  <Line
                    type="monotone"
                    dataKey="averageCost"
                    stroke="#3B82F6"
                    strokeWidth={2}
                    dot={{ fill: "#3B82F6", strokeWidth: 0, r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Waste Report Chart */}
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>{t("waste.title")}</CardTitle>
            <CardDescription>{t("waste.description")}</CardDescription>
          </CardHeader>
          <CardContent className="px-2 pr-6">
            {isLoadingWaste ? (
              <div className="flex items-center justify-center h-[300px]">
                <div className="h-[280px] w-full rounded bg-muted animate-pulse" />
              </div>
            ) : wasteChartData.length === 0 ? (
              <div className="flex items-center justify-center h-[300px] text-muted-foreground">
                {t("waste.noData")}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <BarChart
                  data={wasteChartData}
                  layout="vertical"
                  margin={{ top: 0, right: 30, left: 0, bottom: 0 }}
                >
                  <XAxis type="number" />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={120}
                    tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }}
                  />
                  <Tooltip
                    formatter={(value, name) => [
                      name === "cost"
                        ? `${Number(value).toFixed(2)}€`
                        : value,
                      name === "cost"
                        ? t("waste.costLabel")
                        : t("waste.incidentsLabel"),
                    ]}
                    labelFormatter={(label, payload) => {
                      if (payload && payload.length > 0) {
                        return payload[0].payload.fullName;
                      }
                      return label;
                    }}
                    contentStyle={tooltipStyle}
                  />
                  <Bar dataKey="cost" fill="#EF4444" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Low Margin Items Table */}
      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle>{t("lowMargin.title")}</CardTitle>
          <CardDescription>
            {t("lowMargin.description", { threshold: LOW_MARGIN_THRESHOLD })}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoadingLowMargin ? (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-12 rounded bg-muted animate-pulse" />
              ))}
            </div>
          ) : lowMarginItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <AlertTriangle className="h-12 w-12 text-green-500 mb-4" />
              <p className="font-medium text-green-600">{t("lowMargin.noItems")}</p>
              <p className="text-sm text-muted-foreground mt-1">
                {t("lowMargin.noItemsDescription", {
                  threshold: LOW_MARGIN_THRESHOLD,
                })}
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("lowMargin.table.item")}</TableHead>
                  <TableHead>{t("lowMargin.table.category")}</TableHead>
                  <TableHead className="text-right">
                    {t("lowMargin.table.price")}
                  </TableHead>
                  <TableHead className="text-right">
                    {t("lowMargin.table.cost")}
                  </TableHead>
                  <TableHead className="text-right">
                    {t("lowMargin.table.margin")}
                  </TableHead>
                  <TableHead className="text-right">
                    {t("lowMargin.table.marginPercent")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lowMarginItems.map((item: LowMarginItem) => (
                  <TableRow key={item.itemId}>
                    <TableCell className="font-medium">{item.itemName}</TableCell>
                    <TableCell>{item.categoryName || "—"}</TableCell>
                    <TableCell className="text-right">
                      {formatCurrency(item.price)}
                    </TableCell>
                    <TableCell className="text-right">
                      {formatCurrency(item.cost)}
                    </TableCell>
                    <TableCell className="text-right">
                      {formatCurrency(item.margin)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge
                        className={
                          item.marginPercent < 15
                            ? "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400"
                            : item.marginPercent < 25
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400"
                              : "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400"
                        }
                      >
                        {item.marginPercent.toFixed(1)}%
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

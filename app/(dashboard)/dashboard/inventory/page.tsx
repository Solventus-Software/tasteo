"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Package,
  AlertTriangle,
  ArrowRight,
  TrendingUp,
  DollarSign,
  Truck,
  ClipboardList,
  BarChart3,
  Warehouse,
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
import { Progress } from "@/components/ui/progress";
import { useQuery } from "convex/react";
import { useConvexAuth } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { useRestaurantStore } from "@/lib/store/restaurant-store";
import { useLowStockIngredients, useStockAdjustments } from "@/lib/hooks/use-ingredients";
import {
  useInventoryValuation,
  usePourCostAnalysis,
  useTopCostItems,
  type CategoryValuation,
} from "@/lib/hooks/use-inventory-analytics";
import { formatCurrency } from "@/lib/utils/currency";

const inventoryAnalyticsApi = api.inventoryAnalytics;

// Constants for stock severity colors
const SEVERITY_COLORS = {
  critical: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
  high: "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400",
  medium: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400",
  low: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400",
} as const;

// Maximum items to show in preview sections
const MAX_PREVIEW_ITEMS = 5;

export default function InventoryDashboardPage() {
  const { selectedRestaurant } = useRestaurantStore();
  const { isAuthenticated } = useConvexAuth();
  const router = useRouter();
  const t = useTranslations("inventory.dashboard");
  const tCategories = useTranslations("inventory.ingredientForm.categories");
  const tUnits = useTranslations("inventory.units");
  const tAdjustments = useTranslations("inventory.adjustments");

  // Fetch dashboard summary (for inventory enabled check)
  const dashboardSummary = useQuery(
    inventoryAnalyticsApi?.getDashboardSummary,
    isAuthenticated && selectedRestaurant?._id && inventoryAnalyticsApi
      ? { restaurantId: selectedRestaurant._id as Id<"restaurants"> }
      : "skip"
  );

  // Fetch inventory data using hooks
  const { valuation, isLoading: isLoadingValuation } = useInventoryValuation(
    selectedRestaurant?._id
  );
  const { ingredients: alerts, isLoading: isLoadingAlerts } = useLowStockIngredients(
    selectedRestaurant?._id
  );
  const { adjustments, isLoading: isLoadingAdjustments } = useStockAdjustments(
    selectedRestaurant?._id,
    { limit: 10 }
  );
  const { items: pourCostItems, isLoading: isLoadingPourCost } = usePourCostAnalysis(
    selectedRestaurant?._id
  );
  const { items: topCostItems, isLoading: isLoadingTopCost } = useTopCostItems(
    selectedRestaurant?._id,
    MAX_PREVIEW_ITEMS
  );

  // Loading state
  const isLoading = dashboardSummary === undefined;

  // Computed values
  const inventoryEnabled = dashboardSummary?.inventoryEnabled ?? true;

  // Calculate average pour cost
  const averagePourCost = useMemo(() => {
    if (!pourCostItems || pourCostItems.length === 0) return 0;
    const total = pourCostItems.reduce((acc, item) => acc + item.pourCostPercent, 0);
    return total / pourCostItems.length;
  }, [pourCostItems]);

  // Count critical alerts
  const criticalAlertCount = useMemo(() => {
    return alerts.filter((alert) => alert.severity === "critical").length;
  }, [alerts]);

  // Quick action cards
  const quickActions = useMemo(
    () => [
      {
        title: t("quickLinks.ingredients"),
        description: t("quickLinks.ingredientsDescription"),
        icon: Package,
        href: "/dashboard/inventory/ingredients",
        color: "text-blue-600",
        bgColor: "bg-blue-50 dark:bg-blue-900/20",
      },
      {
        title: t("quickLinks.suppliers"),
        description: t("quickLinks.suppliersDescription"),
        icon: Truck,
        href: "/dashboard/inventory/suppliers",
        color: "text-green-600",
        bgColor: "bg-green-50 dark:bg-green-900/20",
      },
      {
        title: t("quickLinks.adjustments"),
        description: t("quickLinks.adjustmentsDescription"),
        icon: ClipboardList,
        href: "/dashboard/inventory/adjustments",
        color: "text-amber-600",
        bgColor: "bg-amber-50 dark:bg-amber-900/20",
      },
      {
        title: t("quickLinks.reports"),
        description: t("quickLinks.reportsDescription"),
        icon: BarChart3,
        href: "/dashboard/analytics",
        color: "text-purple-600",
        bgColor: "bg-purple-50 dark:bg-purple-900/20",
      },
    ],
    [t]
  );

  if (!selectedRestaurant) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <p className="text-muted-foreground">{t("noRestaurant")}</p>
        </div>
      </div>
    );
  }

  // Show message if inventory not enabled
  if (!isLoading && !inventoryEnabled) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            {t("pageTitle")}
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            {t("pageDescription")}
          </p>
        </div>

        <Card className="rounded-xl shadow-sm">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Warehouse className="h-16 w-16 text-muted-foreground mb-4" />
            <h2 className="text-xl font-semibold mb-2">
              {t("notEnabled.title")}
            </h2>
            <p className="text-muted-foreground text-center max-w-md mb-6">
              {t("notEnabled.description")}
            </p>
            <Button
              onClick={() => router.push("/dashboard/settings#restaurant?section=inventory")}
              className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
            >
              {t("notEnabled.enableButton")}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
          {t("pageTitle")}
        </h1>
        <p className="text-gray-600 dark:text-gray-400">{t("pageDescription")}</p>
      </div>

      {/* Top Row: Valuation, Low Stock Alerts, Pour Cost */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Total Inventory Value Card */}
        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {t("valuation.title")}
            </CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {isLoadingValuation ? (
              <div className="h-8 w-32 rounded bg-muted animate-pulse" />
            ) : (
              <>
                <div className="text-2xl font-bold">
                  {formatCurrency(valuation.totalValue)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {valuation.ingredientCount} {t("valuation.ingredients")}
                </p>
              </>
            )}
          </CardContent>
        </Card>

        {/* Low Stock Alerts Card */}
        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {t("lowStock.title")}
            </CardTitle>
            <AlertTriangle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {isLoadingAlerts ? (
              <div className="h-8 w-24 rounded bg-muted animate-pulse" />
            ) : alerts.length === 0 ? (
              <>
                <div className="text-2xl font-bold text-green-600">0</div>
                <p className="text-xs text-muted-foreground mt-1">
                  {t("lowStock.noAlertsDescription")}
                </p>
              </>
            ) : (
              <>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-amber-600">
                    {alerts.length}
                  </span>
                  {criticalAlertCount > 0 && (
                    <Badge className={SEVERITY_COLORS.critical}>
                      {criticalAlertCount} {t("lowStock.critical")}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {t("lowStock.needsAttention", { count: alerts.length })}
                </p>
              </>
            )}
          </CardContent>
        </Card>

        {/* Pour Cost Summary Card */}
        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {t("pourCost.title")}
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {isLoadingPourCost ? (
              <div className="h-8 w-24 rounded bg-muted animate-pulse" />
            ) : pourCostItems.length === 0 ? (
              <>
                <div className="text-2xl font-bold text-muted-foreground">—</div>
                <p className="text-xs text-muted-foreground mt-1">
                  {t("pourCost.noRecipesDescription")}
                </p>
              </>
            ) : (
              <>
                <div className="text-2xl font-bold">
                  {averagePourCost.toFixed(1)}%
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {t("pourCost.averagePourCost")} • {pourCostItems.length}{" "}
                  {t("pourCost.itemsWithRecipes")}
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Middle Row: Category Breakdown and Low Stock Details */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Inventory by Category */}
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>{t("valuation.byCategory")}</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoadingValuation ? (
              <div className="space-y-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="space-y-2">
                    <div className="h-4 w-32 rounded bg-muted animate-pulse" />
                    <div className="h-2 w-full rounded bg-muted animate-pulse" />
                  </div>
                ))}
              </div>
            ) : valuation.categories.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                {t("lowStock.noAlertsDescription")}
              </div>
            ) : (
              <div className="space-y-4">
                {valuation.categories.slice(0, 6).map((category: CategoryValuation) => (
                  <div key={category.category} className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">
                        {tCategories(category.category)}
                      </span>
                      <span className="text-muted-foreground">
                        {formatCurrency(category.totalValue)} (
                        {category.percentOfTotal.toFixed(1)}%)
                      </span>
                    </div>
                    <Progress
                      value={category.percentOfTotal}
                      className="h-2"
                    />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Low Stock Alerts List */}
        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>{t("lowStock.title")}</CardTitle>
            {alerts.length > 0 && (
              <Button variant="ghost" size="sm" asChild>
                <Link href="/dashboard/inventory/ingredients?lowStock=true">
                  {t("lowStock.viewAll")}
                  <ArrowRight className="ml-1 h-4 w-4" />
                </Link>
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {isLoadingAlerts ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-12 rounded bg-muted animate-pulse" />
                ))}
              </div>
            ) : alerts.length === 0 ? (
              <div className="text-center py-8">
                <AlertTriangle className="mx-auto h-8 w-8 text-green-500 mb-2" />
                <p className="text-sm font-medium">{t("lowStock.noAlerts")}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {t("lowStock.noAlertsDescription")}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {alerts.slice(0, MAX_PREVIEW_ITEMS).map((alert) => (
                  <div
                    key={alert._id}
                    className="flex items-center justify-between py-2 border-b last:border-0"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{alert.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {alert.current_stock_quantity.toFixed(1)} /{" "}
                        {alert.minimum_stock_quantity.toFixed(1)}{" "}
                        {tUnits(alert.base_unit)}
                      </p>
                    </div>
                    <Badge
                      className={SEVERITY_COLORS[alert.severity as keyof typeof SEVERITY_COLORS]}
                    >
                      {alert.severity}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Third Row: Recent Adjustments and Top Cost Items */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Recent Adjustments */}
        <Card className="shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>{t("recentAdjustments.title")}</CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/dashboard/inventory/adjustments">
                {t("recentAdjustments.viewAll")}
                <ArrowRight className="ml-1 h-4 w-4" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {isLoadingAdjustments ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-12 rounded bg-muted animate-pulse" />
                ))}
              </div>
            ) : adjustments.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                {t("recentAdjustments.noAdjustments")}
              </div>
            ) : (
              <div className="space-y-3">
                {adjustments.slice(0, MAX_PREVIEW_ITEMS).map((adjustment) => (
                  <div
                    key={adjustment._id}
                    className="flex items-center justify-between py-2 border-b last:border-0"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">
                        {adjustment.ingredient?.name || tAdjustments("unknownIngredient")}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {tAdjustments(`adjustmentTypes.${adjustment.adjustment_type}`)}
                      </p>
                    </div>
                    <span
                      className={`text-sm font-medium ${
                        adjustment.quantity_change >= 0
                          ? "text-green-600"
                          : "text-red-600"
                      }`}
                    >
                      {adjustment.quantity_change >= 0 ? "+" : ""}
                      {adjustment.quantity_change.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Top Cost Items */}
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>{t("topCostItems.title")}</CardTitle>
            <CardDescription>{t("topCostItems.description")}</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoadingTopCost ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-12 rounded bg-muted animate-pulse" />
                ))}
              </div>
            ) : topCostItems.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                {t("lowStock.noAlertsDescription")}
              </div>
            ) : (
              <div className="space-y-3">
                {topCostItems.map((item, index) => (
                  <div
                    key={item.ingredientId}
                    className="flex items-center justify-between py-2 border-b last:border-0"
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-medium text-muted-foreground w-4">
                        {index + 1}.
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">
                          {item.ingredientName}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {tCategories(item.category)}
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-medium">
                      {formatCurrency(item.inventoryValue)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Quick Links Section */}
      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle>{t("quickLinks.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {quickActions.map((action) => (
              <Link key={action.href} href={action.href}>
                <Card className="hover:bg-muted/50 transition-colors cursor-pointer h-full">
                  <CardContent className="pt-6">
                    <div className="flex items-center gap-4">
                      <div className={`p-2 rounded-lg ${action.bgColor}`}>
                        <action.icon className={`h-6 w-6 ${action.color}`} />
                      </div>
                      <div>
                        <p className="font-medium">{action.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {action.description}
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

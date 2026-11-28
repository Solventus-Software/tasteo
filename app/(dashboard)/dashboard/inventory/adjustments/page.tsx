"use client";

import { useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Filter,
  ArrowUpRight,
  ArrowDownRight,
  Search,
  ExternalLink,
  Package,
  X,
} from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { dateLocale } from "@/lib/utils/date-fns-locale";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DateRangeSelector, DateRangeSelection } from "@/components/dashboard/date-range-selector";
import { useRestaurantStore } from "@/lib/store/restaurant-store";
import {
  ADJUSTMENT_TYPES,
  useIngredients,
  useStockAdjustments,
  type StockAdjustmentWithDetails,
  type AdjustmentType,
  type ReferenceType,
} from "@/lib/hooks/use-ingredients";

// Default limit for pagination
const DEFAULT_LIMIT = 50;
const PAGE_SIZE_OPTIONS = [25, 50, 100];

// Adjustment type colors for display
const ADJUSTMENT_TYPE_COLORS: Record<AdjustmentType, string> = {
  stock_in: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
  order_deduction: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
  order_cancellation: "bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-400",
  internal_consumption: "bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-400",
  waste: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
  correction: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400",
  transfer: "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400",
  return: "bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-400",
};

export default function StockAdjustmentsPage() {
  const { selectedRestaurant } = useRestaurantStore();
  const t = useTranslations("inventory.adjustments");
  const tUnits = useTranslations("inventory.units");
  const router = useRouter();
  const locale = useLocale();

  // Filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [ingredientFilter, setIngredientFilter] = useState<string>("all");
  const [adjustmentTypeFilter, setAdjustmentTypeFilter] = useState<string>("all");
  const [referenceTypeFilter, setReferenceTypeFilter] = useState<string>("all");
  const [dateRange, setDateRange] = useState<DateRangeSelection | undefined>(undefined);
  const [pageSize, setPageSize] = useState(DEFAULT_LIMIT);

  // Fetch ingredients for filter dropdown
  const { ingredients } = useIngredients(selectedRestaurant?._id, {
    isActive: true,
  });

  // Build filter options for the hook
  const filterOptions = useMemo(() => {
    return {
      ingredientId: ingredientFilter !== "all" ? ingredientFilter : undefined,
      adjustmentType:
        adjustmentTypeFilter !== "all"
          ? (adjustmentTypeFilter as AdjustmentType)
          : undefined,
      referenceType:
        referenceTypeFilter !== "all"
          ? (referenceTypeFilter as ReferenceType)
          : undefined,
      startDate: dateRange?.startDate.getTime(),
      endDate: dateRange?.endDate.getTime(),
      limit: pageSize,
    };
  }, [ingredientFilter, adjustmentTypeFilter, referenceTypeFilter, dateRange, pageSize]);

  // Fetch stock movements
  const { adjustments, isLoading } = useStockAdjustments(
    selectedRestaurant?._id,
    filterOptions
  );

  // Filter movements by search query (client-side for ingredient name)
  const filteredMovements = useMemo(() => {
    if (!searchQuery) return adjustments;

    const query = searchQuery.toLowerCase();
    return adjustments.filter(
      (movement) =>
        movement.ingredient?.name.toLowerCase().includes(query) ||
        (movement.notes && movement.notes.toLowerCase().includes(query))
    );
  }, [adjustments, searchQuery]);

  // Format date for display
  const formatDate = useCallback(
    (timestamp: number) => {
      return new Date(timestamp).toLocaleDateString(dateLocale(locale), {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    },
    [locale]
  );

  // Format quantity change with sign and color
  const formatQuantityChange = (change: number, unit?: string) => {
    const sign = change >= 0 ? "+" : "";
    const colorClass =
      change >= 0
        ? "text-green-600 dark:text-green-400"
        : "text-red-600 dark:text-red-400";
    const Icon = change >= 0 ? ArrowUpRight : ArrowDownRight;

    if (unit) {
      return (
        <span className={`flex items-center gap-1 font-medium ${colorClass}`}>
          <Icon className="h-4 w-4" />
          {sign}
          {change.toFixed(2)} {tUnits(unit as "g" | "kg" | "ml" | "l" | "unit" | "portion" | "oz" | "lb" | "fl_oz")}
        </span>
      );
    }

    return (
      <span className={colorClass}>
        {sign}{change.toFixed(2)}
      </span>
    );
  };

  // Handle date range selection
  const handleDateRangeApply = useCallback((selection: DateRangeSelection) => {
    setDateRange(selection);
  }, []);

  // Clear date range filter
  const handleClearDateRange = useCallback(() => {
    setDateRange(undefined);
  }, []);

  // Clear all filters
  const handleClearFilters = useCallback(() => {
    setSearchQuery("");
    setIngredientFilter("all");
    setAdjustmentTypeFilter("all");
    setReferenceTypeFilter("all");
    setDateRange(undefined);
  }, []);

  // Navigate to order details
  const handleViewReference = useCallback(
    (movement: StockAdjustmentWithDetails) => {
      if (movement.reference_type === "order" && movement.reference_id) {
        router.push(`/dashboard/orders/${movement.reference_id}`);
      }
    },
    [router]
  );

  // Check if any filters are active
  const hasActiveFilters =
    searchQuery ||
    ingredientFilter !== "all" ||
    adjustmentTypeFilter !== "all" ||
    referenceTypeFilter !== "all" ||
    dateRange;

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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            {t("pageTitle")}
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            {t("pageDescription")}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row gap-4">
          {/* Search */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={t("searchPlaceholder")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>

          {/* Ingredient Filter */}
          <Select value={ingredientFilter} onValueChange={setIngredientFilter}>
            <SelectTrigger className="w-full sm:w-[200px]">
              <Package className="h-4 w-4 mr-2 text-muted-foreground" />
              <SelectValue placeholder={t("filterByIngredient")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {t("allIngredients")}
              </SelectItem>
              {ingredients.map((ingredient) => (
                <SelectItem key={ingredient._id} value={ingredient._id}>
                  {ingredient.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Adjustment Type Filter */}
          <Select
            value={adjustmentTypeFilter}
            onValueChange={setAdjustmentTypeFilter}
          >
            <SelectTrigger className="w-full sm:w-[180px]">
              <Filter className="h-4 w-4 mr-2 text-muted-foreground" />
              <SelectValue placeholder={t("filterByType")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {t("allTypes")}
              </SelectItem>
              {ADJUSTMENT_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {t(`adjustmentTypes.${type}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Date Range Selector */}
          <DateRangeSelector
            onApply={handleDateRangeApply}
            currentSelection={dateRange}
          />

          {/* Clear date range button */}
          {dateRange && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleClearDateRange}
              className="text-muted-foreground"
            >
              <X className="h-4 w-4 mr-1" />
              {t("clearDateRange")}
            </Button>
          )}

          {/* Page Size Selector */}
          <div className="flex items-center gap-2 ml-auto">
            <span className="text-sm text-muted-foreground">
              {t("showingEntries", {
                count: filteredMovements.length,
              })}
            </span>
            <Select
              value={pageSize.toString()}
              onValueChange={(value) => setPageSize(parseInt(value))}
            >
              <SelectTrigger className="w-[80px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <SelectItem key={size} value={size.toString()}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Clear All Filters */}
          {hasActiveFilters && (
            <Button variant="ghost" onClick={handleClearFilters}>
              {t("clearFilters")}
            </Button>
          )}
        </div>
      </div>

      {/* Adjustments Table */}
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("table.date")}</TableHead>
              <TableHead>{t("table.ingredient")}</TableHead>
              <TableHead>{t("table.type")}</TableHead>
              <TableHead className="text-right">{t("table.change")}</TableHead>
              <TableHead className="text-right">{t("table.previous")}</TableHead>
              <TableHead className="text-right">{t("table.new")}</TableHead>
              <TableHead>{t("table.reference")}</TableHead>
              <TableHead>{t("table.performedBy")}</TableHead>
              <TableHead>{t("table.notes")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              // Loading skeleton
              [...Array(5)].map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={9} className="h-16">
                    <div className="h-4 w-full rounded bg-muted animate-pulse" />
                  </TableCell>
                </TableRow>
              ))
            ) : filteredMovements.length === 0 ? (
              // Empty state
              <TableRow>
                <TableCell colSpan={9} className="h-24 text-center">
                  <div className="flex flex-col items-center gap-2">
                    <Package className="h-8 w-8 text-muted-foreground" />
                    <p className="text-muted-foreground">
                      {hasActiveFilters
                        ? t("noResults")
                        : t("emptyState")}
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              // Adjustments list
              filteredMovements.map((movement) => {
                const typeColor =
                  ADJUSTMENT_TYPE_COLORS[movement.adjustment_type as AdjustmentType] ||
                  "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200";
                const isPositive = movement.quantity_change >= 0;
                const hasReference =
                  movement.reference_type === "order" && movement.reference_id;

                return (
                  <TableRow key={movement._id}>
                    <TableCell className="whitespace-nowrap text-sm">
                      {formatDate(movement.created_at)}
                    </TableCell>
                    <TableCell>
                      <span className="font-medium">{movement.ingredient?.name}</span>
                    </TableCell>
                    <TableCell>
                      <Badge className={typeColor}>{t(`adjustmentTypes.${movement.adjustment_type}`)}</Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      <span
                        className={
                          isPositive
                            ? "text-green-600 dark:text-green-400"
                            : "text-red-600 dark:text-red-400"
                        }
                      >
                        {formatQuantityChange(movement.quantity_change)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-mono text-muted-foreground">
                      {movement.previous_quantity.toFixed(2)}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {movement.new_quantity.toFixed(2)}
                    </TableCell>
                    <TableCell>
                      {hasReference ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleViewReference(movement)}
                          className="h-auto p-1 text-primary hover:text-primary"
                        >
                          <ExternalLink className="h-4 w-4 mr-1" />
                          {t("viewOrder")}
                        </Button>
                      ) : (
                        <span className="text-sm text-muted-foreground">
                          {t(`referenceTypes.${movement.reference_type}`)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {movement.performedByUser?.name || "-"}
                    </TableCell>
                    <TableCell className="max-w-[200px]">
                      {movement.notes ? (
                        <span
                          className="text-sm text-muted-foreground truncate block"
                          title={movement.notes}
                        >
                          {movement.notes}
                        </span>
                      ) : (
                        "-"
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination Info */}
      {filteredMovements.length >= pageSize && (
        <div className="flex justify-center">
          <p className="text-sm text-muted-foreground">
            {t("showingLimited", { limit: pageSize })}
          </p>
        </div>
      )}
    </div>
  );
}

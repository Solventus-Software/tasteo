"use client"

import { msg } from '@/lib/i18n/msg';
import { useState, useMemo, useRef, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useProductAnalytics } from "@/lib/hooks/use-dashboard"
import { useTranslations } from 'next-intl'
import type { ProductAnalytics } from "@/lib/hooks/use-analytics"
import { formatCurrency } from "@/lib/utils/currency"

interface ProductAnalyticsTableProps {
  restaurantId: string
  period?: 'week' | 'month'
  startDate?: Date
  endDate?: Date
}

export function ProductAnalyticsTable({
  restaurantId,
  period,
  startDate,
  endDate
}: ProductAnalyticsTableProps) {
  const t = useTranslations()
  const [selectedCategory, setSelectedCategory] = useState<string>("all")
  const tableRef = useRef<HTMLDivElement>(null)

  const {
    productAnalytics,
    isLoading,
    error
  } = useProductAnalytics(restaurantId, { period, startDate, endDate })

  // Scroll into view when category changes
  useEffect(() => {
    if (selectedCategory !== "all" && tableRef.current) {
      tableRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [selectedCategory])

  // Get unique categories
  const categories = useMemo(() => {
    const uniqueCategories = new Set<string>()
    productAnalytics.forEach((product: ProductAnalytics) => {
      if (product.category) {
        uniqueCategories.add(product.category)
      }
    })
    return Array.from(uniqueCategories).sort()
  }, [productAnalytics])

  // Filter products by category
  const filteredProducts = useMemo(() => {
    if (selectedCategory === "all") return productAnalytics
    if (selectedCategory === "uncategorized") {
      return productAnalytics.filter((p: ProductAnalytics) => !p.category)
    }
    return productAnalytics.filter((p: ProductAnalytics) => p.category === selectedCategory)
  }, [productAnalytics, selectedCategory])

  const getDescription = () => {
    if (startDate && endDate) {
      return t('analytics.charts.productAnalytics.descriptionCustom')
    }
    return period === "week"
      ? t('analytics.charts.productAnalytics.description')
      : t('analytics.charts.productAnalytics.descriptionMonth')
  }

  return (
    <Card ref={tableRef}>
      <CardHeader>
        <div className="flex items-start justify-between">
          <div>
            <CardTitle>{t('analytics.charts.productAnalytics.title')}</CardTitle>
            <CardDescription>{getDescription()}</CardDescription>
          </div>
          {!isLoading && categories.length > 0 && (
            <Select value={selectedCategory} onValueChange={setSelectedCategory}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder={t('analytics.charts.productAnalytics.table.category')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  {t('analytics.charts.productAnalytics.filters.allCategories')}
                </SelectItem>
                {categories.map((category) => (
                  <SelectItem key={category} value={category}>
                    {category}
                  </SelectItem>
                ))}
                <SelectItem value="uncategorized">
                  {t('analytics.charts.productAnalytics.table.noCategory')}
                </SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {error ? (
          <div className="flex items-center justify-center h-[400px] text-red-500">
            <div className="text-center">
              <p className="font-semibold mb-2">{msg("No se pudieron cargar las analíticas de productos")}</p>
              <p className="text-sm">{(error as Error)?.message || String(error)}</p>
            </div>
          </div>
        ) : isLoading ? (
          <div className="flex items-center justify-center h-[400px]">
            <div className="h-[380px] w-full rounded bg-gray-200 animate-pulse" />
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="flex items-center justify-center h-[400px] text-gray-500">
            {productAnalytics.length === 0
              ? t('analytics.empty.productAnalytics')
              : t('analytics.charts.productAnalytics.filters.noProducts')
            }
          </div>
        ) : (
          <div className="relative overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[200px] w-[35%]">
                    {t('analytics.charts.productAnalytics.table.product')}
                  </TableHead>
                  <TableHead className="text-right hidden sm:table-cell">
                    {t('analytics.charts.productAnalytics.table.quantitySold')}
                  </TableHead>
                  <TableHead className="text-right hidden md:table-cell">
                    {t('analytics.charts.productAnalytics.table.avgPrice')}
                  </TableHead>
                  <TableHead className="text-right min-w-[200px]">
                    {t('analytics.charts.productAnalytics.table.revenue')}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredProducts.map((product: ProductAnalytics, index: number) => {
                  // Calculate color for the progress bar based on position
                  const isTopPerformer = index < 3
                  const progressColor = isTopPerformer
                    ? 'bg-gradient-to-r from-blue-500 to-blue-600'
                    : 'bg-blue-400'

                  return (
                    <TableRow key={product.id} className="group hover:bg-muted/50 transition-colors">
                      <TableCell className="py-4">
                        <div className="flex flex-col gap-1">
                          <span className="font-semibold text-sm text-foreground group-hover:text-primary transition-colors">
                            {product.name}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {product.category || t('analytics.charts.productAnalytics.table.noCategory')}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right hidden sm:table-cell">
                        <div className="flex flex-col items-end gap-0.5">
                          <span className="font-medium text-foreground">{product.quantitySold}</span>
                          <span className="text-xs text-muted-foreground">
                            {t('analytics.charts.productAnalytics.table.units')}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right hidden md:table-cell">
                        <span className="text-sm text-muted-foreground">
                          {formatCurrency(product.avgPrice)}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-col items-end gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-foreground text-base">
                              {formatCurrency(product.revenue)}
                            </span>
                            <span className="text-xs font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded">
                              {product.revenuePercentage.toFixed(1)}%
                            </span>
                          </div>
                          <div className="w-full max-w-[200px]">
                            <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2.5 overflow-hidden">
                              <div
                                className={`${progressColor} h-2.5 rounded-full transition-all duration-300`}
                                style={{ width: `${Math.min(product.revenuePercentage, 100)}%` }}
                              />
                            </div>
                          </div>
                          <span className="text-xs text-muted-foreground sm:hidden">
                            {product.quantitySold} {t('analytics.charts.productAnalytics.table.units')}
                          </span>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

"use client"

import * as React from "react"
import { Calendar, ChevronDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { dateLocale } from "@/lib/utils/date-fns-locale"
import { useTranslations, useLocale } from 'next-intl'

export interface DateRangeSelection {
  startDate: Date
  endDate: Date
}

interface DateRangeSelectorProps {
  onApply: (selection: DateRangeSelection) => void
  currentSelection?: DateRangeSelection
}

type Section = "start-month" | "start-day" | "finish-month" | "finish-day"

function CollapsedSection({
  label,
  value,
  section,
  show,
  expandedSection,
  onToggle,
}: {
  label: string
  value: string
  section: Section
  show: boolean
  expandedSection: Section
  onToggle: (section: Section) => void
}) {
  if (!show) return null

  return (
    <button
      type="button"
      onClick={() => onToggle(section)}
      className={cn(
        "w-full flex items-center justify-between p-3 rounded-lg border-2 transition-all duration-300 ease-in-out transform",
        "hover:scale-[1.01]",
        expandedSection === section
          ? "border-orange-500 bg-orange-50 dark:bg-orange-950 shadow-sm"
          : "border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 hover:shadow-sm"
      )}
    >
      <div className="text-left">
        <div className="text-xs text-gray-500 dark:text-gray-400 font-medium">{label}</div>
        <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">{value}</div>
      </div>
      <ChevronDown
        className={cn(
          "h-5 w-5 text-gray-400 transition-transform duration-300 ease-in-out",
          expandedSection === section && "rotate-180"
        )}
      />
    </button>
  )
}

export function DateRangeSelector({ onApply, currentSelection }: DateRangeSelectorProps) {
  const t = useTranslations()
  const locale = useLocale()
  const [open, setOpen] = React.useState(false)
  const currentYear = new Date().getFullYear()

  // Get localized month names
  const MONTHS = Array.from({ length: 12 }, (_, i) => {
    const date = new Date(2024, i, 1)
    return date.toLocaleDateString(locale, { month: 'long' })
  })

  const formatDay = (year: number, month: number, day: number) =>
    new Date(year, month, day).toLocaleDateString(dateLocale(locale), {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })

  // Selection state
  const [startYear, setStartYear] = React.useState(currentYear)
  const [startMonth, setStartMonth] = React.useState<number | null>(null)
  const [startDay, setStartDay] = React.useState<number | null>(null)
  const [finishYear, setFinishYear] = React.useState(currentYear)
  const [finishMonth, setFinishMonth] = React.useState<number | null>(null)
  const [finishDay, setFinishDay] = React.useState<number | null>(null)

  // Expanded/collapsed state for each section
  const [expandedSection, setExpandedSection] = React.useState<Section>("start-month")

  const years = Array.from({ length: 5 }, (_, i) => currentYear - i)

  // Get days in a specific month
  const getDaysInMonth = (year: number, month: number) => {
    return new Date(year, month + 1, 0).getDate()
  }

  // Handle month selection
  const handleMonthSelect = (month: number, type: "start" | "finish") => {
    if (type === "start") {
      setStartMonth(month)
      setExpandedSection("start-day")

      // Clear finish selections if they would be invalid with new start month
      if (finishMonth !== null && finishDay !== null) {
        const proposedStart = new Date(startYear, month, startDay || 1)
        const currentFinish = new Date(finishYear, finishMonth, finishDay)

        if (proposedStart > currentFinish) {
          setFinishMonth(null)
          setFinishDay(null)
        }
      }
    } else {
      setFinishMonth(month)
      setExpandedSection("finish-day")
    }
  }

  // Handle day selection
  const handleDaySelect = (day: number, type: "start" | "finish") => {
    if (type === "start") {
      setStartDay(day)
      setExpandedSection("finish-month")

      // Clear finish selections if they would be invalid with new start day
      if (startMonth !== null && finishMonth !== null && finishDay !== null) {
        const proposedStart = new Date(startYear, startMonth, day)
        const currentFinish = new Date(finishYear, finishMonth, finishDay)

        if (proposedStart > currentFinish) {
          setFinishMonth(null)
          setFinishDay(null)
        }
      }
    } else {
      setFinishDay(day)
      setExpandedSection("finish-day") // Keep it expanded to show selection
    }
  }

  // Handle year change for start
  const handleStartYearChange = (year: number) => {
    setStartYear(year)

    // Clear finish selections if they would be invalid with new start year
    if (startMonth !== null && startDay !== null && finishMonth !== null && finishDay !== null) {
      const proposedStart = new Date(year, startMonth, startDay)
      const currentFinish = new Date(finishYear, finishMonth, finishDay)

      if (proposedStart > currentFinish) {
        setFinishMonth(null)
        setFinishDay(null)
      }
    }
  }

  // Toggle section expansion - always set to the clicked section
  const toggleSection = (section: Section) => {
    setExpandedSection(section)
  }

  const handleApply = () => {
    if (startMonth !== null && startDay !== null && finishMonth !== null && finishDay !== null) {
      const start = new Date(startYear, startMonth, startDay, 0, 0, 0, 0)
      const end = new Date(finishYear, finishMonth, finishDay, 23, 59, 59, 999)

      // Validate that end is after start
      if (end < start) {
        alert(t('analytics.dateRangeSelector.errorEndBeforeStart'))
        return
      }

      onApply({
        startDate: start,
        endDate: end,
      })

      setOpen(false)
    }
  }

  const handleCancel = () => {
    // Reset all state
    setStartMonth(null)
    setStartDay(null)
    setFinishMonth(null)
    setFinishDay(null)
    setExpandedSection("start-month")
    setOpen(false)
  }

  const getButtonLabel = () => {
    if (!currentSelection) {
      return t('analytics.timeRanges.customRange')
    }

    const start = currentSelection.startDate
    const end = currentSelection.endDate

    return `${start.toLocaleDateString(dateLocale(locale))} - ${end.toLocaleDateString(dateLocale(locale))}`
  }

  const isApplyDisabled =
    startMonth === null ||
    startDay === null ||
    finishMonth === null ||
    finishDay === null

  // Helper to determine if a section should be visible based on what's currently expanded
  const shouldShowSection = (section: Section): boolean => {
    const sectionOrder: Section[] = ["start-month", "start-day", "finish-month", "finish-day"]
    const expandedIndex = sectionOrder.indexOf(expandedSection)
    const sectionIndex = sectionOrder.indexOf(section)

    // Show sections up to and including the expanded one
    return sectionIndex <= expandedIndex
  }

  // Validation helpers for finish date
  const isYearDisabledForFinish = (year: number): boolean => {
    if (startMonth === null || startDay === null) return false
    return year < startYear
  }

  const isMonthDisabledForFinish = (month: number): boolean => {
    if (startMonth === null || startDay === null) return false
    // Only disable if we're in the same year and month is before start month
    if (finishYear === startYear) {
      return month < startMonth
    }
    return false
  }

  const isDayDisabledForFinish = (day: number): boolean => {
    if (startMonth === null || startDay === null || finishMonth === null) return false
    // Only disable if we're in the same year and month, and day is before start day
    if (finishYear === startYear && finishMonth === startMonth) {
      return day < startDay
    }
    return false
  }

  // Render days grid
  const renderDaysGrid = (
    year: number,
    month: number,
    selectedDay: number | null,
    onSelectDay: (day: number) => void,
    type: "start" | "finish"
  ) => {
    const daysInMonth = getDaysInMonth(year, month)
    const days = Array.from({ length: daysInMonth }, (_, i) => i + 1)

    return (
      <div className="grid grid-cols-7 gap-2 max-h-64 overflow-y-auto p-2">
        {days.map((day, index) => {
          const isDisabled = type === "finish" && isDayDisabledForFinish(day)
          return (
            <button
              key={day}
              type="button"
              onClick={() => !isDisabled && onSelectDay(day)}
              disabled={isDisabled}
              style={{ animationDelay: `${index * 10}ms` }}
              className={cn(
                "h-10 text-sm rounded-md transition-all duration-200 ease-in-out transform font-medium",
                "animate-in fade-in zoom-in-50",
                selectedDay === day
                  ? "bg-orange-500 text-white shadow-md scale-105"
                  : isDisabled
                  ? "bg-gray-50 text-gray-300 cursor-not-allowed dark:bg-gray-900 dark:text-gray-700"
                  : "bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 dark:text-gray-100 hover:scale-110 active:scale-95 text-gray-900"
              )}
            >
              {day}
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <>
      <Button
        variant={currentSelection ? "default" : "outline"}
        size="md"
        className={cn(
          "gap-2",
          currentSelection && "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
        )}
        onClick={() => setOpen(true)}
      >
        <Calendar className="h-4 w-4" />
        {getButtonLabel()}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="dark:text-foreground">{t('analytics.dateRangeSelector.customRange')}</DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-4">
            {/* START MONTH */}
            <div className="space-y-2 transition-all duration-300 ease-in-out">
              {startMonth === null || expandedSection === "start-month" ? (
                <div className="space-y-3 animate-in fade-in slide-in-from-top-1 duration-300">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                      {t('analytics.dateRangeSelector.startMonth')}
                    </label>
                    <Select
                      value={startYear.toString()}
                      onValueChange={(value) => handleStartYearChange(parseInt(value))}
                    >
                      <SelectTrigger className="w-[120px] h-9 dark:text-foreground">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {years.map((year) => (
                          <SelectItem key={year} value={year.toString()}>
                            {year}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {MONTHS.map((month, index) => (
                      <button
                        key={month}
                        type="button"
                        onClick={() => handleMonthSelect(index, "start")}
                        className="h-12 text-sm rounded-md transition-all duration-200 ease-in-out transform hover:scale-105 bg-gray-100 hover:bg-orange-100 hover:border-orange-300 dark:bg-gray-800 dark:hover:bg-gray-700 dark:text-gray-100 border-2 border-transparent font-medium active:scale-95 text-gray-900"
                      >
                        {month}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <CollapsedSection
                  label={t('analytics.dateRangeSelector.startMonthLabel')}
                  value={`${MONTHS[startMonth]} ${startYear}`}
                  section="start-month"
                  show={true}
                  expandedSection={expandedSection}
                  onToggle={toggleSection}
                />
              )}
            </div>

            {/* START DAY */}
            {startMonth !== null && shouldShowSection("start-day") && (
              <div
                className={cn(
                  "space-y-2 transition-all duration-300 ease-in-out",
                  "animate-in slide-in-from-top-2 fade-in duration-500"
                )}
              >
                {startDay === null || expandedSection === "start-day" ? (
                  <div className="space-y-3 animate-in fade-in slide-in-from-top-1 duration-300">
                    <label className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                      {t('analytics.dateRangeSelector.startDay', { month: MONTHS[startMonth] })}
                    </label>
                    {renderDaysGrid(startYear, startMonth, startDay, (day) => handleDaySelect(day, "start"), "start")}
                  </div>
                ) : (
                  <CollapsedSection
                    label={t('analytics.dateRangeSelector.startDayLabel')}
                    value={formatDay(startYear, startMonth, startDay)}
                    section="start-day"
                    show={true}
                    expandedSection={expandedSection}
                    onToggle={toggleSection}
                  />
                )}
              </div>
            )}

            {/* FINISH MONTH */}
            {startDay !== null && shouldShowSection("finish-month") && (
              <div
                className={cn(
                  "space-y-2 transition-all duration-300 ease-in-out",
                  "animate-in slide-in-from-top-2 fade-in duration-500"
                )}
              >
                {finishMonth === null || expandedSection === "finish-month" ? (
                  <div className="space-y-3 animate-in fade-in slide-in-from-top-1 duration-300">
                    <div className="flex items-center justify-between">
                      <label className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                        {t('analytics.dateRangeSelector.finishMonth')}
                      </label>
                      <Select
                        value={finishYear.toString()}
                        onValueChange={(value) => setFinishYear(parseInt(value))}
                      >
                        <SelectTrigger className="w-[120px] h-9">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {years.map((year) => {
                            const isDisabled = isYearDisabledForFinish(year)
                            return (
                              <SelectItem
                                key={year}
                                value={year.toString()}
                                disabled={isDisabled}
                              >
                                {year}
                              </SelectItem>
                            )
                          })}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {MONTHS.map((month, index) => {
                        const isDisabled = isMonthDisabledForFinish(index)
                        return (
                          <button
                            key={month}
                            type="button"
                            onClick={() => !isDisabled && handleMonthSelect(index, "finish")}
                            disabled={isDisabled}
                            className={cn(
                              "h-12 text-sm rounded-md transition-all duration-200 ease-in-out transform border-2 font-medium",
                              isDisabled
                                ? "bg-gray-50 text-gray-300 cursor-not-allowed border-transparent dark:bg-gray-900 dark:text-gray-700"
                                : "bg-gray-100 hover:bg-orange-100 hover:border-orange-300 dark:bg-gray-800 dark:hover:bg-gray-700 dark:text-gray-100 border-transparent hover:scale-105 active:scale-95 text-gray-900"
                            )}
                          >
                            {month}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ) : (
                  <CollapsedSection
                    label={t('analytics.dateRangeSelector.finishMonthLabel')}
                    value={`${MONTHS[finishMonth]} ${finishYear}`}
                    section="finish-month"
                    show={true}
                    expandedSection={expandedSection}
                    onToggle={toggleSection}
                  />
                )}
              </div>
            )}

            {/* FINISH DAY */}
            {finishMonth !== null && shouldShowSection("finish-day") && (
              <div
                className={cn(
                  "space-y-2 transition-all duration-300 ease-in-out",
                  "animate-in slide-in-from-top-2 fade-in duration-500"
                )}
              >
                {finishDay === null || expandedSection === "finish-day" ? (
                  <div className="space-y-3 animate-in fade-in slide-in-from-top-1 duration-300">
                    <label className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                      {t('analytics.dateRangeSelector.finishDay', { month: MONTHS[finishMonth] })}
                    </label>
                    {renderDaysGrid(finishYear, finishMonth, finishDay, (day) => handleDaySelect(day, "finish"), "finish")}
                  </div>
                ) : (
                  <CollapsedSection
                    label={t('analytics.dateRangeSelector.finishDayLabel')}
                    value={formatDay(finishYear, finishMonth, finishDay)}
                    section="finish-day"
                    show={true}
                    expandedSection={expandedSection}
                    onToggle={toggleSection}
                  />
                )}
              </div>
            )}

            {/* Summary */}
            {!isApplyDisabled && shouldShowSection("finish-day") && (
              <div
                className={cn(
                  "bg-gradient-to-r from-orange-50 to-orange-100 dark:from-orange-950 dark:to-orange-900",
                  "p-4 rounded-lg border-2 border-orange-200 dark:border-orange-800",
                  "animate-in slide-in-from-top-2 fade-in duration-500",
                  "transition-all duration-300 ease-in-out transform hover:scale-[1.02]"
                )}
              >
                <p className="text-sm font-semibold text-orange-900 dark:text-orange-100 text-center">
                  {formatDay(startYear, startMonth!, startDay!)} → {formatDay(finishYear, finishMonth!, finishDay!)}
                </p>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={handleCancel} className="dark:text-foreground">
              {t('analytics.dateRangeSelector.cancel')}
            </Button>
            <Button
              onClick={handleApply}
              disabled={isApplyDisabled}
              className="bg-orange-500 hover:bg-orange-600 text-white"
            >
              {t('analytics.dateRangeSelector.apply')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

"use client"

import { msg } from "@/lib/i18n/msg"
import { useState, useEffect, useRef, forwardRef, useImperativeHandle, useCallback } from "react"
import { Clock, ChevronDown, ChevronUp, X, ChevronUp as ChevronUpIcon, ChevronDown as ChevronDownIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { useRestaurantSettingsManagement } from "@/lib/hooks/use-restaurant-settings"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { useTranslations } from "next-intl"

const DAYS_MAP = {
  0: { key: 'monday', shortKey: 'mon' },
  1: { key: 'tuesday', shortKey: 'tue' },
  2: { key: 'wednesday', shortKey: 'wed' },
  3: { key: 'thursday', shortKey: 'thu' },
  4: { key: 'friday', shortKey: 'fri' },
  5: { key: 'saturday', shortKey: 'sat' },
  6: { key: 'sunday', shortKey: 'sun' },
} as const

// Custom Time Picker Component
interface TimePickerProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  closeLabel?: string
}

function TimePicker({ value, onChange, placeholder = "00:00", disabled = false }: TimePickerProps) {
  const t = useTranslations('settings.operatingHours')
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  
  const [hours, setHours] = useState(() => {
    const h = value ? parseInt(value.split(':')[0]) : 0
    return h.toString().padStart(2, '0')
  })
  const [minutes, setMinutes] = useState(() => {
    const m = value ? parseInt(value.split(':')[1]) : 0
    return m.toString().padStart(2, '0')
  })

  // Update local state when value prop changes
  useEffect(() => {
    if (value) {
      const [h, m] = value.split(':')
      setHours(h || '00')
      setMinutes(m || '00')
    }
  }, [value])

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isOpen])

  const updateValue = (h: string, m: string) => {
    const hour = parseInt(h) || 0
    const minute = parseInt(m) || 0
    const timeString = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`
    onChange(timeString)
  }

  const handleHoursChange = (h: string) => {
    const hour = Math.min(23, Math.max(0, parseInt(h) || 0))
    const hourStr = hour.toString().padStart(2, '0')
    setHours(hourStr)
    updateValue(hourStr, minutes)
  }

  const handleMinutesChange = (m: string) => {
    const minute = Math.min(59, Math.max(0, parseInt(m) || 0))
    const minuteStr = minute.toString().padStart(2, '0')
    setMinutes(minuteStr)
    updateValue(hours, minuteStr)
  }

  const incrementHours = () => {
    const newHours = (parseInt(hours) + 1) % 24
    const hourStr = newHours.toString().padStart(2, '0')
    setHours(hourStr)
    updateValue(hourStr, minutes)
  }

  const decrementHours = () => {
    const newHours = parseInt(hours) === 0 ? 23 : parseInt(hours) - 1
    const hourStr = newHours.toString().padStart(2, '0')
    setHours(hourStr)
    updateValue(hourStr, minutes)
  }

  const incrementMinutes = () => {
    const newMinutes = (parseInt(minutes) + 15) % 60
    const minuteStr = newMinutes.toString().padStart(2, '0')
    setMinutes(minuteStr)
    updateValue(hours, minuteStr)
  }

  const decrementMinutes = () => {
    const newMinutes = parseInt(minutes) < 15 ? 45 : parseInt(minutes) - 15
    const minuteStr = newMinutes.toString().padStart(2, '0')
    setMinutes(minuteStr)
    updateValue(hours, minuteStr)
  }

  const displayValue = value || placeholder

  return (
    <div className="relative w-full" ref={containerRef}>
      <button
        type="button"
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        className={cn(
          "flex h-14 sm:h-12 w-full items-center justify-between rounded-md border border-input dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] px-4 py-2 text-lg sm:text-base font-semibold text-foreground shadow-xs transition-[color,box-shadow,border-width] outline-none touch-manipulation",
          "hover:border-muted-foreground focus:border-2 focus:border-foreground focus:ring-ring/50 focus:ring-[3px]",
          disabled && "cursor-not-allowed opacity-50",
          !value && "text-muted-foreground"
        )}
        style={{ minHeight: '56px' }}
      >
        <span className="text-center flex-1">{displayValue}</span>
        <Clock className="h-5 w-5 text-muted-foreground flex-shrink-0 ml-2" />
      </button>
      
      {isOpen && !disabled && (
        <div className="absolute top-full left-0 z-50 mt-2 w-full rounded-md border border-input dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)] p-4 shadow-lg">
          <div className="space-y-4">
            <div className="flex items-center justify-center gap-4">
              {/* Hours */}
              <div className="flex flex-col items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-10 w-12 p-0 hover:bg-muted hover:text-foreground touch-manipulation"
                  onClick={incrementHours}
                >
                  <ChevronUpIcon className="h-5 w-5" />
                </Button>
                <Input
                  type="text"
                  value={hours}
                  onChange={(e) => handleHoursChange(e.target.value)}
                  className="h-14 w-16 text-center text-xl font-bold border-2 focus:border-orange-500 focus:ring-orange-500/50"
                  maxLength={2}
                  style={{ minHeight: '56px' }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-10 w-12 p-0 hover:bg-muted hover:text-foreground touch-manipulation"
                  onClick={decrementHours}
                >
                  <ChevronDownIcon className="h-5 w-5" />
                </Button>
              </div>
              
              <span className="text-2xl font-bold text-gray-400 dark:text-muted-foreground">:</span>
              
              {/* Minutes */}
              <div className="flex flex-col items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-10 w-12 p-0 hover:bg-muted hover:text-foreground touch-manipulation"
                  onClick={incrementMinutes}
                >
                  <ChevronUpIcon className="h-5 w-5" />
                </Button>
                <Input
                  type="text"
                  value={minutes}
                  onChange={(e) => handleMinutesChange(e.target.value)}
                  className="h-14 w-16 text-center text-xl font-bold border-2 focus:border-orange-500 focus:ring-orange-500/50"
                  maxLength={2}
                  style={{ minHeight: '56px' }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-10 w-12 p-0 hover:bg-muted hover:text-foreground touch-manipulation"
                  onClick={decrementMinutes}
                >
                  <ChevronDownIcon className="h-5 w-5" />
                </Button>
              </div>
            </div>
            
            <div className="flex justify-end pt-2 border-t border-gray-200 dark:border-[var(--color-border)]">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsOpen(false)}
                className="text-sm hover:bg-muted hover:text-foreground hover:border-muted-foreground dark:text-foreground"
              >
                {t('labels.close')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

const QUICK_TEMPLATES = [
  {
    nameKey: "templates.weekdays",
    description: "9:00 - 17:00",
    days: [0, 1, 2, 3, 4],
    open_time: "09:00",
    close_time: "17:00",
    is_closed: false,
    is_24_hours: false,
  },
  {
    nameKey: "templates.weekends",
    description: "10:00 - 22:00",
    days: [5, 6],
    open_time: "10:00",
    close_time: "22:00",
    is_closed: false,
    is_24_hours: false,
  },
  {
    nameKey: "templates.typical.name",
    descriptionKey: "templates.typical.description",
    days: [0, 1, 2, 3, 4, 5, 6],
    open_time: "12:00",
    close_time: "23:00",
    is_closed: false,
    is_24_hours: false,
  },
  {
    nameKey: "templates.allDay.name",
    descriptionKey: "templates.allDay.description",
    days: [0, 1, 2, 3, 4, 5, 6],
    open_time: "00:00",
    close_time: "23:59",
    is_closed: false,
    is_24_hours: true,
  },
]

interface OperatingHoursData {
  day_of_week: number
  open_time: string
  close_time: string
  is_closed: boolean
  is_24_hours: boolean
}

// Ref interface for parent component to call save
export interface OperatingHoursRef {
  save: () => Promise<void>
  isDirty: () => boolean
}

interface OperatingHoursProps {
  onDirtyChange?: (isDirty: boolean) => void
}

export const OperatingHours = forwardRef<OperatingHoursRef, OperatingHoursProps>(
  function OperatingHours({ onDirtyChange }, ref) {
  const t = useTranslations('settings.operatingHours')
  const { selectedRestaurant } = useRestaurantStore()
  const { operatingHours, updateOperatingHours } = useRestaurantSettingsManagement()

  const [hours, setHours] = useState<OperatingHoursData[]>([])
  const [showTemplates, setShowTemplates] = useState(true)
  const [expandedDays, setExpandedDays] = useState<number[]>([])
  const [isDirty, setIsDirty] = useState(false)
  const initialHoursRef = useRef<string>('')

  // Format time to remove seconds (HH:mm:ss -> HH:mm)
  const formatTime = (time: string) => {
    if (!time) return time
    return time.substring(0, 5) // Get only HH:mm
  }

  // Initialize hours when data loads
  useEffect(() => {
    if (operatingHours && operatingHours.length > 0) {
      // Normalize data: convert null to empty string, remove seconds from time (HH:mm:ss -> HH:mm)
      const sortedHours = [...operatingHours]
        .sort((a, b) => a.day_of_week - b.day_of_week)
        .map(hour => ({
          ...hour,
          open_time: hour.open_time ? formatTime(hour.open_time) : "",
          close_time: hour.close_time ? formatTime(hour.close_time) : "",
        }))
      setHours(sortedHours)
      initialHoursRef.current = JSON.stringify(sortedHours)
      setIsDirty(false)
    } else {
      // Default hours for all days (closed)
      const defaultHours = Object.keys(DAYS_MAP).map(dayOfWeek => ({
        day_of_week: parseInt(dayOfWeek),
        open_time: "",
        close_time: "",
        is_closed: true,
        is_24_hours: false,
      }))
      setHours(defaultHours)
      initialHoursRef.current = JSON.stringify(defaultHours)
      setIsDirty(false)
    }
  }, [operatingHours])

  // Track dirty state changes
  useEffect(() => {
    if (initialHoursRef.current) {
      const currentDirty = JSON.stringify(hours) !== initialHoursRef.current
      setIsDirty(currentDirty)
      onDirtyChange?.(currentDirty)
    }
  }, [hours, onDirtyChange])

  const updateDay = (dayIndex: number, updates: Partial<OperatingHoursData>) => {
    setHours(prev => prev.map((day, index) => 
      index === dayIndex ? { ...day, ...updates } : day
    ))
  }

  const applyTemplate = (template: typeof QUICK_TEMPLATES[0]) => {
    const newHours = [...hours]
    template.days.forEach(dayOfWeek => {
      const index = newHours.findIndex(hour => hour.day_of_week === dayOfWeek)
      if (index !== -1) {
        newHours[index] = {
          day_of_week: dayOfWeek,
          open_time: template.open_time,
          close_time: template.close_time,
          is_closed: template.is_closed,
          is_24_hours: template.is_24_hours,
        }
      }
    })
    setHours(newHours)
    setShowTemplates(false)
    toast.success(msg("Plantilla \"{name}\" aplicada", { name: t(template.nameKey) }))
  }

  const clearAllDays = () => {
    const newHours = hours.map(hour => ({
      day_of_week: hour.day_of_week,
      open_time: "",
      close_time: "",
      is_closed: true,
      is_24_hours: false,
    }))
    setHours(newHours)
    toast.success(msg("Todos los horarios han sido limpiados"))
  }

  const toggleDayExpansion = (dayIndex: number) => {
    setExpandedDays(prev => 
      prev.includes(dayIndex) 
        ? prev.filter(d => d !== dayIndex)
        : [...prev, dayIndex]
    )
  }

  const getDayStatus = (day: OperatingHoursData) => {
    if (day.is_closed) return { label: t('status.closed'), variant: "outline" as const }
    if (day.is_24_hours) return { label: t('status.24hours'), variant: "outline" as const }
    if (day.open_time && day.close_time) {
      return {
        label: `${formatTime(day.open_time)} - ${formatTime(day.close_time)}`,
        variant: "outline" as const
      }
    }
    return { label: t('status.notConfigured'), variant: "outline" as const }
  }

  // Save function to be called by parent or directly
  const saveHours = useCallback(async () => {
    if (!selectedRestaurant?._id) {
      throw new Error(t('noRestaurant'))
    }

    // Normalize the data: convert null to empty string, remove seconds from time (HH:mm:ss -> HH:mm)
    const normalizedHours = hours.map(hour => ({
      ...hour,
      open_time: hour.open_time ? formatTime(hour.open_time) : "",
      close_time: hour.close_time ? formatTime(hour.close_time) : "",
    }))

    await updateOperatingHours.mutateAsync({
      hours: normalizedHours,
      restaurantId: selectedRestaurant._id
    })

    // Reset dirty state after successful save
    initialHoursRef.current = JSON.stringify(normalizedHours)
    setIsDirty(false)
    onDirtyChange?.(false)
  }, [selectedRestaurant, hours, updateOperatingHours, onDirtyChange, t])

  // Expose methods to parent via ref
  useImperativeHandle(ref, () => ({
    save: saveHours,
    isDirty: () => isDirty,
  }), [isDirty, saveHours])

  if (!selectedRestaurant) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5" />
            {t('title')}
          </CardTitle>
          <CardDescription>
            {t('description')}
          </CardDescription>
        </CardHeader>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
    <Card>
      <CardHeader>
          <CardTitle className="flex items-center gap-2 text-2xl">
          <Clock className="h-5 w-5" />
          {t('title')}
        </CardTitle>
        <CardDescription>
            {t('description')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
          {/* Quick Templates */}
        <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-gray-900 dark:text-foreground">{t('labels.quickTemplates')}</h3>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowTemplates(!showTemplates)}
                className="text-sm"
              >
                {showTemplates ? <ChevronUp className="h-4 w-4 mr-1" /> : <ChevronDown className="h-4 w-4 mr-1" />}
                {showTemplates ? t('labels.hide') : t('labels.show')}
              </Button>
            </div>
            
            {showTemplates && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {QUICK_TEMPLATES.map((template, index) => (
                  <Button
                    key={index}
                    type="button"
                    variant="outline"
                    className="h-auto p-4 flex flex-col items-start text-left hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] transition-colors"
                    onClick={() => applyTemplate(template)}
                  >
                    <div className="font-medium text-sm text-gray-900 dark:text-foreground">{t(template.nameKey)}</div>
                    <div className="text-xs text-gray-500 dark:text-muted-foreground mt-1">
                      {template.descriptionKey ? t(template.descriptionKey) : template.description}
                    </div>
                  </Button>
                ))}
              </div>
            )}
          </div>

          <Separator />

          {/* Days List */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-gray-900 dark:text-foreground">{t('labels.daySchedule')}</h3>
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={clearAllDays}
                className="text-sm"
              >
                <X className="h-4 w-4 mr-1" />
                {t('labels.clearAll')}
              </Button>
            </div>

            <div className="space-y-2">
              {hours.map((day, index) => {
                const dayMap = DAYS_MAP[day.day_of_week as keyof typeof DAYS_MAP]
                const dayLabel = dayMap ? t(`days.${dayMap.key}`) : ''
                const status = getDayStatus(day)
                const isExpanded = expandedDays.includes(index)
            
            return (
                  <div
                    key={day.day_of_week}
                    className={cn(
                      "border rounded-lg transition-all duration-200 bg-white dark:bg-[var(--color-card)]",
                      isExpanded ? "border-primary shadow-sm dark:border-primary" : "border-gray-200 dark:border-[var(--color-border)] hover:border-gray-300 dark:hover:border-[var(--color-border)]"
                    )}
                  >
                    {/* Day Header */}
                    <div 
                      className="flex items-center justify-between p-4 cursor-pointer hover:bg-gray-50/50 dark:hover:bg-[var(--color-muted)] transition-colors"
                      onClick={() => toggleDayExpansion(index)}
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm text-gray-900 dark:text-foreground w-24">
                            {dayLabel}
                          </span>
                          <span className="text-base font-light text-muted-foreground">
                            {status.label}
                          </span>
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-2">
                        {isExpanded ? <ChevronUp className="h-4 w-4 text-gray-500 dark:text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-gray-500 dark:text-muted-foreground" />}
                      </div>
                    </div>

                    {/* Day Details */}
                    {isExpanded && (
                      <div className="px-4 pb-4 space-y-4 border-t border-gray-200 dark:border-[var(--color-border)] bg-gray-50/50 dark:bg-[var(--color-muted)] pt-4">
                <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                      <Switch
                        checked={day.is_closed}
                        onCheckedChange={(checked) => {
                          updateDay(index, {
                            is_closed: checked,
                            ...(checked && {
                              open_time: "",
                              close_time: "",
                              is_24_hours: false
                            })
                          })
                        }}
                      />
                            <Label className="text-sm text-gray-700 dark:text-foreground">{t('labels.closed')}</Label>
                    </div>
                    
                    {!day.is_closed && (
                            <div className="flex items-center space-x-2">
                        <Switch
                          checked={day.is_24_hours}
                          onCheckedChange={(checked) => {
                            updateDay(index, {
                              is_24_hours: checked,
                              ...(checked && {
                                open_time: "00:00",
                                close_time: "23:59"
                              })
                            })
                          }}
                        />
                              <Label className="text-sm text-gray-700">{t('labels.allDay')}</Label>
                      </div>
                    )}
                </div>

                {!day.is_closed && !day.is_24_hours && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-2">
                              <Label className="text-sm font-medium text-gray-700 dark:text-foreground">{t('labels.openTime')}</Label>
                              <TimePicker
                        value={day.open_time}
                                onChange={(value) => updateDay(index, { open_time: value })}
                        placeholder="09:00"
                                disabled={day.is_closed || day.is_24_hours}
                      />
                    </div>
                            <div className="space-y-2">
                              <Label className="text-sm font-medium text-gray-700 dark:text-foreground">{t('labels.closeTime')}</Label>
                              <TimePicker
                        value={day.close_time}
                                onChange={(value) => updateDay(index, { close_time: value })}
                        placeholder="22:00"
                                disabled={day.is_closed || day.is_24_hours}
                      />
                    </div>
                          </div>
                        )}
                  </div>
                )}
              </div>
            )
          })}
            </div>
        </div>
      </CardContent>
    </Card>
    </div>
  )
})

"use client"

import { useState, useEffect, useRef } from "react"
import { Clock, ChevronDown, ChevronUp, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { cn } from "@/lib/utils"
import { useTranslations } from "next-intl"
import { OperatingHoursData } from "@/components/onboarding/types"

const DAYS_MAP = {
  0: { key: 'monday', shortKey: 'mon' },
  1: { key: 'tuesday', shortKey: 'tue' },
  2: { key: 'wednesday', shortKey: 'wed' },
  3: { key: 'thursday', shortKey: 'thu' },
  4: { key: 'friday', shortKey: 'fri' },
  5: { key: 'saturday', shortKey: 'sat' },
  6: { key: 'sunday', shortKey: 'sun' },
} as const

// Custom Time Picker Component (same as settings)
interface TimePickerProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
}

function TimePicker({ value, onChange, placeholder = "00:00", disabled = false }: TimePickerProps) {
  const t = useTranslations('onboarding')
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

  useEffect(() => {
    if (value) {
      const [h, m] = value.split(':')
      setHours(h || '00')
      setMinutes(m || '00')
    }
  }, [value])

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
          "flex h-14 sm:h-12 w-full items-center justify-between rounded-md border border-input bg-white px-4 py-2 text-lg sm:text-base font-semibold text-foreground shadow-xs transition-[color,box-shadow,border-width] outline-none touch-manipulation",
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
        <div className="absolute top-full left-0 z-50 mt-2 w-full rounded-md border border-input bg-white p-4 shadow-lg">
          <div className="space-y-4">
            <div className="flex items-center justify-center gap-4">
              <div className="flex flex-col items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-10 w-12 p-0 hover:bg-gray-100 hover:text-foreground touch-manipulation transition-colors"
                  onClick={incrementHours}
                >
                  <ChevronUp className="h-5 w-5" />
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
                  className="h-10 w-12 p-0 hover:bg-gray-100 hover:text-foreground touch-manipulation transition-colors"
                  onClick={decrementHours}
                >
                  <ChevronDown className="h-5 w-5" />
                </Button>
              </div>
              
              <span className="text-2xl font-bold text-gray-400">:</span>
              
              <div className="flex flex-col items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-10 w-12 p-0 hover:bg-gray-100 hover:text-foreground touch-manipulation transition-colors"
                  onClick={incrementMinutes}
                >
                  <ChevronUp className="h-5 w-5" />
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
                  className="h-10 w-12 p-0 hover:bg-gray-100 hover:text-foreground touch-manipulation transition-colors"
                  onClick={decrementMinutes}
                >
                  <ChevronDown className="h-5 w-5" />
                </Button>
              </div>
            </div>
            
            <div className="flex justify-end pt-2 border-t">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsOpen(false)}
                className="text-sm border-gray-200 hover:bg-gray-50 hover:border-gray-300 font-medium transition-all"
                style={{ fontFamily: 'var(--font-satoshi)' }}
              >
                {t('close')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// Template configuration - translations are handled in the component
const QUICK_TEMPLATES = [
  {
    key: "weekdays",
    days: [0, 1, 2, 3, 4],
    open_time: "09:00",
    close_time: "17:00",
    is_closed: false,
    is_24_hours: false,
  },
  {
    key: "weekends",
    days: [5, 6],
    open_time: "10:00",
    close_time: "22:00",
    is_closed: false,
    is_24_hours: false,
  },
  {
    key: "typicalRestaurant",
    days: [0, 1, 2, 3, 4, 5, 6],
    open_time: "12:00",
    close_time: "23:00",
    is_closed: false,
    is_24_hours: false,
  },
  {
    key: "24hours",
    days: [0, 1, 2, 3, 4, 5, 6],
    open_time: "00:00",
    close_time: "23:59",
    is_closed: false,
    is_24_hours: true,
  },
]

interface OnboardingOperatingHoursProps {
  hours: OperatingHoursData[]
  onChange: (hours: OperatingHoursData[]) => void
  error?: string
}

export function OnboardingOperatingHours({ hours, onChange, error }: OnboardingOperatingHoursProps) {
  const t = useTranslations('onboarding')
  const [showTemplates, setShowTemplates] = useState(true)
  const [expandedDays, setExpandedDays] = useState<number[]>([])

  const formatTime = (time: string) => {
    if (!time) return time
    return time.substring(0, 5)
  }

  const updateDay = (dayIndex: number, updates: Partial<OperatingHoursData>) => {
    const newHours = [...hours]
    newHours[dayIndex] = { ...newHours[dayIndex], ...updates }
    onChange(newHours)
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
    onChange(newHours)
    setShowTemplates(false)
  }

  const clearAllDays = () => {
    const newHours = hours.map(hour => ({
      day_of_week: hour.day_of_week,
      open_time: "",
      close_time: "",
      is_closed: true,
      is_24_hours: false,
    }))
    onChange(newHours)
  }

  const toggleDayExpansion = (dayIndex: number) => {
    setExpandedDays(prev => 
      prev.includes(dayIndex) 
        ? prev.filter(d => d !== dayIndex)
        : [...prev, dayIndex]
    )
  }

  const getDayStatus = (day: OperatingHoursData) => {
    if (day.is_closed) return { label: t('closed'), variant: "outline" as const }
    if (day.is_24_hours) return { label: t('24hours'), variant: "outline" as const }
    if (day.open_time && day.close_time) {
      return {
        label: `${formatTime(day.open_time)} - ${formatTime(day.close_time)}`,
        variant: "outline" as const
      }
    }
    return { label: t('notConfigured'), variant: "outline" as const }
  }

  return (
    <div className="space-y-6">
      {/* Quick Templates */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium text-gray-900" style={{ fontFamily: 'var(--font-satoshi)' }}>{t('quickTemplates')}</h3>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setShowTemplates(!showTemplates)}
            className="text-sm hover:bg-gray-100 transition-colors"
            style={{ fontFamily: 'var(--font-satoshi)' }}
          >
            {showTemplates ? <ChevronUp className="h-4 w-4 mr-1" /> : <ChevronDown className="h-4 w-4 mr-1" />}
            {showTemplates ? t('hide') : t('show')}
          </Button>
        </div>
        
        {showTemplates && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {QUICK_TEMPLATES.map((template, index) => (
              <Button
                key={index}
                type="button"
                variant="outline"
                className="h-auto p-4 flex flex-col items-start text-left hover:bg-gray-50 hover:border-gray-300 transition-all overflow-hidden"
                onClick={() => applyTemplate(template)}
                style={{ fontFamily: 'var(--font-satoshi)' }}
              >
                <div className="font-medium text-sm text-gray-900 line-clamp-2 break-words w-full min-w-0">
                  {t(`templates.${template.key}.name`)}
                </div>
                <div className="text-xs text-gray-500 mt-1 line-clamp-2 break-words w-full min-w-0">
                  {t(`templates.${template.key}.description`)}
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
          <h3 className="text-sm font-medium text-gray-900" style={{ fontFamily: 'var(--font-satoshi)' }}>{t('daySchedule')}</h3>
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={clearAllDays}
            className="text-sm border-gray-200 hover:bg-gray-50 hover:border-gray-300 font-medium transition-all"
            style={{ fontFamily: 'var(--font-satoshi)' }}
          >
            <X className="h-4 w-4 mr-1" />
            {t('clearAll')}
          </Button>
        </div>

        <div className="space-y-2">
          {hours.map((day, index) => {
            const dayMap = DAYS_MAP[day.day_of_week as keyof typeof DAYS_MAP]
            const dayLabel = dayMap ? t(dayMap.key) : ''
            const status = getDayStatus(day)
            const isExpanded = expandedDays.includes(index)
        
            return (
              <div
                key={day.day_of_week}
                className={cn(
                  "border rounded-lg transition-all duration-200 bg-white",
                  isExpanded ? "border-primary shadow-sm" : "border-gray-200 hover:border-gray-300"
                )}
              >
                <div 
                  className="flex items-center justify-between p-4 cursor-pointer hover:bg-gray-50/50 transition-colors"
                  onClick={() => toggleDayExpansion(index)}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm text-gray-900 w-24">
                        {dayLabel}
                      </span>
                      <span className="text-base font-light text-muted-foreground">
                        {status.label}
                      </span>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-2">
                    {isExpanded ? <ChevronUp className="h-4 w-4 text-gray-500" /> : <ChevronDown className="h-4 w-4 text-gray-500" />}
                  </div>
                </div>

                {isExpanded && (
                  <div className="px-4 pb-4 space-y-4 border-t bg-gray-50/50 pt-4">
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
                        <Label className="text-sm text-gray-700">{t('closed')}</Label>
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
                          <Label className="text-sm text-gray-700">{t('24hours')}</Label>
                        </div>
                      )}
                    </div>

                    {!day.is_closed && !day.is_24_hours && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label className="text-sm font-medium text-gray-700">{t('opening')}</Label>
                          <TimePicker
                            value={day.open_time}
                            onChange={(value) => updateDay(index, { open_time: value })}
                            placeholder="09:00"
                            disabled={day.is_closed || day.is_24_hours}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label className="text-sm font-medium text-gray-700">{t('closing')}</Label>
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

      {error && (
        <div className="flex items-center gap-2 text-sm text-[#F74557]">
          <X className="h-4 w-4" />
          {error}
        </div>
      )}
    </div>
  )
}


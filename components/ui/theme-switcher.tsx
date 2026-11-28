"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { Sun, Moon } from "lucide-react"
import { motion } from "motion/react"
import { cn } from "@/lib/utils"

type Theme = 'light' | 'dark'

interface ThemeSwitcherProps {
  value?: Theme
  onChange?: (theme: Theme) => void
  className?: string
}

export function ThemeSwitcher({ value, onChange, className }: ThemeSwitcherProps) {
  const t = useTranslations('profile.themes')

  // Use the prop value directly if provided, otherwise default to light
  const currentTheme = value || 'light'
  const previousThemeRef = React.useRef<Theme>(currentTheme)
  const [isUserClick, setIsUserClick] = React.useState(false)

  // Track if theme actually changed position (for animation)
  const didThemeChange = previousThemeRef.current !== currentTheme

  // Update previous theme ref when theme changes
  React.useEffect(() => {
    previousThemeRef.current = currentTheme
    // Reset user click flag after a short delay
    if (isUserClick) {
      const timer = setTimeout(() => {
        setIsUserClick(false)
      }, 100)
      return () => clearTimeout(timer)
    }
  }, [currentTheme, isUserClick])

  const handleThemeChange = (theme: Theme) => {
    // Don't do anything if already on this theme (prevents unnecessary animation and DB calls)
    if (currentTheme === theme) {
      return
    }
    
    // Mark as user click for animation
    setIsUserClick(true)
    
    // Call onChange callback (this will trigger DB update and value prop change)
    onChange?.(theme)
  }

  // Only animate if theme position changed AND it was from user interaction
  const shouldAnimate = didThemeChange && isUserClick

  const themes: { value: Theme; icon: React.ReactNode; label: string }[] = [
    { value: 'light', icon: <Sun className="h-4 w-4" />, label: t('light') },
    { value: 'dark', icon: <Moon className="h-4 w-4" />, label: t('dark') },
  ]

  return (
    <div className={cn("inline-flex rounded-lg border border-gray-200 dark:border-[var(--color-border)] bg-gray-50 dark:bg-[var(--color-muted)] p-1", className)}>
      {themes.map((theme) => (
        <button
          key={theme.value}
          onClick={() => handleThemeChange(theme.value)}
          className={cn(
            "relative px-3 py-1.5 text-sm font-medium transition-colors rounded-md",
            "flex items-center gap-2",
            currentTheme === theme.value
              ? "text-gray-900 dark:text-foreground"
              : "text-gray-600 dark:text-muted-foreground hover:text-gray-900 dark:hover:text-foreground"
          )}
        >
          {currentTheme === theme.value && (
            <motion.div
              layoutId="theme-indicator"
              className="absolute inset-0 bg-white dark:bg-[var(--color-card)] rounded-md shadow-sm"
              layout
              initial={false}
              transition={
                shouldAnimate ? {
                  // Smooth animation for user interactions
                  type: "spring",
                  stiffness: 600,
                  damping: 40,
                  duration: 0.2,
                } : {
                  // Instant update for external changes (DB refetches) - no animation
                  duration: 0,
                  type: "tween",
                }
              }
            />
          )}
          <span className="relative z-10 flex items-center gap-2">
            {theme.icon}
            <span>{theme.label}</span>
          </span>
        </button>
      ))}
    </div>
  )
}

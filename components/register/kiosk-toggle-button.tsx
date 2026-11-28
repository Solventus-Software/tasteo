"use client"

import { useEffect, useState } from "react"
import { useTranslations } from "next-intl"
import { IconDeviceDesktop, IconDeviceDesktopOff } from "@tabler/icons-react"

const KIOSK_STORAGE_KEY = "tasteo:kiosk"

/**
 * Toggle for the register's kiosk mode (register without the dashboard shell).
 *
 * The flag lives in localStorage and is read by the dashboard layout on
 * navigation, so toggling performs a full reload — which on a POS terminal is
 * also the cleanest way to re-mount with/without the shell. Rendered as a
 * labeled button next to the fullscreen toggle so it stays reachable and
 * self-explanatory in both modes.
 */
export function KioskToggleButton() {
  const t = useTranslations("register.kioskMode")
  const [kiosk, setKiosk] = useState(false)

  useEffect(() => {
    try {
      setKiosk(window.localStorage.getItem(KIOSK_STORAGE_KEY) === "1")
    } catch {
      setKiosk(false)
    }
  }, [])

  const toggle = () => {
    try {
      if (window.localStorage.getItem(KIOSK_STORAGE_KEY) === "1") {
        window.localStorage.removeItem(KIOSK_STORAGE_KEY)
      } else {
        window.localStorage.setItem(KIOSK_STORAGE_KEY, "1")
      }
    } catch {
      // localStorage unavailable — fall back to the URL flag
      window.location.href = kiosk
        ? "/dashboard/register?kiosk=0"
        : "/dashboard/register?kiosk=1"
      return
    }
    // Clean slate re-mount with/without the shell.
    window.location.href = "/dashboard/register"
  }

  return (
    <button
      onClick={toggle}
      title={kiosk ? t("exitHint") : t("enterHint")}
      aria-label={kiosk ? t("exit") : t("enter")}
      className="hidden lg:flex items-center gap-1.5 absolute top-3 right-12 z-50 h-8 px-2.5 rounded-md bg-white/95 dark:bg-[var(--color-card)]/95 border border-gray-200 dark:border-[var(--color-border)] text-muted-foreground hover:text-foreground hover:bg-gray-100 dark:hover:bg-[var(--color-muted)] transition-colors shadow-sm text-xs font-medium whitespace-nowrap"
    >
      {kiosk ? (
        <IconDeviceDesktopOff className="h-4 w-4 shrink-0" />
      ) : (
        <IconDeviceDesktop className="h-4 w-4 shrink-0" />
      )}
      <span>{kiosk ? t("exit") : t("enter")}</span>
    </button>
  )
}

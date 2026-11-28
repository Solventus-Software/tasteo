"use client"

import { useEffect, useState } from "react"
import { useTranslations } from "next-intl"
import { AlertTriangle, X } from "lucide-react"
import { INVOICING_DOCS_URL } from "@/lib/config/site"
import { usePermissions } from "@/lib/hooks/use-permissions"
import { useServices } from "@/lib/hooks/use-services"

const DISMISSED_KEY = "tasteo:invoicing-notice-dismissed"

/**
 * Shown once to people who manage settings when this installation issues
 * invoices: the module is not certified and the operator is responsible.
 */
export function InvoicingNotice({ className }: { className?: string }) {
  const t = useTranslations("dashboard.invoicingNotice")
  const { invoicing } = useServices()
  const { hasPermission } = usePermissions()
  const [dismissed, setDismissed] = useState(true)

  useEffect(() => {
    try {
      setDismissed(window.localStorage.getItem(DISMISSED_KEY) === "1")
    } catch {
      setDismissed(false)
    }
  }, [])

  if (!invoicing || dismissed || !hasPermission("settings")) return null

  const dismiss = () => {
    setDismissed(true)
    try {
      window.localStorage.setItem(DISMISSED_KEY, "1")
    } catch {
      // Private mode: it shows again next time, which is fine.
    }
  }

  return (
    <div className={className}>
    <div
      role="alert"
      className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-100"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="flex-1">
        <p>{t("text")}</p>
        <p className="mt-1">
          {INVOICING_DOCS_URL ? (
            <a href={INVOICING_DOCS_URL} target="_blank" rel="noopener noreferrer" className="font-medium underline">
              {t("docs")}
            </a>
          ) : (
            t("docsPath")
          )}
        </p>
      </div>
      <button type="button" onClick={dismiss} aria-label={t("dismiss")} className="rounded p-1 hover:bg-amber-100 dark:hover:bg-amber-800/40">
        <X className="h-4 w-4" />
      </button>
    </div>
    </div>
  )
}

"use client"

import { useCallback } from "react"
import { useTranslations } from "next-intl"
import { CreditCard, FileText } from "lucide-react"
import { BillingSettings } from "./billing-settings"
import { InvoicesSettings } from "./invoices-settings"
import { cn } from "@/lib/utils"

// Sub-section type definition
export type SubscriptionSubSection = "plans" | "invoices"

interface SubscriptionSettingsProps {
  activeSubSection?: SubscriptionSubSection
  onSubSectionChange?: (section: SubscriptionSubSection) => void
}

// Sub-tab configuration
const SUB_TABS: { id: SubscriptionSubSection; icon: React.ElementType; labelKey: string }[] = [
  { id: "plans", icon: CreditCard, labelKey: "tabs.plans" },
  { id: "invoices", icon: FileText, labelKey: "tabs.invoices" },
]

export function SubscriptionSettings({ activeSubSection = "plans", onSubSectionChange }: SubscriptionSettingsProps) {
  const t = useTranslations('settings.subscription')

  // Handle sub-tab change
  const handleSubTabChange = useCallback((section: SubscriptionSubSection) => {
    if (onSubSectionChange) {
      onSubSectionChange(section)
    }
  }, [onSubSectionChange])

  // Render sub-tabs navigation
  const renderSubTabs = () => (
    <div className="flex flex-wrap items-center gap-4 mb-6">
      {/* Tab buttons styled like TabsList/TabsTrigger */}
      <div className="inline-flex h-10 items-center justify-center rounded-md bg-muted p-1 text-muted-foreground">
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon
          const isActive = activeSubSection === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSubTabChange(tab.id)}
              className={cn(
                "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-sm px-4 py-1.5 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                isActive
                  ? "bg-background text-foreground shadow-sm"
                  : "hover:bg-background/50 hover:text-foreground"
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{t(tab.labelKey)}</span>
            </button>
          )
        })}
      </div>
    </div>
  )

  // Render sections - using CSS to show/hide preserves state
  const renderAllSections = () => (
    <>
      {/* Plans Section */}
      <div className={cn(activeSubSection === "plans" ? "block" : "hidden")}>
        <BillingSettings />
      </div>

      {/* Invoices Section */}
      <div className={cn(activeSubSection === "invoices" ? "block" : "hidden")}>
        <InvoicesSettings />
      </div>
    </>
  )

  return (
    <div className="space-y-2">
      {renderSubTabs()}
      {renderAllSections()}
    </div>
  )
}

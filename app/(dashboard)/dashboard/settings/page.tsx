"use client"

import { EarlyAccessCard } from "@/components/plan/early-access-card"
import { usePlanAccess } from "@/lib/hooks/use-plan-access"
import { useState, useEffect, useCallback } from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { useServices } from "@/lib/hooks/use-services"
import {
  RestaurantSettings,
  PaymentSettings,
  PersonalizationSettings,
  IntegrationSettings,
  SubscriptionSettings
} from "@/components/settings"
import type { RestaurantSubSection } from "@/components/settings/restaurant-settings"
import type { SubscriptionSubSection } from "@/components/settings/subscription-settings"

// Valid main tab names
const VALID_MAIN_TABS = ['restaurant', 'payments', 'personalization', 'integrations', 'subscription'] as const
type MainTab = typeof VALID_MAIN_TABS[number]

// Valid restaurant sub-section names
const VALID_RESTAURANT_SUB_SECTIONS = ['info', 'fiscal', 'hours', 'language', 'inventory'] as const

// Valid subscription sub-section names
const VALID_SUBSCRIPTION_SUB_SECTIONS = ['plans', 'invoices'] as const

// Helper to check if a value is a valid main tab
function isValidMainTab(value: string): value is MainTab {
  return VALID_MAIN_TABS.includes(value as MainTab)
}

// Helper to check if a value is a valid restaurant sub-section
function isValidRestaurantSubSection(value: string): value is RestaurantSubSection {
  return VALID_RESTAURANT_SUB_SECTIONS.includes(value as RestaurantSubSection)
}

// Helper to check if a value is a valid subscription sub-section
function isValidSubscriptionSubSection(value: string): value is SubscriptionSubSection {
  return VALID_SUBSCRIPTION_SUB_SECTIONS.includes(value as SubscriptionSubSection)
}

// Parse hash to extract main tab and optional sub-section
// Supports formats:
// - #restaurant?section=info, #restaurant?section=fiscal (query parameter format - preferred)
// - #restaurant/info, #restaurant/fiscal (slash format - deprecated, still supported)
// - #restaurant#section-info (legacy format - deprecated, still supported)
// Also supports legacy #billing and #invoices by redirecting to #subscription
function parseHash(hash: string): { mainTab: MainTab; subSection: RestaurantSubSection | SubscriptionSubSection | null } {
  // Remove # prefix
  const cleanHash = hash.replace(/^#/, '')

  let mainTabCandidate: string
  let subSectionCandidate: string | undefined

  // Check for query parameter format first: "restaurant?section=info"
  if (cleanHash.includes('?')) {
    const [tabPart, queryPart] = cleanHash.split('?')
    mainTabCandidate = tabPart
    // Parse query parameter
    const params = new URLSearchParams(queryPart)
    subSectionCandidate = params.get('section') || undefined
  }
  // Check for legacy double hash format: "restaurant#section-info"
  else if (cleanHash.includes('#')) {
    const legacyParts = cleanHash.split('#')
    mainTabCandidate = legacyParts[0]
    const legacySection = legacyParts[1]
    if (legacySection?.startsWith('section-')) {
      subSectionCandidate = legacySection.replace('section-', '')
    }
  }
  // Check for slash format (deprecated): "restaurant/info"
  else if (cleanHash.includes('/')) {
    const parts = cleanHash.split('/')
    mainTabCandidate = parts[0]
    subSectionCandidate = parts[1]
  }
  // Just main tab: "restaurant"
  else {
    mainTabCandidate = cleanHash
  }

  // Handle legacy #billing -> redirect to #subscription?section=plans
  if (mainTabCandidate === 'billing') {
    return { mainTab: 'subscription', subSection: 'plans' }
  }

  // Handle legacy #invoices -> redirect to #subscription?section=invoices
  if (mainTabCandidate === 'invoices') {
    return { mainTab: 'subscription', subSection: 'invoices' }
  }

  // Determine main tab
  const mainTab: MainTab = isValidMainTab(mainTabCandidate) ? mainTabCandidate : 'restaurant'

  // Determine sub-section (applies to restaurant and subscription tabs)
  let subSection: RestaurantSubSection | SubscriptionSubSection | null = null
  if (mainTab === 'restaurant') {
    if (subSectionCandidate && isValidRestaurantSubSection(subSectionCandidate)) {
      subSection = subSectionCandidate
    } else {
      // Default to 'info' for restaurant tab
      subSection = 'info'
    }
  } else if (mainTab === 'subscription') {
    if (subSectionCandidate && isValidSubscriptionSubSection(subSectionCandidate)) {
      subSection = subSectionCandidate
    } else {
      // Default to 'plans' for subscription tab
      subSection = 'plans'
    }
  }

  return { mainTab, subSection }
}

// Build hash string from main tab and optional sub-section
// Uses query parameter format: #restaurant?section=info, #subscription?section=plans
function buildHash(mainTab: MainTab, subSection: RestaurantSubSection | SubscriptionSubSection | null): string {
  if (mainTab === 'restaurant' && subSection) {
    return `${mainTab}?section=${subSection}`
  }
  if (mainTab === 'subscription' && subSection) {
    return `${mainTab}?section=${subSection}`
  }
  return mainTab
}

export default function SettingsPage() {
  const t = useTranslations('settings.page')
  const [activeTab, setActiveTab] = useState<MainTab>("restaurant")
  const [restaurantSubSection, setRestaurantSubSection] = useState<RestaurantSubSection>("info")
  const [subscriptionSubSection, setSubscriptionSubSection] = useState<SubscriptionSubSection>("plans")
  const { selectedRestaurant } = useRestaurantStore()
  const { subscriptions } = useServices()
  const planAccess = usePlanAccess()
  const searchParams = useSearchParams()

  // Handle hash navigation
  useEffect(() => {
    const updateFromHash = () => {
      const { mainTab, subSection } = parseHash(window.location.hash)
      setActiveTab(mainTab)
      if (mainTab === 'restaurant' && subSection && isValidRestaurantSubSection(subSection)) {
        setRestaurantSubSection(subSection)
      } else if (mainTab === 'subscription' && subSection && isValidSubscriptionSubSection(subSection)) {
        setSubscriptionSubSection(subSection)
        // Update URL if we came from legacy #billing or #invoices
        const cleanHash = window.location.hash.replace(/^#/, '')
        if (cleanHash === 'billing' || cleanHash === 'invoices') {
          window.history.replaceState({}, '', `/dashboard/settings#subscription?section=${subSection}`)
        }
      }
    }

    updateFromHash()

    // Set initial hash if none exists
    if (!window.location.hash) {
      window.location.hash = buildHash('restaurant', 'info')
    }

    window.addEventListener('hashchange', updateFromHash)
    return () => window.removeEventListener('hashchange', updateFromHash)
  }, [searchParams])

  // Handle main tab change
  const handleMainTabChange = useCallback((value: string) => {
    if (!isValidMainTab(value)) return

    setActiveTab(value)

    // Build and set new hash with appropriate sub-section
    let newHash: string
    if (value === 'restaurant') {
      newHash = buildHash(value, restaurantSubSection)
    } else if (value === 'subscription') {
      newHash = buildHash(value, subscriptionSubSection)
    } else {
      newHash = buildHash(value, null)
    }

    if (typeof window !== 'undefined') {
      window.location.hash = newHash
    }
  }, [restaurantSubSection, subscriptionSubSection])

  // Handle restaurant sub-section change
  const handleRestaurantSubSectionChange = useCallback((section: RestaurantSubSection) => {
    setRestaurantSubSection(section)

    if (typeof window !== 'undefined') {
      window.location.hash = buildHash('restaurant', section)
    }
  }, [])

  // Handle subscription sub-section change
  const handleSubscriptionSubSectionChange = useCallback((section: SubscriptionSubSection) => {
    setSubscriptionSubSection(section)

    if (typeof window !== 'undefined') {
      window.location.hash = buildHash('subscription', section)
    }
  }, [])

  // Handle case where no restaurant is selected
  if (!selectedRestaurant) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center space-y-4">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-foreground">{t('noRestaurant.title')}</h2>
          <p className="text-gray-600 dark:text-muted-foreground">
            {t('noRestaurant.description')}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col">
      {/* Fixed header */}
      <div className="flex-shrink-0 space-y-6 pb-6">
        {/* Page header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-foreground">{t('title')}</h1>
            <p className="text-gray-600 dark:text-muted-foreground">
              {t('description', { name: selectedRestaurant.name })}
            </p>
          </div>
        </div>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto">
        <Tabs value={activeTab === "subscription" && !subscriptions ? "restaurant" : activeTab} onValueChange={handleMainTabChange} className="space-y-6">

        {/* Restaurant Info */}
        <TabsContent value="restaurant" className="space-y-6">
          <RestaurantSettings
            activeSubSection={restaurantSubSection}
            onSubSectionChange={handleRestaurantSubSectionChange}
          />
        </TabsContent>

        {/* Payment Methods */}
        <TabsContent value="payments" className="space-y-6">
          {planAccess.has("ordering") ? (
            <PaymentSettings />
          ) : (
            !planAccess.isLoading && <EarlyAccessCard feature="ordering" />
          )}
        </TabsContent>

        {/* Notifications */}
        <TabsContent value="personalization" className="space-y-6">
          <PersonalizationSettings />
        </TabsContent>

        {/* Integrations */}
        <TabsContent value="integrations" className="space-y-6">
          <IntegrationSettings />
        </TabsContent>

        {/* Subscription */}
        {subscriptions && (
          <TabsContent value="subscription" className="space-y-6">
            <SubscriptionSettings
              activeSubSection={subscriptionSubSection}
              onSubSectionChange={handleSubscriptionSubSectionChange}
            />
          </TabsContent>
        )}
        </Tabs>
      </div>
    </div>
  )
}

"use client"

import React, { useEffect, useState } from "react"
import { useTranslations } from "next-intl"
import { UserProfile } from "@clerk/nextjs"
import { Settings, User, Shield } from "lucide-react"
import { useUser } from "@/lib/hooks/use-user"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { ThemeSwitcher } from "@/components/ui/theme-switcher"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { useWebappTheme } from "@/lib/context/webapp-theme-context"
import { useClerkLocalization } from "@/lib/context/clerk-localization-context"
import { Loader2 } from "lucide-react"
import { syncLanguagePreference } from "@/lib/utils/language-sync"

// Unused imports kept for hidden features:
// import { Palette, Globe, Clock, CreditCard, Bell } from "lucide-react"

const timezones = [
  { value: 'Europe/Madrid', labelKey: 'timezones.madrid' },
  { value: 'Europe/London', labelKey: 'timezones.london' },
  { value: 'America/New_York', labelKey: 'timezones.newYork' },
  { value: 'America/Los_Angeles', labelKey: 'timezones.losAngeles' },
  { value: 'Asia/Tokyo', labelKey: 'timezones.tokyo' },
  { value: 'Australia/Sydney', labelKey: 'timezones.sydney' },
]

const currencies = [
  { value: 'EUR', labelKey: 'currencies.eur' },
  { value: 'USD', labelKey: 'currencies.usd' },
  { value: 'GBP', labelKey: 'currencies.gbp' },
  { value: 'JPY', labelKey: 'currencies.jpy' },
]

export default function ProfilePage() {
  const t = useTranslations('profile')
  const { userPreferences, updatePreferences, isLoadingProfile } = useUser()
  const isUpdatingPreferences = updatePreferences.isPending
  const { theme, setTheme } = useWebappTheme()
  const { languagePreference, setLanguagePreference } = useClerkLocalization()
  const [activeTab, setActiveTab] = useState('account')

  // Sync tabs with URL hash
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash
      if (!hash || hash === '#' || hash === '#/') {
        setActiveTab('account')
      } else if (hash.includes('security')) {
        setActiveTab('security')
      } else if (hash.includes('preferences')) {
        setActiveTab('preferences')
      }
    }

    // Set initial tab based on hash
    handleHashChange()

    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  // Update hash when tab changes
  const handleTabChange = (value: string) => {
    setActiveTab(value)
    if (value === 'account') {
      window.location.hash = '#'
    } else if (value === 'security') {
      window.location.hash = '#/security'
    } else if (value === 'preferences') {
      window.location.hash = '#/preferences'
    }
  }

  // Sync context with user preferences when they load (from database - source of truth)
  useEffect(() => {
    if (userPreferences?.language_preference && userPreferences.language_preference !== languagePreference) {
      setLanguagePreference(userPreferences.language_preference)
      // Sync all localStorage keys and notify components
      syncLanguagePreference(userPreferences.language_preference)
    }
  }, [userPreferences?.language_preference, languagePreference, setLanguagePreference])

  // Handle language change with proper reactivity
  const handleLanguageChange = (value: string) => {
    const language = value as 'es' | 'en' | 'fr' | 'it'

    // 1. Update the Clerk context state immediately for instant UI feedback
    setLanguagePreference(language)

    // 2. Sync all localStorage and notify other components (sidebar, etc.)
    syncLanguagePreference(language)

    // 3. Update the database (source of truth)
    updatePreferences.mutate({
      language_preference: language
    })
  }

  if (isLoadingProfile) {
    return (
      <div className="flex items-center justify-center p-4">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900 dark:text-foreground">{t('title')}</h1>
        <p className="text-gray-600 dark:text-muted-foreground">{t('description')}</p>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-6">
        {/* Custom Horizontal Tabs */}
        <TabsList className="w-full justify-start border-b border-gray-200 dark:border-[var(--color-border)] rounded-none h-auto p-0 bg-transparent">
          <TabsTrigger
            value="account"
            className="rounded-none border-b-2 border-transparent data-[state=active]:border-orange-500 dark:data-[state=active]:border-orange-500 data-[state=active]:bg-transparent px-4 py-3 text-gray-600 dark:text-muted-foreground data-[state=active]:text-gray-900 dark:data-[state=active]:text-foreground"
          >
            <User className="h-4 w-4 mr-2" />
            {t('tabs.account')}
          </TabsTrigger>
          <TabsTrigger
            value="security"
            className="rounded-none border-b-2 border-transparent data-[state=active]:border-orange-500 dark:data-[state=active]:border-orange-500 data-[state=active]:bg-transparent px-4 py-3 text-gray-600 dark:text-muted-foreground data-[state=active]:text-gray-900 dark:data-[state=active]:text-foreground"
          >
            <Shield className="h-4 w-4 mr-2" />
            {t('tabs.security')}
          </TabsTrigger>
          <TabsTrigger
            value="preferences"
            className="rounded-none border-b-2 border-transparent data-[state=active]:border-orange-500 dark:data-[state=active]:border-orange-500 data-[state=active]:bg-transparent px-4 py-3 text-gray-600 dark:text-muted-foreground data-[state=active]:text-gray-900 dark:data-[state=active]:text-foreground"
          >
            <Settings className="h-4 w-4 mr-2" />
            {t('tabs.preferences')}
          </TabsTrigger>
        </TabsList>

        {/* Account Tab */}
        <TabsContent value="account" className="space-y-6">
          <style jsx global>{`
            .cl-navbar {
              display: none !important;
            }
            .dark .cl-card,
            .dark .cl-page,
            .dark .cl-pageScrollBox {
              background-color: hsl(0 2% 13%) !important;
              color: hsl(0 0% 95%) !important;
            }
            .dark .cl-cardBox {
              background-color: hsl(0 2% 13%) !important;
            }
            .dark .cl-scrollBox,
            .dark .cl-rootBox {
              background-color: transparent !important;
            }
          `}</style>
          <UserProfile
            routing="hash"
            appearance={{
              variables: theme === 'dark' ? {
                colorBackground: 'hsl(0 2% 10%)',
                colorText: 'hsl(0 0% 95%)',
                colorTextSecondary: 'hsl(0 0% 70%)',
                colorInputBackground: 'hsl(0 2% 16%)',
                colorInputText: 'hsl(0 0% 95%)',
                colorPrimary: 'hsl(0 100% 71%)',
                colorTextOnPrimaryBackground: 'hsl(0 0% 98%)',
                colorDanger: 'hsl(0 62.8% 30.6%)',
                colorSuccess: 'hsl(160 84% 39%)',
                colorWarning: 'hsl(43 96% 56%)',
                borderRadius: '0.6rem',
              } : {},
              elements: {
                rootBox: "w-full",
                card: theme === 'dark' ? "shadow-none border-0 bg-[hsl(0_2%_13%)] text-[hsl(0_0%_95%)]" : "shadow-none border-0",
                navbar: "hidden !important",
                navbarMobileMenuButton: "hidden !important",
                pageScrollBox: "p-0",
                page: "p-0",
                formButtonPrimary: "bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600",
                formFieldLabel: theme === 'dark' ? "text-[hsl(0_0%_95%)]" : undefined,
                formFieldInput: theme === 'dark' ? "bg-[hsl(0_2%_16%)] border-[hsl(0_2%_22%)] text-[hsl(0_0%_95%)]" : undefined,
              },
              layout: {
                showOptionalFields: false,
              },
            }}
          />
        </TabsContent>

        {/* Preferences Tab */}
        <TabsContent value="preferences" className="space-y-6">
          <style jsx global>{`
            .cl-navbar {
              display: none !important;
            }
            .dark .cl-card,
            .dark .cl-page,
            .dark .cl-pageScrollBox {
              background-color: hsl(0 2% 13%) !important;
              color: hsl(0 0% 95%) !important;
            }
            .dark .cl-cardBox {
              background-color: hsl(0 2% 13%) !important;
            }
            .dark .cl-scrollBox,
            .dark .cl-rootBox {
              background-color: transparent !important;
            }
          `}</style>
          <UserProfile
            routing="hash"
            appearance={{
              variables: theme === 'dark' ? {
                colorBackground: 'hsl(0 2% 10%)',
                colorText: 'hsl(0 0% 95%)',
                colorTextSecondary: 'hsl(0 0% 70%)',
                colorInputBackground: 'hsl(0 2% 16%)',
                colorInputText: 'hsl(0 0% 95%)',
                colorPrimary: 'hsl(0 100% 71%)',
                colorTextOnPrimaryBackground: 'hsl(0 0% 98%)',
                colorDanger: 'hsl(0 62.8% 30.6%)',
                colorSuccess: 'hsl(160 84% 39%)',
                colorWarning: 'hsl(43 96% 56%)',
                borderRadius: '0.6rem',
              } : {},
              elements: {
                rootBox: "w-full",
                card: theme === 'dark' ? "shadow-none border-0 bg-[hsl(0_2%_13%)] text-[hsl(0_0%_95%)]" : "shadow-none border-0",
                navbar: "hidden !important",
                navbarMobileMenuButton: "hidden !important",
                pageScrollBox: "p-0",
                page: "p-0",
                formButtonPrimary: "bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600",
                formFieldLabel: theme === 'dark' ? "text-[hsl(0_0%_95%)]" : undefined,
                formFieldInput: theme === 'dark' ? "bg-[hsl(0_2%_16%)] border-[hsl(0_2%_22%)] text-[hsl(0_0%_95%)]" : undefined,
              },
              layout: {
                showOptionalFields: false,
              },
            }}
          >
            <UserProfile.Page label={t('tabs.preferences')} labelIcon={<Settings className="h-4 w-4" />} url="preferences">
              <div className="pb-4 border-b border-gray-200 dark:border-[var(--color-border)] bg-transparent dark:bg-transparent">
                <h2 className="text-lg font-bold text-gray-900 dark:text-foreground">{t('tabs.preferences')}</h2>
              </div>
              <div className="space-y-0 divide-y divide-gray-200 dark:divide-[var(--color-border)] bg-transparent dark:bg-transparent">
                {/* Theme Preference */}
                <div className="py-4 bg-transparent dark:bg-transparent">
                  <div className="flex items-center gap-8">
                    <div className="w-48">
                      <label className="text-sm font-medium text-gray-900 dark:text-foreground">{t('theme')}</label>
                    </div>
                    <div className="flex-1">
                      <ThemeSwitcher
                        value={theme}
                        onChange={setTheme}
                      />
                    </div>
                  </div>
                </div>

                {/* Language Preference */}
                <div className="py-4">
                  <div className="flex items-center gap-8">
                    <div className="w-48">
                      <label className="text-sm font-medium text-gray-900 dark:text-foreground">{t('language')}</label>
                    </div>
                    <div className="flex-1 max-w-xs">
                      <Select
                        value={languagePreference}
                        onValueChange={handleLanguageChange}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="es">Español</SelectItem>
                          <SelectItem value="en">English</SelectItem>
                          <SelectItem value="fr">Français</SelectItem>
                          <SelectItem value="it">Italiano</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                {/* Timezone Preference - Hidden */}
                <div className="py-4 hidden">
                  <div className="flex items-center gap-8">
                    <div className="w-48">
                      <label className="text-sm font-medium text-gray-900">{t('timezone')}</label>
                    </div>
                    <div className="flex-1 max-w-xs">
                      <Select
                        defaultValue={userPreferences?.timezone_preference || "Europe/Madrid"}
                        onValueChange={(value) => updatePreferences.mutate({ timezone_preference: value })}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {timezones.map((tz) => (
                            <SelectItem key={tz.value} value={tz.value}>
                              {t(tz.labelKey)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                {/* Currency Preference - Hidden */}
                <div className="py-4 hidden">
                  <div className="flex items-center gap-8">
                    <div className="w-48">
                      <label className="text-sm font-medium text-gray-900">{t('currency')}</label>
                    </div>
                    <div className="flex-1 max-w-xs">
                      <Select
                        defaultValue={userPreferences?.currency_preference || "EUR"}
                        onValueChange={(value) => updatePreferences.mutate({ currency_preference: value })}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {currencies.map((currency) => (
                            <SelectItem key={currency.value} value={currency.value}>
                              {t(currency.labelKey)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                {/* Notifications Push - Hidden */}
                <div className="py-4 hidden">
                  <div className="flex items-center gap-8">
                    <div className="w-48">
                      <label className="text-sm font-medium text-gray-900">{t('pushNotifications')}</label>
                    </div>
                    <div className="flex-1">
                      <Switch
                        checked={userPreferences?.notification_preferences?.push || false}
                        onCheckedChange={(checked) => updatePreferences.mutate({
                          notification_preferences: {
                            email: userPreferences?.notification_preferences?.email ?? false,
                            push: checked
                          }
                        })}
                      />
                    </div>
                  </div>
                </div>

                {/* Notifications Email - Hidden */}
                <div className="py-4 hidden">
                  <div className="flex items-center gap-8">
                    <div className="w-48">
                      <label className="text-sm font-medium text-gray-900">{t('emailNotifications')}</label>
                    </div>
                    <div className="flex-1">
                      <Switch
                        checked={userPreferences?.notification_preferences?.email || false}
                        onCheckedChange={(checked) => updatePreferences.mutate({
                          notification_preferences: {
                            push: userPreferences?.notification_preferences?.push ?? false,
                            email: checked
                          }
                        })}
                      />
                    </div>
                  </div>
                </div>

                {isUpdatingPreferences && (
                  <div className="flex items-center justify-center p-4">
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    <span className="text-sm text-gray-600 dark:text-muted-foreground">{t('updating')}</span>
                  </div>
                )}
              </div>
            </UserProfile.Page>
          </UserProfile>
        </TabsContent>

        {/* Security Tab */}
        <TabsContent value="security" className="space-y-6">
          <style jsx global>{`
            .cl-navbar {
              display: none !important;
            }
            .dark .cl-card,
            .dark .cl-page,
            .dark .cl-pageScrollBox {
              background-color: hsl(0 2% 13%) !important;
              color: hsl(0 0% 95%) !important;
            }
            .dark .cl-cardBox {
              background-color: hsl(0 2% 13%) !important;
            }
            .dark .cl-scrollBox,
            .dark .cl-rootBox {
              background-color: transparent !important;
            }
          `}</style>
          <UserProfile
            routing="hash"
            appearance={{
              variables: theme === 'dark' ? {
                colorBackground: 'hsl(0 2% 10%)',
                colorText: 'hsl(0 0% 95%)',
                colorTextSecondary: 'hsl(0 0% 70%)',
                colorInputBackground: 'hsl(0 2% 16%)',
                colorInputText: 'hsl(0 0% 95%)',
                colorPrimary: 'hsl(0 100% 71%)',
                colorTextOnPrimaryBackground: 'hsl(0 0% 98%)',
                colorDanger: 'hsl(0 62.8% 30.6%)',
                colorSuccess: 'hsl(160 84% 39%)',
                colorWarning: 'hsl(43 96% 56%)',
                borderRadius: '0.6rem',
              } : {},
              elements: {
                rootBox: "w-full",
                card: theme === 'dark' ? "shadow-none border-0 bg-[hsl(0_2%_13%)] text-[hsl(0_0%_95%)]" : "shadow-none border-0",
                navbar: "hidden !important",
                navbarMobileMenuButton: "hidden !important",
                pageScrollBox: "p-0",
                page: "p-0",
                formButtonPrimary: "bg-gradient-to-r from-orange-500 to-red-500 hover:from-orange-600 hover:to-red-600",
                formFieldLabel: theme === 'dark' ? "text-[hsl(0_0%_95%)]" : undefined,
                formFieldInput: theme === 'dark' ? "bg-[hsl(0_2%_16%)] border-[hsl(0_2%_22%)] text-[hsl(0_0%_95%)]" : undefined,
              },
              layout: {
                showOptionalFields: false,
              },
            }}
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}

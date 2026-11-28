"use client"

import { useState, useEffect, useRef, forwardRef, useImperativeHandle, useCallback } from "react"
import { useTranslations } from "next-intl"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Languages } from "lucide-react"
import { useRestaurantGeneralSettings, useUpdateRestaurantGeneralSettings } from "@/lib/hooks/use-restaurant-settings"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { toast } from "sonner"
import {
  type LanguageCode,
  getLanguageDisplayName,
  getLanguageCountryCode,
  DEFAULT_LANGUAGE,
} from "@/lib/types/languages"
import { FlagIcon } from "@/components/ui/flag-icon"

// Ref interface for parent component to call save
export interface LanguageSettingsRef {
  save: () => Promise<void>
  isDirty: () => boolean
}

interface LanguageSettingsProps {
  onDirtyChange?: (isDirty: boolean) => void
}

export const LanguageSettings = forwardRef<LanguageSettingsRef, LanguageSettingsProps>(
  function LanguageSettings({ onDirtyChange }, ref) {
  const t = useTranslations("settings.languages")
  const { selectedRestaurant } = useRestaurantStore()
  const { restaurant, isLoading } = useRestaurantGeneralSettings()
  const updateSettings = useUpdateRestaurantGeneralSettings()

  const [selectedLanguages, setSelectedLanguages] = useState<LanguageCode[]>([DEFAULT_LANGUAGE])
  const [defaultLanguage, setDefaultLanguage] = useState<LanguageCode>(DEFAULT_LANGUAGE)
  const [isDirty, setIsDirty] = useState(false)
  const initialStateRef = useRef<string>('')

  // Load current settings
  useEffect(() => {
    if (restaurant) {
      const supportedLangs = (restaurant.supported_languages as LanguageCode[]) || [DEFAULT_LANGUAGE]
      const defaultLang = (restaurant.default_language as LanguageCode) || DEFAULT_LANGUAGE

      setSelectedLanguages(supportedLangs)
      setDefaultLanguage(defaultLang)
      initialStateRef.current = JSON.stringify({ langs: supportedLangs, default: defaultLang })
      setIsDirty(false)
    }
  }, [restaurant])

  // Track dirty state changes
  useEffect(() => {
    if (initialStateRef.current) {
      const currentState = JSON.stringify({ langs: selectedLanguages, default: defaultLanguage })
      const dirty = currentState !== initialStateRef.current
      setIsDirty(dirty)
      onDirtyChange?.(dirty)
    }
  }, [selectedLanguages, defaultLanguage, onDirtyChange])

  const handleToggleLanguage = (langCode: LanguageCode) => {
    setSelectedLanguages((prev) => {
      if (prev.includes(langCode)) {
        // Don't allow removing the default language
        if (langCode === defaultLanguage) {
          toast.error(t("error.cannotDisableDefault"))
          return prev
        }
        // Don't allow removing if it's the only language
        if (prev.length === 1) {
          toast.error(t("error.mustHaveOne"))
          return prev
        }
        return prev.filter((l) => l !== langCode)
      } else {
        return [...prev, langCode]
      }
    })
  }

  const handleSetDefaultLanguage = (langCode: LanguageCode) => {
    // Make sure the language is in the supported list
    if (!selectedLanguages.includes(langCode)) {
      setSelectedLanguages((prev) => [...prev, langCode])
    }
    setDefaultLanguage(langCode)
  }

  // Save function to be called by parent
  const saveLanguageSettings = useCallback(async () => {
    if (!selectedRestaurant?._id) {
      throw new Error(t("error.noRestaurant"))
    }

    // Ensure default language is in supported languages
    const finalLanguages = selectedLanguages.includes(defaultLanguage)
      ? selectedLanguages
      : [...selectedLanguages, defaultLanguage]

    if (!restaurant) {
      throw new Error(t("error.load"))
    }

    await updateSettings.mutateAsync({
      restaurantId: selectedRestaurant._id,
      name: restaurant.name,
      slug: restaurant.slug,
      description: restaurant.description,
      address: restaurant.address,
      city: restaurant.city,
      province: restaurant.province,
      postal_code: restaurant.postal_code,
      country: restaurant.country,
      phone: restaurant.phone,
      email: restaurant.email,
      website: restaurant.website,
      supported_languages: finalLanguages,
      default_language: defaultLanguage,
    })

    // Reset dirty state after successful save
    initialStateRef.current = JSON.stringify({ langs: finalLanguages, default: defaultLanguage })
    setIsDirty(false)
    onDirtyChange?.(false)
  }, [selectedRestaurant, selectedLanguages, defaultLanguage, restaurant, updateSettings, t, onDirtyChange])

  // Expose methods to parent via ref
  useImperativeHandle(ref, () => ({
    save: saveLanguageSettings,
    isDirty: () => isDirty,
  }), [isDirty, saveLanguageSettings])

  // Only Spanish and English available for now
  // TODO: Enable fr, de, it, pt in future version
  const availableLanguages: LanguageCode[] = ['es', 'en']

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Languages className="h-5 w-5" />
            {t("title")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-sm text-muted-foreground">{t("loading")}</div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Languages className="h-5 w-5" />
          {t("title")}
        </CardTitle>
        <CardDescription>
          {t("description")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Unified Language List */}
        <div className="space-y-3">
          <div>
            <Label>{t("available")}</Label>
            <p className="text-sm text-muted-foreground mt-1">
              {t("availableDescription")}
            </p>
          </div>
          <div className="space-y-0 border rounded-lg overflow-hidden">
            {availableLanguages
              .sort((a, b) => {
                // Default language first
                if (a === defaultLanguage) return -1
                if (b === defaultLanguage) return 1
                return 0
              })
              .map((langCode) => {
                const isSelected = selectedLanguages.includes(langCode)
                const isDefault = langCode === defaultLanguage

                return (
                  <div
                    key={langCode}
                    className="flex items-center justify-between p-4 border-b last:border-b-0 hover:bg-muted/30 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <FlagIcon
                        countryCode={getLanguageCountryCode(langCode)}
                        className="w-8 h-6 object-cover rounded-sm"
                        alt={getLanguageDisplayName(langCode)}
                      />
                      <span className="font-medium">{getLanguageDisplayName(langCode)}</span>
                    </div>
                    <div className="flex items-center gap-4">
                      {isDefault ? (
                        <span className="text-sm text-muted-foreground">{t("default")}</span>
                      ) : isSelected ? (
                        <button
                          type="button"
                          onClick={() => handleSetDefaultLanguage(langCode)}
                          className="text-sm text-foreground hover:underline"
                        >
                          {t("setDefault")}
                        </button>
                      ) : (
                        <div className="w-20" />
                      )}
                      <Switch
                        id={`lang-${langCode}`}
                        checked={isSelected}
                        onCheckedChange={() => handleToggleLanguage(langCode)}
                        disabled={isDefault}
                      />
                    </div>
                  </div>
                )
              })}
          </div>
        </div>

        {/* Info Box */}
        <div className="rounded-lg bg-muted/50 border border-border p-4">
          <p className="text-sm text-muted-foreground">
            <strong className="text-foreground">{t("note.title")}</strong> {t("note.description")}
          </p>
        </div>
      </CardContent>
    </Card>
  )
})

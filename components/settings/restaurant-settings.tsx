"use client"

import { EarlyAccessCard } from "@/components/plan/early-access-card"
import { usePlanAccess } from "@/lib/hooks/use-plan-access"
import { APP_HOST } from '@/lib/config/site'
import { useEffect, useCallback, useMemo, useState, useRef } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useTranslations } from "next-intl"
import { Building2, MapPin, Loader2, Save, Clock, Languages, FileText, Package } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PhoneInput } from "@/components/ui/phone-input"
import { OperatingHours, OperatingHoursRef } from "./operating-hours"
import { LanguageSettings, LanguageSettingsRef } from "./language-settings"
import { FiscalSettings, FiscalSettingsRef } from "./fiscal-settings"
import { InventorySettings, InventorySettingsRef } from "./inventory-settings"
import { RestaurantGeneralSettings, createRestaurantGeneralSettingsSchema } from "@/lib/types/settings"
import { useRestaurantSettingsManagement } from "@/lib/hooks/use-restaurant-settings"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { normalizeUrl, cn } from "@/lib/utils"
import { toast } from "sonner"

// Sub-section type definition
export type RestaurantSubSection = "info" | "fiscal" | "hours" | "language" | "inventory"

interface RestaurantSettingsProps {
  activeSubSection?: RestaurantSubSection
  onSubSectionChange?: (section: RestaurantSubSection) => void
}

// Sub-tab configuration
const SUB_TABS: { id: RestaurantSubSection; icon: React.ElementType; labelKey: string }[] = [
  { id: "info", icon: Building2, labelKey: "tabs.info" },
  { id: "fiscal", icon: FileText, labelKey: "tabs.fiscal" },
  { id: "hours", icon: Clock, labelKey: "tabs.hours" },
  { id: "language", icon: Languages, labelKey: "tabs.language" },
  { id: "inventory", icon: Package, labelKey: "tabs.inventory" },
]

export function RestaurantSettings({ activeSubSection = "info", onSubSectionChange }: RestaurantSettingsProps) {
  const t = useTranslations('settings.restaurant')
  // Fetch restaurant data and mutations
  const { selectedRestaurant } = useRestaurantStore()
  const {
    restaurantGeneralSettings,
    isLoading,
    isUpdatingRestaurant,
    updateRestaurantGeneralSettings
  } = useRestaurantSettingsManagement()

  // Form instances
  const restaurantSchema = useMemo(() => createRestaurantGeneralSettingsSchema(t), [t])
  const restaurantForm = useForm<RestaurantGeneralSettings>({
    resolver: zodResolver(restaurantSchema),
    mode: "onTouched",
    defaultValues: {
      name: "",
      slug: "",
      description: "",
      address: "",
      city: "",
      province: "",
      postal_code: "",
      country: "ES",
      phone: "",
      email: "",
      website: "",
    },
  })

  // Update forms when data loads
  useEffect(() => {
    if (restaurantGeneralSettings) {
      const initialData = {
        name: restaurantGeneralSettings.name || "",
        slug: restaurantGeneralSettings.slug || "",
        description: restaurantGeneralSettings.description || "",
        address: restaurantGeneralSettings.address || "",
        city: restaurantGeneralSettings.city || "",
        province: restaurantGeneralSettings.province || "",
        postal_code: restaurantGeneralSettings.postal_code || "",
        country: restaurantGeneralSettings.country || "ES",
        phone: restaurantGeneralSettings.phone || "",
        email: restaurantGeneralSettings.email || "",
        website: restaurantGeneralSettings.website || "",
      }

      restaurantForm.reset(initialData)
    }
  }, [restaurantGeneralSettings, restaurantForm])

  // Refs for child components
  const fiscalSettingsRef = useRef<FiscalSettingsRef>(null)
  const operatingHoursRef = useRef<OperatingHoursRef>(null)
  const languageSettingsRef = useRef<LanguageSettingsRef>(null)
  const inventorySettingsRef = useRef<InventorySettingsRef>(null)

  // Track dirty state for child components
  const [fiscalDirty, setFiscalDirty] = useState(false)
  const [hoursDirty, setHoursDirty] = useState(false)
  const [languageDirty, setLanguageDirty] = useState(false)
  const [inventoryDirty, setInventoryDirty] = useState(false)

  // Unified saving state
  const [isSavingAll, setIsSavingAll] = useState(false)

  // Calculate overall dirty state
  const isAnyDirty = restaurantForm.formState.isDirty || fiscalDirty || hoursDirty || languageDirty || inventoryDirty

  // Handle sub-tab change
  const handleSubTabChange = useCallback((section: RestaurantSubSection) => {
    if (onSubSectionChange) {
      onSubSectionChange(section)
    }
  }, [onSubSectionChange])

  const planAccess = usePlanAccess()

  // Unified save handler
  const handleUnifiedSave = async () => {
    setIsSavingAll(true)
    const errors: string[] = []

    try {
      // Save info section if dirty
      if (restaurantForm.formState.isDirty) {
        const isValid = await restaurantForm.trigger()
        if (isValid) {
          await onRestaurantSubmit(restaurantForm.getValues())
        } else {
          errors.push(t('info.title'))
        }
      }

      // Save fiscal settings if dirty
      if (fiscalDirty && fiscalSettingsRef.current) {
        try {
          await fiscalSettingsRef.current.save()
        } catch {
          errors.push(t('tabs.fiscal'))
        }
      }

      // Save operating hours if dirty
      if (hoursDirty && operatingHoursRef.current) {
        try {
          await operatingHoursRef.current.save()
        } catch {
          errors.push(t('tabs.hours'))
        }
      }

      // Save language settings if dirty
      if (languageDirty && languageSettingsRef.current) {
        try {
          await languageSettingsRef.current.save()
        } catch {
          errors.push(t('tabs.language'))
        }
      }

      // Save inventory settings if dirty
      if (inventoryDirty && inventorySettingsRef.current) {
        try {
          await inventorySettingsRef.current.save()
        } catch {
          errors.push(t('tabs.inventory'))
        }
      }

      if (errors.length === 0) {
        toast.success(t('success'))
      } else {
        toast.error(t('errorSaving', { sections: errors.join(', ') }))
      }
    } catch (error) {
      toast.error(t('error'))
      console.error(error)
    } finally {
      setIsSavingAll(false)
    }
  }


  // Form submission handler
  const onRestaurantSubmit = async (data: RestaurantGeneralSettings) => {
    if (!selectedRestaurant?._id) {
      toast.error(t('noRestaurant.title'))
      return
    }

    try {
      // Normalize website URL by adding https:// if missing
      const normalizedData = {
        ...data,
        website: normalizeUrl(data.website ?? undefined) ?? "",
      }

      await updateRestaurantGeneralSettings.mutateAsync({ ...normalizedData, restaurantId: selectedRestaurant._id })
      toast.success(t('success'))
    } catch (error) {
      toast.error(t('error'))
      console.error(error)
    }
  }

  // Handle loading state
  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    )
  }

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

  // Handle case where restaurant data is not loaded yet
  if (!restaurantGeneralSettings) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center space-y-4">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-foreground">{t('notFound.title')}</h2>
          <p className="text-gray-600 dark:text-muted-foreground">
            {t('notFound.description')}
          </p>
        </div>
      </div>
    )
  }

  // Render sub-tabs navigation with unified save button
  const renderSubTabs = () => (
    <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-3 sm:gap-4 mb-6">
      {/* Tab buttons styled like TabsList/TabsTrigger */}
      <div className="inline-flex h-10 items-center justify-center rounded-md bg-muted p-1 text-muted-foreground overflow-x-auto">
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

      {/* Unified Save Button */}
      <Button
        type="button"
        onClick={handleUnifiedSave}
        disabled={!isAnyDirty || isSavingAll || isUpdatingRestaurant}
        size="lg"
        className="flex items-center gap-2 bg-tasteo-gray hover:bg-tasteo-gray/90 text-white min-w-[160px]"
      >
        {isSavingAll || isUpdatingRestaurant ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            {t('buttons.saving')}
          </>
        ) : (
          <>
            <Save className="h-4 w-4" />
            {t('buttons.save')}
          </>
        )}
      </Button>
    </div>
  )

  // Render the info section (Restaurant Info + Address)
  const renderInfoSection = () => (
    <Form {...restaurantForm}>
      <form onSubmit={restaurantForm.handleSubmit(onRestaurantSubmit)} className="space-y-6">
        <div id="section-info" className="grid grid-cols-1 gap-6 lg:grid-cols-2 scroll-mt-24">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="h-5 w-5" />
                {t('info.title')}
              </CardTitle>
              <CardDescription>
                {t('info.description')}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField
                control={restaurantForm.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('info.name')} <span className="text-destructive">{t('required')}</span></FormLabel>
                    <FormControl>
                      <Input placeholder={t('info.namePlaceholder')} {...field} />
                    </FormControl>
                    <FormDescription>{t('info.nameHelper')}</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={restaurantForm.control}
                name="slug"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('info.slug')} <span className="text-destructive">{t('required')}</span></FormLabel>
                    <FormControl>
                      <Input placeholder={t('info.slugPlaceholder')} {...field} />
                    </FormControl>
                    <FormDescription>{t('info.slugHelper', { host: APP_HOST, slug: field.value || t('info.slugExample') })}</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={restaurantForm.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('info.descriptionLabel')}</FormLabel>
                    <FormControl>
                      <Input placeholder={t('info.descriptionPlaceholder')} {...field} />
                    </FormControl>
                    <FormDescription>{t('info.descriptionHelper')}</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={restaurantForm.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('info.phone')}</FormLabel>
                    <FormControl>
                      <PhoneInput
                        value={field.value || ""}
                        onChange={field.onChange}
                        placeholder={t('info.phonePlaceholder')}
                        defaultCountry="ES"
                      />
                    </FormControl>
                    <FormDescription>{t('info.phoneHelper')}</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={restaurantForm.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('info.email')}</FormLabel>
                    <FormControl>
                      <Input placeholder={t('info.emailPlaceholder')} {...field} />
                    </FormControl>
                    <FormDescription>{t('info.emailHelper')}</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={restaurantForm.control}
                name="website"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('info.website')}</FormLabel>
                    <FormControl>
                      <Input
                        placeholder={t('info.websitePlaceholder')}
                        {...field}
                        onBlur={(e) => {
                          field.onBlur()
                          const normalized = normalizeUrl(e.target.value)
                          if (normalized && normalized !== e.target.value) {
                            restaurantForm.setValue('website', normalized, { shouldDirty: true })
                          }
                        }}
                      />
                    </FormControl>
                    <FormDescription>{t('info.websiteHelper')}</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="h-5 w-5" />
                {t('address.title')}
              </CardTitle>
              <CardDescription>
                {t('address.description')}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField
                control={restaurantForm.control}
                name="address"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('address.label')} <span className="text-destructive">{t('required')}</span></FormLabel>
                    <FormControl>
                      <Input placeholder={t('address.placeholder')} {...field} />
                    </FormControl>
                    <FormDescription>{t('address.addressHelper')}</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  control={restaurantForm.control}
                  name="city"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('address.city')} <span className="text-destructive">{t('required')}</span></FormLabel>
                      <FormControl>
                        <Input placeholder={t('address.cityPlaceholder')} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={restaurantForm.control}
                  name="province"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('address.province')}</FormLabel>
                      <FormControl>
                        <Input placeholder={t('address.provincePlaceholder')} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  control={restaurantForm.control}
                  name="postal_code"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('address.postalCode')} <span className="text-destructive">{t('required')}</span></FormLabel>
                      <FormControl>
                        <Input placeholder={t('address.postalCodePlaceholder')} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={restaurantForm.control}
                  name="country"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('address.country')} <span className="text-destructive">{t('required')}</span></FormLabel>
                      <Select onValueChange={field.onChange} value={field.value ?? undefined}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder={t('address.countryPlaceholder')} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="ES">{t('address.countries.ES')}</SelectItem>
                          <SelectItem value="FR">{t('address.countries.FR')}</SelectItem>
                          <SelectItem value="IT">{t('address.countries.IT')}</SelectItem>
                          <SelectItem value="PT">{t('address.countries.PT')}</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </CardContent>
          </Card>
        </div>
      </form>
    </Form>
  )

  // Render all sections - keep them mounted but hidden to preserve form state
  // This approach ensures:
  // 1. Form state is preserved when switching tabs
  // 2. Refs remain valid (components don't unmount)
  // 3. Dirty state tracking works correctly across all sections
  // 4. No complex state management needed
  const renderAllSections = () => (
    <>
      {/* Info Section */}
      <div className={cn(activeSubSection === "info" ? "block" : "hidden")}>
        {renderInfoSection()}
      </div>

      {/* Fiscal Section - always mounted, visibility controlled by CSS */}
      <div
        id="section-fiscal"
        className={cn("scroll-mt-24", activeSubSection === "fiscal" ? "block" : "hidden")}
      >
        {planAccess.has("invoicing") ? (
          <FiscalSettings ref={fiscalSettingsRef} onDirtyChange={setFiscalDirty} />
        ) : (
          !planAccess.isLoading && <EarlyAccessCard feature="invoicing" className="py-8" />
        )}
      </div>

      {/* Hours Section - always mounted, visibility controlled by CSS */}
      <div
        id="section-hours"
        className={cn("scroll-mt-24", activeSubSection === "hours" ? "block" : "hidden")}
      >
        <OperatingHours ref={operatingHoursRef} onDirtyChange={setHoursDirty} />
      </div>

      {/* Language Section - always mounted, visibility controlled by CSS */}
      <div
        id="section-languages"
        className={cn("scroll-mt-24", activeSubSection === "language" ? "block" : "hidden")}
      >
        <LanguageSettings ref={languageSettingsRef} onDirtyChange={setLanguageDirty} />
      </div>

      {/* Inventory Section - always mounted, visibility controlled by CSS */}
      <div
        id="section-inventory"
        className={cn("scroll-mt-24", activeSubSection === "inventory" ? "block" : "hidden")}
      >
        {planAccess.has("inventory") ? (
          <InventorySettings ref={inventorySettingsRef} onDirtyChange={setInventoryDirty} />
        ) : (
          !planAccess.isLoading && <EarlyAccessCard feature="inventory" className="py-8" />
        )}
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

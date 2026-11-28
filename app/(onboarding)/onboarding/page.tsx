"use client"
import { getErrorMessage } from "@/lib/hooks/convex-mutation-helpers"
import { msg } from "@/lib/i18n/msg"
import { useState, useCallback, useMemo, useEffect } from "react"
import { useClerk } from "@clerk/nextjs"
import { useRouter } from "next/navigation"
import {
  Building2,
  MapPin,
  Clock,
  CheckCircle,
  ArrowRight,
  ArrowLeft,
  ChefHat,
  Users,
  AlertCircle,
  Mail,
  Phone,
  Globe,
  FileText,
  LogOut,
  Check,
  Loader2,
  Info
} from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Skeleton } from "@/components/ui/skeleton"
import { useOnboardingValidation } from "@/lib/hooks/use-onboarding-validation"
import { toast } from "sonner"
import { useUser } from "@clerk/nextjs"
import { normalizeUrl } from "@/lib/utils"
import { FormData } from "@/components/onboarding/types"
import { PhoneInput } from "@/components/ui/phone-input"
import dynamic from "next/dynamic"
import { useRestaurantStore, Restaurant } from "@/lib/store/restaurant-store"
import { useUserComplete, useUpdateUserPreferences } from "@/lib/hooks/use-user"
import { useCreateRestaurant } from "@/lib/hooks/use-restaurants"
import { useServices } from "@/lib/hooks/use-services"
import { useUpdateOperatingHoursConvex } from "@/lib/hooks/use-restaurant-settings"
import {
  usePlansConvex,
  useTrialEligibilityConvex,
  useCreateCheckoutSessionConvex,
} from "@/lib/hooks/use-subscriptions"
import { Doc, Id } from "@/convex/_generated/dataModel"
import { TasteoBranding } from "@/components/ui/tasteo-branding"
import { useTranslations, useLocale } from 'next-intl'
import { LanguageSwitcher } from "@/components/ui/language-switcher"
import { useOnboardingPersistence } from "@/lib/hooks/use-onboarding-persistence"
import { clearAllUserData } from "@/lib/utils/clear-user-data"
import { translatePlanFeature } from "./feature-translations"
import { OnboardingLoadingScreen, OnboardingMissingUserScreen } from "./state-screens"
import { defaultOnboardingFormData, getOnboardingSteps } from "./constants"
const OnboardingOperatingHours = dynamic(
  () => import("@/components/onboarding/operating-hours").then(mod => ({ default: mod.OnboardingOperatingHours })),
  { 
    ssr: false,
    loading: () => <div className="space-y-4 animate-pulse">
      <div className="h-20 bg-gray-200 rounded"></div>
      <div className="h-20 bg-gray-200 rounded"></div>
      <div className="h-20 bg-gray-200 rounded"></div>
    </div>
  }
)
export default function OnboardingPage() {
  const t = useTranslations('onboarding')
  const locale = useLocale()
  const [currentStep, setCurrentStep] = useState(1)
  const [formData, setFormData] = useState<FormData>(defaultOnboardingFormData)
  const [isLoaded, setIsLoaded] = useState(false)
  const [visitedSteps, setVisitedSteps] = useState<Set<number>>(new Set([1]))
  const { validateStep, clearErrors, getFieldError } = useOnboardingValidation()
  const { setSelectedRestaurant } = useRestaurantStore()
  useUser()
  const clerk = useClerk()
  const {
    user: userData,
    isLoading: isLoadingUser,
  } = useUserComplete();
  const isUserNotFoundError = !isLoadingUser && userData === undefined;
  const handleSignOut = async () => {
    try {
      clearAllUserData();
      await clerk.signOut({ redirectUrl: '/sign-in' });
    } catch (error) {
      console.error('Error during sign out:', error);
      window.location.href = '/sign-in';
    }
  };
  useEffect(() => {
    try {
      if (typeof window === 'undefined' || !window.localStorage) {
        setIsLoaded(true)
        return
      }
      const savedFormData = localStorage.getItem('onboarding-form-data')
      const savedStep = localStorage.getItem('onboarding-current-step')
      if (savedFormData) {
        try {
          const parsedData = JSON.parse(savedFormData) as unknown
          if (parsedData && typeof parsedData === 'object' && parsedData !== null) {
            const data = parsedData as Record<string, unknown>
            if (data.openingTime && data.closingTime && data.daysOpen) {
              const daysMap: Record<string, number> = {
                monday: 0,
                tuesday: 1,
                wednesday: 2,
                thursday: 3,
                friday: 4,
                saturday: 5,
                sunday: 6,
              }
              const operatingHours = Array.from({ length: 7 }, (_, i) => {
                const dayKey = Object.keys(daysMap).find(k => daysMap[k] === i)
                const isOpen = Array.isArray(data.daysOpen) && data.daysOpen.includes(dayKey)
                return {
                  day_of_week: i,
                  open_time: isOpen ? String(data.openingTime) : "",
                  close_time: isOpen ? String(data.closingTime) : "",
                  is_closed: !isOpen,
                  is_24_hours: false,
                }
              })
              delete data.openingTime
              delete data.closingTime
              delete data.daysOpen
              data.operatingHours = operatingHours
            }
            if (!data.operatingHours) {
              data.operatingHours = defaultOnboardingFormData.operatingHours
            }
            setFormData(data as unknown as FormData)
          }
        } catch (parseError) {
          console.error('Error parsing saved form data:', parseError)
          localStorage.removeItem('onboarding-form-data')
        }
      }
      if (savedStep) {
        const parsedStep = parseInt(savedStep, 10)
        if (parsedStep >= 1 && parsedStep <= 5) {
          setCurrentStep(parsedStep)
          const visited = new Set<number>()
          for (let i = 1; i <= parsedStep; i++) {
            visited.add(i)
          }
          setVisitedSteps(visited)
        }
      }
    } catch (error) {
      console.error('Error loading onboarding data:', error)
    } finally {
      setIsLoaded(true)
    }
  }, [])
  const { clearPersistence } = useOnboardingPersistence(formData, currentStep, isLoaded)
  const updateFormData = useCallback((field: keyof FormData, value: FormData[keyof FormData]) => {
    setFormData(prev => ({ ...prev, [field]: value }))
    if (getFieldError(field)) {
      clearErrors()
    }
  }, [getFieldError, clearErrors])
  /*
   * Memoized handlers for CountryProvinceSelector - Commented out for future use
   * Re-enable when using the dropdown-based location selector
   *
   * const handleCountryChange = useCallback((countryCode: string) => {
   *   updateFormData("country", countryCode)
   *   // Clear province and city when country changes
   *   updateFormData("province", "")
   *   updateFormData("city", "")
   * }, [updateFormData])
   *
   * const handleProvinceChange = useCallback((provinceCode: string) => {
   *   updateFormData("province", provinceCode)
   *   // Clear city when province changes
   *   updateFormData("city", "")
   * }, [updateFormData])
   *
   * const handleCityChange = useCallback((cityName: string) => {
   *   updateFormData("city", cityName)
   * }, [updateFormData])
   */
  const nextStep = () => {
    const { isValid } = validateStep(currentStep, formData)
    if (isValid && currentStep < steps.length) {
      const nextStepId = currentStep + 1
      setVisitedSteps(prev => new Set([...prev, nextStepId]))
      setCurrentStep(nextStepId)
    }
  }
  const prevStep = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1)
    }
  }
  const goToStep = (stepId: number) => {
    if (stepId >= 1 && stepId <= steps.length) {
      if (stepId <= currentStep || visitedSteps.has(stepId)) {
        setCurrentStep(stepId)
      }
    }
  }
  const router = useRouter()
  const { requiresPlan } = useServices()
  const { mutateAsync: createRestaurant } = useCreateRestaurant()
  const updateOperatingHours = useUpdateOperatingHoursConvex()
  const { mutateAsync: updateUserPreferences } = useUpdateUserPreferences()
  const [isCreatingRestaurant, setIsCreatingRestaurant] = useState(false)
  const [selectedInterval, setSelectedInterval] = useState<'month' | 'year'>('year')
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null)
  const [createdRestaurantId, setCreatedRestaurantId] = useState<Id<"restaurants"> | null>(null)
  const [isCheckoutLoading, setIsCheckoutLoading] = useState(false)
  const { groupedPlans, isLoading: loadingPlans } = usePlansConvex()
  const trialEligibility = useTrialEligibilityConvex(createdRestaurantId || undefined)
  const createCheckout = useCreateCheckoutSessionConvex()
  const createRestaurantAndProceed = async () => {
    const { isValid } = validateStep(5, formData)
    if (!isValid) {
      return
    }
    setIsCreatingRestaurant(true)
    try {
      const restaurantData = {
        name: formData.restaurantName,
        slug: formData.restaurantName.normalize('NFD').toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, ''),
        description: formData.description,
        address: formData.address,
        city: formData.city,
        province: formData.province,
        postal_code: formData.postalCode,
        country: formData.country,
        phone: formData.phone || undefined,
        email: formData.email || undefined,
        website: normalizeUrl(formData.website),
        logo_url: undefined,
        cover_image_url: undefined,
        timezone: "Europe/Madrid",
        currency: "EUR",
        tax_rate: 0,
        service_fee: 0,
      }
      const result = await createRestaurant(restaurantData)
      if (!result) throw new Error(msg('No se pudo crear el restaurante'))
      const restaurantId = result._id
      try {
        await updateOperatingHours.mutateAsync({
          restaurantId,
          hours: formData.operatingHours
        })
      } catch (error) {
        console.error("Failed to save operating hours during onboarding:", error)
        toast.error(t('operatingHoursSaveWarning'))
      }
      try {
        await updateUserPreferences({
          language_preference: locale as 'en' | 'es',
        })
      } catch (error) {
        console.error("Failed to save language preference during onboarding:", error)
      }
      setCreatedRestaurantId(restaurantId)
      setSelectedRestaurant(result as Restaurant)
      if (!requiresPlan) {
        clearPersistence()
        router.replace('/dashboard')
        return
      }
      setVisitedSteps(prev => new Set([...prev, 6]))
      setCurrentStep(6)
      setIsCreatingRestaurant(false)
    } catch (error) {
      console.error("Failed to create restaurant:", error)
      const errorMessage = getErrorMessage(error) || msg('No se pudo crear el restaurante')
      toast.error(errorMessage)
      setIsCreatingRestaurant(false)
    }
  }
  const handlePlanCheckout = async () => {
    if (!createdRestaurantId || !selectedPlanId) {
      toast.error(t('selectPlanFirst'))
      return
    }
    setIsCheckoutLoading(true)
    try {
      const result = await createCheckout.mutateAsync({
        restaurantId: createdRestaurantId,
        priceId: selectedPlanId,
        successUrl: `${window.location.origin}/subscription-required`,
        cancelUrl: `${window.location.origin}/onboarding`,
        withTrial: trialEligibility?.isEligible || false,
        locale: locale as 'en' | 'es',
      })
      clearPersistence()
      if (result.url) {
        window.location.href = result.url
      }
    } catch (error) {
      console.error("Failed to create checkout session:", error)
      toast.error(msg("No se pudo iniciar el pago. Inténtalo de nuevo."))
      setIsCheckoutLoading(false)
    }
  }
  const translateFeature = (feature: string): string => translatePlanFeature(feature, t)
  const steps = useMemo(() => getOnboardingSteps(t, requiresPlan), [t, requiresPlan])
  const renderStepContent = () => {
    switch (currentStep) {
      case 1:
        return (
          <div className="space-y-6">
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="restaurant-name">{t('restaurantName')}</Label>
                <p className="text-sm text-gray-600 dark:text-muted-foreground">{t('restaurantNameDescription')}</p>
                <Input 
                  id="restaurant-name"
                  value={formData.restaurantName}
                  onChange={(e) => updateFormData("restaurantName", e.target.value)}
                  placeholder={t('restaurantNamePlaceholder')}
                  className={getFieldError("restaurantName") ? "border-[#F74557]" : ""}
                />
                {getFieldError("restaurantName") && (
                  <div className="flex items-center gap-2 text-sm text-[#F74557]">
                    <AlertCircle className="h-4 w-4" />
                    {getFieldError("restaurantName")}
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="restaurant-description">{t('restaurantDescription')}</Label>
                <p className="text-sm text-gray-600 dark:text-muted-foreground">{t('restaurantDescriptionText')}</p>
                <Input  
                  id="restaurant-description"
                  value={formData.description}
                  onChange={(e) => updateFormData("description", e.target.value)}
                  placeholder={t('restaurantDescriptionPlaceholder')}
                  className={getFieldError("description") ? "border-red-500" : ""}
                />
                {getFieldError("description") && (
                  <div className="flex items-center gap-2 text-sm text-[#F74557]">
                    <AlertCircle className="h-4 w-4" />
                    {getFieldError("description")}
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="restaurant-phone">{t('phone')}</Label>
                <PhoneInput
                  value={formData.phone}
                  onChange={(value) => updateFormData("phone", value)}
                  placeholder="912 345 678"
                  error={!!getFieldError("phone")}
                  defaultCountry="ES"
                />
                {getFieldError("phone") && (
                  <div className="flex items-center gap-2 text-sm text-[#F74557]">
                    <AlertCircle className="h-4 w-4" />
                    {getFieldError("phone")}
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="restaurant-email">{t('email')}</Label>
                <p className="text-sm text-gray-600 dark:text-muted-foreground">{t('emailDescription')}</p>
                <Input 
                  id="restaurant-email"
                  type="email"
                  value={formData.email}
                  onChange={(e) => updateFormData("email", e.target.value)}
                  placeholder={t('emailPlaceholder')}
                  className={getFieldError("email") ? "border-red-500" : ""}
                />
                {getFieldError("email") && (
                  <div className="flex items-center gap-2 text-sm text-[#F74557]">
                    <AlertCircle className="h-4 w-4" />
                    {getFieldError("email")}
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="restaurant-website">{t('website')}</Label>
                <p className="text-sm text-gray-600 dark:text-muted-foreground">{t('websiteDescription')}</p>
                <Input 
                  id="restaurant-website"
                  value={formData.website}
                  onChange={(e) => updateFormData("website", e.target.value)}
                  onBlur={(e) => {
                    const value = e.target.value.trim();
                    if (value && !value.match(/^https?:\/\//)) {
                      updateFormData("website", `https://${value}`);
                    }
                  }}
                  placeholder={t('websitePlaceholder')}
                  className={getFieldError("website") ? "border-[#F74557]" : ""}
                />
                {getFieldError("website") && (
                  <div className="flex items-center gap-2 text-sm text-[#F74557]">
                    <AlertCircle className="h-4 w-4" />
                    {getFieldError("website")}
                  </div>
                )}
              </div>
            </div>
          </div>
        )
      case 2:
        return (
          <div className="space-y-6">
            <div className="space-y-4">
              {/*
               * CountryProvinceSelector - Commented out for future use
               * Re-enable when ready to implement full location selection with dropdowns
               *
               * <CountryProvinceSelector
               *   selectedCountry={formData.country}
               *   selectedProvince={formData.province}
               *   selectedCity={formData.city}
               *   onCountryChange={handleCountryChange}
               *   onProvinceChange={handleProvinceChange}
               *   onCityChange={handleCityChange}
               *   countryError={getFieldError("country")}
               *   provinceError={getFieldError("province")}
               *   cityError={getFieldError("city")}
               * />
               */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="restaurant-country">{t('country')}</Label>
                  <Input
                    id="restaurant-country"
                    value={formData.country}
                    onChange={(e) => updateFormData("country", e.target.value)}
                    placeholder={t('countryPlaceholder')}
                    className={getFieldError("country") ? "border-red-500" : ""}
                  />
                  {getFieldError("country") && (
                    <div className="flex items-center gap-2 text-sm text-[#F74557]">
                      <AlertCircle className="h-4 w-4" />
                      {getFieldError("country")}
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="restaurant-province">{t('province')}</Label>
                  <Input
                    id="restaurant-province"
                    value={formData.province}
                    onChange={(e) => updateFormData("province", e.target.value)}
                    placeholder={t('provincePlaceholder')}
                    className={getFieldError("province") ? "border-red-500" : ""}
                  />
                  {getFieldError("province") && (
                    <div className="flex items-center gap-2 text-sm text-[#F74557]">
                      <AlertCircle className="h-4 w-4" />
                      {getFieldError("province")}
                    </div>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="restaurant-city">{t('city')}</Label>
                <Input
                  id="restaurant-city"
                  value={formData.city}
                  onChange={(e) => updateFormData("city", e.target.value)}
                  placeholder={t('cityPlaceholder')}
                  className={getFieldError("city") ? "border-red-500" : ""}
                />
                {getFieldError("city") && (
                  <div className="flex items-center gap-2 text-sm text-[#F74557]">
                    <AlertCircle className="h-4 w-4" />
                    {getFieldError("city")}
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="restaurant-address">{t('address')}</Label>
                  <Input
                    id="restaurant-address"
                    value={formData.address}
                    onChange={(e) => updateFormData("address", e.target.value)}
                    placeholder={t('addressPlaceholder')}
                    className={getFieldError("address") ? "border-red-500" : ""}
                  />
                  {getFieldError("address") && (
                    <div className="flex items-center gap-2 text-sm text-[#F74557]">
                      <AlertCircle className="h-4 w-4" />
                      {getFieldError("address")}
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="restaurant-postal">{t('postalCode')}</Label>
                  <Input
                    id="restaurant-postal"
                    value={formData.postalCode}
                    onChange={(e) => updateFormData("postalCode", e.target.value)}
                    placeholder={t('postalCodePlaceholder')}
                    className={getFieldError("postalCode") ? "border-red-500" : ""}
                  />
                  {getFieldError("postalCode") && (
                    <div className="flex items-center gap-2 text-sm text-red-500">
                      <AlertCircle className="h-4 w-4" />
                      {getFieldError("postalCode")}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )
      case 3:
        return (
          <div className="space-y-6">
            <OnboardingOperatingHours
              hours={formData.operatingHours}
              onChange={(hours) => updateFormData("operatingHours", hours)}
              error={getFieldError("operatingHours")}
            />
          </div>
        )
      case 4:
        return (
          <div className="space-y-6">
            <div className="space-y-4">
              <div className="text-center space-y-3">
                <ChefHat className="h-14 w-14 mx-auto text-transparent bg-clip-text bg-gradient-to-br from-[#FF944D] to-[#F74557]" />
                <p className="text-gray-600 dark:text-muted-foreground text-base">{t('addStaffLater')}</p>
              </div>
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 border border-gray-200 dark:border-[var(--color-border)] rounded-lg bg-white dark:bg-[var(--color-card)]">
                  <div className="flex items-center gap-3">
                    <Users className="h-5 w-5 text-gray-700 dark:text-foreground" />
                    <div>
                      <div className="font-medium text-gray-900 dark:text-foreground">{t('owner')}</div>
                      <div className="text-sm text-gray-500 dark:text-muted-foreground">{t('ownerDescription')}</div>
                    </div>
                  </div>
                  <Badge className="bg-[#FF944D]/10 dark:bg-[#FF944D]/20 text-[#FF944D] dark:text-[#FF944D] border-[#FF944D]/20 dark:border-[#FF944D]/30 font-semibold">{t('automatic')}</Badge>
                </div>
                <div className="text-center">
                  <Button 
                    variant="outline" 
                    size="lg"
                    className="w-full border-gray-200 dark:border-[var(--color-border)] hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] hover:border-gray-300 dark:hover:border-[var(--color-border)] font-medium transition-all"
                    style={{ fontFamily: 'var(--font-satoshi)' }}
                  >
                    <Users className="mr-2 h-4 w-4" />
                    {t('addMoreStaff')}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )
      case 5:
        const openDaysCount = formData.operatingHours.filter(h => !h.is_closed).length
        const getHoursSummary = () => {
          if (openDaysCount === 0) return t('notConfigured')
          const openDays = formData.operatingHours.filter(h => !h.is_closed)
          if (openDays.length === 0) return t('notConfigured')
          const firstOpenDay = openDays[0]
          if (firstOpenDay.is_24_hours) return t('24hours')
          const scheduleMap = new Map<string, number[]>()
          formData.operatingHours.forEach((h, idx) => {
            if (!h.is_closed && !h.is_24_hours) {
              const key = `${h.open_time}-${h.close_time}`
              if (!scheduleMap.has(key)) {
                scheduleMap.set(key, [])
              }
              scheduleMap.get(key)!.push(idx)
            }
          })
          if (scheduleMap.size === 1) {
            const [timeKey] = scheduleMap.keys()
            const [open, close] = timeKey.split('-')
            return `${openDaysCount} ${openDaysCount === 1 ? t('day') : t('days')} • ${open} - ${close}`
          }
          return `${openDaysCount} ${openDaysCount === 1 ? t('day') : t('days')}`
        }
        return (
          <div className="space-y-6">
            <div className="space-y-4">
              <div className="space-y-4">
                <div className="flex items-start gap-3 pb-4 border-b border-gray-100 dark:border-[var(--color-border)]">
                  <Building2 className="h-5 w-5 text-gray-400 dark:text-muted-foreground mt-0.5 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-gray-500 dark:text-muted-foreground mb-1">{t('restaurant')}</div>
                    <div className="font-semibold text-gray-900 dark:text-foreground" style={{ fontFamily: 'var(--font-satoshi)' }}>
                      {formData.restaurantName}
                    </div>
                  </div>
                </div>
                {formData.description && (
                  <div className="flex items-start gap-3 pb-4 border-b border-gray-100">
                    <FileText className="h-5 w-5 text-gray-400 mt-0.5 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm text-gray-500 dark:text-muted-foreground mb-1">{t('restaurantDescription')}</div>
                      <div className="text-sm text-gray-700 dark:text-foreground leading-relaxed line-clamp-3" style={{ fontFamily: 'var(--font-satoshi)' }}>
                        {formData.description}
                      </div>
                    </div>
                  </div>
                )}
                <div className="flex items-start gap-3 pb-4 border-b border-gray-100">
                  <MapPin className="h-5 w-5 text-gray-400 mt-0.5 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-gray-500 dark:text-muted-foreground mb-1">{t('location')}</div>
                    <div className="text-sm text-gray-900 dark:text-foreground space-y-0.5" style={{ fontFamily: 'var(--font-satoshi)' }}>
                      <div className="font-medium">{formData.address}</div>
                      <div className="text-gray-600 dark:text-muted-foreground">
                        {formData.city}{formData.province ? `, ${formData.province}` : ''}
                        {formData.postalCode ? ` ${formData.postalCode}` : ''}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="flex items-start gap-3 pb-4 border-b border-gray-100">
                  <Mail className="h-5 w-5 text-gray-400 mt-0.5 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-gray-500 dark:text-muted-foreground mb-1">{t('email')}</div>
                    <div className="text-sm font-medium text-gray-900 dark:text-foreground" style={{ fontFamily: 'var(--font-satoshi)' }}>
                      {formData.email}
                    </div>
                    {formData.phone && (
                      <div className="text-sm text-gray-600 dark:text-muted-foreground mt-2 flex items-center gap-2">
                        <Phone className="h-4 w-4" />
                        <span>{formData.phone}</span>
                      </div>
                    )}
                    {formData.website && (
                      <div className="text-sm text-gray-600 dark:text-muted-foreground mt-2 flex items-center gap-2">
                        <Globe className="h-4 w-4" />
                        <a 
                          href={formData.website.startsWith('http') ? formData.website : `https://${formData.website}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-[#FF944D] transition-colors"
                        >
                          {formData.website.replace(/^https?:\/\//, '')}
                        </a>
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Clock className="h-5 w-5 text-gray-400 dark:text-muted-foreground mt-0.5 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-gray-500 dark:text-muted-foreground mb-1">{t('hours')}</div>
                    <div className="text-sm font-medium text-gray-900 dark:text-foreground" style={{ fontFamily: 'var(--font-satoshi)' }}>
                      {getHoursSummary()}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )
      case 6:
        return (
          <div className="space-y-6">
            {loadingPlans ? (
              <div className="space-y-4">
                <Skeleton className="h-12 w-full max-w-md mx-auto" />
                <Skeleton className="h-64 w-full" />
              </div>
            ) : (
              <div className="space-y-6">
                <Tabs value={selectedInterval} onValueChange={(v) => setSelectedInterval(v as 'month' | 'year')} className="w-full">
                  <div className="flex justify-center mb-6">
                    <TabsList className="grid grid-cols-2 w-full max-w-sm">
                      <TabsTrigger value="month">{t('planSelection.monthly')}</TabsTrigger>
                      <TabsTrigger value="year" className="relative">
                        {t('planSelection.yearly')}
                        <Badge variant="secondary" className="ml-2 bg-orange-100 text-orange-700 text-xs hover:bg-orange-100">
                          {t('planSelection.discount')}
                        </Badge>
                      </TabsTrigger>
                    </TabsList>
                  </div>
                  {(!groupedPlans || Object.keys(groupedPlans).length === 0) && (
                    <div className="text-center py-12">
                      <p className="text-gray-500 dark:text-muted-foreground">
                        {t('planSelection.noPlansAvailable')}
                      </p>
                    </div>
                  )}
                  <div className="space-y-4">
                    {groupedPlans && (Object.entries(groupedPlans) as Array<[string, { monthly: Doc<"subscription_plans"> | null; annual: Doc<"subscription_plans"> | null }]>)
                      .sort(([a]) => a === 'Pro' ? -1 : 1) // Pro first
                      .map(([planName, planGroup]) => {
                        const plan = selectedInterval === 'month' ? planGroup.monthly : planGroup.annual
                        if (!plan) return null
                        const monthlyEquivalent = selectedInterval === 'year' && planGroup.monthly
                          ? planGroup.monthly.unit_amount
                          : null
                        const isPro = planName === 'Pro'
                        const isSelected = selectedPlanId === plan.stripe_price_id
                        return (
                          <div
                            key={plan._id}
                            onClick={() => setSelectedPlanId(plan.stripe_price_id)}
                            className={`
                              relative cursor-pointer rounded-xl border-2 p-5 transition-all
                              ${isSelected
                                ? 'border-[#FF944D] bg-gradient-to-br from-orange-50/50 to-pink-50/50 dark:from-orange-900/10 dark:to-pink-900/10 shadow-lg'
                                : isPro
                                  ? 'border-orange-200 dark:border-orange-800 bg-gradient-to-br from-orange-50/30 to-pink-50/30 dark:from-orange-900/5 dark:to-pink-900/5 hover:border-orange-300 dark:hover:border-orange-700'
                                  : 'border-gray-200 dark:border-[var(--color-border)] hover:border-gray-300 dark:hover:border-gray-600 bg-white dark:bg-[var(--color-card)]'
                              }
                            `}
                          >
                            <div className={`
                              absolute top-4 right-4 w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all
                              ${isSelected
                                ? 'border-[#FF944D] bg-gradient-to-r from-[#FF944D] to-[#F74557]'
                                : 'border-gray-300 dark:border-gray-600'
                              }
                            `}>
                              {isSelected && <Check className="w-4 h-4 text-white" />}
                            </div>
                            {isPro && (
                              <Badge className="absolute -top-3 left-4 bg-gradient-to-r from-[#FF944D] to-[#F74557] text-white px-3 py-0.5 text-xs">
                                {t('planSelection.recommended')}
                              </Badge>
                            )}
                            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                              <div className="flex-1">
                                <h3 className="font-bold text-lg text-gray-900 dark:text-foreground" style={{ fontFamily: 'var(--font-satoshi)' }}>
                                  {planName}
                                </h3>
                                <div className="mt-2 flex items-baseline gap-2">
                                  <span className="text-2xl font-bold text-gray-900 dark:text-foreground">
                                    {selectedInterval === 'year'
                                      ? `${(plan.unit_amount / 12 / 100).toFixed(0)}€`
                                      : `${(plan.unit_amount / 100).toFixed(0)}€`
                                    }
                                  </span>
                                  <span className="text-gray-500 dark:text-muted-foreground text-sm">
                                    / {t('planSelection.monthly').toLowerCase()}
                                  </span>
                                  {selectedInterval === 'year' && monthlyEquivalent && (
                                    <span className="text-sm text-gray-400 line-through">
                                      {(monthlyEquivalent / 100).toFixed(0)}€
                                    </span>
                                  )}
                                </div>
                                {selectedInterval === 'year' && (
                                  <p className="text-xs text-gray-500 dark:text-muted-foreground mt-1">
                                    {(plan.unit_amount / 100).toFixed(0)}€ {t('planSelection.billedAnnually')}
                                  </p>
                                )}
                              </div>
                              <div className="flex-1 sm:max-w-xs">
                                <ul className="space-y-1.5 text-sm">
                                  {(plan.features as string[]).slice(0, 4).map((feature: string, index: number) => (
                                    <li key={index} className="flex items-center gap-2">
                                      <Check className="w-3.5 h-3.5 flex-shrink-0 text-green-600 dark:text-green-400" />
                                      <span className="text-gray-700 dark:text-gray-300">{translateFeature(feature)}</span>
                                    </li>
                                  ))}
                                  {(plan.features as string[]).length > 4 && (
                                    <li className="text-xs text-gray-500 dark:text-muted-foreground pl-5">
                                      {t('planSelection.moreFeatures', { count: (plan.features as string[]).length - 4 })}
                                    </li>
                                  )}
                                </ul>
                              </div>
                            </div>
                          </div>
                        )
                      })}
                  </div>
                </Tabs>
                {trialEligibility?.isEligible && (
                  <div className="flex items-center justify-center gap-2 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 px-4 py-3 rounded-xl text-sm">
                    <Info className="h-4 w-4 flex-shrink-0" />
                    <span>{t('planSelection.trialInfo')}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        )
      default:
        return null
    }
  }
  if (isLoadingUser) {
    return <OnboardingLoadingScreen message={t('checkingAccount')} />
  }
  if (isUserNotFoundError) {
    return (
      <OnboardingMissingUserScreen
        onSignOut={handleSignOut}
        title={t('accountSetupIncomplete')}
        description={t('accountSetupIncompleteDescription')}
        buttonLabel={t('signOutAndTryAgain')}
      />
    )
  }
  return (
    <div className="min-h-screen bg-white dark:bg-[var(--color-background)]">
      <div className="bg-white dark:bg-[var(--color-background)] border-b border-gray-100 dark:border-[var(--color-border)]">
        <div className="max-w-5xl mx-auto px-4 py-6">
          <div className="flex items-center justify-between">
            <TasteoBranding />
            <div className="flex items-center gap-4">
              <div className="text-sm font-medium text-gray-600 dark:text-muted-foreground" style={{ fontFamily: 'var(--font-satoshi)' }}>
                {t('stepProgress', { current: currentStep, total: steps.length })}
              </div>
              <LanguageSwitcher variant="dark" reloadOnChange={false} />
              <Button
                variant="ghost"
                size="sm"
                onClick={handleSignOut}
                className="text-gray-600 dark:text-muted-foreground hover:text-gray-900 dark:hover:text-foreground hover:bg-gray-100 dark:hover:bg-[var(--color-muted)]"
              >
                <LogOut className="h-4 w-4 mr-2" />
                {t('backToSignIn')}
              </Button>
            </div>
          </div>
        </div>
      </div>
      <div className="bg-white dark:bg-[var(--color-background)] border-b border-gray-100 dark:border-[var(--color-border)]">
        <div className="max-w-5xl mx-auto px-4 py-3">
          <div className="w-full bg-gray-100 dark:bg-[var(--color-muted)] rounded-full h-2 overflow-hidden">
            <div 
              className="bg-gradient-to-r from-[#FF944D] to-[#F74557] h-2 rounded-full transition-all duration-500 ease-out shadow-sm"
              style={{ width: `${(currentStep / steps.length) * 100}%` }}
            />
          </div>
        </div>
      </div>
      <div className="max-w-5xl mx-auto px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-1">
            <Card className="border-gray-100 dark:border-[var(--color-border)] shadow-sm bg-white dark:bg-[var(--color-card)]">
              <CardHeader>
                <CardTitle className="text-xl font-bold text-gray-900 dark:text-foreground" style={{ fontFamily: 'var(--font-satoshi)' }}>{t('configuration')}</CardTitle>
                <CardDescription className="text-gray-600 dark:text-muted-foreground">{t('configureStepByStep')}</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {steps.map((step) => {
                    const isActive = currentStep === step.id
                    const isCompleted = currentStep > step.id
                    const isVisited = visitedSteps.has(step.id)
                    const isClickable = step.id <= currentStep || isVisited
                    return (
                      <div
                        key={step.id}
                        onClick={() => isClickable && goToStep(step.id)}
                        className={`flex items-start gap-3 p-4 rounded-xl transition-all duration-200 ${
                          isActive ? "bg-gradient-to-br from-[#FF944D] to-[#F74557] text-white shadow-lg" : 
                          isCompleted ? "bg-green-50 dark:bg-green-900/20 text-green-800 dark:text-green-200 border border-green-100 dark:border-green-800 hover:bg-green-100 dark:hover:bg-green-900/30 cursor-pointer" : 
                          isVisited && step.id > currentStep ? "bg-blue-50 dark:bg-blue-900/20 text-blue-800 dark:text-blue-200 border border-blue-100 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/30 cursor-pointer" :
                          isClickable ? "hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] border border-transparent cursor-pointer" :
                          "opacity-50 cursor-not-allowed"
                        }`}
                      >
                        <div className={`flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center font-bold ${
                          isActive ? "bg-white/20 text-white" :
                          isCompleted ? "bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-300" :
                          "bg-gray-100 dark:bg-[var(--color-muted)] text-gray-600 dark:text-muted-foreground"
                        }`}>
                          {isCompleted ? (
                            <CheckCircle className="h-5 w-5" />
                          ) : (
                            <span className="text-sm font-bold">{step.id}</span>
                          )}
                        </div>
                        <div className="flex-1">
                          <div className={`font-bold text-sm ${isActive ? "text-white" : "text-gray-900 dark:text-foreground"}`} style={{ fontFamily: 'var(--font-satoshi)' }}>{step.title}</div>
                          <div className={`text-xs mt-1 ${
                            isActive ? "text-white/90" : "text-gray-500 dark:text-muted-foreground"
                          }`}>
                            {step.description}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </CardContent>
            </Card>
          </div>
          <div className="lg:col-span-2">
            <Card className="border-gray-100 dark:border-[var(--color-border)] shadow-sm bg-white dark:bg-[var(--color-card)]">
              <CardHeader className="pb-6">
                <CardTitle className="flex items-center justify-center gap-3 text-3xl font-black text-gray-900 dark:text-foreground text-center" style={{ fontFamily: 'var(--font-satoshi)' }}>
                  {(() => {
                    const Icon = steps[currentStep - 1].icon;
                    return <Icon className="h-7 w-7 text-transparent bg-clip-text bg-gradient-to-br from-[#FF944D] to-[#F74557]" />;
                  })()}
                  {steps[currentStep - 1].title}
                </CardTitle>
                <CardDescription className="text-base text-gray-600 dark:text-muted-foreground mt-2 text-center">
                  {steps[currentStep - 1].description}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {renderStepContent()}
              </CardContent>
            </Card>
            <div className="flex items-center justify-between mt-8 gap-4">
              <Button
                variant="outline"
                onClick={prevStep}
                disabled={currentStep === 1 || (currentStep === 6 && isCheckoutLoading)}
                size="lg"
                className="flex items-center gap-2 border-gray-200 dark:border-[var(--color-border)] hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] hover:border-gray-300 dark:hover:border-[var(--color-border)] font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ fontFamily: 'var(--font-satoshi)' }}
              >
                <ArrowLeft className="h-4 w-4" />
                {t('previous')}
              </Button>
              {currentStep === 5 ? (
                <Button
                  onClick={createRestaurantAndProceed}
                  disabled={isCreatingRestaurant}
                  size="lg"
                  className="flex items-center gap-2 bg-gradient-to-r from-[#FF944D] to-[#F74557] hover:from-[#FF8533] hover:to-[#E6314D] text-white border-0 shadow-lg hover:shadow-xl hover:-translate-y-0.5 transition-all duration-200 font-semibold"
                  style={{ fontFamily: 'var(--font-satoshi)' }}
                >
                  {isCreatingRestaurant ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {t('creatingRestaurant')}
                    </>
                  ) : (
                    <>
                      {t('next')}
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>
              ) : currentStep === 6 ? (
                <Button
                  onClick={handlePlanCheckout}
                  disabled={isCheckoutLoading || !selectedPlanId}
                  size="lg"
                  className="flex items-center gap-2 bg-gradient-to-r from-[#FF944D] to-[#F74557] hover:from-[#FF8533] hover:to-[#E6314D] text-white border-0 shadow-lg hover:shadow-xl hover:-translate-y-0.5 transition-all duration-200 font-semibold disabled:opacity-50"
                  style={{ fontFamily: 'var(--font-satoshi)' }}
                >
                  {isCheckoutLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {t('planSelection.processing')}
                    </>
                  ) : (
                    <>
                      {trialEligibility?.isEligible ? t('planSelection.startTrial') : t('planSelection.startNow')}
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>
              ) : (
                <Button
                  onClick={nextStep}
                  size="lg"
                  className="flex items-center gap-2 bg-gradient-to-r from-[#FF944D] to-[#F74557] hover:from-[#FF8533] hover:to-[#E6314D] text-white border-0 shadow-lg hover:shadow-xl hover:-translate-y-0.5 transition-all duration-200 font-semibold"
                  style={{ fontFamily: 'var(--font-satoshi)' }}
                >
                  {t('next')}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

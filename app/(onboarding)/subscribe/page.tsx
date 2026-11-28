"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useUser, useClerk } from "@clerk/nextjs"
import { LogOut, Loader2, Check, Info } from "lucide-react"
import { TasteoBranding } from "@/components/ui/tasteo-branding"
import { TasteoLoadingScreen } from "@/components/restaurant/tasteo-loading-screen"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Skeleton } from "@/components/ui/skeleton"
import { LanguageSwitcher } from "@/components/ui/language-switcher"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { clearAllUserData } from "@/lib/utils/clear-user-data"
import { Doc } from "@/convex/_generated/dataModel"
import {
  useCurrentSubscriptionConvex,
  usePlansConvex,
  useTrialEligibilityConvex,
  useCreateCheckoutSessionConvex,
} from "@/lib/hooks/use-subscriptions"
import { useTranslations, useLocale as useNextIntlLocale } from "next-intl"
import { toast } from "sonner"

export default function SubscribePage() {
  const router = useRouter()
  const { isLoaded, isSignedIn } = useUser()
  const clerk = useClerk()
  const nextIntlLocale = useNextIntlLocale()
  const { selectedRestaurant } = useRestaurantStore()

  const [isLoading, setIsLoading] = useState(false)
  const [selectedInterval, setSelectedInterval] = useState<'month' | 'year'>('year')

  // Translations
  const t = useTranslations("subscription")
  const tBilling = useTranslations("settings.billing")

  // Check current subscription status
  const { hasAccess, isLoading: subscriptionLoading } = useCurrentSubscriptionConvex(selectedRestaurant?._id)

  // Fetch available plans
  const { groupedPlans, isLoading: loadingPlans } = usePlansConvex()

  // Check trial eligibility
  const trialEligibility = useTrialEligibilityConvex(selectedRestaurant?._id)

  // Create checkout session mutation
  const createCheckout = useCreateCheckoutSessionConvex()

  // Redirect to sign-in if not authenticated
  useEffect(() => {
    if (!isLoaded) return
    if (!isSignedIn) {
      router.replace("/sign-in")
      return
    }
  }, [isLoaded, isSignedIn, router])

  // Redirect to onboarding if no restaurant selected
  useEffect(() => {
    if (isLoaded && isSignedIn && !selectedRestaurant) {
      router.replace("/user-onboarding")
    }
  }, [isLoaded, isSignedIn, selectedRestaurant, router])

  // If subscription becomes active, redirect to dashboard
  useEffect(() => {
    if (!subscriptionLoading && hasAccess) {
      router.replace('/dashboard')
    }
  }, [hasAccess, subscriptionLoading, router])

  // Handle sign out
  const handleSignOut = async () => {
    try {
      clearAllUserData()
      await clerk.signOut({
        redirectUrl: '/sign-in',
      })
    } catch (error) {
      console.error('Error during sign out:', error)
      try {
        clearAllUserData()
      } catch (e) {
        console.error('Failed to clear user data on error:', e)
      }
      window.location.href = '/sign-in'
    }
  }

  // Handle plan selection
  const handleSubscribe = async (priceId: string) => {
    if (!selectedRestaurant?._id) return

    setIsLoading(true)
    try {
      const result = await createCheckout.mutateAsync({
        restaurantId: selectedRestaurant._id,
        priceId,
        successUrl: `${window.location.origin}/subscription-required`,
        cancelUrl: `${window.location.origin}/subscribe`,
        withTrial: trialEligibility?.isEligible || false,
        locale: nextIntlLocale as 'en' | 'es',
      })

      if (result.url) {
        window.location.href = result.url
      }
    } catch {
      toast.error(tBilling('error.checkout'))
    } finally {
      setIsLoading(false)
    }
  }

  // Format price for display
  const formatPrice = (amount: number, currency: string, interval: string) => {
    const price = amount / 100
    const currencySymbol = currency === 'EUR' ? '€' : '$'
    const intervalText = interval === 'month' ? tBilling('plans.monthly').toLowerCase() : tBilling('plans.yearly').toLowerCase()
    if (currency === 'EUR') {
      return `${price}${currencySymbol}/${intervalText}`
    }
    return `${currencySymbol}${price}/${intervalText}`
  }

  // Translate feature strings
  const translateFeature = (feature: string): string => {
    const featureMap: Record<string, string> = {
      // Pro plan features (Spanish)
      '2.0% + 0.25€ fijo por transacción': tBilling('features.transactionFee'),
      'Productos ilimitados': tBilling('features.unlimitedProducts'),
      'Analytics avanzados': tBilling('features.advancedAnalytics'),
      'Reportes personalizados': tBilling('features.customReports'),
      'Gestión de mesas': tBilling('features.tableManagement'),
      'Gestión de personal': tBilling('features.staffManagement'),
      'Integraciones ilimitadas': tBilling('features.unlimitedIntegrations'),
      'Soporte prioritario 24/7': tBilling('features.prioritySupport'),
      // Basic plan features (Spanish)
      '2.6% + 0.30€ fijo por transacción': tBilling('features.transactionFeeBasic'),
      'Menú digital ilimitado': tBilling('features.unlimitedDigitalMenu'),
      'Hasta 50 productos por menú': tBilling('features.upTo50Products'),
      'Códigos QR personalizados': tBilling('features.customQRCodes'),
      'Gestión de pedidos básica': tBilling('features.basicOrderManagement'),
      'Panel de control básico': tBilling('features.basicDashboard'),
      'Soporte por email': tBilling('features.emailSupport'),
      // English fallbacks
      '2.0% + €0.25 fixed per transaction': tBilling('features.transactionFee'),
      'Unlimited products': tBilling('features.unlimitedProducts'),
      'Advanced analytics': tBilling('features.advancedAnalytics'),
      'Custom reports': tBilling('features.customReports'),
      'Table management': tBilling('features.tableManagement'),
      'Staff management': tBilling('features.staffManagement'),
      'Unlimited integrations': tBilling('features.unlimitedIntegrations'),
      '24/7 priority support': tBilling('features.prioritySupport'),
      '2.6% + €0.30 fixed per transaction': tBilling('features.transactionFeeBasic'),
      'Unlimited digital menu': tBilling('features.unlimitedDigitalMenu'),
      'Up to 50 products per menu': tBilling('features.upTo50Products'),
      'Custom QR codes': tBilling('features.customQRCodes'),
      'Basic order management': tBilling('features.basicOrderManagement'),
      'Basic dashboard': tBilling('features.basicDashboard'),
      'Email support': tBilling('features.emailSupport'),
    }
    return featureMap[feature] || feature
  }

  // Loading state
  if (!isLoaded || subscriptionLoading) {
    return <TasteoLoadingScreen isLoading={true} />
  }

  // Plans loading state
  const isPlansLoading = loadingPlans

  return (
    <div className="min-h-screen bg-white">
      {/* Header */}
      <div className="bg-white border-b border-gray-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6">
          <div className="flex items-center justify-between">
            <TasteoBranding />
            <div className="flex items-center gap-2 sm:gap-4">
              <LanguageSwitcher variant="dark" reloadOnChange={false} />
              <Button
                variant="ghost"
                size="sm"
                onClick={handleSignOut}
                className="text-gray-600 hover:text-gray-900 hover:bg-gray-100 px-2 sm:px-3"
              >
                <LogOut className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">{t("signOut")}</span>
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="px-4 sm:px-8 py-12">
        <div className="max-w-7xl mx-auto">
          {/* Header */}
          <div className="text-center mb-10">
            <h1
              className="text-4xl md:text-5xl font-black text-gray-900 leading-tight mb-4"
              style={{ fontFamily: 'var(--font-satoshi)' }}
            >
              {t("subscribe.title")}
            </h1>
            <p className="text-lg md:text-xl text-gray-600 leading-relaxed max-w-2xl mx-auto">
              {t("subscribe.description")}
            </p>
          </div>

          {/* Plans */}
          {isPlansLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-12 w-full max-w-md mx-auto" />
              <Skeleton className="h-64 w-full" />
            </div>
          ) : (
            <div className="space-y-8">
              <Tabs value={selectedInterval} onValueChange={(v) => setSelectedInterval(v as 'month' | 'year')} className="w-full">
                <div className="flex justify-center mb-8">
                  <TabsList className="grid grid-cols-2 w-full max-w-md">
                    <TabsTrigger value="month">{tBilling('plans.monthly')}</TabsTrigger>
                    <TabsTrigger value="year" className="relative">
                      {tBilling('plans.yearly')}
                      <Badge variant="secondary" className="ml-2 bg-orange-100 text-orange-700 text-xs hover:bg-orange-100">
                        {tBilling('plans.discount')}
                      </Badge>
                    </TabsTrigger>
                  </TabsList>
                </div>

                {/* Empty state when no plans are available */}
                {(!groupedPlans || Object.keys(groupedPlans).length === 0) && (
                  <div className="text-center py-12">
                    <p className="text-gray-500">
                      {tBilling('plans.noPlansAvailable')}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 lg:gap-0">
                    {groupedPlans && (Object.entries(groupedPlans) as Array<[string, { monthly: Doc<"subscription_plans"> | null; annual: Doc<"subscription_plans"> | null }]>).sort(([a]) => a === 'Basic' ? -1 : 1).map(([planName, planGroup]) => {
                      const plan = selectedInterval === 'month' ? planGroup.monthly : planGroup.annual
                      if (!plan) return null

                      const monthlyEquivalent = selectedInterval === 'year' && planGroup.monthly
                        ? planGroup.monthly.unit_amount
                        : null

                      const isPro = planName === 'Pro'

                      return (
                        <Card
                          key={plan._id}
                          className={`
                            ${isPro
                              ? 'bg-gradient-to-br from-orange-50 to-pink-50 border-orange-200 lg:col-span-3 shadow-xl z-10'
                              : 'bg-white border-gray-200 lg:col-span-2 lg:my-8 lg:rounded-r-none lg:border-r-0 z-0'
                            }
                            relative
                          `}
                        >
                          {isPro && (
                            <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
                              <Badge className="bg-gradient-to-r from-brand-orange to-brand-pink text-white px-4 py-1 shadow-lg">
                                {tBilling('plans.recommended')}
                              </Badge>
                            </div>
                          )}

                          {isPro ? (
                            // Pro Plan - Two Column Layout
                            <div className="flex flex-col md:flex-row gap-6 p-6 lg:p-10">
                              {/* Left Side - Summary */}
                              <div className="flex flex-col justify-between space-y-8 md:w-1/2">
                                <div className="space-y-4">
                                  <div>
                                    <h3 className="font-medium text-gray-900">{planName}</h3>
                                    <div className="my-3">
                                      <div className="flex items-center gap-3">
                                        <span className="text-2xl font-semibold text-gray-900">
                                          {selectedInterval === 'year'
                                            ? `${(plan.unit_amount / 12 / 100).toFixed(0)}€ ${tBilling('plans.perMonth')}`
                                            : `${formatPrice(plan.unit_amount, plan.currency, plan.interval).split('/')[0]} ${tBilling('plans.perMonth')}`
                                          }
                                        </span>
                                        {selectedInterval === 'year' && monthlyEquivalent && (
                                          <span className="text-base text-gray-400 line-through">
                                            {formatPrice(monthlyEquivalent * 12, plan.currency, plan.interval).split('/')[0]}
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-xs text-gray-500 mt-1 min-h-[16px]">
                                        {selectedInterval === 'year'
                                          ? `${formatPrice(plan.unit_amount, plan.currency, plan.interval).split('/')[0]} ${tBilling('plans.billedAnnually')}`
                                          : '\u00A0'
                                        }
                                      </p>
                                    </div>
                                    <p className="text-gray-600 text-sm">{tBilling('plans.perRestaurant')}</p>
                                  </div>

                                  <div className="space-y-2">
                                    <Button
                                      className="w-full h-11 bg-gradient-to-r from-brand-orange to-brand-pink hover:opacity-90 text-white font-medium"
                                      disabled={isLoading}
                                      onClick={() => handleSubscribe(plan.stripe_price_id)}
                                    >
                                      {isLoading ? (
                                        <>
                                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                          {tBilling('plans.processing')}
                                        </>
                                      ) : trialEligibility?.isEligible ? (
                                        tBilling('plans.trialEligible')
                                      ) : (
                                        tBilling('plans.startNow')
                                      )}
                                    </Button>
                                    {trialEligibility?.isEligible && (
                                      <p className="text-xs text-gray-600 text-center">
                                        {tBilling('plans.noCommitment')}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Right Side - Features */}
                              <div className="md:w-1/2">
                                <div className="text-sm font-medium text-gray-700 mb-4">{tBilling('plans.proIncludes')}</div>
                                <ul className="space-y-3 text-sm">
                                  {(plan.features as string[]).map((feature: string, index: number) => (
                                    <li key={index} className="flex items-center gap-2">
                                      <Check className="w-3 h-3 flex-shrink-0 text-green-600" />
                                      <span className="text-gray-700">{translateFeature(feature)}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            </div>
                          ) : (
                            // Basic Plan - Simple Layout
                            <div className="flex flex-col justify-between space-y-8 p-6 lg:p-10">
                              <div className="space-y-4">
                                <div>
                                  <h3 className="font-medium text-gray-900">{planName}</h3>
                                  <div className="my-3">
                                    <div className="flex items-center gap-3">
                                      <span className="text-2xl font-semibold text-gray-900">
                                        {selectedInterval === 'year'
                                          ? `${(plan.unit_amount / 12 / 100).toFixed(0)}€ ${tBilling('plans.perMonth')}`
                                          : `${formatPrice(plan.unit_amount, plan.currency, plan.interval).split('/')[0]} ${tBilling('plans.perMonth')}`
                                        }
                                      </span>
                                      {selectedInterval === 'year' && monthlyEquivalent && (
                                        <span className="text-base text-gray-400 line-through">
                                          {formatPrice(monthlyEquivalent * 12, plan.currency, plan.interval).split('/')[0]}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-xs text-gray-500 mt-1 min-h-[16px]">
                                      {selectedInterval === 'year'
                                        ? `${formatPrice(plan.unit_amount, plan.currency, plan.interval).split('/')[0]} ${tBilling('plans.billedAnnually')}`
                                        : '\u00A0'
                                      }
                                    </p>
                                  </div>
                                  <p className="text-gray-600 text-sm">{tBilling('plans.perRestaurant')}</p>
                                </div>

                                <div className="space-y-2">
                                  <Button
                                    variant="outline"
                                    className="w-full h-11 border-gray-300 text-gray-900 hover:bg-gray-50 font-medium"
                                    disabled={isLoading}
                                    onClick={() => handleSubscribe(plan.stripe_price_id)}
                                  >
                                    {isLoading ? (
                                      <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        {tBilling('plans.processing')}
                                      </>
                                    ) : trialEligibility?.isEligible ? (
                                      tBilling('plans.trialEligible')
                                    ) : (
                                      tBilling('plans.startNow')
                                    )}
                                  </Button>
                                  {trialEligibility?.isEligible && (
                                    <p className="text-xs text-gray-600 text-center">
                                      {tBilling('plans.noCommitment')}
                                    </p>
                                  )}
                                </div>

                                <hr className="border-dashed border-gray-300" />

                                <ul className="space-y-3 text-sm">
                                  {(plan.features as string[]).map((feature: string, index: number) => (
                                    <li key={index} className="flex items-center gap-2">
                                      <Check className="w-3 h-3 flex-shrink-0 text-green-600" />
                                      <span className="text-gray-700">{translateFeature(feature)}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            </div>
                          )}
                        </Card>
                      )
                    })}
                  </div>
                </Tabs>
              </div>
          )}

          {/* Trial info */}
          {trialEligibility?.isEligible && (
            <div className="mt-8 text-center">
              <div className="inline-flex items-center gap-2 bg-blue-50 text-blue-700 px-4 py-2 rounded-full text-sm">
                <Info className="h-4 w-4" />
                {t("subscribe.trialInfo")}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

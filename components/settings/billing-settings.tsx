"use client"

import { msg } from "@/lib/i18n/msg"
import { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import { Receipt, Check, Loader2, ExternalLink, FileText, Info, AlertTriangle, Package, Users, Grid3X3, BookOpen } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import {
  useCurrentSubscriptionConvex,
  usePlansConvex,
  useTrialEligibilityConvex,
  useCreateCheckoutSessionConvex,
  useCreatePortalSessionConvex,
  useSyncPlansFromStripeConvex,
  useCheckDowngradeEligibility,
} from "@/lib/hooks/use-subscriptions"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "sonner"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { dateLocale } from "@/lib/utils/date-fns-locale"
import { getDisplayPlanName } from "@/lib/utils/subscription-utils"
import { useLocale, useTranslations } from "next-intl"

export function BillingSettings() {
  const locale = useLocale()
  const t = useTranslations('settings.billing')
  const { selectedRestaurant } = useRestaurantStore()
  const [isLoading, setIsLoading] = useState(false)
  const [selectedInterval, setSelectedInterval] = useState<'month' | 'year'>('year')

  // Fetch current subscription (Convex - reactive)
  const { subscription, isLoading: loadingSubscription } =
    useCurrentSubscriptionConvex(selectedRestaurant?._id)

  // Fetch available plans (Convex - reactive)
  const { plans, groupedPlans, isLoading: loadingPlans } = usePlansConvex()
  const plansData = { plans, groupedPlans }

  // Check trial eligibility (Convex - reactive)
  const trialEligibility = useTrialEligibilityConvex(selectedRestaurant?._id)

  // Mutations (Convex actions)
  const createCheckout = useCreateCheckoutSessionConvex()
  const createPortal = useCreatePortalSessionConvex()
  const syncPlans = useSyncPlansFromStripeConvex()
  const [isSyncing, setIsSyncing] = useState(false)

  // Downgrade validation state
  const [downgradeDialogOpen, setDowngradeDialogOpen] = useState(false)
  const [pendingDowngradePriceId, setPendingDowngradePriceId] = useState<string | null>(null)

  // Find the target plan ID for downgrade checking
  const targetPlanId = useMemo(() => {
    if (!pendingDowngradePriceId || !plansData?.plans) return undefined
    const targetPlan = plansData.plans.find(p => p.stripe_price_id === pendingDowngradePriceId)
    return targetPlan?._id
  }, [pendingDowngradePriceId, plansData?.plans])

  // Check downgrade eligibility when a downgrade is pending
  const downgradeEligibility = useCheckDowngradeEligibility(
    selectedRestaurant?._id,
    targetPlanId
  )

  // Sync plans from Stripe if none exist
  const handleSyncPlans = async () => {
    setIsSyncing(true)
    try {
      await syncPlans.mutate()
    } finally {
      setIsSyncing(false)
    }
  }

  // Update selected interval to match current subscription when data loads
  useEffect(() => {
    if (subscription?.subscription_plan?.interval) {
      setSelectedInterval(subscription.subscription_plan.interval as 'month' | 'year')
    }
  }, [subscription?.subscription_plan?.interval])

  // Handle successful plan change from portal
  // Note: Convex is reactive, so no manual invalidation needed - data updates automatically
  useEffect(() => {
    // Parse query params from hash (e.g., #subscription?section=plans?changed=true)
    const hashParts = window.location.hash.split('?')
    const urlParams = new URLSearchParams(hashParts[1] || '')

    if (urlParams.get('changed') === 'true') {
      toast.success(msg("¡Plan actualizado correctamente!"))
      // Clean URL
      window.history.replaceState({}, '', '/dashboard/settings#subscription?section=plans')
    }

    if (urlParams.get('success') === 'true') {
      toast.success(msg("¡Suscripción activada correctamente!"))
      // Clean URL
      window.history.replaceState({}, '', '/dashboard/settings#subscription?section=plans')
    }

    if (urlParams.get('canceled') === 'true') {
      toast.info(msg("Proceso de suscripción cancelado"))
      // Clean URL
      window.history.replaceState({}, '', '/dashboard/settings#subscription?section=plans')
    }
  }, [])

  const handleSubscribe = async (priceId: string, skipDowngradeCheck = false) => {
    if (!selectedRestaurant?._id) return

    // Check if this is a downgrade (only if we have an active subscription)
    if (hasActiveSubscription && currentPlan && !skipDowngradeCheck) {
      const targetPlan = plansData?.plans?.find(p => p.stripe_price_id === priceId)
      if (targetPlan && targetPlan.unit_amount < currentPlan.unit_amount) {
        // This is a downgrade - set pending and wait for eligibility check
        setPendingDowngradePriceId(priceId)
        return
      }
    }

    setIsLoading(true)
    try {
      if (hasActiveSubscription) {
        // Existing subscription: Use Stripe Customer Portal for plan change
        // Portal will show preview and handle proration calculations
        const result = await createPortal.mutateAsync({
          restaurantId: selectedRestaurant._id,
          returnUrl: `${window.location.origin}/dashboard/settings#subscription?section=plans?changed=true`,
          targetPriceId: priceId,
        })

        if (result.url) {
          window.location.href = result.url
        }
      } else {
        // No subscription yet: Use Checkout to create new subscription
        // Automatically apply trial if eligible
        await proceedToCheckout(priceId, trialEligibility?.isEligible)
      }
    } catch {
      toast.error(msg("Error al procesar la suscripción. Por favor, inténtalo de nuevo."))
    } finally {
      setIsLoading(false)
    }
  }

  // Effect to handle downgrade eligibility check result
  useEffect(() => {
    if (!pendingDowngradePriceId || downgradeEligibility.isLoading) return

    if (!downgradeEligibility.canDowngrade) {
      // Show dialog with violations
      setDowngradeDialogOpen(true)
    } else {
      // Can downgrade - proceed directly
      handleSubscribe(pendingDowngradePriceId, true)
      setPendingDowngradePriceId(null)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingDowngradePriceId, downgradeEligibility.isLoading, downgradeEligibility.canDowngrade])

  const handleCloseDowngradeDialog = () => {
    setDowngradeDialogOpen(false)
    setPendingDowngradePriceId(null)
  }

  const getResourceIcon = (resource: string) => {
    switch (resource) {
      case 'products': return Package
      case 'staff': return Users
      case 'tables': return Grid3X3
      case 'menus': return BookOpen
      default: return Package
    }
  }

  const getResourceLabel = (resource: string) => {
    return t(`downgrade.resources.${resource}` as const) || resource
  }

  const proceedToCheckout = async (priceId: string, withTrial?: boolean) => {
    if (!selectedRestaurant?._id) return

    setIsLoading(true)
    try {
      const result = await createCheckout.mutateAsync({
        restaurantId: selectedRestaurant._id,
        priceId,
        successUrl: `${window.location.origin}/subscription-required`,
        cancelUrl: `${window.location.origin}/dashboard/settings#subscription?section=plans?canceled=true`,
        withTrial: withTrial || false,
        locale: locale as 'en' | 'es',
      })

      // Redirect to Stripe Checkout
      if (result.url) {
        window.location.href = result.url
      }
    } catch {
      toast.error(msg("Error al procesar la suscripción. Por favor, inténtalo de nuevo."))
    } finally {
      setIsLoading(false)
    }
  }

  const handleManageSubscription = async () => {
    if (!selectedRestaurant?._id) return

    setIsLoading(true)
    try {
      const result = await createPortal.mutateAsync({
        restaurantId: selectedRestaurant._id,
        returnUrl: `${window.location.origin}/dashboard/settings#subscription?section=plans`,
        locale: locale as 'en' | 'es',
      })

      // Redirect to Stripe Customer Portal
      if (result.url) {
        window.location.href = result.url
      }
    } catch {
      toast.error(t('error.portal'))
    } finally {
      setIsLoading(false)
    }
  }

  const formatPrice = (amount: number, currency: string, interval: string) => {
    const price = amount / 100
    const currencySymbol = currency === 'EUR' ? '€' : '$'
    const intervalText = interval === 'month' ? t('plans.monthly').toLowerCase() : t('plans.yearly').toLowerCase()
    // European format: amount first, then currency symbol
    if (currency === 'EUR') {
      return `${price}${currencySymbol}/${intervalText}`
    }
    return `${currencySymbol}${price}/${intervalText}`
  }

  // Map Spanish feature strings to translation keys
  const translateFeature = (feature: string): string => {
    const featureMap: Record<string, string> = {
      // Pro plan features (Spanish)
      '2.0% + 0.25€ fijo por transacción': t('features.transactionFee'),
      'Productos ilimitados': t('features.unlimitedProducts'),
      'Analytics avanzados': t('features.advancedAnalytics'),
      'Reportes personalizados': t('features.customReports'),
      'Gestión de mesas': t('features.tableManagement'),
      'Gestión de personal': t('features.staffManagement'),
      'Integraciones ilimitadas': t('features.unlimitedIntegrations'),
      'Soporte prioritario 24/7': t('features.prioritySupport'),
      // Basic plan features (Spanish)
      '2.6% + 0.30€ fijo por transacción': t('features.transactionFeeBasic'),
      'Menú digital ilimitado': t('features.unlimitedDigitalMenu'),
      'Hasta 50 productos por menú': t('features.upTo50Products'),
      'Códigos QR personalizados': t('features.customQRCodes'),
      'Gestión de pedidos básica': t('features.basicOrderManagement'),
      'Panel de control básico': t('features.basicDashboard'),
      'Soporte por email': t('features.emailSupport'),
      // Pro plan features (English fallbacks)
      '2.0% + €0.25 fixed per transaction': t('features.transactionFee'),
      'Unlimited products': t('features.unlimitedProducts'),
      'Advanced analytics': t('features.advancedAnalytics'),
      'Custom reports': t('features.customReports'),
      'Table management': t('features.tableManagement'),
      'Staff management': t('features.staffManagement'),
      'Unlimited integrations': t('features.unlimitedIntegrations'),
      '24/7 priority support': t('features.prioritySupport'),
      // Basic plan features (English fallbacks)
      '2.6% + €0.30 fixed per transaction': t('features.transactionFeeBasic'),
      'Unlimited digital menu': t('features.unlimitedDigitalMenu'),
      'Up to 50 products per menu': t('features.upTo50Products'),
      'Custom QR codes': t('features.customQRCodes'),
      'Basic order management': t('features.basicOrderManagement'),
      'Basic dashboard': t('features.basicDashboard'),
      'Email support': t('features.emailSupport'),
    }
    return featureMap[feature] || feature
  }

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString(dateLocale(locale), {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    })
  }

  if (loadingSubscription || loadingPlans) {
    return (
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-64" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-32 w-full" />
        </CardContent>
      </Card>
    )
  }

  const hasActiveSubscription = subscription && ['active', 'trialing'].includes(subscription.status)
  const currentPlan = subscription?.subscription_plan

  return (
    <div className="space-y-6">
      {/* Trial Banner */}
      {subscription?.status === 'trialing' && subscription?.trial_end && (
        <Card className="border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20">
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <Info className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              <div className="flex-1">
                <p className="font-semibold text-blue-900 dark:text-foreground">{t('currentPlan.trial.active')}</p>
                <p className="text-sm text-blue-700 dark:text-muted-foreground mt-1">
                  {t('currentPlan.trial.ends', { date: formatDate(subscription.trial_end) })}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Current Plan Badge - Only show if user has active subscription */}
      {hasActiveSubscription && currentPlan && (
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Receipt className="h-5 w-5 text-gray-600 dark:text-muted-foreground" />
                <div>
                  <p className="text-sm text-gray-600 dark:text-muted-foreground">{t('currentPlan.active')}</p>
                  <div className="flex items-center gap-2">
                    <p className="text-lg font-semibold">
                      {getDisplayPlanName(currentPlan.name)}
                    </p>
                    {subscription?.status === 'trialing' && subscription?.trial_end && (
                      <Badge variant="secondary" className="bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800">
                        {t('currentPlan.trial.price')}
                      </Badge>
                    )}
                  </div>
                </div>
              </div>

              {/* Subscription management buttons */}
              <div className="flex flex-col sm:flex-row gap-2">
                <Button
                  variant="outline"
                  asChild
                >
                  <Link href="/dashboard/settings#subscription?section=invoices">
                    <FileText className="mr-2 h-4 w-4" />
                    {t('invoices.view')}
                  </Link>
                </Button>
                <Button
                  variant="outline"
                  onClick={handleManageSubscription}
                  disabled={isLoading}
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      {t('currentPlan.manage')}
                    </>
                  ) : (
                    <>
                      <ExternalLink className="mr-2 h-4 w-4" />
                      {t('currentPlan.manage')}
                    </>
                  )}
                </Button>
              </div>
            </div>

            {subscription && (
            <div className="mt-4 pt-4 border-t border-gray-200 dark:border-[var(--color-border)] grid grid-cols-3 gap-4 text-center">
              <div>
                <div className="text-2xl font-bold text-gray-900 dark:text-foreground">
                  {subscription.status === 'trialing' ? '0.00 €' : formatPrice(currentPlan.unit_amount, currentPlan.currency, currentPlan.interval).split('/')[0]}
                </div>
                <div className="text-xs text-gray-500 dark:text-muted-foreground">
                  {subscription.status === 'trialing' 
                    ? t('currentPlan.trial.duringTrial')
                    : currentPlan.interval === 'month' 
                      ? t('currentPlan.perMonth')
                      : t('currentPlan.perYear')}
                </div>
              </div>
              <div>
                <div className="text-sm font-semibold text-gray-900 dark:text-foreground">
                  {subscription.status === 'trialing' && subscription.trial_end
                    ? new Date(subscription.trial_end).toLocaleDateString(dateLocale(locale), { day: 'numeric', month: 'long' })
                    : subscription.current_period_end
                    ? new Date(subscription.current_period_end).toLocaleDateString(dateLocale(locale), {
                        day: 'numeric',
                        month: 'long',
                        ...(currentPlan.interval === 'year' && { year: 'numeric' }),
                      })
                    : '-'}
                </div>
                <div className="text-xs text-gray-500 dark:text-muted-foreground">
                  {subscription.status === 'trialing' 
                    ? t('currentPlan.trial.trialEnd')
                    : t('currentPlan.nextBilling')}
                </div>
              </div>
              <div>
                <Badge variant={subscription.status === 'active' ? 'default' : 'secondary'}>
                  {subscription.status === 'active' 
                    ? t('currentPlan.status.active')
                    : subscription.status === 'trialing' 
                      ? t('currentPlan.status.trialing')
                      : subscription.status}
                </Badge>
                <div className="text-xs text-gray-500 dark:text-muted-foreground mt-1">{t('currentPlan.status.label')}</div>
              </div>
            </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Available Plans */}
      <Card>
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">{t('plans.title')}</CardTitle>
          <CardDescription>
            {t('plans.description')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs value={selectedInterval} onValueChange={(v) => setSelectedInterval(v as 'month' | 'year')} className="w-full">
            <div className="flex justify-center mb-8">
              <TabsList className="grid grid-cols-2 w-full max-w-md">
                <TabsTrigger value="month">{t('plans.monthly')}</TabsTrigger>
                <TabsTrigger value="year" className="relative">
                  {t('plans.yearly')}
                  <Badge variant="secondary" className="ml-2 bg-orange-100 text-orange-700 text-xs hover:bg-orange-100">
                    {t('plans.discount')}
                  </Badge>
                </TabsTrigger>
              </TabsList>
            </div>

            {/* Empty state when no plans are available */}
            {(!plansData?.groupedPlans || Object.keys(plansData.groupedPlans).length === 0) && (
              <div className="text-center py-12">
                <p className="text-gray-500 dark:text-muted-foreground mb-4">
                  {t('plans.noPlansAvailable')}
                </p>
                <Button
                  variant="outline"
                  onClick={handleSyncPlans}
                  disabled={isSyncing}
                >
                  {isSyncing ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      {t('plans.syncing')}
                    </>
                  ) : (
                    t('plans.syncFromStripe')
                  )}
                </Button>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-5 gap-0 max-w-6xl mx-auto">
              {plansData?.groupedPlans && (Object.entries(plansData.groupedPlans) as Array<[string, { monthly: typeof plansData.plans[0] | null; annual: typeof plansData.plans[0] | null }]>).sort(([a]) => a === 'Basic' ? -1 : 1).map(([planName, planGroup]) => {
                const plan = selectedInterval === 'month' ? planGroup.monthly : planGroup.annual
                if (!plan) return null

                const isCurrentPlan = currentPlan?._id === plan._id
                const monthlyEquivalent = selectedInterval === 'year' && planGroup.monthly
                  ? planGroup.monthly.unit_amount
                  : null

                const isPro = planName === 'Pro'

                // Determine if this plan option should be disabled
                // Only disable if it's the current plan or if we're processing
                const isDisabled = isCurrentPlan || isLoading;

                // Determine button helper text for downgrades
                let helperText = '';
                if (hasActiveSubscription && currentPlan && !isCurrentPlan) {
                  const currentPrice = currentPlan.unit_amount;
                  const newPrice = plan.unit_amount;
                  const isDowngrade = newPrice < currentPrice;

                  if (isDowngrade) {
                    helperText = t('plans.downgradeHelper');
                  }
                }

                return (
                  <Card
                    key={plan._id}
                    className={`
                      ${isPro
                        ? isCurrentPlan
                          ? 'bg-gradient-to-br from-orange-50 to-pink-50 dark:from-orange-950/40 dark:to-pink-950/40 border-2 border-orange-500 dark:border-orange-600 md:col-span-3 shadow-xl z-10'
                          : 'bg-gradient-to-br from-orange-50 to-pink-50 dark:from-orange-950/30 dark:to-pink-950/30 border-orange-200 dark:border-orange-800 md:col-span-3 shadow-xl z-10'
                        : isCurrentPlan
                          ? 'bg-white dark:bg-[var(--color-card)] border-2 border-blue-500 dark:border-blue-600 md:col-span-2 md:my-8 md:rounded-r-none md:border-r-0 z-0'
                          : 'bg-white dark:bg-[var(--color-card)] border-gray-200 dark:border-[var(--color-border)] md:col-span-2 md:my-8 md:rounded-r-none md:border-r-0 z-0'
                      }
                      relative
                    `}
                  >
                    {isCurrentPlan ? (
                      <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
                        <Badge className={`text-white px-4 py-1 shadow-lg ${isPro ? 'bg-gradient-to-r from-brand-orange to-brand-pink' : 'bg-blue-600'}`}>
                          {t('plans.current')}
                        </Badge>
                      </div>
                    ) : isPro ? (
                      <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
                        <Badge className="bg-gradient-to-r from-brand-orange to-brand-pink text-white px-4 py-1 shadow-lg">
                          {t('plans.recommended')}
                        </Badge>
                      </div>
                    ) : null}

                    {isPro ? (
                      // Pro Plan - Two Column Layout
                      <div className="flex gap-6 p-6 lg:p-10">
                        {/* Left Side - Summary */}
                        <div className="flex flex-col justify-between space-y-8 sm:w-1/2">
                          <div className="space-y-4">
                            <div>
                              <h3 className="font-medium text-gray-900 dark:text-foreground">{planName}</h3>
                              <div className="my-3">
                                <div className="flex items-center gap-3">
                                  <span className="text-2xl font-semibold text-gray-900 dark:text-foreground">
                                    {selectedInterval === 'year'
                                      ? `${(plan.unit_amount / 12 / 100).toFixed(0)}€ ${t('plans.perMonth')}`
                                      : `${formatPrice(plan.unit_amount, plan.currency, plan.interval).split('/')[0]} ${t('plans.perMonth')}`
                                    }
                                  </span>
                                  {selectedInterval === 'year' && monthlyEquivalent && (
                                    <span className="text-base text-gray-400 dark:text-muted-foreground line-through">
                                      {formatPrice(monthlyEquivalent * 12, plan.currency, plan.interval).split('/')[0]}
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-gray-500 dark:text-muted-foreground mt-1 min-h-[16px]">
                                  {selectedInterval === 'year'
                                    ? `${formatPrice(plan.unit_amount, plan.currency, plan.interval).split('/')[0]} ${t('plans.billedAnnually')}`
                                    : '\u00A0'
                                  }
                                </p>
                              </div>
                              <p className="text-gray-600 dark:text-muted-foreground text-sm">{t('plans.perRestaurant')}</p>
                            </div>

                            <div className="space-y-2">
                              <Button
                                className="w-full h-11 bg-gradient-to-r from-brand-orange to-brand-pink hover:opacity-90 text-white font-medium"
                                disabled={isDisabled}
                                onClick={() => handleSubscribe(plan.stripe_price_id)}
                              >
                                {isLoading ? (
                                  <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    {t('plans.processing')}
                                  </>
                                ) : isCurrentPlan ? (
                                  t('plans.current')
                                ) : hasActiveSubscription ? (
                                  t('plans.changePlan')
                                ) : trialEligibility?.isEligible ? (
                                  t('plans.trialEligible')
                                ) : (
                                  t('plans.startNow')
                                )}
                              </Button>
                              {!hasActiveSubscription && trialEligibility?.isEligible && !isCurrentPlan && (
                                <p className="text-xs text-gray-600 dark:text-muted-foreground text-center">
                                  {t('plans.noCommitment')}
                                </p>
                              )}
                              {helperText && (
                                <p className="text-xs text-gray-500 dark:text-muted-foreground text-center flex items-center justify-center gap-1">
                                  <Info className="w-3 h-3" />
                                  {helperText}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Right Side - Features */}
                        <div className="sm:w-1/2">
                          <div className="text-sm font-medium text-gray-700 dark:text-foreground mb-4">{t('plans.proIncludes')}</div>
                          <ul className="space-y-3 text-sm">
                            {(plan.features as string[]).map((feature: string, index: number) => (
                              <li key={index} className="flex items-center gap-2">
                                <Check className="w-3 h-3 flex-shrink-0 text-green-600 dark:text-green-400" />
                                <span className="text-gray-700 dark:text-muted-foreground">{translateFeature(feature)}</span>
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
                            <h3 className="font-medium text-gray-900 dark:text-foreground">{planName}</h3>
                            <div className="my-3">
                              <div className="flex items-center gap-3">
                                <span className="text-2xl font-semibold text-gray-900 dark:text-foreground">
                                  {selectedInterval === 'year'
                                    ? `${(plan.unit_amount / 12 / 100).toFixed(0)}€ ${t('plans.perMonth')}`
                                    : `${formatPrice(plan.unit_amount, plan.currency, plan.interval).split('/')[0]} ${t('plans.perMonth')}`
                                  }
                                </span>
                                {selectedInterval === 'year' && monthlyEquivalent && (
                                  <span className="text-base text-gray-400 dark:text-muted-foreground line-through">
                                    {formatPrice(monthlyEquivalent * 12, plan.currency, plan.interval).split('/')[0]}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-gray-500 dark:text-muted-foreground mt-1 min-h-[16px]">
                                {selectedInterval === 'year'
                                  ? `${formatPrice(plan.unit_amount, plan.currency, plan.interval).split('/')[0]} ${t('plans.billedAnnually')}`
                                  : '\u00A0'
                                }
                              </p>
                            </div>
                            <p className="text-gray-600 dark:text-muted-foreground text-sm">{t('plans.perRestaurant')}</p>
                          </div>

                          <div className="space-y-2">
                            <Button
                              variant="outline"
                              className="w-full h-11 border-gray-300 dark:border-[var(--color-border)] text-gray-900 dark:text-foreground hover:bg-gray-50 dark:hover:bg-[var(--color-muted)] font-medium"
                              disabled={isDisabled}
                              onClick={() => handleSubscribe(plan.stripe_price_id)}
                            >
                              {isLoading ? (
                                <>
                                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                  {t('plans.processing')}
                                </>
                              ) : isCurrentPlan ? (
                                t('plans.current')
                              ) : hasActiveSubscription ? (
                                t('plans.changePlan')
                              ) : trialEligibility?.isEligible ? (
                                t('plans.trialEligible')
                              ) : (
                                t('plans.startNow')
                              )}
                            </Button>
                            {!hasActiveSubscription && trialEligibility?.isEligible && !isCurrentPlan && (
                              <p className="text-xs text-gray-600 dark:text-muted-foreground text-center">
                                {t('plans.noCommitment')}
                              </p>
                            )}
                            {helperText && (
                              <p className="text-xs text-gray-500 dark:text-muted-foreground text-center flex items-center justify-center gap-1">
                                <Info className="w-3 h-3" />
                                {helperText}
                              </p>
                            )}
                          </div>

                          <hr className="border-dashed border-gray-300 dark:border-[var(--color-border)]" />

                          <ul className="space-y-3 text-sm">
                            {(plan.features as string[]).map((feature: string, index: number) => (
                              <li key={index} className="flex items-center gap-2">
                                <Check className="w-3 h-3 flex-shrink-0 text-green-600 dark:text-green-400" />
                                <span className="text-gray-700 dark:text-muted-foreground">{translateFeature(feature)}</span>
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
        </CardContent>
      </Card>

      {/* Downgrade Violation Dialog */}
      <Dialog open={downgradeDialogOpen} onOpenChange={setDowngradeDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-600">
              <AlertTriangle className="h-5 w-5" />
              {t('downgrade.title')}
            </DialogTitle>
            <DialogDescription>
              {t('downgrade.description')}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {downgradeEligibility.violations.map((violation, index) => {
              const IconComponent = getResourceIcon(violation.resource)
              return (
                <div
                  key={index}
                  className="flex items-start gap-3 p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg"
                >
                  <IconComponent className="h-5 w-5 text-amber-600 dark:text-amber-400 mt-0.5 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-amber-900 dark:text-amber-100">
                      {getResourceLabel(violation.resource)}
                    </p>
                    <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">
                      {t('downgrade.violation', {
                        current: violation.current,
                        limit: violation.limit,
                        excess: violation.current - violation.limit,
                      })}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>

          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button
              variant="outline"
              onClick={handleCloseDowngradeDialog}
              className="w-full sm:w-auto"
            >
              {t('downgrade.cancel')}
            </Button>
            <Button
              variant="default"
              onClick={() => {
                handleCloseDowngradeDialog()
                // Navigate to the relevant section based on first violation
                const firstViolation = downgradeEligibility.violations[0]
                if (firstViolation?.resource === 'products') {
                  window.location.href = '/dashboard/menu'
                } else if (firstViolation?.resource === 'staff') {
                  window.location.href = '/dashboard/settings#staff'
                } else if (firstViolation?.resource === 'tables') {
                  window.location.href = '/dashboard/settings#tables'
                } else if (firstViolation?.resource === 'menus') {
                  window.location.href = '/dashboard/menu'
                }
              }}
              className="w-full sm:w-auto"
            >
              {t('downgrade.manage')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* FAQ Section */}
      <Card className="mt-8">
        <CardHeader>
          <CardTitle className="text-lg font-semibold font-satoshi">{t('faq.title')}</CardTitle>
          <CardDescription className="text-sm">
            {t('faq.description')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Accordion type="single" collapsible className="w-full">
            {/* Trial Period */}
            <AccordionItem value="item-0" className="border-b">
              <AccordionTrigger className="text-left text-sm font-medium hover:no-underline py-4 font-satoshi">
                {t('faq.trial.question')}
              </AccordionTrigger>
              <AccordionContent className="text-sm text-gray-600 dark:text-muted-foreground space-y-4 pb-4">
                <p className="font-satoshi">{t('faq.trial.intro')}</p>

                <div>
                  <p className="font-medium text-gray-900 dark:text-foreground mb-2 font-satoshi">{t('faq.trial.during.title')}</p>
                  <ul className="space-y-1 ml-4">
                    <li>• {t('faq.trial.during.items.fullAccess')}</li>
                    <li>• {t('faq.trial.during.items.noPayment')}</li>
                    <li>• {t('faq.trial.during.items.cancelAnytime')}</li>
                  </ul>
                </div>

                <div>
                  <p className="font-medium text-gray-900 mb-2 font-satoshi">{t('faq.trial.after.title')}</p>
                  <ul className="space-y-1 ml-4">
                    <li>• {t('faq.trial.after.items.autoCharge')}</li>
                    <li>• {t('faq.trial.after.items.billingStarts')}</li>
                    <li>• {t('faq.trial.after.items.emailReminder')}</li>
                  </ul>
                </div>

                <div className="bg-gray-50 dark:bg-[var(--color-muted)] p-3 rounded border border-gray-200 dark:border-[var(--color-border)]">
                  <p className="font-medium text-gray-900 dark:text-foreground mb-1 font-satoshi">{t('faq.trial.example.title')}</p>
                  <ul className="space-y-1">
                    <li>• {t('faq.trial.example.items.start')}</li>
                    <li>• {t('faq.trial.example.items.trialPeriod')}</li>
                    <li>• {t('faq.trial.example.items.firstCharge')}</li>
                    <li>• {t('faq.trial.example.items.nextCharge')}</li>
                  </ul>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Example 1: Annual Upgrade */}
            <AccordionItem value="item-1" className="border-b">
              <AccordionTrigger className="text-left text-sm font-medium hover:no-underline py-4 font-satoshi">
                {t('faq.annualUpgrade.question')}
              </AccordionTrigger>
              <AccordionContent className="text-sm text-gray-600 dark:text-muted-foreground space-y-4 pb-4">
                <div>
                  <p className="font-medium text-gray-900 mb-2 font-satoshi">{t('faq.annualUpgrade.example.title')}</p>
                  <ul className="space-y-1 ml-4">
                    <li>• {t('faq.annualUpgrade.example.items.start')}</li>
                    <li>• {t('faq.annualUpgrade.example.items.upgrade')}</li>
                  </ul>
                </div>
                <div>
                  <p className="font-medium text-gray-900 mb-2 font-satoshi">{t('faq.annualUpgrade.immediateCharge.title')}</p>
                  <div className="border-l-2 border-gray-300 dark:border-[var(--color-border)] pl-4 space-y-1">
                    <p>{t('faq.annualUpgrade.immediateCharge.proCost')}</p>
                    <p>{t('faq.annualUpgrade.immediateCharge.basicCredit')}</p>
                    <p className="font-semibold text-gray-900 dark:text-foreground pt-2 mt-2 border-t border-gray-200 dark:border-[var(--color-border)] font-satoshi">{t('faq.annualUpgrade.immediateCharge.total')}</p>
                  </div>
                </div>
                <div>
                  <p className="font-medium text-gray-900 mb-1 font-satoshi">{t('faq.annualUpgrade.nextCharge.title')}</p>
                  <p>{t('faq.annualUpgrade.nextCharge.text')}</p>
                </div>
                <p className="text-xs text-gray-500 dark:text-muted-foreground italic">
                  {t('faq.annualUpgrade.note')}
                </p>
              </AccordionContent>
            </AccordionItem>

            {/* Example 2: Monthly Upgrade */}
            <AccordionItem value="item-2" className="border-b">
              <AccordionTrigger className="text-left text-sm font-medium hover:no-underline py-4 font-satoshi">
                {t('faq.monthlyUpgrade.question')}
              </AccordionTrigger>
              <AccordionContent className="text-sm text-gray-600 dark:text-muted-foreground space-y-4 pb-4">
                <div>
                  <p className="font-medium text-gray-900 mb-2 font-satoshi">{t('faq.monthlyUpgrade.example.title')}</p>
                  <ul className="space-y-1 ml-4">
                    <li>• {t('faq.monthlyUpgrade.example.items.start')}</li>
                    <li>• {t('faq.monthlyUpgrade.example.items.upgrade')}</li>
                  </ul>
                </div>
                <div>
                  <p className="font-medium text-gray-900 mb-2 font-satoshi">{t('faq.monthlyUpgrade.immediateCharge.title')}</p>
                  <div className="border-l-2 border-gray-300 dark:border-[var(--color-border)] pl-4 space-y-1">
                    <p>{t('faq.monthlyUpgrade.immediateCharge.proCost')}</p>
                    <p>{t('faq.monthlyUpgrade.immediateCharge.basicCredit')}</p>
                    <p className="font-semibold text-gray-900 pt-2 mt-2 border-t font-satoshi">{t('faq.monthlyUpgrade.immediateCharge.total')}</p>
                  </div>
                </div>
                <div>
                  <p className="font-medium text-gray-900 mb-1 font-satoshi">{t('faq.monthlyUpgrade.nextCharges.title')}</p>
                  <p>{t('faq.monthlyUpgrade.nextCharges.text')}</p>
                </div>
                <p className="text-xs text-gray-500 dark:text-muted-foreground italic">
                  {t('faq.monthlyUpgrade.note')}
                </p>
              </AccordionContent>
            </AccordionItem>

            {/* Downgrades */}
            <AccordionItem value="item-3" className="border-b">
              <AccordionTrigger className="text-left text-sm font-medium hover:no-underline py-4 font-satoshi">
                {t('faq.downgrade.question')}
              </AccordionTrigger>
              <AccordionContent className="text-sm text-gray-600 dark:text-muted-foreground space-y-4 pb-4">
                <div>
                  <p className="font-medium text-gray-900 mb-2 font-satoshi">{t('faq.downgrade.whenDowngrading.title')}</p>
                  <ul className="space-y-1 ml-4">
                    <li>• {t('faq.downgrade.whenDowngrading.items.immediate')}</li>
                    <li>• {t('faq.downgrade.whenDowngrading.items.credit')}</li>
                    <li>• {t('faq.downgrade.whenDowngrading.items.creditUsage')}</li>
                  </ul>
                </div>
                <div>
                  <p className="font-medium text-gray-900 mb-2 font-satoshi">{t('faq.downgrade.example.title')}</p>
                  <p className="ml-4">{t('faq.downgrade.example.scenario')}</p>
                  <ul className="space-y-1 ml-8 mt-2">
                    <li>• {t('faq.downgrade.example.items.immediate')}</li>
                    <li>• {t('faq.downgrade.example.items.credit')}</li>
                    <li>• {t('faq.downgrade.example.items.creditMonths')}</li>
                    <li>• {t('faq.downgrade.example.items.noLoss')}</li>
                  </ul>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Cancellations */}
            <AccordionItem value="item-4" className="border-b">
              <AccordionTrigger className="text-left text-sm font-medium hover:no-underline py-4 font-satoshi">
                {t('faq.cancellation.question')}
              </AccordionTrigger>
              <AccordionContent className="text-sm text-gray-600 dark:text-muted-foreground space-y-4 pb-4">
                <ul className="space-y-1 ml-4">
                  <li>• {t('faq.cancellation.items.cancelAnytime')}</li>
                  <li>• {t('faq.cancellation.items.noRefunds')}</li>
                  <li>• {t('faq.cancellation.items.readOnly')}</li>
                  <li>• {t('faq.cancellation.items.reactivate')}</li>
                </ul>
                <div className="mt-4">
                  <p className="font-medium text-gray-900 mb-2 font-satoshi">{t('faq.cancellation.example.title')}</p>
                  <p className="ml-4">{t('faq.cancellation.example.scenario')}</p>
                  <ul className="space-y-1 ml-8 mt-2">
                    <li>• {t('faq.cancellation.example.items.access')}</li>
                    <li>• {t('faq.cancellation.example.items.readOnlyAfter')}</li>
                    <li>• {t('faq.cancellation.example.items.noPartialRefunds')}</li>
                  </ul>
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Legal Disclaimer */}
            <AccordionItem value="item-5">
              <AccordionTrigger className="text-left text-sm font-medium hover:no-underline py-4 font-satoshi">
                {t('faq.terms.question')}
              </AccordionTrigger>
              <AccordionContent className="text-sm text-gray-600 space-y-3 pb-4">
                <p><span className="font-medium text-gray-900 dark:text-foreground font-satoshi">{t('faq.terms.autoRenewal.label')}</span> {t('faq.terms.autoRenewal.text')}</p>

                <p><span className="font-medium text-gray-900 font-satoshi">{t('faq.terms.prorating.label')}</span> {t('faq.terms.prorating.text')}</p>

                <p><span className="font-medium text-gray-900 font-satoshi">{t('faq.terms.paymentMethod.label')}</span> {t('faq.terms.paymentMethod.text')}</p>

                <p><span className="font-medium text-gray-900 font-satoshi">{t('faq.terms.paymentFailures.label')}</span> {t('faq.terms.paymentFailures.text')}</p>

                <p><span className="font-medium text-gray-900 font-satoshi">{t('faq.terms.priceChanges.label')}</span> {t('faq.terms.priceChanges.text')}</p>

                <p><span className="font-medium text-gray-900 font-satoshi">{t('faq.terms.taxes.label')}</span> {t('faq.terms.taxes.text')}</p>

                <p><span className="font-medium text-gray-900 font-satoshi">{t('faq.terms.refunds.label')}</span> {t('faq.terms.refunds.text')}</p>

                <p><span className="font-medium text-gray-900 font-satoshi">{t('faq.terms.paymentProcessing.label')}</span> {t('faq.terms.paymentProcessing.text')}</p>

                <p className="text-xs text-gray-500 dark:text-muted-foreground pt-3 border-t border-gray-200 dark:border-[var(--color-border)]">
                  {t('faq.terms.acceptance')}{' '}
                  <Link href="/terms" className="underline ml-1">{t('faq.terms.termsLink')}</Link> {' '}
                  {t('faq.terms.and')} {' '}
                  <Link href="/privacy" className="underline ml-1">{t('faq.terms.privacyLink')}</Link>.
                </p>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </CardContent>
      </Card>
    </div>
  )
}

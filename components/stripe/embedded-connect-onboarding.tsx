"use client"

import { msg } from "@/lib/i18n/msg"
import { useEffect, useState, useCallback } from 'react'
import { loadConnectAndInitialize } from '@stripe/connect-js'
import { Button } from "@/components/ui/button"
import { Loader2, ExternalLink, CheckCircle, AlertCircle, Check } from "lucide-react"
import { toast } from "@/lib/utils/toast"
import { cn } from "@/lib/utils"
import { useTranslations } from 'next-intl'

interface ConnectOnboardingProps {
  restaurantId: string
}

interface AccountStatus {
  hasAccount: boolean
  accountId?: string
  accountStatus?: {
    onboardingComplete: boolean
    chargesEnabled: boolean
    payoutsEnabled: boolean
    requirementsCurrentlyDue: string[]
    requirementsEventuallyDue: string[]
  }
}

export function EmbeddedConnectOnboarding({ restaurantId }: ConnectOnboardingProps) {
  const t = useTranslations('settings')
  const [accountStatus, setAccountStatus] = useState<AccountStatus | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isCreatingAccount, setIsCreatingAccount] = useState(false)
  const [isStartingOnboarding, setIsStartingOnboarding] = useState(false)
  // Remove error state since we'll use toast for error notifications

  const fetchAccountStatus = useCallback(async () => {
    try {
      setIsLoading(true)
      const response = await fetch(`/api/stripe/connect/account?restaurantId=${restaurantId}`)
      
      if (!response.ok) {
        throw new Error('Failed to fetch account status')
      }

      const data = await response.json()
      setAccountStatus(data)
    } catch (err) {
      console.error('Error fetching account status:', err)
      toast.error(msg("Error al cargar información de la cuenta"), {
        description: msg('Por favor, intenta de nuevo más tarde')
      })
    } finally {
      setIsLoading(false)
    }
  }, [restaurantId])

  // Fetch current account status
  useEffect(() => {
    fetchAccountStatus()
  }, [fetchAccountStatus])

  const createStripeAccount = async () => {
    try {
      setIsCreatingAccount(true)

      const response = await fetch('/api/stripe/connect/account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          restaurantId,
          country: 'ES', // Default to Spain, could be made configurable
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || msg('Por favor, intenta de nuevo más tarde'))
      }

      await response.json()
      
      // Refresh account status
      await fetchAccountStatus()
      toast.success(msg("Cuenta de Stripe creada exitosamente"))
      
    } catch (err) {
      console.error('Error creating account:', err)
      const errorMessage = err instanceof Error ? err.message : msg('Por favor, intenta de nuevo más tarde')
      toast.error(msg("Error al crear cuenta de Stripe"), {
        description: errorMessage
      })
    } finally {
      setIsCreatingAccount(false)
    }
  }

  const startEmbeddedOnboarding = async () => {
    if (!accountStatus?.accountId) return

    try {
      setIsStartingOnboarding(true)

      const response = await fetch('/api/stripe/connect/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          accountId: accountStatus.accountId,
          type: 'embedded'
        }),
      })

      if (!response.ok) {
        throw new Error(msg('Por favor, intenta de nuevo más tarde'))
      }

      const { clientSecret, url } = await response.json()

      if (clientSecret) {
        // Detect dark mode
        const isDark = document.documentElement.classList.contains('dark')
        const backgroundColor = isDark ? '#1a1919' : '#ffffff'
        const textColor = isDark ? '#f2f2f2' : '#30313d'
        
        // Use the latest Connect.js approach
        const stripeConnectInstance = await loadConnectAndInitialize({
          publishableKey: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!,
          fetchClientSecret: async () => {
            // Return the client secret we already fetched
            return clientSecret;
          },
          appearance: {
            overlays: 'dialog',
            variables: {
              colorPrimary: '#0570de',
              colorBackground: backgroundColor,
              colorText: textColor,
              colorDanger: '#df1b41',
              borderRadius: '8px',
              fontFamily: 'Inter, sans-serif',
            },
          },
        });

        // Create the account onboarding component
        const accountOnboarding = stripeConnectInstance.create('account-onboarding');
        
        // Mount the component by appending to container
        const container = document.getElementById('stripe-connect-onboarding');
        if (container) {
          // Clear any existing content
          container.innerHTML = '';
          // Append the component element
          container.appendChild(accountOnboarding);
        }

        // Listen for events
        accountOnboarding.addEventListener('ready', () => {
          setIsStartingOnboarding(false);
        });

        accountOnboarding.addEventListener('exit', () => {
          fetchAccountStatus(); // Refresh status
          toast.info(msg("Configuración guardada"), {
            description: msg('Los cambios se han guardado correctamente')
          });
        });

        accountOnboarding.addEventListener('error', (event) => {
          console.error('Onboarding error:', event);
          toast.error(msg("Error en el proceso de configuración"), {
            description: msg('Por favor, intenta de nuevo más tarde')
          });
          setIsStartingOnboarding(false);
        });

      } else if (url) {
        // Fallback to redirect approach
        window.location.href = url
      }

    } catch (err) {
      console.error('Error starting onboarding:', err)
      const errorMessage = err instanceof Error ? err.message : msg('Por favor, intenta de nuevo más tarde')
      toast.error(msg("Error al iniciar configuración"), {
        description: errorMessage
      })
      setIsStartingOnboarding(false)
    }
  }

  const openStripeDashboard = async () => {
    if (!accountStatus?.accountId) {
      console.error('No account ID available');
      toast.error(msg("Error al abrir dashboard"), {
        description: msg('No se encontró el ID de la cuenta')
      });
      return;
    }

    try {

      const response = await fetch('/api/stripe/connect/dashboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: accountStatus.accountId
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        console.error('Dashboard API error:', response.status, errorData);
        throw new Error(errorData.error || msg('No se pudo generar el enlace del dashboard'));
      }

      const { url } = await response.json();
      window.open(url, '_blank');

    } catch (err) {
      console.error('Error opening dashboard:', err);
      const errorMessage = err instanceof Error ? err.message : msg('No se pudo generar el enlace del dashboard');
      toast.error(msg("Error al abrir dashboard"), {
        description: errorMessage
      });
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-6 w-6 animate-spin mr-2" />
        <span className="text-muted-foreground">{t('payments.stripe.loading')}</span>
      </div>
    )
  }

  return (
    <div className="space-y-6">
        {!accountStatus?.hasAccount ? (
          // No account exists - show create button
          <div className="bg-white dark:bg-[var(--color-card)] border border-gray-200 dark:border-[var(--color-border)] rounded-lg p-6">
            <div className="space-y-3">
              <div>
                <h3 className="text-base font-medium text-gray-900 dark:text-foreground mb-1">
                  {t('payments.stripe.connect.title')}
                </h3>
                <p className="text-sm text-gray-600 dark:text-muted-foreground">
                  {t('payments.stripe.connect.description')}
                </p>
              </div>
              <Button
                onClick={createStripeAccount}
                disabled={isCreatingAccount}
                size="default"
              >
                {isCreatingAccount ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {t('payments.stripe.connect.connecting')}
                  </>
                ) : (
                  t('payments.stripe.connect.button')
                )}
              </Button>
            </div>
          </div>
        ) : (
          // Account exists - show status and onboarding
          <div className="space-y-5">
            {/* Account Status - Stripe Dashboard Style */}
            <div className="grid grid-cols-3 gap-4">
              {/* Configuration Status */}
              <div className="bg-white dark:bg-[var(--color-card)] rounded-lg border border-gray-200 dark:border-[var(--color-border)] p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="text-xs font-medium text-gray-500 dark:text-muted-foreground uppercase tracking-wide">
                    {t('payments.stripe.status.configuration')}
                  </div>
                  {accountStatus.accountStatus?.onboardingComplete ? (
                    <div className="h-5 w-5 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                      <Check className="h-3 w-3 text-green-600 dark:text-green-400" />
                    </div>
                  ) : (
                    <div className="h-5 w-5 rounded-full bg-gray-100 dark:bg-[var(--color-muted)] flex items-center justify-center">
                      <div className="h-2 w-2 rounded-full bg-gray-400 dark:bg-muted-foreground" />
                    </div>
                  )}
                </div>
                <p className={cn(
                  "text-sm font-medium",
                  accountStatus.accountStatus?.onboardingComplete ? "text-gray-900 dark:text-foreground" : "text-gray-500 dark:text-muted-foreground"
                )}>
                  {accountStatus.accountStatus?.onboardingComplete
                    ? t('payments.stripe.status.completed')
                    : t('payments.stripe.status.pending')}
                </p>
              </div>

              {/* Accept Payments Status */}
              <div className="bg-white dark:bg-[var(--color-card)] rounded-lg border border-gray-200 dark:border-[var(--color-border)] p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="text-xs font-medium text-gray-500 dark:text-muted-foreground uppercase tracking-wide">
                    {t('payments.stripe.status.acceptPayments')}
                  </div>
                  {accountStatus.accountStatus?.chargesEnabled ? (
                    <div className="h-5 w-5 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                      <Check className="h-3 w-3 text-green-600 dark:text-green-400" />
                    </div>
                  ) : (
                    <div className="h-5 w-5 rounded-full bg-gray-100 dark:bg-[var(--color-muted)] flex items-center justify-center">
                      <div className="h-2 w-2 rounded-full bg-gray-400 dark:bg-muted-foreground" />
                    </div>
                  )}
                </div>
                <p className={cn(
                  "text-sm font-medium",
                  accountStatus.accountStatus?.chargesEnabled ? "text-gray-900 dark:text-foreground" : "text-gray-500 dark:text-muted-foreground"
                )}>
                  {accountStatus.accountStatus?.chargesEnabled
                    ? t('payments.stripe.status.active')
                    : t('payments.stripe.status.inactive')}
                </p>
              </div>

              {/* Receive Payments Status */}
              <div className="bg-white dark:bg-[var(--color-card)] rounded-lg border border-gray-200 dark:border-[var(--color-border)] p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="text-xs font-medium text-gray-500 dark:text-muted-foreground uppercase tracking-wide">
                    {t('payments.stripe.status.receivePayments')}
                  </div>
                  {accountStatus.accountStatus?.payoutsEnabled ? (
                    <div className="h-5 w-5 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                      <Check className="h-3 w-3 text-green-600 dark:text-green-400" />
                    </div>
                  ) : (
                    <div className="h-5 w-5 rounded-full bg-gray-100 dark:bg-[var(--color-muted)] flex items-center justify-center">
                      <div className="h-2 w-2 rounded-full bg-gray-400 dark:bg-muted-foreground" />
                    </div>
                  )}
                </div>
                <p className={cn(
                  "text-sm font-medium",
                  accountStatus.accountStatus?.payoutsEnabled ? "text-gray-900 dark:text-foreground" : "text-gray-500 dark:text-muted-foreground"
                )}>
                  {accountStatus.accountStatus?.payoutsEnabled
                    ? t('payments.stripe.status.active')
                    : t('payments.stripe.status.inactive')}
                </p>
              </div>
            </div>

            {/* Requirements Notice */}
            {accountStatus.accountStatus?.requirementsCurrentlyDue &&
             accountStatus.accountStatus.requirementsCurrentlyDue.length > 0 && (
              <div className="bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800 rounded-lg p-4">
                <div className="flex gap-3">
                  <AlertCircle className="h-5 w-5 text-orange-600 dark:text-orange-400 flex-shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 dark:text-foreground mb-1">
                      {t('payments.stripe.requirements.title')}
                    </p>
                    <p className="text-sm text-gray-700 dark:text-muted-foreground">
                      {t('payments.stripe.requirements.description', { count: accountStatus.accountStatus.requirementsCurrentlyDue.length })}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Onboarding Section */}
            {!accountStatus.accountStatus?.onboardingComplete && (
              <div className="space-y-4">
                <div className="bg-white dark:bg-[var(--color-card)] border border-gray-200 dark:border-[var(--color-border)] rounded-lg p-6">
                  <div className="space-y-3">
                    <div>
                      <h3 className="text-base font-medium text-gray-900 dark:text-foreground mb-1">
                        {t('payments.stripe.setup.title')}
                      </h3>
                      <p className="text-sm text-gray-600 dark:text-muted-foreground">
                        {t('payments.stripe.setup.description')}
                      </p>
                    </div>
                    <Button
                      onClick={startEmbeddedOnboarding}
                      disabled={isStartingOnboarding}
                      size="default"
                    >
                      {isStartingOnboarding ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          {t('payments.stripe.setup.loading')}
                        </>
                      ) : (
                        t('payments.stripe.setup.button')
                      )}
                    </Button>
                  </div>
                </div>

                {/* Embedded component container */}
                <div
                  id="stripe-connect-onboarding"
                  className={cn(
                    "rounded-lg overflow-hidden",
                    isStartingOnboarding ? "block" : "hidden"
                  )}
                />
              </div>
            )}

            {/* Already completed */}
            {accountStatus.accountStatus?.onboardingComplete && (
              <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg p-4">
                <div className="flex gap-3">
                  <CheckCircle className="h-5 w-5 text-green-600 dark:text-green-400 flex-shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 dark:text-foreground mb-1">
                      {t('payments.stripe.complete.title')}
                    </p>
                    <p className="text-sm text-gray-700 dark:text-muted-foreground mb-3">
                      {t('payments.stripe.complete.description')}
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={openStripeDashboard}
                      disabled={isStartingOnboarding}
                      className="border-gray-300 hover:bg-gray-50"
                    >
                      <ExternalLink className="mr-2 h-3.5 w-3.5" />
                      {t('payments.stripe.complete.button')}
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
    </div>
  )
}
"use client"

import { msg } from "@/lib/i18n/msg"
import { useEffect, useState, useRef } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  CreditCard,
  Receipt,
  Loader2,
  ShoppingBag,
  HelpCircle,
  Save,
  SkipForward,
  MousePointerClick,
} from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { EmbeddedConnectOnboarding } from "@/components/stripe/embedded-connect-onboarding"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { useServices } from "@/lib/hooks/use-services"
import { useRestaurantSettingsManagement } from "@/lib/hooks/use-restaurant-settings"
import { toast } from "sonner"
import { paymentSettingsSchema, type PaymentSettings as PaymentSettingsType } from "@/lib/types/settings"
import { cn } from "@/lib/utils"
import { useTranslations } from 'next-intl'

type PaymentToggleKey =
  | "can_order"
  | "can_pay_cash"
  | "can_pay_card"
  | "can_pay_table"
  | "skip_delivered_step"
  | "auto_send_orders_without_confirmation"

export function PaymentSettings() {
  const t = useTranslations('settings')
  const { selectedRestaurant } = useRestaurantStore()
  const { onlinePayments } = useServices()
  const {
    restaurantPaymentSettings,
    isLoading,
    isUpdatingPayment,
    updateRestaurantPaymentSettings
  } = useRestaurantSettingsManagement()

  const [highlightStripe, setHighlightStripe] = useState(false)
  const stripeCardRef = useRef<HTMLDivElement>(null)
  const restaurantId = selectedRestaurant?._id || ""

  const paymentForm = useForm<PaymentSettingsType>({
    resolver: zodResolver(paymentSettingsSchema),
    defaultValues: {
      can_order: false,
      can_pay_cash: false,
      can_pay_card: false,
      can_pay_table: false,
      skip_delivered_step: true,
      auto_send_orders_without_confirmation: false,
      table_session_bill_mode: "separate_orders",
    },
  })

  // Update form when restaurant data loads
  useEffect(() => {
    if (restaurantPaymentSettings) {
      const paymentData = {
        can_order: restaurantPaymentSettings.can_order || false,
        can_pay_cash: restaurantPaymentSettings.can_pay_cash || false,
        can_pay_card: restaurantPaymentSettings.can_pay_card || false,
        can_pay_table: restaurantPaymentSettings.can_pay_table || false,
        skip_delivered_step: restaurantPaymentSettings.skip_delivered_step ?? true,
        auto_send_orders_without_confirmation:
          restaurantPaymentSettings.auto_send_orders_without_confirmation ?? false,
        table_session_bill_mode:
          restaurantPaymentSettings.table_session_bill_mode ?? "separate_orders",
      }

      paymentForm.reset(paymentData)
    }
  }, [restaurantPaymentSettings, paymentForm])

  // Handle scroll and highlight when coming from action card
  useEffect(() => {
    // Check if we came from the Stripe action card (via hash or URL param)
    const hash = window.location.hash
    const shouldHighlightStripe = hash === '#payments' || hash === '#stripe'

    if (shouldHighlightStripe && stripeCardRef.current) {
      // Small delay to ensure content is rendered
      const timer = setTimeout(() => {
        // Scroll to Stripe card
        stripeCardRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        })

        // Trigger highlight animation
        setHighlightStripe(true)

        // Remove highlight after animation
        setTimeout(() => {
          setHighlightStripe(false)
        }, 3000)
      }, 300)

      return () => clearTimeout(timer)
    }
  }, [])

  // Handle payment method changes (just update form, don't save)
  const handleToggle = (method: PaymentToggleKey, value: boolean) => {
    // If disabling orders, also disable all payment methods in the form
    if (method === 'can_order' && !value) {
      paymentForm.setValue('can_order', false, { shouldDirty: true, shouldValidate: true })
      paymentForm.setValue('can_pay_table', false, { shouldDirty: true, shouldValidate: true })
      paymentForm.setValue('can_pay_card', false, { shouldDirty: true, shouldValidate: true })
      paymentForm.setValue('can_pay_cash', false, { shouldDirty: true, shouldValidate: true })
    } else {
      paymentForm.setValue(method, value, { shouldDirty: true, shouldValidate: true })
    }
  }

  // Handle save
  const handleSave = async () => {
    if (!restaurantId) return

    const formData = paymentForm.getValues()

    // If disabling orders, show confirmation because it will also disable payment methods
    if (!formData.can_order) {
      const hasActivePayments = formData.can_pay_table ||
                                formData.can_pay_card ||
                                formData.can_pay_cash

      if (hasActivePayments) {
        const confirmed = window.confirm(t('payments.confirmDisable'))
        if (!confirmed) return
      }
    }

    try {
      // If disabling orders, also disable all payment methods
      if (!formData.can_order) {
        await updateRestaurantPaymentSettings.mutateAsync({
          restaurantId,
          can_order: false,
          can_pay_table: false,
          can_pay_card: false,
          can_pay_cash: false,
          skip_delivered_step: formData.skip_delivered_step,
          auto_send_orders_without_confirmation:
            formData.auto_send_orders_without_confirmation,
          table_session_bill_mode: formData.table_session_bill_mode,
        })
        toast.success(t('payments.success.ordersDisabled'))
      } else {
        await updateRestaurantPaymentSettings.mutateAsync({
          restaurantId,
          ...formData
        })
        toast.success(t('payments.success.updated'))
      }
    } catch (error) {
      console.error("Error updating settings:", error)
      toast.error(t('payments.error.update'))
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
  if (!restaurantPaymentSettings) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center space-y-4">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-foreground">{msg("Ningún restaurante seleccionado")}</h2>
          <p className="text-gray-600 dark:text-muted-foreground">
            {msg("Selecciona un restaurante en el menú para ver su configuración.")}
          </p>
        </div>
      </div>
    )
  }

  // Handle case where restaurant data is not loaded yet
  if (!restaurantPaymentSettings) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center space-y-4">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-foreground">{msg("Restaurante no encontrado")}</h2>
          <p className="text-gray-600 dark:text-muted-foreground">
            {msg("No se pudo cargar el restaurante. Prueba a seleccionar otro.")}
          </p>
        </div>
      </div>
    )
  }
  return (
    <TooltipProvider delayDuration={200}>
      <div className="space-y-6">
        {/* Orders and Payment Configuration */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg font-semibold">{t('payments.title')}</CardTitle>
            <CardDescription>
              {t('payments.description')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Ordering */}
            <div>
              <h3 className="text-sm font-medium text-gray-900 dark:text-foreground mb-3">{t('payments.orders.title')}</h3>
              <div className="flex items-center justify-between p-4 border border-gray-200 dark:border-[var(--color-border)] rounded-lg hover:bg-gray-50/50 dark:hover:bg-[var(--color-muted)] transition-colors">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-gray-100 dark:bg-[var(--color-muted)] flex items-center justify-center">
                    <ShoppingBag className="h-5 w-5 text-gray-700 dark:text-foreground" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-1.5">
                      <div className="font-medium text-sm">{t('payments.orders.canOrder.label')}</div>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button type="button" className="inline-flex">
                            <HelpCircle className="h-3.5 w-3.5 text-gray-400 dark:text-muted-foreground hover:text-gray-600 dark:hover:text-foreground transition-colors" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-xs bg-gray-900 dark:bg-[var(--color-card)] text-white dark:text-foreground border-gray-800 dark:border-[var(--color-border)]">
                          <p className="text-xs">{t('payments.orders.canOrder.tooltip')}</p>
                        </TooltipContent>
                      </Tooltip>
                    </div>
                    <div className="text-xs text-muted-foreground">{t('payments.orders.canOrder.description')}</div>
                  </div>
                </div>
                <Switch
                  checked={paymentForm.watch('can_order')}
                  onCheckedChange={(checked) => handleToggle('can_order', checked)}
                  disabled={isUpdatingPayment}
                />
              </div>

              {/* Skip Delivered Step */}
              <div className="flex items-center justify-between p-4 border border-gray-200 dark:border-[var(--color-border)] rounded-lg hover:bg-gray-50/50 dark:hover:bg-[var(--color-muted)] transition-colors">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-gray-100 dark:bg-[var(--color-muted)] flex items-center justify-center">
                    <SkipForward className="h-5 w-5 text-gray-700 dark:text-foreground" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-1.5">
                      <div className="font-medium text-sm">{t('payments.orders.skipDelivered.label')}</div>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button type="button" className="inline-flex">
                            <HelpCircle className="h-3.5 w-3.5 text-gray-400 dark:text-muted-foreground hover:text-gray-600 dark:hover:text-foreground transition-colors" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-xs bg-gray-900 dark:bg-[var(--color-card)] text-white dark:text-foreground border-gray-800 dark:border-[var(--color-border)]">
                          <p className="text-xs">{t('payments.orders.skipDelivered.tooltip')}</p>
                        </TooltipContent>
                      </Tooltip>
                    </div>
                    <div className="text-xs text-muted-foreground">{t('payments.orders.skipDelivered.description')}</div>
                  </div>
                </div>
                <Switch
                  checked={paymentForm.watch('skip_delivered_step') ?? true}
                  onCheckedChange={(checked) => handleToggle('skip_delivered_step', checked)}
                  disabled={isUpdatingPayment}
                />
              </div>

              {/* Auto-send without manual confirmation */}
              <div className="flex items-center justify-between p-4 border border-gray-200 dark:border-[var(--color-border)] rounded-lg hover:bg-gray-50/50 dark:hover:bg-[var(--color-muted)] transition-colors">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-gray-100 dark:bg-[var(--color-muted)] flex items-center justify-center">
                    <MousePointerClick className="h-5 w-5 text-gray-700 dark:text-foreground" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-1.5">
                      <div className="font-medium text-sm">{t('payments.orders.autoSend.label')}</div>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button type="button" className="inline-flex">
                            <HelpCircle className="h-3.5 w-3.5 text-gray-400 dark:text-muted-foreground hover:text-gray-600 dark:hover:text-foreground transition-colors" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-xs bg-gray-900 dark:bg-[var(--color-card)] text-white dark:text-foreground border-gray-800 dark:border-[var(--color-border)]">
                          <p className="text-xs">{t('payments.orders.autoSend.tooltip')}</p>
                        </TooltipContent>
                      </Tooltip>
                    </div>
                    <div className="text-xs text-muted-foreground">{t('payments.orders.autoSend.description')}</div>
                  </div>
                </div>
                <Switch
                  checked={paymentForm.watch('auto_send_orders_without_confirmation') ?? false}
                  onCheckedChange={(checked) => handleToggle('auto_send_orders_without_confirmation', checked)}
                  disabled={isUpdatingPayment}
                />
              </div>

              {/* Table session bill display mode */}
              <div className="p-4 border border-gray-200 dark:border-[var(--color-border)] rounded-lg">
                <div className="flex items-start gap-3">
                  <div className="h-10 w-10 rounded-lg bg-gray-100 dark:bg-[var(--color-muted)] flex items-center justify-center shrink-0">
                    <Receipt className="h-5 w-5 text-gray-700 dark:text-foreground" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <div className="font-medium text-sm">
                        {t('payments.orders.tableSessionBillMode.label')}
                      </div>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button type="button" className="inline-flex">
                            <HelpCircle className="h-3.5 w-3.5 text-gray-400 dark:text-muted-foreground hover:text-gray-600 dark:hover:text-foreground transition-colors" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-xs bg-gray-900 dark:bg-[var(--color-card)] text-white dark:text-foreground border-gray-800 dark:border-[var(--color-border)]">
                          <p className="text-xs">{t('payments.orders.tableSessionBillMode.tooltip')}</p>
                        </TooltipContent>
                      </Tooltip>
                    </div>
                    <div className="text-xs text-muted-foreground mb-3">
                      {t('payments.orders.tableSessionBillMode.description')}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <Button
                        type="button"
                        variant={
                          paymentForm.watch('table_session_bill_mode') === "separate_orders"
                            ? "default"
                            : "outline"
                        }
                        className={cn(
                          "justify-start h-10",
                          paymentForm.watch('table_session_bill_mode') === "separate_orders" &&
                            "bg-tasteo-gray hover:bg-tasteo-gray text-white"
                        )}
                        onClick={() =>
                          paymentForm.setValue(
                            'table_session_bill_mode',
                            "separate_orders",
                            { shouldDirty: true, shouldValidate: true }
                          )
                        }
                        disabled={isUpdatingPayment}
                      >
                        {t('payments.orders.tableSessionBillMode.separateOrders')}
                      </Button>
                      <Button
                        type="button"
                        variant={
                          paymentForm.watch('table_session_bill_mode') === "combined_bill"
                            ? "default"
                            : "outline"
                        }
                        className={cn(
                          "justify-start h-10",
                          paymentForm.watch('table_session_bill_mode') === "combined_bill" &&
                            "bg-tasteo-gray hover:bg-tasteo-gray text-white"
                        )}
                        onClick={() =>
                          paymentForm.setValue(
                            'table_session_bill_mode',
                            "combined_bill",
                            { shouldDirty: true, shouldValidate: true }
                          )
                        }
                        disabled={isUpdatingPayment}
                      >
                        {t('payments.orders.tableSessionBillMode.combinedBill')}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

          {/* Payment Methods */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-medium text-gray-900 dark:text-foreground">{t('payments.paymentMethods.title')}</h3>
              {!paymentForm.watch('can_order') && (
                <span className="text-xs text-gray-600 dark:text-muted-foreground bg-gray-100 dark:bg-[var(--color-muted)] px-2 py-1 rounded font-medium">
                  {t('payments.paymentMethods.requiresOrders')}
                </span>
              )}
            </div>

            {!paymentForm.watch('can_order') && (
              <div className="mb-3 p-3 bg-gray-50 dark:bg-[var(--color-muted)] border border-gray-200 dark:border-[var(--color-border)] rounded-lg">
                <p className="text-xs text-gray-700 dark:text-muted-foreground">
                  {t('payments.paymentMethods.disabledNotice')}
                </p>
              </div>
            )}

            <div className={cn(
              "grid gap-3 transition-opacity",
              !paymentForm.watch('can_order') && "opacity-50"
            )}>
              {/* Pay from Table */}
              <div className={cn(
                "flex items-center justify-between p-4 border border-gray-200 dark:border-[var(--color-border)] rounded-lg transition-colors",
                paymentForm.watch('can_order') && "hover:bg-gray-50/50 dark:hover:bg-[var(--color-muted)]"
              )}>
                <div className="flex items-center gap-3">
                  <div className={cn(
                    "h-10 w-10 rounded-lg bg-gray-100 dark:bg-[var(--color-muted)] flex items-center justify-center",
                    !paymentForm.watch('can_order') && "opacity-50"
                  )}>
                    <CreditCard className="h-5 w-5 text-gray-700 dark:text-foreground" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-1.5">
                      <div className="font-medium text-sm">{t('payments.paymentMethods.payFromTable.label')}</div>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button type="button" className="inline-flex">
                            <HelpCircle className="h-3.5 w-3.5 text-gray-400 dark:text-muted-foreground hover:text-gray-600 dark:hover:text-foreground transition-colors" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-xs bg-gray-900 dark:bg-[var(--color-card)] text-white dark:text-foreground border-gray-800 dark:border-[var(--color-border)]">
                          <p className="text-xs">{t('payments.paymentMethods.payFromTable.tooltip')}</p>
                        </TooltipContent>
                      </Tooltip>
                    </div>
                    <div className="text-xs text-muted-foreground">{t('payments.paymentMethods.payFromTable.description')}</div>
                  </div>
                </div>
                <Switch
                  checked={paymentForm.watch('can_pay_table')}
                  onCheckedChange={(checked) => handleToggle('can_pay_table', checked)}
                  disabled={isUpdatingPayment || !paymentForm.watch('can_order')}
                />
              </div>

              {/* Credit Card: needs Stripe */}
              {onlinePayments && (
                <div className={cn(
                  "flex items-center justify-between p-4 border border-gray-200 dark:border-[var(--color-border)] rounded-lg transition-colors",
                  paymentForm.watch('can_order') && "hover:bg-gray-50/50 dark:hover:bg-[var(--color-muted)]"
                )}>
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      "h-10 w-10 rounded-lg bg-gray-100 dark:bg-[var(--color-muted)] flex items-center justify-center",
                      !paymentForm.watch('can_order') && "opacity-50"
                    )}>
                      <CreditCard className="h-5 w-5 text-gray-700 dark:text-foreground" />
                    </div>
                    <div>
                      <div className="font-medium text-sm">{t('payments.paymentMethods.creditCard.label')}</div>
                      <div className="text-xs text-muted-foreground">{t('payments.paymentMethods.creditCard.description')}</div>
                    </div>
                  </div>
                  <Switch
                    checked={paymentForm.watch('can_pay_card')}
                    onCheckedChange={(checked) => handleToggle('can_pay_card', checked)}
                    disabled={isUpdatingPayment || !paymentForm.watch('can_order')}
                  />
                </div>
              )}

              {/* Cash */}
              <div className={cn(
                "flex items-center justify-between p-4 border border-gray-200 dark:border-[var(--color-border)] rounded-lg transition-colors",
                paymentForm.watch('can_order') && "hover:bg-gray-50/50 dark:hover:bg-[var(--color-muted)]"
              )}>
                <div className="flex items-center gap-3">
                  <div className={cn(
                    "h-10 w-10 rounded-lg bg-gray-100 dark:bg-[var(--color-muted)] flex items-center justify-center",
                    !paymentForm.watch('can_order') && "opacity-50"
                  )}>
                    <Receipt className="h-5 w-5 text-gray-700 dark:text-foreground" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-1.5">
                      <div className="font-medium text-sm">{t('payments.paymentMethods.cash.label')}</div>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button type="button" className="inline-flex">
                            <HelpCircle className="h-3.5 w-3.5 text-gray-400 dark:text-muted-foreground hover:text-gray-600 dark:hover:text-foreground transition-colors" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-xs bg-gray-900 dark:bg-[var(--color-card)] text-white dark:text-foreground border-gray-800 dark:border-[var(--color-border)]">
                          <p className="text-xs">{t('payments.paymentMethods.cash.tooltip')}</p>
                        </TooltipContent>
                      </Tooltip>
                    </div>
                    <div className="text-xs text-muted-foreground">{t('payments.paymentMethods.cash.description')}</div>
                  </div>
                </div>
                <Switch
                  checked={paymentForm.watch('can_pay_cash')}
                  onCheckedChange={(checked) => handleToggle('can_pay_cash', checked)}
                  disabled={isUpdatingPayment || !paymentForm.watch('can_order')}
                />
              </div>
            </div>
          </div>

          {/* Save Button */}
          <div className="flex justify-end pt-4 border-t border-gray-200 dark:border-[var(--color-border)]">
            <Button
              type="button"
              onClick={handleSave}
              disabled={isUpdatingPayment || !paymentForm.formState.isDirty}
              size="lg"
              className="flex items-center gap-2 bg-tasteo-gray hover:bg-tasteo-gray text-white min-w-[140px]"
            >
              {isUpdatingPayment ? (
                <>
                  <Save className="h-4 w-4" />
                  {t('payments.saving')}
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  {t('payments.save')}
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Stripe Connect Section */}
      {onlinePayments && (
        <div
          ref={stripeCardRef}
          className={cn(
            "transition-all duration-500"
          )}
        >
          <Card className={cn(
            highlightStripe && "ring-2 ring-gray-200 dark:ring-[var(--color-border)] shadow-md"
          )}>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg font-semibold">{t('payments.stripe.title')}</CardTitle>
              <CardDescription>
                {t('payments.stripe.description')}
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4">
              {restaurantPaymentSettings && restaurantId && (
                <EmbeddedConnectOnboarding
                  restaurantId={restaurantId}
                />
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
    </TooltipProvider>
  )
}

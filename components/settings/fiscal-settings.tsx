"use client"

import { useServices } from "@/lib/hooks/use-services"
import { useEffect, useState, forwardRef, useImperativeHandle, useCallback, useMemo } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { useTranslations } from "next-intl"
import { FileText, Loader2, AlertTriangle } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { isValidSpanishNif } from "@/convex/lib/spanishNif"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { useFiscalSettings, useUpdateFiscalSettings } from "@/lib/hooks/use-fiscal-settings"

// Ref interface for parent component to call save
export interface FiscalSettingsRef {
  save: () => Promise<void>
  isDirty: () => boolean
}

interface FiscalSettingsProps {
  onDirtyChange?: (isDirty: boolean) => void
}

// Common Spanish VAT rates for hospitality
const VAT_RATES = ["4", "10", "21"]

// Zod schema for fiscal settings form validation
const createFiscalSettingsSchema = (t: (key: string) => string) => z.object({
  nif: z.string()
    .min(1, t('validation.nifRequired'))
    .refine(isValidSpanishNif, t('validation.nifInvalid')),
  legal_name: z.string().min(1, t('validation.legalNameRequired')),
  fiscal_address: z.string().min(1, t('validation.addressRequired')),
  fiscal_city: z.string().min(1, t('validation.cityRequired')),
  fiscal_postal_code: z.string().min(1, t('validation.postalCodeRequired')),
  fiscal_province: z.string().optional(),
  default_vat_rate: z.string(),
  business_day_start_hour: z.string(),
  invoicing_enabled: z.boolean(),
})

export type FiscalSettingsFormValues = z.infer<ReturnType<typeof createFiscalSettingsSchema>>

export const FiscalSettings = forwardRef<FiscalSettingsRef, FiscalSettingsProps>(
  function FiscalSettings({ onDirtyChange }, ref) {
  const t = useTranslations('settings.fiscal')
  const { invoicing: invoicingInstalled } = useServices()
  const { selectedRestaurant } = useRestaurantStore()
  const { fiscalSettings, isLoading } = useFiscalSettings(selectedRestaurant?._id)
  const { mutateAsync: updateFiscalSettings } = useUpdateFiscalSettings()

  // Track if invoicing has ever been enabled (to show irreversibility warning)
  const [hasInvoicingBeenEnabled, setHasInvoicingBeenEnabled] = useState(false)

  const schema = useMemo(() => createFiscalSettingsSchema(t), [t])
  const form = useForm<FiscalSettingsFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      nif: "",
      legal_name: "",
      fiscal_address: "",
      fiscal_city: "",
      fiscal_postal_code: "",
      fiscal_province: "",
      default_vat_rate: "10",
      business_day_start_hour: "6",
      invoicing_enabled: false,
    },
  })

  // Update form when data loads
  useEffect(() => {
    if (fiscalSettings) {
      form.reset({
        nif: fiscalSettings.nif || "",
        legal_name: fiscalSettings.legal_name || "",
        fiscal_address: fiscalSettings.fiscal_address || "",
        fiscal_city: fiscalSettings.fiscal_city || "",
        fiscal_postal_code: fiscalSettings.fiscal_postal_code || "",
        fiscal_province: fiscalSettings.fiscal_province || "",
        default_vat_rate: fiscalSettings.default_vat_rate?.toString() || "10",
        business_day_start_hour: String(fiscalSettings.business_day_start_hour ?? 6),
        invoicing_enabled: fiscalSettings.invoicing_enabled || false,
      })

      // Track if invoicing was already enabled
      if (fiscalSettings.invoicing_enabled) {
        setHasInvoicingBeenEnabled(true)
      }
    }
  }, [fiscalSettings, form])

  // Notify parent of dirty state changes
  useEffect(() => {
    onDirtyChange?.(form.formState.isDirty)
  }, [form.formState.isDirty, onDirtyChange])

  // Save function to be called by parent
  const saveSettings = useCallback(async () => {
    const data = form.getValues()
    if (!selectedRestaurant?._id) {
      throw new Error(t('error.noRestaurant'))
    }

    const isValid = await form.trigger()
    if (!isValid) {
      throw new Error('Validation failed')
    }

    await updateFiscalSettings({
      restaurantId: selectedRestaurant._id,
      nif: data.nif.toUpperCase(),
      legal_name: data.legal_name,
      fiscal_address: data.fiscal_address,
      fiscal_city: data.fiscal_city,
      fiscal_postal_code: data.fiscal_postal_code,
      fiscal_province: data.fiscal_province || undefined,
      default_vat_rate: parseFloat(data.default_vat_rate),
      business_day_start_hour: parseInt(data.business_day_start_hour, 10),
      invoicing_enabled: data.invoicing_enabled,
    })

    // Track that invoicing has been enabled
    if (data.invoicing_enabled) {
      setHasInvoicingBeenEnabled(true)
    }

    // Reset form dirty state after successful save
    form.reset(data)
  }, [form, selectedRestaurant, updateFiscalSettings, t])

  // Expose methods to parent via ref
  useImperativeHandle(ref, () => ({
    save: saveSettings,
    isDirty: () => form.formState.isDirty,
  }), [form, saveSettings])

  // Watch the invoicing_enabled field
  const invoicingEnabled = form.watch("invoicing_enabled")

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin" />
        </CardContent>
      </Card>
    )
  }

  if (!selectedRestaurant) {
    return null
  }

  return (
    <Form {...form}>
      <form className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              {t('title')}
            </CardTitle>
            <CardDescription>
              {t('description')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {!invoicingInstalled && (
              <Alert>
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>{t('installationOff')}</AlertDescription>
              </Alert>
            )}

            {/* Enable Invoicing Toggle */}
            <div className={invoicingInstalled ? "flex items-center justify-between p-4 border rounded-lg bg-muted/50" : "hidden"}>
              <div className="space-y-0.5">
                <FormLabel className="text-base">{t('enableInvoicing')}</FormLabel>
                <FormDescription>
                  {t('enableInvoicingDescription')}
                </FormDescription>
              </div>
              <FormField
                control={form.control}
                name="invoicing_enabled"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        disabled={hasInvoicingBeenEnabled && fiscalSettings?.invoicing_enabled}
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
            </div>

            {/* Warning when enabling invoicing for the first time */}
            {invoicingEnabled && !hasInvoicingBeenEnabled && (
              <Alert variant="destructive" className="bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-900/20 dark:border-amber-800 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>
                  {t('enableWarning')}
                </AlertDescription>
              </Alert>
            )}

            {/* Fiscal Data Form Fields */}
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <FormField
                control={form.control}
                name="nif"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('nif')}</FormLabel>
                    <FormControl>
                      <Input
                        placeholder={t('nifPlaceholder')}
                        {...field}
                        onChange={(e) => field.onChange(e.target.value.toUpperCase())}
                      />
                    </FormControl>
                    <FormDescription>
                      {t('nifHelper')}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="legal_name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('legalName')}</FormLabel>
                    <FormControl>
                      <Input placeholder={t('legalNamePlaceholder')} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="fiscal_address"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fiscalAddress')}</FormLabel>
                  <FormControl>
                    <Input placeholder={t('fiscalAddressPlaceholder')} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <FormField
                control={form.control}
                name="fiscal_city"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fiscalCity')}</FormLabel>
                    <FormControl>
                      <Input placeholder={t('fiscalCityPlaceholder')} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="fiscal_postal_code"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fiscalPostalCode')}</FormLabel>
                    <FormControl>
                      <Input placeholder={t('fiscalPostalCodePlaceholder')} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="fiscal_province"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fiscalProvince')}</FormLabel>
                    <FormControl>
                      <Input placeholder={t('fiscalProvincePlaceholder')} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="default_vat_rate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('defaultVatRate')}</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder={t('selectVatRate')} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {VAT_RATES.map((rate) => (
                        <SelectItem key={rate} value={rate}>
                          {t(`vatRates.${rate}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormDescription>
                    {t('vatRateDescription')}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="business_day_start_hour"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('businessDayStart')}</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {Array.from({ length: 13 }, (_, hour) => (
                        <SelectItem key={hour} value={String(hour)}>
                          {`${String(hour).padStart(2, '0')}:00`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormDescription>{t('businessDayStartDescription')}</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>
      </form>

      {/* Audit Tools Section - Temporarily disabled
      {canSeeAuditTools && fiscalSettings?.invoicing_enabled && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5" />
              {t('audit.title')}
            </CardTitle>
            <CardDescription>
              {t('audit.description')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="p-4 border rounded-lg bg-gray-50 dark:bg-gray-900">
              <div className="flex flex-col gap-4">
                <div>
                  <h4 className="font-medium text-sm">{t('audit.validation.title')}</h4>
                  <p className="text-sm text-muted-foreground">
                    {t('audit.validation.description')}
                  </p>
                </div>

                {validationResult && (
                  <div className={`p-3 rounded-lg ${
                    validationResult.valid
                      ? 'bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800'
                      : 'bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800'
                  }`}>
                    <div className="flex items-center gap-2">
                      {validationResult.valid ? (
                        <CheckCircle className="h-5 w-5 text-green-600 dark:text-green-400" />
                      ) : (
                        <XCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
                      )}
                      <span className={`font-medium ${
                        validationResult.valid
                          ? 'text-green-800 dark:text-green-200'
                          : 'text-red-800 dark:text-red-200'
                      }`}>
                        {validationResult.valid
                          ? t('audit.validation.success', { count: validationResult.checkedCount })
                          : t('audit.validation.error', { count: validationResult.errors.length })
                        }
                      </span>
                    </div>

                    {!validationResult.valid && validationResult.errors.length > 0 && (
                      <ul className="mt-2 ml-7 space-y-1 text-sm text-red-700 dark:text-red-300">
                        {validationResult.errors.slice(0, 5).map((error, index) => (
                          <li key={index}>
                            {t('audit.validation.errorDetail', { number: error.invoiceNumber, error: error.error })}
                          </li>
                        ))}
                        {validationResult.errors.length > 5 && (
                          <li className="italic">
                            ...y {validationResult.errors.length - 5} más
                          </li>
                        )}
                      </ul>
                    )}

                    {validationResult.lastValidated && (
                      <p className="mt-2 text-xs text-muted-foreground ml-7">
                        {t('audit.validation.lastValidated', {
                          date: validationResult.lastValidated.toLocaleString('es-ES')
                        })}
                      </p>
                    )}
                  </div>
                )}

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleValidateChain}
                  disabled={isValidating || isChainLoading}
                  className="w-fit"
                >
                  {isValidating || isChainLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      {t('audit.validation.verifying')}
                    </>
                  ) : (
                    <>
                      <Shield className="h-4 w-4 mr-2" />
                      {t('audit.validation.button')}
                    </>
                  )}
                </Button>
              </div>
            </div>

            <div className="p-4 border rounded-lg bg-gray-50 dark:bg-gray-900">
              <div className="flex flex-col gap-4">
                <div>
                  <h4 className="font-medium text-sm">{t('audit.export.title')}</h4>
                  <p className="text-sm text-muted-foreground">
                    {t('audit.export.description')}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1">
                      {t('audit.export.startDate')}
                    </label>
                    <Input
                      type="date"
                      value={exportStartDate}
                      onChange={(e) => setExportStartDate(e.target.value)}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">
                      {t('audit.export.endDate')}
                    </label>
                    <Input
                      type="date"
                      value={exportEndDate}
                      onChange={(e) => setExportEndDate(e.target.value)}
                      className="w-full"
                    />
                  </div>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleExport}
                  disabled={isExporting || isExportLoading || !exportStartDate || !exportEndDate}
                  className="w-fit"
                >
                  {isExporting || isExportLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      {t('audit.export.exporting')}
                    </>
                  ) : (
                    <>
                      <Download className="h-4 w-4 mr-2" />
                      {t('audit.export.button')}
                    </>
                  )}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
      */}
    </Form>
  )
})

"use client"

import { useEffect, forwardRef, useImperativeHandle, useCallback } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { useTranslations } from "next-intl"
import { Package, Loader2 } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel } from "@/components/ui/form"
import { Switch } from "@/components/ui/switch"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { useInventorySettings, useUpdateInventorySettings } from "@/lib/hooks/use-inventory-settings"

// Ref interface for parent component to call save
export interface InventorySettingsRef {
  save: () => Promise<void>
  isDirty: () => boolean
}

interface InventorySettingsProps {
  onDirtyChange?: (isDirty: boolean) => void
}

// Zod schema for inventory settings form validation
const inventorySettingsSchema = z.object({
  inventory_enabled: z.boolean(),
  inventory_auto_deduct: z.boolean(),
  inventory_low_stock_alerts: z.boolean(),
  inventory_auto_86: z.boolean(),
})

export type InventorySettingsFormValues = z.infer<typeof inventorySettingsSchema>

export const InventorySettings = forwardRef<InventorySettingsRef, InventorySettingsProps>(
  function InventorySettings({ onDirtyChange }, ref) {
  const t = useTranslations('settings.inventory')
  const { selectedRestaurant } = useRestaurantStore()
  const { inventorySettings, isLoading } = useInventorySettings(selectedRestaurant?._id)
  const { mutateAsync: updateInventorySettings } = useUpdateInventorySettings()

  const form = useForm<InventorySettingsFormValues>({
    resolver: zodResolver(inventorySettingsSchema),
    defaultValues: {
      inventory_enabled: false,
      inventory_auto_deduct: false,
      inventory_low_stock_alerts: false,
      inventory_auto_86: false,
    },
  })

  // Update form when data loads
  useEffect(() => {
    if (inventorySettings) {
      form.reset({
        inventory_enabled: inventorySettings.inventory_enabled ?? false,
        inventory_auto_deduct: inventorySettings.inventory_auto_deduct ?? false,
        inventory_low_stock_alerts: inventorySettings.inventory_low_stock_alerts ?? false,
        inventory_auto_86: inventorySettings.inventory_auto_86 ?? false,
      })
    }
  }, [inventorySettings, form])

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

    await updateInventorySettings({
      restaurantId: selectedRestaurant._id,
      inventory_enabled: data.inventory_enabled,
      inventory_auto_deduct: data.inventory_auto_deduct,
      inventory_low_stock_alerts: data.inventory_low_stock_alerts,
      inventory_auto_86: data.inventory_auto_86,
    })

    // Reset form dirty state after successful save
    form.reset(data)
  }, [form, selectedRestaurant, updateInventorySettings, t])

  // Expose methods to parent via ref
  useImperativeHandle(ref, () => ({
    save: saveSettings,
    isDirty: () => form.formState.isDirty,
  }), [form, saveSettings])

  // Watch the inventory_enabled field to conditionally show other toggles
  const inventoryEnabled = form.watch("inventory_enabled")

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
              <Package className="h-5 w-5" />
              {t('title')}
            </CardTitle>
            <CardDescription>
              {t('description')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Enable Inventory Toggle */}
            <div className="flex items-center justify-between p-4 border rounded-lg bg-muted/50">
              <div className="space-y-0.5">
                <FormLabel className="text-base">{t('enableInventory')}</FormLabel>
                <FormDescription>
                  {t('enableInventoryDescription')}
                </FormDescription>
              </div>
              <FormField
                control={form.control}
                name="inventory_enabled"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
            </div>

            {/* Conditional toggles - only visible when inventory_enabled is true */}
            {inventoryEnabled && (
              <>
                {/* Auto Deduct Toggle */}
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base">{t('autoDeduct')}</FormLabel>
                    <FormDescription>
                      {t('autoDeductDescription')}
                    </FormDescription>
                  </div>
                  <FormField
                    control={form.control}
                    name="inventory_auto_deduct"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <Switch
                            checked={field.value}
                            onCheckedChange={field.onChange}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </div>

                {/* Low Stock Alerts Toggle */}
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base">{t('lowStockAlerts')}</FormLabel>
                    <FormDescription>
                      {t('lowStockAlertsDescription')}
                    </FormDescription>
                  </div>
                  <FormField
                    control={form.control}
                    name="inventory_low_stock_alerts"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <Switch
                            checked={field.value}
                            onCheckedChange={field.onChange}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </div>

                {/* Auto-86 Toggle */}
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base">{t('auto86')}</FormLabel>
                    <FormDescription>
                      {t('auto86Description')}
                    </FormDescription>
                  </div>
                  <FormField
                    control={form.control}
                    name="inventory_auto_86"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <Switch
                            checked={field.value}
                            onCheckedChange={field.onChange}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </form>
    </Form>
  )
})

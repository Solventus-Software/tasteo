import { z } from "zod"

// Form schemas
export const operatingHoursSchema = z.object({
  hours: z.array(z.object({
    day_of_week: z.number().min(0).max(6),
    open_time: z.string().optional().or(z.literal("")),
    close_time: z.string().optional().or(z.literal("")),
    is_closed: z.boolean(),
    is_24_hours: z.boolean(),
  }))
})

export const notificationPreferencesSchema = z.object({
  push: z.boolean(),
  email: z.boolean(),
})

export const fiscalConfigurationSchema = z.object({
  currency: z.string().optional(),
  tax_rate: z.number().min(0).max(100).optional(),
  vat_number: z.string().optional(),
  commercial_registry: z.string().optional(),
})

// Inferred types
export type OperatingHoursFormData = z.infer<typeof operatingHoursSchema>
export type NotificationPreferencesFormData = z.infer<typeof notificationPreferencesSchema>
export type FiscalConfigurationFormData = z.infer<typeof fiscalConfigurationSchema>

// Component props types - now minimal since components fetch their own data
export type RestaurantSettingsProps = Record<string, never>

export type NotificationSettingsProps = Record<string, never>

export type PaymentSettingsProps = Record<string, never>

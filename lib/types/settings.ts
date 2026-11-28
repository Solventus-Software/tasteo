import { z } from "zod"

// Restaurant General Settings
export const createRestaurantGeneralSettingsSchema = (t: (key: string) => string) => z.object({
  name: z.string().min(1, t('validation.nameRequired')),
  slug: z.string().min(1, t('validation.slugRequired')),
  description: z.string().nullish(),
  address: z.string().min(1, t('validation.addressRequired')),
  city: z.string().min(1, t('validation.cityRequired')),
  province: z.string().nullish(),
  postal_code: z.string().min(1, t('validation.postalCodeRequired')),
  country: z.string().min(1, t('validation.countryRequired')),
  phone: z.string().nullish(), // Changed from .optional() to .nullish() to accept null from DB
  email: z.string().email(t('validation.emailInvalid')).or(z.literal("")).nullish(),
  website: z.string().url(t('validation.urlInvalid')).or(z.literal("")).nullish(), // Allow empty string or valid URL
  can_order: z.boolean().optional(), // Optional - managed by payment settings
  can_pay_table: z.boolean().optional(), // Optional - managed by payment settings
  supported_languages: z.array(z.string()).optional(),
  default_language: z.string().optional(),
})

export const operatingHoursSchema = z.object({
  day_of_week: z.number().min(0).max(6),
  open_time: z.string().nullable().optional().transform(val => val === "" || val === null ? undefined : val),
  close_time: z.string().nullable().optional().transform(val => val === "" || val === null ? undefined : val),
  is_closed: z.boolean().default(false),
  is_24_hours: z.boolean().default(false),
})

// Personalization Settings
export const personalizationSettingsSchema = z.object({
  logo_url: z.string().optional(),
  cover_image_url: z.string().optional(),
  brand_color: z.string().optional(),
})

export const paymentSettingsSchema = z.object({
  can_order: z.boolean(),
  can_pay_cash: z.boolean(),
  can_pay_card: z.boolean(),
  can_pay_table: z.boolean(),
  skip_delivered_step: z.boolean().optional(),
  auto_send_orders_without_confirmation: z.boolean().optional(),
  table_session_bill_mode: z
    .enum(["separate_orders", "combined_bill"])
    .optional(),
  //stripe_connect_account_id: z.string().optional(),
  //stripe_connect_onboarding_complete: z.boolean().default(false),
  //stripe_connect_charges_enabled: z.boolean().default(false),
  //stripe_connect_payouts_enabled: z.boolean().default(false),
  //stripe_connect_details_submitted: z.boolean().default(false),
  //stripe_connect_requirements_currently_due: z.array(z.string()).optional(),
  //stripe_connect_requirements_eventually_due: z.array(z.string()).optional(),
  //stripe_connect_country: z.string().optional(),
  //stripe_connect_default_currency: z.string().optional(),
  //stripe_connect_updated_at: z.string().optional(),
})

export type RestaurantGeneralSettings = z.infer<ReturnType<typeof createRestaurantGeneralSettingsSchema>>
export type OperatingHours = z.infer<typeof operatingHoursSchema>
export type PersonalizationSettings = z.infer<typeof personalizationSettingsSchema>
export type PaymentSettings = z.infer<typeof paymentSettingsSchema>

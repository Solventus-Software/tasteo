import { z } from "zod"
import { FormData } from "@/components/onboarding/types"

// Custom validation functions
const phoneRegex = /^\+[1-9]\d{1,3}\s?[\d\s\-]{7,15}$/
const websiteRegex = /^.+\..+$/

type Translate = (key: string) => string

// `t` reads the `onboarding.validation` messages
const createOnboardingSchema = (t: Translate) => z.object({
  // Step 1: Restaurant Information
  restaurantName: z
    .string()
    .min(2, t('nameMin'))
    .max(100, t('nameMax'))
    .trim(),
  
  description: z
    .string()
    .min(10, t('descriptionMin'))
    .max(500, t('descriptionMax'))
    .trim(),
  
  phone: z
    .string()
    .optional()
    .refine((val) => {
      if (!val) return true // Optional field
      return phoneRegex.test(val)
    }, t('phoneInvalid')),
  
  email: z
    .string()
    .email(t('emailInvalid'))
    .min(1, t('emailRequired')),
  
  website: z
    .string()
    .optional()
    .refine((val) => {
      if (!val) return true // Optional field
      // Allow URLs with or without protocol, but require valid domain structure
      return websiteRegex.test(val)
    }, t('websiteInvalid')),
  
  // Step 2: Location and Hours
  address: z
    .string()
    .min(5, t('addressMin'))
    .max(200, t('addressMax')),
  
  country: z
    .string()
    .min(1, t('countryRequired')),
  
  province: z
    .string()
    .min(1, t('provinceRequired')),
  
  city: z
    .string()
    .min(2, t('cityMin'))
    .max(50, t('cityMax')),
  
  postalCode: z
    .string()
    .optional()
    .refine((val) => {
      if (!val) return true // Optional field
      return /^\d{5}$/.test(val)
    }, t('postalCodeInvalid')),
  
  operatingHours: z
    .array(z.object({
      day_of_week: z.number().min(0).max(6),
      open_time: z.string().optional().or(z.literal("")),
      close_time: z.string().optional().or(z.literal("")),
      is_closed: z.boolean(),
      is_24_hours: z.boolean(),
    }))
    .min(7, t('hoursAllDays'))
    .refine((hours) => {
      // At least one day must be open (not closed)
      return hours.some(day => !day.is_closed)
    }, {
      message: t('hoursOneOpen'),
    })
    .refine((hours) => {
      // For open days, validate times
      return hours.every(day => {
        if (day.is_closed) return true
        if (day.is_24_hours) return true
        if (!day.open_time || !day.close_time) return false
        // Check if closing time is after opening time
        const opening = new Date(`2000-01-01T${day.open_time}`)
        const closing = new Date(`2000-01-01T${day.close_time}`)
        return closing > opening
      })
    }, {
      message: t('hoursCloseAfterOpen'),
    }),
  
  // Staff (optional for now)
  staffMembers: z
    .array(z.object({
      name: z.string().min(1, t('staffNameRequired')),
      email: z.email(t('emailInvalid')),
      role: z.string().min(1, t('staffRoleRequired')),
      phone: z.string().optional(),
    }))
    .optional(),
})

export const validateStep1 = (data: FormData, t: Translate) => {
  const step1Schema = createOnboardingSchema(t).pick({
    restaurantName: true,
    description: true,
    phone: true,
    email: true,
    website: true,
  })
  
  return step1Schema.safeParse(data)
}

export const validateStep2 = (data: FormData, t: Translate) => {
  // Step 2: Location only
  const step2Schema = createOnboardingSchema(t).pick({
    address: true,
    city: true,
    country: true,
    province: true,
    postalCode: true,
  })
  
  return step2Schema.safeParse(data)
}

export const validateStep2Hours = (data: FormData, t: Translate) => {
  // Step 3: Operating Hours
  const step2HoursSchema = createOnboardingSchema(t).pick({
    operatingHours: true,
  })
  
  return step2HoursSchema.safeParse(data)
}


export const validateAllSteps = (data: FormData, t: Translate) => {
  // Validate all required fields for restaurant creation
  const allStepsSchema = createOnboardingSchema(t).pick({
    restaurantName: true,
    description: true,
    address: true,
    city: true,
    country: true,
    province: true,
    email: true,
    operatingHours: true,
  })
  
  return allStepsSchema.safeParse(data)
}

export type OnboardingFormData = z.infer<ReturnType<typeof createOnboardingSchema>> 
"use client"

import { useController, type Control, type FieldErrors } from "react-hook-form"
import * as z from "zod"
import { TranslationTabs, type TranslationData } from "../translations/translation-tabs"
import { type LanguageCode } from "@/lib/types/languages"

export const createItemSchema = (t: (key: string) => string) => z.object({
  name: z.string().min(1, t("validation.nameRequired")),
  description: z.string().optional(),
  price: z.number().min(0, t("validation.priceMin")),
  categoryId: z.string().min(1, t("validation.categoryRequired")),
  imageUrl: z.url(t("validation.invalidImageUrl")).optional().or(z.literal("")),
  preparationTime: z.number().min(0, t("validation.preparationTimeMin")).optional(),
  isAvailable: z.boolean(),
  isPopular: z.boolean(),
  isMenuOnly: z.boolean(),
  allergens: z.array(z.string()),
  dietaryRestrictions: z.array(z.string()),
  calories: z.number().min(0).optional(),
})

export type ItemFormData = z.infer<ReturnType<typeof createItemSchema>>

interface TranslationTabsWrapperProps {
  control: Control<ItemFormData>
  errors: FieldErrors<ItemFormData>
  translations: TranslationData[]
  onTranslationChange: (languageCode: LanguageCode, field: "name" | "description", value: string) => void
  onTranslationClear: (languageCode: LanguageCode) => void
  supportedLanguages: LanguageCode[]
  defaultLanguage: LanguageCode
}

export function TranslationTabsWrapper({
  control,
  errors,
  translations,
  onTranslationChange,
  onTranslationClear,
  supportedLanguages,
  defaultLanguage,
}: TranslationTabsWrapperProps) {
  const nameController = useController({ name: "name", control })
  const descriptionController = useController({ name: "description", control })

  return (
    <TranslationTabs
      defaultName={nameController.field.value}
      defaultDescription={descriptionController.field.value || ""}
      onDefaultNameChange={nameController.field.onChange}
      onDefaultDescriptionChange={descriptionController.field.onChange}
      defaultNameError={errors.name?.message}
      defaultDescriptionError={errors.description?.message}
      translations={translations}
      onTranslationChange={onTranslationChange}
      onTranslationClear={onTranslationClear}
      supportedLanguages={supportedLanguages}
      defaultLanguage={defaultLanguage}
      entityType="product"
    />
  )
}

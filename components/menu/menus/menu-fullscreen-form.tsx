"use client"

import { msg } from '@/lib/i18n/msg';
import { useEffect, useState, useCallback, useMemo } from "react"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { InsetInput } from "@/components/ui/inset-input"
import { InsetSelectNative } from "@/components/ui/inset-select-native"
import { CustomSelectOption } from "@/components/ui/custom-select"
import { Switch } from "@/components/ui/switch"
import { useForm, useController, type Control, type FieldErrors } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import * as z from "zod"
import { toast } from "sonner"
import { Doc } from "@/convex/_generated/dataModel"

type StructuredMenu = Doc<"structured_menus">
import { TranslationTabs, type TranslationData } from "../translations/translation-tabs"
import { useStructuredMenuWithTranslations, useBatchUpdateStructuredMenuTranslations } from "@/lib/hooks/use-structured-menu-translations"
import { useRestaurantGeneralSettings } from "@/lib/hooks/use-restaurant-settings"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { type LanguageCode, DEFAULT_LANGUAGE } from "@/lib/types/languages"
import { useTranslations } from 'next-intl'
import { centsToEuros } from '@/lib/utils/currency'

type StructuredMenuFormData = {
  name: string;
  description?: string;
  price: number;
  imageUrl?: string;
  kind: "fixed" | "selection";
  isActive: boolean;
}

interface MenuFullscreenFormProps {
  onClose: () => void
  editingMenu: StructuredMenu | null
  onCreateMenu: (data: StructuredMenuFormData) => Promise<StructuredMenu | void | null | undefined>
  onUpdateMenu: (id: string, data: StructuredMenuFormData) => Promise<void>
  isCreatingMenu: boolean
}

// Wrapper component to properly use react-hook-form controllers
function TranslationTabsWrapper({
  control,
  errors,
  translations,
  onTranslationChange,
  onTranslationClear,
  supportedLanguages,
  defaultLanguage,
}: {
  control: Control<StructuredMenuFormData>
  errors: FieldErrors<StructuredMenuFormData>
  translations: TranslationData[]
  onTranslationChange: (languageCode: LanguageCode, field: "name" | "description", value: string) => void
  onTranslationClear: (languageCode: LanguageCode) => void
  supportedLanguages: LanguageCode[]
  defaultLanguage: LanguageCode
}) {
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
      entityType="menu"
    />
  )
}

export function MenuFullscreenForm({
  onClose,
  editingMenu,
  onCreateMenu,
  onUpdateMenu,
  isCreatingMenu,
}: MenuFullscreenFormProps) {
  const t = useTranslations()
  const { selectedRestaurant } = useRestaurantStore()
  const { restaurant } = useRestaurantGeneralSettings()
  
  // Create schema with translated messages
  const structuredMenuSchema = z.object({
    name: z.string().min(1, t('menu.structuredMenus.form.nameRequired')),
    description: z.string().optional(),
    price: z.number().min(0, t('menu.structuredMenus.form.priceInvalid')),
    imageUrl: z.url(t('menu.structuredMenus.form.invalidImageUrl')).optional().or(z.literal("")),
    kind: z.enum(["fixed", "selection"]),
    isActive: z.boolean(),
  })

  // Translation management
  const [translations, setTranslations] = useState<TranslationData[]>([])
  const batchUpdateTranslations = useBatchUpdateStructuredMenuTranslations()

  // Fetch existing translations when editing
  const { translations: existingTranslations } = useStructuredMenuWithTranslations(
    editingMenu?._id || "",
    selectedRestaurant?._id || "",
  )

  // Get supported languages from restaurant settings
  const supportedLanguages = (restaurant?.supported_languages as LanguageCode[]) || [DEFAULT_LANGUAGE]
  const defaultLanguage = (restaurant?.default_language as LanguageCode) || DEFAULT_LANGUAGE

  // State for price input values (separate from form data)
  const [priceInputValues, setPriceInputValues] = useState<Record<string, string>>({})

  const menuForm = useForm<StructuredMenuFormData>({
    resolver: zodResolver(structuredMenuSchema),
    defaultValues: {
      name: "",
      description: "",
      price: 0,
      kind: "fixed",
      isActive: true,
    },
  })

  // Translation handlers
  const handleTranslationChange = useCallback((languageCode: LanguageCode, field: "name" | "description", value: string) => {
    setTranslations((prev) => {
      const existing = prev.find((t) => t.language_code === languageCode)
      if (existing) {
        return prev.map((t) =>
          t.language_code === languageCode ? { ...t, [field]: value } : t
        )
      } else {
        return [...prev, { language_code: languageCode, name: field === "name" ? value : "", description: field === "description" ? value : "" }]
      }
    })
  }, [])

  const handleTranslationClear = useCallback((languageCode: LanguageCode) => {
    setTranslations((prev) => prev.filter((t) => t.language_code !== languageCode))
  }, [])

  // Handle editing menu changes
  // Create stable dependency key from editingMenu to prevent unnecessary re-renders
  const editingMenuKey = useMemo(() => {
    if (!editingMenu) return null;
    return JSON.stringify({
      id: editingMenu._id,
      name: editingMenu.name,
      description: editingMenu.description,
      price: editingMenu.price,
      kind: editingMenu.kind,
      is_active: editingMenu.is_active,
    });
  }, [editingMenu]);

  // Create stable dependency key from translations to prevent unnecessary re-renders
  const translationsKey = useMemo(() => {
    if (!existingTranslations?.length) return null;
    return JSON.stringify(existingTranslations.map(t => ({
      language_code: t.language_code,
      name: t.name,
      description: t.description,
    })));
  }, [existingTranslations]);

  // Reset form when editingMenu changes (using stable key to avoid infinite loops)
  useEffect(() => {
    if (editingMenu) {
      // Edit mode - populate with existing data
      // Convert price from cents (storage) to euros (display)
      const priceInEuros = centsToEuros(editingMenu.price)
      menuForm.reset({
        name: editingMenu.name,
        description: editingMenu.description || "",
        price: priceInEuros,
        kind: editingMenu.kind,
        isActive: editingMenu.is_active,
      })
      setTranslations([])
      // Reset price input value to show the actual price in euros
      setPriceInputValues(prev => ({
        ...prev,
        'menu-price': priceInEuros === 0 ? '' : priceInEuros.toFixed(2)
      }))
    } else {
      // Create mode - reset to default values
      menuForm.reset({
        name: "",
        description: "",
        price: 0,
        kind: "fixed",
        isActive: true,
      })
      setTranslations([])
      // Reset price input value
      setPriceInputValues(prev => ({
        ...prev,
        'menu-price': ''
      }))
    }
  }, [editingMenuKey, editingMenu, menuForm])

  // Load existing translations when they change (using stable key to avoid infinite loops)
  useEffect(() => {
    if (editingMenu && existingTranslations && existingTranslations.length > 0) {
      setTranslations(
        existingTranslations.map((t) => ({
          language_code: t.language_code as LanguageCode,
          name: t.name || "",
          description: t.description || "",
        }))
      )
    } else if (!editingMenu) {
      setTranslations([])
    }
  }, [editingMenu, translationsKey, existingTranslations])

  const handleCreateMenu = async (data: StructuredMenuFormData) => {
    try {
      const createdMenu = await onCreateMenu(data)
      
      // Save translations if any (only for non-default languages with content)
      const translationsToSave = translations.filter(
        (t) => t.language_code !== defaultLanguage && (t.name || t.description)
      )

      if (translationsToSave.length > 0 && createdMenu) {
        try {
          await batchUpdateTranslations.mutateAsync({
            structuredMenuId: (createdMenu as StructuredMenu)?._id || '',
            restaurantId: selectedRestaurant?._id || "",
            translations: translationsToSave.map((t) => ({
              languageCode: t.language_code,
              name: t.name,
              description: t.description,
            })),
          })
        } catch (translationError) {
          console.error('Error saving translations:', translationError)
          toast.warning(t('menu.structuredMenus.form.translationError', { action: msg('Menú creado correctamente') }))
        }
      }

      toast.success(t('menu.structuredMenus.form.menuCreated'))
      onClose()
    } catch (error) {
      console.error('Error creating menu:', error)
      toast.error(t('menu.structuredMenus.form.menuCreateError'))
    }
  }

  const handleUpdateMenu = async (data: StructuredMenuFormData) => {
    try {
      await onUpdateMenu(editingMenu!._id, data)

      // Save translations if any (only for non-default languages with content)
      const translationsToSave = translations.filter(
        (t) => t.language_code !== defaultLanguage && (t.name || t.description)
      )

      if (translationsToSave.length > 0 && editingMenu) {
        try {
          await batchUpdateTranslations.mutateAsync({
            structuredMenuId: editingMenu._id,
            restaurantId: selectedRestaurant?._id || "",
            translations: translationsToSave.map((t) => ({
              languageCode: t.language_code,
              name: t.name,
              description: t.description,
            })),
          })
        } catch (translationError) {
          console.error('Error saving translations:', translationError)
          toast.error(t('menu.structuredMenus.form.translationsError'))
        }
      }

      toast.success(t('menu.structuredMenus.form.menuUpdated'))
      onClose()
    } catch (error) {
      console.error('Error updating menu:', error)
      toast.error(t('menu.structuredMenus.form.menuUpdateError'))
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-white dark:bg-[var(--color-background)]">
      {/* Minimalistic Header */}
      <div className="border-b border-gray-200 dark:border-[var(--color-border)] bg-white dark:bg-[var(--color-card)]">
        <div className="flex items-center justify-between p-6">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="md" onClick={onClose}>
              <X className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-foreground">
                {editingMenu ? t('menu.structuredMenus.form.editTitle') : t('menu.structuredMenus.form.createTitle')}
              </h1>
              <p className="text-gray-600 dark:text-muted-foreground mt-1">
                {editingMenu
                  ? t('menu.structuredMenus.form.editDescription')
                  : t('menu.structuredMenus.form.createDescription')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={onClose}
              className="px-8"
            >
              {t('menu.actions.cancel')}
            </Button>
            <Button
              type="submit"
              form="menu-form"
              size="md"
              disabled={isCreatingMenu}
              className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 px-8"
            >
              {isCreatingMenu ? t('menu.structuredMenus.form.saving') : editingMenu ? t('menu.structuredMenus.form.saveChanges') : t('menu.structuredMenus.form.createMenu')}
            </Button>
          </div>
        </div>
      </div>

      {/* Form Content */}
      <div className="h-[calc(100dvh-80px)] overflow-y-auto">
        <div className="max-w-4xl mx-auto p-6 pb-12">
          <Form {...menuForm}>
            <form id="menu-form" onSubmit={menuForm.handleSubmit(editingMenu ? handleUpdateMenu : handleCreateMenu)} className="space-y-6">
              {/* Translation Tabs for Name and Description */}
              <TranslationTabsWrapper
                control={menuForm.control}
                errors={menuForm.formState.errors}
                translations={translations}
                onTranslationChange={handleTranslationChange}
                onTranslationClear={handleTranslationClear}
                supportedLanguages={supportedLanguages}
                defaultLanguage={defaultLanguage}
              />

              <FormField
                control={menuForm.control}
                name="price"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <InsetInput
                        label={t('menu.structuredMenus.form.priceLabel')}
                        type="text"
                        placeholder={t('menu.structuredMenus.form.pricePlaceholder')}
                        inputClassName="text-2xl font-bold"
                        value={priceInputValues['menu-price'] ?? (field.value === 0 ? '' : field.value.toString())}
                        onChange={(e) => {
                          const value = e.target.value.replace(',', '.')
                          if (value === '' || /^-?\d*\.?\d*$/.test(value)) {
                            setPriceInputValues(prev => ({
                              ...prev,
                              'menu-price': value
                            }))
                            const numericValue = value === '' || value === '.' || value === '-' || value === '-.'
                              ? 0
                              : parseFloat(value) || 0
                            field.onChange(numericValue)
                          }
                        }}
                        onBlur={(e) => {
                          const value = e.target.value.replace(',', '.')
                          if (value === '' || value === '.' || value === '-' || value === '-.') {
                            setPriceInputValues(prev => ({
                              ...prev,
                              'menu-price': ''
                            }))
                            field.onChange(0)
                          } else {
                            const numericValue = parseFloat(value) || 0
                            const formattedValue = numericValue.toFixed(2)
                            setPriceInputValues(prev => ({
                              ...prev,
                              'menu-price': formattedValue
                            }))
                            field.onChange(numericValue)
                          }
                        }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={menuForm.control}
                name="kind"
                render={({ field }) => {
                  return (
                    <FormItem>
                      <FormControl>
                        <InsetSelectNative
                          label={t('menu.structuredMenus.form.menuType')}
                          value={field.value || ""}
                          onChange={(e) => field.onChange(e.target.value)}
                          placeholder={t('menu.structuredMenus.form.menuTypePlaceholder')}
                        >
                          <CustomSelectOption value="fixed">{t('menu.structuredMenus.form.fixed')}</CustomSelectOption>
                          <CustomSelectOption value="selection">{t('menu.structuredMenus.form.selection')}</CustomSelectOption>
                        </InsetSelectNative>
                      </FormControl>
                      <FormDescription>
                        {t('menu.structuredMenus.form.menuTypeDescription')}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  );
                }}
              />

              <FormField
                control={menuForm.control}
                name="isActive"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                    <div className="space-y-0.5">
                      <FormLabel className="text-base">{t('menu.structuredMenus.form.menuActive')}</FormLabel>
                      <FormDescription>
                        {t('menu.structuredMenus.form.menuActiveDescription')}
                      </FormDescription>
                    </div>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </FormControl>
                  </FormItem>
                )}
              />

            </form>
          </Form>
        </div>
      </div>
    </div>
  )
}

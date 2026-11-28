"use client"

import { useEffect, useCallback, useState, useRef } from "react"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { Switch } from "@/components/ui/switch"
import { InsetSelectNative } from "@/components/ui/inset-select-native"
import { CustomSelectOption } from "@/components/ui/custom-select"
import { UnifiedImageUpload } from "@/components/ui/unified-image-upload"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useForm, useController, type Control, type FieldErrors } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import * as z from "zod"
import { toast } from "sonner"
import { useTranslations } from 'next-intl'
import { Doc } from "@/convex/_generated/dataModel"
import { useImageUpload } from "@/lib/hooks/use-image-upload"
import { usePreparationZones } from "@/lib/hooks/use-preparation-zones"
import { usePlanAccess } from "@/lib/hooks/use-plan-access"
import { CategoryOptionGroups } from "@/components/inventory/category-option-groups"

// Type for category with translations (from query)
type CategoryWithTranslations = Doc<"categories"> & {
  translations?: Doc<"categories_translations">[];
};
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { TranslationTabs, type TranslationData } from "../translations/translation-tabs"
import { useCategoryWithTranslations, useBatchUpdateCategoryTranslations } from "@/lib/hooks/use-category-translations"
import { useRestaurantGeneralSettings } from "@/lib/hooks/use-restaurant-settings"
import { type LanguageCode, DEFAULT_LANGUAGE } from "@/lib/types/languages"
import { type CategoryFormData } from "../types"

// Type for top-level categories (with subcategories info)
type CategoryWithSubcategories = Doc<"categories"> & {
  subcategories?: Doc<"categories">[];
};

interface CategoryFullscreenFormProps {
  onClose: () => void
  editingCategory: CategoryWithTranslations | null
  parentCategoryId?: string
  topLevelCategories?: CategoryWithSubcategories[]
  onCreateCategory: (data: CategoryFormData) => Promise<Doc<"categories"> | null | undefined | void>
  onUpdateCategory: (id: string, data: CategoryFormData) => Promise<void>
  isCreatingCategory: boolean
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
  control: Control<CategoryFormData>
  errors: FieldErrors<CategoryFormData>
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
    />
  )
}

export function CategoryFullscreenForm({
  onClose,
  editingCategory,
  parentCategoryId,
  topLevelCategories,
  onCreateCategory,
  onUpdateCategory,
  isCreatingCategory,
}: CategoryFullscreenFormProps) {
  const t = useTranslations()
  const { selectedRestaurant } = useRestaurantStore()
  const { restaurant } = useRestaurantGeneralSettings()

  // Tab state - only show Shared Options tab when editing (not creating)
  const [activeTab, setActiveTab] = useState<"details" | "shared-options">("details")
  const showSharedOptionsTab = !!editingCategory

  // Kitchen zones only exist on plans with the kitchen; skip the query (the
  // server would refuse it) and hide the field otherwise.
  const planAccess = usePlanAccess(selectedRestaurant?._id)
  const hasKitchen = planAccess.has("kitchen")

  // Fetch preparation zones for the dropdown
  const { zones: preparationZones, isLoading: isLoadingZones } = usePreparationZones(
    hasKitchen ? selectedRestaurant?._id : undefined
  )

  // Create schema with translated messages
  const categorySchema = z.object({
    name: z.string().min(1, t('menu.categories.form.nameRequired')),
    description: z.string().optional(),
    imageUrl: z.url(t('menu.categories.form.invalidImageUrl')).optional().or(z.literal("")),
    preparationZoneId: z.string().optional(),
    parentCategoryId: z.string().optional(),
    isActive: z.boolean(),
  })

  // Determine if parent category selector should be shown
  // Show when: creating with explicit parentCategoryId, or editing a subcategory
  // Also show when we have top-level categories available (to allow changing parent)
  const editingIsSubcategory = editingCategory?.parent_category_id !== undefined && editingCategory?.parent_category_id !== null
  const editingHasSubcategories = topLevelCategories?.find(c => c._id === editingCategory?._id)?.subcategories?.length ?? 0
  const showParentCategorySelector = !!(parentCategoryId || editingIsSubcategory || (topLevelCategories && topLevelCategories.length > 0 && editingHasSubcategories === 0))

  // Get available parent categories (exclude self and its children)
  const availableParentCategories = (topLevelCategories || []).filter(c => {
    if (!editingCategory) return true // When creating, all top-level are options
    return c._id !== editingCategory._id // Exclude self
  })

  // Translation management
  const [translations, setTranslations] = useState<TranslationData[]>([])
  const batchUpdateTranslations = useBatchUpdateCategoryTranslations()

  // Fetch existing translations when editing
  const { translations: existingTranslations } = useCategoryWithTranslations(
    editingCategory?._id || "",
    selectedRestaurant?._id || "",
  )

  // Use the new unified image upload hook
  const {
    pendingUploads,
    pendingDeletions,
    addPendingUpload,
    removePendingUpload,
    addPendingDeletion,
    uploadPendingImages,
    deletePendingImages,
    clearPendingStates
  } = useImageUpload()

  // Get supported languages from restaurant settings
  const supportedLanguages = (restaurant?.supported_languages as LanguageCode[]) || [DEFAULT_LANGUAGE]
  const defaultLanguage = (restaurant?.default_language as LanguageCode) || DEFAULT_LANGUAGE

  // Handle pending upload changes
  const handlePendingUploadChange = useCallback((file: File | string, tempUrl: string) => {
    if (typeof file === 'string' && file === '') {
      // Signal to remove pending upload
      removePendingUpload(tempUrl)
    } else if (file instanceof File) {
      addPendingUpload(file, tempUrl)
    }
  }, [addPendingUpload, removePendingUpload])

  // Handle pending deletion changes
  const handlePendingDeletionChange = useCallback((imageUrl: string, bucket: string) => {
    addPendingDeletion(imageUrl, bucket)
  }, [addPendingDeletion])

  const categoryForm = useForm<CategoryFormData>({
    resolver: zodResolver(categorySchema),
    defaultValues: {
      name: "",
      description: "",
      imageUrl: "",
      preparationZoneId: undefined,
      parentCategoryId: parentCategoryId || undefined,
      isActive: true,
    },
  })

  // Track if the form has been initialized to prevent repeated resets
  const formInitializedRef = useRef<string | null>(null)

  // Map legacy preparation_type to zone ID for backwards compatibility
  // This is a pure function that computes the zone ID based on current data
  const getZoneIdForCategory = useCallback((
    category: CategoryWithTranslations | null,
    zones: typeof preparationZones
  ): string | undefined => {
    if (!category) return undefined

    // If the category already has a preparation_zone_id, use it
    if (category.preparation_zone_id) {
      return category.preparation_zone_id
    }

    // Backwards compatibility: map old preparation_type to zone
    if (category.preparation_type && zones.length > 0) {
      // Find the zone that matches the legacy type by name
      const legacyTypeToZoneName: Record<string, string> = {
        bar: "Bar",
        kitchen: "Cocina",
      }
      const zoneName = legacyTypeToZoneName[category.preparation_type]
      if (zoneName) {
        const matchingZone = zones.find(
          (zone) => zone.name.toLowerCase() === zoneName.toLowerCase()
        )
        if (matchingZone) {
          return matchingZone._id
        }
      }
    }

    return undefined
  }, [])

  // Handle form initialization when editingCategory changes
  // We use a ref to track which category we've initialized to avoid repeated resets
  useEffect(() => {
    const categoryId = editingCategory?._id ?? "create"

    // Only reset the form if we're switching to a different category
    if (formInitializedRef.current === categoryId) {
      return
    }

    formInitializedRef.current = categoryId

    if (editingCategory) {
      // Edit mode - populate with existing data
      // Note: We compute zoneId here with current zones, but may need to update later if zones load after category
      const zoneId = getZoneIdForCategory(editingCategory, preparationZones)
      categoryForm.reset({
        name: editingCategory.name,
        description: editingCategory.description || "",
        imageUrl: editingCategory.image_url || "",
        preparationZoneId: zoneId,
        parentCategoryId: editingCategory.parent_category_id || undefined,
        isActive: editingCategory.is_active ?? true,
      })
    } else {
      // Create mode - reset to default values
      categoryForm.reset({
        name: "",
        description: "",
        imageUrl: "",
        preparationZoneId: undefined,
        parentCategoryId: parentCategoryId || undefined,
        isActive: true,
      })
      setTranslations([])
    }
  }, [editingCategory, categoryForm, getZoneIdForCategory, preparationZones, parentCategoryId])

  // Handle updating the preparation zone when zones finish loading after form init
  // This is a separate effect to handle the case where zones load after the category is set
  useEffect(() => {
    if (!editingCategory) return
    if (preparationZones.length === 0) return // Zones not loaded yet
    if (!isLoadingZones) {
      // Zones have finished loading, update the zone field if needed
      const currentZoneId = categoryForm.getValues("preparationZoneId")
      const expectedZoneId = getZoneIdForCategory(editingCategory, preparationZones)

      // Only update if the zone ID should be different and isn't already set
      if (expectedZoneId && !currentZoneId) {
        categoryForm.setValue("preparationZoneId", expectedZoneId)
      }
    }
  }, [editingCategory, preparationZones, isLoadingZones, categoryForm, getZoneIdForCategory])

  // Load existing translations separately to avoid infinite loop
  useEffect(() => {
    if (editingCategory && existingTranslations && existingTranslations.length > 0) {
      setTranslations(
        existingTranslations.map((t) => ({
          language_code: t.language_code as LanguageCode,
          name: t.name,
          description: t.description || "",
        }))
      )
    } else if (!editingCategory) {
      setTranslations([])
    }
  }, [editingCategory, existingTranslations])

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

  const handleCreateCategory = async (data: CategoryFormData) => {
    try {
      // Upload pending images first
      if (pendingUploads.length > 0) {
        const loadingToast = toast.loading(t('menu.categories.form.uploadingImages'))

        const uploadResults = await uploadPendingImages(
          selectedRestaurant?._id ?? "",
          "categories"
        )

        // Check if all uploads were successful
        const failedUploads = uploadResults.filter(result => !result.success)
        if (failedUploads.length > 0) {
          toast.dismiss(loadingToast)
          toast.error(t('menu.categories.form.uploadError', { count: failedUploads.length }))
          return
        }

        // Replace temporary URLs with uploaded URLs
        uploadResults.forEach(result => {
          if (result.success && result.finalUrl) {
            if (data.imageUrl === result.tempUrl) {
              data.imageUrl = result.finalUrl
            }
          }
        })

        // Dismiss loading toast before showing success
        toast.dismiss(loadingToast)

        // Process pending deletions
        if (pendingDeletions.length > 0) {
          await deletePendingImages()
        }

        // Submit with updated data
        const createdCategory = await onCreateCategory(data)

        // Save translations if any (only for non-default languages with content)
        const translationsToSave = translations.filter(
          (t) => t.language_code !== defaultLanguage && (t.name || t.description)
        )

        if (translationsToSave.length > 0 && createdCategory) {
          try {
            await batchUpdateTranslations.mutateAsync({
              categoryId: createdCategory._id || '',
              restaurantId: selectedRestaurant?._id || "",
              translations: translationsToSave.map((t) => ({
                languageCode: t.language_code,
                name: t.name || "",
                description: t.description || "",
              })),
            })
          } catch (translationError) {
            console.error('Error saving translations:', translationError)
            toast.warning(t('menu.categories.form.translationError', { action: t('menu.success.categoryCreated') }))
          }
        }

        toast.success(t('menu.categories.form.categoryCreated'))
        onClose()

        // Clear pending states
        clearPendingStates()
      } else {
        // No images to upload, but check for pending deletions
        if (pendingDeletions.length > 0) {
          await deletePendingImages()
        }

        // Submit directly
        const createdCategory = await onCreateCategory(data)

        // Save translations if any
        const translationsToSave = translations.filter(
          (t) => t.language_code !== defaultLanguage && (t.name || t.description)
        )

        if (translationsToSave.length > 0 && createdCategory) {
          try {
            await batchUpdateTranslations.mutateAsync({
              categoryId: createdCategory._id || '',
              restaurantId: selectedRestaurant?._id || "",
              translations: translationsToSave.map((t) => ({
                languageCode: t.language_code,
                name: t.name || "",
                description: t.description || "",
              })),
            })
          } catch (translationError) {
            console.error('Error saving translations:', translationError)
            toast.warning(t('menu.categories.form.translationError', { action: t('menu.success.categoryCreated') }))
          }
        }

        toast.success(t('menu.categories.form.categoryCreated'))
        onClose()
      }
    } catch (error) {
      console.error('Error creating category:', error)
      toast.error(t('menu.categories.form.categoryCreateError'))
    }
  }

  const handleUpdateCategory = async (data: CategoryFormData) => {
    try {
      // Upload pending images first
      if (pendingUploads.length > 0) {
        const loadingToast = toast.loading(t('menu.categories.form.uploadingImages'))

        const uploadResults = await uploadPendingImages(
          selectedRestaurant?._id ?? "",
          "categories"
        )

        // Check if all uploads were successful
        const failedUploads = uploadResults.filter(result => !result.success)
        if (failedUploads.length > 0) {
          toast.dismiss(loadingToast)
          toast.error(t('menu.categories.form.uploadError', { count: failedUploads.length }))
          return
        }

        // Replace temporary URLs with uploaded URLs
        uploadResults.forEach(result => {
          if (result.success && result.finalUrl) {
            if (data.imageUrl === result.tempUrl) {
              data.imageUrl = result.finalUrl
            }
          }
        })

        // Dismiss loading toast before showing success
        toast.dismiss(loadingToast)

        // Process pending deletions
        if (pendingDeletions.length > 0) {
          await deletePendingImages()
        }

        // Submit with updated data
        await onUpdateCategory(editingCategory!._id, data)

        // Save translations (only for non-default languages with content)
        const translationsToSave = translations.filter(
          (t) => t.language_code !== defaultLanguage && (t.name || t.description)
        )

        if (editingCategory?._id) {
          try {
            await batchUpdateTranslations.mutateAsync({
              categoryId: editingCategory._id,
              restaurantId: selectedRestaurant?._id || "",
              translations: translationsToSave.map((t) => ({
                languageCode: t.language_code,
                name: t.name || "",
                description: t.description || "",
              })),
            })
          } catch (translationError) {
            console.error('Error saving translations:', translationError)
            toast.warning(t('menu.categories.form.translationError', { action: t('menu.success.categoryUpdated') }))
          }
        }

        toast.success(t('menu.categories.form.categoryUpdated'))
        onClose()

        // Clear pending states
        clearPendingStates()
      } else {
        // No images to upload, but check for pending deletions
        if (pendingDeletions.length > 0) {
          await deletePendingImages()
        }

        // Submit directly
        await onUpdateCategory(editingCategory!._id, data)

        // Save translations
        const translationsToSave = translations.filter(
          (t) => t.language_code !== defaultLanguage && (t.name || t.description)
        )

        if (editingCategory?._id) {
          try {
            await batchUpdateTranslations.mutateAsync({
              categoryId: editingCategory._id,
              restaurantId: selectedRestaurant?._id || "",
              translations: translationsToSave.map((t) => ({
                languageCode: t.language_code,
                name: t.name || "",
                description: t.description || "",
              })),
            })
          } catch (translationError) {
            console.error('Error saving translations:', translationError)
            toast.warning(t('menu.categories.form.translationError', { action: t('menu.success.categoryUpdated') }))
          }
        }

        toast.success(t('menu.categories.form.categoryUpdated'))
        onClose()
      }
    } catch (error) {
      console.error('Error updating category:', error)
      toast.error(t('menu.categories.form.categoryUpdateError'))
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
                {editingCategory
                  ? (editingIsSubcategory ? t('menu.categories.form.editSubcategoryTitle') : t('menu.categories.form.editTitle'))
                  : (parentCategoryId ? t('menu.categories.form.createSubcategoryTitle') : t('menu.categories.form.createTitle'))}
              </h1>
              <p className="text-gray-600 dark:text-muted-foreground mt-1">
                {editingCategory
                  ? t('menu.categories.form.editDescription')
                  : (parentCategoryId ? t('menu.categories.form.createSubcategoryDescription') : t('menu.categories.form.createDescription'))}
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
              form="category-form"
              size="md"
              disabled={isCreatingCategory}
              className="bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25 px-8"
            >
              {isCreatingCategory ? t('menu.categories.form.saving') : editingCategory ? t('menu.categories.form.saveChanges') : t('menu.categories.form.createCategory')}
            </Button>
          </div>
        </div>
      </div>

      {/* Form Content */}
      <div className="h-[calc(100dvh-80px)] overflow-y-auto">
        <div className="max-w-4xl mx-auto p-6 pb-12">
          <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as "details" | "shared-options")} className="w-full">
            {/* Tab navigation - only show when Shared Options tab is available */}
            {showSharedOptionsTab && (
              <TabsList className="mb-6 w-full max-w-md">
                <TabsTrigger value="details" className="flex-1">{t('menu.categories.tabs.details')}</TabsTrigger>
                <TabsTrigger value="shared-options" className="flex-1">{t('menu.categories.tabs.sharedOptions')}</TabsTrigger>
              </TabsList>
            )}

            {/* Details Tab Content */}
            <TabsContent value="details" className="mt-0">
              <Form {...categoryForm}>
                <form id="category-form" onSubmit={categoryForm.handleSubmit(editingCategory ? handleUpdateCategory : handleCreateCategory)} className="space-y-6">
                  {/* Translation Tabs for Name and Description */}
                  <div className="rounded-lg border border-gray-200 dark:border-[var(--color-border)] p-6 bg-white dark:bg-[var(--color-card)]">
                    <TranslationTabsWrapper
                      control={categoryForm.control}
                      errors={categoryForm.formState.errors}
                      translations={translations}
                      onTranslationChange={handleTranslationChange}
                      onTranslationClear={handleTranslationClear}
                      supportedLanguages={supportedLanguages}
                      defaultLanguage={defaultLanguage}
                    />
                  </div>

                  {showParentCategorySelector && (
                    <FormField
                      control={categoryForm.control}
                      name="parentCategoryId"
                      render={({ field, fieldState }) => (
                        <FormItem>
                          <FormControl>
                            <InsetSelectNative
                              label={t('menu.categories.form.parentCategory')}
                              placeholder={t('menu.categories.form.parentCategoryPlaceholder')}
                              value={field.value || ""}
                              onChange={(e) => {
                                const value = e.target.value
                                field.onChange(value || undefined)
                              }}
                              error={fieldState.error?.message}
                            >
                              <CustomSelectOption value="">{t('menu.categories.form.noParentCategory')}</CustomSelectOption>
                              {availableParentCategories.map((cat) => (
                                <CustomSelectOption key={cat._id} value={cat._id}>
                                  {cat.name}
                                </CustomSelectOption>
                              ))}
                            </InsetSelectNative>
                          </FormControl>
                          <FormDescription>
                            {t('menu.categories.form.parentCategoryDescription')}
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}

                  {hasKitchen && (
                  <FormField
                    control={categoryForm.control}
                    name="preparationZoneId"
                    render={({ field, fieldState }) => (
                      <FormItem>
                        <FormControl>
                          <InsetSelectNative
                            label={t('menu.categories.form.preparationZone')}
                            placeholder={isLoadingZones ? "..." : t('menu.categories.form.preparationZonePlaceholder')}
                            value={field.value || ""}
                            onChange={(e) => {
                              const value = e.target.value
                              // Allow empty string (none) or valid zone ID
                              field.onChange(value || undefined)
                            }}
                            error={fieldState.error?.message}
                          >
                            <CustomSelectOption value="">{t('menu.categories.form.noZone')}</CustomSelectOption>
                            {preparationZones.map((zone) => (
                              <CustomSelectOption key={zone._id} value={zone._id}>
                                {zone.name}
                              </CustomSelectOption>
                            ))}
                          </InsetSelectNative>
                        </FormControl>
                        <FormDescription>
                          {t('menu.categories.form.preparationZoneDescription')}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  )}

                  <FormField
                    control={categoryForm.control}
                    name="isActive"
                    render={({ field }) => (
                      <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                        <div className="space-y-0.5">
                          <FormLabel className="text-base">{t('menu.categories.form.categoryActive')}</FormLabel>
                          <FormDescription>
                            {t('menu.categories.form.categoryActiveDescription')}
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

                  <FormField
                    control={categoryForm.control}
                    name="imageUrl"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('menu.categories.form.categoryImage')}</FormLabel>
                        <FormControl>
                          <UnifiedImageUpload
                            value={field.value || ""}
                            onChange={field.onChange}
                            placeholder={t('menu.categories.form.categoryImagePlaceholder')}
                            variant="menu"
                            onPendingUploadChange={handlePendingUploadChange}
                            onPendingDeletionChange={handlePendingDeletionChange}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                </form>
              </Form>
            </TabsContent>

            {/* Shared Options Tab Content - Only available when editing and inventory is enabled */}
            {showSharedOptionsTab && editingCategory && (
              <TabsContent value="shared-options" className="mt-0">
                <CategoryOptionGroups
                  categoryId={editingCategory._id}
                  categoryName={editingCategory.name}
                />
              </TabsContent>
            )}
          </Tabs>
        </div>
      </div>
    </div>
  )
}

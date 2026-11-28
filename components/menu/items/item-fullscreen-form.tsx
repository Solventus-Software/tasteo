"use client"

import { useEffect, useCallback, useState, useMemo, useRef } from "react"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { InsetInput } from "@/components/ui/inset-input"
import { InsetSelectNative } from "@/components/ui/inset-select-native"
import { CustomSelectOption } from "@/components/ui/custom-select"
import { Switch } from "@/components/ui/switch"
import { UnifiedImageUpload } from "@/components/ui/unified-image-upload"
import { Checkbox } from "@/components/ui/checkbox"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { toast } from "sonner"
import { useTranslations } from "next-intl"
import { Doc } from "@/convex/_generated/dataModel"

type MenuItem = Doc<"items">
type Category = Doc<"categories"> & {
  subcategories?: Doc<"categories">[];
}
import { useImageUpload } from "@/lib/hooks/use-image-upload"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { type TranslationData } from "../translations/translation-tabs"
import { useItemWithTranslations, useBatchUpdateItemTranslations } from "@/lib/hooks/use-item-translations"
import { useRestaurantGeneralSettings } from "@/lib/hooks/use-restaurant-settings"
import { type LanguageCode, DEFAULT_LANGUAGE } from "@/lib/types/languages"
import { useDietaryFilters } from "@/lib/data/dietary-filters-i18n"
import { useAllergens } from "@/lib/data/allergens-i18n"
import { centsToEuros } from "@/lib/utils/currency"
import { useInventorySettings } from "@/lib/hooks/use-inventory-settings"
import { RecipeBuilder } from "@/components/inventory/recipe-builder"
import { ItemOptionsTab } from "@/components/menu/item-options-tab"
import { createItemSchema, ItemFormData, TranslationTabsWrapper } from "./item-form-utils"

interface ItemFullscreenFormProps {
  onClose: () => void
  categories: Category[]
  selectedCategory: string
  editingItem: MenuItem | null
  onCreateItem: (data: ItemFormData) => Promise<MenuItem | null | undefined | void>
  onUpdateItem: (id: string, data: ItemFormData) => Promise<void>
  isCreatingItem: boolean
}

export function ItemFullscreenForm({
  onClose,
  categories,
  selectedCategory,
  editingItem,
  onCreateItem,
  onUpdateItem,
  isCreatingItem,
}: ItemFullscreenFormProps) {
  const { selectedRestaurant } = useRestaurantStore()
  const { restaurant } = useRestaurantGeneralSettings()
  const { inventorySettings } = useInventorySettings(selectedRestaurant?._id)
  const t = useTranslations("itemForm")

  // Check if inventory is enabled for the restaurant
  const isInventoryEnabled = inventorySettings?.inventory_enabled ?? false

  // Get the current category for the item (supports top-level and subcategories)
  const currentCategoryId = editingItem?.category_id || selectedCategory
  const currentCategory = useMemo(() => {
    if (!currentCategoryId) return undefined

    for (const category of categories) {
      if (category._id === currentCategoryId) {
        return category
      }

      const subcategory = category.subcategories?.find((sub) => sub._id === currentCategoryId)
      if (subcategory) {
        return subcategory
      }
    }

    return undefined
  }, [categories, currentCategoryId])

  // Tab state - show additional tabs when editing and inventory is enabled
  const [activeTab, setActiveTab] = useState<"details" | "options" | "recipe">("details")
  const showOptionsTab = !!editingItem // Always show options tab when editing
  const showRecipeTab = !!editingItem && isInventoryEnabled

  // Get localized dietary filters and allergens
  const dietaryFilters = useDietaryFilters()
  const allergens = useAllergens()

  // Create schema with translations
  const itemSchema = createItemSchema((key: string) => t(key))

  // Translation management
  const [translations, setTranslations] = useState<TranslationData[]>([])
  const batchUpdateTranslations = useBatchUpdateItemTranslations()
  const initialTranslationsRef = useRef<TranslationData[]>([])

  // Internal loading state for updates
  const [isUpdatingItem, setIsUpdatingItem] = useState(false)

  // Fetch existing translations when editing
  const { translations: existingTranslations } = useItemWithTranslations(
    editingItem?._id || "",
    selectedRestaurant?._id || "",
  )

  // Get supported languages from restaurant settings
  const supportedLanguages = (restaurant?.supported_languages as LanguageCode[]) || [DEFAULT_LANGUAGE]
  const defaultLanguage = (restaurant?.default_language as LanguageCode) || DEFAULT_LANGUAGE

  // State for price input values (separate from form data)
  const [priceInputValues, setPriceInputValues] = useState<Record<string, string>>({})

  // State for mins input values (separate from form data)
  const [minsInputValues, setMinsInputValues] = useState<Record<string, string>>({})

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

  const itemForm = useForm<ItemFormData>({
    resolver: zodResolver(itemSchema),
    defaultValues: {
      name: "",
      description: "",
      price: 0,
      categoryId: "",
      imageUrl: "",
      preparationTime: 0,
      isAvailable: true,
      isPopular: false,
      isMenuOnly: false,
      allergens: [],
      dietaryRestrictions: [],
      calories: 0,
    },
  })

  // Prevent body scroll when form is open
  useEffect(() => {
    // Disable background scroll
    document.body.style.overflow = "hidden"
    document.body.style.position = "fixed"
    document.body.style.width = "100%"
    document.body.style.top = "0"

    return () => {
      // Cleanup on unmount - re-enable background scroll
      document.body.style.overflow = ""
      document.body.style.position = ""
      document.body.style.width = ""
      document.body.style.top = ""
    }
  }, [])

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

  // Handle editing item changes
  useEffect(() => {
    if (editingItem) {
      // Edit mode - populate with existing data
      // Convert price from cents (DB storage) to euros (UI display)
      const priceInEuros = centsToEuros(editingItem.price)
      itemForm.reset({
        name: editingItem.name,
        description: editingItem.description || "",
        price: priceInEuros,
        categoryId: editingItem.category_id || "",
        imageUrl: editingItem.image_url || "",
        preparationTime: editingItem.preparation_time || 0,
        isAvailable: editingItem.is_available,
        isPopular: editingItem.is_popular,
        isMenuOnly: editingItem.is_menu_only,
        allergens: editingItem.allergens || [],
        dietaryRestrictions: editingItem.dietary_restrictions || [],
        calories: editingItem.calories || 0,
      })
      // Initialize price input values for editing (in euros)
      setPriceInputValues(prev => ({
        ...prev,
        'item-price': priceInEuros === 0 ? '' : priceInEuros.toFixed(2)
      }))
      // Initialize mins input values for editing
      setMinsInputValues(prev => ({
        ...prev,
        'item-mins': editingItem.preparation_time === 0 || editingItem.preparation_time === undefined ? '' : editingItem.preparation_time.toString()
      }))
    } else {
      // Create mode - reset to default values with selected category
      itemForm.reset({
        name: "",
        description: "",
        price: 0,
        categoryId: selectedCategory !== "all" ? selectedCategory : "",
        imageUrl: "",
        preparationTime: 0,
        isAvailable: true,
        isPopular: false,
        isMenuOnly: false,
        allergens: [],
        dietaryRestrictions: [],
        calories: 0,
      })
      // Clear price input values for new items
      setPriceInputValues(prev => ({
        ...prev,
        'item-price': ''
      }))
      // Clear mins input values for new items
      setMinsInputValues(prev => ({
        ...prev,
        'item-mins': ''
      }))
      setTranslations([])
    }
  }, [editingItem, itemForm, selectedCategory])

  // Load existing translations separately to avoid infinite loop
  useEffect(() => {
    if (editingItem && existingTranslations && existingTranslations.length > 0) {
      const initialTranslations = existingTranslations.map((t) => ({
        language_code: t.language_code as LanguageCode,
        name: t.name,
        description: t.description || "",
      }))
      setTranslations(initialTranslations)
      initialTranslationsRef.current = initialTranslations
    } else if (!editingItem) {
      setTranslations([])
      initialTranslationsRef.current = []
    }
  }, [editingItem, existingTranslations])

  // Check if translations have changed (performant - only recomputes when translations change)
  const translationsChanged = useMemo(() => {
    if (!editingItem) return false // New items always have changes
    const initial = initialTranslationsRef.current
    if (translations.length !== initial.length) return true
    
    return translations.some((t) => {
      const initialT = initial.find((it) => it.language_code === t.language_code)
      if (!initialT) return true // New translation added
      return initialT.name !== t.name || initialT.description !== t.description
    })
  }, [translations, editingItem])

  // Check if form has changes (react-hook-form already tracks this efficiently)
  const { isDirty } = itemForm.formState
  const hasChanges = Boolean((isDirty ?? false) || translationsChanged || pendingUploads.length > 0 || pendingDeletions.length > 0)

  const handleCreateItem = async (data: ItemFormData) => {
    try {
      // Upload pending images first
      if (pendingUploads.length > 0) {
        const loadingToast = toast.loading(t("toast.uploadingImages"))

        const uploadResults = await uploadPendingImages(
          selectedRestaurant?._id ?? "",
          "items"
        )

        // Check if all uploads were successful
        const failedUploads = uploadResults.filter(result => !result.success)
        if (failedUploads.length > 0) {
          toast.dismiss(loadingToast)
          toast.error(t("toast.uploadError", { count: failedUploads.length }))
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
        const createdItem = await onCreateItem(data)

        // Save translations if any (only for non-default languages with content)
        const translationsToSave = translations.filter(
          (t) => t.language_code !== defaultLanguage && (t.name || t.description)
        )

        if (translationsToSave.length > 0 && createdItem) {
          try {
            await batchUpdateTranslations.mutateAsync({
              itemId: (createdItem as MenuItem)?._id || '',
              restaurantId: selectedRestaurant?._id || "",
              translations: translationsToSave.map((t) => ({
                languageCode: t.language_code,
                name: t.name || "",
                description: t.description || "",
              })),
            })
          } catch (translationError) {
            console.error('Error saving translations:', translationError)
            toast.warning(t("toast.translationWarningCreate"))
          }
        }

        toast.success(t("toast.createSuccess"))
        onClose()

        // Clear pending states
        clearPendingStates()
      } else {
        // No images to upload, but check for pending deletions
        if (pendingDeletions.length > 0) {
          await deletePendingImages()
        }

        // Submit directly
        const createdItem = await onCreateItem(data)

        // Save translations if any
        const translationsToSave = translations.filter(
          (t) => t.language_code !== defaultLanguage && (t.name || t.description)
        )

        if (translationsToSave.length > 0 && createdItem) {
          try {
            await batchUpdateTranslations.mutateAsync({
              itemId: (createdItem as MenuItem)?._id || '',
              restaurantId: selectedRestaurant?._id || "",
              translations: translationsToSave.map((t) => ({
                languageCode: t.language_code,
                name: t.name || "",
                description: t.description || "",
              })),
            })
          } catch (translationError) {
            console.error('Error saving translations:', translationError)
            toast.warning(t("toast.translationWarningCreate"))
          }
        }

        toast.success(t("toast.createSuccess"))
        onClose()
      }
    } catch (error) {
      console.error('Error creating item:', error)
      toast.error(t("toast.createError"))
    }
  }

  const handleUpdateItem = async (data: ItemFormData) => {
    setIsUpdatingItem(true)
    try {
      // Upload pending images first
      if (pendingUploads.length > 0) {
        const loadingToast = toast.loading(t("toast.uploadingImages"))

        const uploadResults = await uploadPendingImages(
          selectedRestaurant?._id ?? "",
          "items"
        )

        // Check if all uploads were successful
        const failedUploads = uploadResults.filter(result => !result.success)
        if (failedUploads.length > 0) {
          toast.dismiss(loadingToast)
          toast.error(t("toast.uploadError", { count: failedUploads.length }))
          setIsUpdatingItem(false)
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
        await onUpdateItem(editingItem!._id, data)

        // Save translations (only for non-default languages with content)
        const translationsToSave = translations.filter(
          (t) => t.language_code !== defaultLanguage && (t.name || t.description)
        )

        if (editingItem?._id) {
          try {
            await batchUpdateTranslations.mutateAsync({
              itemId: editingItem._id,
              restaurantId: selectedRestaurant?._id || "",
              translations: translationsToSave.map((t) => ({
                languageCode: t.language_code,
                name: t.name || "",
                description: t.description || "",
              })),
            })
          } catch (translationError) {
            console.error('Error saving translations:', translationError)
            toast.warning(t("toast.translationWarningUpdate"))
          }
        }

        toast.success(t("toast.updateSuccess"))
        onClose()

        // Clear pending states
        clearPendingStates()
      } else {
        // No images to upload, but check for pending deletions
        if (pendingDeletions.length > 0) {
          await deletePendingImages()
        }

        // Submit directly
        await onUpdateItem(editingItem!._id, data)

        // Save translations
        const translationsToSave = translations.filter(
          (t) => t.language_code !== defaultLanguage && (t.name || t.description)
        )

        if (editingItem?._id) {
          try {
            await batchUpdateTranslations.mutateAsync({
              itemId: editingItem._id,
              restaurantId: selectedRestaurant?._id || "",
              translations: translationsToSave.map((t) => ({
                languageCode: t.language_code,
                name: t.name || "",
                description: t.description || "",
              })),
            })
          } catch (translationError) {
            console.error('Error saving translations:', translationError)
            toast.warning(t("toast.translationWarningUpdate"))
          }
        }

        toast.success(t("toast.updateSuccess"))
        onClose()
      }
    } catch (error) {
      console.error('Error updating item:', error)
      toast.error(t("toast.updateError"))
    } finally {
      setIsUpdatingItem(false)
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
                {editingItem ? t("header.editTitle") : t("header.createTitle")}
              </h1>
              <p className="text-gray-600 dark:text-muted-foreground mt-1">
                {editingItem
                  ? t("header.editDescription")
                  : t("header.createDescription")}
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
              {t("header.cancel")}
            </Button>
            <Button
              type="submit"
              form="item-form"
              size="md"
              disabled={(isCreatingItem || isUpdatingItem) || Boolean(editingItem && !hasChanges)}
              className={cn(
                "px-8",
                editingItem && !hasChanges
                  ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                  : "bg-tasteo-gradient-primary hover:shadow-lg hover:shadow-primary/25"
              )}
            >
              {(isCreatingItem || isUpdatingItem) ? (
                <span className="flex items-center gap-2">
                  <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                  {t("header.saving")}
                </span>
              ) : editingItem ? (
                t("header.saveChanges")
              ) : (
                t("header.createProduct")
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* Form Content */}
      <div className="h-[calc(100dvh-80px)] overflow-y-auto">
        <div className="max-w-7xl mx-auto p-6 pb-32">
          <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as "details" | "options" | "recipe")} className="w-full">
            {/* Tab navigation - show when any additional tabs are available */}
            {(showOptionsTab || showRecipeTab) && (
              <TabsList className="mb-6 w-full max-w-3xl">
                <TabsTrigger value="details" className="flex-1">{t("tabs.details")}</TabsTrigger>
                {showOptionsTab && (
                  <TabsTrigger value="options" className="flex-1">{t("tabs.options")}</TabsTrigger>
                )}
                {showRecipeTab && (
                  <TabsTrigger value="recipe" className="flex-1">{t("tabs.recipe")}</TabsTrigger>
                )}
              </TabsList>
            )}

            {/* Details Tab Content */}
            <TabsContent value="details" className="mt-0">
              <Form {...itemForm}>
                <form id="item-form" onSubmit={itemForm.handleSubmit(editingItem ? handleUpdateItem : handleCreateItem)}>

              {/* Two Column Layout */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

                {/* LEFT COLUMN - Image, Price, Category */}
                <div className="lg:col-span-1 space-y-6">
                  {/* Square Image Upload */}
                  <FormField
                    control={itemForm.control}
                    name="imageUrl"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-lg font-semibold">{t("fields.image.label")}</FormLabel>
                        <FormControl>
                          <UnifiedImageUpload
                            value={field.value}
                            onChange={field.onChange}
                            placeholder={t("fields.image.placeholder")}
                            variant="square"
                            onPendingUploadChange={handlePendingUploadChange}
                            onPendingDeletionChange={handlePendingDeletionChange}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Price - Bigger Text */}
                  <FormField
                    control={itemForm.control}
                    name="price"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.price.label")}
                            type="text"
                            placeholder={t("fields.price.placeholder")}
                            inputClassName="text-2xl font-bold"
                            value={priceInputValues['item-price'] ?? (field.value === 0 ? '' : field.value.toString())}
                            onChange={(e) => {
                              const value = e.target.value.replace(',', '.')
                              if (value === '' || /^-?\d*\.?\d*$/.test(value)) {
                                setPriceInputValues(prev => ({
                                  ...prev,
                                  'item-price': value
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
                                  'item-price': ''
                                }))
                                field.onChange(0)
                              } else {
                                const numericValue = parseFloat(value) || 0
                                const formattedValue = numericValue.toFixed(2)
                                setPriceInputValues(prev => ({
                                  ...prev,
                                  'item-price': formattedValue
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

                  {/* Category - Bigger Text (hierarchical: top-level + subcategories) */}
                  <FormField
                    control={itemForm.control}
                    name="categoryId"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetSelectNative
                            label={t("fields.category.label")}
                            value={field.value || ""}
                            onChange={(e) => field.onChange(e.target.value)}
                            placeholder={t("fields.category.placeholder")}
                            className="text-xl font-semibold"
                          >
                            {categories.filter((c: Category) => c.is_active).flatMap((category: Category) => {
                              const options = [
                                <CustomSelectOption key={category._id} value={category._id}>
                                  {category.name}
                                </CustomSelectOption>
                              ];
                              // Add subcategories indented
                              if (category.subcategories) {
                                for (const sub of category.subcategories.filter(s => s.is_active)) {
                                  options.push(
                                    <CustomSelectOption key={sub._id} value={sub._id}>
                                      {"  ↳ " + sub.name}
                                    </CustomSelectOption>
                                  );
                                }
                              }
                              return options;
                            })}
                          </InsetSelectNative>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Preparation Time */}
                  <FormField
                    control={itemForm.control}
                    name="preparationTime"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <InsetInput
                            label={t("fields.preparationTime.label")}
                            type="text"
                            placeholder={t("fields.preparationTime.placeholder")}
                            value={minsInputValues['item-mins'] ?? (field.value === 0 ? '' : field.value?.toString() ?? '')}
                            onChange={(e) => {
                              const value = e.target.value
                              if (value === '' || /^\d+$/.test(value)) {
                                setMinsInputValues(prev => ({
                                  ...prev,
                                  'item-mins': value
                                }))
                                const numericValue = value === '' ? 0 : parseInt(value) || 0
                                field.onChange(numericValue)
                              }
                            }}
                            onBlur={(e) => {
                              const value = e.target.value
                              if (value === '') {
                                setMinsInputValues(prev => ({
                                  ...prev,
                                  'item-mins': ''
                                }))
                                field.onChange(0)
                              } else {
                                setMinsInputValues(prev => {
                                  const newValues = { ...prev }
                                  delete newValues['item-mins']
                                  return newValues
                                })
                              }
                            }}
                          />
                        </FormControl>
                        <p className="text-sm text-gray-600 dark:text-muted-foreground">{t("fields.preparationTime.helpText")}</p>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Available & Popular Toggles */}
                  <div className="space-y-3">
                    <FormField
                      control={itemForm.control}
                      name="isAvailable"
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                          <div className="space-y-0.5">
                            <FormLabel className="text-base">{t("fields.available.label")}</FormLabel>
                            <FormDescription className="text-sm">
                              {t("fields.available.description")}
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
                      control={itemForm.control}
                      name="isPopular"
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                          <div className="space-y-0.5">
                            <FormLabel className="text-base">{t("fields.popular.label")}</FormLabel>
                            <FormDescription className="text-sm">
                              {t("fields.popular.description")}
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
                  </div>
                </div>

                {/* RIGHT COLUMN - Details, Dietary, Allergens */}
                <div className="lg:col-span-2 space-y-6">

                  {/* Name & Description with Translation Tabs */}
                  <div className="rounded-lg border border-gray-200 dark:border-[var(--color-border)] p-6 bg-white dark:bg-[var(--color-card)]">
                    <TranslationTabsWrapper
                      control={itemForm.control}
                      errors={itemForm.formState.errors}
                      translations={translations}
                      onTranslationChange={handleTranslationChange}
                      onTranslationClear={handleTranslationClear}
                      supportedLanguages={supportedLanguages}
                      defaultLanguage={defaultLanguage}
                    />
                  </div>

                  {/* Dietary Preferences */}
                  <div className="rounded-lg border border-gray-200 dark:border-[var(--color-border)] p-6 bg-white dark:bg-[var(--color-card)]">
                    <FormField
                      control={itemForm.control}
                      name="dietaryRestrictions"
                      render={() => (
                        <FormItem>
                          <div className="mb-4">
                            <FormLabel className="text-lg font-semibold">{t("fields.dietaryRestrictions.label")}</FormLabel>
                            <FormDescription>
                              {t("fields.dietaryRestrictions.description")}
                            </FormDescription>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                            {dietaryFilters.map((filter) => (
                              <FormField
                                key={filter.id}
                                control={itemForm.control}
                                name="dietaryRestrictions"
                                render={({ field }) => {
                                  return (
                                    <FormItem
                                      key={filter.id}
                                      className="flex flex-row items-center space-x-3 space-y-0 py-2"
                                    >
                                      <FormControl>
                                        <Checkbox
                                          checked={field.value?.includes(filter.id)}
                                          onCheckedChange={(checked) => {
                                            return checked
                                              ? field.onChange([...field.value, filter.id])
                                              : field.onChange(
                                                  field.value?.filter(
                                                    (value: string) => value !== filter.id
                                                  )
                                                )
                                          }}
                                          className="h-5 w-5"
                                        />
                                      </FormControl>
                                      <FormLabel className="text-base font-normal cursor-pointer leading-tight">
                                        {filter.name}
                                      </FormLabel>
                                    </FormItem>
                                  )
                                }}
                              />
                            ))}
                          </div>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  {/* Allergens */}
                  <div className="rounded-lg border border-gray-200 dark:border-[var(--color-border)] p-6 bg-white dark:bg-[var(--color-card)]">
                    <FormField
                      control={itemForm.control}
                      name="allergens"
                      render={() => (
                        <FormItem>
                          <div className="mb-4">
                            <FormLabel className="text-lg font-semibold">{t("fields.allergens.label")}</FormLabel>
                            <FormDescription>
                              {t("fields.allergens.description")}
                            </FormDescription>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                            {allergens.map((allergen) => (
                              <FormField
                                key={allergen.id}
                                control={itemForm.control}
                                name="allergens"
                                render={({ field }) => {
                                  return (
                                    <FormItem
                                      key={allergen.id}
                                      className="flex flex-row items-center space-x-3 space-y-0 py-2"
                                    >
                                      <FormControl>
                                        <Checkbox
                                          checked={field.value?.includes(allergen.id)}
                                          onCheckedChange={(checked) => {
                                            return checked
                                              ? field.onChange([...field.value, allergen.id])
                                              : field.onChange(
                                                  field.value?.filter(
                                                    (value: string) => value !== allergen.id
                                                  )
                                                )
                                          }}
                                          className="h-5 w-5"
                                        />
                                      </FormControl>
                                      <FormLabel className="text-base font-normal cursor-pointer leading-tight">
                                        {allergen.name}
                                      </FormLabel>
                                    </FormItem>
                                  )
                                }}
                              />
                            ))}
                          </div>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  {/* Menu Only Switch */}
                  <FormField
                    control={itemForm.control}
                    name="isMenuOnly"
                    render={({ field }) => (
                      <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                        <div className="space-y-0.5">
                          <FormLabel className="text-base">{t("fields.menuOnly.label")}</FormLabel>
                          <FormDescription>
                            {t("fields.menuOnly.description")}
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
                </div>
                {/* End RIGHT COLUMN */}

              </div>
              {/* End Two Column Grid */}

                </form>
              </Form>
            </TabsContent>

            {/* Options Tab Content - Only available when editing */}
            {showOptionsTab && editingItem && (
              <TabsContent value="options" className="mt-0">
                <ItemOptionsTab
                  itemId={editingItem._id}
                  itemName={editingItem.name}
                  categoryId={currentCategoryId}
                  categoryName={currentCategory?.name}
                />
              </TabsContent>
            )}

            {/* Recipe Tab Content - Only available when editing and inventory is enabled */}
            {showRecipeTab && editingItem && (
              <TabsContent value="recipe" className="mt-0">
                <RecipeBuilder item={editingItem} mode="edit" />
              </TabsContent>
            )}
          </Tabs>
        </div>
      </div>
    </div>
  )
}

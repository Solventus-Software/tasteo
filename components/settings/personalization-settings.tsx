"use client"

import { useEffect, useCallback } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useTranslations } from "next-intl"
import { Image as ImageIcon, Loader2, Palette, Save } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { Button } from "@/components/ui/button"
import { UnifiedImageUpload } from "@/components/ui/unified-image-upload"
import { BrandColorField } from "@/components/settings/brand-color-field"
import { MenuQrCard } from "@/components/settings/menu-qr-card"
import { normalizeBrandColor } from "@/convex/lib/brand/palette"
import { type PersonalizationSettings, personalizationSettingsSchema } from "@/lib/types/settings"
import { useRestaurantSettingsManagement } from "@/lib/hooks/use-restaurant-settings"
import { useRestaurantStore } from "@/lib/store/restaurant-store"
import { useImageUpload } from "@/lib/hooks/use-image-upload"
import { toast } from "sonner"

export function PersonalizationSettings() {
  const t = useTranslations('settings.personalization')
  const { selectedRestaurant } = useRestaurantStore()

  // Fetch restaurant data and mutations
  const { 
    restaurantPersonalizationSettings, 
    isLoading, 
    isUpdatingRestaurant,
    updateRestaurantPersonalizationSettings
  } = useRestaurantSettingsManagement()

  // Use the image upload hook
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

  // Form instance
  const personalizationForm = useForm<PersonalizationSettings>({
    resolver: zodResolver(personalizationSettingsSchema),
    defaultValues: {
      logo_url: "",
      cover_image_url: "",
      brand_color: "",
    },
  })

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

  // Update form when data loads
  useEffect(() => {
    if (restaurantPersonalizationSettings) {
      const initialData: PersonalizationSettings = {
        logo_url: restaurantPersonalizationSettings.logo_url || "",
        cover_image_url: restaurantPersonalizationSettings.cover_image_url || "",
        brand_color: restaurantPersonalizationSettings.brand_color || "",
      }

      personalizationForm.reset(initialData)
    }
  }, [restaurantPersonalizationSettings, personalizationForm])

  // Form submission handler
  const onSubmit = async (data: PersonalizationSettings) => {
    if (!selectedRestaurant?._id) {
      toast.error(t('error.noRestaurant'))
      return
    }
    if (data.brand_color && !normalizeBrandColor(data.brand_color)) {
      toast.error(t('brandColor.invalid'))
      return
    }
    data = { ...data, brand_color: data.brand_color || undefined }
    const brandColor = normalizeBrandColor(data.brand_color)
    
    try {
      // Upload any pending images first
      if (pendingUploads.length > 0) {
        const uploadResults = await uploadPendingImages(selectedRestaurant._id, "personalization")
        
        // Update form data with final URLs
        const updatedData = { ...data }
        uploadResults.forEach(result => {
          if (result.success && result.finalUrl) {
            // Find which field this upload belongs to by checking the current form values
            if (data.logo_url === result.tempUrl) {
              updatedData.logo_url = result.finalUrl
            } else if (data.cover_image_url === result.tempUrl) {
              updatedData.cover_image_url = result.finalUrl
            }
          }
        })
        
        // Delete any pending deletions
        if (pendingDeletions.length > 0) {
          await deletePendingImages()
        }
        
        // Clear pending states
        clearPendingStates()
        
        // Update restaurant settings with final URLs
        await updateRestaurantPersonalizationSettings.mutateAsync({ 
          ...updatedData,
          brand_color: brandColor,
          restaurantId: selectedRestaurant._id
        })
      } else {
        // No pending uploads, just update the settings
        await updateRestaurantPersonalizationSettings.mutateAsync({ 
          ...data,
          brand_color: brandColor,
          restaurantId: selectedRestaurant._id
        })
      }
      
      toast.success(t('success'))
    } catch (error) {
      toast.error(t('error.update'))
      console.error(error)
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
  if (!selectedRestaurant) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center space-y-4">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-foreground">{t('noRestaurant.title')}</h2>
          <p className="text-gray-600 dark:text-muted-foreground">
            {t('noRestaurant.description')}
          </p>
        </div>
      </div>
    )
  }

  // Handle case where restaurant data is not loaded yet
  if (!restaurantPersonalizationSettings) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center space-y-4">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-foreground">{t('notFound.title')}</h2>
          <p className="text-gray-600 dark:text-muted-foreground">
            {t('notFound.description')}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Auto-save indicator */}
      {isUpdatingRestaurant && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          {t('saving')}
        </div>
      )}
      
      <Form {...personalizationForm}>
        <form onSubmit={personalizationForm.handleSubmit(onSubmit)} className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ImageIcon className="h-5 w-5" />
                  {t('logo.title')}
                </CardTitle>
                <CardDescription>
                  {t('logo.description')}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <FormField
                  control={personalizationForm.control}
                  name="logo_url"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('logo.label')}</FormLabel>
                      <FormControl>
                        <UnifiedImageUpload
                          value={field.value}
                          onChange={field.onChange}
                          variant="restaurantPersonalization"
                          size="md"
                          placeholder={t('logo.placeholder')}
                          onPendingUploadChange={handlePendingUploadChange}
                          onPendingDeletionChange={handlePendingDeletionChange}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ImageIcon className="h-5 w-5" />
                  {t('coverImage.title')}
                </CardTitle>
                <CardDescription>
                  {t('coverImage.description')}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <FormField
                  control={personalizationForm.control}
                  name="cover_image_url"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('coverImage.label')}</FormLabel>
                      <FormControl>
                        <UnifiedImageUpload
                          value={field.value}
                          onChange={field.onChange}
                          variant="restaurantPersonalization"
                          size="lg"
                          placeholder={t('coverImage.placeholder')}
                          onPendingUploadChange={handlePendingUploadChange}
                          onPendingDeletionChange={handlePendingDeletionChange}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </CardContent>
            </Card>
          </div>

          {selectedRestaurant.slug && (
            <MenuQrCard slug={selectedRestaurant.slug} restaurantName={selectedRestaurant.name} />
          )}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Palette className="h-5 w-5" />
                {t('brandColor.title')}
              </CardTitle>
              <CardDescription>{t('brandColor.description')}</CardDescription>
            </CardHeader>
            <CardContent>
              <FormField
                control={personalizationForm.control}
                name="brand_color"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <BrandColorField value={field.value ?? ""} onChange={field.onChange} />
                    </FormControl>
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>

          {/* Save Button */}
          <div className="flex items-center justify-between pt-4 border-t border-gray-200 dark:border-[var(--color-border)]">
            <div className="text-sm text-muted-foreground">
              {pendingUploads.length > 0 && (
                <span className="text-yellow-600 dark:text-yellow-400">
                  {t('pendingUploads', { count: pendingUploads.length })}
                </span>
              )}
              {pendingDeletions.length > 0 && (
                <span className="text-red-600 dark:text-red-400 ml-2">
                  {t('pendingDeletions', { count: pendingDeletions.length })}
                </span>
              )}
            </div>
            <Button 
              type="submit" 
              disabled={isUpdatingRestaurant || (!personalizationForm.formState.isDirty && pendingUploads.length === 0 && pendingDeletions.length === 0)}
              size="lg"
              className="flex items-center gap-2 bg-tasteo-gray hover:bg-tasteo-gray text-white min-w-[140px]"
            >
              {isUpdatingRestaurant ? (
                <>
                  <Save className="h-4 w-4" />
                  {t('buttons.saving')}
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  {t('buttons.save')}
                </>
              )}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  )
}

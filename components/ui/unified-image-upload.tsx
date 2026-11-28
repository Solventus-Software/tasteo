"use client"

import { useState, useCallback, useEffect } from "react"
import { Check, Edit3, Trash2, User, Image as ImageIcon } from "lucide-react"
import Image from "next/image"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  Cropper,
  CropperCropArea,
  CropperDescription,
  CropperImage,
} from "@/components/ui/cropper"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

type CropArea = {
  x: number
  y: number
  width: number
  height: number
}

export type PendingImage = {
  id: string
  file: File
  tempUrl: string
  cropData?: CropArea
}

interface UnifiedImageUploadProps {
  value?: string
  onChange: (value: string) => void
  onRemove?: () => void
  disabled?: boolean
  className?: string
  placeholder?: string
  variant: "profile" | "menu" | "restaurantPersonalization" | "square"
  size?: "sm" | "md" | "lg"
  onPendingUploadChange?: (file: File | string, tempUrl: string) => void
  onPendingDeletionChange?: (imageUrl: string, bucket: string) => void
}

export function UnifiedImageUpload({
  value,
  onChange,
  onRemove,
  disabled,
  className,
  placeholder,
  variant,
  size = "md",
  onPendingUploadChange,
  onPendingDeletionChange
}: UnifiedImageUploadProps) {
  const t = useTranslations("common.imageUpload")
  const [isDragOver, setIsDragOver] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const [showCropper, setShowCropper] = useState(false)
  const [tempImageUrl, setTempImageUrl] = useState<string | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [cropData, setCropData] = useState<CropArea | null>(null)
  const [isEditing, setIsEditing] = useState(false)
  const [isLoadingImage, setIsLoadingImage] = useState(false)
  const [shouldOpenDialog, setShouldOpenDialog] = useState(false)

  // Open dialog when shouldOpenDialog is true
  useEffect(() => {
    if (shouldOpenDialog) {
      setShowCropper(true)
      setShouldOpenDialog(false)
    }
  }, [shouldOpenDialog])

  // Configuration based on variant
  const config = {
    profile: {
      bucket: "user-images",
      cropShape: "rounded-full",
      aspectRatio: 1,
      maxSize: 10 * 1024 * 1024, // 10MB for profile pictures
      sizeClasses: {
        sm: "w-20 h-20",
        md: "w-32 h-32",
        lg: "w-40 h-40"
      },
      placeholder: placeholder || t("dropProfile"),
      icon: User
    },
    menu: {
      bucket: "menu-images",
      cropShape: "rounded-lg",
      aspectRatio: 16/9,
      maxSize: 5 * 1024 * 1024, // 5MB
      sizeClasses: {
        sm: "w-32 h-24",
        md: "w-48 h-32",
        lg: "w-64 h-40"
      },
      placeholder: placeholder || t("dropImage"),
      icon: ImageIcon
    },
    square: {
      bucket: "menu-images",
      cropShape: "rounded-lg",
      aspectRatio: 1,
      maxSize: 5 * 1024 * 1024, // 5MB
      sizeClasses: {
        sm: "w-32 h-32",
        md: "w-48 h-48",
        lg: "w-64 h-64"
      },
      placeholder: placeholder || t("dropImage"),
      icon: ImageIcon
    },
    restaurantPersonalization: {
      bucket: "restaurant-images",
      cropShape: "rounded-lg",
      aspectRatio: 1,
      maxSize: 5 * 1024 * 1024, // 5MB
      sizeClasses: {
        sm: "w-24 h-24",
        md: "w-32 h-32",
        lg: "w-40 h-40"
      },
      placeholder: placeholder || t("dropImage"),
      icon: ImageIcon
    }
  }

  const currentConfig = config[variant]
  const IconComponent = currentConfig.icon

  const handleFile = useCallback(async (file: File) => {
    if (!file) return

    // Validate file type
    if (!file.type.startsWith('image/')) {
      alert(t("invalidFile"))
      return
    }

    // Validate file size (variant-specific: profile 10MB, others 5MB)
    const maxSizeMB = currentConfig.maxSize / (1024 * 1024)
    if (file.size > currentConfig.maxSize) {
      alert(t("fileTooLarge", { max: maxSizeMB }))
      return
    }

    // Create temporary URL for cropper
    const url = URL.createObjectURL(file)
    setTempImageUrl(url)
    setSelectedFile(file)
    setCropData(null)
    setShowCropper(true)
    setIsEditing(false)
  }, [currentConfig.maxSize, t])

  const handleEditImage = useCallback(async () => {
    if (!value) {
      return
    }

    // Set up for editing
    setIsEditing(true)
    setIsLoadingImage(true)
    setCropData(null)
    
    // Clear any previous temp image
    if (tempImageUrl) {
      URL.revokeObjectURL(tempImageUrl)
      setTempImageUrl(null)
    }
    setSelectedFile(null)
    
    // Trigger dialog to open via useEffect
    setShouldOpenDialog(true)

    try {
      // Fetch the existing image
      const response = await fetch(value)
      const blob = await response.blob()

      // Create a File object from the blob
      const file = new File([blob], 'image.webp', { type: blob.type })

      // Create a blob URL for the cropper (needed for CORS and proper rendering)
      const blobUrl = URL.createObjectURL(blob)

      // Set the image URL and file - dialog is already open
      setTempImageUrl(blobUrl)
      setSelectedFile(file)
      setIsLoadingImage(false)
    } catch (error) {
      console.error('Error loading image for editing:', error)
      setIsLoadingImage(false)
      setShowCropper(false)
      setIsEditing(false)
      alert(t("loadError"))
    }
  }, [value, tempImageUrl, t])

  const handleCropComplete = useCallback(async () => {
    if (!selectedFile || !cropData || !tempImageUrl) return

    try {
      setIsProcessing(true)
      setShowCropper(false)

      // Create a canvas to crop the image
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Could not get canvas context')

      // Create an image element to load the file
      const img = new window.Image()
      img.crossOrigin = 'anonymous'
      
      img.onload = async () => {
        try {
          // Set canvas dimensions to crop area
          canvas.width = cropData.width
          canvas.height = cropData.height

          // Draw the cropped portion
          ctx.drawImage(
            img,
            cropData.x,
            cropData.y,
            cropData.width,
            cropData.height,
            0,
            0,
            cropData.width,
            cropData.height
          )

          // Convert canvas to WebP blob for better compression
          canvas.toBlob(async (blob) => {
            if (!blob) {
              throw new Error('Failed to create blob from canvas')
            }

            // Create new file from cropped blob with WebP format
            const croppedFile = new File([blob], selectedFile.name.replace(/\.[^/.]+$/, '.webp'), {
              type: 'image/webp',
              lastModified: Date.now(),
            })

            // Create temporary URL for preview
            const tempUrl = URL.createObjectURL(croppedFile)
            
            // Notify parent about pending upload
            onPendingUploadChange?.(croppedFile, tempUrl)
            
            // Update form with temporary URL (will be uploaded when form is saved)
            onChange(tempUrl)
            setIsProcessing(false)
            
            // Cleanup
            if (tempImageUrl) {
              URL.revokeObjectURL(tempImageUrl)
              setTempImageUrl(null)
            }
            setSelectedFile(null)
            setCropData(null)
            setIsEditing(false)
          }, 'image/webp', 0.9)
        } catch (error) {
          console.error('Error processing cropped image:', error)
          setIsProcessing(false)
          alert(t("processError"))
        }
      }

      img.src = tempImageUrl
    } catch (error) {
      console.error('Error processing cropped image:', error)
      setIsProcessing(false)
      alert(t("processError"))
    }
  }, [selectedFile, cropData, tempImageUrl, onChange, onPendingUploadChange, t])

  const handleRemove = useCallback(() => {
    if (value) {
      // Check if this is a temporary URL (pending upload)
      if (value.startsWith('blob:')) {
        // Remove from pending uploads - signal with empty string to indicate removal
        onPendingUploadChange?.('', value) // Signal to remove
      } else {
        // This is an existing uploaded image, add to pending deletions
        onPendingDeletionChange?.(value, currentConfig.bucket)
      }
    }
    
    onChange('')
    onRemove?.()
  }, [onChange, onRemove, value, onPendingUploadChange, onPendingDeletionChange, currentConfig.bucket])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragOver(false)

    const file = e.dataTransfer.files[0]
    if (file) {
      handleFile(file)
    }
  }, [handleFile])

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragOver(true)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragOver(false)
  }, [])

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      handleFile(file)
    }
  }, [handleFile])

  const handleCancelCrop = useCallback(() => {
    setShowCropper(false)
    setIsLoadingImage(false)
    if (tempImageUrl) {
      URL.revokeObjectURL(tempImageUrl)
      setTempImageUrl(null)
    }
    setSelectedFile(null)
    setCropData(null)
    setIsEditing(false)
  }, [tempImageUrl])

  const handleDialogOpenChange = useCallback((open: boolean) => {
    setShowCropper(open)
    if (!open) {
      // Clean up when dialog is closed
      setIsLoadingImage(false)
      if (tempImageUrl && tempImageUrl.startsWith('blob:')) {
        URL.revokeObjectURL(tempImageUrl)
      }
      setTempImageUrl(null)
      setSelectedFile(null)
      setCropData(null)
      setIsEditing(false)
    }
  }, [tempImageUrl])

  // Check if current value is a temporary URL (pending upload)
  const isPendingUpload = value?.startsWith('blob:')

  if (value) {
    // Determine aspect ratio class based on variant
    const aspectClass = variant === "profile"
      ? currentConfig.sizeClasses[size]
      : variant === "square"
      ? "aspect-square"
      : "aspect-video"

    return (
      <>
        <div className={cn("space-y-3", className)}>
          <div className={cn(
            "relative overflow-hidden bg-gray-100",
            aspectClass,
            currentConfig.cropShape
          )}>
            <Image
              src={value}
              alt={variant === "profile" ? t("profileAlt") : t("imageAlt")}
              fill
              className="object-cover"
              priority
            />

            {/* Pending upload indicator */}
            {isPendingUpload && (
              <div className="absolute top-2 left-2">
                <div className="bg-yellow-500 text-white text-xs px-2 py-1 rounded-full flex items-center gap-1">
                  <div className="w-1.5 h-1.5 bg-white rounded-full animate-pulse" />
                  {t("pendingUpload")}
                </div>
              </div>
            )}
          </div>

          {/* Action buttons below image */}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="flex-1 gap-2"
              onClick={handleEditImage}
              disabled={disabled || isLoadingImage}
            >
              <Edit3 className="h-4 w-4" />
              {isLoadingImage ? t("loading") : t("editImage")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="flex-1 gap-2 text-red-600 hover:text-red-700 hover:bg-red-50"
              onClick={handleRemove}
              disabled={disabled}
            >
              <Trash2 className="h-4 w-4" />
              {t("removeImage")}
            </Button>
          </div>
        </div>

        <Dialog open={showCropper} onOpenChange={handleDialogOpenChange}>
          <DialogContent className="max-w-4xl">
            <DialogHeader>
              <DialogTitle>
                {isEditing
                  ? (variant === "profile" ? t("editProfile") : t("editImage"))
                  : (variant === "profile" ? t("cropProfile") : t("cropImage"))
                }
              </DialogTitle>
              <DialogDescription>
                {isEditing
                  ? t("editDescription")
                  : t("cropDescription")
                }
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col items-center gap-4">
              {isLoadingImage ? (
                <div className="flex flex-col items-center justify-center h-80 w-full gap-4">
                  <div className="animate-spin rounded-full border-b-2 border-primary h-8 w-8" />
                  <p className="text-gray-600">{t("loadingImage")}</p>
                </div>
              ) : tempImageUrl ? (
                <Cropper
                  className={variant === "profile" ? "h-80 w-80" : "h-80 w-full"}
                  minZoom={1}
                  maxZoom={3}
                  image={tempImageUrl}
                  onCropChange={setCropData}
                  aspectRatio={currentConfig.aspectRatio}
                >
                  <CropperDescription>{t("cropperHelp")}</CropperDescription>
                  <CropperImage />
                  <CropperCropArea 
                    className={variant === "profile" ? "rounded-full" : ""} 
                  />
                </Cropper>
              ) : null}
              <div className="flex gap-2">
                <Button variant="outline" onClick={handleCancelCrop}>
                  {t("cancel")}
                </Button>
                <Button 
                  onClick={handleCropComplete}
                  disabled={!cropData || isLoadingImage}
                >
                  <Check className="h-4 w-4 mr-2" />
                  {isEditing 
                    ? t("saveChanges") 
                    : (variant === "profile" ? t("cropAndUse") : t("cropAndPrepare"))
                  }
                </Button>
              </div>
              {cropData && (
                <p className="text-xs text-gray-500">
                  {t("selectedArea", { size: `${Math.round(cropData.width)}x${Math.round(cropData.height)}px` })}
                </p>
              )}
            </div>
          </DialogContent>
        </Dialog>
      </>
    )
  }

  // Determine aspect ratio class for empty state
  const emptyAspectClass = variant === "profile"
    ? currentConfig.sizeClasses[size]
    : variant === "square"
    ? "aspect-square p-6"
    : "aspect-video p-6"

  return (
    <>
      <div
        className={cn(
          "relative border-2 border-dashed transition-colors flex items-center justify-center",
          emptyAspectClass,
          variant === "profile" ? "rounded-full" : "rounded-lg",
          isDragOver ? "border-primary bg-primary/5" : "border-gray-300",
          disabled && "opacity-50 cursor-not-allowed",
          className
        )}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
      >
        <input
          type="file"
          accept="image/*"
          onChange={handleFileSelect}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          disabled={disabled || isProcessing}
        />
        
        <div className="text-center">
          {isProcessing ? (
            <div className="flex flex-col items-center space-y-2">
              <div className={cn(
                "animate-spin rounded-full border-b-2 border-primary",
                variant === "profile" ? "h-6 w-6" : "h-8 w-8"
              )} />
              <p className={cn(
                "text-gray-600",
                variant === "profile" ? "text-xs" : "text-sm"
              )}>
                {t("processing")}
              </p>
            </div>
          ) : (
            <>
              <div className="flex justify-center mb-2">
                <div className={cn(
                  "rounded-full bg-gray-100",
                  variant === "profile" ? "p-2" : "p-3"
                )}>
                  <IconComponent className={cn(
                    "text-gray-600",
                    variant === "profile" ? "h-4 w-4" : "h-6 w-6"
                  )} />
                </div>
              </div>
              <p className={cn(
                "text-gray-600 text-center px-2",
                variant === "profile" ? "text-xs" : "text-sm mb-2"
              )}>
                {currentConfig.placeholder}
              </p>
              <p className="text-xs text-gray-500 text-center px-2 mt-1">
                {t("convertsToWebp")}
              </p>
              <p className="text-xs text-blue-600 mt-2">
                {t("uploadsOnSave")}
              </p>
            </>
          )}
        </div>
      </div>

      <Dialog open={showCropper} onOpenChange={handleDialogOpenChange}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>
              {isEditing
                ? (variant === "profile" ? t("editProfile") : t("editImage"))
                : (variant === "profile" ? t("cropProfile") : t("cropImage"))
              }
            </DialogTitle>
            <DialogDescription>
              {isEditing
                ? t("editDescription")
                : t("cropDescription")
              }
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center gap-4">
            {isLoadingImage ? (
              <div className="flex flex-col items-center justify-center h-80 w-full gap-4">
                <div className="animate-spin rounded-full border-b-2 border-primary h-8 w-8" />
                <p className="text-gray-600">{t("loadingImage")}</p>
              </div>
            ) : tempImageUrl ? (
              <Cropper
                className={variant === "profile" ? "h-80 w-80" : "h-80 w-full"}
                minZoom={1}
                maxZoom={3}
                image={tempImageUrl}
                onCropChange={setCropData}
                aspectRatio={currentConfig.aspectRatio}
              >
                <CropperDescription>{t("cropperHelp")}</CropperDescription>
                <CropperImage />
                <CropperCropArea 
                  className={variant === "profile" ? "rounded-full" : ""} 
                />
              </Cropper>
            ) : null}
            <div className="flex gap-2">
              <Button variant="outline" onClick={handleCancelCrop}>
                {t("cancel")}
              </Button>
              <Button 
                onClick={handleCropComplete}
                disabled={!cropData || isLoadingImage}
              >
                <Check className="h-4 w-4 mr-2" />
                {isEditing 
                  ? t("saveChanges") 
                  : (variant === "profile" ? t("cropAndUse") : t("cropAndPrepare"))
                }
              </Button>
            </div>
            {cropData && (
              <p className="text-xs text-gray-500">
                {t("selectedArea", { size: `${Math.round(cropData.width)}x${Math.round(cropData.height)}px` })}
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

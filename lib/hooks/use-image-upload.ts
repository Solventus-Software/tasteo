import { getErrorMessage } from "@/lib/hooks/convex-mutation-helpers"
import { useState, useCallback } from "react"
import { useMutation } from "convex/react"
import { api } from "@/convex/_generated/api"
import { Id } from "@/convex/_generated/dataModel"

export interface PendingImage {
  id: string
  file: File
  tempUrl: string
  cropData?: {
    x: number
    y: number
    width: number
    height: number
  }
}

export interface PendingDeletion {
  id: string
  imageUrl: string
  bucket: string
}

export function useImageUpload() {
  const [pendingUploads, setPendingUploads] = useState<PendingImage[]>([])
  const [pendingDeletions, setPendingDeletions] = useState<PendingDeletion[]>([])

  // Convex mutations for file storage
  const generateUploadUrl = useMutation(api.storage.generateUploadUrl)
  const storeFileMetadata = useMutation(api.storage.storeFileMetadata)
  const deleteFileByUrl = useMutation(api.storage.deleteFileByUrl)

  // Add a pending upload (called when user selects/crops an image)
  const addPendingUpload = useCallback((file: File, tempUrl: string) => {
    const id = `upload_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
    const pendingUpload: PendingImage = { id, file, tempUrl }
    setPendingUploads(prev => [...prev, pendingUpload])
  }, [])

  // Remove a pending upload (called when user removes an image before saving)
  const removePendingUpload = useCallback((tempUrl: string) => {
    setPendingUploads(prev => prev.filter(upload => upload.id !== pendingUploads.find(u => u.tempUrl === tempUrl)?.id))
    // Cleanup the blob URL
    URL.revokeObjectURL(tempUrl)
  }, [pendingUploads])

  // Add a pending deletion (called when user removes an existing image)
  const addPendingDeletion = useCallback((imageUrl: string, bucket: string) => {
    const id = `deletion_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
    const pendingDeletion: PendingDeletion = { id, imageUrl, bucket }
    setPendingDeletions(prev => [...prev, pendingDeletion])
  }, [])

  // Remove a pending deletion (called when user cancels form)
  const removePendingDeletion = useCallback((imageUrl: string) => {
    setPendingDeletions(prev => prev.filter(deletion => deletion.imageUrl !== imageUrl))
  }, [])

  // Upload all pending images using Convex storage
  const uploadPendingImages = useCallback(async (
    restaurantId?: string,
    folder: string = "items"
  ) => {
    if (pendingUploads.length === 0) return []

    const results = []

    for (const upload of pendingUploads) {
      try {
        // Step 1: Generate upload URL from Convex
        const { uploadUrl } = await generateUploadUrl({})

        // Step 2: Upload file directly to Convex storage
        const response = await fetch(uploadUrl, {
          method: "POST",
          headers: {
            "Content-Type": upload.file.type,
          },
          body: upload.file,
        })

        if (!response.ok) {
          throw new Error(`Upload failed: ${response.statusText}`)
        }

        const { storageId } = await response.json()

        // Step 3: Store file metadata and get URL
        const result = await storeFileMetadata({
          storageId: storageId as Id<"_storage">,
          folder: restaurantId ? folder : "avatar",
          restaurantId: restaurantId as Id<"restaurants"> | undefined,
          fileName: upload.file.name,
          fileType: upload.file.type,
          fileSize: upload.file.size,
        })

        results.push({
          tempUrl: upload.tempUrl,
          finalUrl: result.url,
          success: true
        })
      } catch (error) {
        console.error('Error uploading image:', error)
        results.push({
          tempUrl: upload.tempUrl,
          success: false,
          error: getErrorMessage(error)
        })
      }
    }

    return results
  }, [pendingUploads, generateUploadUrl, storeFileMetadata])

  // Delete all pending deletions
  const deletePendingImages = useCallback(async () => {
    if (pendingDeletions.length === 0) return []

    const results = []

    for (const deletion of pendingDeletions) {
      try {
        await deleteFileByUrl({
          fileUrl: deletion.imageUrl,
        })
        results.push({ success: true, imageUrl: deletion.imageUrl })
      } catch (error) {
        results.push({
          success: false,
          imageUrl: deletion.imageUrl,
          error: getErrorMessage(error)
        })
      }
    }

    return results
  }, [pendingDeletions, deleteFileByUrl])

  // Clear all pending states (called after successful form submission)
  const clearPendingStates = useCallback(() => {
    // Cleanup blob URLs
    pendingUploads.forEach(upload => URL.revokeObjectURL(upload.tempUrl))
    setPendingUploads([])
    setPendingDeletions([])
  }, [pendingUploads])

  // Reset all pending states (called when form is cancelled)
  const resetPendingStates = useCallback(() => {
    // Cleanup blob URLs
    pendingUploads.forEach(upload => URL.revokeObjectURL(upload.tempUrl))
    setPendingUploads([])
    setPendingDeletions([])
  }, [pendingUploads])

  return {
    pendingUploads,
    pendingDeletions,
    addPendingUpload,
    removePendingUpload,
    addPendingDeletion,
    removePendingDeletion,
    uploadPendingImages,
    deletePendingImages,
    clearPendingStates,
    resetPendingStates
  }
}

/**
 * Hook for cleaning up entity images (e.g., when deleting a category/item).
 * Deletes multiple image files from Convex storage.
 */
export function useCleanupEntityImages() {
  const deleteMultipleFiles = useMutation(api.storage.deleteMultipleFiles)

  const mutateAsync = useCallback(async (args: { imageUrls: string[]; bucket?: string }) => {
    if (!args.imageUrls || args.imageUrls.length === 0) return { success: true }

    try {
      const result = await deleteMultipleFiles({ fileUrls: args.imageUrls })
      return result
    } catch (error) {
      console.error('Failed to cleanup images:', error)
      return { success: false, error: getErrorMessage(error) }
    }
  }, [deleteMultipleFiles])

  return {
    mutateAsync,
    mutate: mutateAsync,
  }
}

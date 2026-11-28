/**
 * Convex File Storage Functions
 *
 * Handles file uploads for menu images, avatars, and restaurant personalization
 * using Convex's built-in file storage.
 *
 * Storage patterns:
 * - Menu images: items/, categories/
 * - User images: avatars/
 * - Restaurant images: personalization/
 *
 * @see https://docs.convex.dev/file-storage
 */

import { mutation, query } from "./lib/server";
import { v } from "convex/values";
import { requireCurrentUser } from "./lib/auth";
import { checkRestaurantAccess } from "./lib/permissions";
import { ConvexError } from "convex/values";

// =============================================================================
// Upload URL Generation
// =============================================================================

/**
 * Generate a pre-signed upload URL for client-side file upload.
 *
 * This is the primary function for initiating file uploads.
 * The client will use this URL to upload the file directly to Convex storage.
 *
 * @returns Object with uploadUrl for client to POST file to
 */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    // Require authentication for uploads
    await requireCurrentUser(ctx);

    // Generate upload URL
    const uploadUrl = await ctx.storage.generateUploadUrl();

    return { uploadUrl };
  },
});

/**
 * Generate upload URL for restaurant images (requires restaurant access).
 *
 * @param restaurantId - Restaurant to upload for
 * @returns Object with uploadUrl
 */
export const generateRestaurantUploadUrl = mutation({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    // Verify access to restaurant
    const accessResult = await checkRestaurantAccess(ctx, args.restaurantId);
    if (!accessResult) {
      throw new ConvexError({
        code: "UNAUTHORIZED",
        message: "No access to this restaurant",
      });
    }

    // Check for menu permission (needed for image uploads)
    // accessResult is the staff document directly from checkRestaurantAccess
    const permissions = accessResult.permissions;
    if (!permissions?.menu && !permissions?.settings) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "No permission to upload images for this restaurant",
      });
    }

    // Generate upload URL
    const uploadUrl = await ctx.storage.generateUploadUrl();

    return { uploadUrl };
  },
});

// =============================================================================
// File Metadata Management
// =============================================================================

/**
 * Store metadata about an uploaded file.
 *
 * Called after the client has successfully uploaded a file.
 *
 * @param storageId - The Convex storage ID returned from the upload
 * @param folder - Category of the file (items, categories, avatars, personalization)
 * @param restaurantId - Optional restaurant association
 * @param fileName - Original file name
 * @param fileType - MIME type
 * @param fileSize - Size in bytes
 */
export const storeFileMetadata = mutation({
  args: {
    storageId: v.id("_storage"),
    folder: v.string(),
    restaurantId: v.optional(v.id("restaurants")),
    fileName: v.string(),
    fileType: v.string(),
    fileSize: v.number(),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    // Verify restaurant access if restaurant-specific upload
    if (args.restaurantId) {
      const accessResult = await checkRestaurantAccess(ctx, args.restaurantId);
      if (!accessResult) {
        throw new ConvexError({
          code: "UNAUTHORIZED",
          message: "No access to this restaurant",
        });
      }
    }

    const now = Date.now();

    // Store file metadata
    const fileId = await ctx.db.insert("files", {
      storage_id: args.storageId,
      user_id: user._id,
      restaurant_id: args.restaurantId,
      folder: args.folder,
      file_name: args.fileName,
      file_type: args.fileType,
      file_size: args.fileSize,
      created_at: now,
    });

    // Get the URL for the file
    const url = await ctx.storage.getUrl(args.storageId);

    return {
      fileId,
      url,
      storageId: args.storageId,
    };
  },
});

/**
 * Get file URL by storage ID.
 *
 * @param storageId - Convex storage ID
 * @returns The file URL or null
 */
export const getFileUrl = query({
  args: {
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    const url = await ctx.storage.getUrl(args.storageId);
    return { url };
  },
});

/**
 * Get file metadata by ID.
 *
 * @param fileId - The file record ID
 */
export const getFileMetadata = query({
  args: {
    fileId: v.id("files"),
  },
  handler: async (ctx, args) => {
    const file = await ctx.db.get(args.fileId);
    if (!file) {
      return null;
    }

    const url = await ctx.storage.getUrl(file.storage_id);

    return {
      ...file,
      url,
    };
  },
});

// =============================================================================
// File Deletion
// =============================================================================

/**
 * Delete a file by its storage ID.
 *
 * @param storageId - Convex storage ID
 */
export const deleteFile = mutation({
  args: {
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    // Find file metadata
    const file = await ctx.db
      .query("files")
      .withIndex("by_storage_id", (q) => q.eq("storage_id", args.storageId))
      .unique();

    // Verify ownership or restaurant access
    if (file) {
      if (file.user_id !== user._id) {
        if (file.restaurant_id) {
          const accessResult = await checkRestaurantAccess(ctx, file.restaurant_id);
          if (!accessResult) {
            throw new ConvexError({
              code: "UNAUTHORIZED",
              message: "No permission to delete this file",
            });
          }
        } else {
          throw new ConvexError({
            code: "UNAUTHORIZED",
            message: "No permission to delete this file",
          });
        }
      }

      // Delete metadata record
      await ctx.db.delete(file._id);
    }

    // Delete from storage
    await ctx.storage.delete(args.storageId);

    return { success: true };
  },
});

/**
 * Delete a file by URL.
 *
 * Extracts the storage ID from the URL and deletes the file.
 * Used when you only have the URL (from database field).
 *
 * @param fileUrl - The full Convex storage URL
 */
export const deleteFileByUrl = mutation({
  args: {
    fileUrl: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    // Find file metadata by URL
    // Convex URLs contain the storage ID - we need to find it in our files table
    const files = await ctx.db.query("files").collect();

    let matchingFile = null;
    for (const file of files) {
      const url = await ctx.storage.getUrl(file.storage_id);
      if (url === args.fileUrl) {
        matchingFile = file;
        break;
      }
    }

    if (matchingFile) {
      // Verify ownership or restaurant access
      if (matchingFile.user_id !== user._id) {
        if (matchingFile.restaurant_id) {
          const accessResult = await checkRestaurantAccess(ctx, matchingFile.restaurant_id);
          if (!accessResult) {
            throw new ConvexError({
              code: "UNAUTHORIZED",
              message: "No permission to delete this file",
            });
          }
        } else {
          throw new ConvexError({
            code: "UNAUTHORIZED",
            message: "No permission to delete this file",
          });
        }
      }

      // Delete from storage
      await ctx.storage.delete(matchingFile.storage_id);

      // Delete metadata record
      await ctx.db.delete(matchingFile._id);
    }

    return { success: true };
  },
});

/**
 * Delete multiple files by URLs.
 *
 * @param fileUrls - Array of file URLs to delete
 */
export const deleteMultipleFiles = mutation({
  args: {
    fileUrls: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    const results: { url: string; success: boolean; error?: string }[] = [];
    const files = await ctx.db.query("files").collect();

    for (const url of args.fileUrls) {
      try {
        // Find matching file
        let matchingFile = null;
        for (const file of files) {
          const fileUrl = await ctx.storage.getUrl(file.storage_id);
          if (fileUrl === url) {
            matchingFile = file;
            break;
          }
        }

        if (matchingFile) {
          // Verify ownership or restaurant access
          let hasAccess = matchingFile.user_id === user._id;

          if (!hasAccess && matchingFile.restaurant_id) {
            const accessResult = await checkRestaurantAccess(ctx, matchingFile.restaurant_id);
            hasAccess = !!accessResult;
          }

          if (hasAccess) {
            await ctx.storage.delete(matchingFile.storage_id);
            await ctx.db.delete(matchingFile._id);
            results.push({ url, success: true });
          } else {
            results.push({ url, success: false, error: "No permission" });
          }
        } else {
          // File not found in metadata - might be old/orphaned
          results.push({ url, success: true });
        }
      } catch (error) {
        results.push({
          url,
          success: false,
          error: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }

    return {
      success: results.every((r) => r.success),
      results,
    };
  },
});

// =============================================================================
// User-Specific Uploads
// =============================================================================

/**
 * Generate upload URL for user avatar.
 *
 * @returns Object with uploadUrl
 */
export const generateAvatarUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireCurrentUser(ctx);
    const uploadUrl = await ctx.storage.generateUploadUrl();
    return { uploadUrl };
  },
});

/**
 * Store user avatar after upload.
 *
 * @param storageId - The storage ID from the upload
 */
export const storeUserAvatar = mutation({
  args: {
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    // Get URL for the uploaded file
    const url = await ctx.storage.getUrl(args.storageId);

    // Store file metadata
    const now = Date.now();
    await ctx.db.insert("files", {
      storage_id: args.storageId,
      user_id: user._id,
      folder: "avatars",
      file_name: `avatar-${user._id}`,
      file_type: "image/webp",
      file_size: 0, // We don't have size info after upload
      created_at: now,
    });

    // Update user's avatar URL
    await ctx.db.patch(user._id, {
      avatar_url: url ?? undefined,
      updated_at: now,
    });

    return {
      url,
      storageId: args.storageId,
    };
  },
});

// =============================================================================
// Restaurant-Specific Uploads
// =============================================================================

/**
 * Store restaurant logo after upload.
 *
 * @param restaurantId - Restaurant to update
 * @param storageId - The storage ID from the upload
 */
export const storeRestaurantLogo = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    // Verify restaurant access
    const accessResult = await checkRestaurantAccess(ctx, args.restaurantId);
    if (!accessResult) {
      throw new ConvexError({
        code: "UNAUTHORIZED",
        message: "No access to this restaurant",
      });
    }

    // Get URL for the uploaded file
    const url = await ctx.storage.getUrl(args.storageId);

    // Store file metadata
    const now = Date.now();
    await ctx.db.insert("files", {
      storage_id: args.storageId,
      user_id: user._id,
      restaurant_id: args.restaurantId,
      folder: "personalization",
      file_name: `logo-${args.restaurantId}`,
      file_type: "image/webp",
      file_size: 0,
      created_at: now,
    });

    // Update restaurant's logo URL
    await ctx.db.patch(args.restaurantId, {
      logo_url: url ?? undefined,
      updated_at: now,
    });

    return {
      url,
      storageId: args.storageId,
    };
  },
});

/**
 * Store restaurant cover image after upload.
 *
 * @param restaurantId - Restaurant to update
 * @param storageId - The storage ID from the upload
 */
export const storeRestaurantCoverImage = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    // Verify restaurant access
    const accessResult = await checkRestaurantAccess(ctx, args.restaurantId);
    if (!accessResult) {
      throw new ConvexError({
        code: "UNAUTHORIZED",
        message: "No access to this restaurant",
      });
    }

    // Get URL for the uploaded file
    const url = await ctx.storage.getUrl(args.storageId);

    // Store file metadata
    const now = Date.now();
    await ctx.db.insert("files", {
      storage_id: args.storageId,
      user_id: user._id,
      restaurant_id: args.restaurantId,
      folder: "personalization",
      file_name: `cover-${args.restaurantId}`,
      file_type: "image/webp",
      file_size: 0,
      created_at: now,
    });

    // Update restaurant's cover image URL
    await ctx.db.patch(args.restaurantId, {
      cover_image_url: url ?? undefined,
      updated_at: now,
    });

    return {
      url,
      storageId: args.storageId,
    };
  },
});

// =============================================================================
// Menu Item Image Uploads
// =============================================================================

/**
 * Store menu item image after upload.
 *
 * @param itemId - Menu item to update
 * @param storageId - The storage ID from the upload
 */
export const storeItemImage = mutation({
  args: {
    itemId: v.id("items"),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    // Get item to find restaurant
    const item = await ctx.db.get(args.itemId);
    if (!item) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Item not found",
      });
    }

    // Get category to find restaurant
    const category = await ctx.db.get(item.category_id);
    if (!category) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Category not found",
      });
    }

    // Verify restaurant access
    const accessResult = await checkRestaurantAccess(ctx, category.restaurant_id);
    if (!accessResult) {
      throw new ConvexError({
        code: "UNAUTHORIZED",
        message: "No access to this restaurant",
      });
    }

    // Get URL for the uploaded file
    const url = await ctx.storage.getUrl(args.storageId);

    // Store file metadata
    const now = Date.now();
    await ctx.db.insert("files", {
      storage_id: args.storageId,
      user_id: user._id,
      restaurant_id: category.restaurant_id,
      folder: "items",
      file_name: `item-${args.itemId}`,
      file_type: "image/webp",
      file_size: 0,
      created_at: now,
    });

    // Update item's image URL
    await ctx.db.patch(args.itemId, {
      image_url: url ?? undefined,
      updated_at: now,
    });

    return {
      url,
      storageId: args.storageId,
    };
  },
});

/**
 * Store category image after upload.
 *
 * @param categoryId - Category to update
 * @param storageId - The storage ID from the upload
 */
export const storeCategoryImage = mutation({
  args: {
    categoryId: v.id("categories"),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx);

    // Get category to find restaurant
    const category = await ctx.db.get(args.categoryId);
    if (!category) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Category not found",
      });
    }

    // Verify restaurant access
    const accessResult = await checkRestaurantAccess(ctx, category.restaurant_id);
    if (!accessResult) {
      throw new ConvexError({
        code: "UNAUTHORIZED",
        message: "No access to this restaurant",
      });
    }

    // Get URL for the uploaded file
    const url = await ctx.storage.getUrl(args.storageId);

    // Store file metadata
    const now = Date.now();
    await ctx.db.insert("files", {
      storage_id: args.storageId,
      user_id: user._id,
      restaurant_id: category.restaurant_id,
      folder: "categories",
      file_name: `category-${args.categoryId}`,
      file_type: "image/webp",
      file_size: 0,
      created_at: now,
    });

    // Update category's image URL
    await ctx.db.patch(args.categoryId, {
      image_url: url ?? undefined,
      updated_at: now,
    });

    return {
      url,
      storageId: args.storageId,
    };
  },
});

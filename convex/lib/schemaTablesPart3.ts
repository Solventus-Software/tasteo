/* eslint-disable @typescript-eslint/no-unused-vars */
import { defineTable } from "convex/server";
import { v } from "convex/values";

export const schemaTablesPart3 = {
  files: defineTable({
    // Storage reference
    storage_id: v.id("_storage"),

    // Ownership
    user_id: v.id("users"),
    restaurant_id: v.optional(v.id("restaurants")),

    // Metadata
    folder: v.string(), // items, categories, avatars, personalization
    file_name: v.string(),
    file_type: v.string(),
    file_size: v.number(),

    // Timestamp
    created_at: v.number(),
  })
    .index("by_storage_id", ["storage_id"])
    .index("by_user_id", ["user_id"])
    .index("by_restaurant_id", ["restaurant_id"])
    .index("by_folder", ["folder"]),
} as const;

import { v } from "convex/values";
import { query } from "./lib/server";
import { requirePermission } from "./lib/permissions";

const MAX_LIMIT = 500;
const DEFAULT_LIMIT = 100;

export const listRestaurantDbTransactions = query({
  args: {
    restaurantId: v.id("restaurants"),
    limit: v.optional(v.number()),
    tableName: v.optional(v.string()),
    documentId: v.optional(v.string()),
    operation: v.optional(
      v.union(
        v.literal("insert"),
        v.literal("patch"),
        v.literal("replace"),
        v.literal("delete")
      )
    ),
    fromTimestamp: v.optional(v.number()),
    toTimestamp: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, args.restaurantId, "settings");

    const requestedLimit = args.limit ?? DEFAULT_LIMIT;
    const safeLimit = Math.min(MAX_LIMIT, Math.max(1, requestedLimit));

    if (args.documentId) {
      const rows = await ctx.db
        .query("restaurant_db_transaction_logs")
        .withIndex("by_restaurant_and_document", (q) =>
          q.eq("restaurant_id", args.restaurantId).eq("document_id", args.documentId)
        )
        .order("desc")
        .take(safeLimit * 3);

      return rows
        .filter((row) => {
          if (args.tableName && row.table_name !== args.tableName) return false;
          if (args.operation && row.operation !== args.operation) return false;
          if (args.fromTimestamp && row.created_at < args.fromTimestamp) return false;
          if (args.toTimestamp && row.created_at > args.toTimestamp) return false;
          return true;
        })
        .slice(0, safeLimit);
    }

    const tableName = args.tableName;
    if (tableName) {
      const rows = await ctx.db
        .query("restaurant_db_transaction_logs")
        .withIndex("by_restaurant_and_table", (q) =>
          q.eq("restaurant_id", args.restaurantId).eq("table_name", tableName)
        )
        .order("desc")
        .take(safeLimit * 3);

      return rows
        .filter((row) => {
          if (args.operation && row.operation !== args.operation) return false;
          if (args.fromTimestamp && row.created_at < args.fromTimestamp) return false;
          if (args.toTimestamp && row.created_at > args.toTimestamp) return false;
          return true;
        })
        .slice(0, safeLimit);
    }

    const rows = await ctx.db
      .query("restaurant_db_transaction_logs")
      .withIndex("by_restaurant_and_created", (q) =>
        q.eq("restaurant_id", args.restaurantId)
      )
      .order("desc")
      .take(safeLimit * 3);

    return rows
      .filter((row) => {
        if (args.operation && row.operation !== args.operation) return false;
        if (args.fromTimestamp && row.created_at < args.fromTimestamp) return false;
        if (args.toTimestamp && row.created_at > args.toTimestamp) return false;
        return true;
      })
      .slice(0, safeLimit);
  },
});

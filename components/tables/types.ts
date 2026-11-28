import { Doc, Id } from "@/convex/_generated/dataModel"

/**
 * Table type - pure Convex document type for restaurant_tables
 *
 * Use `_id` for accessing the table's unique identifier.
 * All fields match the Convex schema exactly (snake_case).
 */
export type Table = Doc<"restaurant_tables">

/**
 * OrderSummary - slimmed down order info returned with tables
 * Matches the OrderSummary type in convex/tables.ts
 */
export type OrderSummary = {
  _id: Id<"orders">;
  customer_name?: string;
  status: Doc<"orders">["status"];
  payment_status: Doc<"orders">["payment_status"];
  total_amount?: number;
  created_at?: number;
  // Note: order_items is NOT included in the summary
  // If you need order_items, use a separate query
  order_items?: {
    quantity: number;
  }[];
};

/**
 * TableWithOrders - Table document with optional nested orders
 *
 * Used when fetching tables with their associated orders.
 * Orders here are summaries, not full order documents.
 */
export type TableWithOrders = Doc<"restaurant_tables"> & {
  orders?: OrderSummary[];
  section?: Doc<"restaurant_sections"> | null;
}

/**
 * Section type - pure Convex document type for restaurant_sections
 *
 * Use `_id` for accessing the section's unique identifier.
 */
export type Section = Doc<"restaurant_sections">

/**
 * TableStats - computed statistics for dashboard display
 *
 * This is not a database document, but a computed aggregate type.
 */
export interface TableStats {
  total: number
  available: number
  occupied: number
  reserved: number
  maintenance: number
  totalCapacity: number
  availableCapacity: number
  occupancyRate: number
}

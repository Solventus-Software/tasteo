/**
 * Seed/read helpers for the table-session characterization tests.
 *
 * Nothing here re-implements production logic. Sessions and orders are always
 * created through the real mutations; only fixture data (fiscal fields on the
 * restaurant) and document reads go through `t.run`.
 */
import { expect } from "vitest";
import { api } from "../../../convex/_generated/api";
import type { Doc, Id, TableNames } from "../../../convex/_generated/dataModel";
import type { Harness, SeededUser } from "../harness";

export type AuthedHarness = ReturnType<Harness["withIdentity"]>;

export function asUser(t: Harness, user: SeededUser): AuthedHarness {
  return t.withIdentity(user.identity);
}

/** Open a staff session on a table through `sessions.createStaffSession`. */
export async function openStaffSession(
  asOwner: AuthedHarness,
  tableId: Id<"restaurant_tables">,
  options: Partial<{ expectedGuests: number; customerName: string }> = {}
): Promise<Id<"table_sessions">> {
  const result = await asOwner.mutation(api.sessions.createStaffSession, {
    tableId,
    ...options,
  });
  return result.sessionId;
}

export interface TableOrderLine {
  itemId: Id<"items">;
  quantity: number;
}

/**
 * Create a staff order attached to a table session through `orders.create`.
 * `autoAccept` defaults to true so the order is `accepted` (the session
 * financial summary ignores `pending` orders).
 */
export async function createTableOrder(
  asOwner: AuthedHarness,
  input: {
    restaurantId: Id<"restaurants">;
    tableId: Id<"restaurant_tables">;
    sessionId?: Id<"table_sessions">;
    lines: TableOrderLine[];
    autoAccept?: boolean;
  }
): Promise<Doc<"orders">> {
  const { order } = await asOwner.mutation(api.orders.create, {
    restaurantId: input.restaurantId,
    tableId: input.tableId,
    tableSessionId: input.sessionId,
    autoAccept: input.autoAccept ?? true,
    items: input.lines.map((line) => ({ menuItemId: line.itemId, quantity: line.quantity })),
  });
  if (!order) throw new Error("orders.create returned no order document");
  return order;
}

/** Turn on Spanish invoicing for a restaurant (fiscal fields + flag). */
export async function enableInvoicing(t: Harness, restaurantId: Id<"restaurants">): Promise<void> {
  await t.run(async (ctx) => {
    await ctx.db.patch(restaurantId, {
      nif: "B12345678",
      legal_name: "Test Restaurant SL",
      fiscal_address: "Calle Falsa 123",
      invoicing_enabled: true,
      updated_at: Date.now(),
    } as never);
  });
}

export async function getDoc<T extends TableNames>(t: Harness, id: Id<T>): Promise<Doc<T>> {
  const doc = await t.run(async (ctx) => ctx.db.get(id));
  expect(doc, `document ${id} should exist`).not.toBeNull();
  return doc as Doc<T>;
}

export async function getDocOrNull<T extends TableNames>(
  t: Harness,
  id: Id<T>
): Promise<Doc<T> | null> {
  return t.run(async (ctx) => ctx.db.get(id));
}

export async function getOrderItems(t: Harness, orderId: Id<"orders">): Promise<Doc<"order_items">[]> {
  return t.run(async (ctx) =>
    ctx.db
      .query("order_items")
      .withIndex("by_order_id", (q) => q.eq("order_id", orderId))
      .collect()
  );
}

export async function getOrderHistory(
  t: Harness,
  orderId: Id<"orders">
): Promise<Doc<"order_history">[]> {
  return t.run(async (ctx) =>
    ctx.db
      .query("order_history")
      .withIndex("by_order_id", (q) => q.eq("order_id", orderId))
      .collect()
  );
}

export async function getSessionOrders(
  t: Harness,
  sessionId: Id<"table_sessions">
): Promise<Doc<"orders">[]> {
  return t.run(async (ctx) =>
    ctx.db
      .query("orders")
      .withIndex("by_table_session_id", (q) => q.eq("table_session_id", sessionId))
      .collect()
  );
}

export async function getSessionTransactions(
  t: Harness,
  sessionId: Id<"table_sessions">
): Promise<Doc<"session_payment_transactions">[]> {
  return t.run(async (ctx) =>
    ctx.db
      .query("session_payment_transactions")
      .withIndex("by_table_session_id", (q) => q.eq("table_session_id", sessionId))
      .collect()
  );
}

export async function getTransactionAllocations(
  t: Harness,
  transactionId: Id<"session_payment_transactions">
): Promise<Doc<"session_payment_allocations">[]> {
  const rows = await t.run(async (ctx) =>
    ctx.db
      .query("session_payment_allocations")
      .withIndex("by_transaction_id", (q) => q.eq("transaction_id", transactionId))
      .collect()
  );
  return rows.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
}

export async function getRestaurantInvoices(
  t: Harness,
  restaurantId: Id<"restaurants">
): Promise<Doc<"invoices">[]> {
  return t.run(async (ctx) =>
    ctx.db
      .query("invoices")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
      .collect()
  );
}

export async function getInvoiceItems(
  t: Harness,
  invoiceId: Id<"invoices">
): Promise<Doc<"invoice_items">[]> {
  const rows = await t.run(async (ctx) =>
    ctx.db
      .query("invoice_items")
      .withIndex("by_invoice_id", (q) => q.eq("invoice_id", invoiceId))
      .collect()
  );
  return rows.sort((a, b) => a.sort_order - b.sort_order);
}

export async function getActivityLogs(
  t: Harness,
  restaurantId: Id<"restaurants">,
  action?: string
): Promise<Doc<"activity_logs">[]> {
  const rows = await t.run(async (ctx) =>
    ctx.db
      .query("activity_logs")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
      .collect()
  );
  return action ? rows.filter((row) => row.action === action) : rows;
}

export async function getPlaceholderSessions(
  t: Harness,
  primarySessionId: Id<"table_sessions">
): Promise<Doc<"table_sessions">[]> {
  return t.run(async (ctx) =>
    ctx.db
      .query("table_sessions")
      .withIndex("by_primary_session", (q) => q.eq("primary_session_id", primarySessionId))
      .collect()
  );
}

export async function getActiveSessionForTable(
  t: Harness,
  tableId: Id<"restaurant_tables">
): Promise<Doc<"table_sessions"> | null> {
  return t.run(async (ctx) =>
    ctx.db
      .query("table_sessions")
      .withIndex("by_table_and_status", (q) => q.eq("table_id", tableId).eq("status", "active"))
      .first()
  );
}

/**
 * Assert a promise rejects with a `ConvexError` carrying `data.code`.
 * Returns the error data for further assertions.
 */
export interface ConvexErrorData {
  code: string;
  message?: string;
  data?: Record<string, unknown>;
}

export { expectConvexError } from "../harness";

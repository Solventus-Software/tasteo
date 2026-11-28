import { sessions } from "./lib/domain";
import { requireCurrentUser } from "./lib/auth";
/**
 * Convex Tables Queries and Mutations
 *
 * This module provides all table-related operations for the Tasteo platform.
 *
 * Features:
 * - Table CRUD operations
 * - Position updates for floor plan
 * - Status management
 * - QR token regeneration
 * - Table statistics
 * - Real-time updates via Convex reactivity
 *
 * Security:
 * - All operations require authentication
 * - Access control enforced via requireRestaurantAccess
 * - Multi-tenant isolation via restaurant_id
 */

import { query, mutation, type MutationCtx } from "./lib/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { requireFeature } from "./lib/permissions";
import { Id, Doc } from "./_generated/dataModel";
import { tryCompleteTableCard } from "./actionCards";
import { checkResourceLimit } from "./lib/featureGates";
import {
  computeSessionFinancialSummary,
  getStoredSessionFinancialSummary,
} from "./lib/sessionSummary";
import type { QueryCtx } from "./_generated/server";

/**
 * Unpaid (non-cancelled) orders for a table via bounded index ranges.
 *
 * Replaces `by_table_id` + filter, which scanned every order ever placed at
 * the table (~all history). payment_status is an enum of
 * pending|paid|refunded|cancelled, so "not paid" = the other three literal
 * ranges on by_table_and_payment_status. Results are sorted by creation time
 * to preserve the previous index ordering.
 */
async function collectUnpaidOrdersForTable(
  ctx: QueryCtx,
  tableId: Id<"restaurant_tables">
): Promise<Doc<"orders">[]> {
  const unpaidStatuses = ["pending", "refunded", "cancelled"] as const;
  const arrays = await Promise.all(
    unpaidStatuses.map((paymentStatus) =>
      ctx.db
        .query("orders")
        .withIndex("by_table_and_payment_status", (q) =>
          q.eq("table_id", tableId).eq("payment_status", paymentStatus)
        )
        .collect()
    )
  );
  return arrays
    .flat()
    .filter((o) => o.status !== "cancelled")
    .sort((a, b) => a._creationTime - b._creationTime);
}

// =============================================================================
// Types
// =============================================================================

const tableStatusValidator = v.union(
  v.literal("available"),
  v.literal("occupied"),
  v.literal("reserved"),
  v.literal("maintenance")
);

type OrderSummary = {
  _id: Id<"orders">;
  customer_name?: string;
  status: Doc<"orders">["status"];
  payment_status: Doc<"orders">["payment_status"];
  total_amount?: number;
  created_at?: number;
};

type TableWithOrders = Doc<"restaurant_tables"> & {
  orders?: OrderSummary[];
  section?: Doc<"restaurant_sections"> | null;
};

type RegisterGridTableStats = Record<
  string,
  {
    activeOrdersCount: number;
    unpaidTotal: number;
  }
>;

type RegisterGridSessionSummary = {
  _id: Id<"table_sessions">;
  status: Doc<"table_sessions">["status"];
  sessionCode: string;
  startedAt: number;
  lastActivityAt: number;
  table: {
    _id: Id<"restaurant_tables">;
    tableNumber: string;
  } | null;
  memberCount: number;
  orderCount: number;
  totalAmount: number;
  paidAmount: number;
  totalDiscount: number;
  hasUnpaidOrders: boolean;
  isPrimary: boolean;
  primarySessionId: Id<"table_sessions"> | null;
  linkedTables: { _id: Id<"restaurant_tables">; tableNumber: string }[];
  linkedTableCount: number;
};

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Get the restaurant ID for a table
 */
async function getTableRestaurantId(
  ctx: { db: { get: (id: Id<"restaurant_tables">) => Promise<Doc<"restaurant_tables"> | null> } },
  tableId: Id<"restaurant_tables">
): Promise<Id<"restaurants">> {
  const table = await ctx.db.get(tableId);
  if (!table) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Table not found",
    });
  }
  return table.restaurant_id;
}

/**
 * Generate a new UUID for QR tokens
 */
function generateQRToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  // Set version to 4 (UUID v4)
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  // Set variant to 10xx
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function calculateOrderRemainingAmount(order: Doc<"orders">): number {
  if (order.payment_status === "paid") {
    return 0;
  }

  const orderTotal = Math.max(0, order.total_amount ?? 0);
  const rawDiscount = typeof order.discount_amount === "number" ? order.discount_amount : 0;
  const discountAmount = Math.max(0, Math.min(rawDiscount, orderTotal));
  const effectiveOrderTotal = Math.max(0, orderTotal - discountAmount);

  if (orderTotal <= 0) {
    return effectiveOrderTotal;
  }

  const paidBaseAmount = Math.max(
    0,
    (typeof order.cash_amount === "number" ? order.cash_amount : 0) +
      (typeof order.card_amount === "number" ? order.card_amount : 0)
  );
  const effectivePaidAmount = Math.min(effectiveOrderTotal, paidBaseAmount);

  return Math.max(0, effectiveOrderTotal - effectivePaidAmount);
}

// =============================================================================
// QUERIES
// =============================================================================

/**
 * Get all tables for a restaurant with optional orders.
 *
 * @param restaurantId - The restaurant ID
 * @returns Tables with associated active orders
 */
export const getAll = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "tables");

    // Get all tables for the restaurant
    const tables = await ctx.db
      .query("restaurant_tables")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();

    // Sort by table_number
    tables.sort((a, b) => a.table_number.localeCompare(b.table_number, undefined, { numeric: true }));

    // Fetch associated orders and sections for each table
    const tablesWithDetails: TableWithOrders[] = await Promise.all(
      tables.map(async (table) => {
        // Get unpaid orders for this table (exclude cancelled, include any unpaid regardless of status)
        const orders = await collectUnpaidOrdersForTable(ctx, table._id);

        const orderSummaries: OrderSummary[] = orders.map((order) => ({
          _id: order._id,
          customer_name: order.customer_name,
          status: order.status,
          payment_status: order.payment_status,
          total_amount: order.total_amount,
          created_at: order.created_at,
        }));

        // Get section if assigned
        const section = table.section_id ? await ctx.db.get(table.section_id) : null;

        return {
          ...table,
          orders: orderSummaries,
          section,
        };
      })
    );

    return tablesWithDetails;
  },
});

/**
 * Get a specific table by ID with full details.
 */
export const getById = query({
  args: {
    id: v.id("restaurant_tables"),
  },
  handler: async (ctx, args) => {
    const table = await ctx.db.get(args.id);
    if (!table) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Table not found",
      });
    }

    await requireFeature(ctx, table.restaurant_id, "tables");

    // Get unpaid orders with items (exclude cancelled, include any unpaid regardless of status)
    const orders = await collectUnpaidOrdersForTable(ctx, args.id);

    const ordersWithItems = await Promise.all(
      orders.map(async (order) => {
        const orderItems = await ctx.db
          .query("order_items")
          .withIndex("by_order_id", (q) => q.eq("order_id", order._id))
          .collect();

        return {
          _id: order._id,
          customer_name: order.customer_name,
          status: order.status,
          payment_status: order.payment_status,
          total_amount: order.total_amount,
          created_at: order.created_at,
          order_items: orderItems.map((item) => ({
            quantity: item.quantity,
            unit_price: item.unit_price,
            total_price: item.total_price,
          })),
        };
      })
    );

    // Get section if assigned
    const section = table.section_id ? await ctx.db.get(table.section_id) : null;

    return {
      ...table,
      orders: ordersWithItems,
      section,
    };
  },
});

/**
 * Get table by QR token (public, no auth required).
 * Used when customer scans QR code.
 */
export const getByQRToken = query({
  args: {
    qrToken: v.string(),
  },
  handler: async (ctx, args) => {
    // Find table by QR token
    const table = await ctx.db
      .query("restaurant_tables")
      .withIndex("by_qr_token_uuid", (q) => q.eq("qr_token_uuid", args.qrToken))
      .first();

    if (!table) {
      return null;
    }

    // Get restaurant info for the table
    const restaurant = await ctx.db.get(table.restaurant_id);

    return {
      _id: table._id,
      table_number: table.table_number,
      restaurant_id: table.restaurant_id,
      restaurant: restaurant
        ? {
            _id: restaurant._id,
            name: restaurant.name,
            slug: restaurant.slug,
            logo_url: restaurant.logo_url,
          }
        : null,
    };
  },
});

/**
 * Get table statistics for a restaurant.
 */
export const getStats = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "tables");

    // Get all tables
    const tables = await ctx.db
      .query("restaurant_tables")
      .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
      .collect();

    if (tables.length === 0) {
      return {
        total: 0,
        available: 0,
        occupied: 0,
        reserved: 0,
        maintenance: 0,
        totalCapacity: 0,
        availableCapacity: 0,
        occupancyRate: 0,
        activeSessions: 0,
        newSessions: 0,
        staleSessions: 0,
      };
    }

    const total = tables.length;
    const available = tables.filter((t) => t.status === "available").length;
    const occupied = tables.filter((t) => t.status === "occupied").length;
    const reserved = tables.filter((t) => t.status === "reserved").length;
    const maintenance = tables.filter((t) => t.status === "maintenance").length;
    const totalCapacity = tables.reduce((sum, t) => sum + t.capacity, 0);
    const availableCapacity = tables
      .filter((t) => t.status === "available")
      .reduce((sum, t) => sum + t.capacity, 0);
    const occupancyRate = total > 0 ? ((total - available) / total) * 100 : 0;

    // Fetch session statistics
    const sessions = await ctx.db
      .query("table_sessions")
      .withIndex("by_restaurant_and_status", (q) => q.eq("restaurant_id", args.restaurantId).eq("status", "active"))
      .collect();

    const now = Date.now();
    const activeSessions = sessions.length;
    const newSessions = sessions.filter((s) => {
      const startedAt = s.started_at ?? 0;
      const ageMinutes = (now - startedAt) / (1000 * 60);
      return ageMinutes < 5;
    }).length;
    const staleSessions = sessions.filter((s) => {
      const lastActivity = s.last_activity_at ?? s.started_at ?? 0;
      const inactiveMinutes = (now - lastActivity) / (1000 * 60);
      return inactiveMinutes > 30;
    }).length;

    return {
      total,
      available,
      occupied,
      reserved,
      maintenance,
      totalCapacity,
      availableCapacity,
      occupancyRate: Math.round(occupancyRate),
      activeSessions,
      newSessions,
      staleSessions,
    };
  },
});

/**
 * Get a lightweight snapshot for register table-grid mode.
 * Consolidates tables, sections, table-level stats and active sessions
 * into a single reactive subscription to reduce client-side listener churn.
 */
export const getRegisterGridSnapshot = query({
  args: {
    restaurantId: v.id("restaurants"),
    excludeCompletedPaid: v.optional(v.boolean()),
    excludeCancelled: v.optional(v.boolean()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "tables");

    const limit = args.limit ?? 100;
    const [tables, sections, sessions, pendingOrders] = await Promise.all([
      ctx.db
        .query("restaurant_tables")
        .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
        .collect(),
      ctx.db
        .query("restaurant_sections")
        .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
        .collect(),
      ctx.db
        .query("table_sessions")
        .withIndex("by_restaurant_and_status", (q) =>
          q.eq("restaurant_id", args.restaurantId).eq("status", "active")
        )
        .collect(),
      ctx.db
        .query("orders")
        .withIndex("by_restaurant_and_payment_status", (q) =>
          q.eq("restaurant_id", args.restaurantId).eq("payment_status", "pending")
        )
        .collect(),
    ]);

    tables.sort((a, b) => a.table_number.localeCompare(b.table_number, undefined, { numeric: true }));
    sections.sort((a, b) => {
      if (a.sort_order !== b.sort_order) {
        return a.sort_order - b.sort_order;
      }
      return a.name.localeCompare(b.name);
    });

    let filteredPendingOrders = pendingOrders;
    if (args.excludeCompletedPaid) {
      filteredPendingOrders = filteredPendingOrders.filter(
        (o) => !(o.status === "completed" && o.payment_status === "paid")
      );
    }
    if (args.excludeCancelled) {
      filteredPendingOrders = filteredPendingOrders.filter((o) => o.status !== "cancelled");
    }

    const tableById = new Map(tables.map((table) => [table._id, table]));

    const memberCountEntries = await Promise.all(
      sessions.map(async (session) => {
        const members = await ctx.db
          .query("session_members")
          .withIndex("by_table_session_and_active", (q) =>
            q.eq("table_session_id", session._id).eq("is_active", true)
          )
          .collect();
        return [session._id, members.length] as const;
      })
    );
    const memberCountBySessionId = new Map(memberCountEntries);

    const sessionSummaries: RegisterGridSessionSummary[] = await Promise.all(
      sessions.map(async (session) => {
        const summary =
          getStoredSessionFinancialSummary(session) ??
          (await computeSessionFinancialSummary(ctx, session._id, session)) ?? {
            orderCount: 0,
            totalAmount: 0,
            paidAmount: 0,
            totalDiscount: 0,
            hasUnpaidOrders: false,
          };

        const isPrimary = !session.primary_session_id;
        const primarySessionId = session.primary_session_id ?? null;

        const linkedTables: { _id: Id<"restaurant_tables">; tableNumber: string }[] = [];
        if (isPrimary && session.linked_tables && session.linked_tables.length > 0) {
          for (const linkedTableId of session.linked_tables) {
            const linkedTable = tableById.get(linkedTableId);
            if (linkedTable) {
              linkedTables.push({
                _id: linkedTable._id,
                tableNumber: linkedTable.table_number,
              });
            }
          }
        }

        const table = tableById.get(session.table_id);

        return {
          _id: session._id,
          status: session.status,
          sessionCode: session.session_code,
          startedAt: session.started_at,
          lastActivityAt: session.last_activity_at,
          table: table
            ? {
                _id: table._id,
                tableNumber: table.table_number,
              }
            : null,
          memberCount: memberCountBySessionId.get(session._id) ?? 0,
          orderCount: summary.orderCount,
          totalAmount: summary.totalAmount,
          paidAmount: summary.paidAmount,
          totalDiscount: summary.totalDiscount,
          hasUnpaidOrders: summary.hasUnpaidOrders,
          isPrimary,
          primarySessionId,
          linkedTables,
          linkedTableCount: linkedTables.length,
        };
      })
    );

    sessionSummaries.sort((a, b) => b.lastActivityAt - a.lastActivityAt);

    const tableStats: RegisterGridTableStats = {};
    const tablesWithSession = new Set<string>();
    for (const sessionSummary of sessionSummaries) {
      const tableId = sessionSummary.table?._id;
      if (!tableId) continue;
      const normalizedTableId = String(tableId);
      tablesWithSession.add(normalizedTableId);
      tableStats[normalizedTableId] = {
        activeOrdersCount: sessionSummary.orderCount,
        unpaidTotal: Math.max(0, sessionSummary.totalAmount - sessionSummary.paidAmount),
      };
    }

    filteredPendingOrders
      .sort((a, b) => b.created_at - a.created_at)
      .slice(0, limit)
      .forEach((order) => {
        const tableId = order.table_id;
        if (!tableId || order.status === "cancelled" || order.status === "pending") {
          return;
        }
        const normalizedTableId = String(tableId);
        if (tablesWithSession.has(normalizedTableId)) {
          return;
        }

        const existingStats = tableStats[normalizedTableId] ?? {
          activeOrdersCount: 0,
          unpaidTotal: 0,
        };
        existingStats.activeOrdersCount += 1;
        existingStats.unpaidTotal += calculateOrderRemainingAmount(order);
        tableStats[normalizedTableId] = existingStats;
      });

    return {
      tables,
      sections,
      tableStats,
      sessions: sessionSummaries,
    };
  },
});

// =============================================================================
// MUTATIONS
// =============================================================================

/** The first floor-plan slot with no table on it, so new tables never stack. */
async function nextFreePosition(
  ctx: MutationCtx,
  restaurantId: Id<"restaurants">,
  sectionId: Id<"restaurant_sections"> | undefined
): Promise<{ x: number; y: number }> {
  const ORIGIN = 100; // The register crops the first 50px of the plan.
  const SLOT = 150;
  const COLUMNS = 6;
  const tables = await ctx.db
    .query("restaurant_tables")
    .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId))
    .collect();
  // Tables without a section are drawn inside another section's plan.
  const taken = tables.filter(
    (table) => table.is_active && (!sectionId || !table.section_id || table.section_id === sectionId)
  );
  for (let index = 0; ; index += 1) {
    const x = ORIGIN + (index % COLUMNS) * SLOT;
    const y = ORIGIN + Math.floor(index / COLUMNS) * SLOT;
    const isFree = taken.every(
      (table) => Math.abs(table.position_x - x) >= SLOT || Math.abs(table.position_y - y) >= SLOT
    );
    if (isFree) return { x, y };
  }
}

/**
 * Create a new table.
 */
export const create = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    tableNumber: v.string(),
    capacity: v.number(),
    positionX: v.optional(v.number()),
    positionY: v.optional(v.number()),
    sectionId: v.optional(v.union(v.id("restaurant_sections"), v.null())),
    shape: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "tables");

    // Check plan limit for tables
    const { canAdd, currentCount, limit, tier } = await checkResourceLimit(
      ctx,
      args.restaurantId,
      "tables"
    );
    if (!canAdd) {
      throw new ConvexError({
        code: "PLAN_LIMIT_EXCEEDED",
        message: `Has alcanzado el límite de mesas (${currentCount}/${limit}). Actualiza a Pro para mesas ilimitadas.`,
        currentCount,
        limit,
        tier,
        upgradeRequired: true,
      });
    }

    // Validate capacity
    if (args.capacity < 1 || args.capacity > 20) {
      throw new ConvexError({
        code: "INVALID_INPUT",
        message: "Capacity must be between 1 and 20",
      });
    }

    // Check if table number already exists
    const existingTable = await ctx.db
      .query("restaurant_tables")
      .withIndex("by_restaurant_and_number", (q) =>
        q.eq("restaurant_id", args.restaurantId).eq("table_number", args.tableNumber)
      )
      .first();

    if (existingTable) {
      throw new ConvexError({
        code: "CONFLICT",
        message: "Table number already exists in this restaurant",
      });
    }

    // Validate section belongs to restaurant if provided
    if (args.sectionId) {
      const section = await ctx.db.get(args.sectionId);
      if (!section || section.restaurant_id !== args.restaurantId) {
        throw new ConvexError({
          code: "NOT_FOUND",
          message: "Section not found or does not belong to this restaurant",
        });
      }
    }

    const now = Date.now();
    const position =
      args.positionX !== undefined && args.positionY !== undefined
        ? { x: args.positionX, y: args.positionY }
        : await nextFreePosition(ctx, args.restaurantId, args.sectionId ?? undefined);

    // Create the table
    const tableId = await ctx.db.insert("restaurant_tables", {
      restaurant_id: args.restaurantId,
      table_number: args.tableNumber,
      capacity: args.capacity,
      position_x: position.x,
      position_y: position.y,
      section_id: args.sectionId ?? undefined,
      shape: args.shape,
      notes: args.notes,
      status: "available",
      is_active: true,
      qr_token_uuid: generateQRToken(),
      created_at: now,
      updated_at: now,
    });

    // Try to complete the "tables_setup" onboarding card
    // This runs after successful creation and has no performance impact
    // for restaurants with completed onboarding (early exit check)
    await tryCompleteTableCard(ctx, args.restaurantId);

    return await ctx.db.get(tableId);
  },
});

/**
 * Update a table.
 */
export const update = mutation({
  args: {
    id: v.id("restaurant_tables"),
    tableNumber: v.optional(v.string()),
    capacity: v.optional(v.number()),
    status: v.optional(tableStatusValidator),
    positionX: v.optional(v.number()),
    positionY: v.optional(v.number()),
    sectionId: v.optional(v.union(v.id("restaurant_sections"), v.null())),
    shape: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const table = await ctx.db.get(args.id);
    if (!table) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Table not found",
      });
    }

    await requireFeature(ctx, table.restaurant_id, "tables");

    // Validate capacity if provided
    if (args.capacity !== undefined && (args.capacity < 1 || args.capacity > 20)) {
      throw new ConvexError({
        code: "INVALID_INPUT",
        message: "Capacity must be between 1 and 20",
      });
    }

    // Check for table number conflict if updating
    if (args.tableNumber !== undefined && args.tableNumber !== table.table_number) {
      const conflictingTable = await ctx.db
        .query("restaurant_tables")
        .withIndex("by_restaurant_and_number", (q) =>
          q.eq("restaurant_id", table.restaurant_id).eq("table_number", args.tableNumber!)
        )
        .first();

      if (conflictingTable && conflictingTable._id !== args.id) {
        throw new ConvexError({
          code: "CONFLICT",
          message: "Table number already exists in this restaurant",
        });
      }
    }

    // Validate section if provided
    if (args.sectionId !== undefined && args.sectionId !== null) {
      const section = await ctx.db.get(args.sectionId);
      if (!section || section.restaurant_id !== table.restaurant_id) {
        throw new ConvexError({
          code: "NOT_FOUND",
          message: "Section not found or does not belong to this restaurant",
        });
      }
    }

    // Build update data
    const updateData: Partial<Doc<"restaurant_tables">> = {
      updated_at: Date.now(),
    };

    if (args.tableNumber !== undefined) updateData.table_number = args.tableNumber;
    if (args.capacity !== undefined) updateData.capacity = args.capacity;
    if (args.positionX !== undefined) updateData.position_x = args.positionX;
    if (args.positionY !== undefined) updateData.position_y = args.positionY;
    if (args.sectionId !== undefined) {
      updateData.section_id = args.sectionId ?? undefined;
    }
    if (args.shape !== undefined) updateData.shape = args.shape;
    if (args.notes !== undefined) updateData.notes = args.notes;

    await ctx.db.patch(args.id, updateData);
    if (args.status !== undefined) {
      // occupied/available are projected from sessions and orders; only manual
      // holds (reserved, maintenance) and their release go through here.
      const user = await requireCurrentUser(ctx);
      await sessions.setTableManualStatus(ctx, { tableId: args.id, status: args.status, actor: { kind: "user", userId: user._id } });
    }

    return await ctx.db.get(args.id);
  },
});

/**
 * Update table position only (for floor plan drag-and-drop).
 */
export const updatePosition = mutation({
  args: {
    id: v.id("restaurant_tables"),
    positionX: v.number(),
    positionY: v.number(),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getTableRestaurantId(ctx, args.id);
    await requireFeature(ctx, restaurantId, "tables");

    await ctx.db.patch(args.id, {
      position_x: args.positionX,
      position_y: args.positionY,
      updated_at: Date.now(),
    });

    return await ctx.db.get(args.id);
  },
});

/**
 * Update table status only.
 */
export const updateStatus = mutation({
  args: {
    id: v.id("restaurant_tables"),
    status: tableStatusValidator,
  },
  handler: async (ctx, args) => {
    const restaurantId = await getTableRestaurantId(ctx, args.id);
    await requireFeature(ctx, restaurantId, "tables");

    const user = await requireCurrentUser(ctx);
    await sessions.setTableManualStatus(ctx, { tableId: args.id, status: args.status, actor: { kind: "user", userId: user._id } });

    return await ctx.db.get(args.id);
  },
});

/**
 * Delete a table.
 */
export const deleteTable = mutation({
  args: {
    id: v.id("restaurant_tables"),
  },
  handler: async (ctx, args) => {
    const table = await ctx.db.get(args.id);
    if (!table) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Table not found",
      });
    }

    await requireFeature(ctx, table.restaurant_id, "tables");

    // Check if table has active orders
    if (table.status === "occupied") {
      const activeOrders = await ctx.db
        .query("orders")
        .withIndex("by_table_id", (q) => q.eq("table_id", args.id))
        .filter((q) =>
          q.or(
            q.eq(q.field("status"), "pending"),
            q.eq(q.field("status"), "accepted"),
            q.eq(q.field("status"), "preparing"),
            q.eq(q.field("status"), "ready")
          )
        )
        .collect();

      if (activeOrders.length > 0) {
        throw new ConvexError({
          code: "INVALID_OPERATION",
          message: "Cannot delete table with active orders",
        });
      }
    }

    // Delete the table
    await ctx.db.delete(args.id);

    return { success: true };
  },
});

/**
 * Regenerate QR token for a table.
 */
export const regenerateQRToken = mutation({
  args: {
    id: v.id("restaurant_tables"),
  },
  handler: async (ctx, args) => {
    const restaurantId = await getTableRestaurantId(ctx, args.id);
    await requireFeature(ctx, restaurantId, "tables");

    const newToken = generateQRToken();

    await ctx.db.patch(args.id, {
      qr_token_uuid: newToken,
      updated_at: Date.now(),
    });

    return await ctx.db.get(args.id);
  },
});

/**
 * Batch update table positions (for floor plan editor).
 */
export const batchUpdatePositions = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    positions: v.array(
      v.object({
        id: v.id("restaurant_tables"),
        positionX: v.number(),
        positionY: v.number(),
      })
    ),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "tables");

    const now = Date.now();

    // Update all positions
    for (const pos of args.positions) {
      // Verify table belongs to restaurant
      const table = await ctx.db.get(pos.id);
      if (table && table.restaurant_id === args.restaurantId) {
        await ctx.db.patch(pos.id, {
          position_x: pos.positionX,
          position_y: pos.positionY,
          updated_at: now,
        });
      }
    }

    return { success: true, updatedCount: args.positions.length };
  },
});

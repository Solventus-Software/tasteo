import { sessions } from "./lib/domain";
/**
 * Convex Sessions Queries and Mutations
 *
 * This module provides all session-related operations for the Tasteo platform.
 * Sessions manage the customer ordering experience at tables:
 * - Table sessions: Dining sessions at a physical table
 * - Session members: Guests participating in a session
 * - Device sessions: Browser/device tracking for authentication
 *
 * Features:
 * - QR code scanning and table session creation
 * - Session joining with PIN code verification
 * - Member management (join, leave, host transfer)
 * - Session lifecycle (active, closed, expired)
 * - Real-time updates via Convex reactivity
 *
 * Security:
 * - Public endpoints for guest access (no auth required)
 * - PIN-based session joining for security
 * - Rate limiting patterns for brute force protection
 * - Staff endpoints require authentication
 */

import { query, mutation, internalMutation } from "./lib/server";
import { v } from "convex/values";
import { paymentMethodValidator } from "./schema";
import {
  applySessionDiscountHandler,
  bulkMarkPaidHandler,
  getUnpaidSessionItemsHandler,
} from "./lib/sessionCheckoutHandlers";
import {
  autoCloseStaleSessionsHandler,
  checkTableSessionHandler,
  closeEmptySessionIfNoOrdersHandler,
  closeSessionHandler,
  createStaffSessionHandler,
  getAllActiveSessionsHandler,
  getSessionDetailsHandler,
  getSessionForGuestHandler,
  getSessionMembersHandler,
  joinSessionHandler,
  recomputeActiveSessionSummariesHandler,
  repairOrphanedUnpaidOrdersHandler,
  startSessionHandler,
  updateSessionExpectedGuestsHandler,
} from "./lib/sessionLifecycleHandlers";
import {
  joinTablesHandler,
  moveOrderToTableHandler,
  moveSessionToTableHandler,
  unjoinTableHandler,
} from "./lib/sessionTableOperations";
import {
  convertSelectedItemsToInternalConsumptionHandler,
  createSplitPeopleQuoteHandler,
  getSplitPeoplePlanStateHandler,
  paySelectedItemsHandler,
  paySplitPeopleQuoteHandler,
  setSplitPeopleRemainingPeopleCountHandler,
  upsertSplitPeoplePlanHandler,
} from "./lib/sessionSplitHandlers";

// =============================================================================
// Types
// =============================================================================

// Match schema's sessionCloseReasonValidator
const closeReasonValidator = v.union(
  v.literal("manual_new_session"),
  v.literal("all_paid_auto_closed"),
  v.literal("timeout"),
  v.literal("staff_closed"),
  v.literal("payment_completed")
);

// =============================================================================
// PUBLIC QUERIES (No auth required)
// =============================================================================

/**
 * Check if there's an active session at a table.
 * Used when customer scans QR code to determine flow.
 */
export const checkTableSession = query({
  args: {
    qrToken: v.string(),
  },
  handler: checkTableSessionHandler,
});

/**
 * Get session details for a guest (public).
 * Returns limited info - no session code exposed.
 */
export const getSessionForGuest = query({
  args: {
    sessionId: v.id("table_sessions"),
    guestToken: v.string(),
  },
  handler: getSessionForGuestHandler,
});

/**
 * Get session members (public).
 */
export const getSessionMembers = query({
  args: {
    sessionId: v.id("table_sessions"),
    guestToken: v.string(),
  },
  handler: getSessionMembersHandler,
});

// =============================================================================
// PUBLIC MUTATIONS (No auth required - guest actions)
// =============================================================================

/**
 * Start a new table session (create new).
 */
export const startSession = mutation({
  args: {
    qrToken: v.string(),
    displayName: v.optional(v.string()),
    userAgent: v.optional(v.string()),
    deviceType: v.optional(
      v.union(v.literal("mobile"), v.literal("tablet"), v.literal("desktop"))
    ),
  },
  handler: startSessionHandler,
});

/**
 * Join an existing session with PIN code.
 */
export const joinSession = mutation({
  args: {
    sessionId: v.id("table_sessions"),
    sessionCode: v.string(),
    displayName: v.optional(v.string()),
    userAgent: v.optional(v.string()),
    deviceType: v.optional(
      v.union(v.literal("mobile"), v.literal("tablet"), v.literal("desktop"))
    ),
  },
  handler: joinSessionHandler,
});

// =============================================================================
// STAFF QUERIES (Require authentication)
// =============================================================================

/**
 * Get all active sessions for a restaurant (staff view).
 */
export const getAllActiveSessions = query({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: getAllActiveSessionsHandler,
});

/**
 * Get detailed session information (staff view).
 * If the requested session is a placeholder (linked to a primary session),
 * this returns the primary session's details instead.
 */
export const getSessionDetails = query({
  args: {
    sessionId: v.id("table_sessions"),
  },
  handler: getSessionDetailsHandler,
});

// =============================================================================
// STAFF MUTATIONS (Require authentication)
// =============================================================================

/**
 * Close a table session (staff action).
 */
export const closeSession = mutation({
  args: {
    sessionId: v.id("table_sessions"),
    reason: v.optional(closeReasonValidator),
    // When the session still has unpaid (non-cancelled) orders the close is
    // rejected unless this is set: true cancels those orders as part of the
    // close, so no "ghost" unpaid table can ever be left behind on the grid.
    cancelUnpaidOrders: v.optional(v.boolean()),
  },
  handler: closeSessionHandler,
});

/**
 * One-off repair for "ghost" unpaid orders left behind by the pre-fix close
 * flow (session closed while orders were still pending payment). Internal
 * only — run via CLI per restaurant; dryRun lists without writing.
 */
export const repairOrphanedUnpaidOrders = internalMutation({
  args: {
    restaurantId: v.id("restaurants"),
    dryRun: v.optional(v.boolean()),
  },
  handler: repairOrphanedUnpaidOrdersHandler,
});

/**
 * Create a staff-initiated session at a table.
 */
export const createStaffSession = mutation({
  args: {
    tableId: v.id("restaurant_tables"),
    customerName: v.optional(v.string()),
    expectedGuests: v.optional(v.number()),
  },
  handler: createStaffSessionHandler,
});

/**
 * Update expected guests for an active table session.
 */
export const updateSessionExpectedGuests = mutation({
  args: {
    sessionId: v.id("table_sessions"),
    expectedGuests: v.optional(v.number()),
  },
  handler: updateSessionExpectedGuestsHandler,
});

/**
 * Close an active staff-created session if it has no orders and the restaurant
 * has customer ordering disabled.
 */
export const closeEmptySessionIfNoOrders = mutation({
  args: {
    sessionId: v.id("table_sessions"),
  },
  handler: closeEmptySessionIfNoOrdersHandler,
});

/**
 * Auto-close stale sessions (scheduled job).
 * Sessions inactive for more than 2 hours with all orders paid.
 */
export const autoCloseStaleSessions = mutation({
  args: {
    restaurantId: v.id("restaurants"),
    maxInactiveMinutes: v.optional(v.number()),
  },
  handler: autoCloseStaleSessionsHandler,
});

/**
 * Scheduled (convex/crons.ts): close settled sessions idle for 2 hours across
 * all restaurants, in bounded batches. Replaces the client-triggered sweep.
 */
export const autoCloseStaleSessionsInternal = internalMutation({
  args: { maxInactiveMinutes: v.optional(v.number()), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const maxInactive = args.maxInactiveMinutes ?? 120;
    return sessions.autoCloseStaleSessions(ctx, {
      cutoff: Date.now() - maxInactive * 60 * 1000,
      limit: args.limit ?? 100,
    });
  },
});

/**
 * Recompute precomputed financial summaries for active sessions.
 * Safety/reconciliation operation.
 */
export const recomputeActiveSessionSummaries = mutation({
  args: {
    restaurantId: v.id("restaurants"),
  },
  handler: recomputeActiveSessionSummariesHandler,
});

// =============================================================================
// UNPAID ITEMS QUERY (For Partial Payments)
// =============================================================================

/**
 * Get all unpaid items for a session.
 */
export const getUnpaidSessionItems = query({
  args: {
    sessionId: v.id("table_sessions"),
  },
  handler: getUnpaidSessionItemsHandler,
});

/**
 * Apply discount to all unpaid orders in a session before payment.
 */
export const applySessionDiscount = mutation({
  args: {
    sessionId: v.id("table_sessions"),
    discountAmount: v.number(),
  },
  handler: applySessionDiscountHandler,
});

/**
 * Bulk mark all unpaid orders in a session as paid.
 */
export const bulkMarkPaid = mutation({
  args: {
    sessionId: v.id("table_sessions"),
    paymentMethod: v.optional(paymentMethodValidator),
    discountAmount: v.optional(v.number()),
    tipAmount: v.optional(v.number()),
  },
  handler: bulkMarkPaidHandler,
});

// =============================================================================
// PARTIAL PAYMENT MUTATION
// =============================================================================

// =============================================================================
// SPLIT BY PEOPLE (CHECKOUT-TIME QUOTE FLOW)
// =============================================================================

export const upsertSplitPeoplePlan = mutation({
  args: {
    sessionId: v.id("table_sessions"),
    scopeOrderId: v.optional(v.id("orders")),
    remainingPeopleCount: v.number(),
  },
  handler: upsertSplitPeoplePlanHandler,
});

export const setSplitPeopleRemainingPeopleCount = mutation({
  args: {
    sessionId: v.id("table_sessions"),
    scopeOrderId: v.optional(v.id("orders")),
    remainingPeopleCount: v.number(),
  },
  handler: setSplitPeopleRemainingPeopleCountHandler,
});

export const getSplitPeoplePlanState = query({
  args: {
    sessionId: v.id("table_sessions"),
    scopeOrderId: v.optional(v.id("orders")),
  },
  handler: getSplitPeoplePlanStateHandler,
});

export const createSplitPeopleQuote = mutation({
  args: {
    sessionId: v.id("table_sessions"),
    scopeOrderId: v.optional(v.id("orders")),
    remainingPeopleCountOverride: v.optional(v.number()),
  },
  handler: createSplitPeopleQuoteHandler,
});

/**
 * Item selection with quantity for partial payment
 */
const itemPaymentSelectionValidator = v.object({
  orderItemId: v.id("order_items"),
  quantityToPay: v.number(), // How many units to pay for
});

/**
 * Pay for selected order items (partial payment).
 *
 * Staff can select specific items from one or more orders in a session
 * and mark them as paid. This enables split payments and scenarios where
 * guests pay for their individual items.
 *
 * Supports partial quantity payments - e.g., paying for 2 out of 3 beers.
 *
 * @param sessionId - The session containing the orders
 * @param items - Array of { orderItemId, quantityToPay } objects
 * @param paymentMethod - Payment method used ('cash' | 'card' | 'digital')
 * @returns Summary of the payment: total amount, items updated, orders affected
 */
export const paySelectedItems = mutation({
  args: {
    sessionId: v.id("table_sessions"),
    scopeOrderId: v.optional(v.id("orders")),
    // Support both old format (orderItemIds) and new format (items with quantities)
    orderItemIds: v.optional(v.array(v.id("order_items"))),
    items: v.optional(v.array(itemPaymentSelectionValidator)),
    paymentMethod: paymentMethodValidator,
    discountAmount: v.optional(v.number()),
    tipAmount: v.optional(v.number()),
  },
  handler: paySelectedItemsHandler,
});

export const convertSelectedItemsToInternalConsumption = mutation({
  args: {
    sessionId: v.id("table_sessions"),
    scopeOrderId: v.optional(v.id("orders")),
    orderItemIds: v.optional(v.array(v.id("order_items"))),
    items: v.optional(
      v.array(
        v.object({
          orderItemId: v.id("order_items"),
          quantityToPay: v.number(),
        })
      )
    ),
  },
  handler: convertSelectedItemsToInternalConsumptionHandler,
});

export const paySplitPeopleQuote = mutation({
  args: {
    sessionId: v.id("table_sessions"),
    scopeOrderId: v.optional(v.id("orders")),
    remainingPeopleCount: v.optional(v.number()),
    quoteHash: v.string(),
    paymentMethod: paymentMethodValidator,
    discountAmount: v.optional(v.number()),
    tipAmount: v.optional(v.number()),
  },
  handler: paySplitPeopleQuoteHandler,
});

/**
 * Join multiple tables into a shared session
 * Allows large groups to span multiple tables with orders appearing together
 */
export const joinTables = mutation({
  args: {
    primarySessionId: v.id("table_sessions"),
    tableIdsToJoin: v.array(v.id("restaurant_tables")),
  },
  handler: joinTablesHandler,
});

/**
 * Move an entire active session from one table to another table.
 * This is intended for in-service table changes.
 */
export const moveSessionToTable = mutation({
  args: {
    sessionId: v.id("table_sessions"),
    targetTableId: v.id("restaurant_tables"),
  },
  handler: moveSessionToTableHandler,
});

/**
 * Move a single order from its current table/session to another table.
 * If targetSessionId is omitted, an active target session is reused or created.
 * Order-level discounts are intentionally not carried over on order-only moves.
 */
export const moveOrderToTable = mutation({
  args: {
    orderId: v.id("orders"),
    targetTableId: v.id("restaurant_tables"),
    targetSessionId: v.optional(v.id("table_sessions")),
  },
  handler: moveOrderToTableHandler,
});

/**
 * Unjoin/separate a table from a shared session
 * When part of a group leaves, separate their table from the session
 */
export const unjoinTable = mutation({
  args: {
    primarySessionId: v.id("table_sessions"),
    tableIdToRemove: v.id("restaurant_tables"),
    createNewSession: v.optional(v.boolean()), // If true, create new session for unjoined table
    moveOrderIds: v.optional(v.array(v.id("orders"))), // Orders to move to new session
  },
  handler: unjoinTableHandler,
});

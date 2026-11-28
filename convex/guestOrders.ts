import { requireRestaurantFeature } from "./lib/permissions";
import { notifyGuestOrder, sessions, systemActor } from "./lib/domain";
/**
 * Convex Guest Orders Module
 *
 * Handles public (unauthenticated) guest ordering operations:
 * - Creating pending orders for Stripe payment
 * - Order verification and status queries
 * - Table order listing for guests
 * - Token exchange for session management
 *
 * All operations use JWT tokens for guest authentication.
 * No Clerk auth required - guests use device sessions.
 */

import { query, mutation } from "./lib/server";
import { v } from "convex/values";
import { ConvexError } from "convex/values";
import { Id, Doc } from "./_generated/dataModel";
import { generateOrderCode } from "./lib/orderCore";
import { insertMenuLine } from "./lib/domain/ordering/menuLines";
import { assertCents, priceGuestCart } from "./lib/orderPricing";
import { enforceRateLimit } from "./lib/securityControls";
import { getRemainingDueOrderEntriesForScope } from "./lib/sessionPayments";
import { QueryCtx, MutationCtx } from "./lib/server";
import {
  createGuestToken,
  verifyGuestToken,
  type GuestTokenPayload,
} from "./lib/guestTokens";
import {
  cancelOrderHandler,
  updateOrderPaymentMethodHandler,
} from "./lib/guestOrderMutationHandlers";
import {
  refreshSessionFinancialSummary,
} from "./lib/sessionSummary";
import { guestChoosesPayment } from "./lib/guestPayments";

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Get table from QR token (supports both uuid and static ID).
 */
async function getTableByToken(
  ctx: QueryCtx | MutationCtx,
  token: string
): Promise<Doc<"restaurant_tables"> | null> {
  // Try qr_token_uuid first
  let table = await ctx.db
    .query("restaurant_tables")
    .withIndex("by_qr_token_uuid", (q) => q.eq("qr_token_uuid", token))
    .first();

  // Fallback to qr_static_id
  if (!table) {
    table = await ctx.db
      .query("restaurant_tables")
      .withIndex("by_qr_static_id", (q) => q.eq("qr_static_id", token))
      .first();
  }

  return table;
}

/**
 * Parse an ID that could be either a Convex ID or needs direct lookup.
 * Returns the Convex ID if valid, or attempts to find by direct get.
 */
async function parseRestaurantId(
  ctx: QueryCtx | MutationCtx,
  idString: string
): Promise<Id<"restaurants">> {
  try {
    // Try as Convex ID directly
    const restaurantId = idString as Id<"restaurants">;
    const restaurant = await ctx.db.get(restaurantId);
    if (restaurant) {
      return restaurantId;
    }
  } catch {
    // Not a valid Convex ID format
  }

  throw new ConvexError({
    code: "NOT_FOUND",
    message: "Restaurant not found",
  });
}

/**
 * Parse a table ID from the JWT payload.
 */
async function parseTableId(
  ctx: QueryCtx | MutationCtx,
  idString: string | undefined
): Promise<Id<"restaurant_tables"> | undefined> {
  if (!idString) return undefined;

  try {
    const tableId = idString as Id<"restaurant_tables">;
    const table = await ctx.db.get(tableId);
    if (table) {
      return tableId;
    }
  } catch {
    // Not a valid Convex ID
  }

  return undefined;
}

/**
 * Parse a table session ID from the JWT payload.
 */
async function parseTableSessionId(
  ctx: QueryCtx | MutationCtx,
  idString: string | undefined
): Promise<Id<"table_sessions"> | undefined> {
  if (!idString) return undefined;

  try {
    const sessionId = idString as Id<"table_sessions">;
    const session = await ctx.db.get(sessionId);
    if (session) {
      return sessionId;
    }
  } catch {
    // Not a valid Convex ID
  }

  return undefined;
}

/**
 * Resolve the effective table session for a guest token.
 * Handles linked-table placeholders by resolving to primary session when needed.
 */
async function resolveEffectiveTableSessionId(
  ctx: QueryCtx | MutationCtx,
  sessionData: GuestTokenPayload
): Promise<Id<"table_sessions"> | undefined> {
  let tableSessionId = await parseTableSessionId(ctx, sessionData.table_session_id);
  if (!tableSessionId) return undefined;

  const tokenSession = await ctx.db.get(tableSessionId);
  if (tokenSession?.primary_session_id) {
    tableSessionId = tokenSession.primary_session_id;
  }

  if (sessionData.table_id) {
    const tokenTableId = await parseTableId(ctx, sessionData.table_id);
    if (tokenTableId) {
      const currentActiveSession = await ctx.db
        .query("table_sessions")
        .withIndex("by_table_and_status", (q) =>
          q.eq("table_id", tokenTableId).eq("status", "active")
        )
        .first();

      if (currentActiveSession?.primary_session_id) {
        tableSessionId = currentActiveSession.primary_session_id;
      }
    }
  }

  return tableSessionId;
}

/**
 * Enforce that a guest token can access a specific order.
 */
async function assertGuestOrderAccess(
  ctx: QueryCtx | MutationCtx,
  order: Doc<"orders">,
  sessionData: GuestTokenPayload
): Promise<void> {
  const tokenRestaurantId = await parseRestaurantId(ctx, sessionData.restaurant_id);
  if (order.restaurant_id !== tokenRestaurantId) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Not authorized to access this order",
    });
  }

  const effectiveSessionId = await resolveEffectiveTableSessionId(ctx, sessionData);
  if (!order.table_session_id || !effectiveSessionId || order.table_session_id !== effectiveSessionId) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Not authorized to access this order",
    });
  }
}

// =============================================================================
// Order Creation
// =============================================================================

/**
 * Create a pending order for Stripe payment.
 * Called when user clicks "Order" to create the order before payment.
 */
export const createPendingOrder = mutation({
  args: {
    restaurantId: v.string(),
    guestToken: v.string(),
    idempotencyKey: v.string(),
    cartData: v.object({
      items: v.array(v.any()), // Mixed item types
      total: v.number(),
      tipAmount: v.optional(v.number()),
    }),
    paymentMethod: v.optional(v.union(v.literal("cash"), v.literal("card"))),
    customerEmail: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Verify signed guest token and extract session claims
    const sessionData = await verifyGuestToken(args.guestToken);

    if (!sessionData?.session_id || !sessionData?.table_id) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Invalid session data in token",
      });
    }

    // Parse restaurant ID
    const restaurantId = await parseRestaurantId(ctx, args.restaurantId);
    await requireRestaurantFeature(ctx, restaurantId, "ordering");
    const tokenRestaurantId = await parseRestaurantId(ctx, sessionData.restaurant_id);
    if (restaurantId !== tokenRestaurantId) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Not authorized for this restaurant",
      });
    }

    await enforceRateLimit(ctx, {
      scope: "guestOrders.createPendingOrder",
      key: sessionData.session_id,
      maxAttempts: 60,
      windowMs: 60 * 60 * 1000,
      blockMs: 10 * 60 * 1000,
      metadata: { endpoint: "guestOrders.createPendingOrder" },
    });

    // Parse table ID from JWT
    let tableId = await parseTableId(ctx, sessionData.table_id);

    // Parse table session ID from JWT
    let tableSessionId = await parseTableSessionId(
      ctx,
      sessionData.table_session_id
    );

    // Check if this table is currently linked to another table's session
    // This handles cases where:
    // 1. The session from JWT is a placeholder (has primary_session_id)
    // 2. The table was linked AFTER the user got their token (check current active session)
    if (tableId) {
      // First, check if the session from JWT has primary_session_id
      if (tableSessionId) {
        const tableSession = await ctx.db.get(tableSessionId);
        if (tableSession?.primary_session_id) {
          const primarySession = await ctx.db.get(tableSession.primary_session_id);
          if (primarySession && primarySession.status === "active") {
            tableSessionId = primarySession._id;
            tableId = primarySession.table_id;
          }
        }
      }

      // Also check the CURRENT active session on this table
      // This handles the case where tables were linked after the user's token was issued
      const currentActiveSession = await ctx.db
        .query("table_sessions")
        .withIndex("by_table_and_status", (q) =>
          q.eq("table_id", tableId!).eq("status", "active")
        )
        .first();

      if (currentActiveSession?.primary_session_id) {
        // This table currently has a placeholder session - redirect to primary
        const primarySession = await ctx.db.get(currentActiveSession.primary_session_id);
        if (primarySession && primarySession.status === "active") {
          tableSessionId = primarySession._id;
          tableId = primarySession.table_id;
        }
      }
    }

    // Validate that the resolved table session is still active
    if (tableSessionId) {
      const resolvedSession = await ctx.db.get(tableSessionId);
      if (!resolvedSession || resolvedSession.status !== "active") {
        throw new ConvexError({
          code: "SESSION_CLOSED",
          message: "La sesión de esta mesa ha sido cerrada. Ya no se pueden realizar pedidos.",
        });
      }
      // Staff may have moved the party: the order goes to the session's table.
      tableId = resolvedSession.table_id;
    }

    // A retried request (double tap, lost response) returns the order it already created.
    const idempotencyKey = `${sessionData.session_id}:${args.idempotencyKey}`;
    const existingOrder = await ctx.db
      .query("orders")
      .withIndex("by_restaurant_and_idempotency_key", (q) =>
        q.eq("restaurant_id", restaurantId).eq("idempotency_key", idempotencyKey)
      )
      .order("desc")
      .filter((q) => q.neq(q.field("status"), "cancelled"))
      .first();
    if (existingOrder) {
      return {
        success: true,
        orderId: existingOrder._id,
        orderCode: existingOrder.code ?? "",
        message: "Order already created",
      };
    }

    const now = Date.now();
    const orderCode = await generateOrderCode(ctx, restaurantId);

    // The catalog prices the order; the client total only detects a stale menu
    // so nobody is charged an amount they did not see.
    const tipAsServiceFee = args.cartData.tipAmount ?? 0;
    assertCents(tipAsServiceFee, "Tip");
    const restaurant = await ctx.db.get(restaurantId);
    if (!restaurant?.is_active || restaurant.can_order === false) {
      throw new ConvexError({
        code: "ORDERING_DISABLED",
        message: "El restaurante no acepta pedidos desde la carta ahora mismo",
      });
    }

    const { lines, subtotal } = await priceGuestCart(ctx, restaurantId, args.cartData.items);
    const totalAmount = subtotal + tipAsServiceFee;
    if (Math.round(args.cartData.total) !== totalAmount) {
      throw new ConvexError({
        code: "PRICE_CHANGED",
        message: "The menu has changed since this cart was built. Review the order and try again.",
      });
    }

    // Create order (using schema-compliant fields)
    const orderId = await ctx.db.insert("orders", {
      restaurant_id: restaurantId,
      idempotency_key: idempotencyKey,
      table_id: tableId,
      table_session_id: tableSessionId,
      code: orderCode, // schema uses 'code' not 'order_code'
      order_type: tableId ? "dine_in" : "takeaway",
      status: "pending",
      payment_status: "pending",
      payment_method: args.paymentMethod,
      subtotal,
      tax_amount: 0,
      service_fee: tipAsServiceFee, // Store tip as service_fee
      discount_amount: 0,
      total_amount: totalAmount,
      customer_email: args.customerEmail,
      zone_statuses: [],
      created_at: now,
      updated_at: now,
    });

    const insertLine = async (
      item: Doc<"items">,
      quantity: number,
      unitPrice: number,
      totalPrice: number,
      options: Array<{ optionId: Id<"item_options">; quantity: number; priceAdjustment: number }>,
      specialInstructions?: string
    ) => {
      const orderItemId = await ctx.db.insert("order_items", {
        order_id: orderId,
        menu_item_id: item._id,
        quantity,
        unit_price: unitPrice,
        total_price: totalPrice,
        vat_rate: item.vat_rate,
        special_instructions: specialInstructions,
        created_at: now,
        updated_at: now,
      });
      for (const option of options) {
        await ctx.db.insert("order_item_options", {
          order_item_id: orderItemId,
          option_id: option.optionId,
          quantity: option.quantity,
          price_adjustment: option.priceAdjustment,
          created_at: now,
          updated_at: now,
        });
      }
      return orderItemId;
    };

    for (const line of lines) {
      if (line.kind === "item") {
        await insertLine(line.item, line.quantity, line.unitPrice, line.totalPrice, line.options, line.specialInstructions);
        continue;
      }
      await insertMenuLine(ctx, orderId, line);
    }

    // Log order creation in history (schema-compliant: no created_at)
    await ctx.db.insert("order_history", {
      order_id: orderId,
      status: "pending",
      changed_at: now,
      notes: "Order created by guest",
    });

    if (tableSessionId) {
      await refreshSessionFinancialSummary(ctx, tableSessionId);
    }

    // Table status is a projection of sessions and open orders.
    if (tableId) {
      await sessions.refreshTableStatus(
        ctx,
        tableId,
        tableSessionId ? { kind: "guest", sessionId: tableSessionId } : systemActor("guest.order")
      );
    }

    // With online payment on, the guest still has to choose how to pay.
    if (args.paymentMethod === "cash" || !guestChoosesPayment(restaurant)) {
      const placed = await ctx.db.get(orderId);
      if (placed) await notifyGuestOrder(ctx, placed);
    }

    return {
      success: true,
      orderId: orderId,
      orderCode,
      message: "Order created successfully",
    };
  },
});

// =============================================================================
// Order Verification
// =============================================================================

/**
 * Verify order status (for order success page).
 */
export const verifyOrderStatus = query({
  args: {
    orderId: v.string(),
    paymentIntentId: v.optional(v.string()),
    guestToken: v.string(),
  },
  handler: async (ctx, args) => {
    const sessionData = await verifyGuestToken(args.guestToken);

    // Find order by Convex ID
    let order: Doc<"orders"> | null = null;

    try {
      order = await ctx.db.get(args.orderId as Id<"orders">);
    } catch {
      // Invalid ID format
    }

    if (!order) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order not found",
      });
    }
    await assertGuestOrderAccess(ctx, order, sessionData);

    return {
      orderId: order._id,
      orderCode: order.code, // Schema uses 'code'
      status: order.status,
      paymentStatus: order.payment_status,
      paymentMethod: order.payment_method,
      totalAmount: order.total_amount,
    };
  },
});

/**
 * Get order details (for order success page).
 */
export const getOrderDetails = query({
  args: {
    orderId: v.string(),
    guestToken: v.string(),
  },
  handler: async (ctx, args) => {
    const sessionData = await verifyGuestToken(args.guestToken);

    // Find order
    let order: Doc<"orders"> | null = null;

    try {
      order = await ctx.db.get(args.orderId as Id<"orders">);
    } catch {
      // Invalid ID format
    }

    if (!order) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order not found",
      });
    }
    await assertGuestOrderAccess(ctx, order, sessionData);

    // Get order items
    const orderItems = await ctx.db
      .query("order_items")
      .withIndex("by_order_id", (q) => q.eq("order_id", order!._id))
      .collect();

    // Get structured menus
    const orderStructuredMenus = await ctx.db
      .query("order_structured_menus")
      .withIndex("by_order_id", (q) => q.eq("order_id", order!._id))
      .collect();

    return {
      orderId: order._id,
      orderCode: order.code, // Schema uses 'code'
      status: order.status,
      paymentStatus: order.payment_status,
      paymentMethod: order.payment_method,
      totalAmount: order.total_amount,
      subtotal: order.subtotal,
      serviceFee: order.service_fee, // Tip stored as service_fee
      customerEmail: order.customer_email,
      createdAt: order.created_at,
      items: orderItems,
      structuredMenus: orderStructuredMenus,
    };
  },
});

// =============================================================================
// Table Orders
// =============================================================================

/**
 * Get orders for a table (guest view).
 */
export const getTableOrders = query({
  args: {
    guestToken: v.string(),
  },
  handler: async (ctx, args) => {
    const sessionData = await verifyGuestToken(args.guestToken);

    const tableSessionId = await resolveEffectiveTableSessionId(ctx, sessionData);

    if (!tableSessionId) {
      return [];
    }

    const session = await ctx.db.get(tableSessionId);
    const table = session?.table_id ? await ctx.db.get(session.table_id) : null;

    // Get orders for this session
    const orders = await ctx.db
      .query("orders")
      .withIndex("by_table_session_id", (q) =>
        q.eq("table_session_id", tableSessionId)
      )
      .filter((q) => q.neq(q.field("status"), "cancelled"))
      .collect();

    const { entries } = await getRemainingDueOrderEntriesForScope(ctx, { sessionId: tableSessionId });
    const remainingByOrder = new Map(entries.map((entry) => [entry.order._id, entry.remainingDue]));

    // Get items for each order
    const ordersWithItems = await Promise.all(
      orders.map(async (order) => {
        const items = await ctx.db
          .query("order_items")
          .withIndex("by_order_id", (q) => q.eq("order_id", order._id))
          .collect();

        // Get menu item details and options for each order item
        const itemsWithDetails = await Promise.all(
          items.map(async (item) => {
            const menuItem = await ctx.db.get(item.menu_item_id);

            // Get selected options for this item
            const orderItemOptions = await ctx.db
              .query("order_item_options")
              .withIndex("by_order_item_id", (q) =>
                q.eq("order_item_id", item._id)
              )
              .collect();

            // Fetch option and group details
            const selectedOptions = await Promise.all(
              orderItemOptions.map(async (oio) => {
                const option = await ctx.db.get(oio.option_id);
                const optionGroup = option?.option_group_id
                  ? await ctx.db.get(option.option_group_id)
                  : null;
                return {
                  groupId: option?.option_group_id?.toString() ?? "",
                  groupName: optionGroup?.name ?? "",
                  optionId: oio.option_id.toString(),
                  optionName: option?.name ?? "",
                  priceAdjustment: oio.price_adjustment,
                  quantity: oio.quantity,
                };
              })
            );

            return {
              ...item,
              menuItem: menuItem
                ? {
                    name: menuItem.name,
                    price: menuItem.price,
                    image_url: menuItem.image_url,
                  }
                : null,
              selectedOptions,
            };
          })
        );

        return {
          ...order,
          /** Where the party sits now: staff may have moved it since the QR scan. */
          current_table_number: table?.table_number,
          remaining_due: order.payment_status === "pending" ? (remainingByOrder.get(order._id) ?? 0) : 0,
          items: itemsWithDetails,
        };
      })
    );

    return ordersWithItems;
  },
});

// =============================================================================
// Token Exchange
// =============================================================================

/**
 * Exchange QR token for session (creates or joins a table session).
 */
export const exchangeToken = mutation({
  args: {
    token: v.string(),
    user_agent: v.optional(v.string()),
    device_type: v.optional(
      v.union(v.literal("mobile"), v.literal("tablet"), v.literal("desktop"))
    ),
    screen_resolution: v.optional(v.string()),
    createNew: v.optional(v.boolean()),
    joinSessionId: v.optional(v.string()),
    sessionCode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Find table by token
    const table = await getTableByToken(ctx, args.token);

    if (!table || !table.is_active) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Invalid token",
      });
    }

    // Get restaurant
    const restaurant = await ctx.db.get(table.restaurant_id);
    if (!restaurant || !restaurant.is_active) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not available",
      });
    }
    await requireRestaurantFeature(ctx, restaurant._id, "ordering");

    const now = Date.now();
    let tableSessionId: Id<"table_sessions">;
    let sessionCode: string | null = null;
    let isNewSession = false;
    // Track the effective table - when joining a primary session, use that session's table
    let effectiveTableId: Id<"restaurant_tables"> = table._id;

    // Check for existing active session
    const existingSession = await ctx.db
      .query("table_sessions")
      .withIndex("by_table_and_status", (q) =>
        q.eq("table_id", table._id).eq("status", "active")
      )
      .first();

    // Handle the different session scenarios:
    // 1. If explicitly joining a specific session (joinSessionId provided), use that session
    // 2. If existing session is a placeholder (linked table), redirect to primary session
    // 3. If creating new session, create it
    // 4. Otherwise, join the existing session on this table

    if (args.joinSessionId) {
      // Explicitly joining a specific session (e.g., from linked table flow)
      const targetSession = await ctx.db.get(
        args.joinSessionId as Id<"table_sessions">
      );

      if (!targetSession || targetSession.status !== "active") {
        throw new ConvexError({
          code: "NOT_FOUND",
          message: "Session not found or inactive",
        });
      }

      // Validate session code if provided
      if (args.sessionCode && targetSession.session_code !== args.sessionCode) {
        throw new ConvexError({
          code: "FORBIDDEN",
          message: "Invalid session code",
        });
      }

      tableSessionId = targetSession._id;
      sessionCode = targetSession.session_code ?? null;
      // Use the target session's table for orders
      effectiveTableId = targetSession.table_id;
      isNewSession = false;
    } else if (args.createNew || !existingSession) {
      // Never orphan unpaid orders: if the old session still has money due,
      // closing it would strand those orders as a permanent "ghost" unpaid
      // table on the register grid. Reuse the open session instead.
      let reuseUnpaidSession = false;
      if (existingSession && args.createNew) {
        const { totalRemainingDue } = await getRemainingDueOrderEntriesForScope(
          ctx,
          { sessionId: existingSession._id }
        );
        reuseUnpaidSession = totalRemainingDue > 0;
      }

      if (existingSession && args.createNew && reuseUnpaidSession) {
        tableSessionId = existingSession._id;
        sessionCode = existingSession.session_code ?? null;
        effectiveTableId = existingSession.table_id;
        isNewSession = false;
      } else {
        // Create new session
        const pinArray = new Uint32Array(1);
        crypto.getRandomValues(pinArray);
        sessionCode = String(1000 + (pinArray[0] % 9000));

        // If there's an existing session and we're creating new, close the old one
        if (existingSession && args.createNew) {
          // Single close implementation: refuses if the old session still has due.
          await sessions.closeSession(ctx, {
            sessionId: existingSession._id,
            reason: "manual_new_session",
            actor: systemActor("guest.new-session"),
          });
        }

        tableSessionId = await sessions.openSession(ctx, {
          restaurantId: table.restaurant_id,
          tableId: table._id,
          sessionCode: sessionCode,
          origin: "guest",
        });

        isNewSession = true;
      }
    } else {
      // Join existing session on this table
      // Check if existing session is a placeholder (linked table with primary_session_id)
      if (existingSession.primary_session_id) {
        // This is a placeholder session for a linked table - redirect to primary
        const primarySession = await ctx.db.get(
          existingSession.primary_session_id
        );

        if (primarySession && primarySession.status === "active") {
          tableSessionId = primarySession._id;
          sessionCode = primarySession.session_code ?? null;
          // Use the primary session's table for orders
          effectiveTableId = primarySession.table_id;
        } else {
          // Primary session not available, use the placeholder
          tableSessionId = existingSession._id;
          sessionCode = existingSession.session_code ?? null;
        }
      } else {
        // Regular session - use it directly
        tableSessionId = existingSession._id;
        sessionCode = existingSession.session_code ?? null;
      }
      isNewSession = false;
    }

    // Create device session (schema-compliant: requires started_at, last_activity_at)
    // Use effectiveTableId so orders go to the correct table (primary table for linked tables)
    const deviceSessionId = await ctx.db.insert("device_sessions", {
      table_id: effectiveTableId,
      table_session_id: tableSessionId,
      user_agent: args.user_agent,
      device_type: args.device_type,
      screen_resolution: args.screen_resolution,
      started_at: now,
      last_activity_at: now,
      expires_at: now + 24 * 60 * 60 * 1000, // 24 hours
      created_at: now,
      updated_at: now,
    });

    // Create session member
    await ctx.db.insert("session_members", {
      table_session_id: tableSessionId,
      device_session_id: deviceSessionId,
      display_name: "Guest",
      is_host: isNewSession,
      is_active: true,
      joined_at: now,
      created_at: now,
      updated_at: now,
    });

    // Opening announced it; an existing session may still need the projection.
    if (!isNewSession) {
      await sessions.refreshTableStatus(ctx, table._id, systemActor("guest.exchange-token"));
    }

    // Generate signed guest JWT token.
    // Use effectiveTableId so orders go to the correct table (primary table for linked tables).
    const effectiveTable = effectiveTableId === table._id
      ? table
      : await ctx.db.get(effectiveTableId);
    const effectiveTableNumber = effectiveTable?.table_number ?? table.table_number;

    const token = await createGuestToken({
      session_id: deviceSessionId,
      restaurant_id: table.restaurant_id,
      table_id: effectiveTableId,
      table_number: effectiveTableNumber,
      table_session_id: tableSessionId,
    });

    return {
      token,
      session_id: deviceSessionId,
      restaurant: {
        id: restaurant._id,
        name: restaurant.name,
        slug: restaurant.slug,
      },
      table: {
        id: table._id,
        table_number: table.table_number,
      },
      tableSession: {
        id: tableSessionId,
        session_code: sessionCode,
        is_new: isNewSession,
      },
    };
  },
});

// =============================================================================
// Payment Method Update
// =============================================================================

/**
 * Update order payment method (before final payment).
 */
export const updateOrderPaymentMethod = mutation({
  args: {
    orderId: v.string(),
    paymentMethod: v.union(v.literal("cash"), v.literal("card")),
    guestToken: v.string(),
  },
  handler: (ctx, args) =>
    updateOrderPaymentMethodHandler(ctx, args, assertGuestOrderAccess),
});

// =============================================================================
// Order Cancellation
// =============================================================================

/** Maximum time window (in ms) for cancelling an order from guest side */
const ORDER_CANCEL_WINDOW_MS = 30_000; // 30 seconds

/**
 * Cancel a pending order within the cancellation window.
 * Called when guest clicks cancel during the 10-second countdown.
 * Backend allows 30 seconds to account for network latency.
 */
export const cancelOrder = mutation({
  args: {
    orderId: v.string(),
    guestToken: v.string(),
  },
  handler: (ctx, args) =>
    cancelOrderHandler(ctx, args, assertGuestOrderAccess, ORDER_CANCEL_WINDOW_MS),
});

// =============================================================================
// Checkout Session Order Creation
// =============================================================================

/**
 * Create order from Stripe checkout session (after redirect).
 */
export const createOrderFromCheckoutSession = mutation({
  args: {
    sessionId: v.string(),
    guestToken: v.string(),
  },
  handler: async (ctx, args) => {
    // This is typically handled by webhook, but this provides a fallback
    // The checkout session ID can be used to verify payment

    // For now, just verify the token and return success
    // Actual order should have been created by createPendingOrder
    await verifyGuestToken(args.guestToken);

    return {
      success: true,
      message: "Order processed via checkout session",
    };
  },
});

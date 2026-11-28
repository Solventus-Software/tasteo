import { ConvexError, v, type ObjectType } from "convex/values";
import { mutation, type MutationCtx } from "../lib/server";
import { processPaymentHandler } from "./orderItemPaymentMutationHandlers";
import { Doc, Id } from "../_generated/dataModel";
import { requireCurrentUser } from "./auth";
import { requirePermission } from "./permissions";
import {
  paymentMethodValidator,
  orderStatusValidator,
  orderTypeValidator,
  paymentStatusValidator,
} from "../schema";
import {
  generateOrderCode,
  updateOrderTotals,
  validateStockForOrder,
  type StockWarning,
} from "./orderCore";
import { addMenuToOrder } from "./domain/ordering/menuLines";
import { assertCents, assertQuantity, priceOptions, type PricedOption } from "./orderPricing";
import {
  isValidStatusTransition,
  markOrderItemsPaid,
  sessions,
  recordOrderDeleted,
  recordPayment,
  recordPaymentReversal,
  refundOrderPayment,
  stripePaidCents,
  resetOrderItemsPayment,
  syncOrderSettlement,
  transitionOrderStatus,
} from "./domain";
import {
  refreshSessionFinancialSummary,
  refreshSessionFinancialSummaryByOrderId,
} from "./sessionSummary";

// =============================================================================
// ORDER MUTATIONS
// =============================================================================

/**
 * Create a new order.
 */
const createOrderArgs = {
  restaurantId: v.id("restaurants"),
  tableId: v.optional(v.id("restaurant_tables")),
  tableSessionId: v.optional(v.id("table_sessions")),
  customerName: v.optional(v.string()),
  customerPhone: v.optional(v.string()),
  customerEmail: v.optional(v.string()),
  orderType: v.optional(orderTypeValidator),
  notes: v.optional(v.string()),
  autoAccept: v.optional(v.boolean()),
  items: v.optional(
    v.array(
      v.object({
        menuItemId: v.id("items"),
        quantity: v.number(),
        specialInstructions: v.optional(v.string()),
        customPrice: v.optional(v.number()),
        preparationZoneId: v.optional(v.id("preparation_zones")),
        selectedOptions: v.optional(
          v.array(
            v.object({
              optionGroupId: v.id("item_option_groups"),
              optionId: v.id("item_options"),
              quantity: v.number(),
            })
          )
        ),
      })
    )
  ),
  structuredMenus: v.optional(
    v.array(
      v.object({
        structuredMenuId: v.id("structured_menus"),
        quantity: v.number(),
        specialInstructions: v.optional(v.string()),
        courseSelections: v.array(
          v.object({
            courseId: v.id("menu_courses"),
            selectedItems: v.array(
              v.object({
                menuItemId: v.id("items"),
                selectedOptions: v.optional(
                  v.array(
                    v.object({
                      optionGroupId: v.id("item_option_groups"),
                      optionId: v.id("item_options"),
                      quantity: v.number(),
                    })
                  )
                ),
              })
            ),
          })
        ),
      })
    )
  ),
};

export async function createOrderHandler(
  ctx: MutationCtx,
  args: ObjectType<typeof createOrderArgs>
) {
  await requirePermission(ctx, args.restaurantId, "orders");
  const user = await requireCurrentUser(ctx);

  const now = Date.now();

  // Determine the effective session ID (handle linked tables)
  // If the provided session is a placeholder (linked to a primary session),
  // use the primary session instead. The table_id remains the physical table.
  let effectiveSessionId = args.tableSessionId;
  if (args.tableSessionId) {
    const session = await ctx.db.get(args.tableSessionId);
    if (session?.primary_session_id) {
      // This is a placeholder session for a linked table
      // Use the primary session for the order
      effectiveSessionId = session.primary_session_id;
    }
  }

  // If table is specified, verify it exists and update status
  if (args.tableId) {
    const table = await ctx.db.get(args.tableId);
    if (!table || table.restaurant_id !== args.restaurantId) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Table not found",
      });
    }

  }

  // Generate order code
  const code = await generateOrderCode(ctx, args.restaurantId);

  // Determine initial status - autoAccept means staff is creating the order
  // so it can skip the 'pending' state and go directly to 'accepted'
  // Stock deduction happens later when the order transitions to 'preparing'
  const initialStatus = args.autoAccept === true ? "accepted" : "pending";

  // Create order
  // Note: table_id remains the physical table where order was placed
  // table_session_id uses the effective (primary) session for linked tables
  const orderId = await ctx.db.insert("orders", {
    restaurant_id: args.restaurantId,
    table_id: args.tableId,
    table_session_id: effectiveSessionId,
    customer_name: args.customerName,
    customer_phone: args.customerPhone,
    customer_email: args.customerEmail,
    order_type: args.orderType ?? "dine_in",
    status: initialStatus,
    payment_status: "pending",
    subtotal: 0,
    tax_amount: 0,
    service_fee: 0,
    discount_amount: 0,
    total_amount: 0,
    notes: args.notes,
    code,
    zone_statuses: [],
    created_by: user._id,
    updated_by: user._id,
    created_at: now,
    updated_at: now,
  });

  // Add items if provided
  if (args.items && args.items.length > 0) {
    for (const item of args.items) {
      assertQuantity(item.quantity);
      const menuItem = await ctx.db.get(item.menuItemId);
      if (!menuItem || menuItem.restaurant_id !== args.restaurantId) {
        throw new ConvexError({
          code: "NOT_FOUND",
          message: `Menu item ${item.menuItemId} not found`,
        });
      }

      let unitPrice = menuItem.price;

      // Wildcard items use custom price
      if (menuItem.item_type === "wildcard") {
        if (!item.customPrice || item.customPrice <= 0) {
          throw new ConvexError({
            code: "INVALID_ARGUMENT",
            message: "Custom price is required and must be greater than 0 for wildcard items",
          });
        }
        assertCents(item.customPrice, "Custom price");
        unitPrice = item.customPrice;
      }
      let optionsData: PricedOption[] = [];
      if (item.selectedOptions && item.selectedOptions.length > 0) {
        const priced = await priceOptions(ctx, menuItem, item.selectedOptions);
        optionsData = priced.options;
        unitPrice += priced.unitAdjustment;
      }

      const totalPrice = unitPrice * item.quantity;

      // Insert order item
      const orderItemId = await ctx.db.insert("order_items", {
        order_id: orderId,
        menu_item_id: item.menuItemId,
        quantity: item.quantity,
        unit_price: unitPrice,
        total_price: totalPrice,
        vat_rate: menuItem.vat_rate,
        special_instructions: item.specialInstructions,
        preparation_zone_id: item.preparationZoneId,
        created_at: now,
        updated_at: now,
      });

      // Insert options
      for (const opt of optionsData) {
        await ctx.db.insert("order_item_options", {
          order_item_id: orderItemId,
          option_id: opt.optionId,
          quantity: opt.quantity,
          price_adjustment: opt.priceAdjustment,
          created_at: now,
          updated_at: now,
        });
      }
    }
  }

  const menuDishes: Array<{
    menuItemId: Id<"items">;
    quantity: number;
    selectedOptions: Array<{ optionId: Id<"item_options">; quantity: number }>;
  }> = [];
  for (const line of args.structuredMenus ?? []) {
    const { selections } = await addMenuToOrder(
      ctx,
      { _id: orderId, restaurant_id: args.restaurantId },
      line
    );
    for (const { item, options } of selections) {
      menuDishes.push({
        menuItemId: item._id,
        quantity: line.quantity,
        selectedOptions: options.map(({ optionId, quantity }) => ({ optionId, quantity })),
      });
    }
  }

  // Update order totals
  await updateOrderTotals(ctx, orderId);

  // Validate stock levels and generate warnings (informational only)
  let stockWarnings: StockWarning[] = [];
  const itemsForValidation = [
    ...(args.items ?? []).map((item) => ({
      menuItemId: item.menuItemId,
      quantity: item.quantity,
      selectedOptions: item.selectedOptions?.map((opt) => ({
        optionId: opt.optionId,
        quantity: opt.quantity,
      })),
    })),
    ...menuDishes,
  ];
  if (itemsForValidation.length > 0) {
    stockWarnings = await validateStockForOrder(ctx, args.restaurantId, itemsForValidation);
  }

  // Stock deduction does NOT happen at 'accepted' status.
  // It only happens when the order transitions to 'preparing' (via the update mutation).

  const order = await ctx.db.get(orderId);

  // Table status is a projection of sessions and open orders (spec 5.4).
  if (args.tableId) {
    await sessions.refreshTableStatus(ctx, args.tableId, { kind: "user", userId: user._id });
  }

  return {
    order,
    stockWarnings,
  };
}

export const create = mutation({
  args: createOrderArgs,
  handler: createOrderHandler,
});

/**
 * Counter sale: the order and its payment commit together or not at all, so a
 * failed payment never leaves an unpaid order behind.
 */
export const quickSale = mutation({
  args: {
    ...createOrderArgs,
    payment: v.object({
      method: v.union(v.literal("cash"), v.literal("card"), v.literal("digital")),
      /** Cash handed over. Card and digital always charge the exact amount due. */
      cashReceived: v.optional(v.number()),
      discountAmount: v.optional(v.number()),
    }),
  },
  handler: async (ctx, { payment, ...orderArgs }) => {
    const { order, stockWarnings } = await createOrderHandler(ctx, orderArgs);
    const total = order!.total_amount ?? 0;
    const due = Math.max(0, total - Math.min(payment.discountAmount ?? 0, total));
    const result = await processPaymentHandler(ctx, {
      orderId: order!._id,
      paymentMethod: payment.method,
      amountPaid: payment.method === "cash" ? payment.cashReceived ?? due : due,
      discountAmount: payment.discountAmount,
    });
    return { ...result, stockWarnings };
  },
});

/**
 * Update an order.
 */
export const update = mutation({
  args: {
    id: v.id("orders"),
    customerName: v.optional(v.string()),
    customerPhone: v.optional(v.string()),
    customerEmail: v.optional(v.string()),
    status: v.optional(orderStatusValidator),
    paymentStatus: v.optional(paymentStatusValidator),
    paymentMethod: v.optional(paymentMethodValidator),
    notes: v.optional(v.string()),
    estimatedReadyAt: v.optional(v.number()),
    setZonePreparing: v.optional(v.id("preparation_zones")),
    setZoneReady: v.optional(v.id("preparation_zones")),
  },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.id);
    if (!order) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order not found",
      });
    }

    await requirePermission(ctx, order.restaurant_id, "orders");
    const user = await requireCurrentUser(ctx);

    const now = Date.now();
    const currentStatus = order.status;
    const currentPaymentStatus = order.payment_status ?? "pending";

    // Determine final status
    // "delivered" is a UI concept that maps to "completed" in the backend
    let finalStatus = args.status === "delivered" ? "completed" : (args.status ?? currentStatus);
    const finalPaymentStatus = args.paymentStatus ?? currentPaymentStatus;

    // Validate status transition
    if (args.status !== undefined && !isValidStatusTransition(currentStatus, finalStatus)) {
      throw new ConvexError({
        code: "INVALID_OPERATION",
        message: `Invalid status transition from '${currentStatus}' to '${finalStatus}'`,
      });
    }

    // Helper: determine which zone IDs have items in this order
    const getOrderZones = async (): Promise<Set<Id<"preparation_zones">>> => {
      const orderItems = await ctx.db
        .query("order_items")
        .withIndex("by_order_id", (q) => q.eq("order_id", args.id))
        .collect();

      const zoneIds = new Set<Id<"preparation_zones">>();

      // Cache category→zone lookups to minimize DB reads
      const categoryZoneCache = new Map<string, Id<"preparation_zones"> | null>();

      // Cache restaurant zones for legacy preparation_type → zone_id resolution
      let restaurantZonesCache: Map<string, Id<"preparation_zones">> | null = null;
      const getRestaurantZones = async () => {
        if (restaurantZonesCache) return restaurantZonesCache;
        const zones = await ctx.db
          .query("preparation_zones")
          .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", order.restaurant_id))
          .collect();
        restaurantZonesCache = new Map<string, Id<"preparation_zones">>();
        for (const zone of zones) {
          restaurantZonesCache.set(zone.name.toLowerCase(), zone._id);
        }
        return restaurantZonesCache;
      };

      for (const item of orderItems) {
        // Item-level zone override (e.g. wildcard items with explicit zone)
        if (item.preparation_zone_id) {
          zoneIds.add(item.preparation_zone_id);
          continue;
        }

        const menuItem = await ctx.db.get(item.menu_item_id);
        if (!menuItem?.category_id) continue;

        const cacheKey = menuItem.category_id.toString();
        let resolvedZoneId = categoryZoneCache.get(cacheKey);
        if (resolvedZoneId === undefined) {
          const category = await ctx.db.get(menuItem.category_id);
          if (!category) {
            categoryZoneCache.set(cacheKey, null);
            continue;
          }

          // Primary: use preparation_zone_id directly
          if (category.preparation_zone_id) {
            resolvedZoneId = category.preparation_zone_id;
          }
          // Legacy fallback: resolve preparation_type name to a zone ID
          else if (category.preparation_type) {
            const rZones = await getRestaurantZones();
            const legacyName = category.preparation_type === "kitchen" ? "cocina" : category.preparation_type;
            resolvedZoneId = rZones.get(legacyName) ?? rZones.get(category.preparation_type) ?? null;
          } else {
            resolvedZoneId = null;
          }
          categoryZoneCache.set(cacheKey, resolvedZoneId);
        }

        if (resolvedZoneId) {
          zoneIds.add(resolvedZoneId);
        }
      }

      return zoneIds;
    };

    // Build the updated zone_statuses array
    const currentZoneStatuses: Array<{ zone_id: Id<"preparation_zones">; preparing: boolean; ready: boolean }> =
      (order.zone_statuses as Array<{ zone_id: Id<"preparation_zones">; preparing: boolean; ready: boolean }>) ?? [];

    // Deep-copy so we can mutate
    const updatedZoneStatuses = currentZoneStatuses.map((z) => ({ ...z }));

    // Apply setZonePreparing
    if (args.setZonePreparing) {
      const existing = updatedZoneStatuses.find((z) => z.zone_id === args.setZonePreparing);
      if (existing) {
        existing.preparing = true;
      } else {
        updatedZoneStatuses.push({ zone_id: args.setZonePreparing, preparing: true, ready: false });
      }
    }

    // Apply setZoneReady
    if (args.setZoneReady) {
      const existing = updatedZoneStatuses.find((z) => z.zone_id === args.setZoneReady);
      if (existing) {
        existing.ready = true;
        existing.preparing = true; // Ensure preparing is also set
      } else {
        updatedZoneStatuses.push({ zone_id: args.setZoneReady, preparing: true, ready: true });
      }
    }

    // Auto-transition accepted → preparing when all zones with items are preparing
    if (
      args.setZonePreparing !== undefined &&
      currentStatus === "accepted"
    ) {
      const orderZoneIds = await getOrderZones();
      if (orderZoneIds.size > 0) {
        const allPreparing = [...orderZoneIds].every((zId) =>
          updatedZoneStatuses.some((z) => z.zone_id === zId && z.preparing)
        );
        if (allPreparing) {
          finalStatus = "preparing";
        }
      }
    }

    // Auto-transition preparing → ready/completed when all zones with items are ready
    if (
      args.setZoneReady !== undefined &&
      currentStatus === "preparing"
    ) {
      const orderZoneIds = await getOrderZones();
      if (orderZoneIds.size > 0) {
        const allReady = [...orderZoneIds].every((zId) =>
          updatedZoneStatuses.some((z) => z.zone_id === zId && z.ready)
        );
        if (allReady) {
          // Go directly to completed when skip_delivered_step is enabled
          const restaurant = await ctx.db.get(order.restaurant_id);
          if (restaurant?.skip_delivered_step !== false) {
            finalStatus = "completed";
          } else {
            finalStatus = "ready";
          }
        }
      }
    }

    // Safety net: if order reached "ready" by any path, auto-complete when enabled
    if (finalStatus === "ready" && finalStatus !== currentStatus) {
      const restaurant = await ctx.db.get(order.restaurant_id);
      if (restaurant?.skip_delivered_step !== false) {
        finalStatus = "completed";
      }
    }

    // When transitioning to "preparing" directly (e.g., from "Todos" view),
    // auto-populate zone_statuses for all zones that have items
    if (finalStatus === "preparing" && currentStatus !== "preparing" && !args.setZonePreparing) {
      const orderZoneIds = await getOrderZones();
      for (const zId of orderZoneIds) {
        if (!updatedZoneStatuses.some((z) => z.zone_id === zId)) {
          updatedZoneStatuses.push({ zone_id: zId, preparing: true, ready: false });
        } else {
          const existing = updatedZoneStatuses.find((z) => z.zone_id === zId);
          if (existing) existing.preparing = true;
        }
      }
    }

    // Build update data
    const updateData: Partial<Doc<"orders">> = {
      updated_at: now,
      updated_by: user._id,
    };

    if (args.customerName !== undefined) updateData.customer_name = args.customerName;
    if (args.customerPhone !== undefined) updateData.customer_phone = args.customerPhone;
    if (args.customerEmail !== undefined) updateData.customer_email = args.customerEmail;
    if (args.paymentMethod !== undefined) updateData.payment_method = args.paymentMethod;
    if (args.notes !== undefined) updateData.notes = args.notes;
    if (args.estimatedReadyAt !== undefined) updateData.estimated_ready_at = args.estimatedReadyAt;

    // Always write the updated zone_statuses if any zone args were provided
    if (args.setZonePreparing !== undefined || args.setZoneReady !== undefined ||
        (finalStatus === "preparing" && currentStatus !== "preparing")) {
      updateData.zone_statuses = updatedZoneStatuses;
    }

    await ctx.db.patch(args.id, updateData);

    // Status moves only through the domain service (writes its own history row,
    // emits OrderStatusChanged / OrderCommitted / OrderCancelled; Inventory reacts).
    if (finalStatus !== currentStatus) {
      await transitionOrderStatus(ctx, {
        orderId: args.id,
        to: finalStatus,
        actor: { kind: "user", userId: user._id },
      });
    }

    // Payment corrections through this legacy path go through the ledger:
    // "mark as unpaid" is a reversal row, "mark as paid" is a payment row.
    // payment_status itself is then projected by the Payments service.
    if (args.paymentStatus !== undefined && finalPaymentStatus !== currentPaymentStatus) {
      const actor = { kind: "user" as const, userId: user._id };
      const fresh = (await ctx.db.get(args.id))!;
      if (finalPaymentStatus === "pending" && currentPaymentStatus === "paid") {
        if ((await stripePaidCents(ctx, fresh)) > 0) {
          throw new ConvexError({
            code: "INVALID_OPERATION",
            message: "This order was paid by card online. Refund it instead of marking it unpaid",
          });
        }
        await recordPaymentReversal(ctx, { order: fresh, actor, reason: "marked_unpaid" });
        await resetOrderItemsPayment(ctx, args.id);
        await syncOrderSettlement(ctx, { orderId: args.id, actor });
      } else if (finalPaymentStatus === "paid" && currentPaymentStatus === "pending") {
        const method = (args.paymentMethod ?? fresh.payment_method ?? "cash") as "cash" | "card" | "digital";
        const allocations = await markOrderItemsPaid(ctx, fresh, method, now);
        const charged = Math.max(0, (fresh.total_amount ?? 0) - (fresh.discount_amount ?? 0));
        await recordPayment(ctx, {
          restaurantId: fresh.restaurant_id,
          sessionId: fresh.table_session_id,
          orderId: args.id,
          method,
          mode: "all",
          grossAllocatedCents: fresh.total_amount ?? 0,
          discountCents: fresh.discount_amount,
          chargedCents: charged,
          allocations,
          actor,
        });
        await syncOrderSettlement(ctx, { orderId: args.id, actor, paymentMethod: method });
      } else {
        throw new ConvexError({
          code: "INVALID_OPERATION",
          message: `Payment status '${currentPaymentStatus}' cannot be set to '${finalPaymentStatus}' here`,
        });
      }
    }

    if (order.table_id && finalStatus !== currentStatus) {
      await sessions.refreshTableStatus(ctx, order.table_id, { kind: "user", userId: user._id });
    }

    await refreshSessionFinancialSummaryByOrderId(ctx, args.id);

    return await ctx.db.get(args.id);
  },
});

/**
 * Cancel an order.
 */
export const cancel = mutation({
  args: {
    id: v.id("orders"),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.id);
    if (!order) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order not found",
      });
    }

    if (order.status === "cancelled") {
      throw new ConvexError({
        code: "INVALID_OPERATION",
        message: "Order is already cancelled",
      });
    }

    await requirePermission(ctx, order.restaurant_id, "orders");
    const user = await requireCurrentUser(ctx);


    // Add cancellation reason to notes
    let notes: string | undefined;
    if (args.reason) {
      const existingNotes = order.notes || "";
      notes = existingNotes
        ? `${existingNotes}\n[Cancelled: ${args.reason}]`
        : `[Cancelled: ${args.reason}]`;
    }

    // The domain service validates the transition (incl. "completed only after
    // refund"), flips a pending payment to cancelled, writes history and emits
    // OrderCancelled. Inventory restores stock unless the food was served.
    await transitionOrderStatus(ctx, {
      orderId: args.id,
      to: "cancelled",
      actor: { kind: "user", userId: user._id },
      reason: args.reason,
      historyNotes: args.reason,
      notes,
      cancelPendingPayment: true,
    });

    // Whatever Stripe holds for this order goes back to the guest's card.
    if ((await stripePaidCents(ctx, order)) > 0) {
      await refundOrderPayment(ctx, {
        order,
        actor: { kind: "user", userId: user._id },
        reason: args.reason ?? "order_cancelled",
        stripeOnly: order.payment_status !== "paid",
      });
      await resetOrderItemsPayment(ctx, args.id);
    }

    if (order.table_id) {
      await sessions.refreshTableStatus(ctx, order.table_id, { kind: "user", userId: user._id });
    }

    await refreshSessionFinancialSummaryByOrderId(ctx, args.id);

    return await ctx.db.get(args.id);
  },
});

/**
 * Delete an entire order.
 */
export const deleteOrder = mutation({
  args: {
    id: v.id("orders"),
  },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.id);
    if (!order) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order not found",
      });
    }

    const { user } = await requirePermission(ctx, order.restaurant_id, "orders");
    // Prevent deletion of paid orders to preserve audit trail
    if (order.payment_status === "paid" || order.payment_status === "refunded") {
      throw new ConvexError({
        code: "INVALID_OPERATION",
        message: "Cannot delete a paid or refunded order. Cancel it instead.",
      });
    }

    const sessionId = order.table_session_id;

    // Fact first: Inventory restores any stock this order consumed.
    await recordOrderDeleted(ctx, order, { kind: "user", userId: user._id });


    // Get structured menus
    const orderStructuredMenus = await ctx.db
      .query("order_structured_menus")
      .withIndex("by_order_id", (q) => q.eq("order_id", args.id))
      .collect();

    // Delete structured menu selections
    for (const osm of orderStructuredMenus) {
      const selections = await ctx.db
        .query("order_structured_menu_selections")
        .withIndex("by_order_structured_menu_id", (q) =>
          q.eq("order_structured_menu_id", osm._id)
        )
        .collect();

      for (const sel of selections) {
        await ctx.db.delete(sel._id);
      }

      await ctx.db.delete(osm._id);
    }

    // Get order items
    const orderItems = await ctx.db
      .query("order_items")
      .withIndex("by_order_id", (q) => q.eq("order_id", args.id))
      .collect();

    // Delete order item options and items
    for (const item of orderItems) {
      const options = await ctx.db
        .query("order_item_options")
        .withIndex("by_order_item_id", (q) => q.eq("order_item_id", item._id))
        .collect();

      for (const opt of options) {
        await ctx.db.delete(opt._id);
      }

      await ctx.db.delete(item._id);
    }

    // Delete order history
    const history = await ctx.db
      .query("order_history")
      .withIndex("by_order_id", (q) => q.eq("order_id", args.id))
      .collect();

    for (const h of history) {
      await ctx.db.delete(h._id);
    }

    // Delete the order
    await ctx.db.delete(args.id);

    if (sessionId) {
      await refreshSessionFinancialSummary(ctx, sessionId);
    }
    if (order.table_id) {
      await sessions.refreshTableStatus(ctx, order.table_id, { kind: "user", userId: user._id });
    }

    return { success: true };
  },
});

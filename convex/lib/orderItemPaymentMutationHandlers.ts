import { ConvexError, v, type ObjectType } from "convex/values";
import { mutation, type MutationCtx } from "../lib/server";
import { Doc, Id } from "../_generated/dataModel";
import { requireCurrentUser } from "./auth";
import { requirePermission } from "./permissions";
import {
  deleteOrderIfNowEmpty,
  logOrderHistory,
  requireElevatedOrderEditPermission,
  updateOrderTotals,
} from "./orderCore";
import {
  markOrderItemsPaid,
  notifyOrderLinesChanged,
  recordOrderRefunded,
  recordPayment,
  refundOrderPayment,
  resetOrderItemsPayment,
  syncOrderSettlement,
  transitionOrderStatus,
} from "./domain";
import { addMenuToOrder } from "./domain/ordering/menuLines";
import { assertCents, assertQuantity, priceOptions, spreadMenuPrice, type PricedOption } from "./orderPricing";
import { refreshSessionFinancialSummaryByOrderId } from "./sessionSummary";

// =============================================================================
// PAYMENT DETAIL EDITING
// =============================================================================

/**
 * Update payment details on a paid order.
 * Supports changing payment method or recording split payments (cash + card).
 */
export const updatePaymentDetails = mutation({
  args: {
    orderId: v.id("orders"),
    paymentMethod: v.union(v.literal("cash"), v.literal("card")),
    cashAmount: v.optional(v.number()),
    cardAmount: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order not found",
      });
    }

    await requirePermission(ctx, order.restaurant_id, "orders");
    const user = await requireCurrentUser(ctx);

    if (order.payment_status !== "paid") {
      throw new ConvexError({
        code: "INVALID_OPERATION",
        message: "Only paid orders can have their payment details edited",
      });
    }

    const now = Date.now();
    const oldPaymentMethod = order.payment_method;
    const hasSplitPayload =
      args.cashAmount !== undefined && args.cardAmount !== undefined;
    const normalizedCashAmount = hasSplitPayload
      ? Math.max(0, Math.round(args.cashAmount!))
      : undefined;
    const normalizedCardAmount = hasSplitPayload
      ? Math.max(0, Math.round(args.cardAmount!))
      : undefined;
    const isSplitPayment =
      (normalizedCashAmount ?? 0) > 0 && (normalizedCardAmount ?? 0) > 0;
    const resolvedPaymentMethod: "cash" | "card" =
      hasSplitPayload && (normalizedCashAmount ?? 0) > 0 && (normalizedCardAmount ?? 0) <= 0
        ? "cash"
        : hasSplitPayload && (normalizedCardAmount ?? 0) > 0 && (normalizedCashAmount ?? 0) <= 0
        ? "card"
        : args.paymentMethod;

    if (hasSplitPayload) {
      const effectiveTotal = Math.max(
        0,
        (order.total_amount ?? 0) - (order.discount_amount ?? 0)
      );
      if ((normalizedCashAmount ?? 0) + (normalizedCardAmount ?? 0) !== effectiveTotal) {
        throw new ConvexError({
          code: "INVALID_ARGUMENT",
          message: `Split amounts must sum to the order total (${effectiveTotal})`,
        });
      }

      await ctx.db.patch(args.orderId, {
        payment_method: resolvedPaymentMethod,
        cash_amount: (normalizedCashAmount ?? 0) > 0 ? normalizedCashAmount : undefined,
        card_amount: (normalizedCardAmount ?? 0) > 0 ? normalizedCardAmount : undefined,
        updated_at: now,
        updated_by: user._id,
      });
    } else {
      // Simple method change — clear split amounts
      await ctx.db.patch(args.orderId, {
        payment_method: args.paymentMethod,
        cash_amount: undefined,
        card_amount: undefined,
        updated_at: now,
        updated_by: user._id,
      });
    }

    // Update order items to match new payment method
    const orderItems = await ctx.db
      .query("order_items")
      .withIndex("by_order_id", (q) => q.eq("order_id", args.orderId))
      .collect();

    for (const item of orderItems) {
      if (item.payment_method) {
        await ctx.db.patch(item._id, {
          payment_method: resolvedPaymentMethod,
          updated_at: now,
        });
      }
    }

    // Log the change
    await logOrderHistory(ctx, args.orderId, user._id, {
      notes: isSplitPayment
        ? `Método de pago cambiado a pago dividido: Efectivo ${normalizedCashAmount}, Tarjeta ${normalizedCardAmount}`
        : `Método de pago cambiado de ${oldPaymentMethod ?? "N/A"} a ${resolvedPaymentMethod}`,
      metadata: {
        action: "payment_method_changed",
        old_payment_method: oldPaymentMethod,
        new_payment_method: resolvedPaymentMethod,
        is_split: isSplitPayment,
        ...(isSplitPayment
          ? { cash_amount: normalizedCashAmount, card_amount: normalizedCardAmount }
          : {}),
      },
    });

    return await ctx.db.get(args.orderId);
  },
});

/** Lines of a settled or finished order are history (spec 5.1). */
function assertOrderEditable(order: Doc<"orders">): void {
  if (
    order.payment_status === "paid" ||
    order.payment_status === "refunded" ||
    order.status === "completed" ||
    order.status === "cancelled"
  ) {
    throw new ConvexError({
      code: "INVALID_OPERATION",
      message: "Lines of a paid, completed or cancelled order cannot be changed",
    });
  }
}

/** A dish of a set menu has no price of its own: it changes with its menu. */
async function assertNotMenuDish(ctx: MutationCtx, orderItemId: Id<"order_items">): Promise<void> {
  const selection = await ctx.db
    .query("order_structured_menu_selections")
    .withIndex("by_order_item_id", (q) => q.eq("order_item_id", orderItemId))
    .first();
  if (selection) {
    throw new ConvexError({
      code: "INVALID_OPERATION",
      message: "This dish belongs to a set menu. Change or remove the whole menu.",
    });
  }
}

/** The dishes of a set menu in an order, with their options. */
async function getMenuLines(ctx: MutationCtx, orderMenuId: Id<"order_structured_menus">) {
  const selections = await ctx.db
    .query("order_structured_menu_selections")
    .withIndex("by_order_structured_menu_id", (q) => q.eq("order_structured_menu_id", orderMenuId))
    .collect();
  const lines = await Promise.all(
    selections.map(async (selection) => {
      const line = await ctx.db.get(selection.order_item_id);
      if (!line) return null;
      const options = await ctx.db
        .query("order_item_options")
        .withIndex("by_order_item_id", (q) => q.eq("order_item_id", line._id))
        .collect();
      return { selectionId: selection._id, line, options };
    })
  );
  return lines.filter((entry) => entry !== null);
}

function menuLineDelta(
  line: Doc<"order_items">,
  options: Doc<"order_item_options">[],
  quantityDelta: number
) {
  return {
    menuItemId: line.menu_item_id,
    quantityDelta,
    options: options.map((o) => ({ optionId: o.option_id, quantity: o.quantity })),
  };
}

// =============================================================================
// ORDER ITEM MUTATIONS
// =============================================================================

/**
 * Add an item to an order.
 */
export const addItem = mutation({
  args: {
    orderId: v.id("orders"),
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
  },
  handler: async (ctx, args) => {
    assertQuantity(args.quantity);
    const order = await ctx.db.get(args.orderId);
    if (!order) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order not found",
      });
    }

    const { user } = await requirePermission(ctx, order.restaurant_id, "orders");

    // Prevent modifications to paid, completed, or cancelled orders
    if (order.payment_status === "paid" || order.payment_status === "refunded") {
      throw new ConvexError({
        code: "INVALID_OPERATION",
        message: "Cannot add items to a paid or refunded order",
      });
    }
    if (order.status === "completed" || order.status === "cancelled") {
      throw new ConvexError({
        code: "INVALID_OPERATION",
        message: `Cannot add items to a ${order.status} order`,
      });
    }

    const menuItem = await ctx.db.get(args.menuItemId);
    if (!menuItem || menuItem.restaurant_id !== order.restaurant_id) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Menu item not found",
      });
    }

    const now = Date.now();

    let unitPrice = menuItem.price;

    // Wildcard items use custom price
    if (menuItem.item_type === "wildcard") {
      if (!args.customPrice || args.customPrice <= 0) {
        throw new ConvexError({
          code: "INVALID_ARGUMENT",
          message: "Custom price is required and must be greater than 0 for wildcard items",
        });
      }
      assertCents(args.customPrice, "Custom price");
      unitPrice = args.customPrice;
    }

    let optionsData: PricedOption[] = [];
    if (args.selectedOptions && args.selectedOptions.length > 0) {
      const priced = await priceOptions(ctx, menuItem, args.selectedOptions);
      optionsData = priced.options;
      unitPrice += priced.unitAdjustment;
    }

    const totalPrice = unitPrice * args.quantity;

    // Insert order item
    const orderItemId = await ctx.db.insert("order_items", {
      order_id: args.orderId,
      menu_item_id: args.menuItemId,
      quantity: args.quantity,
      unit_price: unitPrice,
      total_price: totalPrice,
      vat_rate: menuItem.vat_rate,
      special_instructions: args.specialInstructions,
      preparation_zone_id: args.preparationZoneId,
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

    // Update order totals
    await updateOrderTotals(ctx, args.orderId);

    // If the order is already committed, Inventory deducts the new line now.
    await notifyOrderLinesChanged(ctx, {
      orderId: args.orderId,
      actor: { kind: "user", userId: user._id },
      deltas: [
        {
          menuItemId: args.menuItemId,
          quantityDelta: args.quantity,
          options: optionsData.map((o) => ({ optionId: o.optionId, quantity: o.quantity })),
        },
      ],
    });

    return await ctx.db.get(orderItemId);
  },
});

/**
 * Update an order item.
 */
export const updateItem = mutation({
  args: {
    id: v.id("order_items"),
    quantity: v.optional(v.number()),
    specialInstructions: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.quantity !== undefined) assertQuantity(args.quantity);
    const orderItem = await ctx.db.get(args.id);
    if (!orderItem) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order item not found",
      });
    }

    const order = await ctx.db.get(orderItem.order_id);
    if (!order) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order not found",
      });
    }

    const { user } = await requireElevatedOrderEditPermission(ctx, order.restaurant_id);
    assertOrderEditable(order);
    if (args.quantity !== undefined) await assertNotMenuDish(ctx, args.id);

    const now = Date.now();
    const updateData: Partial<Doc<"order_items">> = {
      updated_at: now,
    };

    if (args.quantity !== undefined) {
      updateData.quantity = args.quantity;
      updateData.total_price = (orderItem.unit_price ?? 0) * args.quantity;
    }

    if (args.specialInstructions !== undefined) {
      updateData.special_instructions = args.specialInstructions;
    }

    await ctx.db.patch(args.id, updateData);

    // Update order totals
    await updateOrderTotals(ctx, orderItem.order_id);

    if (args.quantity !== undefined && args.quantity !== orderItem.quantity) {
      const lineOptions = await ctx.db
        .query("order_item_options")
        .withIndex("by_order_item_id", (q) => q.eq("order_item_id", args.id))
        .collect();
      await notifyOrderLinesChanged(ctx, {
        orderId: orderItem.order_id,
        actor: { kind: "user", userId: user._id },
        deltas: [
          {
            menuItemId: orderItem.menu_item_id,
            quantityDelta: args.quantity - orderItem.quantity,
            options: lineOptions.map((o) => ({ optionId: o.option_id, quantity: o.quantity })),
          },
        ],
      });
    }

    return await ctx.db.get(args.id);
  },
});

/**
 * Remove an item from an order.
 */
export const removeItem = mutation({
  args: {
    id: v.id("order_items"),
  },
  handler: async (ctx, args) => {
    const orderItem = await ctx.db.get(args.id);
    if (!orderItem) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order item not found",
      });
    }

    const order = await ctx.db.get(orderItem.order_id);
    if (!order) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order not found",
      });
    }

    const { user } = await requireElevatedOrderEditPermission(ctx, order.restaurant_id);
    assertOrderEditable(order);
    await assertNotMenuDish(ctx, args.id);
    const actor = { kind: "user" as const, userId: user._id };

    const now = Date.now();

    // "Remove" decrements quantity by 1 until it reaches 1.
    if (orderItem.quantity > 1) {
      const nextQuantity = orderItem.quantity - 1;
      const currentPaidQuantity = Math.max(0, orderItem.paid_quantity ?? 0);
      const nextPaidQuantity = Math.min(currentPaidQuantity, nextQuantity);
      const currentInternalConsumptionQuantity = Math.max(
        0,
        orderItem.internal_consumption_quantity ?? 0
      );
      const nextInternalConsumptionQuantity = Math.min(
        currentInternalConsumptionQuantity,
        nextPaidQuantity
      );

      const patchData: Partial<Doc<"order_items">> = {
        quantity: nextQuantity,
        total_price: (orderItem.unit_price ?? 0) * nextQuantity,
        paid_quantity: nextPaidQuantity,
        internal_consumption_quantity: nextInternalConsumptionQuantity,
        payment_status: nextPaidQuantity >= nextQuantity ? "paid" : "pending",
        updated_at: now,
      };

      if (nextPaidQuantity <= 0) {
        patchData.paid_at = undefined;
        patchData.payment_method = undefined;
        patchData.partial_payment_id = undefined;
        patchData.internal_consumption_quantity = undefined;
      }

      await ctx.db.patch(args.id, patchData);
      await updateOrderTotals(ctx, orderItem.order_id);

      const lineOptions = await ctx.db
        .query("order_item_options")
        .withIndex("by_order_item_id", (q) => q.eq("order_item_id", args.id))
        .collect();
      await notifyOrderLinesChanged(ctx, {
        orderId: orderItem.order_id,
        actor,
        deltas: [
          {
            menuItemId: orderItem.menu_item_id,
            quantityDelta: -1,
            options: lineOptions.map((o) => ({ optionId: o.option_id, quantity: o.quantity })),
          },
        ],
      });
      return { success: true, decremented: true, quantity: nextQuantity, orderDeleted: false };
    }

    // Delete options
    const options = await ctx.db
      .query("order_item_options")
      .withIndex("by_order_item_id", (q) => q.eq("order_item_id", args.id))
      .collect();

    // Report the removed line before anything is deleted (Inventory restores
    // the delta if the order was committed).
    await notifyOrderLinesChanged(ctx, {
      orderId: orderItem.order_id,
      actor,
      deltas: [
        {
          menuItemId: orderItem.menu_item_id,
          quantityDelta: -orderItem.quantity,
          options: options.map((o) => ({ optionId: o.option_id, quantity: o.quantity })),
        },
      ],
    });

    for (const opt of options) {
      await ctx.db.delete(opt._id);
    }

    // Delete the item
    await ctx.db.delete(args.id);

    const orderDeleted = await deleteOrderIfNowEmpty(ctx, orderItem.order_id, actor);
    if (!orderDeleted) {
      // Update order totals when the order still exists.
      await updateOrderTotals(ctx, orderItem.order_id);
    }

    return { success: true, decremented: false, orderDeleted };
  },
});

// =============================================================================
// STRUCTURED MENU MUTATIONS
// =============================================================================

/**
 * Add a structured menu to an order.
 */
export const addStructuredMenu = mutation({
  args: {
    orderId: v.id("orders"),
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
  },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order not found",
      });
    }

    const { user } = await requirePermission(ctx, order.restaurant_id, "orders");
    assertOrderEditable(order);

    const { orderMenuId, selections } = await addMenuToOrder(ctx, order, args);

    // Update order totals
    await updateOrderTotals(ctx, args.orderId);

    // If the order is already committed, Inventory deducts the new dishes now.
    await notifyOrderLinesChanged(ctx, {
      orderId: args.orderId,
      actor: { kind: "user", userId: user._id },
      deltas: selections.map(({ item, options }) => ({
        menuItemId: item._id,
        quantityDelta: args.quantity,
        options: options.map(({ optionId, quantity }) => ({ optionId, quantity })),
      })),
    });

    return await ctx.db.get(orderMenuId);
  },
});

/**
 * Update structured menu quantity.
 */
export const updateStructuredMenuQuantity = mutation({
  args: {
    id: v.id("order_structured_menus"),
    quantity: v.number(),
  },
  handler: async (ctx, args) => {
    assertQuantity(args.quantity);
    const osm = await ctx.db.get(args.id);
    if (!osm) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order structured menu not found",
      });
    }

    const order = await ctx.db.get(osm.order_id);
    if (!order) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order not found",
      });
    }

    const { user } = await requireElevatedOrderEditPermission(ctx, order.restaurant_id);
    assertOrderEditable(order);

    const newTotalPrice = (osm.unit_price ?? 0) * args.quantity;

    const now = Date.now();
    await ctx.db.patch(args.id, {
      quantity: args.quantity,
      total_price: newTotalPrice,
      updated_at: now,
    });

    // The dishes follow the menu: one portion of each per menu.
    const lines = await getMenuLines(ctx, args.id);
    const shares = spreadMenuPrice(osm.unit_price ?? 0, lines.length);
    const deltas = [];
    for (const [index, { line, options }] of lines.entries()) {
      const unitAdjustment = options.reduce((sum, o) => sum + o.price_adjustment * o.quantity, 0);
      const paidQuantity = Math.min(line.paid_quantity ?? 0, args.quantity);
      await ctx.db.patch(line._id, {
        quantity: args.quantity,
        unit_price: shares[index] + unitAdjustment,
        total_price: unitAdjustment * args.quantity,
        ...(line.paid_quantity !== undefined
          ? {
              paid_quantity: paidQuantity,
              payment_status: paidQuantity >= args.quantity ? ("paid" as const) : ("pending" as const),
            }
          : {}),
        updated_at: now,
      });
      deltas.push(menuLineDelta(line, options, args.quantity - line.quantity));
    }

    // Update order totals
    await updateOrderTotals(ctx, osm.order_id);
    await notifyOrderLinesChanged(ctx, {
      orderId: osm.order_id,
      actor: { kind: "user", userId: user._id },
      deltas: deltas.filter((delta) => delta.quantityDelta !== 0),
    });

    return await ctx.db.get(args.id);
  },
});

/**
 * Remove a structured menu from an order.
 */
export const removeStructuredMenu = mutation({
  args: {
    id: v.id("order_structured_menus"),
  },
  handler: async (ctx, args) => {
    const osm = await ctx.db.get(args.id);
    if (!osm) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order structured menu not found",
      });
    }

    const order = await ctx.db.get(osm.order_id);
    if (!order) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order not found",
      });
    }

    const { user } = await requireElevatedOrderEditPermission(ctx, order.restaurant_id);
    assertOrderEditable(order);

    const actor = { kind: "user" as const, userId: user._id };
    const lines = await getMenuLines(ctx, args.id);

    // Report the removed dishes before anything is deleted (Inventory restores
    // the delta if the order was committed).
    await notifyOrderLinesChanged(ctx, {
      orderId: osm.order_id,
      actor,
      deltas: lines.map(({ line, options }) => menuLineDelta(line, options, -line.quantity)),
    });

    for (const { selectionId, line, options } of lines) {
      for (const option of options) await ctx.db.delete(option._id);
      await ctx.db.delete(line._id);
      await ctx.db.delete(selectionId);
    }
    await ctx.db.delete(args.id);

    const orderDeleted = await deleteOrderIfNowEmpty(ctx, osm.order_id, actor);
    if (!orderDeleted) {
      // Update order totals when the order still exists.
      await updateOrderTotals(ctx, osm.order_id);
    }

    return { success: true, orderDeleted };
  },
});

// =============================================================================
// PAYMENT MUTATIONS
// =============================================================================

/**
 * Set or update discount for an unpaid order before payment.
 */
export const setDiscount = mutation({
  args: {
    orderId: v.id("orders"),
    discountAmount: v.number(),
  },
  handler: async (ctx, args) => {
    assertCents(args.discountAmount, "Discount");
    const order = await ctx.db.get(args.orderId);
    if (!order) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order not found",
      });
    }

    await requirePermission(ctx, order.restaurant_id, "orders");
    const user = await requireCurrentUser(ctx);

    if (order.status === "cancelled") {
      throw new ConvexError({
        code: "INVALID_OPERATION",
        message: "Cannot apply discount to a cancelled order",
      });
    }

    if (order.payment_status === "paid" || order.payment_status === "refunded") {
      throw new ConvexError({
        code: "INVALID_OPERATION",
        message: "Cannot apply discount to a paid or refunded order",
      });
    }

    const originalTotal = order.total_amount ?? 0;
    const clampedDiscount = Math.max(0, Math.min(args.discountAmount, originalTotal));

    await ctx.db.patch(args.orderId, {
      discount_amount: clampedDiscount,
      updated_at: Date.now(),
      updated_by: user._id,
    });

    await refreshSessionFinancialSummaryByOrderId(ctx, args.orderId);

    const updatedOrder = await ctx.db.get(args.orderId);
    return {
      order: updatedOrder,
      discountAmount: clampedDiscount,
      effectiveTotal: Math.max(0, originalTotal - clampedDiscount),
    };
  },
});

/**
 * Process payment for an order (cash/card/digital).
 */
const processPaymentArgs = {
  orderId: v.id("orders"),
  paymentMethod: v.union(v.literal("cash"), v.literal("card"), v.literal("digital")),
  amountPaid: v.number(),
  discountAmount: v.optional(v.number()),
};

export async function processPaymentHandler(
  ctx: MutationCtx,
  args: ObjectType<typeof processPaymentArgs>
) {
  assertCents(args.amountPaid, "Amount paid");
  if (args.discountAmount !== undefined) assertCents(args.discountAmount, "Discount");
  const order = await ctx.db.get(args.orderId);
  if (!order) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Order not found",
    });
  }

  await requirePermission(ctx, order.restaurant_id, "orders");
  const user = await requireCurrentUser(ctx);

  // Idempotency guard: prevent double-processing payments
  if (order.payment_status === "paid") {
    return {
      order,
      change: 0,
    };
  }
  if (order.payment_status === "refunded") {
    throw new ConvexError({
      code: "INVALID_OPERATION",
      message: "Cannot process payment for a refunded order",
    });
  }

  const existingDiscount = Math.max(0, Math.min(order.discount_amount ?? 0, order.total_amount ?? 0));
  const requestedAdditionalDiscount = args.discountAmount ?? 0;
  const additionalDiscount = Math.max(
    0,
    Math.min(requestedAdditionalDiscount, Math.max(0, (order.total_amount ?? 0) - existingDiscount))
  );
  // Preserve pre-applied discount and allow adding extra discount at payment time.
  const discountAmount = existingDiscount + additionalDiscount;
  // Use original total_amount for calculation, store final accumulated discount separately
  const originalTotal = order.total_amount ?? 0;
  const finalTotal = Math.max(0, originalTotal - discountAmount);

  if (args.amountPaid < finalTotal) {
    throw new ConvexError({
      code: "INVALID_OPERATION",
      message: "Payment amount is insufficient",
    });
  }

  const now = Date.now();

  const isStandaloneOrder = !order.table_id && !order.table_session_id;
  const shouldAutoCompleteStandalone =
    isStandaloneOrder &&
    order.status !== "completed" &&
    order.status !== "cancelled";

  // Keep table/session flows unchanged (pending -> accepted).
  // For standalone quick-sale orders, payment should finish the lifecycle.
  const newStatus = shouldAutoCompleteStandalone
    ? "completed"
    : order.status === "pending"
    ? "accepted"
    : order.status;

  const paymentBreakdownPatch: Pick<
    Partial<Doc<"orders">>,
    "cash_amount" | "card_amount"
  > =
    args.paymentMethod === "cash"
      ? { cash_amount: finalTotal > 0 ? finalTotal : undefined, card_amount: undefined }
      : args.paymentMethod === "card"
      ? { cash_amount: undefined, card_amount: finalTotal > 0 ? finalTotal : undefined }
      : { cash_amount: undefined, card_amount: undefined };

  const actor = { kind: "user" as const, userId: user._id };

  // Method, breakdown and discount are facts about this payment; the
  // settlement state itself is projected by the Payments service below.
  await ctx.db.patch(args.orderId, {
    payment_method: args.paymentMethod,
    ...paymentBreakdownPatch,
    discount_amount: discountAmount,
    // Preserve original total_amount, don't overwrite with discounted value
    updated_at: now,
    updated_by: user._id,
  });

  // 1. Every line is paid in full.
  const allocations = await markOrderItemsPaid(ctx, { ...order, discount_amount: discountAmount }, args.paymentMethod, now);
  // 2. One ledger row for the money that moved (stamped with the open shift).
  await recordPayment(ctx, {
    restaurantId: order.restaurant_id,
    sessionId: order.table_session_id,
    orderId: args.orderId,
    method: args.paymentMethod,
    mode: "all",
    grossAllocatedCents: originalTotal,
    discountCents: discountAmount,
    chargedCents: finalTotal,
    allocations,
    actor,
  });
  // 3. Project payment_status (paid_at, history, OrderPaid, OrderCommitted).
  await syncOrderSettlement(ctx, { orderId: args.orderId, actor, paymentMethod: args.paymentMethod });

  if (newStatus !== order.status) {
    await transitionOrderStatus(ctx, { orderId: args.orderId, to: newStatus, actor, reason: "paid" });
  }

  await refreshSessionFinancialSummaryByOrderId(ctx, args.orderId);

  return {
    order: await ctx.db.get(args.orderId),
    change: args.amountPaid - finalTotal,
  };
}

export const processPayment = mutation({
  args: processPaymentArgs,
  handler: processPaymentHandler,
});

/**
 * Refund an order.
 *
 * Note: This marks the order as refunded in Convex. For Stripe refunds,
 * use a Convex action that calls the Stripe API.
 */
export const refund = mutation({
  args: {
    orderId: v.id("orders"),
    reason: v.optional(v.string()),
    /** True when the food was never served and ingredients should return to stock. */
    restock: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order not found",
      });
    }

    if (order.status !== "completed") {
      throw new ConvexError({
        code: "INVALID_OPERATION",
        message: "Only completed orders can be refunded",
      });
    }

    if (order.payment_status !== "paid") {
      throw new ConvexError({
        code: "INVALID_OPERATION",
        message: "Only paid orders can be refunded",
      });
    }

    await requirePermission(ctx, order.restaurant_id, "orders");
    const user = await requireCurrentUser(ctx);

    const previousPaymentStatus = order.payment_status;

    const refundNote = args.reason ? `[Refunded: ${args.reason}]` : undefined;
    // Negative ledger row (RefundIssued), then item progress reset so the
    // order is not flagged as partially paid.
    await refundOrderPayment(ctx, {
      order,
      actor: { kind: "user", userId: user._id },
      reason: args.reason,
      notes: refundNote && (order.notes ? `${order.notes}\n${refundNote}` : refundNote),
    });
    await resetOrderItemsPayment(ctx, args.orderId);

    // Log history
    await logOrderHistory(ctx, args.orderId, user._id, {
      payment_status: "refunded",
      previous_payment_status: previousPaymentStatus,
      notes: args.reason,
      metadata: {
        refunded_amount: order.total_amount,
      },
    });

    await recordOrderRefunded(ctx, order, { kind: "user", userId: user._id }, {
      amountCents: order.total_amount ?? 0,
      restock: args.restock ?? false,
      reason: args.reason,
    });

    await refreshSessionFinancialSummaryByOrderId(ctx, args.orderId);

    return await ctx.db.get(args.orderId);
  },
});

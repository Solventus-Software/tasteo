/**
 * In-app notifications for the restaurant's staff.
 *
 *   guest order placed (pay later, or paid online)  → "order"
 *   stock crosses the ingredient's minimum          → "warning"
 *
 * Written in Spanish, the staff language of the product. They expire after a
 * month and the retention sweep removes them.
 */
import type { Doc, Id } from "../../../_generated/dataModel";
import type { MutationCtx } from "../../../_generated/server";
import { registerAsyncPolicy } from "../events";
import type { StockChange } from "../inventory/stockDeduction";

const TTL_MS = 30 * 24 * 60 * 60 * 1000;

async function notify(
  ctx: MutationCtx,
  args: {
    key: string;
    restaurantId: Id<"restaurants">;
    title: string;
    message: string;
    type: Doc<"restaurant_notifications">["notification_type"];
    priority: Doc<"restaurant_notifications">["priority"];
    url: string;
    actionText: string;
  }
): Promise<void> {
  const existing = await ctx.db
    .query("restaurant_notifications")
    .withIndex("by_idempotency_key", (q) => q.eq("idempotency_key", args.key))
    .first();
  if (existing) return;
  const now = Date.now();
  await ctx.db.insert("restaurant_notifications", {
    restaurant_id: args.restaurantId,
    title: args.title,
    message: args.message,
    notification_type: args.type,
    priority: args.priority,
    is_read: false,
    action_url: args.url,
    action_text: args.actionText,
    idempotency_key: args.key,
    expires_at: now + TTL_MS,
    created_at: now,
    updated_at: now,
  });
}

/** A guest's order the staff can act on. Never for orders still at the card form. */
export async function notifyGuestOrder(ctx: MutationCtx, order: Doc<"orders">): Promise<void> {
  if (order.created_by) return;
  const table = order.table_id ? await ctx.db.get(order.table_id) : null;
  await notify(ctx, {
    key: `guest-order:${order._id}`,
    restaurantId: order.restaurant_id,
    title: "Nuevo pedido",
    message: table ? `Pedido #${order.code ?? ""} en la mesa ${table.table_number}` : `Pedido #${order.code ?? ""}`,
    type: "order",
    priority: "high",
    url: `/dashboard/orders/${order._id}`,
    actionText: "Ver pedido",
  });
}

registerAsyncPolicy("OrderPaid", "platform.notify-guest-order", async (ctx, event) => {
  const orderId = ctx.db.normalizeId("orders", event.aggregate_id);
  const order = orderId ? await ctx.db.get(orderId) : null;
  if (order?.stripe_payment_intent_id) await notifyGuestOrder(ctx, order);
});

for (const fact of [
  "StockAdjusted",
  "StockDeductedForOrder",
  "StockAdjustedForOrderLines",
  "StockDeductedForInternalConsumption",
]) {
  registerAsyncPolicy(fact, "platform.notify-low-stock", async (ctx, event) => {
    if (!event.restaurant_id) return;
    const { changes } = event.payload as { changes?: StockChange[] };
    const falling = (changes ?? []).filter((change) => change.next < change.previous);
    if (falling.length === 0) return;
    const restaurant = await ctx.db.get(event.restaurant_id);
    if (!restaurant?.inventory_enabled || !restaurant.inventory_low_stock_alerts) return;
    for (const change of falling) {
      const ingredient = await ctx.db.get(change.ingredientId);
      const minimum = ingredient?.minimum_stock_quantity ?? 0;
      // Only the change that crosses the line, not every sale after it.
      if (!ingredient || minimum <= 0 || change.previous <= minimum || change.next > minimum) continue;
      await notify(ctx, {
        key: `low-stock:${ingredient._id}:${event._id}`,
        restaurantId: event.restaurant_id,
        title: "Stock bajo",
        message: `${ingredient.name}: quedan ${Number(change.next.toFixed(2))} ${ingredient.base_unit} (mínimo ${minimum})`,
        type: "warning",
        priority: "medium",
        url: "/dashboard/inventory/ingredients",
        actionText: "Ver ingredientes",
      });
    }
  });
}

/**
 * Inventory policies: how stock reacts to Ordering facts.
 *
 *   OrderCommitted      → deduct once for the whole order
 *   OrderLinesChanged   → deduct / restore the delta (order already committed)
 *   OrderCancelled      → restore, unless the food was already served
 *   OrderDeleted        → restore
 *   OrderRefunded       → restore when the refund says the food was not served
 *   Stock*              → auto-86 evaluation
 *
 * All synchronous: a failure rolls back the order mutation that caused it
 * (spec 2, decision 3). Bounded by the size of the order, never by history.
 */
import type { Id } from "../../../_generated/dataModel";
import type { MutationCtx } from "../../../_generated/server";
import { emit, registerAsyncPolicy, registerSyncPolicy, type Actor, type StoredEvent } from "../events";
import { foldAdjustmentIntoDailyUsage } from "./dailyUsage";
import {
  STOCK_CONSUMED_STATUSES,
  type OrderCancelledPayload,
  type OrderLinesChangedPayload,
  type OrderRefundedPayload,
} from "../ordering/service";
import type { InternalConsumptionRecordedPayload } from "../register/service";
import { evaluateAuto86 } from "./auto86";
import {
  applyStockChanges,
  computeIngredientRequirements,
  loadOrderDeductions,
  loadOrderLines,
  restoreOrderStock,
  type StockChange,
} from "./stockDeduction";

export interface StockChangedForOrderPayload {
  orderId: Id<"orders">;
  changes: StockChange[];
}

function performedBy(actor: Actor): Id<"users"> | undefined {
  return actor.kind === "user" ? actor.userId : undefined;
}

async function autoDeductEnabled(ctx: MutationCtx, restaurantId: Id<"restaurants">): Promise<boolean> {
  const restaurant = await ctx.db.get(restaurantId);
  return Boolean(restaurant?.inventory_enabled && restaurant?.inventory_auto_deduct);
}

async function emitStockFact(
  ctx: MutationCtx,
  fact: "StockDeductedForOrder" | "StockRestoredForOrder" | "StockAdjustedForOrderLines",
  event: StoredEvent,
  orderId: Id<"orders">,
  changes: StockChange[]
): Promise<void> {
  if (changes.length === 0) return;
  await emit<typeof fact, StockChangedForOrderPayload>(ctx, {
    aggregateType: "order",
    aggregateId: orderId,
    restaurantId: event.restaurant_id,
    actor: event.actor as Actor,
    correlationId: event._id,
    fact,
    payload: { orderId, changes },
  });
}

// ---------------------------------------------------------------------------
// OrderCommitted → deduct
// ---------------------------------------------------------------------------

registerSyncPolicy("OrderCommitted", "inventory.deduct-stock", async (ctx, event) => {
  const restaurantId = event.restaurant_id;
  if (!restaurantId) return;
  if (!(await autoDeductEnabled(ctx, restaurantId))) return;

  const orderId = event.aggregate_id as Id<"orders">;
  // Orders committed before this policy existed already carry deduction rows.
  const existing = await loadOrderDeductions(ctx, orderId);
  if (existing.length > 0) return;

  const lines = await loadOrderLines(ctx, orderId);
  const requirements = await computeIngredientRequirements(ctx, lines);
  const changes = await applyStockChanges(ctx, {
    restaurantId,
    orderId,
    requirements,
    sign: -1,
    adjustmentType: "order_deduction",
    note: "Order deduction",
    performedBy: performedBy(event.actor as Actor),
  });
  await emitStockFact(ctx, "StockDeductedForOrder", event, orderId, changes);
});

// ---------------------------------------------------------------------------
// OrderLinesChanged (post-commit) → delta
// ---------------------------------------------------------------------------

registerSyncPolicy("OrderLinesChanged", "inventory.adjust-stock-for-line-changes", async (ctx, event) => {
  const restaurantId = event.restaurant_id;
  if (!restaurantId) return;
  if (!(await autoDeductEnabled(ctx, restaurantId))) return;

  const orderId = event.aggregate_id as Id<"orders">;
  const { deltas } = event.payload as OrderLinesChangedPayload;

  const increases = deltas
    .filter((d) => d.quantityDelta > 0)
    .map((d) => ({ menuItemId: d.menuItemId, quantity: d.quantityDelta, options: d.options }));
  const decreases = deltas
    .filter((d) => d.quantityDelta < 0)
    .map((d) => ({ menuItemId: d.menuItemId, quantity: -d.quantityDelta, options: d.options }));

  const changes: StockChange[] = [];
  if (increases.length > 0) {
    const req = await computeIngredientRequirements(ctx, increases);
    changes.push(
      ...(await applyStockChanges(ctx, {
        restaurantId,
        orderId,
        requirements: req,
        sign: -1,
        adjustmentType: "order_deduction",
        note: "Order line added after commit",
        performedBy: performedBy(event.actor as Actor),
      }))
    );
  }
  if (decreases.length > 0) {
    const req = await computeIngredientRequirements(ctx, decreases);
    changes.push(
      ...(await applyStockChanges(ctx, {
        restaurantId,
        orderId,
        requirements: req,
        sign: 1,
        adjustmentType: "order_deduction",
        note: "Order line reduced after commit",
        performedBy: performedBy(event.actor as Actor),
      }))
    );
  }
  await emitStockFact(ctx, "StockAdjustedForOrderLines", event, orderId, changes);
});

// ---------------------------------------------------------------------------
// Cancel / delete / refund → restore
// ---------------------------------------------------------------------------

async function restore(ctx: MutationCtx, event: StoredEvent, note: string): Promise<void> {
  const restaurantId = event.restaurant_id;
  if (!restaurantId) return;
  const orderId = event.aggregate_id as Id<"orders">;
  const changes = await restoreOrderStock(ctx, {
    restaurantId,
    orderId,
    note,
    performedBy: performedBy(event.actor as Actor),
  });
  await emitStockFact(ctx, "StockRestoredForOrder", event, orderId, changes);
}

registerSyncPolicy("OrderCancelled", "inventory.restore-stock", async (ctx, event) => {
  const { previousStatus } = event.payload as OrderCancelledPayload;
  // Served or plated food does not go back on the shelf.
  if (STOCK_CONSUMED_STATUSES.has(previousStatus)) return;
  await restore(ctx, event, "Stock restored: order cancelled");
});

registerSyncPolicy("OrderDeleted", "inventory.restore-stock", async (ctx, event) => {
  await restore(ctx, event, "Stock restored: order deleted");
});

registerSyncPolicy("OrderRefunded", "inventory.restore-stock", async (ctx, event) => {
  const { restock } = event.payload as OrderRefundedPayload;
  if (!restock) return;
  await restore(ctx, event, "Stock restored: order refunded without service");
});

// ---------------------------------------------------------------------------
// InternalConsumptionRecorded → deduct (same algorithm as orders)
// ---------------------------------------------------------------------------

registerSyncPolicy("InternalConsumptionRecorded", "inventory.deduct-internal-consumption", async (ctx, event) => {
  const restaurantId = event.restaurant_id;
  if (!restaurantId) return;
  if (!(await autoDeductEnabled(ctx, restaurantId))) return;
  const payload = event.payload as InternalConsumptionRecordedPayload;
  // Lines settled as staff consumption at checkout belong to an order that
  // commits (and deducts) on settlement; deducting here again would double it.
  if (payload.source === "checkout") return;
  const requirements = await computeIngredientRequirements(ctx, [
    { menuItemId: payload.itemId, quantity: payload.quantity, options: [] },
  ]);
  const changes = await applyStockChanges(ctx, {
    restaurantId,
    reference: { type: "internal_consumption", id: payload.consumptionId },
    requirements,
    sign: -1,
    adjustmentType: "internal_consumption",
    note: "Internal consumption",
    performedBy: performedBy(event.actor as Actor),
  });
  if (changes.length === 0) return;
  await emit<"StockDeductedForInternalConsumption", { consumptionId: Id<"register_internal_consumptions">; changes: StockChange[] }>(ctx, {
    aggregateType: "shift",
    aggregateId: event.aggregate_id,
    restaurantId,
    actor: event.actor as Actor,
    correlationId: event._id,
    fact: "StockDeductedForInternalConsumption",
    payload: { consumptionId: payload.consumptionId, changes },
  });
});

// ---------------------------------------------------------------------------
// Any stock change → auto-86
// ---------------------------------------------------------------------------

for (const fact of [
  "StockDeductedForOrder",
  "StockRestoredForOrder",
  "StockAdjustedForOrderLines",
  "StockAdjusted",
  "StockDeductedForInternalConsumption",
]) {
  registerSyncPolicy(fact, "inventory.auto-86", async (ctx, event) => {
    const restaurantId = event.restaurant_id;
    if (!restaurantId) return;
    const { changes } = event.payload as { changes: StockChange[] };
    await evaluateAuto86(ctx, restaurantId, changes);
  });
}

// Analytics aggregate, off the hot path (spec 12): one indexed read and one
// write per adjustment. Every stock fact carries the ledger ids it wrote.
for (const fact of [
  "StockAdjusted",
  "StockDeductedForOrder",
  "StockRestoredForOrder",
  "StockAdjustedForOrderLines",
  "StockDeductedForInternalConsumption",
]) {
  registerAsyncPolicy(fact, "inventory.fold-daily-usage", async (ctx, event) => {
    const payload = event.payload as { changes?: StockChange[]; adjustmentId?: Id<"inventory_adjustments"> };
    const ids = [
      ...(payload.changes ?? []).map((c) => c.adjustmentId).filter((id): id is Id<"inventory_adjustments"> => Boolean(id)),
      ...(payload.adjustmentId && !(payload.changes ?? []).some((c) => c.adjustmentId) ? [payload.adjustmentId] : []),
    ];
    if (ids.length === 0) return;
    const restaurant = event.restaurant_id ? await ctx.db.get(event.restaurant_id) : null;
    for (const id of ids) {
      const adjustment = await ctx.db.get(id);
      if (!adjustment) continue;
      const ingredient = await ctx.db.get(adjustment.ingredient_id);
      await foldAdjustmentIntoDailyUsage(ctx, adjustment, {
        timezone: restaurant?.timezone,
        costPerUnitCents: ingredient?.current_cost_per_unit ?? 0,
      });
    }
  });
}

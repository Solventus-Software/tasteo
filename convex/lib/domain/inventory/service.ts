/**
 * Inventory application service (partial: manual stock adjustments).
 *
 * Manual adjustments from the inventory screens go through `adjustStock`,
 * which writes the ledger row, patches the ingredient and emits StockAdjusted
 * so auto-86 (and later low-stock alerts) react to manual changes exactly as
 * they react to order deductions.
 */
import { ConvexError } from "convex/values";
import type { Doc, Id } from "../../../_generated/dataModel";
import type { MutationCtx } from "../../../_generated/server";
import { emit, type Actor } from "../events";
import { round6, type StockChange } from "./stockDeduction";

export interface StockAdjustedPayload {
  adjustmentId: Id<"inventory_adjustments">;
  adjustmentType: Doc<"inventory_adjustments">["adjustment_type"];
  changes: StockChange[];
}

export interface AdjustStockArgs {
  restaurantId: Id<"restaurants">;
  ingredientId: Id<"ingredients">;
  quantityChange: number;
  adjustmentType: Doc<"inventory_adjustments">["adjustment_type"];
  referenceType: Doc<"inventory_adjustments">["reference_type"];
  referenceId?: string;
  notes?: string;
  actor: Actor;
  /** Manual adjustments may not take stock below zero (decision D2). */
  allowNegative?: boolean;
  /** Price paid per base unit on a receipt, in cents: refreshes the average cost. */
  unitCost?: number;
}

/** Costs are cents per base unit and may be fractional (a gram costs less than a cent). */
export function assertUnitCost(cost: number): void {
  if (!Number.isFinite(cost) || cost < 0) {
    throw new ConvexError({ code: "BAD_REQUEST", message: "Cost per unit cannot be negative" });
  }
}

/**
 * The one writer of an ingredient's current cost after creation: records the
 * history and emits IngredientCostChanged, so recipes and margins follow.
 */
export async function changeIngredientCost(
  ctx: MutationCtx,
  args: {
    ingredient: Doc<"ingredients">;
    newCost: number;
    reason: Doc<"ingredient_cost_history">["change_reason"];
    userId: Id<"users">;
    notes?: string;
  }
): Promise<boolean> {
  assertUnitCost(args.newCost);
  const oldCost = args.ingredient.current_cost_per_unit;
  const newCost = round6(args.newCost);
  if (newCost === oldCost) return false;
  const now = Date.now();
  await ctx.db.insert("ingredient_cost_history", {
    restaurant_id: args.ingredient.restaurant_id,
    ingredient_id: args.ingredient._id,
    old_cost_per_unit: oldCost,
    new_cost_per_unit: newCost,
    cost_change_percent: oldCost === 0 ? 0 : ((newCost - oldCost) / oldCost) * 100,
    change_reason: args.reason,
    changed_by: args.userId,
    notes: args.notes,
    effective_date: now,
    created_at: now,
  });
  await ctx.db.patch(args.ingredient._id, { current_cost_per_unit: newCost, updated_at: now });
  await emit(ctx, {
    aggregateType: "ingredient",
    aggregateId: args.ingredient._id,
    restaurantId: args.ingredient.restaurant_id,
    actor: { kind: "user", userId: args.userId },
    fact: "IngredientCostChanged",
    payload: { previousCostCents: oldCost, newCostCents: newCost, reason: args.reason },
  });
  return true;
}

/**
 * SupplierPriceChanged (decision D8): the preferred, available supplier's price
 * becomes the ingredient's cost.
 */
export async function applyPreferredSupplierPrice(
  ctx: MutationCtx,
  link: Doc<"ingredient_suppliers">,
  userId: Id<"users">
): Promise<void> {
  if (!link.is_preferred || !link.is_available || link.cost_per_unit <= 0) return;
  const ingredient = await ctx.db.get(link.ingredient_id);
  if (!ingredient) return;
  await changeIngredientCost(ctx, {
    ingredient,
    newCost: link.cost_per_unit,
    reason: "supplier_change",
    userId,
  });
}

export async function adjustStock(
  ctx: MutationCtx,
  args: AdjustStockArgs
): Promise<{ adjustmentId: Id<"inventory_adjustments">; change: StockChange }> {
  const ingredient = await ctx.db.get(args.ingredientId);
  if (!ingredient || ingredient.restaurant_id !== args.restaurantId) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Ingredient not found" });
  }

  const previous = ingredient.current_stock_quantity;
  const delta = round6(args.quantityChange);
  const next = round6(previous + delta);

  if (next < 0 && !args.allowNegative) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: `Insufficient stock. Current: ${previous}, Attempting to remove: ${Math.abs(delta)}`,
    });
  }

  if (args.unitCost !== undefined) {
    assertUnitCost(args.unitCost);
    if (args.adjustmentType !== "stock_in" || delta <= 0 || args.actor.kind !== "user") {
      throw new ConvexError({ code: "BAD_REQUEST", message: "A unit cost only applies to received stock" });
    }
    // Weighted average over what is on the shelf; stock already below zero has no cost.
    const onHand = Math.max(0, previous);
    await changeIngredientCost(ctx, {
      ingredient,
      newCost: (onHand * ingredient.current_cost_per_unit + delta * args.unitCost) / (onHand + delta),
      reason: "purchase_order",
      userId: args.actor.userId,
      notes: args.notes,
    });
  }

  const now = Date.now();
  const adjustmentId = await ctx.db.insert("inventory_adjustments", {
    restaurant_id: args.restaurantId,
    ingredient_id: args.ingredientId,
    adjustment_type: args.adjustmentType,
    quantity_change: delta,
    previous_quantity: previous,
    new_quantity: next,
    reference_type: args.referenceType,
    reference_id: args.referenceId,
    notes: args.notes,
    performed_by: args.actor.kind === "user" ? args.actor.userId : undefined,
    created_at: now,
  });
  await ctx.db.patch(args.ingredientId, { current_stock_quantity: next, updated_at: now });

  const change: StockChange = { ingredientId: args.ingredientId, previous, next, delta, adjustmentId };

  await emit<"StockAdjusted", StockAdjustedPayload>(ctx, {
    aggregateType: "ingredient",
    aggregateId: args.ingredientId,
    restaurantId: args.restaurantId,
    actor: args.actor,
    occurredAt: now,
    fact: "StockAdjusted",
    payload: { adjustmentId, adjustmentType: args.adjustmentType, changes: [change] },
  });

  return { adjustmentId, change };
}

/** Opens or closes every ingredient link of a supplier with the supplier itself. */
export async function setSupplierLinksAvailable(
  ctx: MutationCtx,
  supplierId: Id<"suppliers">,
  available: boolean
): Promise<void> {
  const now = Date.now();
  const links = await ctx.db
    .query("ingredient_suppliers")
    .withIndex("by_supplier_id", (q) => q.eq("supplier_id", supplierId))
    .collect();
  for (const link of links) {
    await ctx.db.patch(link._id, {
      is_available: available,
      ...(available ? {} : { is_preferred: false }),
      updated_at: now,
    });
  }
}

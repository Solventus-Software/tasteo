/**
 * Stock deduction algorithm: from order lines to ingredient quantities.
 *
 * One implementation for every path (order commit, post-commit line changes,
 * internal consumption once Register migrates). Replaces the three divergent
 * copies the audit found in orderCore, stockManagement and registerShifts.
 *
 * Rules (docs/domain/DOMAIN_SPEC.md section 6.5 and 8):
 * - Recipe line quantity is expressed per batch; per serving it is
 *   `line_qty / recipe.yield_quantity`.
 * - Option operations: add = extra ingredient; replace = replacement instead of
 *   the base ingredient; remove = base ingredient skipped.
 * - Quantities are in the ingredient's base unit and rounded to 6 decimals on
 *   every write so float drift never accumulates.
 * - Negative stock is allowed on automatic deductions and flagged in the
 *   ledger note (decision D2).
 */
import type { Doc, Id } from "../../../_generated/dataModel";
import type { MutationCtx } from "../../../_generated/server";

export interface LineForDeduction {
  menuItemId: Id<"items">;
  quantity: number;
  options: Array<{ optionId: Id<"item_options">; quantity: number }>;
}

export interface IngredientRequirement {
  quantity: number;
  sourceType: "item_recipe" | "option_add" | "option_replace";
}

export interface StockChange {
  /** The ledger row this change wrote, for aggregates folded off the hot path. */
  adjustmentId?: Id<"inventory_adjustments">;
  ingredientId: Id<"ingredients">;
  previous: number;
  next: number;
  delta: number;
}

export function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

/** Read an order's lines with their options in the shape the algorithm wants. */
export async function loadOrderLines(
  ctx: MutationCtx,
  orderId: Id<"orders">
): Promise<LineForDeduction[]> {
  const items = await ctx.db
    .query("order_items")
    .withIndex("by_order_id", (q) => q.eq("order_id", orderId))
    .collect();

  return Promise.all(
    items.map(async (item) => {
      const options = await ctx.db
        .query("order_item_options")
        .withIndex("by_order_item_id", (q) => q.eq("order_item_id", item._id))
        .collect();
      return {
        menuItemId: item.menu_item_id,
        quantity: item.quantity,
        options: options.map((o) => ({ optionId: o.option_id, quantity: o.quantity })),
      };
    })
  );
}

/**
 * Compute ingredient quantities required by a set of lines. Quantities are
 * positive; the caller decides the sign when applying.
 */
export async function computeIngredientRequirements(
  ctx: MutationCtx,
  lines: LineForDeduction[]
): Promise<Map<Id<"ingredients">, IngredientRequirement>> {
  const requirements = new Map<Id<"ingredients">, IngredientRequirement>();
  const add = (ingredientId: Id<"ingredients">, qty: number, sourceType: IngredientRequirement["sourceType"]) => {
    if (qty === 0) return;
    const existing = requirements.get(ingredientId);
    if (existing) existing.quantity = round6(existing.quantity + qty);
    else requirements.set(ingredientId, { quantity: round6(qty), sourceType });
  };

  for (const line of lines) {
    if (line.quantity <= 0) continue;
    const removed = new Set<Id<"ingredients">>();
    const replaced = new Set<Id<"ingredients">>();

    // Option recipes first: they decide which base ingredients are skipped.
    const optionRecipeLists = await Promise.all(
      line.options.map((opt) =>
        ctx.db
          .query("option_recipe_items")
          .withIndex("by_item_option_id", (q) => q.eq("item_option_id", opt.optionId))
          .collect()
          .then((rows) => ({ rows, optionQuantity: opt.quantity }))
      )
    );
    for (const { rows, optionQuantity } of optionRecipeLists) {
      for (const row of rows) {
        const qty = row.quantity * optionQuantity * line.quantity;
        switch (row.operation) {
          case "add":
            add(row.ingredient_id, qty, "option_add");
            break;
          case "replace":
            if (row.replaces_ingredient_id) replaced.add(row.replaces_ingredient_id);
            add(row.ingredient_id, qty, "option_replace");
            break;
          case "remove":
            removed.add(row.ingredient_id);
            break;
        }
      }
    }

    const recipe = await ctx.db
      .query("item_recipes")
      .withIndex("by_item_and_active", (q) => q.eq("item_id", line.menuItemId).eq("is_active", true))
      .unique();
    if (!recipe) continue;

    const yieldQuantity = recipe.yield_quantity > 0 ? recipe.yield_quantity : 1;
    const recipeItems = await ctx.db
      .query("item_recipe_items")
      .withIndex("by_recipe_id", (q) => q.eq("recipe_id", recipe._id))
      .collect();

    for (const recipeItem of recipeItems) {
      if (removed.has(recipeItem.ingredient_id) || replaced.has(recipeItem.ingredient_id)) continue;
      add(recipeItem.ingredient_id, (recipeItem.quantity / yieldQuantity) * line.quantity, "item_recipe");
    }
  }

  return requirements;
}

export interface ApplyArgs {
  restaurantId: Id<"restaurants">;
  orderId?: Id<"orders">;
  /** Ledger reference; defaults to the order. */
  reference?: { type: Doc<"inventory_adjustments">["reference_type"]; id: string };
  requirements: Map<Id<"ingredients">, IngredientRequirement>;
  /** -1 consumes stock, +1 gives it back. */
  sign: -1 | 1;
  adjustmentType: Doc<"inventory_adjustments">["adjustment_type"];
  note: string;
  performedBy?: Id<"users">;
}

/**
 * Write one ledger row per ingredient and patch the stock. Ingredients are
 * fetched in parallel; writes are sequential per ingredient.
 */
export async function applyStockChanges(ctx: MutationCtx, args: ApplyArgs): Promise<StockChange[]> {
  const now = Date.now();
  const entries = [...args.requirements.entries()];
  const ingredients = await Promise.all(entries.map(([id]) => ctx.db.get(id)));
  const changes: StockChange[] = [];

  for (let i = 0; i < entries.length; i++) {
    const [ingredientId, requirement] = entries[i];
    const ingredient = ingredients[i];
    if (!ingredient) continue;

    const delta = round6(args.sign * requirement.quantity);
    if (delta === 0) continue;
    const previous = ingredient.current_stock_quantity;
    const next = round6(previous + delta);

    const adjustmentId = await ctx.db.insert("inventory_adjustments", {
      restaurant_id: args.restaurantId,
      ingredient_id: ingredientId,
      adjustment_type: args.adjustmentType,
      quantity_change: delta,
      previous_quantity: previous,
      new_quantity: next,
      reference_type: args.reference?.type ?? "order",
      reference_id: args.reference?.id ?? args.orderId,
      notes: next < 0 ? `${args.note} (${requirement.sourceType}) [WARNING: Stock went negative]` : `${args.note} (${requirement.sourceType})`,
      performed_by: args.performedBy,
      created_at: now,
    });
    await ctx.db.patch(ingredientId, { current_stock_quantity: next, updated_at: now });
    changes.push({ ingredientId, previous, next, delta, adjustmentId });
  }

  return changes;
}

/** All deduction rows written for an order (signed; line reductions are positive rows). */
export async function loadOrderDeductions(
  ctx: MutationCtx,
  orderId: Id<"orders">
): Promise<Doc<"inventory_adjustments">[]> {
  return ctx.db
    .query("inventory_adjustments")
    .withIndex("by_reference", (q) => q.eq("reference_type", "order").eq("reference_id", orderId))
    .filter((q) => q.eq(q.field("adjustment_type"), "order_deduction"))
    .collect();
}

export async function hasOrderRestoration(ctx: MutationCtx, orderId: Id<"orders">): Promise<boolean> {
  const row = await ctx.db
    .query("inventory_adjustments")
    .withIndex("by_reference", (q) => q.eq("reference_type", "order").eq("reference_id", orderId))
    .filter((q) => q.eq(q.field("adjustment_type"), "order_cancellation"))
    .first();
  return row !== null;
}

/**
 * Reverse every deduction row of an order. Idempotent: a second call finds the
 * restoration rows and does nothing. Not gated by inventory settings: if stock
 * was taken, it comes back.
 */
export async function restoreOrderStock(
  ctx: MutationCtx,
  args: { restaurantId: Id<"restaurants">; orderId: Id<"orders">; note: string; performedBy?: Id<"users"> }
): Promise<StockChange[]> {
  const deductions = await loadOrderDeductions(ctx, args.orderId);
  if (deductions.length === 0) return [];
  if (await hasOrderRestoration(ctx, args.orderId)) return [];

  // Net per ingredient, so a line reduced after commit is not double-restored.
  const net = new Map<Id<"ingredients">, number>();
  for (const row of deductions) {
    net.set(row.ingredient_id, round6((net.get(row.ingredient_id) ?? 0) + row.quantity_change));
  }

  const now = Date.now();
  const changes: StockChange[] = [];
  for (const [ingredientId, deducted] of net) {
    const ingredient = await ctx.db.get(ingredientId);
    if (!ingredient) continue;
    const delta = round6(-deducted);
    if (delta === 0) continue;
    const previous = ingredient.current_stock_quantity;
    const next = round6(previous + delta);
    const adjustmentId = await ctx.db.insert("inventory_adjustments", {
      restaurant_id: args.restaurantId,
      ingredient_id: ingredientId,
      adjustment_type: "order_cancellation",
      quantity_change: delta,
      previous_quantity: previous,
      new_quantity: next,
      reference_type: "order",
      reference_id: args.orderId,
      notes: args.note,
      performed_by: args.performedBy,
      created_at: now,
    });
    await ctx.db.patch(ingredientId, { current_stock_quantity: next, updated_at: now });
    changes.push({ ingredientId, previous, next, delta, adjustmentId });
  }
  return changes;
}

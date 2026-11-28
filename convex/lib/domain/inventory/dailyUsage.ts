/**
 * Daily per-ingredient usage aggregate (spec section 10 step 9, section 12).
 *
 * `inventory_adjustments` is an append-only ledger that grows with every order
 * line; analytics that fold it over weeks cross Convex's per-query document
 * limit within days at real volume. `inventory_daily_usage` keeps one row per
 * restaurant × ingredient × calendar day (restaurant timezone), folded by an
 * asynchronous policy on `StockAdjusted`, so turnover, waste and dashboard
 * counters read `ingredients × days` rows instead of every adjustment.
 *
 * Rebuild: `rebuildDailyUsageStep` clears the restaurant's rows and refolds
 * the ledger in bounded batches; the internal mutation in
 * `convex/inventoryAnalytics.ts` chains the steps through the scheduler.
 */
import type { Doc, Id } from "../../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../../_generated/server";
import { getDateStringInTimezone, getStartOfDayInTimezone, getValidTimezone } from "../../timezone";

type DbCtx = QueryCtx | MutationCtx;
type Adjustment = Doc<"inventory_adjustments">;
export type DailyUsage = Doc<"inventory_daily_usage">;

export const REBUILD_BATCH = 500;

const DEDUCTION_TYPES = new Set<Adjustment["adjustment_type"]>(["order_deduction", "internal_consumption"]);
const RECEIPT_TYPES = new Set<Adjustment["adjustment_type"]>(["stock_in", "return"]);

/** Calendar day key (YYYY-MM-DD) of a timestamp in the restaurant's timezone. */
export function dayKeyFor(timestamp: number, timezone: string | undefined): string {
  return getDateStringInTimezone(timestamp, getValidTimezone(timezone));
}

function round6(n: number): number {
  return Math.round(n * 1_000_000) / 1_000_000;
}

/** The increments one adjustment contributes to its day row. */
export function contributionOf(adjustment: Adjustment, costPerUnitCents: number) {
  const q = adjustment.quantity_change;
  const abs = Math.abs(q);
  const type = adjustment.adjustment_type;
  return {
    deducted_quantity: DEDUCTION_TYPES.has(type) && q < 0 ? abs : 0,
    restored_quantity: type === "order_cancellation" && q > 0 ? q : 0,
    received_quantity: RECEIPT_TYPES.has(type) && q > 0 ? q : 0,
    waste_quantity: type === "waste" ? abs : 0,
    waste_cost_cents: type === "waste" ? Math.round(abs * costPerUnitCents) : 0,
    waste_count: type === "waste" ? 1 : 0,
    correction_quantity: type === "correction" || type === "transfer" ? q : 0,
    adjustment_count: 1,
  };
}

/**
 * Add one adjustment to its restaurant × ingredient × day row. One indexed
 * read and one write; safe to call from a policy on the hot path's tail.
 */
export async function foldAdjustmentIntoDailyUsage(
  ctx: MutationCtx,
  adjustment: Adjustment,
  context: { timezone: string | undefined; costPerUnitCents: number }
): Promise<Id<"inventory_daily_usage">> {
  const day = dayKeyFor(adjustment.created_at, context.timezone);
  const add = contributionOf(adjustment, context.costPerUnitCents);
  const now = Date.now();
  const existing = await ctx.db
    .query("inventory_daily_usage")
    .withIndex("by_restaurant_ingredient_and_day", (q) =>
      q.eq("restaurant_id", adjustment.restaurant_id).eq("ingredient_id", adjustment.ingredient_id).eq("day", day)
    )
    .unique();
  if (existing) {
    await ctx.db.patch(existing._id, {
      deducted_quantity: round6(existing.deducted_quantity + add.deducted_quantity),
      restored_quantity: round6(existing.restored_quantity + add.restored_quantity),
      received_quantity: round6(existing.received_quantity + add.received_quantity),
      waste_quantity: round6(existing.waste_quantity + add.waste_quantity),
      waste_cost_cents: existing.waste_cost_cents + add.waste_cost_cents,
      waste_count: existing.waste_count + add.waste_count,
      correction_quantity: round6(existing.correction_quantity + add.correction_quantity),
      adjustment_count: existing.adjustment_count + 1,
      updated_at: now,
    });
    return existing._id;
  }
  return ctx.db.insert("inventory_daily_usage", {
    restaurant_id: adjustment.restaurant_id,
    ingredient_id: adjustment.ingredient_id,
    day,
    day_start: getStartOfDayInTimezone(new Date(adjustment.created_at), getValidTimezone(context.timezone)),
    ...add,
    updated_at: now,
  });
}

/**
 * Rows for a restaurant between two timestamps (inclusive by calendar day).
 * Bounded by ingredients × days, never by the number of adjustments.
 */
export async function readDailyUsage(
  ctx: DbCtx,
  args: { restaurantId: Id<"restaurants">; startMs: number; endMs: number; timezone: string | undefined }
): Promise<DailyUsage[]> {
  const from = dayKeyFor(args.startMs, args.timezone);
  const to = dayKeyFor(args.endMs, args.timezone);
  return ctx.db
    .query("inventory_daily_usage")
    .withIndex("by_restaurant_and_day", (q) => q.eq("restaurant_id", args.restaurantId).gte("day", from).lte("day", to))
    .collect();
}

/** Sum a set of rows per ingredient. */
export function sumByIngredient(rows: DailyUsage[]) {
  const map = new Map<
    Id<"ingredients">,
    Omit<ReturnType<typeof contributionOf>, "adjustment_count" | "waste_count"> & { adjustment_count: number; waste_count: number }
  >();
  for (const row of rows) {
    const acc = map.get(row.ingredient_id) ?? {
      deducted_quantity: 0,
      restored_quantity: 0,
      received_quantity: 0,
      waste_quantity: 0,
      waste_cost_cents: 0,
      waste_count: 0,
      correction_quantity: 0,
      adjustment_count: 0,
    };
    acc.deducted_quantity = round6(acc.deducted_quantity + row.deducted_quantity);
    acc.restored_quantity = round6(acc.restored_quantity + row.restored_quantity);
    acc.received_quantity = round6(acc.received_quantity + row.received_quantity);
    acc.waste_quantity = round6(acc.waste_quantity + row.waste_quantity);
    acc.waste_cost_cents += row.waste_cost_cents;
    acc.waste_count += row.waste_count;
    acc.correction_quantity = round6(acc.correction_quantity + row.correction_quantity);
    acc.adjustment_count += row.adjustment_count;
    map.set(row.ingredient_id, acc);
  }
  return map;
}

export interface RebuildCursor {
  phase: "clear" | "fold";
  /** `created_at` of the last adjustment folded (fold phase). */
  afterCreatedAt?: number;
  processed: number;
}

/**
 * One bounded step of a rebuild. Clear phase deletes up to REBUILD_BATCH rows;
 * fold phase folds up to REBUILD_BATCH adjustments after the cursor. Returns
 * the next cursor, or null when done.
 */
export async function rebuildDailyUsageStep(
  ctx: MutationCtx,
  restaurantId: Id<"restaurants">,
  cursor: RebuildCursor
): Promise<RebuildCursor | null> {
  const restaurant = await ctx.db.get(restaurantId);
  if (!restaurant) return null;

  if (cursor.phase === "clear") {
    const rows = await ctx.db
      .query("inventory_daily_usage")
      .withIndex("by_restaurant_and_day", (q) => q.eq("restaurant_id", restaurantId))
      .take(REBUILD_BATCH);
    for (const row of rows) await ctx.db.delete(row._id);
    if (rows.length === REBUILD_BATCH) return { phase: "clear", processed: cursor.processed + rows.length };
    return { phase: "fold", afterCreatedAt: undefined, processed: 0 };
  }

  const after = cursor.afterCreatedAt;
  const adjustments = await ctx.db
    .query("inventory_adjustments")
    .withIndex("by_restaurant_and_date", (q) =>
      after === undefined ? q.eq("restaurant_id", restaurantId) : q.eq("restaurant_id", restaurantId).gt("created_at", after)
    )
    .take(REBUILD_BATCH);
  const costs = new Map<Id<"ingredients">, number>();
  for (const adjustment of adjustments) {
    let cost = costs.get(adjustment.ingredient_id);
    if (cost === undefined) {
      cost = (await ctx.db.get(adjustment.ingredient_id))?.current_cost_per_unit ?? 0;
      costs.set(adjustment.ingredient_id, cost);
    }
    await foldAdjustmentIntoDailyUsage(ctx, adjustment, { timezone: restaurant.timezone, costPerUnitCents: cost });
  }
  if (adjustments.length < REBUILD_BATCH) return null;
  return {
    phase: "fold",
    afterCreatedAt: adjustments[adjustments.length - 1].created_at,
    processed: cursor.processed + adjustments.length,
  };
}

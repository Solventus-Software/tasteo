/**
 * Order line validation and pricing.
 *
 * Spec 6.1 OrderPlaced: the server prices every line from the catalog. Nothing
 * a client sends (POS or guest) decides a price, except the custom price of a
 * wildcard item entered by staff.
 */
import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { isCourseValid } from "./menuCourses";
import type { MutationCtx, QueryCtx } from "./server";

export const MAX_LINE_QUANTITY = 1000;

/** Lines are whole units: zero, negative and fractional quantities corrupt totals and stock. */
export function assertQuantity(quantity: number, label = "Quantity"): void {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_LINE_QUANTITY) {
    throw new ConvexError({
      code: "INVALID_QUANTITY",
      message: `${label} must be a whole number between 1 and ${MAX_LINE_QUANTITY}`,
    });
  }
}

/** Money is integer cents. */
export function assertCents(amount: number, label: string): void {
  if (!Number.isInteger(amount) || amount < 0) {
    throw new ConvexError({
      code: "INVALID_AMOUNT",
      message: `${label} must be a non-negative whole number of cents`,
    });
  }
}

/**
 * Dishes of a set menu weigh equally in its price. Settlement and split bills
 * read `unit_price` as the weight of a line, so the shares add up to what the
 * menu costs (a dish has no price of its own inside a menu).
 */
export function spreadMenuPrice(menuPrice: number, dishes: number): number[] {
  if (dishes === 0) return [];
  const base = Math.floor(menuPrice / dishes);
  const extra = menuPrice - base * dishes;
  return Array.from({ length: dishes }, (_, i) => base + (i < extra ? 1 : 0));
}

export interface PricedOption {
  optionId: Id<"item_options">;
  quantity: number;
  priceAdjustment: number;
}

/**
 * Price the options selected for an item. Options must be reachable from that
 * item: either in one of its own groups, or a shared category option linked to
 * it, whose link may override the price.
 */
export async function priceOptions(
  ctx: QueryCtx | MutationCtx,
  item: Doc<"items">,
  selections: Array<{ optionId: Id<"item_options">; quantity: number }>,
  mode: { requireAvailable?: boolean } = {}
): Promise<{ options: PricedOption[]; unitAdjustment: number }> {
  const chosenPerGroup = new Map<Id<"item_option_groups">, number>();
  const options = await Promise.all(
    selections.map(async (selection): Promise<PricedOption> => {
      assertQuantity(selection.quantity, "Option quantity");
      const notFound = () =>
        new ConvexError({ code: "NOT_FOUND", message: `Option ${selection.optionId} not found` });
      const option = await ctx.db.get(selection.optionId);
      if (!option) throw notFound();
      const [group, link] = await Promise.all([
        ctx.db.get(option.option_group_id),
        ctx.db
          .query("item_option_links")
          .withIndex("by_item_and_option", (q) =>
            q.eq("item_id", item._id).eq("item_option_id", option._id)
          )
          .first(),
      ]);
      if (!group || (group.item_id !== item._id && !link)) throw notFound();
      if (mode.requireAvailable) {
        if (!option.is_available || !group.is_active) {
          throw new ConvexError({ code: "UNAVAILABLE", message: `Option "${option.name}" is not available` });
        }
        if (selection.quantity > Math.max(1, link?.max_quantity_override ?? option.max_quantity ?? 1)) {
          throw new ConvexError({ code: "BAD_REQUEST", message: `Too many "${option.name}"` });
        }
        chosenPerGroup.set(group._id, (chosenPerGroup.get(group._id) ?? 0) + 1);
      }
      return {
        optionId: option._id,
        quantity: selection.quantity,
        priceAdjustment: link?.price_adjustment_override ?? option.price_adjustment ?? 0,
      };
    })
  );
  if (mode.requireAvailable) await assertGroupLimits(ctx, item, chosenPerGroup);
  return {
    options,
    unitAdjustment: options.reduce((sum, o) => sum + o.priceAdjustment * o.quantity, 0),
  };
}

/** Minimum and maximum choices of every option group the item offers. */
async function assertGroupLimits(
  ctx: QueryCtx | MutationCtx,
  item: Doc<"items">,
  chosenPerGroup: Map<Id<"item_option_groups">, number>
): Promise<void> {
  const own = await ctx.db
    .query("item_option_groups")
    .withIndex("by_item_id", (q) => q.eq("item_id", item._id))
    .collect();
  const links = await ctx.db
    .query("item_option_links")
    .withIndex("by_item_id", (q) => q.eq("item_id", item._id))
    .collect();
  const linkedOptions = await Promise.all(links.map((link) => ctx.db.get(link.item_option_id)));
  const groups = new Map(own.map((group) => [group._id, group]));
  for (const option of linkedOptions) {
    if (!option || groups.has(option.option_group_id)) continue;
    const group = await ctx.db.get(option.option_group_id);
    if (group) groups.set(group._id, group);
  }
  for (const group of groups.values()) {
    if (!group.is_active) continue;
    const chosen = chosenPerGroup.get(group._id) ?? 0;
    if (group.max_selections > 0 && chosen > group.max_selections) {
      throw new ConvexError({ code: "BAD_REQUEST", message: `Too many choices in "${group.name}"` });
    }
    if (chosen >= (group.min_selections ?? 0)) continue;
    // A required group whose options are all sold out cannot block the item.
    const available = await ctx.db
      .query("item_options")
      .withIndex("by_option_group_id", (q) => q.eq("option_group_id", group._id))
      .filter((q) => q.eq(q.field("is_available"), true))
      .first();
    if (available) {
      throw new ConvexError({ code: "BAD_REQUEST", message: `Choose an option in "${group.name}"` });
    }
  }
}

// ---------------------------------------------------------------------------
// Set menus
// ---------------------------------------------------------------------------

export interface MenuCourseChoice {
  courseId: Id<"menu_courses">;
  items: Array<{
    itemId: Id<"items">;
    options: Array<{ optionId: Id<"item_options">; quantity: number }>;
  }>;
}

export interface PricedMenuSelection {
  courseId: Id<"menu_courses">;
  item: Doc<"items">;
  options: PricedOption[];
  /** Option supplements of this dish, for one menu. */
  unitAdjustment: number;
}

/**
 * Check the dishes chosen for a set menu: each one offered by its course, and
 * the minimum and maximum of every course. `requireAvailable` adds the checks
 * a guest is held to and staff is not (sold-out dishes, option limits).
 */
export async function priceMenuSelections(
  ctx: QueryCtx | MutationCtx,
  menu: Doc<"structured_menus">,
  chosen: MenuCourseChoice[],
  mode: { requireAvailable?: boolean } = {}
): Promise<PricedMenuSelection[]> {
  if (!menu.is_active) throw unavailable(menu.name);

  const selections: PricedMenuSelection[] = [];
  const chosenPerCourse = new Map<Id<"menu_courses">, Set<Id<"items">>>();
  for (const choice of chosen) {
    const course = await ctx.db.get(choice.courseId);
    if (!course || course.structured_menu_id !== menu._id) throw invalidLine();
    for (const { itemId, options } of choice.items) {
      const item = await ctx.db.get(itemId);
      if (!item || item.restaurant_id !== menu.restaurant_id) throw invalidLine();
      const offered = await ctx.db
        .query("menu_course_items")
        .withIndex("by_course_and_item", (q) => q.eq("course_id", course._id).eq("item_id", item._id))
        .first();
      if (!offered) throw invalidLine();
      const dishes = chosenPerCourse.get(course._id) ?? new Set();
      if (dishes.has(item._id)) throw invalidLine();
      chosenPerCourse.set(course._id, dishes.add(item._id));
      if (mode.requireAvailable && !item.is_available) throw unavailable(item.name);
      const priced = await priceOptions(ctx, item, options, mode);
      selections.push({
        courseId: course._id,
        item,
        options: priced.options,
        unitAdjustment: priced.unitAdjustment,
      });
    }
  }

  const courses = await ctx.db
    .query("menu_courses")
    .withIndex("by_structured_menu_id", (q) => q.eq("structured_menu_id", menu._id))
    .collect();
  for (const course of courses) {
    const count = chosenPerCourse.get(course._id)?.size ?? 0;
    if (!isCourseValid(course, count)) {
      throw new ConvexError({ code: "BAD_REQUEST", message: `Check your choices in "${course.name}"` });
    }
  }
  // The dishes carry the menu through the kitchen and the bill.
  if (selections.length === 0) throw invalidLine();
  if (menu.price + selections.reduce((sum, s) => sum + s.unitAdjustment, 0) < 0) throw invalidLine();
  return selections;
}

// ---------------------------------------------------------------------------
// Guest cart
// ---------------------------------------------------------------------------

export interface PricedGuestItem {
  kind: "item";
  item: Doc<"items">;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  options: PricedOption[];
  specialInstructions?: string;
}

export interface PricedGuestMenu {
  kind: "menu";
  menu: Doc<"structured_menus">;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  selections: PricedMenuSelection[];
  specialInstructions?: string;
}

export type PricedGuestLine = PricedGuestItem | PricedGuestMenu;

type RawSelectedOptions = Record<string, string[]> | undefined | null;

interface RawGuestLine {
  type?: unknown;
  quantity?: unknown;
  menu_item_id?: unknown;
  structured_menu_id?: unknown;
  selected_options?: RawSelectedOptions;
  special_instructions?: unknown;
  courses?: Array<{
    id?: unknown;
    selectedItems?: Array<{ id?: unknown; selected_options?: RawSelectedOptions }>;
  }>;
}

const MAX_GUEST_LINES = 100;

/** `{groupId: [optionId, optionId]}` repeats an id once per unit selected. */
function readSelections(
  ctx: QueryCtx | MutationCtx,
  raw: RawSelectedOptions
): Array<{ optionId: Id<"item_options">; quantity: number }> {
  const counts = new Map<Id<"item_options">, number>();
  for (const ids of Object.values(raw ?? {})) {
    if (!Array.isArray(ids)) throw invalidLine();
    for (const id of ids) {
      const optionId = ctx.db.normalizeId("item_options", String(id));
      if (!optionId) throw invalidLine();
      counts.set(optionId, (counts.get(optionId) ?? 0) + 1);
    }
  }
  return [...counts].map(([optionId, quantity]) => ({ optionId, quantity }));
}

function invalidLine() {
  return new ConvexError({ code: "BAD_REQUEST", message: "Invalid order line" });
}

function unavailable(name: string) {
  return new ConvexError({ code: "UNAVAILABLE", message: `"${name}" is not available` });
}

function readNote(raw: unknown): string | undefined {
  return typeof raw === "string" && raw.trim() ? raw.trim().slice(0, 500) : undefined;
}

/** Validate a guest cart against the catalog and price every line from it. */
export async function priceGuestCart(
  ctx: QueryCtx | MutationCtx,
  restaurantId: Id<"restaurants">,
  rawLines: unknown[]
): Promise<{ lines: PricedGuestLine[]; subtotal: number }> {
  if (rawLines.length === 0 || rawLines.length > MAX_GUEST_LINES) throw invalidLine();
  const lines: PricedGuestLine[] = [];

  for (const entry of rawLines) {
    if (!entry || typeof entry !== "object") throw invalidLine();
    const raw = entry as RawGuestLine;
    const quantity = Number(raw.quantity);
    assertQuantity(quantity);

    if (raw.type === "item") {
      const itemId = ctx.db.normalizeId("items", String(raw.menu_item_id));
      const item = itemId ? await ctx.db.get(itemId) : null;
      if (!item || item.restaurant_id !== restaurantId) throw invalidLine();
      // Wildcards carry a staff-entered price; menu-only items are sold inside a menu.
      if (!item.is_available || item.item_type === "wildcard" || item.is_menu_only) {
        throw unavailable(item.name);
      }
      const priced = await priceOptions(ctx, item, readSelections(ctx, raw.selected_options), {
        requireAvailable: true,
      });
      const unitPrice = item.price + priced.unitAdjustment;
      if (unitPrice < 0) throw invalidLine();
      lines.push({
        kind: "item",
        item,
        quantity,
        unitPrice,
        totalPrice: unitPrice * quantity,
        options: priced.options,
        specialInstructions: readNote(raw.special_instructions),
      });
    } else if (raw.type === "structured_menu") {
      const menuId = ctx.db.normalizeId("structured_menus", String(raw.structured_menu_id));
      const menu = menuId ? await ctx.db.get(menuId) : null;
      if (!menu || menu.restaurant_id !== restaurantId) throw invalidLine();

      const chosen: MenuCourseChoice[] = (raw.courses ?? []).map((rawCourse) => {
        const courseId = ctx.db.normalizeId("menu_courses", String(rawCourse.id));
        if (!courseId) throw invalidLine();
        return {
          courseId,
          items: (rawCourse.selectedItems ?? []).map((rawItem) => {
            const itemId = ctx.db.normalizeId("items", String(rawItem.id));
            if (!itemId) throw invalidLine();
            return { itemId, options: readSelections(ctx, rawItem.selected_options) };
          }),
        };
      });
      const selections = await priceMenuSelections(ctx, menu, chosen, { requireAvailable: true });
      const totalPrice = menu.price * quantity;
      lines.push({
        kind: "menu",
        menu,
        quantity,
        unitPrice: menu.price,
        totalPrice,
        selections,
        specialInstructions: readNote(raw.special_instructions),
      });
    } else {
      throw invalidLine();
    }
  }

  const subtotal = lines.reduce(
    (sum, line) =>
      sum +
      line.totalPrice +
      (line.kind === "menu"
        ? line.quantity * line.selections.reduce((s, sel) => s + sel.unitAdjustment, 0)
        : 0),
    0
  );
  return { lines, subtotal };
}

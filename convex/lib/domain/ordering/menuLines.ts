/**
 * Ordering context: set menus inside an order.
 */
import { ConvexError } from "convex/values";
import type { Doc, Id } from "../../../_generated/dataModel";
import type { MutationCtx } from "../../server";
import {
  assertQuantity,
  priceMenuSelections,
  spreadMenuPrice,
  type PricedMenuSelection,
} from "../../orderPricing";

/**
 * Write a set menu and its dishes into an order.
 *
 * Every dish is an order line with the menu's quantity, so the kitchen, stock
 * and split bills see each portion. Its `unit_price` is its share of the menu;
 * its `total_price` is only its own supplements, because the menu row already
 * carries the price.
 */
export async function insertMenuLine(
  ctx: MutationCtx,
  orderId: Id<"orders">,
  line: {
    menu: Doc<"structured_menus">;
    quantity: number;
    selections: PricedMenuSelection[];
    specialInstructions?: string;
  }
): Promise<Id<"order_structured_menus">> {
  const now = Date.now();
  const stamps = { created_at: now, updated_at: now };
  const orderMenuId = await ctx.db.insert("order_structured_menus", {
    order_id: orderId,
    structured_menu_id: line.menu._id,
    quantity: line.quantity,
    unit_price: line.menu.price,
    total_price: line.menu.price * line.quantity,
    special_instructions: line.specialInstructions,
    ...stamps,
  });
  const shares = spreadMenuPrice(line.menu.price, line.selections.length);
  for (const [index, selection] of line.selections.entries()) {
    const orderItemId = await ctx.db.insert("order_items", {
      order_id: orderId,
      menu_item_id: selection.item._id,
      quantity: line.quantity,
      unit_price: shares[index] + selection.unitAdjustment,
      total_price: selection.unitAdjustment * line.quantity,
      vat_rate: selection.item.vat_rate,
      ...stamps,
    });
    for (const option of selection.options) {
      await ctx.db.insert("order_item_options", {
        order_item_id: orderItemId,
        option_id: option.optionId,
        quantity: option.quantity,
        price_adjustment: option.priceAdjustment,
        ...stamps,
      });
    }
    await ctx.db.insert("order_structured_menu_selections", {
      order_structured_menu_id: orderMenuId,
      course_id: selection.courseId,
      order_item_id: orderItemId,
      ...stamps,
    });
  }
  return orderMenuId;
}

/** Staff order: check a set menu and write it into the order. */
export async function addMenuToOrder(
  ctx: MutationCtx,
  order: { _id: Id<"orders">; restaurant_id: Id<"restaurants"> },
  args: {
    structuredMenuId: Id<"structured_menus">;
    quantity: number;
    specialInstructions?: string;
    courseSelections: Array<{
      courseId: Id<"menu_courses">;
      selectedItems: Array<{
        menuItemId: Id<"items">;
        selectedOptions?: Array<{ optionId: Id<"item_options">; quantity: number }>;
      }>;
    }>;
  }
): Promise<{ orderMenuId: Id<"order_structured_menus">; selections: PricedMenuSelection[] }> {
  assertQuantity(args.quantity);
  const menu = await ctx.db.get(args.structuredMenuId);
  if (!menu || menu.restaurant_id !== order.restaurant_id) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: `Structured menu ${args.structuredMenuId} not found`,
    });
  }
  const selections = await priceMenuSelections(
    ctx,
    menu,
    args.courseSelections.map((course) => ({
      courseId: course.courseId,
      items: course.selectedItems.map((item) => ({
        itemId: item.menuItemId,
        options: (item.selectedOptions ?? []).map(({ optionId, quantity }) => ({ optionId, quantity })),
      })),
    }))
  );
  const orderMenuId = await insertMenuLine(ctx, order._id, {
    menu,
    quantity: args.quantity,
    selections,
    specialInstructions: args.specialInstructions,
  });
  return { orderMenuId, selections };
}

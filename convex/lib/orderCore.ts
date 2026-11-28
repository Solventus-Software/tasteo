import { ConvexError } from "convex/values";
import { Doc, Id } from "../_generated/dataModel";
import { MutationCtx, QueryCtx } from "../lib/server";
import { requirePermission } from "./permissions";
import {
  refreshSessionFinancialSummary,
  refreshSessionFinancialSummaryByOrderId,
} from "./sessionSummary";
import { recordOrderDeleted, systemActor, type Actor } from "./domain";
import { refreshTableStatus } from "./domain/sessions/service";

// =============================================================================
// Types
// =============================================================================

export type OrderItem = Doc<"order_items"> & {
  menu_item?: Doc<"items"> & {
    category?: Doc<"categories"> | null;
  };
  order_item_options?: (Doc<"order_item_options"> & {
    option?: Doc<"item_options"> & {
      option_group?: Doc<"item_option_groups"> | null;
    };
  })[];
};

export type OrderStructuredMenu = Doc<"order_structured_menus"> & {
  structured_menu?: Doc<"structured_menus"> | null;
  order_structured_menu_selections?: (Doc<"order_structured_menu_selections"> & {
    course?: Doc<"menu_courses"> | null;
    order_item?: OrderItem | null;
  })[];
};

export type OrderWithDetails = Doc<"orders"> & {
  table?: Doc<"restaurant_tables"> | null;
  order_items?: OrderItem[];
  order_structured_menus?: OrderStructuredMenu[];
};

// =============================================================================
// Order State Machine
// =============================================================================
// The state machine and its single writer live in the domain layer
// (convex/lib/domain/ordering/service.ts). Re-exported for existing imports.
export { isValidStatusTransition, VALID_STATUS_TRANSITIONS } from "./domain/ordering/service";

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Get the restaurant ID for an order
 */
export async function getOrderRestaurantId(
  ctx: QueryCtx | MutationCtx,
  orderId: Id<"orders">
): Promise<Id<"restaurants">> {
  const order = await ctx.db.get(orderId);
  if (!order) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Order not found",
    });
  }
  return order.restaurant_id;
}

/**
 * Get complete order item with menu item and options
 */
export async function getOrderItemWithDetails(
  ctx: QueryCtx | MutationCtx,
  orderItemId: Id<"order_items">
): Promise<OrderItem | null> {
  const orderItem = await ctx.db.get(orderItemId);
  if (!orderItem) return null;

  // Get menu item
  const menuItem = await ctx.db.get(orderItem.menu_item_id);
  let category: Doc<"categories"> | null = null;
  if (menuItem?.category_id) {
    category = await ctx.db.get(menuItem.category_id);
  }

  // Get options
  const orderItemOptions = await ctx.db
    .query("order_item_options")
    .withIndex("by_order_item_id", (q) => q.eq("order_item_id", orderItemId))
    .collect();

  const optionsWithDetails = await Promise.all(
    orderItemOptions.map(async (oio) => {
      const option = await ctx.db.get(oio.option_id);
      let optionGroup: Doc<"item_option_groups"> | null = null;
      if (option?.option_group_id) {
        optionGroup = await ctx.db.get(option.option_group_id);
      }
      return {
        ...oio,
        option: option ? { ...option, option_group: optionGroup } : undefined,
      };
    })
  );

  // Personalized/wildcard items store their custom display name in
  // special_instructions. Expose that name consistently in order views.
  const customName =
    menuItem?.item_type === "wildcard"
      ? orderItem.special_instructions?.trim()
      : undefined;

  return {
    ...orderItem,
    menu_item: menuItem
      ? { ...menuItem, name: customName || menuItem.name, category }
      : undefined,
    order_item_options: optionsWithDetails,
  };
}

export interface MenuDishInfo {
  /** The menu inside the order (order_structured_menus). */
  orderMenuId: Id<"order_structured_menus">;
  menuName: string;
  menuQuantity: number;
  /** How many dishes the menu has in this order. */
  dishCount: number;
  courseId: Id<"menu_courses">;
  courseName?: string;
}

/** For each order line that is a dish of a set menu: its menu and course. */
export async function getMenuDishes(
  ctx: QueryCtx | MutationCtx,
  orderId: Id<"orders">
): Promise<Map<Id<"order_items">, MenuDishInfo>> {
  const dishes = new Map<Id<"order_items">, MenuDishInfo>();
  const orderMenus = await ctx.db
    .query("order_structured_menus")
    .withIndex("by_order_id", (q) => q.eq("order_id", orderId))
    .collect();
  for (const orderMenu of orderMenus) {
    const menu = await ctx.db.get(orderMenu.structured_menu_id);
    const selections = await ctx.db
      .query("order_structured_menu_selections")
      .withIndex("by_order_structured_menu_id", (q) => q.eq("order_structured_menu_id", orderMenu._id))
      .collect();
    for (const selection of selections) {
      const course = await ctx.db.get(selection.course_id);
      dishes.set(selection.order_item_id, {
        orderMenuId: orderMenu._id,
        menuName: menu?.name ?? "Menú",
        menuQuantity: orderMenu.quantity,
        dishCount: selections.length,
        courseId: selection.course_id,
        courseName: course?.name,
      });
    }
  }
  return dishes;
}

/**
 * Restrict destructive/critical item edits to elevated staff roles.
 * Employees can still manage normal order lifecycle, but cannot modify/remove
 * individual line items once an order exists.
 */
export async function requireElevatedOrderEditPermission(
  ctx: MutationCtx,
  restaurantId: Id<"restaurants">
) {
  const access = await requirePermission(ctx, restaurantId, "orders");
  const allowedRoles = new Set(["restaurant_owner", "admin", "manager"]);
  if (!allowedRoles.has(access.role)) {
    throw new ConvexError({
      code: "FORBIDDEN",
      message:
        "Only managers, admins, or owners can edit/remove individual order line items",
    });
  }
  return access;
}

/**
 * Calculate order totals from items and structured menus
 */
export async function calculateOrderTotals(
  ctx: MutationCtx,
  orderId: Id<"orders">
): Promise<{ subtotal: number; total_amount: number }> {
  // Get all order items
  const orderItems = await ctx.db
    .query("order_items")
    .withIndex("by_order_id", (q) => q.eq("order_id", orderId))
    .collect();

  // Get all structured menus
  const orderStructuredMenus = await ctx.db
    .query("order_structured_menus")
    .withIndex("by_order_id", (q) => q.eq("order_id", orderId))
    .collect();

  const itemsTotal = orderItems.reduce((sum, item) => sum + (item.total_price ?? 0), 0);
  const menusTotal = orderStructuredMenus.reduce((sum, menu) => sum + (menu.total_price ?? 0), 0);
  const subtotal = itemsTotal + menusTotal;

  // For now, simple calculation (can be extended with tax/service fee logic)
  return {
    subtotal,
    total_amount: subtotal,
  };
}

/**
 * Update order totals
 */
export async function updateOrderTotals(
  ctx: MutationCtx,
  orderId: Id<"orders">
): Promise<void> {
  const totals = await calculateOrderTotals(ctx, orderId);
  await ctx.db.patch(orderId, {
    subtotal: totals.subtotal,
    total_amount: totals.total_amount,
    updated_at: Date.now(),
  });

  await refreshSessionFinancialSummaryByOrderId(ctx, orderId);
}

/**
 * Delete an order when it no longer has order lines or structured menus.
 * Returns true when the order was deleted.
 */
export async function deleteOrderIfNowEmpty(
  ctx: MutationCtx,
  orderId: Id<"orders">,
  actor: Actor = systemActor("orders.delete-empty")
): Promise<boolean> {
  const order = await ctx.db.get(orderId);
  if (!order) {
    return false;
  }

  const orderItems = await ctx.db
    .query("order_items")
    .withIndex("by_order_id", (q) => q.eq("order_id", orderId))
    .collect();
  const orderStructuredMenus = await ctx.db
    .query("order_structured_menus")
    .withIndex("by_order_id", (q) => q.eq("order_id", orderId))
    .collect();

  if (orderItems.length > 0 || orderStructuredMenus.length > 0) {
    return false;
  }

  // Keep paid/refunded orders for accounting and audit trail.
  if (order.payment_status === "paid" || order.payment_status === "refunded") {
    return false;
  }

  // Fact first: Inventory restores any stock this order consumed.
  await recordOrderDeleted(ctx, order, actor);

  const history = await ctx.db
    .query("order_history")
    .withIndex("by_order_id", (q) => q.eq("order_id", orderId))
    .collect();
  for (const entry of history) {
    await ctx.db.delete(entry._id);
  }

  await ctx.db.delete(orderId);

  if (order.table_session_id) {
    await refreshSessionFinancialSummary(ctx, order.table_session_id);
  }
  if (order.table_id) {
    await refreshTableStatus(ctx, order.table_id, actor);
  }

  return true;
}

/**
 * Log order history entry
 */
export async function logOrderHistory(
  ctx: MutationCtx,
  orderId: Id<"orders">,
  userId: Id<"users">,
  changes: {
    status?: string;
    previous_status?: string;
    payment_status?: string;
    previous_payment_status?: string;
    notes?: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await ctx.db.insert("order_history", {
    order_id: orderId,
    changed_by: userId,
    status: changes.status as Doc<"orders">["status"],
    previous_status: changes.previous_status as Doc<"orders">["status"],
    payment_status: changes.payment_status as Doc<"orders">["payment_status"],
    previous_payment_status: changes.previous_payment_status as Doc<"orders">["payment_status"],
    changed_at: Date.now(),
    notes: changes.notes,
    metadata: changes.metadata,
  });
}

/**
 * Generate order code (e.g., "0001")
 * Uses 4-digit numbering that resets when a register shift opens.
 * Falls back to daily reset when no shift is open.
 */
export async function generateOrderCode(
  ctx: MutationCtx,
  restaurantId: Id<"restaurants">
): Promise<string> {
  // Find the current open shift for this restaurant
  const currentShift = await ctx.db
    .query("register_shifts")
    .withIndex("by_restaurant_and_status", (q) =>
      q.eq("restaurant_id", restaurantId).eq("status", "open")
    )
    .first();

  // Count orders since the shift opened (or since today if no shift)
  const now = new Date();
  const startTime = currentShift?.opened_at ??
    new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  // Range on the index, not a post-filter: by_restaurant_id + JS filter
  // scans every order the restaurant has ever had and breaks order creation
  // once the table outgrows Convex's per-execution read limits.
  const shiftOrders = await ctx.db
    .query("orders")
    .withIndex("by_restaurant_and_created_at", (q) =>
      q.eq("restaurant_id", restaurantId).gte("created_at", startTime)
    )
    .collect();

  const orderNumber = shiftOrders.length + 1;
  return String(orderNumber).padStart(4, "0");
}

// =============================================================================
// Stock Warning Types and Helpers
// =============================================================================

export type StockWarning = {
  itemName: string;
  ingredientName: string;
  currentStock: number;
  required: number;
  shortage: number;
  unit: string;
};

/**
 * Validate stock levels for an order and return warnings.
 *
 * This function checks if the items in an order have sufficient ingredient stock.
 * It returns warnings but does NOT block order creation - warnings are informational only.
 *
 * @param ctx - Mutation context
 * @param restaurantId - The restaurant ID
 * @param items - Array of items with quantities and options to check
 * @returns Array of stock warnings (empty if no issues)
 */
export async function validateStockForOrder(
  ctx: MutationCtx,
  restaurantId: Id<"restaurants">,
  items: Array<{
    menuItemId: Id<"items">;
    quantity: number;
    selectedOptions?: Array<{
      optionId: Id<"item_options">;
      quantity: number;
    }>;
  }>
): Promise<StockWarning[]> {
  const warnings: StockWarning[] = [];

  // Check if inventory is enabled
  const restaurant = await ctx.db.get(restaurantId);
  if (!restaurant || !restaurant.inventory_enabled) {
    return warnings; // Skip validation if inventory not enabled
  }

  // Build a map of required ingredient quantities
  const requiredIngredients = new Map<string, { quantity: number; itemName: string }>();

  for (const item of items) {
    const menuItem = await ctx.db.get(item.menuItemId);
    if (!menuItem) continue;

    const itemName = menuItem.name || "Unknown item";

    // Track removed/replaced ingredients from options
    const removedIngredients = new Set<string>();
    const replacedIngredients = new Set<string>();

    // Process option recipes first
    if (item.selectedOptions) {
      for (const selectedOption of item.selectedOptions) {
        const optionRecipeItems = await ctx.db
          .query("option_recipe_items")
          .withIndex("by_item_option_id", (q) => q.eq("item_option_id", selectedOption.optionId))
          .collect();

        for (const optionRecipeItem of optionRecipeItems) {
          const totalQuantity = optionRecipeItem.quantity * selectedOption.quantity * item.quantity;

          switch (optionRecipeItem.operation) {
            case "add":
              addRequiredIngredient(requiredIngredients, optionRecipeItem.ingredient_id, totalQuantity, itemName);
              break;
            case "replace":
              if (optionRecipeItem.replaces_ingredient_id) {
                replacedIngredients.add(optionRecipeItem.replaces_ingredient_id);
              }
              addRequiredIngredient(requiredIngredients, optionRecipeItem.ingredient_id, totalQuantity, itemName);
              break;
            case "remove":
              removedIngredients.add(optionRecipeItem.ingredient_id);
              break;
          }
        }
      }
    }

    // Get item recipe
    const recipe = await ctx.db
      .query("item_recipes")
      .withIndex("by_item_and_active", (q) =>
        q.eq("item_id", item.menuItemId).eq("is_active", true)
      )
      .unique();

    if (recipe) {
      const recipeItems = await ctx.db
        .query("item_recipe_items")
        .withIndex("by_recipe_id", (q) => q.eq("recipe_id", recipe._id))
        .collect();

      for (const recipeItem of recipeItems) {
        // Skip removed or replaced ingredients
        if (removedIngredients.has(recipeItem.ingredient_id)) continue;
        if (replacedIngredients.has(recipeItem.ingredient_id)) continue;

        const totalQuantity = recipeItem.quantity * item.quantity;
        addRequiredIngredient(requiredIngredients, recipeItem.ingredient_id, totalQuantity, itemName);
      }
    }
  }

  // Check stock levels for each required ingredient
  for (const [ingredientId, requirement] of requiredIngredients) {
    const ingredient = await ctx.db.get(ingredientId as Id<"ingredients">);
    if (!ingredient) continue;

    const currentStock = ingredient.current_stock_quantity;
    if (currentStock < requirement.quantity) {
      warnings.push({
        itemName: requirement.itemName,
        ingredientName: ingredient.name,
        currentStock,
        required: requirement.quantity,
        shortage: requirement.quantity - currentStock,
        unit: ingredient.base_unit,
      });
    }
  }

  return warnings;
}

/**
 * Helper to add required ingredient quantity
 */
function addRequiredIngredient(
  requiredIngredients: Map<string, { quantity: number; itemName: string }>,
  ingredientId: string,
  quantity: number,
  itemName: string
): void {
  const existing = requiredIngredients.get(ingredientId);
  if (existing) {
    existing.quantity += quantity;
    // Keep the first item name for simplicity
  } else {
    requiredIngredients.set(ingredientId, { quantity, itemName });
  }
}

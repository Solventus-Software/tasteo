import { closeSession } from "./domain/sessions/service";
import { systemActor } from "./domain/events";
import { Doc, Id } from "../_generated/dataModel";
import { MutationCtx, QueryCtx } from "../lib/server";
import { getMenuDishes } from "./orderCore";
import { getOrderItemDisplayName } from "./sessionPayments";

type LinkedTableInfo = {
  _id: Id<"restaurant_tables">;
  table_number: string;
  section_id?: Id<"restaurant_sections">;
};

type SessionWithDetails = Doc<"table_sessions"> & {
  table?: Doc<"restaurant_tables"> | null;
  members?: (Doc<"session_members"> & {
    device_session?: Doc<"device_sessions"> | null;
  })[];
  orders?: Doc<"orders">[];
  linkedTables?: LinkedTableInfo[];
  linkedTableCount?: number;
  isPrimary?: boolean;
  primarySessionId?: Id<"table_sessions"> | null;
};

/**
 * Generate a 4-digit PIN for session joining
 */
export function generateSessionPIN(): string {
  const array = new Uint32Array(1);
  crypto.getRandomValues(array);
  // Ensure 4-digit PIN (1000-9999)
  return String(1000 + (array[0] % 9000));
}

/**
 * Check if a table session is still active.
 */
export async function getActiveSessionForTable(
  ctx: QueryCtx | MutationCtx,
  tableId: Id<"restaurant_tables">
): Promise<Doc<"table_sessions"> | null> {
  const session = await ctx.db
    .query("table_sessions")
    .withIndex("by_table_and_status", (q) =>
      q.eq("table_id", tableId).eq("status", "active")
    )
    .first();

  return session;
}

/**
 * Close a session automatically when customer ordering is disabled and no
 * non-cancelled orders remain in the session.
 */
export async function closeSessionIfEmptyAndStaffOnly(
  ctx: MutationCtx,
  sessionId: Id<"table_sessions">,
  reason: Doc<"table_sessions">["close_reason"] = "staff_closed"
): Promise<boolean> {
  const session = await ctx.db.get(sessionId);
  if (!session || session.status !== "active") {
    return false;
  }

  const restaurant = await ctx.db.get(session.restaurant_id);
  if (restaurant?.can_order) {
    // Do not auto-close if diners may still interact with the session.
    return false;
  }

  const remainingOrders = await ctx.db
    .query("orders")
    .withIndex("by_table_session_id", (q) => q.eq("table_session_id", sessionId))
    .filter((q) => q.neq(q.field("status"), "cancelled"))
    .collect();

  if (remainingOrders.length > 0) {
    return false;
  }

  // Single close implementation (spec 5.3).
  await closeSession(ctx, { sessionId, reason, actor: systemActor("sessions.close-empty") });
  return true;
}

/**
 * Get session with all details.
 */
export async function getSessionWithDetails(
  ctx: QueryCtx | MutationCtx,
  sessionId: Id<"table_sessions">
): Promise<SessionWithDetails | null> {
  const session = await ctx.db.get(sessionId);
  if (!session) return null;

  const table = await ctx.db.get(session.table_id);

  const members = await ctx.db
    .query("session_members")
    .withIndex("by_table_session_id", (q) => q.eq("table_session_id", sessionId))
    .collect();

  const membersWithDevices = await Promise.all(
    members.map(async (member) => {
      const deviceSession = member.device_session_id
        ? await ctx.db.get(member.device_session_id)
        : null;
      return { ...member, device_session: deviceSession };
    })
  );

  const orders = await ctx.db
    .query("orders")
    .withIndex("by_table_session_id", (q) => q.eq("table_session_id", sessionId))
    .collect();

  const ordersWithItems = await Promise.all(
    orders.map(async (order) => {
      const orderItems = await ctx.db
        .query("order_items")
        .withIndex("by_order_id", (q) => q.eq("order_id", order._id))
        .collect();

      const menuDishes = await getMenuDishes(ctx, order._id);

      const itemsWithDetails = await Promise.all(
        orderItems.map(async (item) => {
          const menuItem = await ctx.db.get(item.menu_item_id);

          const orderItemOptions = await ctx.db
            .query("order_item_options")
            .withIndex("by_order_item_id", (q) => q.eq("order_item_id", item._id))
            .collect();

          const selectedOptions = await Promise.all(
            orderItemOptions.map(async (orderItemOption) => {
              const option = await ctx.db.get(orderItemOption.option_id);
              const optionGroup = option?.option_group_id
                ? await ctx.db.get(option.option_group_id)
                : null;
              return {
                groupId: option?.option_group_id,
                groupName: optionGroup?.name,
                optionId: orderItemOption.option_id,
                optionName: option?.name,
                priceAdjustment: orderItemOption.price_adjustment,
                quantity: orderItemOption.quantity,
              };
            })
          );

          return {
            id: item._id.toString(),
            quantity: item.quantity,
            priceAtTime: item.unit_price,
            totalPrice: item.total_price,
            itemName: getOrderItemDisplayName(menuItem, item.special_instructions),
            menuItemId: item.menu_item_id,
            specialInstructions: item.special_instructions,
            selectedOptions,
            payment_status: item.payment_status,
            paid_quantity: item.paid_quantity,
            internal_consumption_quantity: item.internal_consumption_quantity,
            partial_payment_id: item.partial_payment_id,
            menu: menuDishes.get(item._id),
          };
        })
      );

      return {
        ...order,
        order_items: itemsWithDetails,
      };
    })
  );

  const isPrimary = !session.primary_session_id;
  const primarySessionId = session.primary_session_id ?? null;

  const linkedTables: LinkedTableInfo[] = [];
  if (isPrimary && session.linked_tables && session.linked_tables.length > 0) {
    for (const tableId of session.linked_tables) {
      const linkedTable = await ctx.db.get(tableId);
      if (linkedTable) {
        linkedTables.push({
          _id: linkedTable._id,
          table_number: linkedTable.table_number,
          section_id: linkedTable.section_id,
        });
      }
    }
  }

  return {
    ...session,
    table,
    members: membersWithDevices,
    orders: ordersWithItems,
    linkedTables,
    linkedTableCount: linkedTables.length,
    isPrimary,
    primarySessionId,
  };
}

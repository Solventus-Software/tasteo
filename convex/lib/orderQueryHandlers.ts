import { ConvexError, v } from "convex/values";
import { query } from "../lib/server";
import { Doc, Id } from "../_generated/dataModel";
import { requireFeature } from "./permissions";
import {
  orderStatusValidator,
  orderTypeValidator,
  paymentMethodValidator,
  paymentStatusValidator,
} from "../schema";
import {
  getOrderItemWithDetails,
  type OrderItem,
  type OrderWithDetails,
} from "./orderCore";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

// =============================================================================
// QUERIES
// =============================================================================

/**
 * Get all orders for a restaurant with filters.
 *
 * @param restaurantId - The restaurant ID
 * @param status - Filter by order status
 * @param orderType - Filter by order type
 * @param paymentMethod - Filter by payment method
 * @param paymentStatus - Filter by payment status
 * @param tableId - Filter by table
 * @param customerSearch - Search by order code, table number, customer name, or phone
 * @param startDate - Filter from date (Unix ms)
 * @param endDate - Filter to date (Unix ms)
 * @param excludeCompletedPaid - Exclude completed+paid orders
 * @param excludeCancelled - Exclude cancelled orders
 * @param limit - Number of results
 * @returns Paginated orders with details
 */
export const getAll = query({
  args: {
    restaurantId: v.id("restaurants"),
    status: v.optional(orderStatusValidator),
    orderType: v.optional(orderTypeValidator),
    paymentMethod: v.optional(paymentMethodValidator),
    paymentStatus: v.optional(paymentStatusValidator),
    tableId: v.optional(v.id("restaurant_tables")),
    noTable: v.optional(v.boolean()),
    customerSearch: v.optional(v.string()),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
    excludeCompletedPaid: v.optional(v.boolean()),
    excludeCancelled: v.optional(v.boolean()),
    limit: v.optional(v.number()),
    skip: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "ordering");

    // Default to last 30 days if no date filter
    const defaultStartDate = args.startDate ?? Date.now() - THIRTY_DAYS_MS;
    const limit = args.limit ?? 50;
    const skip = args.skip ?? 0;

    // Build query constrained by restaurant/date index to reduce scanned rows.
    const ordersQuery = args.endDate !== undefined
      ? ctx.db
          .query("orders")
          .withIndex("by_restaurant_and_created_at", (q) =>
            q
              .eq("restaurant_id", args.restaurantId)
              .gte("created_at", defaultStartDate)
              .lte("created_at", args.endDate!)
          )
      : ctx.db
          .query("orders")
          .withIndex("by_restaurant_and_created_at", (q) =>
            q.eq("restaurant_id", args.restaurantId).gte("created_at", defaultStartDate)
          );

    let orders = await ordersQuery.order("desc").collect();

    // Apply filters
    if (args.status) {
      orders = orders.filter((o) => o.status === args.status);
    }

    if (args.orderType) {
      orders = orders.filter((o) => o.order_type === args.orderType);
    }

    if (args.paymentMethod) {
      orders = orders.filter((o) => o.payment_method === args.paymentMethod);
    }

    if (args.paymentStatus) {
      orders = orders.filter((o) => o.payment_status === args.paymentStatus);
    }

    if (args.tableId) {
      orders = orders.filter((o) => o.table_id === args.tableId);
    }

    if (args.noTable) {
      orders = orders.filter((o) => !o.table_id);
    }

    let restaurantTablesPromise: Promise<Doc<"restaurant_tables">[]> | null = null;
    const getRestaurantTables = () => {
      if (!restaurantTablesPromise) {
        restaurantTablesPromise = ctx.db
          .query("restaurant_tables")
          .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
          .collect();
      }
      return restaurantTablesPromise;
    };

    if (args.customerSearch) {
      const search = args.customerSearch.toLowerCase();
      const tables = await getRestaurantTables();
      const tableNumberById = new Map(
        tables.map((table) => [table._id, table.table_number.toLowerCase()])
      );

      orders = orders.filter(
        (o) =>
          o.code?.toLowerCase().includes(search) ||
          (o.table_id ? tableNumberById.get(o.table_id)?.includes(search) : false) ||
          o.customer_name?.toLowerCase().includes(search) ||
          o.customer_phone?.toLowerCase().includes(search)
      );
    }

    if (args.excludeCompletedPaid) {
      orders = orders.filter(
        (o) => !(o.status === "completed" && o.payment_status === "paid")
      );
    }

    if (args.excludeCancelled) {
      orders = orders.filter((o) => o.status !== "cancelled");
    }

    // Apply pagination (skip and limit)
    const limitedOrders = orders.slice(skip, skip + limit);

    const tableIds = new Set<Id<"restaurant_tables">>();
    for (const order of limitedOrders) {
      if (order.table_id) {
        tableIds.add(order.table_id);
      }
    }

    const tableById = new Map<Id<"restaurant_tables">, Doc<"restaurant_tables">>();
    if (tableIds.size > 0) {
      const tables = await getRestaurantTables();
      for (const table of tables) {
        if (tableIds.has(table._id)) {
          tableById.set(table._id, table);
        }
      }
    }

    const orderItemDetailsCache = new Map<Id<"order_items">, Promise<OrderItem | null>>();
    const getOrderItemDetailsCached = (orderItemId: Id<"order_items">) => {
      const existing = orderItemDetailsCache.get(orderItemId);
      if (existing) {
        return existing;
      }
      const request = getOrderItemWithDetails(ctx, orderItemId);
      orderItemDetailsCache.set(orderItemId, request);
      return request;
    };

    const structuredMenuCache = new Map<
      Id<"structured_menus">,
      Promise<Doc<"structured_menus"> | null>
    >();
    const getStructuredMenuCached = (structuredMenuId: Id<"structured_menus">) => {
      const existing = structuredMenuCache.get(structuredMenuId);
      if (existing) {
        return existing;
      }
      const request = ctx.db.get(structuredMenuId);
      structuredMenuCache.set(structuredMenuId, request);
      return request;
    };

    const courseCache = new Map<Id<"menu_courses">, Promise<Doc<"menu_courses"> | null>>();
    const getCourseCached = (courseId: Id<"menu_courses">) => {
      const existing = courseCache.get(courseId);
      if (existing) {
        return existing;
      }
      const request = ctx.db.get(courseId);
      courseCache.set(courseId, request);
      return request;
    };

    // Fetch details for each order
    const ordersWithDetails: OrderWithDetails[] = await Promise.all(
      limitedOrders.map(async (order) => {
        const table = order.table_id ? tableById.get(order.table_id) ?? null : null;

        // Get order items with details
        const orderItems = await ctx.db
          .query("order_items")
          .withIndex("by_order_id", (q) => q.eq("order_id", order._id))
          .collect();

        const orderItemsWithDetails = await Promise.all(
          orderItems.map((item) => getOrderItemDetailsCached(item._id))
        );

        // Get structured menus
        const orderStructuredMenus = await ctx.db
          .query("order_structured_menus")
          .withIndex("by_order_id", (q) => q.eq("order_id", order._id))
          .collect();

        const structuredMenusWithDetails = await Promise.all(
          orderStructuredMenus.map(async (osm) => {
            const structuredMenu = await getStructuredMenuCached(osm.structured_menu_id);
            const selections = await ctx.db
              .query("order_structured_menu_selections")
              .withIndex("by_order_structured_menu_id", (q) =>
                q.eq("order_structured_menu_id", osm._id)
              )
              .collect();

            const selectionsWithDetails = await Promise.all(
              selections.map(async (sel) => {
                const course = await getCourseCached(sel.course_id);
                const orderItem = await getOrderItemDetailsCached(sel.order_item_id);
                return { ...sel, course, order_item: orderItem };
              })
            );

            return {
              ...osm,
              structured_menu: structuredMenu,
              order_structured_menu_selections: selectionsWithDetails,
            };
          })
        );

        return {
          ...order,
          table,
          order_items: orderItemsWithDetails.filter(Boolean) as OrderItem[],
          order_structured_menus: structuredMenusWithDetails,
        };
      })
    );

    return {
      data: ordersWithDetails,
      pagination: {
        totalCount: orders.length,
        returnedCount: limitedOrders.length,
      },
    };
  },
});

/**
 * Get lightweight orders (for tables tab - no nested joins).
 */
export const getAllLightweight = query({
  args: {
    restaurantId: v.id("restaurants"),
    excludeCompletedPaid: v.optional(v.boolean()),
    excludeCancelled: v.optional(v.boolean()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "ordering");

    const limit = args.limit ?? 100;
    const defaultStartDate = Date.now() - THIRTY_DAYS_MS;

    let orders = await ctx.db
      .query("orders")
      .withIndex("by_restaurant_and_created_at", (q) =>
        q.eq("restaurant_id", args.restaurantId).gte("created_at", defaultStartDate)
      )
      .order("desc")
      .take(limit * 2); // Take more to account for filtering

    if (args.excludeCompletedPaid) {
      orders = orders.filter(
        (o) => !(o.status === "completed" && o.payment_status === "paid")
      );
    }

    if (args.excludeCancelled) {
      orders = orders.filter((o) => o.status !== "cancelled");
    }

    const limitedOrders = orders.slice(0, limit);
    const tableIds = new Set<Id<"restaurant_tables">>();
    for (const order of limitedOrders) {
      if (order.table_id) {
        tableIds.add(order.table_id);
      }
    }

    const tableById = new Map<Id<"restaurant_tables">, Doc<"restaurant_tables">>();
    if (tableIds.size > 0) {
      const tables = await ctx.db
        .query("restaurant_tables")
        .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId))
        .collect();
      for (const table of tables) {
        if (tableIds.has(table._id)) {
          tableById.set(table._id, table);
        }
      }
    }

    // Get table info and item count for each order
    const ordersWithTableAndCount = await Promise.all(
      limitedOrders.map(async (order) => {
        const table = order.table_id ? tableById.get(order.table_id) ?? null : null;

        const [orderItems, orderStructuredMenus] = await Promise.all([
          ctx.db
            .query("order_items")
            .withIndex("by_order_id", (q) => q.eq("order_id", order._id))
            .collect(),
          ctx.db
            .query("order_structured_menus")
            .withIndex("by_order_id", (q) => q.eq("order_id", order._id))
            .collect(),
        ]);

        const itemCount = orderItems.length + orderStructuredMenus.length;

        // Calculate paid amount at item level for partial payment tracking
        // Note: unit_price already includes option adjustments (per schema)
        let paid_amount = 0;
        if (order.payment_status === "paid") {
          paid_amount = order.total_amount ?? 0;
        } else {
          for (const item of orderItems) {
            const paidQty = item.paid_quantity ?? 0;
            if (paidQty > 0) {
              paid_amount += paidQty * item.unit_price;
            }
          }
        }
        const has_partial_payments = paid_amount > 0 && order.payment_status !== "paid";

        return {
          _id: order._id,
          status: order.status,
          payment_status: order.payment_status,
          total_amount: order.total_amount,
          discount_amount: order.discount_amount ?? 0,
          table_id: order.table_id,
          order_type: order.order_type,
          created_at: order.created_at,
          code: order.code,
          zone_statuses: order.zone_statuses ?? [],
          item_count: itemCount,
          paid_amount,
          has_partial_payments,
          table: table
            ? { _id: table._id, table_number: table.table_number }
            : null,
        };
      })
    );

    return ordersWithTableAndCount;
  },
});

/**
 * Get a specific order by ID with full details.
 */
export const getById = query({
  args: {
    id: v.id("orders"),
  },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.id);
    if (!order) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order not found",
      });
    }

    await requireFeature(ctx, order.restaurant_id, "ordering");

    // Get table
    const table = order.table_id ? await ctx.db.get(order.table_id) : null;

    // Get order items with details
    const orderItems = await ctx.db
      .query("order_items")
      .withIndex("by_order_id", (q) => q.eq("order_id", args.id))
      .collect();

    const orderItemDetailsCache = new Map<Id<"order_items">, Promise<OrderItem | null>>();
    const getOrderItemDetailsCached = (orderItemId: Id<"order_items">) => {
      const existing = orderItemDetailsCache.get(orderItemId);
      if (existing) {
        return existing;
      }
      const request = getOrderItemWithDetails(ctx, orderItemId);
      orderItemDetailsCache.set(orderItemId, request);
      return request;
    };

    const structuredMenuCache = new Map<
      Id<"structured_menus">,
      Promise<Doc<"structured_menus"> | null>
    >();
    const getStructuredMenuCached = (structuredMenuId: Id<"structured_menus">) => {
      const existing = structuredMenuCache.get(structuredMenuId);
      if (existing) {
        return existing;
      }
      const request = ctx.db.get(structuredMenuId);
      structuredMenuCache.set(structuredMenuId, request);
      return request;
    };

    const courseCache = new Map<Id<"menu_courses">, Promise<Doc<"menu_courses"> | null>>();
    const getCourseCached = (courseId: Id<"menu_courses">) => {
      const existing = courseCache.get(courseId);
      if (existing) {
        return existing;
      }
      const request = ctx.db.get(courseId);
      courseCache.set(courseId, request);
      return request;
    };

    const orderItemsWithDetails = await Promise.all(
      orderItems.map((item) => getOrderItemDetailsCached(item._id))
    );

    // Get structured menus with details
    const orderStructuredMenus = await ctx.db
      .query("order_structured_menus")
      .withIndex("by_order_id", (q) => q.eq("order_id", args.id))
      .collect();

    const structuredMenusWithDetails = await Promise.all(
      orderStructuredMenus.map(async (osm) => {
        const structuredMenu = await getStructuredMenuCached(osm.structured_menu_id);
        const selections = await ctx.db
          .query("order_structured_menu_selections")
          .withIndex("by_order_structured_menu_id", (q) =>
            q.eq("order_structured_menu_id", osm._id)
          )
          .collect();

        const selectionsWithDetails = await Promise.all(
          selections.map(async (sel) => {
            const course = await getCourseCached(sel.course_id);
            const orderItem = await getOrderItemDetailsCached(sel.order_item_id);
            return { ...sel, course, order_item: orderItem };
          })
        );

        return {
          ...osm,
          structured_menu: structuredMenu,
          order_structured_menu_selections: selectionsWithDetails,
        };
      })
    );

    // Get refunded amount from history if order is refunded
    let refundedAmount: number | null = null;
    if (order.payment_status === "refunded") {
      const refundHistory = await ctx.db
        .query("order_history")
        .withIndex("by_order_id", (q) => q.eq("order_id", args.id))
        .filter((q) => q.eq(q.field("payment_status"), "refunded"))
        .order("desc")
        .first();

      if (refundHistory?.metadata && typeof refundHistory.metadata === "object") {
        const meta = refundHistory.metadata as { refunded_amount?: number };
        refundedAmount = meta.refunded_amount ?? null;
      }
    }

    return {
      ...order,
      table,
      order_items: orderItemsWithDetails.filter(Boolean) as OrderItem[],
      order_structured_menus: structuredMenusWithDetails,
      refunded_amount: refundedAmount,
    };
  },
});

/**
 * Get order statistics for a restaurant.
 */
export const getStats = query({
  args: {
    restaurantId: v.id("restaurants"),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireFeature(ctx, args.restaurantId, "ordering");

    // Bounded index range on created_at. With no dates the range defaults to
    // the trailing 30 days: an unbounded collect() reads every order the
    // restaurant has ever had and exceeds Convex's per-execution read limits
    // (the sidebar badge — the only no-dates caller — only needs active
    // orders, which are always recent).
    const defaultStartDate = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const orders = await ctx.db
      .query("orders")
      .withIndex("by_restaurant_and_created_at", (q) => {
        const base = q.eq("restaurant_id", args.restaurantId);
        if (args.startDate && args.endDate) {
          return base.gte("created_at", args.startDate).lte("created_at", args.endDate);
        }
        if (args.startDate) {
          return base.gte("created_at", args.startDate);
        }
        if (args.endDate) {
          return base
            .gte("created_at", args.endDate - 30 * 24 * 60 * 60 * 1000)
            .lte("created_at", args.endDate);
        }
        return base.gte("created_at", defaultStartDate);
      })
      .collect();

    if (orders.length === 0) {
      return {
        totalOrders: 0,
        pendingOrders: 0,
        acceptedOrders: 0,
        preparingOrders: 0,
        readyOrders: 0,
        deliveredOrders: 0,
        cancelledOrders: 0,
        completedOrders: 0,
        totalRevenue: 0,
        paidOrders: 0,
        pendingPayments: 0,
        dineInOrders: 0,
        takeawayOrders: 0,
        deliveryOrders: 0,
      };
    }

    return {
      totalOrders: orders.length,
      pendingOrders: orders.filter((o) => o.status === "pending").length,
      acceptedOrders: orders.filter((o) => o.status === "accepted").length,
      preparingOrders: orders.filter((o) => o.status === "preparing").length,
      readyOrders: orders.filter((o) => o.status === "ready").length,
      deliveredOrders: orders.filter((o) => o.status === "delivered").length,
      cancelledOrders: orders.filter((o) => o.status === "cancelled").length,
      completedOrders: orders.filter((o) => o.status === "completed").length,
      totalRevenue: orders
        .filter((o) => o.payment_status === "paid")
        .reduce((sum, o) => sum + (o.total_amount ?? 0), 0),
      paidOrders: orders.filter((o) => o.payment_status === "paid").length,
      pendingPayments: orders.filter((o) => o.payment_status === "pending").length,
      dineInOrders: orders.filter((o) => o.order_type === "dine_in").length,
      takeawayOrders: orders.filter((o) => o.order_type === "takeaway").length,
      deliveryOrders: orders.filter((o) => o.order_type === "delivery").length,
    };
  },
});

/**
 * Get order history/timeline.
 */
export const getOrderHistory = query({
  args: {
    orderId: v.id("orders"),
  },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Order not found",
      });
    }

    await requireFeature(ctx, order.restaurant_id, "ordering");

    // Get history records
    const historyRecords = await ctx.db
      .query("order_history")
      .withIndex("by_order_id", (q) => q.eq("order_id", args.orderId))
      .collect();

    // Sort by changed_at
    historyRecords.sort((a, b) => (a.changed_at ?? 0) - (b.changed_at ?? 0));

    // Build timeline
    const timeline: Array<{
      event: string;
      status?: string;
      timestamp: number;
      user?: { name: string; email: string };
    }> = [];

    // Add initial "created" event if not in history
    const hasCreatedEvent = historyRecords.some(
      (h) => h.status === "pending" && !h.previous_status
    );

    if (!hasCreatedEvent && order.created_by) {
      const createdByUser = await ctx.db.get(order.created_by);
      timeline.push({
        event: "created",
        status: "pending",
        timestamp: order.created_at ?? Date.now(),
        user: createdByUser
          ? {
              name:
                `${createdByUser.first_name || ""} ${createdByUser.last_name || ""}`.trim() ||
                "Staff",
              email: createdByUser.email,
            }
          : undefined,
      });
    }

    // Process history records
    for (const record of historyRecords) {
      const changedByUser = record.changed_by
        ? await ctx.db.get(record.changed_by)
        : null;

      // Status change event
      if (record.status && record.status !== record.previous_status) {
        timeline.push({
          event: "status_changed",
          status: record.status,
          timestamp: record.changed_at ?? Date.now(),
          user: changedByUser
            ? {
                name:
                  `${changedByUser.first_name || ""} ${changedByUser.last_name || ""}`.trim() ||
                  "Staff",
                email: changedByUser.email,
              }
            : undefined,
        });
      }

      // Payment status change event
      if (record.payment_status && record.payment_status !== record.previous_payment_status) {
        if (record.payment_status === "paid") {
          timeline.push({
            event: "payment_received",
            timestamp: record.changed_at ?? Date.now(),
            user: changedByUser
              ? {
                  name:
                    `${changedByUser.first_name || ""} ${changedByUser.last_name || ""}`.trim() ||
                    "Staff",
                  email: changedByUser.email,
                }
              : undefined,
          });
        } else if (record.payment_status === "refunded") {
          timeline.push({
            event: "payment_refunded",
            timestamp: record.changed_at ?? Date.now(),
            user: changedByUser
              ? {
                  name:
                    `${changedByUser.first_name || ""} ${changedByUser.last_name || ""}`.trim() ||
                    "Staff",
                  email: changedByUser.email,
                }
              : undefined,
          });
        }
      }
    }

    // Sort timeline by timestamp
    timeline.sort((a, b) => a.timestamp - b.timestamp);

    return {
      order: {
        _id: order._id,
        status: order.status,
        paymentStatus: order.payment_status,
      },
      timeline,
    };
  },
});

/**
 * Convex Customers Queries and Mutations
 *
 * This module provides customer operations for the Tasteo platform.
 * Handles guest customer records for order tracking.
 *
 * Features:
 * - Create customer if not exists (upsert pattern)
 * - Get customer by email
 * - Get customer by ID
 * - List customers for a restaurant
 *
 * Security:
 * - Public queries for guest checkout
 * - Email normalized to lowercase for consistency
 */

import { query, mutation } from "./lib/server";
import { ConvexError, v } from "convex/values";
import { Doc } from "./_generated/dataModel";
import { requireFeature } from "./lib/permissions";
import { requireCurrentUser } from "./lib/auth";
import { enforceRateLimit } from "./lib/securityControls";

// =============================================================================
// PUBLIC QUERIES
// =============================================================================

/**
 * Get customer by email.
 * Public query for guest checkout validation.
 */
export const getByEmail = mutation({
  args: {
    email: v.string(),
  },
  handler: async (ctx, args) => {
    const normalizedEmail = args.email.trim().toLowerCase();
    if (!normalizedEmail) {
      return null;
    }

    await enforceRateLimit(ctx, {
      scope: "customers.getByEmail.global",
      key: "global",
      maxAttempts: 120,
      windowMs: 10 * 60 * 1000,
      blockMs: 10 * 60 * 1000,
      metadata: { endpoint: "customers.getByEmail" },
    });

    await enforceRateLimit(ctx, {
      scope: "customers.getByEmail.target",
      key: normalizedEmail,
      maxAttempts: 8,
      windowMs: 60 * 60 * 1000,
      blockMs: 60 * 60 * 1000,
      metadata: { endpoint: "customers.getByEmail" },
    });

    // Neutral response to avoid customer enumeration via public APIs.
    return null;
  },
});

/**
 * Get customer by ID.
 * Public query for order lookup.
 */
export const getById = query({
  args: {
    customerId: v.id("customers"),
  },
  handler: async (ctx, args) => {
    // Customer records are tenant data: never readable without a login, and
    // only by members of the owning restaurant when the row is scoped.
    await requireCurrentUser(ctx);
    const customer = await ctx.db.get(args.customerId);

    if (!customer) {
      return null;
    }
    if (customer.restaurant_id) {
      await requireFeature(ctx, customer.restaurant_id, "ordering");
    }

    return {
      id: customer._id,
      email: customer.email,
      customerType: customer.customer_type,
      createdAt: customer.created_at,
    };
  },
});

/**
 * Check if customer exists by email.
 * Public query for form validation.
 */
export const checkExists = mutation({
  args: {
    email: v.string(),
  },
  handler: async (ctx, args) => {
    const normalizedEmail = args.email.trim().toLowerCase();
    if (!normalizedEmail) {
      return false;
    }

    await enforceRateLimit(ctx, {
      scope: "customers.checkExists.global",
      key: "global",
      maxAttempts: 120,
      windowMs: 10 * 60 * 1000,
      blockMs: 10 * 60 * 1000,
      metadata: { endpoint: "customers.checkExists" },
    });

    await enforceRateLimit(ctx, {
      scope: "customers.checkExists.target",
      key: normalizedEmail,
      maxAttempts: 8,
      windowMs: 60 * 60 * 1000,
      blockMs: 60 * 60 * 1000,
      metadata: { endpoint: "customers.checkExists" },
    });

    // Neutral response to avoid customer enumeration via public APIs.
    return false;
  },
});

// =============================================================================
// PUBLIC MUTATIONS
// =============================================================================

/**
 * Create customer if not exists (upsert pattern).
 * Returns existing customer if email already registered.
 */
export const createIfNotExists = mutation({
  args: {
    email: v.string(),
    restaurantId: v.id("restaurants"),
    customerType: v.optional(
      v.union(v.literal("comensal"), v.literal("restaurant"))
    ),
  },
  handler: async (ctx, args) => {
    const normalizedEmail = args.email.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes("@")) {
      throw new ConvexError({ code: "BAD_REQUEST", message: "A valid email is required" });
    }
    const restaurant = await ctx.db.get(args.restaurantId);
    if (!restaurant || !restaurant.is_active) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Restaurant not found" });
    }
    // Public endpoint (guest checkout): bounded per restaurant.
    await enforceRateLimit(ctx, {
      scope: "customers.createIfNotExists",
      key: String(args.restaurantId),
      maxAttempts: 300,
      windowMs: 60 * 60 * 1000,
      blockMs: 10 * 60 * 1000,
      metadata: { endpoint: "customers.createIfNotExists" },
    });
    const customerType = args.customerType ?? "comensal";

    // Check if customer exists for this restaurant
    const existingCustomer = await ctx.db
      .query("customers")
      .withIndex("by_restaurant_and_email", (q) =>
        q.eq("restaurant_id", args.restaurantId).eq("email", normalizedEmail)
      )
      .first();

    if (existingCustomer) {
      // Customer exists, return existing
      return {
        customer: {
          id: existingCustomer._id,
          email: existingCustomer.email,
          customerType: existingCustomer.customer_type,
          createdAt: existingCustomer.created_at,
        },
        isNew: false,
        message: `Existing customer: ${existingCustomer.email}`,
      };
    }

    // Create new customer
    const now = Date.now();
    const customerId = await ctx.db.insert("customers", {
      restaurant_id: args.restaurantId,
      email: normalizedEmail,
      customer_type: customerType,
      created_at: now,
    });

    const newCustomer = await ctx.db.get(customerId);

    return {
      customer: {
        id: newCustomer!._id,
        email: newCustomer!.email,
        customerType: newCustomer!.customer_type,
        createdAt: newCustomer!.created_at,
      },
      isNew: true,
      message: `New customer created: ${normalizedEmail}`,
    };
  },
});

/**
 * Update customer type.
 * For upgrading from comensal to restaurant.
 */
export const updateCustomerType = mutation({
  args: {
    customerId: v.id("customers"),
    customerType: v.union(v.literal("comensal"), v.literal("restaurant")),
  },
  handler: async (ctx, args) => {
    // Require authenticated user with access to the owning restaurant
    await requireCurrentUser(ctx);

    const customer = await ctx.db.get(args.customerId);

    if (!customer) {
      return null;
    }
    if (customer.restaurant_id) {
      await requireFeature(ctx, customer.restaurant_id, "ordering");
    }

    await ctx.db.patch(args.customerId, {
      customer_type: args.customerType,
    });

    const updated = await ctx.db.get(args.customerId);

    return {
      id: updated!._id,
      email: updated!.email,
      customerType: updated!.customer_type,
      createdAt: updated!.created_at,
    };
  },
});

// =============================================================================
// ADMIN QUERIES (require restaurant access)
// =============================================================================

/**
 * Get all customers who have ordered from a restaurant.
 * Requires restaurant staff access.
 * Note: Links orders to customers by email (orders don't have customer_id FK).
 */
export const getRestaurantCustomers = query({
  args: {
    restaurantId: v.id("restaurants"),
    limit: v.optional(v.number()),
    offset: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    // Verify user has access to this restaurant
    await requireFeature(ctx, args.restaurantId, "ordering");

    // This query joins orders with customers via email
    // Orders have customer_email but not customer_id FK

    const limit = Math.min(Math.max(args.limit ?? 50, 1), 100);
    const offset = args.offset ?? 0;

    // Get all orders for the restaurant
    // Newest orders only (spec step 9): the customer list is derived from a
    // bounded window, and says so.
    const ORDER_WINDOW = 2000;
    const orders = await ctx.db
      .query("orders")
      .withIndex("by_restaurant_and_created_at", (q) => q.eq("restaurant_id", args.restaurantId))
      .order("desc")
      .take(ORDER_WINDOW);
    const truncated = orders.length === ORDER_WINDOW;

    // Extract unique customer emails (normalized to lowercase)
    const customerEmails = [
      ...new Set(
        orders
          .filter((o) => o.customer_email)
          .map((o) => o.customer_email!.toLowerCase())
      ),
    ];

    // Fetch customers by email
    const customers: (Doc<"customers"> | null)[] = [];
    for (const email of customerEmails) {
      const customer = await ctx.db
        .query("customers")
        .withIndex("by_email", (q) => q.eq("email", email))
        .first();
      customers.push(customer);
    }

    // Filter out nulls, sort by created_at desc, and paginate
    const validCustomers = customers
      .filter((c): c is Doc<"customers"> => c !== null)
      .sort((a, b) => b.created_at - a.created_at)
      .slice(offset, offset + limit);

    // Format response - count orders by matching customer_email
    const formattedCustomers = validCustomers.map((c) => ({
      id: c._id,
      email: c.email,
      customerType: c.customer_type,
      createdAt: c.created_at,
      orderCount: orders.filter(
        (o) => o.customer_email?.toLowerCase() === c.email
      ).length,
    }));

    return {
      customers: formattedCustomers,
      total: customerEmails.length,
      truncated,
    };
  },
});

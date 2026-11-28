/* eslint-disable @typescript-eslint/no-explicit-any */

import { orderRevenue } from "./orderRevenue";
import { query } from "../lib/server";
import { ConvexError, v } from "convex/values";
import { Doc, Id } from "../_generated/dataModel";
import {
  hasPlatformAdminAccess,
  isAllowlistedAdminEmail,
  requirePlatformAdmin,
} from "./platformAdmin";
import {
  CLIENT_OWNER_INVITES_TABLE,
  DAY_MS,
  MAX_FINANCIAL_RANGE_DAYS,
  PLATFORM_ADMIN_AUDIT_TABLE,
  REVENUE_SUBSCRIPTION_STATUSES,
  type ClientOwnerInviteRow,
  type FinancialBucket,
  type RestaurantFinancialTotals,
  type RestaurantRow,
  type UserRow,
  buildRestaurantsDataset,
  buildUsersDataset,
  clampLimit,
  createEmptyFinancialTotals,
  effectiveInviteStatus,
  finalizeFinancialTotals,
  getDefaultFinancialGroupBy,
  getEffectiveAdminUsers,
  getFinancialBucketLabel,
  getFinancialBucketStart,
  getNextFinancialBucketStart,
  matchesCursor,
  normalizeSearch,
  toCursorValue,
} from "./platformAdminCore";

export const getAccess = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      return {
        hasAccess: false,
        reason: "UNAUTHENTICATED",
      };
    }

    const user = (await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerk_id", identity.subject))
      .unique()) as UserRow | null;

    if (!user) {
      return {
        hasAccess: false,
        reason: "USER_NOT_FOUND",
      };
    }

    return {
      hasAccess: hasPlatformAdminAccess(user),
      isAllowlisted: isAllowlistedAdminEmail(user.email),
      role: (user as any).platform_role ?? "member",
      user: {
        _id: user._id,
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
      },
    };
  },
});

export const getDashboardMetrics = query({
  args: {},
  handler: async (ctx) => {
    await requirePlatformAdmin(ctx);

    const users = (await ctx.db.query("users").collect()) as UserRow[];
    const restaurants = (await ctx.db.query("restaurants").collect()) as RestaurantRow[];
    const subscriptions = await ctx.db.query("restaurant_subscriptions").collect();
    const clientInvites = (await ctx.db.query(CLIENT_OWNER_INVITES_TABLE).collect()) as ClientOwnerInviteRow[];

    const archivedRestaurants = restaurants.filter((r) => Boolean((r as any).archived_at)).length;
    const activeRestaurants = restaurants.filter(
      (r) => r.is_active && !(r as any).archived_at
    ).length;
    const suspendedRestaurants = restaurants.filter(
      (r) => !r.is_active && !(r as any).archived_at
    ).length;

    const activeStatuses = new Set(["active", "trialing"]);
    const restaurantsWithActiveSubscription = new Set(
      subscriptions
        .filter((s) => activeStatuses.has(s.status))
        .map((s) => s.restaurant_id)
    );

    const recentAudit = (await ctx.db
      .query(PLATFORM_ADMIN_AUDIT_TABLE)
      .withIndex("by_created_at")
      .order("desc")
      .take(20)) as any[];

    return {
      totalUsers: users.length,
      totalRestaurants: restaurants.length,
      activeRestaurants,
      suspendedRestaurants,
      archivedRestaurants,
      effectivePlatformAdmins: users.filter((u) => hasPlatformAdminAccess(u)).length,
      pendingClientInvites: clientInvites.filter((invite) => effectiveInviteStatus(invite) === "pending")
        .length,
      restaurantsWithActiveSubscription: restaurantsWithActiveSubscription.size,
      recentAudit,
    };
  },
});

export const getPlatformOwnerAnalytics = query({
  args: {
    from: v.optional(v.number()),
    to: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);

    const now = Date.now();
    const to = args.to ?? now;
    const from = args.from ?? to - 30 * DAY_MS;

    if (!Number.isFinite(from) || !Number.isFinite(to) || from > to) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Invalid date range",
      });
    }

    const rangeDays = Math.max(1, Math.ceil((to - from) / DAY_MS));
    if (rangeDays > MAX_FINANCIAL_RANGE_DAYS) {
      throw new ConvexError({
        code: "RANGE_TOO_LARGE",
        message: `Date range cannot exceed ${MAX_FINANCIAL_RANGE_DAYS} days`,
      });
    }

    const users = (await ctx.db.query("users").collect()) as UserRow[];
    const restaurants = (await ctx.db.query("restaurants").collect()) as RestaurantRow[];
    const subscriptions = await ctx.db.query("restaurant_subscriptions").collect();
    const plans = await ctx.db.query("subscription_plans").collect();
    const paidInvoicesInRange = await ctx.db
      .query("subscription_invoices")
      .withIndex("by_created_at", (q) => q.gte("created_at", from).lte("created_at", to))
      .collect();

    const paidInvoicesLast30Days = await ctx.db
      .query("subscription_invoices")
      .withIndex("by_created_at", (q) =>
        q.gte("created_at", now - 30 * DAY_MS).lte("created_at", now)
      )
      .collect();

    const paidInvoicesLast90Days = await ctx.db
      .query("subscription_invoices")
      .withIndex("by_created_at", (q) =>
        q.gte("created_at", now - 90 * DAY_MS).lte("created_at", now)
      )
      .collect();

    const latestByRestaurant = new Map<Id<"restaurants">, Doc<"restaurant_subscriptions">>();
    for (const subscription of subscriptions) {
      const current = latestByRestaurant.get(subscription.restaurant_id);
      if (!current || subscription.created_at > current.created_at) {
        latestByRestaurant.set(subscription.restaurant_id, subscription);
      }
    }

    const latestSubscriptions = [...latestByRestaurant.values()];
    const planById = new Map(plans.map((plan) => [plan._id, plan]));

    const statusBreakdownMap = new Map<string, number>();
    const planBreakdownMap = new Map<
      string,
      {
        planId: string;
        name: string;
        interval: "month" | "year";
        unitAmount: number;
        currency: string;
        subscriptionsCount: number;
        activeCount: number;
        trialingCount: number;
        projectedMrrCents: number;
      }
    >();

    let projectedMrrCents = 0;
    let projectedArrCents = 0;

    for (const subscription of latestSubscriptions) {
      statusBreakdownMap.set(
        subscription.status,
        (statusBreakdownMap.get(subscription.status) ?? 0) + 1
      );

      const plan = planById.get(subscription.subscription_plan_id);
      if (!plan) continue;

      const planKey = String(plan._id);
      const monthlyEquivalent =
        plan.interval === "month"
          ? plan.unit_amount
          : Math.round(plan.unit_amount / 12);
      const yearlyEquivalent =
        plan.interval === "year"
          ? plan.unit_amount
          : plan.unit_amount * 12;

      const existingPlan = planBreakdownMap.get(planKey) ?? {
        planId: planKey,
        name: plan.name,
        interval: plan.interval,
        unitAmount: plan.unit_amount,
        currency: plan.currency,
        subscriptionsCount: 0,
        activeCount: 0,
        trialingCount: 0,
        projectedMrrCents: 0,
      };

      existingPlan.subscriptionsCount += 1;
      if (subscription.status === "active") {
        existingPlan.activeCount += 1;
      }
      if (subscription.status === "trialing") {
        existingPlan.trialingCount += 1;
      }

      if (REVENUE_SUBSCRIPTION_STATUSES.has(subscription.status)) {
        existingPlan.projectedMrrCents += monthlyEquivalent;
        projectedMrrCents += monthlyEquivalent;
        projectedArrCents += yearlyEquivalent;
      }

      planBreakdownMap.set(planKey, existingPlan);
    }

    const paidInRangeCents = paidInvoicesInRange
      .filter((invoice) => invoice.status === "paid")
      .reduce((sum, invoice) => sum + (invoice.amount_paid ?? 0), 0);
    const paidLast30DaysCents = paidInvoicesLast30Days
      .filter((invoice) => invoice.status === "paid")
      .reduce((sum, invoice) => sum + (invoice.amount_paid ?? 0), 0);
    const paidLast90DaysCents = paidInvoicesLast90Days
      .filter((invoice) => invoice.status === "paid")
      .reduce((sum, invoice) => sum + (invoice.amount_paid ?? 0), 0);

    const projectedRevenueForRangeCents = Math.round((projectedMrrCents / 30) * rangeDays);
    const projectedNext30DaysRevenueCents = projectedMrrCents;
    const projectedNext12MonthsRevenueCents = projectedMrrCents * 12;

    return {
      range: {
        from,
        to,
        days: rangeDays,
      },
      users: {
        total: users.length,
        active: users.filter((user) => user.is_active).length,
        inactive: users.filter((user) => !user.is_active).length,
        effectivePlatformAdmins: users.filter((user) => hasPlatformAdminAccess(user)).length,
      },
      restaurants: {
        total: restaurants.length,
        active: restaurants.filter((restaurant) => restaurant.is_active && !(restaurant as any).archived_at)
          .length,
        suspended: restaurants.filter(
          (restaurant) => !restaurant.is_active && !(restaurant as any).archived_at
        ).length,
        archived: restaurants.filter((restaurant) => Boolean((restaurant as any).archived_at)).length,
      },
      subscriptions: {
        latestSubscriptionsCount: latestSubscriptions.length,
        revenueGeneratingCount: latestSubscriptions.filter((subscription) =>
          REVENUE_SUBSCRIPTION_STATUSES.has(subscription.status)
        ).length,
        statusBreakdown: [...statusBreakdownMap.entries()]
          .map(([status, count]) => ({ status, count }))
          .sort((a, b) => b.count - a.count),
        planBreakdown: [...planBreakdownMap.values()].sort(
          (a, b) => b.projectedMrrCents - a.projectedMrrCents
        ),
      },
      revenue: {
        paidInvoicesInRangeCents: paidInRangeCents,
        paidInvoicesLast30DaysCents: paidLast30DaysCents,
        paidInvoicesLast90DaysCents: paidLast90DaysCents,
        projectedMrrCents,
        projectedArrCents,
        projectedRevenueForRangeCents,
        projectedNext30DaysRevenueCents,
        projectedNext12MonthsRevenueCents,
      },
    };
  },
});

export const listRestaurantOptions = query({
  args: {
    includeArchived: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);

    const restaurants = (await ctx.db.query("restaurants").collect()) as RestaurantRow[];

    return restaurants
      .filter((restaurant) => {
        if (args.includeArchived) return true;
        return !Boolean((restaurant as any).archived_at);
      })
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((restaurant) => ({
        _id: restaurant._id,
        name: restaurant.name,
        slug: restaurant.slug,
        is_active: restaurant.is_active,
        archived_at: (restaurant as any).archived_at ?? null,
      }));
  },
});

export const getFinancialDashboard = query({
  args: {
    from: v.optional(v.number()),
    to: v.optional(v.number()),
    restaurantId: v.optional(v.id("restaurants")),
    groupBy: v.optional(v.union(v.literal("day"), v.literal("week"), v.literal("month"))),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);

    const now = Date.now();
    const to = args.to ?? now;
    const from = args.from ?? to - 30 * DAY_MS;

    if (!Number.isFinite(from) || !Number.isFinite(to) || from > to) {
      throw new ConvexError({
        code: "BAD_REQUEST",
        message: "Invalid date range",
      });
    }

    const rangeDays = Math.max(1, Math.ceil((to - from) / DAY_MS));
    if (rangeDays > MAX_FINANCIAL_RANGE_DAYS) {
      throw new ConvexError({
        code: "RANGE_TOO_LARGE",
        message: `Date range cannot exceed ${MAX_FINANCIAL_RANGE_DAYS} days`,
      });
    }

    const restaurants = (await ctx.db.query("restaurants").collect()) as RestaurantRow[];
    const restaurantById = new Map(restaurants.map((restaurant) => [restaurant._id, restaurant]));

    if (args.restaurantId && !restaurantById.has(args.restaurantId)) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Restaurant not found",
      });
    }

    const groupBy = args.groupBy ?? getDefaultFinancialGroupBy(to - from);
    const rangeStart = getFinancialBucketStart(from, groupBy);
    const rangeEnd = getFinancialBucketStart(to, groupBy);

    const bucketMap = new Map<number, FinancialBucket>();
    let pointer = rangeStart;
    let guard = 0;
    while (pointer <= rangeEnd && guard < 1000) {
      bucketMap.set(pointer, {
        ...createEmptyFinancialTotals(),
        bucketStart: pointer,
        label: getFinancialBucketLabel(pointer, groupBy),
      });
      pointer = getNextFinancialBucketStart(pointer, groupBy);
      guard += 1;
    }

    if (guard >= 1000) {
      throw new ConvexError({
        code: "RANGE_TOO_LARGE",
        message: "Too many timeline buckets requested",
      });
    }

    const summary = createEmptyFinancialTotals();
    const restaurantTotalsMap = new Map<Id<"restaurants">, RestaurantFinancialTotals>();

    const ensureRestaurantTotals = (
      restaurantId: Id<"restaurants">
    ): RestaurantFinancialTotals => {
      const existing = restaurantTotalsMap.get(restaurantId);
      if (existing) return existing;

      const restaurant = restaurantById.get(restaurantId);
      const created: RestaurantFinancialTotals = {
        ...createEmptyFinancialTotals(),
        restaurantId,
        restaurantName: restaurant?.name ?? "Unknown restaurant",
        restaurantSlug: restaurant?.slug ?? "",
        isActive: restaurant?.is_active ?? false,
        archivedAt: restaurant ? ((restaurant as any).archived_at ?? null) : null,
      };
      restaurantTotalsMap.set(restaurantId, created);
      return created;
    };

    const ensureBucket = (timestamp: number): FinancialBucket => {
      const bucketStart = getFinancialBucketStart(timestamp, groupBy);
      const existing = bucketMap.get(bucketStart);
      if (existing) return existing;

      const created: FinancialBucket = {
        ...createEmptyFinancialTotals(),
        bucketStart,
        label: getFinancialBucketLabel(bucketStart, groupBy),
      };
      bucketMap.set(bucketStart, created);
      return created;
    };

    const orders = args.restaurantId
      ? await ctx.db
          .query("orders")
          .withIndex("by_restaurant_and_created_at", (q) =>
            q.eq("restaurant_id", args.restaurantId!).gte("created_at", from).lte("created_at", to)
          )
          .collect()
      : await ctx.db
          .query("orders")
          .withIndex("by_created_at", (q) => q.gte("created_at", from).lte("created_at", to))
          .collect();

    for (const order of orders) {
      if (order.payment_status !== "paid" && order.payment_status !== "refunded") continue;
      if (args.restaurantId && order.restaurant_id !== args.restaurantId) continue;

      const amount = orderRevenue(order);
      const bucket = ensureBucket(order.created_at);
      const restaurantTotals = ensureRestaurantTotals(order.restaurant_id);

      if (order.payment_status === "paid") {
        summary.paidOrders += 1;
        summary.grossRevenue += amount;
        bucket.paidOrders += 1;
        bucket.grossRevenue += amount;
        restaurantTotals.paidOrders += 1;
        restaurantTotals.grossRevenue += amount;
      } else {
        summary.refundedOrders += 1;
        summary.refunds += amount;
        bucket.refundedOrders += 1;
        bucket.refunds += amount;
        restaurantTotals.refundedOrders += 1;
        restaurantTotals.refunds += amount;
      }
    }

    const adjustments = args.restaurantId
      ? await ctx.db
          .query("inventory_adjustments")
          .withIndex("by_restaurant_and_date", (q) =>
            q.eq("restaurant_id", args.restaurantId!).gte("created_at", from).lte("created_at", to)
          )
          .collect()
      : await ctx.db
          .query("inventory_adjustments")
          .withIndex("by_created_at", (q) => q.gte("created_at", from).lte("created_at", to))
          .collect();

    const expenseAdjustments = adjustments.filter(
      (adjustment) =>
        adjustment.quantity_change < 0 &&
        ["order_deduction", "internal_consumption", "waste", "spoilage"].includes(adjustment.adjustment_type)
    );

    const ingredientIds = [...new Set(expenseAdjustments.map((adjustment) => adjustment.ingredient_id))];
    const ingredientRows = await Promise.all(ingredientIds.map((ingredientId) => ctx.db.get(ingredientId)));
    const ingredientCostMap = new Map<Id<"ingredients">, number>();
    ingredientIds.forEach((ingredientId, index) => {
      ingredientCostMap.set(ingredientId, ingredientRows[index]?.current_cost_per_unit ?? 0);
    });

    for (const adjustment of expenseAdjustments) {
      if (args.restaurantId && adjustment.restaurant_id !== args.restaurantId) continue;
      const costPerUnit = ingredientCostMap.get(adjustment.ingredient_id) ?? 0;
      const expense = Math.round(Math.abs(adjustment.quantity_change) * costPerUnit);
      if (expense <= 0) continue;

      const bucket = ensureBucket(adjustment.created_at);
      const restaurantTotals = ensureRestaurantTotals(adjustment.restaurant_id);

      if (adjustment.adjustment_type === "order_deduction" || adjustment.adjustment_type === "internal_consumption") {
        summary.estimatedCogs += expense;
        bucket.estimatedCogs += expense;
        restaurantTotals.estimatedCogs += expense;
      } else {
        summary.estimatedWaste += expense;
        bucket.estimatedWaste += expense;
        restaurantTotals.estimatedWaste += expense;
      }
    }

    const cashExits = args.restaurantId
      ? await ctx.db
          .query("register_cash_exits")
          .withIndex("by_restaurant_and_created_at", (q) =>
            q.eq("restaurant_id", args.restaurantId!).gte("created_at", from).lte("created_at", to)
          )
          .collect()
      : await ctx.db
          .query("register_cash_exits")
          .withIndex("by_created_at", (q) => q.gte("created_at", from).lte("created_at", to))
          .collect();

    for (const cashExit of cashExits) {
      if (args.restaurantId && cashExit.restaurant_id !== args.restaurantId) continue;
      const expense = cashExit.amount ?? 0;
      if (expense <= 0) continue;

      const bucket = ensureBucket(cashExit.created_at);
      const restaurantTotals = ensureRestaurantTotals(cashExit.restaurant_id);

      summary.cashExpenses += expense;
      bucket.cashExpenses += expense;
      restaurantTotals.cashExpenses += expense;
    }

    // Cash entries (change from the bank, money moved from another till) are not
    // income and do not reduce expenses, so they stay out of this estimate.

    const invoices = args.restaurantId
      ? await (async () => {
          const subscriptions = await ctx.db
            .query("restaurant_subscriptions")
            .withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", args.restaurantId!))
            .collect();

          const rows = await Promise.all(
            subscriptions.map((subscription) =>
              ctx.db
                .query("subscription_invoices")
                .withIndex("by_subscription_and_created", (q) =>
                  q
                    .eq("restaurant_subscription_id", subscription._id)
                    .gte("created_at", from)
                    .lte("created_at", to)
                )
                .collect()
            )
          );
          return rows.flat();
        })()
      : await ctx.db
          .query("subscription_invoices")
          .withIndex("by_created_at", (q) => q.gte("created_at", from).lte("created_at", to))
          .collect();

    const subscriptionIdSet = new Set<Id<"restaurant_subscriptions">>();
    for (const invoice of invoices) {
      subscriptionIdSet.add(invoice.restaurant_subscription_id);
    }

    const subscriptionRows = await Promise.all(
      [...subscriptionIdSet].map((subscriptionId) => ctx.db.get(subscriptionId))
    );
    const subscriptionRestaurantMap = new Map<Id<"restaurant_subscriptions">, Id<"restaurants">>();
    [...subscriptionIdSet].forEach((subscriptionId, index) => {
      const subscription = subscriptionRows[index];
      if (subscription) {
        subscriptionRestaurantMap.set(subscriptionId, subscription.restaurant_id);
      }
    });

    for (const invoice of invoices) {
      if (invoice.status !== "paid") continue;
      const expense = invoice.amount_paid ?? 0;
      if (expense <= 0) continue;

      const restaurantId = subscriptionRestaurantMap.get(invoice.restaurant_subscription_id);
      if (!restaurantId) continue;
      if (args.restaurantId && restaurantId !== args.restaurantId) continue;

      const bucket = ensureBucket(invoice.created_at);
      const restaurantTotals = ensureRestaurantTotals(restaurantId);

      summary.subscriptionExpenses += expense;
      bucket.subscriptionExpenses += expense;
      restaurantTotals.subscriptionExpenses += expense;
    }

    const timeline = [...bucketMap.values()]
      .sort((a, b) => a.bucketStart - b.bucketStart)
      .map((bucket) => ({
        bucketStart: bucket.bucketStart,
        bucketEnd: getNextFinancialBucketStart(bucket.bucketStart, groupBy) - 1,
        label: bucket.label,
        ...finalizeFinancialTotals(bucket),
      }));

    const restaurantBreakdown = [...restaurantTotalsMap.values()]
      .map((restaurantTotals) => ({
        ...restaurantTotals,
        ...finalizeFinancialTotals(restaurantTotals),
      }))
      .sort((a, b) => b.netRevenue - a.netRevenue);

    const finalizedSummary = finalizeFinancialTotals(summary);

    return {
      from,
      to,
      rangeDays,
      groupBy,
      filters: {
        restaurantId: args.restaurantId ?? null,
      },
      summary: {
        ...finalizedSummary,
        restaurantsInScope: args.restaurantId ? 1 : restaurants.length,
        restaurantsWithFinancialActivity: restaurantBreakdown.length,
      },
      timeline,
      restaurantBreakdown,
    };
  },
});

export const listRestaurants = query({
  args: {
    search: v.optional(v.string()),
    status: v.optional(
      v.union(
        v.literal("all"),
        v.literal("active"),
        v.literal("suspended"),
        v.literal("archived")
      )
    ),
    subscriptionStatus: v.optional(
      v.union(
        v.literal("all"),
        v.literal("none"),
        v.literal("active"),
        v.literal("trialing"),
        v.literal("past_due"),
        v.literal("canceled"),
        v.literal("unpaid"),
        v.literal("incomplete"),
        v.literal("incomplete_expired"),
        v.literal("paused")
      )
    ),
    createdFrom: v.optional(v.number()),
    createdTo: v.optional(v.number()),
    limit: v.optional(v.number()),
    cursor: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);

    const rows = await buildRestaurantsDataset(ctx, {
      search: args.search,
      status: args.status,
      subscriptionStatus: args.subscriptionStatus,
      createdFrom: args.createdFrom,
      createdTo: args.createdTo,
    });

    const limit = clampLimit(args.limit);
    const startIndex = matchesCursor(rows as Array<{ _id: string }>, toCursorValue(args.cursor));
    const page = rows.slice(startIndex, startIndex + limit);
    const nextCursor = startIndex + limit < rows.length ? String(page[page.length - 1]?._id) : null;

    return {
      items: page,
      totalCount: rows.length,
      nextCursor,
    };
  },
});

export const listUsers = query({
  args: {
    search: v.optional(v.string()),
    platformRole: v.optional(
      v.union(v.literal("all"), v.literal("platform_admin"), v.literal("member"))
    ),
    membership: v.optional(
      v.union(v.literal("all"), v.literal("with_memberships"), v.literal("without_memberships"))
    ),
    isActive: v.optional(v.union(v.literal("all"), v.literal("active"), v.literal("inactive"))),
    limit: v.optional(v.number()),
    cursor: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);

    const rows = await buildUsersDataset(ctx, {
      search: args.search,
      platformRole: args.platformRole,
      membership: args.membership,
      isActive: args.isActive,
    });

    const limit = clampLimit(args.limit);
    const startIndex = matchesCursor(rows as Array<{ _id: string }>, toCursorValue(args.cursor));
    const page = rows.slice(startIndex, startIndex + limit);
    const nextCursor = startIndex + limit < rows.length ? String(page[page.length - 1]?._id) : null;

    return {
      items: page,
      totalCount: rows.length,
      nextCursor,
    };
  },
});

export const listAdmins = query({
  args: {},
  handler: async (ctx) => {
    await requirePlatformAdmin(ctx);

    const users = await getEffectiveAdminUsers(ctx);

    return users
      .sort((a, b) => b.created_at - a.created_at)
      .map((user) => ({
        _id: user._id,
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        platform_role: (user as any).platform_role ?? "member",
        is_allowlisted_admin: isAllowlistedAdminEmail(user.email),
        is_active: user.is_active,
        created_at: user.created_at,
      }));
  },
});

export const listClientOwnerInvites = query({
  args: {
    search: v.optional(v.string()),
    status: v.optional(
      v.union(
        v.literal("all"),
        v.literal("pending"),
        v.literal("accepted"),
        v.literal("expired"),
        v.literal("cancelled")
      )
    ),
    limit: v.optional(v.number()),
    cursor: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);

    const invites = (await ctx.db.query(CLIENT_OWNER_INVITES_TABLE).collect()) as ClientOwnerInviteRow[];
    const users = (await ctx.db.query("users").collect()) as UserRow[];
    const userMap = new Map(users.map((user) => [user._id, user]));

    const normalizedSearch = normalizeSearch(args.search);

    const rows = invites
      .map((invite) => ({
        ...invite,
        effective_status: effectiveInviteStatus(invite),
      }))
      .filter((invite) => {
        if (args.status && args.status !== "all" && invite.effective_status !== args.status) {
          return false;
        }

        if (!normalizedSearch) return true;

        const invitedByUser = userMap.get(invite.invited_by);
        return [
          invite.email,
          invite.restaurant_name,
          invitedByUser?.email ?? "",
          invitedByUser?.first_name ?? "",
          invitedByUser?.last_name ?? "",
        ]
          .join(" ")
          .toLowerCase()
          .includes(normalizedSearch);
      })
      .sort((a, b) => b.created_at - a.created_at)
      .map((invite) => {
        const invitedByUser = userMap.get(invite.invited_by);
        return {
          _id: invite._id,
          email: invite.email,
          restaurant_name: invite.restaurant_name,
          status: invite.effective_status,
          created_at: invite.created_at,
          expires_at: invite.expires_at,
          accepted_at: invite.accepted_at ?? null,
          created_restaurant_id: invite.created_restaurant_id ?? null,
          invited_by_user: invitedByUser
            ? {
                _id: invitedByUser._id,
                email: invitedByUser.email,
                first_name: invitedByUser.first_name,
                last_name: invitedByUser.last_name,
              }
            : null,
        };
      });

    const limit = clampLimit(args.limit);
    const startIndex = matchesCursor(rows as Array<{ _id: string }>, toCursorValue(args.cursor));
    const page = rows.slice(startIndex, startIndex + limit);
    const nextCursor = startIndex + limit < rows.length ? String(page[page.length - 1]?._id) : null;

    return {
      items: page,
      totalCount: rows.length,
      nextCursor,
    };
  },
});

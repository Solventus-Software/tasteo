/* eslint-disable @typescript-eslint/no-explicit-any */

import { api, internal } from "../_generated/api";
import { ConvexError } from "convex/values";
import { Doc, Id } from "../_generated/dataModel";
import { MutationCtx, QueryCtx } from "../lib/server";
import {
  hasPlatformAdminAccess,
  isAllowlistedAdminEmail,
} from "./platformAdmin";
import { hashInvitationToken, isValidLinkToken, linkTokenInvitationId } from "./invitationTokens";
import Stripe from "stripe";

export const FULL_OWNER_PERMISSIONS = {
  dashboard: true,
  register: true,
  menu: true,
  orders: true,
  tables: true,
  analytics: true,
  staff: true,
  settings: true,
  inventory: true,
} as const;

export const CLIENT_INVITE_EXCHANGE_TTL_MS = 15 * 60 * 1000;
export const CLIENT_OWNER_INVITE_TTL_DAYS = 7;
export const MAX_PAGE_SIZE = 100;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_FINANCIAL_RANGE_DAYS = 366;
export const REVENUE_SUBSCRIPTION_STATUSES = new Set(["active", "trialing"]);

export const PLATFORM_ADMIN_AUDIT_TABLE = "platform_admin_audit_logs" as any;
export const CLIENT_OWNER_INVITES_TABLE = "client_owner_invites" as any;
export const CLIENT_INVITE_EXCHANGE_TABLE = "client_invitation_exchange_tokens" as any;
export const SUPPORT_REQUESTS_TABLE = "restaurant_support_requests" as any;
export const SUPPORT_REQUEST_EVENTS_TABLE = "restaurant_support_request_events" as any;
export const RESTAURANT_NOTIFICATIONS_TABLE = "restaurant_notifications" as any;
export const apiAny = api as any;
export const internalAny = internal as any;

export type DbCtx = QueryCtx | MutationCtx;

export type RestaurantRow = Doc<"restaurants"> & {
  archived_at?: number;
  archived_by?: Id<"users">;
  archive_reason?: string;
};

export type UserRow = Doc<"users"> & {
  platform_role?: "member" | "platform_admin";
  archived_at?: number;
  archived_by?: Id<"users">;
  archive_reason?: string;
};

export type SubscriptionSummary = {
  status: string;
  planName: string | null;
  currentPeriodEnd: string | null;
  stripeSubscriptionId: string;
};

export type ClientOwnerInviteRow = {
  _id: string;
  email: string;
  invited_by: Id<"users">;
  restaurant_name: string;
  notes?: string;
  locale?: string;
  token: string;
  link_seed?: string;
  status: "pending" | "accepted" | "expired" | "cancelled";
  expires_at: number;
  accepted_at?: number;
  accepted_user_id?: Id<"users">;
  created_restaurant_id?: Id<"restaurants">;
  created_at: number;
  updated_at: number;
};

export type ClientInviteExchangeRow = {
  _id: string;
  invite_id: string;
  token_hash: string;
  expires_at: number;
  consumed_at?: number;
  created_at: number;
  updated_at: number;
};

export type FinancialGroupBy = "day" | "week" | "month";

export type FinancialTotals = {
  paidOrders: number;
  refundedOrders: number;
  grossRevenue: number;
  refunds: number;
  estimatedCogs: number;
  estimatedWaste: number;
  cashExpenses: number;
  subscriptionExpenses: number;
};

export type FinancialBucket = FinancialTotals & {
  bucketStart: number;
  label: string;
};

export type RestaurantFinancialTotals = FinancialTotals & {
  restaurantId: Id<"restaurants">;
  restaurantName: string;
  restaurantSlug: string;
  isActive: boolean;
  archivedAt: number | null;
};

export type SupportRequestStatus =
  | "open"
  | "triaged"
  | "planned"
  | "in_progress"
  | "resolved"
  | "closed";

export type SupportRequestPriority = "low" | "normal" | "high" | "urgent";

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function normalizeSearch(value: string | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

export function clampLimit(value: number | undefined): number {
  const raw = value ?? 25;
  return Math.min(Math.max(raw, 1), MAX_PAGE_SIZE);
}

export function toCursorValue(value: string | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed.length ? trimmed : null;
}

export function matchesCursor<T extends { _id: string }>(rows: T[], cursor: string | null): number {
  if (!cursor) return 0;
  const index = rows.findIndex((row) => String(row._id) === cursor);
  return index >= 0 ? index + 1 : 0;
}

export function buildSlug(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function createEmptyFinancialTotals(): FinancialTotals {
  return {
    paidOrders: 0,
    refundedOrders: 0,
    grossRevenue: 0,
    refunds: 0,
    estimatedCogs: 0,
    estimatedWaste: 0,
    cashExpenses: 0,
    subscriptionExpenses: 0,
  };
}

export function getFinancialBucketStart(timestamp: number, groupBy: FinancialGroupBy): number {
  const date = new Date(timestamp);

  if (groupBy === "month") {
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
  }

  if (groupBy === "week") {
    const startOfDay = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    const dayOfWeek = new Date(startOfDay).getUTCDay();
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    return startOfDay + mondayOffset * DAY_MS;
  }

  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function getNextFinancialBucketStart(
  bucketStart: number,
  groupBy: FinancialGroupBy
): number {
  if (groupBy === "month") {
    const date = new Date(bucketStart);
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
  }

  if (groupBy === "week") {
    return bucketStart + 7 * DAY_MS;
  }

  return bucketStart + DAY_MS;
}

export function getFinancialBucketLabel(
  bucketStart: number,
  groupBy: FinancialGroupBy
): string {
  const date = new Date(bucketStart);
  if (groupBy === "month") {
    return date.toISOString().slice(0, 7);
  }
  if (groupBy === "week") {
    const end = new Date(bucketStart + 6 * DAY_MS);
    return `${date.toISOString().slice(0, 10)}..${end.toISOString().slice(0, 10)}`;
  }
  return date.toISOString().slice(0, 10);
}

export function getDefaultFinancialGroupBy(rangeMs: number): FinancialGroupBy {
  const rangeDays = Math.max(1, Math.ceil(rangeMs / DAY_MS));
  if (rangeDays <= 45) return "day";
  if (rangeDays <= 180) return "week";
  return "month";
}

export function finalizeFinancialTotals(totals: FinancialTotals) {
  const netRevenue = totals.grossRevenue - totals.refunds;
  const totalExpenses =
    totals.estimatedCogs +
    totals.estimatedWaste +
    totals.cashExpenses +
    totals.subscriptionExpenses;
  const estimatedProfit = netRevenue - totalExpenses;

  return {
    ...totals,
    netRevenue,
    totalExpenses,
    estimatedProfit,
    profitMarginPercent: netRevenue > 0 ? (estimatedProfit / netRevenue) * 100 : null,
  };
}

export async function generateUniqueRestaurantSlug(ctx: DbCtx, restaurantName: string): Promise<string> {
  const base = buildSlug(restaurantName) || "restaurant";
  let candidate = base;
  let attempt = 0;

  while (attempt < 30) {
    const existing = await ctx.db
      .query("restaurants")
      .withIndex("by_slug", (q) => q.eq("slug", candidate))
      .unique();

    if (!existing) {
      return candidate;
    }

    attempt += 1;
    candidate = `${base}-${Math.random().toString(36).slice(2, 8)}`;
  }

  throw new ConvexError({
    code: "CONFLICT",
    message: "Unable to generate unique restaurant slug",
  });
}

export async function getLatestSubscriptionByRestaurant(
  ctx: DbCtx,
  restaurantIds: Id<"restaurants">[]
): Promise<Map<Id<"restaurants">, SubscriptionSummary>> {
  const summary = new Map<Id<"restaurants">, SubscriptionSummary>();
  if (restaurantIds.length === 0) {
    return summary;
  }

  const subscriptions = await ctx.db.query("restaurant_subscriptions").collect();
  const relevant = subscriptions
    .filter((row) => restaurantIds.includes(row.restaurant_id))
    .sort((a, b) => b.created_at - a.created_at);

  const planIds = [...new Set(relevant.map((row) => row.subscription_plan_id))];
  const planMap = new Map<Id<"subscription_plans">, Doc<"subscription_plans">>();

  for (const planId of planIds) {
    const plan = await ctx.db.get(planId);
    if (plan) {
      planMap.set(planId, plan);
    }
  }

  for (const restaurantId of restaurantIds) {
    const record = relevant.find((row) => row.restaurant_id === restaurantId);
    if (!record) continue;

    const plan = planMap.get(record.subscription_plan_id);

    summary.set(restaurantId, {
      status: record.status,
      planName: plan?.name ?? null,
      currentPeriodEnd: record.current_period_end ?? null,
      stripeSubscriptionId: record.stripe_subscription_id,
    });
  }

  return summary;
}

export async function getRestaurantStaffCounts(
  ctx: DbCtx,
  restaurantIds: Id<"restaurants">[]
): Promise<Map<Id<"restaurants">, { total: number; active: number }>> {
  const counts = new Map<Id<"restaurants">, { total: number; active: number }>();
  if (restaurantIds.length === 0) {
    return counts;
  }

  const records = await ctx.db.query("restaurant_staff").collect();
  for (const row of records) {
    if (!restaurantIds.includes(row.restaurant_id)) continue;
    const current = counts.get(row.restaurant_id) ?? { total: 0, active: 0 };
    current.total += 1;
    if (row.is_active) current.active += 1;
    counts.set(row.restaurant_id, current);
  }

  return counts;
}

export async function getUserMembershipCounts(
  ctx: DbCtx,
  userIds: Id<"users">[]
): Promise<Map<Id<"users">, { total: number; active: number }>> {
  const counts = new Map<Id<"users">, { total: number; active: number }>();
  if (userIds.length === 0) {
    return counts;
  }

  const records = await ctx.db.query("restaurant_staff").collect();
  for (const row of records) {
    if (!userIds.includes(row.user_id)) continue;
    const current = counts.get(row.user_id) ?? { total: 0, active: 0 };
    current.total += 1;
    if (row.is_active) current.active += 1;
    counts.set(row.user_id, current);
  }

  return counts;
}

export async function getOwnersByRestaurant(
  ctx: DbCtx,
  restaurants: RestaurantRow[]
): Promise<Map<Id<"restaurants">, UserRow | null>> {
  const ownerMap = new Map<Id<"restaurants">, UserRow | null>();

  for (const restaurant of restaurants) {
    const owner = (await ctx.db.get(restaurant.owner_id)) as UserRow | null;
    ownerMap.set(restaurant._id, owner);
  }

  return ownerMap;
}

export async function logPlatformAdminAction(
  ctx: MutationCtx,
  args: {
    actorUserId: Id<"users">;
    action: string;
    targetType: string;
    targetId?: string;
    reason?: string;
    before?: unknown;
    after?: unknown;
    metadata?: unknown;
  }
): Promise<void> {
  await ctx.db.insert(PLATFORM_ADMIN_AUDIT_TABLE, {
    actor_user_id: args.actorUserId,
    action: args.action,
    target_type: args.targetType,
    target_id: args.targetId,
    reason: args.reason,
    before: args.before,
    after: args.after,
    metadata: args.metadata,
    created_at: Date.now(),
  } as any);
}

export async function findClientInviteByRawToken(
  ctx: DbCtx,
  rawToken: string
): Promise<ClientOwnerInviteRow | null> {
  const normalized = rawToken.trim();
  if (!normalized) return null;

  const linkedId = linkTokenInvitationId(normalized);
  if (linkedId) {
    const id = ctx.db.normalizeId("client_owner_invites", linkedId);
    const linked = id ? ((await ctx.db.get(id)) as ClientOwnerInviteRow | null) : null;
    const valid = linked && (await isValidLinkToken(normalized, linked._id, linked.link_seed));
    return valid ? linked : null;
  }

  const tokenHash = await hashInvitationToken(normalized);
  return await (ctx.db
    .query(CLIENT_OWNER_INVITES_TABLE)
    .withIndex("by_token", (q: any) => q.eq("token", tokenHash))
    .unique() as Promise<ClientOwnerInviteRow | null>);
}

export async function findClientInviteExchangeByToken(
  ctx: DbCtx,
  exchangeToken: string
): Promise<ClientInviteExchangeRow | null> {
  const normalized = exchangeToken.trim();
  if (!normalized) return null;

  const tokenHash = await hashInvitationToken(normalized);
  return (await ctx.db
    .query(CLIENT_INVITE_EXCHANGE_TABLE)
    .withIndex("by_token_hash", (q: any) => q.eq("token_hash", tokenHash))
    .unique()) as ClientInviteExchangeRow | null;
}

export function effectiveInviteStatus(invite: ClientOwnerInviteRow): ClientOwnerInviteRow["status"] {
  if (invite.status === "pending" && invite.expires_at < Date.now()) {
    return "expired";
  }
  return invite.status;
}

export async function formatClientInvitePublicView(
  ctx: DbCtx,
  invite: ClientOwnerInviteRow
): Promise<{
  _id: string;
  email?: string;
  restaurant_name?: string;
  status: "pending" | "accepted" | "expired" | "cancelled";
  expires_at?: number;
}> {
  const status = effectiveInviteStatus(invite);
  if (status === "expired" || status === "cancelled") {
    return {
      _id: invite._id,
      status,
    };
  }

  return {
    _id: invite._id,
    email: invite.email,
    restaurant_name: invite.restaurant_name,
    status,
    expires_at: invite.expires_at,
  };
}

export async function getEffectiveAdminUsers(ctx: DbCtx): Promise<UserRow[]> {
  const users = (await ctx.db.query("users").collect()) as UserRow[];
  return users.filter((user) => hasPlatformAdminAccess(user));
}

export async function getStripeClient(): Promise<Stripe> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new ConvexError({
      code: "CONFIGURATION_ERROR",
      message: "Stripe secret key not configured",
    });
  }

  return new Stripe(key, {
    apiVersion: "2025-08-27.basil" as Stripe.LatestApiVersion,
  });
}

export const SUPPORT_STATUS_TRANSITIONS: Record<SupportRequestStatus, SupportRequestStatus[]> = {
  open: ["triaged", "closed"],
  triaged: ["planned", "in_progress", "closed"],
  planned: ["in_progress", "closed"],
  in_progress: ["resolved", "closed"],
  resolved: ["closed", "in_progress"],
  closed: ["triaged"],
};

export function assertSupportStatusTransition(
  currentStatus: SupportRequestStatus,
  nextStatus: SupportRequestStatus
) {
  if (currentStatus === nextStatus) return;
  const allowed = SUPPORT_STATUS_TRANSITIONS[currentStatus] ?? [];
  if (!allowed.includes(nextStatus)) {
    throw new ConvexError({
      code: "INVALID_STATUS_TRANSITION",
      message: `Cannot move support request from ${currentStatus} to ${nextStatus}`,
    });
  }
}

export async function createSupportNotification(
  ctx: MutationCtx,
  input: {
    restaurantId: Id<"restaurants">;
    title: string;
    message: string;
    actionUrl?: string;
  }
) {
  await ctx.db.insert(RESTAURANT_NOTIFICATIONS_TABLE, {
    restaurant_id: input.restaurantId,
    title: input.title,
    message: input.message,
    notification_type: "info",
    priority: "medium",
    is_read: false,
    action_url: input.actionUrl,
    action_text: input.actionUrl ? "Open support request" : undefined,
    created_at: Date.now(),
    updated_at: Date.now(),
  } as any);
}

export async function getSupportRequestOrThrow(
  ctx: MutationCtx | QueryCtx,
  requestId: Id<"restaurant_support_requests">
): Promise<any> {
  const request = (await ctx.db.get(requestId as any)) as any;
  if (!request) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Support request not found",
    });
  }
  return request;
}

export async function buildRestaurantsDataset(
  ctx: DbCtx,
  args: {
    search?: string;
    status?: "all" | "active" | "suspended" | "archived";
    subscriptionStatus?:
      | "all"
      | "none"
      | "active"
      | "trialing"
      | "past_due"
      | "canceled"
      | "unpaid"
      | "incomplete"
      | "incomplete_expired"
      | "paused";
    createdFrom?: number;
    createdTo?: number;
  }
) {
  const restaurants = (await ctx.db.query("restaurants").collect()) as RestaurantRow[];
  const ownerMap = await getOwnersByRestaurant(ctx, restaurants);
  const subscriptionMap = await getLatestSubscriptionByRestaurant(
    ctx,
    restaurants.map((row) => row._id)
  );
  const staffCounts = await getRestaurantStaffCounts(
    ctx,
    restaurants.map((row) => row._id)
  );

  const normalizedSearch = normalizeSearch(args.search);

  const filtered = restaurants
    .filter((restaurant) => {
      const owner = ownerMap.get(restaurant._id);
      const archived = Boolean((restaurant as any).archived_at);

      if (args.status && args.status !== "all") {
        if (args.status === "archived" && !archived) return false;
        if (args.status === "active" && (!restaurant.is_active || archived)) return false;
        if (args.status === "suspended" && (restaurant.is_active || archived)) return false;
      }

      if (args.createdFrom !== undefined && restaurant.created_at < args.createdFrom) {
        return false;
      }
      if (args.createdTo !== undefined && restaurant.created_at > args.createdTo) {
        return false;
      }

      if (args.subscriptionStatus && args.subscriptionStatus !== "all") {
        const subscription = subscriptionMap.get(restaurant._id);
        if (args.subscriptionStatus === "none") {
          if (subscription) return false;
        } else if (!subscription || subscription.status !== args.subscriptionStatus) {
          return false;
        }
      }

      if (!normalizedSearch) return true;

      return [
        restaurant.name,
        restaurant.slug,
        restaurant.email ?? "",
        owner?.email ?? "",
        owner?.first_name ?? "",
        owner?.last_name ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalizedSearch);
    })
    .sort((a, b) => b.created_at - a.created_at)
    .map((restaurant) => {
      const owner = ownerMap.get(restaurant._id);
      const subscription = subscriptionMap.get(restaurant._id) ?? null;
      const count = staffCounts.get(restaurant._id) ?? { total: 0, active: 0 };

      return {
        _id: restaurant._id,
        name: restaurant.name,
        slug: restaurant.slug,
        email: restaurant.email ?? null,
        is_active: restaurant.is_active,
        archived_at: (restaurant as any).archived_at ?? null,
        archive_reason: (restaurant as any).archive_reason ?? null,
        created_at: restaurant.created_at,
        updated_at: restaurant.updated_at,
        owner: owner
          ? {
              _id: owner._id,
              email: owner.email,
              first_name: owner.first_name,
              last_name: owner.last_name,
              is_active: owner.is_active,
            }
          : null,
        subscription,
        staff: {
          total: count.total,
          active: count.active,
        },
      };
    });

  return filtered;
}

export async function buildUsersDataset(
  ctx: DbCtx,
  args: {
    search?: string;
    platformRole?: "all" | "platform_admin" | "member";
    membership?: "all" | "with_memberships" | "without_memberships";
    isActive?: "all" | "active" | "inactive";
  }
) {
  const users = (await ctx.db.query("users").collect()) as UserRow[];
  const membershipCounts = await getUserMembershipCounts(
    ctx,
    users.map((row) => row._id)
  );

  const ownedRestaurants = await ctx.db.query("restaurants").collect();
  const ownedMap = new Map<Id<"users">, number>();
  for (const restaurant of ownedRestaurants) {
    ownedMap.set(restaurant.owner_id, (ownedMap.get(restaurant.owner_id) ?? 0) + 1);
  }

  const normalizedSearch = normalizeSearch(args.search);

  return users
    .filter((user) => {
      const memberships = membershipCounts.get(user._id) ?? { total: 0, active: 0 };
      const effectiveAdmin = hasPlatformAdminAccess(user);

      if (args.platformRole && args.platformRole !== "all") {
        if (args.platformRole === "platform_admin" && !effectiveAdmin) return false;
        if (args.platformRole === "member" && effectiveAdmin) return false;
      }

      if (args.membership && args.membership !== "all") {
        if (args.membership === "with_memberships" && memberships.total === 0) return false;
        if (args.membership === "without_memberships" && memberships.total > 0) return false;
      }

      if (args.isActive && args.isActive !== "all") {
        if (args.isActive === "active" && !user.is_active) return false;
        if (args.isActive === "inactive" && user.is_active) return false;
      }

      if (!normalizedSearch) return true;

      return [user.email, user.first_name, user.last_name]
        .join(" ")
        .toLowerCase()
        .includes(normalizedSearch);
    })
    .sort((a, b) => b.created_at - a.created_at)
    .map((user) => {
      const memberships = membershipCounts.get(user._id) ?? { total: 0, active: 0 };
      const platformRole = (user as any).platform_role ?? "member";

      return {
        _id: user._id,
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        phone: user.phone ?? null,
        is_active: user.is_active,
        platform_role: platformRole,
        is_effective_platform_admin: hasPlatformAdminAccess(user),
        is_allowlisted_admin: isAllowlistedAdminEmail(user.email),
        memberships,
        owned_restaurants_count: ownedMap.get(user._id) ?? 0,
        created_at: user.created_at,
        updated_at: user.updated_at,
      };
    });
}

import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { tenancy } from "../../convex/lib/domain";
import { createConvexTest, expectConvexError, seedItem, seedRestaurant, seedTable, type Harness } from "./harness";
import { seedStaffMember } from "./helpers/register";
import { asUser, createTableOrder, getDoc, openStaffSession } from "./helpers/sessions";

/**
 * Step 8 contract (docs/domain/DOMAIN_SPEC.md 5.7, 5.8, 6.7): Clerk replay
 * guard, users anonymized not deleted, invitation emails as an async policy,
 * membership changes as facts, subscription access enforced in Convex,
 * suspension that closes open work and restores only what it turned off,
 * persisted invitation expiry and a bounded retention sweep.
 */

const PERMISSIONS = {
  dashboard: true,
  register: true,
  menu: true,
  orders: true,
  tables: true,
  analytics: true,
  staff: false,
  settings: false,
};

async function facts(t: Harness, aggregateType: string, aggregateId: string, fact?: string) {
  const rows = await t.run(async (ctx) =>
    ctx.db
      .query("domain_events")
      .withIndex("by_aggregate", (q) => q.eq("aggregate_type", aggregateType).eq("aggregate_id", aggregateId))
      .collect()
  );
  return fact ? rows.filter((r) => r.fact === fact) : rows;
}

/**
 * Run everything the scheduler holds, including what those runs schedule.
 * convex-test drives the scheduler with timers, so the test must have enabled
 * fake timers before the mutation that schedules.
 */
async function drainScheduler(t: Harness, rounds = 3) {
  for (let i = 0; i < rounds; i++) {
    vi.runOnlyPendingTimers();
    await t.finishInProgressScheduledFunctions();
  }
}

async function seedSubscription(t: Harness, restaurantId: Id<"restaurants">, status: string) {
  const now = Date.now();
  return t.run(async (ctx) => {
    const planId = await ctx.db.insert("subscription_plans", {
      name: "Pro",
      stripe_price_id: `price_${now}`,
      stripe_product_id: "prod_pro_demo",
      unit_amount: 6900,
      currency: "EUR",
      interval: "month",
      sort_order: 0,
      is_active: true,
      created_at: now,
      updated_at: now,
    } as never);
    return ctx.db.insert("restaurant_subscriptions", {
      restaurant_id: restaurantId,
      subscription_plan_id: planId,
      stripe_subscription_id: `sub_${now}`,
      stripe_customer_id: "cus_test",
      status,
      created_at: now,
      updated_at: now,
    } as never);
  });
}

describe("Clerk webhook", () => {
  it("dedupes deliveries by Svix id through processed_webhook_events", async () => {
    const t = createConvexTest();
    const first = await t.mutation(internal.stripeWebhook.registerWebhookEvent, {
      provider: "clerk",
      eventId: "msg_abc",
      eventType: "user.created",
      eventCreatedAt: Date.now(),
    });
    expect(first.alreadyProcessed).toBe(false);
    await t.mutation(internal.stripeWebhook.finalizeWebhookEvent, { provider: "clerk", eventId: "msg_abc", status: "processed" });
    const second = await t.mutation(internal.stripeWebhook.registerWebhookEvent, {
      provider: "clerk",
      eventId: "msg_abc",
      eventType: "user.created",
      eventCreatedAt: Date.now(),
    });
    expect(second).toMatchObject({ alreadyProcessed: true, deliveryCount: 2 });
  });

  it("user.deleted anonymizes the row, deactivates memberships and emits UserDeleted", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);

    const result = await t.mutation(internal.clerkWebhook.deleteUser, { clerkId: owner.clerkId });
    expect(result.success).toBe(true);

    const user = await getDoc(t, owner.userId);
    expect(user.is_active).toBe(false);
    expect(user.email).toBe(`deleted+${owner.userId}@anonymized.invalid`);
    expect(user.first_name).toBe("Deleted");
    expect(user.clerk_id).toBe(`deleted:${owner.clerkId}`);

    const memberships = await t.run(async (ctx) =>
      ctx.db.query("restaurant_staff").withIndex("by_user_id", (q) => q.eq("user_id", owner.userId)).collect()
    );
    expect(memberships.every((m) => !m.is_active)).toBe(true);
    expect(await facts(t, "user", owner.userId, "UserDeleted")).toHaveLength(1);

    // The old identity no longer resolves to a user.
    await expectConvexError(
      asUser(t, owner).mutation(api.tables.updateStatus, { id: tableId, status: "reserved" }),
      "USER_NOT_FOUND"
    );

    // Idempotent.
    const again = await t.mutation(internal.clerkWebhook.deleteUser, { clerkId: owner.clerkId });
    expect(again.success).toBe(true);
  });
});

describe("StaffInvited", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("returns no raw token; the policy mints it and the email action reports a missing key as a dead failure", async () => {
    vi.useFakeTimers();
    vi.stubEnv("EMAIL_PROVIDER", "resend");
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const asOwner = asUser(t, owner);
    // Staff limits come from the plan; the "none" tier allows no staff.
    await seedSubscription(t, restaurantId, "active");

    const invitation = await asOwner.mutation(api.staff.createInvitation, {
      restaurantId,
      email: "New.Person@Example.com",
      role: "employee",
      permissions: PERMISSIONS,
    });
    expect(invitation.email).toBe("new.person@example.com");
    expect("token" in invitation).toBe(false);

    const [invited] = await facts(t, "invitation", invitation._id, "StaffInvited");
    expect(invited.payload).toEqual({ email: "new.person@example.com", role: "employee" });
    const placeholderHash = (await getDoc(t, invitation._id)).token;

    await drainScheduler(t);

    // The policy replaced the placeholder hash with the real token's hash.
    const afterPolicy = await getDoc(t, invitation._id);
    expect(afterPolicy.token).not.toBe(placeholderHash);
    expect(afterPolicy.status).toBe("pending");

    // Resend was chosen but has no key: the action reports a fatal, visible failure.
    const failures = await t.run(async (ctx) => ctx.db.query("policy_failures").collect());
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatchObject({ policy: "tenancy.send-invitation-email", status: "dead", fact: "StaffInvited" });
    expect(failures[0].last_error).toContain("RESEND_API_KEY");

    // Resend goes through the same policy.
    const resent = await asOwner.mutation(api.staff.resendInvitation, { restaurantId, invitationId: invitation._id });
    expect("token" in resent).toBe(false);
    expect(await facts(t, "invitation", invitation._id, "StaffInvitationResent")).toHaveLength(1);
  });
});

describe("memberships", () => {
  it("deactivation is a fact with an activity log, and the member is refused on the next call", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const employee = await seedStaffMember(t, restaurantId);
    const staffId = (
      await t.run(async (ctx) =>
        ctx.db
          .query("restaurant_staff")
          .withIndex("by_user_and_restaurant", (q) => q.eq("user_id", employee.userId).eq("restaurant_id", restaurantId))
          .unique()
      )
    )!._id;

    await asUser(t, employee).mutation(api.tables.updateStatus, { id: tableId, status: "reserved" });

    await asUser(t, owner).mutation(api.staff.updateStaffMember, { restaurantId, staffId, is_active: false, role: "manager" });

    const membershipFacts = await facts(t, "membership", staffId);
    expect(membershipFacts.map((f) => f.fact).sort()).toEqual(["StaffDeactivated", "StaffPermissionsChanged"]);
    const logs = await t.run(async (ctx) =>
      ctx.db.query("activity_logs").withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId)).collect()
    );
    expect(logs.map((l) => l.action).sort()).toEqual(["staff_deactivated", "staff_permissions_changed"]);

    await expectConvexError(
      asUser(t, employee).mutation(api.tables.updateStatus, { id: tableId, status: "available" }),
      "FORBIDDEN"
    );

    await asUser(t, owner).mutation(api.staff.removeStaffMember, { restaurantId, staffId });
    expect(await facts(t, "membership", staffId, "StaffRemoved")).toHaveLength(1);
  });
});

describe("subscription access (5.7)", () => {
  it("blocks writes and keeps reads when the subscription lapses; past_due gets a grace period", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const asOwner = asUser(t, owner);
    const subscriptionId = await seedSubscription(t, restaurantId, "canceled");

    const state = await t.run(async (ctx) => tenancy.applySubscriptionAccess(ctx, restaurantId));
    expect(state).toBe("blocked");
    expect(await facts(t, "restaurant", restaurantId, "SubscriptionStatusChanged")).toHaveLength(1);

    await expectConvexError(asOwner.mutation(api.tables.updateStatus, { id: tableId, status: "reserved" }), "SUBSCRIPTION_REQUIRED");
    // Reads still work so the settings and billing screens render.
    const members = await asOwner.query(api.staff.getStaffMembers, { restaurantId });
    expect(Array.isArray(members)).toBe(true);

    // past_due: allowed for the grace period.
    await t.run(async (ctx) => ctx.db.patch(subscriptionId, { status: "past_due" } as never));
    expect(await t.run(async (ctx) => tenancy.applySubscriptionAccess(ctx, restaurantId))).toBe("grace");
    await asOwner.mutation(api.tables.updateStatus, { id: tableId, status: "reserved" });
    const restaurant = await getDoc(t, restaurantId);
    expect(restaurant.access_grace_until).toBeGreaterThan(Date.now() + 6 * 24 * 60 * 60 * 1000);

    // Grace over: blocked without any new webhook.
    await t.run(async (ctx) => ctx.db.patch(restaurantId, { access_grace_until: Date.now() - 1 } as never));
    await expectConvexError(asOwner.mutation(api.tables.updateStatus, { id: tableId, status: "available" }), "SUBSCRIPTION_REQUIRED");

    // Paid again.
    await t.run(async (ctx) => ctx.db.patch(subscriptionId, { status: "active" } as never));
    expect(await t.run(async (ctx) => tenancy.applySubscriptionAccess(ctx, restaurantId))).toBe("allowed");
    await asOwner.mutation(api.tables.updateStatus, { id: tableId, status: "available" });
  });

  it("a restaurant that never subscribed is not blocked server-side", async () => {
    const t = createConvexTest();
    const { restaurantId } = await seedRestaurant(t);
    expect(await t.run(async (ctx) => tenancy.applySubscriptionAccess(ctx, restaurantId))).toBeNull();
    expect((await getDoc(t, restaurantId)).access_state).toBeUndefined();
  });
});

describe("suspension (5.8, D11)", () => {
  it("leaves a table with served, unpaid food open instead of refusing or cancelling it", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const asOwner = asUser(t, owner);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1200 });
    const served = await seedTable(t, restaurantId);
    const quiet = await seedTable(t, restaurantId);
    const servedSession = await openStaffSession(asOwner, served.tableId);
    const quietSession = await openStaffSession(asOwner, quiet.tableId);
    const { _id: orderId } = await createTableOrder(asOwner, {
      restaurantId,
      tableId: served.tableId,
      sessionId: servedSession,
      lines: [{ itemId, quantity: 1 }],
    });
    await asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    await asOwner.mutation(api.orders.update, { id: orderId, status: "ready" });

    const outcome = await t.run(async (ctx) =>
      tenancy.suspendRestaurant(ctx, { restaurantId, reason: "abuse", actor: { kind: "user", userId: owner.userId } })
    );
    expect(outcome).toMatchObject({ sessionsClosed: 1, sessionsLeftOpen: 1 });
    expect((await getDoc(t, quietSession)).status).toBe("closed");
    expect((await getDoc(t, servedSession)).status).toBe("active");
    const order = await getDoc(t, orderId);
    expect(order.status).not.toBe("cancelled"); // served food is never cancelled
    expect(order.payment_status).toBe("pending");
    expect((await getDoc(t, restaurantId)).is_active).toBe(false);
  });

  it("closes open sessions, deactivates active memberships, and reactivation restores only those", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const asOwner = asUser(t, owner);
    const active = await seedStaffMember(t, restaurantId);
    const alreadyInactive = await seedStaffMember(t, restaurantId);
    const staffOf = async (userId: Id<"users">) =>
      (await t.run(async (ctx) =>
        ctx.db
          .query("restaurant_staff")
          .withIndex("by_user_and_restaurant", (q) => q.eq("user_id", userId).eq("restaurant_id", restaurantId))
          .unique()
      ))!;
    const inactiveStaffId = (await staffOf(alreadyInactive.userId))._id;
    await t.run(async (ctx) => ctx.db.patch(inactiveStaffId, { is_active: false } as never));
    const sessionId = await openStaffSession(asOwner, tableId);

    const outcome = await t.run(async (ctx) =>
      tenancy.suspendRestaurant(ctx, { restaurantId, reason: "unpaid invoices", actor: { kind: "user", userId: owner.userId } })
    );
    expect(outcome).toEqual({ sessionsClosed: 1, sessionsLeftOpen: 0, shiftClosed: true, membershipsDeactivated: 2 });

    const session = await getDoc(t, sessionId);
    expect(session.status).toBe("closed");
    expect(session.close_reason).toBe("suspended");
    expect((await getDoc(t, tableId)).status).toBe("available");

    const restaurant = await getDoc(t, restaurantId);
    expect(restaurant.is_active).toBe(false);
    expect(restaurant.suspended_membership_ids).toHaveLength(2);
    expect((await staffOf(active.userId)).is_active).toBe(false);
    expect((await staffOf(owner.userId)).is_active).toBe(false);

    await expectConvexError(asOwner.mutation(api.tables.updateStatus, { id: tableId, status: "reserved" }), "FORBIDDEN");

    const restored = await t.run(async (ctx) =>
      tenancy.reactivateRestaurant(ctx, { restaurantId, actor: { kind: "user", userId: owner.userId } })
    );
    expect(restored).toEqual({ membershipsRestored: 2 });
    expect((await staffOf(active.userId)).is_active).toBe(true);
    expect((await staffOf(owner.userId)).is_active).toBe(true);
    // Deactivated before the suspension: stays off.
    expect((await staffOf(alreadyInactive.userId)).is_active).toBe(false);
    const after = await getDoc(t, restaurantId);
    expect(after.is_active).toBe(true);
    expect(after.suspended_membership_ids).toBeUndefined();

    const restaurantFacts = await facts(t, "restaurant", restaurantId);
    expect(restaurantFacts.map((f) => f.fact)).toEqual(["RestaurantSuspended", "RestaurantReactivated"]);
  });
});

describe("crons", () => {
  it("expires pending invitations past their date and leaves the rest", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const now = Date.now();
    const insert = (email: string, expiresAt: number, status = "pending") =>
      t.run(async (ctx) =>
        ctx.db.insert("staff_invitations", {
          restaurant_id: restaurantId,
          invited_by: owner.userId,
          email,
          role: "employee",
          permissions: PERMISSIONS,
          token: `hash-${email}`,
          status,
          expires_at: expiresAt,
          created_at: now,
          updated_at: now,
        } as never)
      );
    const stale = await insert("stale@x.test", now - 1000);
    const fresh = await insert("fresh@x.test", now + 100_000);
    const accepted = await insert("done@x.test", now - 1000, "accepted");

    const result = await t.mutation(internal.staff.expirePendingInvitationsInternal, {});
    expect(result).toEqual({ expired: 1, more: false });
    expect((await getDoc(t, stale)).status).toBe("expired");
    expect((await getDoc(t, fresh)).status).toBe("pending");
    expect((await getDoc(t, accepted)).status).toBe("accepted");
    expect(await facts(t, "invitation", stale, "InvitationExpired")).toHaveLength(1);
  });

  it("the retention sweep deletes only rows past their retention", async () => {
    const t = createConvexTest();
    const { restaurantId } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const ids = await t.run(async (ctx) => ({
      oldEvent: await ctx.db.insert("security_events", { event_type: "rate_limit", created_at: now - 100 * day }),
      newEvent: await ctx.db.insert("security_events", { event_type: "rate_limit", created_at: now - 10 * day }),
      oldDevice: await ctx.db.insert("device_sessions", {
        table_id: tableId,
        started_at: now - 30 * day,
        expires_at: now - 20 * day,
        last_activity_at: now - 30 * day,
        created_at: now - 30 * day,
        updated_at: now - 30 * day,
      }),
      liveDevice: await ctx.db.insert("device_sessions", {
        table_id: tableId,
        started_at: now,
        expires_at: now + day,
        last_activity_at: now,
        created_at: now,
        updated_at: now,
      }),
    }));

    const result = await t.mutation(internal.retention.runRetentionSweepInternal, {});
    expect(result.more).toBe(false);
    expect(result.deleted).toMatchObject({ security_events: 1, device_sessions: 1 });
    const remaining = await t.run(async (ctx) => ({
      oldEvent: await ctx.db.get(ids.oldEvent),
      newEvent: await ctx.db.get(ids.newEvent),
      oldDevice: await ctx.db.get(ids.oldDevice),
      liveDevice: await ctx.db.get(ids.liveDevice),
    }));
    expect(remaining.oldEvent).toBeNull();
    expect(remaining.oldDevice).toBeNull();
    expect(remaining.newEvent).not.toBeNull();
    expect(remaining.liveDevice).not.toBeNull();
  });
});

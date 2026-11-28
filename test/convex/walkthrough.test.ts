import Stripe from "stripe";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { createGuestToken } from "../../convex/lib/guestTokens";
import { orderRevenue } from "../../convex/lib/orderRevenue";
import { hashInvitationToken } from "../../convex/lib/invitationTokens";
import { createConvexTest, expectConvexError, seedItem, seedRestaurant, seedTable, seedUser } from "./harness";
import { asUser, createTableOrder, getDoc, openStaffSession } from "./helpers/sessions";

/** Regressions found by walking every screen of the app by hand. */

const NO_PERMISSIONS = {
  dashboard: false,
  register: false,
  orders: false,
  menu: false,
  tables: false,
  analytics: false,
  staff: false,
  settings: false,
  inventory: false,
};

const seedProPlan = (t: ReturnType<typeof createConvexTest>) =>
  t.run((ctx) =>
    ctx.db.insert("subscription_plans", {
      name: "Pro",
      stripe_price_id: "price_1",
      stripe_product_id: "prod_1",
      unit_amount: 1000,
      currency: "EUR",
      interval: "month",
      features: [],
      is_active: true,
      sort_order: 1,
      created_at: 0,
      updated_at: 0,
    } as never)
  );

async function setup() {
  const t = createConvexTest();
  const { restaurantId, owner } = await seedRestaurant(t);
  const asOwner = asUser(t, owner);
  const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
  const { tableId } = await seedTable(t, restaurantId);
  const sessionId = await openStaffSession(asOwner, tableId);
  const guestToken = await createGuestToken({
    session_id: "device",
    restaurant_id: restaurantId,
    table_id: tableId,
    table_session_id: sessionId,
  });
  const guestOrder = (idempotencyKey = "k1") =>
    t.mutation(api.guestOrders.createPendingOrder, {
      restaurantId,
      guestToken,
      idempotencyKey,
      cartData: { items: [{ type: "item", menu_item_id: itemId, quantity: 1 }], total: 1000 },
    }) as Promise<{ orderId: Id<"orders"> }>;
  const notifications = () =>
    t.run((ctx) =>
      ctx.db.query("restaurant_notifications").withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId)).collect()
    );
  return { t, restaurantId, owner, asOwner, itemId, tableId, sessionId, guestToken, guestOrder, notifications };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("guest ordering", () => {
  it("is refused when the restaurant does not take orders", async () => {
    const { t, restaurantId, guestOrder } = await setup();
    await t.run((ctx) => ctx.db.patch(restaurantId, { can_order: false }));
    await expectConvexError(guestOrder(), "ORDERING_DISABLED");
  });

  it("goes to the table the party was moved to", async () => {
    const { t, restaurantId, asOwner, sessionId, guestOrder } = await setup();
    const { tableId: newTable } = await seedTable(t, restaurantId);
    await asOwner.mutation(api.sessions.moveSessionToTable, { sessionId, targetTableId: newTable });
    const { orderId } = await guestOrder();
    expect((await getDoc(t, orderId)).table_id).toBe(newTable);
  });

  it("repeating the same cart returns the same order, unless it was cancelled", async () => {
    const { t, guestOrder, guestToken } = await setup();
    const first = await guestOrder();
    expect((await guestOrder()).orderId).toBe(first.orderId);

    // Never placed (still at the card form): the guest may drop it at any time.
    await t.run((ctx) => ctx.db.patch(first.orderId, { created_at: Date.now() - 60 * 60 * 1000 }));
    await t.mutation(api.guestOrders.cancelOrder, { orderId: first.orderId, guestToken });
    expect((await guestOrder()).orderId).not.toBe(first.orderId);
  });

  it("notifies the staff once the guest chose how to pay, and only once", async () => {
    const { t, restaurantId, guestOrder, guestToken, notifications } = await setup();
    await t.run((ctx) => ctx.db.patch(restaurantId, { can_pay_table: true }));
    const { orderId } = await guestOrder();
    expect(await notifications()).toHaveLength(0);
    for (let i = 0; i < 2; i++) {
      await t.mutation(api.guestOrders.updateOrderPaymentMethod, { orderId, guestToken, paymentMethod: "cash" });
    }
    expect(await notifications()).toMatchObject([{ notification_type: "order", action_url: `/dashboard/orders/${orderId}` }]);
  });

  it("offers cards only when they are on and Stripe can charge", async () => {
    const { t, restaurantId } = await setup();
    const slug = (await getDoc(t, restaurantId)).slug;
    const canPayCard = async (patch: Record<string, unknown>) => {
      await t.run((ctx) => ctx.db.patch(restaurantId, patch));
      return (await t.query(api.public.getRestaurant, { slug })).can_pay_card;
    };
    expect(await canPayCard({ can_pay_card: true })).toBe(false);
    expect(await canPayCard({ stripe_connect_account_id: "acct_1", stripe_connect_charges_enabled: true })).toBe(true);
    expect(await canPayCard({ stripe_connect_charges_enabled: false })).toBe(false);
    await t.mutation(internal.stripeConnect.handleAccountUpdated, {
      accountId: "acct_1",
      chargesEnabled: true,
      payoutsEnabled: true,
      detailsSubmitted: true,
      requirementsCurrentlyDue: [],
      requirementsEventuallyDue: [],
    });
    expect(await canPayCard({})).toBe(true);
    expect(await canPayCard({ can_pay_card: false })).toBe(false);
  });
});

describe("Stripe events", () => {
  it("the return page and the webhook store one subscription, in either order", async () => {
    const { t, restaurantId } = await setup();
    const planId = await seedProPlan(t);
    const report = (status: string) =>
      t.mutation(internal.stripeWebhook.handleSubscriptionCreated, {
        subscriptionId: "sub_1",
        customerId: "cus_1",
        status,
        metadata: { restaurant_id: restaurantId, plan_id: planId },
        items: [],
      });
    expect(await report("trialing")).toEqual({ success: true });
    expect(await report("active")).toEqual({ success: true });
    const rows = await t.run((ctx) => ctx.db.query("restaurant_subscriptions").collect());
    expect(rows.filter((row) => row.stripe_subscription_id === "sub_1")).toMatchObject([{ status: "active" }]);
  });

  it("a signed webhook is accepted once and a forged one is refused", async () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
    // What the Convex runtime does: Web Crypto has no synchronous verification.
    const sync = vi.spyOn(Stripe.webhooks, "constructEvent").mockImplementation(() => {
      throw new Error("SubtleCryptoProvider cannot be used in a synchronous context.");
    });
    const { t } = await setup();
    const payload = JSON.stringify({ id: "evt_1", object: "event", type: "customer.created", created: 1, data: { object: {} } });
    const signature = await Stripe.webhooks.generateTestHeaderStringAsync({ payload, secret: "whsec_test" });
    const post = (header: string) =>
      t.fetch("/stripe/webhook", { method: "POST", body: payload, headers: { "stripe-signature": header } });
    expect((await post(signature)).status).toBe(200);
    expect(await (await post(signature)).json()).toMatchObject({ deduped: true });
    expect((await post("t=1,v1=deadbeef")).status).toBe(400);
    expect(sync).not.toHaveBeenCalled();
  });

  it("accepts events signed with the connected-accounts secret too", async () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_platform");
    vi.stubEnv("STRIPE_CONNECT_WEBHOOK_SECRET", "whsec_connect");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
    const { t } = await setup();
    const payload = JSON.stringify({ id: "evt_c", object: "event", type: "customer.created", created: 1, data: { object: {} } });
    const signature = await Stripe.webhooks.generateTestHeaderStringAsync({ payload, secret: "whsec_connect" });
    const response = await t.fetch("/stripe/webhook", { method: "POST", body: payload, headers: { "stripe-signature": signature } });
    expect(response.status).toBe(200);
  });

  it("an invoice that arrives before its subscription is retried, not lost", async () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
    const { t, restaurantId } = await setup();
    const invoiceEvent = (id: string, created: number) =>
      JSON.stringify({
        id,
        object: "event",
        type: "invoice.paid",
        created,
        data: {
          object: {
            id: `in_${id}`,
            customer: "cus_order",
            amount_due: 2900,
            amount_paid: 2900,
            currency: "eur",
            parent: { type: "subscription_details", subscription_details: { subscription: "sub_order" } },
            lines: { data: [] },
          },
        },
      });
    const deliver = async (payload: string) =>
      t.fetch("/stripe/webhook", {
        method: "POST",
        body: payload,
        headers: { "stripe-signature": await Stripe.webhooks.generateTestHeaderStringAsync({ payload, secret: "whsec_test" }) },
      });
    const record = (eventId: string) =>
      t.run((ctx) =>
        ctx.db.query("processed_webhook_events").withIndex("by_provider_and_event_id", (q) => q.eq("provider", "stripe").eq("event_id", eventId)).unique()
      );

    const fresh = invoiceEvent("evt_early", Math.floor(Date.now() / 1000));
    expect((await deliver(fresh)).status).toBe(500);
    expect((await record("evt_early"))?.status).toBe("failed");

    await t.mutation(internal.stripeWebhook.handleSubscriptionCreated, {
      subscriptionId: "sub_order",
      customerId: "cus_order",
      status: "active",
      metadata: { restaurant_id: restaurantId, plan_id: await seedProPlan(t) },
      items: [],
    });
    expect((await deliver(fresh)).status).toBe(200);
    expect((await record("evt_early"))?.status).toBe("processed");
    const invoices = await t.run((ctx) => ctx.db.query("subscription_invoices").collect());
    expect(invoices.map((invoice) => invoice.stripe_invoice_id)).toContain("in_evt_early");

    // Long after, a subscription that never arrives is recorded as ignored.
    const stale = JSON.parse(invoiceEvent("evt_stale", Math.floor(Date.now() / 1000) - 2 * 60 * 60));
    stale.data.object.parent.subscription_details.subscription = "sub_elsewhere";
    stale.data.object.customer = "cus_elsewhere";
    expect((await deliver(JSON.stringify(stale))).status).toBe(200);
    expect(await record("evt_stale")).toMatchObject({ status: "ignored", last_error: expect.stringContaining("never arrived") });
  });

  it("ids from outside never reach the database as document ids", async () => {
    const { t } = await setup();
    await expect(
      t.mutation(internal.stripeWebhook.handleSubscriptionCreated, {
        subscriptionId: "sub_1",
        customerId: "cus_1",
        status: "active",
        metadata: { restaurant_id: "1b7d4580-2b2f-42a7-800e-bcbd07917550", plan_id: "x" },
        items: [],
      })
    ).resolves.toMatchObject({ success: true, ignored: expect.any(String) });
    await expect(
      t.mutation(internal.stripeWebhook.handleInvoiceVoided, { invoiceId: "in_1Ufbw11DvjBLTIW6yTqI9UqM" })
    ).resolves.toBeDefined();
  });
});

describe("sales figures", () => {
  it("are net of discounts and leave out refunded or cancelled orders", async () => {
    expect(orderRevenue({ total_amount: 1890, discount_amount: 150 })).toBe(1740);
    const { t, restaurantId, asOwner, itemId, tableId, sessionId } = await setup();
    const sold = await createTableOrder(asOwner, { restaurantId, tableId, sessionId, lines: [{ itemId, quantity: 2 }] });
    const refunded = await createTableOrder(asOwner, { restaurantId, tableId, sessionId, lines: [{ itemId, quantity: 5 }] });
    await t.run(async (ctx) => {
      await ctx.db.patch(sold._id, { payment_status: "paid", discount_amount: 300 });
      await ctx.db.patch(refunded._id, { payment_status: "refunded" });
    });
    const stats = await asOwner.query(api.analytics.getDashboardStats, { restaurantId });
    expect(stats.todayRevenue).toBe(1700);
    const { items } = await asOwner.query(api.analytics.getPopularItems, { restaurantId });
    expect(items).toHaveLength(1);
    expect(JSON.stringify(items[0])).toContain("2");
  });

  it("need the dashboard or analytics permission", async () => {
    const { t, restaurantId, asOwner } = await setup();
    const other = await seedUser(t);
    await t.run(async (ctx) => {
      for (const row of await ctx.db.query("restaurant_staff").collect()) {
        await ctx.db.patch(row._id, {
          role: "employee",
          permissions: { ...row.permissions, dashboard: false, analytics: false },
        });
      }
      await ctx.db.patch(restaurantId, { owner_id: other.userId });
    });
    await expectConvexError(asOwner.query(api.analytics.getDashboardStats, { restaurantId }), "FORBIDDEN");
  });
});

describe("setup", () => {
  it("a subscription update with empty Stripe fields is stored", async () => {
    const { t, restaurantId } = await setup();
    await t.mutation(internal.stripeWebhook.handleSubscriptionCreated, {
      subscriptionId: "sub_upd",
      customerId: "cus_upd",
      status: "trialing",
      metadata: { restaurant_id: restaurantId, plan_id: await seedProPlan(t) },
      items: [],
    });
    const result = await t.mutation(internal.stripeWebhook.handleSubscriptionUpdated, {
      subscriptionId: "sub_upd",
      status: "active",
      trialStart: null,
      trialEnd: null,
      canceledAt: null,
      items: [],
    });
    expect(result).toEqual({ success: true });
    const row = await t.run((ctx) =>
      ctx.db.query("restaurant_subscriptions").withIndex("by_stripe_subscription_id", (q) => q.eq("stripe_subscription_id", "sub_upd")).unique()
    );
    expect(row?.status).toBe("active");
    expect(row?.canceled_at).toBeUndefined();
  });

  it("new tables never land on top of each other", async () => {
    const { t, restaurantId, asOwner } = await setup();
    await t.mutation(internal.stripeWebhook.handleSubscriptionCreated, {
      subscriptionId: "sub_1",
      customerId: "cus_1",
      status: "active",
      metadata: { restaurant_id: restaurantId, plan_id: await seedProPlan(t) },
      items: [],
    });
    for (const tableNumber of ["A", "B", "C"]) {
      await asOwner.mutation(api.tables.create, { restaurantId, tableNumber, capacity: 4 });
    }
    const spots = await t.run(async (ctx) =>
      (await ctx.db.query("restaurant_tables").withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId)).collect())
        .filter((table) => ["A", "B", "C"].includes(table.table_number))
        .map((table) => `${table.position_x},${table.position_y}`)
    );
    expect(new Set(spots).size).toBe(3);
  });

  it("a restaurant cannot store an invalid tax id", async () => {
    const { restaurantId, asOwner } = await setup();
    await expectConvexError(
      asOwner.mutation(api.restaurantSettings.updateFiscalSettings, { restaurantId, nif: "B12345678" }),
      "BAD_REQUEST"
    );
    await asOwner.mutation(api.restaurantSettings.updateFiscalSettings, { restaurantId, nif: "b12345674" });
  });

  it("an invitation link keeps working after it was opened, and only for its owner", async () => {
    vi.stubEnv("INVITATION_TOKEN_SECRET", "test-secret");
    const { t, restaurantId, owner, asOwner } = await setup();
    const token = "a".repeat(64);
    const hash = await hashInvitationToken(token);
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("staff_invitations", {
        restaurant_id: restaurantId,
        email: "new@example.com",
        role: "employee",
        permissions: NO_PERMISSIONS,
        token: hash,
        status: "pending",
        invited_by: owner.userId,
        expires_at: now + 1e6,
        created_at: now,
        updated_at: now,
      } as never);
    });
    await t.mutation(api.staff.createInvitationExchangeToken, { token });
    const { exchangeToken } = await t.mutation(api.staff.createInvitationExchangeToken, { token });
    await expect(
      t.mutation(api.staff.acceptInvitationWithExchangeToken, { exchangeToken, userId: owner.userId })
    ).rejects.toThrow();
    await expectConvexError(
      asOwner.mutation(api.staff.acceptInvitationWithExchangeToken, { exchangeToken, userId: owner.userId }),
      "FORBIDDEN"
    );
  });
});

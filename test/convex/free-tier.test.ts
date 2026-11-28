import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import { createConvexTest, expectConvexError, seedItem, seedRestaurant, seedTable, seedUser, type Harness } from "./harness";
import { asUser } from "./helpers/sessions";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Free menu tier as Tasteo runs it: no plans for sale, early access by hand. */
beforeEach(() => {
  vi.stubEnv("FREE_TIER", "menu");
  vi.stubEnv("SUBSCRIPTIONS_ENABLED", "false");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function freeRestaurant(t: Harness) {
  const seeded = await seedRestaurant(t);
  return { ...seeded, asOwner: asUser(t, seeded.owner) };
}

async function platformAdmin(t: Harness) {
  vi.stubEnv("PLATFORM_ADMIN_EMAILS", "admin@test.local");
  return asUser(t, await seedUser(t, { email: "admin@test.local", role: "platform_admin" }));
}

describe("free menu tier", () => {
  it("edits the menu, profile and look", async () => {
    const t = createConvexTest();
    const { restaurantId, asOwner } = await freeRestaurant(t);

    const categoryId = (await asOwner.mutation(api.menus.createCategory, { restaurantId, name: "Tapas" }))!._id;
    await asOwner.mutation(api.menus.createItem, { restaurantId, categoryId, name: "Croquetas", price: 6.5 });
    await asOwner.mutation(api.restaurantSettings.updatePersonalizationSettings, { restaurantId, brand_color: "#2e7d32" });

    expect(await asOwner.query(api.planAccess.get, { restaurantId })).toMatchObject({
      tier: "menu",
      freeTier: "menu",
      earlyAccess: false,
      features: { menu: true, ordering: false, tables: false, payments: false, staff: false },
    });
  });

  it("refuses every locked area when called directly", async () => {
    const t = createConvexTest();
    const { restaurantId, asOwner } = await freeRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);

    const locked: Array<[string, () => Promise<unknown>]> = [
      ["tables.create", () => asOwner.mutation(api.tables.create, { restaurantId, tableNumber: "9", capacity: 2 })],
      ["sessions.createStaffSession", () => asOwner.mutation(api.sessions.createStaffSession, { tableId })],
      ["orders.getAll", () => asOwner.query(api.orders.getAll, { restaurantId })],
      ["preparationZones.create", () => asOwner.mutation(api.preparationZones.create, { restaurantId, name: "Grill" })],
      ["ingredients.getAll", () => asOwner.query(api.ingredients.getAll, { restaurantId })],
      ["analytics.getDashboardStats", () => asOwner.query(api.analytics.getDashboardStats, { restaurantId })],
      ["staff.createInvitation", () =>
        asOwner.mutation(api.staff.createInvitation, {
          restaurantId,
          email: "cook@x.com",
          role: "employee",
          permissions: { dashboard: false, register: true, orders: true, menu: false, tables: false, analytics: false, staff: false, settings: false },
        })],
      ["restaurantSettings.updatePaymentSettings", () =>
        asOwner.mutation(api.restaurantSettings.updatePaymentSettings, { restaurantId, can_order: true })],
      ["restaurants.toggleOrdering", () => asOwner.mutation(api.restaurants.toggleOrdering, { restaurantId, canOrder: true })],
    ];
    const notLocked: string[] = [];
    for (const [name, call] of locked) {
      const outcome = await call().then(
        () => "allowed",
        (error: unknown) => (String(error).includes('"code":"FEATURE_LOCKED"') ? "FEATURE_LOCKED" : String(error))
      );
      if (outcome !== "FEATURE_LOCKED") notLocked.push(`${name}: ${outcome}`);
    }
    expect(notLocked).toEqual([]);
  });

  it("guests can read the menu but cannot order or open a table", async () => {
    const t = createConvexTest();
    const { restaurantId, slug } = await freeRestaurant(t);
    await seedItem(t, restaurantId);
    const { tableId } = await seedTable(t, restaurantId);
    const qrToken = (await t.run((ctx) => ctx.db.get(tableId)))!.qr_token_uuid!;

    expect(await t.query(api.public.getRestaurant, { slug })).toMatchObject({
      can_order: false,
      can_pay_cash: false,
      can_pay_card: false,
      can_pay_table: false,
    });
    expect((await t.query(api.public.getMenu, { restaurantSlug: slug })) ?? null).not.toBeNull();
    await expectConvexError(t.mutation(api.sessions.startSession, { qrToken }), "FEATURE_LOCKED");
    await expectConvexError(t.mutation(api.guestOrders.exchangeToken, { token: qrToken }), "FEATURE_LOCKED");
  });

  it("other settings follow the deployment: full gives everything, none locks", async () => {
    const t = createConvexTest();
    const { restaurantId, asOwner } = await freeRestaurant(t);

    vi.stubEnv("FREE_TIER", "full");
    await asOwner.mutation(api.tables.create, { restaurantId, tableNumber: "9", capacity: 2 });
    expect(await asOwner.query(api.planAccess.get, { restaurantId })).toMatchObject({ tier: "pro" });

    vi.stubEnv("FREE_TIER", "none");
    await expectConvexError(asOwner.mutation(api.tables.create, { restaurantId, tableNumber: "10", capacity: 2 }), "FEATURE_LOCKED");

    vi.stubEnv("FREE_TIER", "sometimes");
    await expect(asOwner.query(api.planAccess.get, { restaurantId })).rejects.toThrow(/FREE_TIER/);
  });
});

describe("early access waiting list", () => {
  it("records one interest per feature, keeps the answer, and an admin grant unlocks everything", async () => {
    const t = createConvexTest();
    const { restaurantId, asOwner } = await freeRestaurant(t);

    expect(await asOwner.mutation(api.planAccess.registerInterest, { restaurantId, feature: "ordering" })).toEqual({ created: true });
    expect(
      await asOwner.mutation(api.planAccess.registerInterest, { restaurantId, feature: "ordering", currentTool: "  Paper and a cash box " })
    ).toEqual({ created: false });
    await asOwner.mutation(api.planAccess.registerInterest, { restaurantId, feature: "tables" });

    expect(await asOwner.query(api.planAccess.get, { restaurantId })).toMatchObject({
      requested: expect.arrayContaining(["ordering", "tables"]),
      currentTool: "Paper and a cash box",
    });
    // A stranger cannot sign a restaurant up.
    await expectConvexError(
      asUser(t, await seedUser(t)).mutation(api.planAccess.registerInterest, { restaurantId, feature: "staff" }),
      "FORBIDDEN"
    );

    const admin = await platformAdmin(t);
    await expectConvexError(asOwner.query(api.planAccess.listWaitingList, {}), "FORBIDDEN");
    const [entry] = await admin.query(api.planAccess.listWaitingList, {});
    expect(entry).toMatchObject({ restaurantId, features: expect.arrayContaining(["ordering", "tables"]), earlyAccess: false });

    await admin.mutation(api.planAccess.grantEarlyAccess, { restaurantId });
    await asOwner.mutation(api.tables.create, { restaurantId, tableNumber: "9", capacity: 2 });
    expect(await asOwner.query(api.planAccess.get, { restaurantId })).toMatchObject({ tier: "pro", earlyAccess: true });

    await admin.mutation(api.planAccess.revokeEarlyAccess, { restaurantId });
    await expectConvexError(asOwner.mutation(api.tables.create, { restaurantId, tableNumber: "10", capacity: 2 }), "FEATURE_LOCKED");
    await expectConvexError(asOwner.mutation(api.planAccess.grantEarlyAccess, { restaurantId }), "FORBIDDEN");
  });
});

describe("sign-up abuse", () => {
  it("caps free restaurants per person and refuses an unverified email", async () => {
    const t = createConvexTest();
    const user = await seedUser(t);
    const asNewOwner = asUser(t, user);
    for (const name of ["Uno", "Dos", "Tres"]) await asNewOwner.mutation(api.restaurants.create, { name });
    await expectConvexError(asNewOwner.mutation(api.restaurants.create, { name: "Cuatro" }), "PLAN_LIMIT_EXCEEDED");

    const unverified = await seedUser(t);
    await expectConvexError(
      t.withIdentity({ ...unverified.identity, emailVerified: false }).mutation(api.restaurants.create, { name: "Bot" }),
      "EMAIL_NOT_VERIFIED"
    );
  });

  it("rate limits restaurant creation on any tier", async () => {
    const t = createConvexTest();
    vi.stubEnv("FREE_TIER", "full");
    const asNewOwner = asUser(t, await seedUser(t));
    for (let n = 0; n < 5; n++) await asNewOwner.mutation(api.restaurants.create, { name: `R${n}` });
    await expectConvexError(asNewOwner.mutation(api.restaurants.create, { name: "R6" }), "TOO_MANY_REQUESTS");
  });

  it("archives free restaurants that never got a dish", async () => {
    const t = createConvexTest();
    const empty = await freeRestaurant(t);
    const withDish = await freeRestaurant(t);
    await seedItem(t, withDish.restaurantId);
    const granted = await freeRestaurant(t);
    await t.run((ctx) => ctx.db.patch(granted.restaurantId, { early_access_granted_at: Date.now() }));

    expect(await t.mutation(internal.planAccess.archiveIdleFreeRestaurants, {})).toEqual({ archived: 0 });

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 31 * DAY_MS);
    expect(await t.mutation(internal.planAccess.archiveIdleFreeRestaurants, {})).toEqual({ archived: 1 });
    const state = async (id: typeof empty.restaurantId) => (await t.run((ctx) => ctx.db.get(id)))!;
    expect(await state(empty.restaurantId)).toMatchObject({ is_active: false, archive_reason: "free_idle" });
    expect(await state(withDish.restaurantId)).toMatchObject({ is_active: true });
    expect(await state(granted.restaurantId)).toMatchObject({ is_active: true });

    vi.stubEnv("FREE_TIER", "full");
    expect(await t.mutation(internal.planAccess.archiveIdleFreeRestaurants, {})).toEqual({ archived: 0 });
  });
});

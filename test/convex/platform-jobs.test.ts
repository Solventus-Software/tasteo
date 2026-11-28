import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { getBusinessDayRange } from "../../convex/lib/timezone";
import { createConvexTest, expectConvexError, seedItem, seedRestaurant, seedTable, seedUser, type Harness } from "./harness";
import { asUser, createTableOrder, openStaffSession } from "./helpers/sessions";

async function drain(t: Harness) {
  for (let i = 0; i < 4; i++) {
    vi.runOnlyPendingTimers();
    await t.finishInProgressScheduledFunctions();
  }
}

async function platformAdmin(t: Harness) {
  const admin = await seedUser(t, { email: "admin@test.local", role: "platform_admin" });
  process.env.PLATFORM_ADMIN_EMAILS = "admin@test.local";
  return asUser(t, admin);
}

type Sent = { to: string[]; subject: string; html: string };
function captureEmails(status = 200): Sent[] {
  const sent: Sent[] = [];
  process.env.RESEND_API_KEY = "re_fake";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)) as Sent);
      return new Response(JSON.stringify({ id: "1" }), { status });
    })
  );
  return sent;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const key of ["RESEND_API_KEY", "PLATFORM_SUPPORT_EMAILS", "PLATFORM_ADMIN_EMAILS"]) delete process.env[key];
});

describe("support emails", () => {
  it("a request reaches the inbox with escaped content; without an inbox nothing is sent", async () => {
    vi.useFakeTimers();
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const sent = captureEmails();
    const create = () =>
      asUser(t, owner).mutation(api.supportRequests.createRequest, {
        restaurantId, category: "bug", subject: "Broken", body: "<script>alert(1)</script>",
      });
    await create();
    await drain(t);
    expect(sent).toHaveLength(0);

    process.env.PLATFORM_SUPPORT_EMAILS = "a@x.com, b@x.com";
    await create();
    await drain(t);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toEqual(["a@x.com", "b@x.com"]);
    expect(sent[0].html).toContain("&lt;script&gt;");
  });
});

describe("client owner invitations", () => {
  it("emails a working link and never returns the token", async () => {
    vi.useFakeTimers();
    const t = createConvexTest();
    const admin = await platformAdmin(t);
    const sent = captureEmails();
    const invite = await admin.mutation(api.platformAdmin.createClientOwnerInvite, { email: "new@x.com", restaurantName: "Bar" });
    expect(invite).not.toHaveProperty("token");
    const before = await t.run(async (ctx) => ctx.db.get(invite._id as Id<"client_owner_invites">));
    await drain(t);
    const after = await t.run(async (ctx) => ctx.db.get(invite._id as Id<"client_owner_invites">));
    expect(sent[0].to).toEqual(["new@x.com"]);
    expect(sent[0].html).toMatch(/\?token=/);
    expect(after!.token).not.toBe(before!.token);
  });
});

describe("failed jobs", () => {
  it("are listed for platform admins and can be retried", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const t = createConvexTest();
    const admin = await platformAdmin(t);
    captureEmails(400);
    await admin.mutation(api.platformAdmin.createClientOwnerInvite, { email: "new@x.com", restaurantName: "Bar" });
    await drain(t);
    const [failure] = await admin.query(api.domain.listPolicyFailures, {});
    expect(failure).toMatchObject({ status: "dead", policy: "platform.send-client-invite" });

    const sent = captureEmails(200);
    await admin.mutation(api.domain.retryPolicyFailure, { failureId: failure._id });
    await drain(t);
    expect(sent).toHaveLength(1);
    expect(await admin.query(api.domain.listPolicyFailures, {})).toHaveLength(0);

    const { owner } = await seedRestaurant(t);
    await expectConvexError(asUser(t, owner).query(api.domain.listPolicyFailures, {}), "FORBIDDEN");
  });
});

describe("business day (D13)", () => {
  it("late-night sales belong to the night before", () => {
    const at = (iso: string) => new Date(iso);
    const range = getBusinessDayRange(at("2026-07-11T01:30:00Z"), "Europe/Madrid", 6 * 3600_000); // 03:30 local
    expect(new Date(range.start).toISOString()).toBe("2026-07-10T04:00:00.000Z"); // 06:00 local on the 10th
    const morning = getBusinessDayRange(at("2026-07-11T05:00:00Z"), "Europe/Madrid", 6 * 3600_000); // 07:00 local
    expect(new Date(morning.start).toISOString()).toBe("2026-07-11T04:00:00.000Z");
  });

  it("is configurable and validated", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const asOwner = asUser(t, owner);
    expect((await asOwner.query(api.restaurantSettings.getFiscalSettings, { restaurantId })).business_day_start_hour).toBe(6);
    await asOwner.mutation(api.restaurantSettings.updateFiscalSettings, { restaurantId, business_day_start_hour: 4 });
    expect((await asOwner.query(api.restaurantSettings.getFiscalSettings, { restaurantId })).business_day_start_hour).toBe(4);
    await expectConvexError(
      asOwner.mutation(api.restaurantSettings.updateFiscalSettings, { restaurantId, business_day_start_hour: 25 }),
      "BAD_REQUEST"
    );
  });
});

describe("openSession", () => {
  it("announces the session a moved order opens", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const asOwner = asUser(t, owner);
    const { itemId } = await seedItem(t, restaurantId);
    const { tableId: from } = await seedTable(t, restaurantId, { number: "1" });
    const { tableId: to } = await seedTable(t, restaurantId, { number: "2" });
    const sessionId = await openStaffSession(asOwner, from);
    const order = await createTableOrder(asOwner, { restaurantId, tableId: from, sessionId, lines: [{ itemId, quantity: 1 }] });
    const moved = await asOwner.mutation(api.sessions.moveOrderToTable, { orderId: order._id, targetTableId: to });
    const opened = await t.run(async (ctx) =>
      (await ctx.db.query("domain_events").collect()).filter((e) => e.fact === "SessionOpened").map((e) => e.aggregate_id)
    );
    expect(opened).toContain(moved.sessionId);
  });
});

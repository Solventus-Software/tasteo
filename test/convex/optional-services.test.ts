import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { guestChoosesPayment } from "../../convex/lib/guestPayments";
import { emailProvider } from "../../convex/lib/serviceConfig";
import { createConvexTest, expectConvexError, seedRestaurant, seedUser, type Harness } from "./harness";
import { seedStaffMember } from "./helpers/register";
import { asUser } from "./helpers/sessions";

const sendMail = vi.hoisted(() => vi.fn());
const createTransport = vi.hoisted(() => vi.fn(() => ({ sendMail, close: () => undefined })));
vi.mock("nodemailer", () => ({ default: { createTransport } }));

const PERMISSIONS = {
  dashboard: true, register: true, menu: false, orders: true,
  tables: true, analytics: false, staff: false, settings: false, inventory: false,
};

async function drain(t: Harness) {
  for (let i = 0; i < 4; i++) {
    vi.runOnlyPendingTimers();
    await t.finishInProgressScheduledFunctions();
  }
}

const failures = (t: Harness) => t.run(async (ctx) => ctx.db.query("policy_failures").collect());
const tokenOf = (url: string) => new URL(url).searchParams.get("token")!;

/** A restaurant without Stripe, so no plan limits staff. */
async function inviting(t: Harness) {
  vi.stubEnv("STRIPE_SECRET_KEY", "");
  const { restaurantId, owner } = await seedRestaurant(t);
  const asOwner = asUser(t, owner);
  const invite = (email = "new@x.com") =>
    asOwner.mutation(api.staff.createInvitation, { restaurantId, email, role: "employee", permissions: PERMISSIONS });
  return { restaurantId, asOwner, invite };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sendMail.mockReset();
  createTransport.mockClear();
});

describe("email provider", () => {
  it("is the chosen one, or the one with credentials, or none", () => {
    expect(emailProvider()).toBe("none");
    vi.stubEnv("SMTP_HOST", "mail.x.com");
    expect(emailProvider()).toBe("smtp");
    vi.stubEnv("RESEND_API_KEY", "re_x");
    expect(emailProvider()).toBe("resend");
    vi.stubEnv("EMAIL_PROVIDER", "none");
    expect(emailProvider()).toBe("none");
    vi.stubEnv("EMAIL_PROVIDER", "pigeon");
    expect(() => emailProvider()).toThrow("pigeon");
  });

  it("none: nothing is sent and nothing counts as failed", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const t = createConvexTest();
    const { invite } = await inviting(t);
    expect((await invite()).emailed).toBe(false);
    await drain(t);
    expect(fetch).not.toHaveBeenCalled();
    expect(await failures(t)).toHaveLength(0);
  });

  it("an unknown provider is a visible failure", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("EMAIL_PROVIDER", "pigeon");
    const t = createConvexTest();
    const { invite } = await inviting(t);
    expect((await invite()).emailed).toBe(true);
    await drain(t);
    expect(await failures(t)).toMatchObject([{ status: "dead", last_error: expect.stringContaining("pigeon") }]);
  });

  it("smtp: sends from EMAIL_FROM, and a missing one is reported", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("SMTP_HOST", "mail.x.com");
    sendMail.mockResolvedValue({ messageId: "1" });
    const t = createConvexTest();
    const { invite } = await inviting(t);
    await invite("first@x.com");
    await drain(t);
    expect(sendMail).not.toHaveBeenCalled();
    expect((await failures(t))[0].last_error).toContain("EMAIL_FROM");

    vi.stubEnv("EMAIL_FROM", "Bar <a@x.com>");
    await invite("second@x.com");
    await drain(t);
    expect(sendMail.mock.calls[0][0]).toMatchObject({ from: "Bar <a@x.com>", to: ["second@x.com"] });
    expect(sendMail.mock.calls[0][0].html).toContain("/accept?token=");
  });

  it("smtp: asks for TLS before credentials, and only retries what may pass", async () => {
    vi.stubEnv("SMTP_HOST", "mail.x.com");
    vi.stubEnv("SMTP_USER", "u");
    vi.stubEnv("SMTP_PASSWORD", "p");
    const t = createConvexTest();
    const send = () => t.action(internal.emailSmtp.send, { from: "a@x.com", to: ["b@x.com"], subject: "s", html: "h" });
    sendMail.mockRejectedValueOnce(Object.assign(new Error("bad login"), { code: "EAUTH", responseCode: 535 }));
    expect(await send()).toMatchObject({ status: "failed", fatal: true });
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ port: 587, secure: false, requireTLS: true }));
    sendMail.mockRejectedValueOnce(Object.assign(new Error("busy"), { responseCode: 421 }));
    expect(await send()).toMatchObject({ status: "failed", fatal: false });
    vi.stubEnv("SMTP_PORT", "465");
    sendMail.mockResolvedValueOnce({ messageId: "1" });
    expect(await send()).toEqual({ status: "sent", messageId: "1" });
    expect(createTransport).toHaveBeenLastCalledWith(expect.objectContaining({ secure: true }));
  });
});

describe("staff invitation link", () => {
  it("is stable, opens the invitation and leaves the emailed link working", async () => {
    vi.useFakeTimers();
    vi.stubEnv("RESEND_API_KEY", "re_fake");
    const sent: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)).html);
      return new Response("{}");
    }));
    const t = createConvexTest();
    const { restaurantId, asOwner, invite } = await inviting(t);
    const { _id: invitationId } = await invite();
    const link = () => asOwner.mutation(api.staff.getInvitationLink, { restaurantId, invitationId });
    const first = await link();
    await drain(t);
    expect((await link()).url).toBe(first.url);

    const emailed = sent[0].match(/token=([0-9a-f]+)/)![1];
    for (const token of [tokenOf(first.url), emailed]) {
      expect(await t.query(api.staff.getInvitationByToken, { token })).toMatchObject({ email: "new@x.com", status: "pending" });
    }

    // Resending revokes it.
    await asOwner.mutation(api.staff.resendInvitation, { restaurantId, invitationId });
    expect(await t.query(api.staff.getInvitationByToken, { token: tokenOf(first.url) })).toBeNull();
    expect((await link()).url).not.toBe(first.url);
  });

  it("cannot be forged, and the stored hash is not a token", async () => {
    const t = createConvexTest();
    const { restaurantId, asOwner, invite } = await inviting(t);
    const { _id: invitationId } = await invite();
    const row = async () => (await t.run(async (ctx) => ctx.db.get(invitationId as Id<"staff_invitations">)))!;
    const open = (token: string) => t.query(api.staff.getInvitationByToken, { token });
    expect(await open(`${invitationId}.${"0".repeat(64)}`)).toBeNull();
    const { url } = await asOwner.mutation(api.staff.getInvitationLink, { restaurantId, invitationId });
    expect(await open(tokenOf(url).replace(/.$/, (c) => (c === "0" ? "1" : "0")))).toBeNull();
    expect(await open((await row()).token)).toBeNull();
    expect(await open(`${restaurantId}.${tokenOf(url).split(".")[1]}`)).toBeNull();
  });

  it("renews an expired invitation, refuses a cancelled one and needs the staff permission", async () => {
    const t = createConvexTest();
    const { restaurantId, asOwner, invite } = await inviting(t);
    const { _id: invitationId } = await invite();
    const employee = await seedStaffMember(t, restaurantId, ["staff"]);
    await expectConvexError(asUser(t, employee).mutation(api.staff.getInvitationLink, { restaurantId, invitationId }), "FORBIDDEN");
    const other = await seedRestaurant(t);
    await expectConvexError(
      asUser(t, other.owner).mutation(api.staff.getInvitationLink, { restaurantId: other.restaurantId, invitationId }),
      "NOT_FOUND"
    );

    await t.run(async (ctx) => ctx.db.patch(invitationId as Id<"staff_invitations">, { expires_at: Date.now() - 1, status: "expired" }));
    const { url, expiresAt } = await asOwner.mutation(api.staff.getInvitationLink, { restaurantId, invitationId });
    expect(expiresAt).toBeGreaterThan(Date.now());
    expect(await t.query(api.staff.getInvitationByToken, { token: tokenOf(url) })).toMatchObject({ status: "pending" });

    await asOwner.mutation(api.staff.cancelInvitation, { restaurantId, invitationId });
    await expectConvexError(asOwner.mutation(api.staff.getInvitationLink, { restaurantId, invitationId }), "BAD_REQUEST");
  });

  it("joins the restaurant on sign-up and when accepted", async () => {
    const t = createConvexTest();
    const { restaurantId, asOwner, invite } = await inviting(t);
    const { _id: invitationId } = await invite("hire@x.com");
    const { url } = await asOwner.mutation(api.staff.getInvitationLink, { restaurantId, invitationId });
    await t.mutation(internal.clerkWebhook.createUser, {
      clerkId: "clerk_hire", email: "hire@x.com", firstName: "H", lastName: "R", phone: null, avatarUrl: null, legalAcceptance: null, invitationToken: tokenOf(url),
    });
    const members = await asOwner.query(api.staff.getStaffMembers, { restaurantId });
    expect(JSON.stringify(members)).toContain("hire@x.com");

    const second = await invite("second@x.com");
    const user = await seedUser(t, { email: "second@x.com" });
    const link = await asOwner.mutation(api.staff.getInvitationLink, { restaurantId, invitationId: second._id });
    const { exchangeToken } = await t.mutation(api.staff.createInvitationExchangeToken, { token: tokenOf(link.url) });
    const accepted = await asUser(t, user).mutation(api.staff.acceptInvitationWithExchangeToken, { exchangeToken, userId: user.userId });
    expect(accepted).toMatchObject({ success: true });
  });
});

describe("client owner invitation link", () => {
  it("is for platform admins, stable, and opens the invitation", async () => {
    const t = createConvexTest();
    vi.stubEnv("PLATFORM_ADMIN_EMAILS", "admin@test.local");
    const admin = asUser(t, await seedUser(t, { email: "admin@test.local", role: "platform_admin" }));
    const invite = await admin.mutation(api.platformAdmin.createClientOwnerInvite, { email: "o@x.com", restaurantName: "Bar" });
    expect(invite.emailed).toBe(false);
    const inviteId = invite._id as Id<"client_owner_invites">;
    const { url } = await admin.mutation(api.platformAdmin.getClientOwnerInviteLink, { inviteId });
    expect((await admin.mutation(api.platformAdmin.getClientOwnerInviteLink, { inviteId })).url).toBe(url);
    const { exchangeToken } = await t.mutation(api.platformAdmin.createClientInvitationExchangeToken, { token: tokenOf(url) });
    expect(await t.query(api.platformAdmin.getClientInviteByExchangeToken, { exchangeToken })).toMatchObject({ email: "o@x.com" });

    const { owner } = await seedRestaurant(t);
    await expectConvexError(asUser(t, owner).mutation(api.platformAdmin.getClientOwnerInviteLink, { inviteId }), "FORBIDDEN");
  });
});

describe("without Stripe", () => {
  it("there are no plans: no limits, and an old blocked state does not lock the restaurant", async () => {
    const t = createConvexTest();
    const { restaurantId, invite, asOwner } = await inviting(t);
    await t.run(async (ctx) => ctx.db.patch(restaurantId, { access_state: "blocked" }));
    await invite();
    expect(await asOwner.query(api.subscriptions.getResourceUsage, { restaurantId })).toMatchObject({ tier: "pro" });
    expect(await t.query(api.services.status, {})).toEqual({ email: false, onlinePayments: false, subscriptions: false, telemetry: true, freeTier: "full", invoicing: true });
  });

  it("a suspended restaurant stays suspended", async () => {
    const t = createConvexTest();
    const { restaurantId, invite } = await inviting(t);
    await t.run(async (ctx) => ctx.db.patch(restaurantId, { is_active: false }));
    await expectConvexError(invite(), "RESTAURANT_SUSPENDED");
  });

  it("guests are offered only what they can pay with", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    const t = createConvexTest();
    const { restaurantId } = await seedRestaurant(t);
    const set = (patch: Record<string, unknown>) =>
      t.run(async (ctx) => {
        await ctx.db.patch(restaurantId, patch);
        return (await ctx.db.get(restaurantId))!;
      });
    const restaurant = await set({
      can_pay_table: true, can_pay_cash: true, can_pay_card: true,
      stripe_connect_account_id: "acct_1", stripe_connect_charges_enabled: true,
    });
    const guestView = () => t.query(api.public.getRestaurant, { slug: restaurant.slug });
    expect(await guestView()).toMatchObject({ can_pay_table: true, can_pay_cash: true, can_pay_card: false });
    await set({ can_pay_cash: false });
    expect(await guestView()).toMatchObject({ can_pay_table: false });

    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fake");
    expect(guestChoosesPayment(await set({}))).toBe(true);
    expect(await guestView()).toMatchObject({ can_pay_table: true, can_pay_card: true });
  });

  it("SUBSCRIPTIONS_ENABLED=false keeps Stripe for guest payments only", async () => {
    const t = createConvexTest();
    expect(await t.query(api.services.status, {})).toMatchObject({ onlinePayments: true, subscriptions: true });
    vi.stubEnv("SUBSCRIPTIONS_ENABLED", "false");
    expect(await t.query(api.services.status, {})).toMatchObject({ onlinePayments: true, subscriptions: false });
  });
});

describe("telemetry switch", () => {
  it("stores nothing when TELEMETRY_ENABLED=false or DO_NOT_TRACK=1", async () => {
    const t = createConvexTest();
    const user = await seedUser(t);
    const asStaff = asUser(t, user);
    const count = () => t.run(async (ctx) => (await ctx.db.query("platform_client_error_events").collect()).length);
    const report = () =>
      asStaff.mutation(api.platformTechnical.ingestClientErrorEvent, { fingerprint: "err_1", message: "boom", routeKey: "/dashboard" });

    expect(await t.query(api.services.status, {})).toMatchObject({ telemetry: true });
    await report();
    expect(await count()).toBe(1);

    for (const [name, value] of [["TELEMETRY_ENABLED", "false"], ["DO_NOT_TRACK", "1"]] as const) {
      vi.stubEnv(name, value);
      expect(await t.query(api.services.status, {})).toMatchObject({ telemetry: false });
      await report();
      expect(await count()).toBe(1);
      vi.stubEnv(name, "");
    }
  });
});

describe("brand colour", () => {
  it("is stored as #rrggbb, shown on the public menu and can be cleared", async () => {
    const t = createConvexTest();
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    const { restaurantId, owner } = await seedRestaurant(t);
    const asOwner = asUser(t, owner);
    const slug = (await t.run((ctx) => ctx.db.get(restaurantId)))!.slug;

    await asOwner.mutation(api.restaurantSettings.updatePersonalizationSettings, { restaurantId, brand_color: " #FF0000 " });
    expect(await t.query(api.public.getBrandColor, { slug })).toBe("#ff0000");

    await expectConvexError(
      asOwner.mutation(api.restaurantSettings.updatePersonalizationSettings, { restaurantId, brand_color: "red; background:url(x)" }),
      "BAD_REQUEST"
    );

    await asOwner.mutation(api.restaurantSettings.updatePersonalizationSettings, { restaurantId, brand_color: null });
    expect(await t.query(api.public.getBrandColor, { slug })).toBeNull();
  });
});

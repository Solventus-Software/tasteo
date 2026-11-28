import { describe, expect, it } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import { createConvexTest, expectConvexError } from "./harness";

const identity = (n: string, extra: Record<string, unknown> = {}) => ({
  subject: `user_local_${n}`,
  tokenIdentifier: `https://clerk.test|user_local_${n}`,
  email: `Local.${n}@Example.com`,
  givenName: "Ana",
  familyName: "López",
  emailVerified: true,
  ...extra,
});

const legal = {
  accepted: true,
  policyVersion: "2026-02-16",
  locale: "es",
  sourceFlow: "sign_up",
  legalTextChecksum: "terms-privacy-v1",
  acceptedAt: 1,
};

describe("ensureCurrentUser (no webhook)", () => {
  it("a fresh session reads null, not an error, until the user exists", async () => {
    const t = createConvexTest();
    const asNew = t.withIdentity(identity("pending"));
    expect(await asNew.query(api.users.getUserComplete, {})).toBeNull();
    await asNew.mutation(api.users.ensureCurrentUser, {});
    expect(await asNew.query(api.users.getUserComplete, {})).toMatchObject({ user: { clerk_id: "user_local_pending" } });
  });

  it("creates the user from the session once, with the terms acceptance", async () => {
    const t = createConvexTest();
    const asNew = t.withIdentity(identity("a"));
    const first = await asNew.mutation(api.users.ensureCurrentUser, { legalAcceptance: legal });
    const again = await asNew.mutation(api.users.ensureCurrentUser, {});
    expect(first.created).toBe(true);
    expect(again).toEqual({ userId: first.userId, created: false });

    const { user, acceptances } = await t.run(async (ctx) => ({
      user: await ctx.db.get(first.userId!),
      acceptances: await ctx.db.query("legal_acceptance_events").collect(),
    }));
    expect(user).toMatchObject({ clerk_id: "user_local_a", email: "local.a@example.com", first_name: "Ana", role: "restaurant_owner" });
    expect(acceptances).toHaveLength(1);
    expect(await asNew.query(api.auth.hasUserRecord, {})).toBe(true);
  });

  it("and the Clerk webhook arriving afterwards changes nothing", async () => {
    const t = createConvexTest();
    const { userId } = await t.withIdentity(identity("b")).mutation(api.users.ensureCurrentUser, {});
    const result = await t.mutation(internal.clerkWebhook.createUser, {
      clerkId: "user_local_b",
      email: "local.b@example.com",
      firstName: "Ana",
      lastName: "López",
      phone: null,
      avatarUrl: null,
      invitationToken: null,
      legalAcceptance: null,
    });
    expect(result).toMatchObject({ success: true, userId });
    expect(await t.run((ctx) => ctx.db.query("users").collect())).toHaveLength(1);
  });

  it("refuses anonymous calls, unverified emails and tokens without an email", async () => {
    const t = createConvexTest();
    await expectConvexError(t.mutation(api.users.ensureCurrentUser, {}), "UNAUTHORIZED");
    await expectConvexError(t.withIdentity(identity("c", { emailVerified: false })).mutation(api.users.ensureCurrentUser, {}), "EMAIL_NOT_VERIFIED");
    await expectConvexError(t.withIdentity(identity("d", { email: undefined })).mutation(api.users.ensureCurrentUser, {}), "BAD_REQUEST");
  });
});

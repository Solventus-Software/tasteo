import { beforeEach, describe, expect, it } from "vitest";
import { generateInvitationToken, hashInvitationToken } from "../invitationTokens";

describe("invitationTokens", () => {
  beforeEach(() => {
    process.env.INVITATION_TOKEN_SECRET = "test-invitation-token-secret";
  });

  it("generates secure hex tokens", () => {
    const token = generateInvitationToken();
    expect(token).toMatch(/^[a-f0-9]{64}$/);
  });

  it("produces deterministic hashes for the same token", async () => {
    const token = "a".repeat(64);

    const hashA = await hashInvitationToken(token);
    const hashB = await hashInvitationToken(token);

    expect(hashA).toBe(hashB);
    expect(hashA).toMatch(/^[a-f0-9]{64}$/);
  });

  it("produces different hashes for different tokens", async () => {
    const hashA = await hashInvitationToken("a".repeat(64));
    const hashB = await hashInvitationToken("b".repeat(64));

    expect(hashA).not.toBe(hashB);
  });

  it("rejects empty tokens", async () => {
    await expect(hashInvitationToken("   ")).rejects.toThrow(
      "Invalid invitation token"
    );
  });
});

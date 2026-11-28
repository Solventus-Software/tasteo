import { beforeEach, describe, expect, it } from "vitest";
import { createGuestToken, verifyGuestToken } from "../guestTokens";

describe("guestTokens", () => {
  beforeEach(() => {
    process.env.JWT_SECRET = "test-guest-token-secret";
  });

  it("creates and verifies a signed guest token", async () => {
    const token = await createGuestToken({
      session_id: "session_123",
      restaurant_id: "restaurant_456",
      table_id: "table_789",
      table_session_id: "table_session_001",
    });

    const payload = await verifyGuestToken(token);
    expect(payload.session_id).toBe("session_123");
    expect(payload.restaurant_id).toBe("restaurant_456");
    expect(payload.table_id).toBe("table_789");
    expect(payload.table_session_id).toBe("table_session_001");
    expect(typeof payload.iat).toBe("number");
    expect(typeof payload.exp).toBe("number");
  });

  it("rejects tampered signatures", async () => {
    const token = await createGuestToken({
      session_id: "session_123",
      restaurant_id: "restaurant_456",
    });

    // Corrupt the signature section (after the last dot) by reversing it,
    // which reliably invalidates the HMAC regardless of character values.
    const parts = token.split(".");
    parts[2] = parts[2].split("").reverse().join("");
    const tamperedToken = parts.join(".");

    await expect(verifyGuestToken(tamperedToken)).rejects.toThrow(
      "Invalid guest token"
    );
  });

  it("rejects expired tokens", async () => {
    const token = await createGuestToken(
      {
        session_id: "session_123",
        restaurant_id: "restaurant_456",
      },
      -1
    );

    await expect(verifyGuestToken(token)).rejects.toThrow("Guest session expired");
  });
});

import { ConvexError } from "convex/values";

export interface GuestTokenPayload {
  session_id: string;
  restaurant_id: string;
  table_id?: string;
  table_number?: string;
  table_session_id?: string;
  device_fingerprint_hash?: string;
  exp?: number;
  iat?: number;
}

const DEFAULT_GUEST_TOKEN_TTL_SECONDS = 24 * 60 * 60;

function getGuestTokenSecret(): string {
  const secret = process.env.JWT_SECRET ?? process.env.GUEST_JWT_SECRET;
  if (!secret) {
    throw new ConvexError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Guest token secret is not configured",
    });
  }
  return secret;
}

function toBase64Url(value: string): string {
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): string {
  const padded = value + "===".slice((value.length + 3) % 4);
  return atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return toBase64Url(binary);
}

function base64UrlToBytes(value: string): Uint8Array {
  const binary = fromBase64Url(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function importHmacKey(usages: KeyUsage[]): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(getGuestTokenSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    usages
  );
}

function getInvalidTokenError(): ConvexError<{ code: string; message: string }> {
  return new ConvexError({
    code: "BAD_REQUEST",
    message: "Invalid guest token",
  });
}

function validatePayload(payload: unknown): GuestTokenPayload {
  if (!payload || typeof payload !== "object") {
    throw getInvalidTokenError();
  }

  const data = payload as GuestTokenPayload;
  if (
    typeof data.session_id !== "string" ||
    data.session_id.trim() === "" ||
    typeof data.restaurant_id !== "string" ||
    data.restaurant_id.trim() === ""
  ) {
    throw getInvalidTokenError();
  }

  if (data.exp !== undefined && typeof data.exp !== "number") {
    throw getInvalidTokenError();
  }

  if (data.iat !== undefined && typeof data.iat !== "number") {
    throw getInvalidTokenError();
  }

  if (data.exp && data.exp <= Math.floor(Date.now() / 1000)) {
    throw new ConvexError({
      code: "UNAUTHORIZED",
      message: "Guest session expired",
    });
  }

  return data;
}

export async function createGuestToken(
  payload: Omit<GuestTokenPayload, "iat" | "exp"> &
    Partial<Pick<GuestTokenPayload, "iat" | "exp">>,
  ttlSeconds: number = DEFAULT_GUEST_TOKEN_TTL_SECONDS
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const iat = payload.iat ?? now;
  const exp = payload.exp ?? now + ttlSeconds;

  const tokenPayload: GuestTokenPayload = {
    ...payload,
    iat,
    exp,
  };

  const header = { alg: "HS256", typ: "JWT" };
  const encodedHeader = toBase64Url(JSON.stringify(header));
  const encodedPayload = toBase64Url(JSON.stringify(tokenPayload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const key = await importHmacKey(["sign"]);
  const signatureBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(signingInput)
  );
  const signature = bytesToBase64Url(new Uint8Array(signatureBuffer));

  return `${signingInput}.${signature}`;
}

export async function verifyGuestToken(token: string): Promise<GuestTokenPayload> {
  if (!token || typeof token !== "string") {
    throw getInvalidTokenError();
  }

  const parts = token.split(".");
  if (parts.length !== 3) {
    throw getInvalidTokenError();
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;

  let header: { alg?: string; typ?: string };
  let payload: GuestTokenPayload;
  try {
    header = JSON.parse(fromBase64Url(encodedHeader));
    payload = JSON.parse(fromBase64Url(encodedPayload));
  } catch {
    throw getInvalidTokenError();
  }

  if (header.alg !== "HS256" || header.typ !== "JWT") {
    throw getInvalidTokenError();
  }

  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = base64UrlToBytes(encodedSignature);
  const key = await importHmacKey(["verify"]);

  const isValid = await crypto.subtle.verify(
    "HMAC",
    key,
    signature,
    new TextEncoder().encode(signingInput)
  );

  if (!isValid) {
    throw getInvalidTokenError();
  }

  return validatePayload(payload);
}

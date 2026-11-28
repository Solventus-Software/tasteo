"use node";

/**
 * SMTP adapter. In its own file because it opens sockets, which only Convex's
 * Node runtime allows. Convex blocks port 25: use 465 or 587.
 */
import nodemailer from "nodemailer";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import type { EmailDelivery } from "./lib/email/types";

const TIMEOUT_MS = 15_000;

export const send = internalAction({
  args: {
    from: v.string(),
    to: v.array(v.string()),
    replyTo: v.optional(v.string()),
    subject: v.string(),
    html: v.string(),
  },
  handler: async (_ctx, message): Promise<EmailDelivery> => {
    const host = process.env.SMTP_HOST;
    if (!host) return { status: "failed", error: "SMTP_HOST is not set on the Convex deployment", fatal: true };
    const port = Number(process.env.SMTP_PORT || 587);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return { status: "failed", error: "SMTP_PORT is not a valid port", fatal: true };
    }
    const user = process.env.SMTP_USER;
    const transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      // Credentials never travel unencrypted.
      requireTLS: Boolean(user) && port !== 465,
      auth: user ? { user, pass: process.env.SMTP_PASSWORD ?? "" } : undefined,
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS,
    });
    try {
      const info = await transport.sendMail(message);
      return { status: "sent", messageId: info.messageId };
    } catch (error) {
      const { code, responseCode } = error as { code?: string; responseCode?: number };
      return {
        status: "failed",
        error: `SMTP: ${error instanceof Error ? error.message : String(error)}`.slice(0, 300),
        // 4xx replies and network errors may pass; refusals will not.
        fatal: responseCode !== undefined ? responseCode >= 500 : code === "EAUTH" || code === "EENVELOPE",
      };
    } finally {
      transport.close();
    }
  },
});

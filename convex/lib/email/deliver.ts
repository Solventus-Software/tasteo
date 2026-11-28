import { internal } from "../../_generated/api";
import type { ActionCtx } from "../../_generated/server";
import { ConfigurationError, emailProvider } from "../serviceConfig";
import { sendWithResend } from "./resend";
import type { EmailDelivery } from "./types";

/** Send through the configured provider. Never throws. */
export async function deliverEmail(
  ctx: Pick<ActionCtx, "runAction">,
  args: { to: string[]; subject: string; html: string }
): Promise<EmailDelivery> {
  try {
    const provider = emailProvider();
    if (provider === "none") return { status: "skipped" };

    // Resend lends a test sender; an SMTP server only accepts your own.
    const from = process.env.EMAIL_FROM || (provider === "resend" ? "Tasteo <onboarding@resend.dev>" : "");
    if (!from) throw new ConfigurationError("EMAIL_FROM is not set on the Convex deployment");
    const message = { ...args, from, replyTo: process.env.EMAIL_REPLY_TO || undefined };

    return provider === "smtp" ? await ctx.runAction(internal.emailSmtp.send, message) : await sendWithResend(message);
  } catch (error) {
    return {
      status: "failed",
      error: error instanceof Error ? error.message : String(error),
      fatal: error instanceof ConfigurationError,
    };
  }
}

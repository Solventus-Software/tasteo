import { ConvexError } from "convex/values";

/**
 * Which optional services this installation has. The only place that reads
 * their environment variables to decide it; everything else asks here.
 *
 * Without email, invitations are shared as links. Without Stripe, guests
 * cannot pay by card from their phone and nobody has to subscribe to a plan.
 */
export type EmailProvider = "resend" | "smtp" | "none";

/** A setting is wrong or missing: no retry can help. */
export class ConfigurationError extends Error {}

/** `EMAIL_PROVIDER`, or whichever provider has credentials. */
export function emailProvider(): EmailProvider {
  const chosen = process.env.EMAIL_PROVIDER?.trim().toLowerCase();
  if (chosen === "resend" || chosen === "smtp" || chosen === "none") return chosen;
  if (chosen) {
    throw new ConfigurationError(`EMAIL_PROVIDER "${chosen}" is not one of resend, smtp, none`);
  }
  if (process.env.RESEND_API_KEY) return "resend";
  if (process.env.SMTP_HOST) return "smtp";
  return "none";
}

export function emailEnabled(): boolean {
  try {
    return emailProvider() !== "none";
  } catch {
    // Misconfigured is not "off": sending fails and shows up in Jobs.
    return true;
  }
}

export function stripeEnabled(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

/**
 * Plans, limits and the subscription gate. They need Stripe;
 * `SUBSCRIPTIONS_ENABLED=false` keeps Stripe for guest payments only.
 */
export function subscriptionsEnabled(): boolean {
  return stripeEnabled() && process.env.SUBSCRIPTIONS_ENABLED?.trim().toLowerCase() !== "false";
}

/**
 * Performance and error telemetry, stored only in this installation's own
 * database (Admin → Technical). Off with `TELEMETRY_ENABLED=false` or the
 * `DO_NOT_TRACK=1` convention. Nothing is ever sent to the Tasteo authors.
 */
export function telemetryEnabled(): boolean {
  const off = (value: string | undefined) => ["0", "false", "off", "no"].includes(value?.trim().toLowerCase() ?? "");
  const on = (value: string | undefined) => ["1", "true", "yes"].includes(value?.trim().toLowerCase() ?? "");
  return !off(process.env.TELEMETRY_ENABLED) && !on(process.env.DO_NOT_TRACK);
}

export type FreeTier = "none" | "menu" | "full";

/**
 * What a restaurant gets without a subscription or granted early access.
 * `FREE_TIER`: `none` (it must subscribe), `menu` (the digital menu only; the
 * rest shows as early access) or `full` (everything). Unset: `none` while
 * plans are sold, `full` otherwise, which is how a self-hosted install works.
 */
export function freeTier(): FreeTier {
  const chosen = process.env.FREE_TIER?.trim().toLowerCase();
  if (chosen === "none" || chosen === "menu" || chosen === "full") return chosen;
  if (chosen) throw new ConfigurationError(`FREE_TIER "${chosen}" is not one of none, menu, full`);
  return subscriptionsEnabled() ? "none" : "full";
}

/**
 * Issuing invoices (simplified, full, rectifying, with a hash chain). Off
 * unless `INVOICING_ENABLED=true`: the module is not certified for Verifactu,
 * TicketBAI or any e-invoicing system, and whoever runs Tasteo is responsible
 * for their tax obligations. Receipts and bills that are not invoices work
 * either way.
 */
export function invoicingEnabled(): boolean {
  return ["1", "true", "yes", "on"].includes(process.env.INVOICING_ENABLED?.trim().toLowerCase() ?? "");
}

/** Throws INVOICING_DISABLED when this installation does not issue invoices. */
export function assertInvoicingEnabled(): void {
  if (!invoicingEnabled()) {
    throw new ConvexError({
      code: "INVOICING_DISABLED",
      message: "Invoicing is turned off on this installation (INVOICING_ENABLED).",
    });
  }
}

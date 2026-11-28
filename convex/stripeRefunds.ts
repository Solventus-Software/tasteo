/**
 * Stripe refunds. Scheduled by the Payments policy on RefundIssued; never
 * called by a client.
 */
import { v } from "convex/values";
import { internalAction } from "./lib/server";
import { internal } from "./_generated/api";

export const refundPaymentIntent = internalAction({
  args: {
    eventId: v.id("domain_events"),
    policy: v.string(),
    attempt: v.number(),
    paymentIntentId: v.string(),
    amountCents: v.number(),
  },
  handler: async (ctx, args) => {
    const fail = async (error: string, fatal: boolean) => {
      await ctx.runMutation(internal.domain.recordAsyncPolicyFailure, {
        eventId: args.eventId,
        policy: args.policy,
        attempt: args.attempt,
        error,
        fatal,
      });
      return { refunded: false as const, error };
    };

    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey) return fail("STRIPE_SECRET_KEY is not set on the Convex deployment", true);

    try {
      const response = await fetch("https://api.stripe.com/v1/refunds", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
          // One refund per fact, however many times the policy runs.
          "Idempotency-Key": `refund-${args.eventId}`,
        },
        body: new URLSearchParams({
          payment_intent: args.paymentIntentId,
          amount: String(args.amountCents),
          // Destination charge: pull the money back from the restaurant and
          // return the platform fee.
          reverse_transfer: "true",
          refund_application_fee: "true",
        }).toString(),
      });
      const body = (await response.json().catch(() => ({}))) as {
        id?: string;
        error?: { code?: string; message?: string };
      };
      if (response.ok) return { refunded: true as const, refundId: body.id };
      if (body.error?.code === "charge_already_refunded") return { refunded: true as const };
      const fatal = response.status >= 400 && response.status < 500 && response.status !== 429 && response.status !== 409;
      return fail(`Stripe responded ${response.status}: ${body.error?.message ?? "unknown error"}`, fatal);
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error), false);
    }
  },
});

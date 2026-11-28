/**
 * Payments policies (spec 6.2).
 *
 *   RefundIssued on Stripe money     → async: return it in Stripe
 *   UnexpectedPaymentCaptured        → async: return it in Stripe
 *
 * The fact commits first; the action retries with backoff and lands in
 * `policy_failures` if Stripe keeps refusing.
 */
import { internal } from "../../../_generated/api";
import { registerAsyncPolicy, type AsyncPolicy } from "../events";
import type { PaymentRecordedPayload, UnexpectedCapturePayload } from "./service";

export const STRIPE_REFUND_POLICY = "payments.refund-stripe";

const scheduleRefund = async (
  [ctx, event, meta]: Parameters<AsyncPolicy>,
  paymentIntentId: string,
  amountCents: number
) => {
  await ctx.scheduler.runAfter(0, internal.stripeRefunds.refundPaymentIntent, {
    eventId: event._id,
    policy: STRIPE_REFUND_POLICY,
    attempt: meta.attempt,
    paymentIntentId,
    amountCents,
  });
};

registerAsyncPolicy("RefundIssued", STRIPE_REFUND_POLICY, async (...args) => {
  const [ctx, event] = args;
  const refund = await ctx.db.get((event.payload as PaymentRecordedPayload).transactionId);
  const amountCents = -(refund?.charged_amount ?? 0);
  // Only refund rows of Stripe money carry the intent.
  if (!refund?.provider_reference || amountCents <= 0) return;
  await scheduleRefund(args, refund.provider_reference, amountCents);
});

registerAsyncPolicy("UnexpectedPaymentCaptured", STRIPE_REFUND_POLICY, async (...args) => {
  const { paymentIntentId, amountCents } = args[1].payload as UnexpectedCapturePayload;
  await scheduleRefund(args, paymentIntentId, amountCents);
});

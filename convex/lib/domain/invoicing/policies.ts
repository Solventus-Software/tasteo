/**
 * Invoicing policies (spec 6.6, 7):
 *   PaymentRecorded  → InvoiceIssued (when the restaurant can invoice)
 *   RefundIssued     → RectificativeIssued for the refunded order's open invoices
 *   PaymentReverted  → RectificativeIssued likewise
 *
 * Synchronous: the invoice commits with the payment or not at all.
 */
import type { Id } from "../../../_generated/dataModel";
import { registerSyncPolicy, type Actor } from "../events";
import type { PaymentRecordedPayload } from "../payments/service";
import { findOpenInvoicesForOrder, issueInvoiceForTransaction, issueRectificative } from "./service";

registerSyncPolicy("PaymentRecorded", "invoicing.issue-invoice", async (ctx, event) => {
  const payload = event.payload as PaymentRecordedPayload;
  if (payload.kind !== "payment" || payload.chargedCents <= 0) return;
  await issueInvoiceForTransaction(ctx, payload.transactionId, event.actor as Actor);
});

async function rectifyOrders(
  ctx: Parameters<Parameters<typeof registerSyncPolicy>[2]>[0],
  orderIds: Id<"orders">[],
  actor: Actor,
  reason: string,
  transactionId: Id<"session_payment_transactions">
) {
  for (const orderId of orderIds) {
    for (const invoice of await findOpenInvoicesForOrder(ctx, orderId)) {
      await issueRectificative(ctx, { invoiceId: invoice._id, reason, actor, transactionId });
    }
  }
}

registerSyncPolicy("RefundIssued", "invoicing.rectify-on-refund", async (ctx, event) => {
  const payload = event.payload as PaymentRecordedPayload;
  await rectifyOrders(ctx, payload.orderIds, event.actor as Actor, "Reembolso", payload.transactionId);
});

registerSyncPolicy("PaymentReverted", "invoicing.rectify-on-reversal", async (ctx, event) => {
  const payload = event.payload as PaymentRecordedPayload;
  await rectifyOrders(ctx, payload.orderIds, event.actor as Actor, "Pago anulado", payload.transactionId);
});

/**
 * Internal Mutations for Stripe Webhook Processing
 *
 * These mutations are called by the HTTP action handler for Stripe webhooks.
 * They are internal (not exposed to clients) and don't require user authentication
 * since they're called by the webhook handler after signature verification.
 *
 * Security: These functions are only accessible from other Convex functions
 * (marked as `internal`), not from external clients.
 */

import {
  computeOrderDueCents,
  markOrderItemsPaid,
  recordPayment,
  recordUnexpectedCapture,
  syncOrderSettlement,
  systemActor,
  transitionOrderStatus,
} from "./lib/domain";
import { tenancy } from "./lib/domain";
import type { Doc } from "./_generated/dataModel";
import type { MutationCtx } from "./lib/server";
import { internalMutation } from "./lib/server";
import { v } from "convex/values";
import { Id } from "./_generated/dataModel";
import {
} from "./invoices";
import { refreshSessionFinancialSummaryByOrderId } from "./lib/sessionSummary";
import {
  ensureCustomerExists,
  findSubscriptionId,
  handleInvoiceVoidedHandler,
  type MutationResult,
} from "./lib/stripeWebhookHelpers";

// =============================================================================
// Webhook Dedupe / Replay Defense
// =============================================================================

const STRIPE_ACTOR = systemActor("stripe.webhook");

/**
 * A Stripe-confirmed payment settles the whole order: lines paid, one ledger
 * row referencing the payment intent, payment_status projected (which also
 * emits OrderPaid and OrderCommitted).
 */
async function settleStripePaidOrder(
  ctx: MutationCtx,
  order: Doc<"orders">,
  args: { paymentMethodType: string; paymentIntentId?: string; amountReceivedCents?: number; now: number }
): Promise<void> {
  const method = toLedgerMethod(args.paymentMethodType);
  const due = await computeOrderDueCents(ctx, order);
  const received = args.amountReceivedCents ?? due;

  if (received < due) {
    // The bill grew after the guest paid: keep what arrived, the rest stays due.
    await recordPayment(ctx, {
      restaurantId: order.restaurant_id,
      sessionId: order.table_session_id,
      orderId: order._id,
      method,
      mode: "people",
      grossAllocatedCents: received,
      chargedCents: received,
      providerReference: args.paymentIntentId,
      allocations: [{ orderId: order._id, amountCents: received, sourceType: "fee", description: "Pago con tarjeta" }],
      actor: STRIPE_ACTOR,
    });
  } else {
    const total = order.total_amount ?? 0;
    const allocations = await markOrderItemsPaid(ctx, order, method, args.now);
    await recordPayment(ctx, {
      restaurantId: order.restaurant_id,
      sessionId: order.table_session_id,
      orderId: order._id,
      method,
      mode: "all",
      grossAllocatedCents: total,
      discountCents: Math.max(0, Math.min(order.discount_amount ?? 0, total)),
      chargedCents: due,
      providerReference: args.paymentIntentId,
      allocations,
      actor: STRIPE_ACTOR,
    });
    if (args.paymentIntentId) {
      await recordUnexpectedCapture(ctx, {
        order,
        paymentIntentId: args.paymentIntentId,
        cents: received - due,
        actor: STRIPE_ACTOR,
      });
    }
  }
  await syncOrderSettlement(ctx, { orderId: order._id, actor: STRIPE_ACTOR, paymentMethod: method });
  // A paid guest order is accepted without waiting for staff (decision D12).
  const settled = await ctx.db.get(order._id);
  if (settled?.status === "pending" && settled.payment_status === "paid") {
    await transitionOrderStatus(ctx, {
      orderId: order._id,
      to: "accepted",
      actor: STRIPE_ACTOR,
      reason: "paid",
    });
  }
}

/** One captured order: settle it, ignore a repeated delivery, or send the money back. */
async function applyCapture(
  ctx: MutationCtx,
  order: Doc<"orders">,
  args: { paymentMethodType: string; paymentIntentId: string; amountReceivedCents?: number; now: number }
): Promise<"settled" | "repeated" | "returned"> {
  const recorded = await ctx.db
    .query("session_payment_transactions")
    .withIndex("by_order_id", (q) => q.eq("order_id", order._id))
    .filter((q) => q.eq(q.field("provider_reference"), args.paymentIntentId))
    .first();
  if (recorded) return "repeated";

  if (order.payment_status !== "pending" || order.status === "cancelled") {
    const amount =
      args.amountReceivedCents ?? Math.max(0, (order.total_amount ?? 0) - (order.discount_amount ?? 0));
    await recordUnexpectedCapture(ctx, {
      order,
      paymentIntentId: args.paymentIntentId,
      cents: amount,
      actor: STRIPE_ACTOR,
    });
    return "returned";
  }

  await ctx.db.patch(order._id, {
    payment_method: toLedgerMethod(args.paymentMethodType),
    stripe_payment_intent_id: args.paymentIntentId,
    updated_at: args.now,
  });
  await settleStripePaidOrder(ctx, { ...order, stripe_payment_intent_id: args.paymentIntentId }, args);
  await refreshSessionFinancialSummaryByOrderId(ctx, order._id);
  return "settled";
}

/** Stripe method types (`card`, `link`, `revolut_pay`, ...) collapse to the ledger's three. */
function toLedgerMethod(type: string): "cash" | "card" | "digital" {
  return type === "cash" || type === "digital" ? type : "card";
}

export const registerWebhookEvent = internalMutation({
  args: {
    provider: v.union(v.literal("stripe"), v.literal("clerk")),
    eventId: v.string(),
    eventType: v.string(),
    eventCreatedAt: v.number(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();

    const existing = await ctx.db
      .query("processed_webhook_events")
      .withIndex("by_provider_and_event_id", (q) =>
        q.eq("provider", args.provider).eq("event_id", args.eventId)
      )
      .unique();

    if (existing) {
      const nextDeliveryCount = existing.delivery_count + 1;
      await ctx.db.patch(existing._id, {
        delivery_count: nextDeliveryCount,
        last_seen_at: now,
        updated_at: now,
      });

      const alreadyProcessed =
        existing.status === "processed" || existing.status === "ignored";

      return {
        alreadyProcessed,
        status: existing.status,
        deliveryCount: nextDeliveryCount,
      };
    }

    await ctx.db.insert("processed_webhook_events", {
      provider: args.provider,
      event_id: args.eventId,
      event_type: args.eventType,
      status: "processing",
      delivery_count: 1,
      first_seen_at: args.eventCreatedAt || now,
      last_seen_at: now,
      created_at: now,
      updated_at: now,
    });

    return {
      alreadyProcessed: false,
      status: "processing",
      deliveryCount: 1,
    };
  },
});

export const finalizeWebhookEvent = internalMutation({
  args: {
    provider: v.union(v.literal("stripe"), v.literal("clerk")),
    eventId: v.string(),
    status: v.union(
      v.literal("processed"),
      v.literal("failed"),
      v.literal("ignored")
    ),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();

    const existing = await ctx.db
      .query("processed_webhook_events")
      .withIndex("by_provider_and_event_id", (q) =>
        q.eq("provider", args.provider).eq("event_id", args.eventId)
      )
      .unique();

    if (!existing) {
      await ctx.db.insert("processed_webhook_events", {
        provider: args.provider,
        event_id: args.eventId,
        event_type: "unknown",
        status: args.status,
        delivery_count: 1,
        first_seen_at: now,
        last_seen_at: now,
        processed_at:
          args.status === "processed" || args.status === "ignored"
            ? now
            : undefined,
        last_error: args.status === "processed" ? undefined : args.error,
        created_at: now,
        updated_at: now,
      });
      return { success: true };
    }

    await ctx.db.patch(existing._id, {
      status: args.status,
      processed_at:
        args.status === "processed" || args.status === "ignored"
          ? now
          : undefined,
      last_error: args.status === "processed" ? undefined : args.error,
      last_seen_at: now,
      updated_at: now,
    });

    return { success: true };
  },
});

// =============================================================================
// Payment Intent Handlers
// =============================================================================

/**
 * Handle payment_intent.succeeded webhook.
 * Updates order payment status to 'paid'.
 */
export const handlePaymentIntentSucceeded = internalMutation({
  args: {
    paymentIntentId: v.string(),
    metadata: v.any(),
    paymentMethodType: v.string(),
    amountReceived: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<MutationResult> => {
    const metadata = args.metadata as Record<string, string>;
    const orderType = metadata.order_type;

    // Only handle guest orders
    if (orderType !== "guest_order" && orderType !== "guest_order_payment") {
      return { success: true };
    }

    const now = Date.now();

    // Errors propagate on purpose: the mutation rolls back, the webhook answers
    // 500 and Stripe retries, so a captured payment is never lost silently.
    const isMultiple = orderType === "guest_order_payment" && Boolean(metadata.order_ids);
    const rawIds = isMultiple ? metadata.order_ids.split(",") : [metadata.order_id ?? ""];
    // Amount captured per order, aligned with order_ids.
    const amounts = (metadata.order_amounts ?? "").split(",").map(Number);

    let settledRestaurant: Id<"restaurants"> | undefined;
    for (const [index, rawId] of rawIds.entries()) {
      const orderId = ctx.db.normalizeId("orders", rawId.trim());
      const order = orderId ? await ctx.db.get(orderId) : null;
      if (!order) {
        if (rawId.trim()) console.error(`[WEBHOOK] Order ${rawId} of payment ${args.paymentIntentId} not found`);
        continue;
      }
      const amountReceivedCents =
        rawIds.length === 1
          ? args.amountReceived
          : Number.isInteger(amounts[index]) && amounts[index] > 0
            ? amounts[index]
            : undefined;
      const outcome = await applyCapture(ctx, order, {
        paymentMethodType: args.paymentMethodType,
        paymentIntentId: args.paymentIntentId,
        amountReceivedCents,
        now,
      });
      if (outcome === "settled") settledRestaurant = order.restaurant_id;
    }

    if (metadata.customer_email && settledRestaurant) {
      await ensureCustomerExists(ctx, metadata.customer_email, settledRestaurant);
    }

    // Invoices are issued by the Invoicing policy on PaymentRecorded.
    return { success: true };
  },
});

/**
 * Handle payment_intent.amount_capturable_updated webhook.
 * Marks payment as authorized (not yet captured).
 */
export const handlePaymentIntentAuthorized = internalMutation({
  args: {
    paymentIntentId: v.string(),
    metadata: v.any(),
    status: v.string(),
  },
  handler: async (ctx, args): Promise<MutationResult> => {
    // Only handle if status is requires_capture
    if (args.status !== "requires_capture") {
      return { success: true };
    }

    const metadata = args.metadata as Record<string, string>;
    const orderType = metadata.order_type;

    if (orderType !== "guest_order" && orderType !== "guest_order_payment") {
      return { success: true };
    }

    const now = Date.now();

    // Handle multiple orders
    if (orderType === "guest_order_payment" && metadata.order_ids) {
      const orderIds = metadata.order_ids.split(",").filter((id: string) => id.trim());

      let updatedCount = 0;
      for (const orderId of orderIds) {
        try {
          const normalizedId = ctx.db.normalizeId("orders", orderId.trim());
          const order = normalizedId ? await ctx.db.get(normalizedId) : null;
          if (order && order.payment_status === "pending") {
            // Note: "authorized" is not in our schema, so we keep it as pending
            // but add the payment intent ID
            await ctx.db.patch(order._id, {
              stripe_payment_intent_id: args.paymentIntentId,
              updated_at: now,
            });
            updatedCount++;
          }
        } catch (error) {
          console.error(`Error updating order ${orderId}:`, error);
          throw error;
        }
      }
      return { success: true };
    }

    // Handle single order
    if (!metadata.order_id) {
      return { success: true };
    }

    try {
      const normalizedId = ctx.db.normalizeId("orders", metadata.order_id);
      const order = normalizedId ? await ctx.db.get(normalizedId) : null;
      if (order && order.payment_status === "pending") {
        await ctx.db.patch(order._id, {
          stripe_payment_intent_id: args.paymentIntentId,
          updated_at: now,
        });
      }
      return { success: true };
    } catch (error) {
      console.error("Error updating order:", error);
      throw error; // roll back; the webhook answers 500 and Stripe retries
    }
  },
});

// =============================================================================
// Checkout Session Handlers
// =============================================================================

/**
 * Handle checkout.session.completed webhook.
 */
export const handleCheckoutSessionCompleted = internalMutation({
  args: {
    sessionId: v.string(),
    paymentStatus: v.string(),
    metadata: v.any(),
    paymentIntentId: v.union(v.string(), v.null()),
    customerDetails: v.union(
      v.object({
        name: v.optional(v.string()),
        email: v.optional(v.string()),
        phone: v.optional(v.string()),
      }),
      v.null()
    ),
  },
  handler: async (ctx, args): Promise<MutationResult> => {
    const metadata = args.metadata as Record<string, string>;

    // Only handle guest orders
    if (metadata.order_type !== "guest_order") {
      return { success: true };
    }

    // Only process if payment is complete
    if (args.paymentStatus !== "paid" || !metadata.order_id) {
      return { success: true };
    }

    const now = Date.now();

    const orderId = ctx.db.normalizeId("orders", metadata.order_id);
    const order = orderId ? await ctx.db.get(orderId) : null;
    if (!order) {
      console.error(`[WEBHOOK] Order ${metadata.order_id} of checkout ${args.sessionId} not found`);
      return { success: true };
    }

    if (order.payment_status === "pending") {
      await ctx.db.patch(order._id, {
        customer_name: args.customerDetails?.name ?? undefined,
        customer_email: args.customerDetails?.email ?? undefined,
        customer_phone: args.customerDetails?.phone ?? undefined,
        updated_at: now,
      });
    }
    await applyCapture(ctx, (await ctx.db.get(order._id))!, {
      paymentMethodType: "card",
      paymentIntentId: args.paymentIntentId ?? args.sessionId,
      now,
    });

    // Invoices are issued by the Invoicing policy on PaymentRecorded.
    return { success: true };
  },
});

// =============================================================================
// Subscription Handlers
// =============================================================================

/**
 * Handle customer.subscription.created webhook.
 */
export const handleSubscriptionCreated = internalMutation({
  args: {
    subscriptionId: v.string(),
    customerId: v.string(),
    status: v.string(),
    metadata: v.any(),
    currentPeriodStart: v.optional(v.number()),
    currentPeriodEnd: v.optional(v.number()),
    trialStart: v.optional(v.union(v.number(), v.null())),
    trialEnd: v.optional(v.union(v.number(), v.null())),
    items: v.array(v.any()),
  },
  handler: async (ctx, args): Promise<MutationResult> => {
    const metadata = args.metadata as Record<string, string>;
    const restaurantId = ctx.db.normalizeId("restaurants", metadata.restaurant_id ?? "");
    const planId = ctx.db.normalizeId("subscription_plans", metadata.plan_id ?? "");

    if (!restaurantId || !planId) {
      return { success: true, ignored: "subscription without Tasteo metadata" };
    }

    // Verify plan exists
    const plan = await ctx.db.get(planId);
    if (!plan) {
      return { success: true, ignored: `plan ${planId} is not in this deployment` };
    }

    const now = Date.now();
    const item = args.items[0] as { current_period_start?: number; current_period_end?: number } | undefined;

    try {
      const fields = {
        restaurant_id: restaurantId,
        subscription_plan_id: planId,
        stripe_subscription_id: args.subscriptionId,
        stripe_customer_id: args.customerId,
        status: args.status as "active" | "trialing" | "past_due" | "canceled" | "unpaid" | "incomplete" | "incomplete_expired" | "paused",
        current_period_start: item?.current_period_start
          ? new Date(item.current_period_start * 1000).toISOString()
          : undefined,
        current_period_end: item?.current_period_end
          ? new Date(item.current_period_end * 1000).toISOString()
          : undefined,
        trial_start: args.trialStart
          ? new Date(args.trialStart * 1000).toISOString()
          : undefined,
        trial_end: args.trialEnd
          ? new Date(args.trialEnd * 1000).toISOString()
          : undefined,
        updated_at: now,
      };

      // The return page and the webhook both report the same subscription, in
      // either order.
      const existing = await ctx.db
        .query("restaurant_subscriptions")
        .withIndex("by_stripe_subscription_id", (q) =>
          q.eq("stripe_subscription_id", args.subscriptionId)
        )
        .first();
      if (existing) {
        await ctx.db.patch(existing._id, fields);
      } else {
        await ctx.db.insert("restaurant_subscriptions", { ...fields, created_at: now });
      }

      await tenancy.applySubscriptionAccess(ctx, restaurantId);
      return { success: true };
    } catch (error) {
      console.error("Error creating subscription record:", error);
      throw error; // roll back; the webhook answers 500 and Stripe retries
    }
  },
});

/**
 * Handle customer.subscription.updated webhook.
 */
export const handleSubscriptionUpdated = internalMutation({
  args: {
    subscriptionId: v.string(),
    status: v.string(),
    currentPeriodStart: v.optional(v.number()),
    currentPeriodEnd: v.optional(v.number()),
    trialStart: v.optional(v.union(v.number(), v.null())),
    trialEnd: v.optional(v.union(v.number(), v.null())),
    canceledAt: v.optional(v.union(v.number(), v.null())),
    items: v.array(v.any()),
  },
  handler: async (ctx, args): Promise<MutationResult> => {
    // Find subscription by Stripe ID
    const subscription = await ctx.db
      .query("restaurant_subscriptions")
      .withIndex("by_stripe_subscription_id", (q) =>
        q.eq("stripe_subscription_id", args.subscriptionId)
      )
      .unique();

    if (!subscription) {
      return { success: true, missing: `subscription ${args.subscriptionId}` };
    }

    const now = Date.now();
    const item = args.items[0] as { price?: { id: string }; current_period_start?: number; current_period_end?: number } | undefined;

    // Look up new plan ID by Stripe price ID
    let newPlanId: Id<"subscription_plans"> | undefined;
    let newPlan: { _id: Id<"subscription_plans">; name: string; unit_amount: number } | null = null;
    if (item?.price?.id) {
      const plan = await ctx.db
        .query("subscription_plans")
        .withIndex("by_stripe_price_id", (q) => q.eq("stripe_price_id", item.price!.id))
        .unique();
      if (plan) {
        newPlanId = plan._id;
        newPlan = plan;
      }
    }

    // Check for plan change (upgrade/downgrade)
    const currentPlan = await ctx.db.get(subscription.subscription_plan_id);
    if (newPlan && currentPlan && newPlan._id !== currentPlan._id) {
      const isDowngrade = newPlan.unit_amount < currentPlan.unit_amount;

      // Log downgrade specifically for monitoring
      if (isDowngrade) {
      }
    }

    try {
      // Convex rejects null in optional fields; undefined clears the field.
      const updates: Record<string, unknown> = {
        status: args.status,
        current_period_start: item?.current_period_start
          ? new Date(item.current_period_start * 1000).toISOString()
          : undefined,
        current_period_end: item?.current_period_end
          ? new Date(item.current_period_end * 1000).toISOString()
          : undefined,
        trial_start: args.trialStart
          ? new Date(args.trialStart * 1000).toISOString()
          : undefined,
        trial_end: args.trialEnd
          ? new Date(args.trialEnd * 1000).toISOString()
          : undefined,
        canceled_at: args.canceledAt
          ? new Date(args.canceledAt * 1000).toISOString()
          : undefined,
        updated_at: now,
      };

      if (newPlanId) {
        updates.subscription_plan_id = newPlanId;
      }

      await ctx.db.patch(subscription._id, updates);

      await tenancy.applySubscriptionAccess(ctx, subscription.restaurant_id);
      return { success: true };
    } catch (error) {
      console.error("Error updating subscription:", error);
      throw error; // roll back; the webhook answers 500 and Stripe retries
    }
  },
});

/**
 * Handle customer.subscription.deleted webhook.
 */
export const handleSubscriptionDeleted = internalMutation({
  args: {
    subscriptionId: v.string(),
  },
  handler: async (ctx, args): Promise<MutationResult> => {
    // Find subscription by Stripe ID
    const subscription = await ctx.db
      .query("restaurant_subscriptions")
      .withIndex("by_stripe_subscription_id", (q) =>
        q.eq("stripe_subscription_id", args.subscriptionId)
      )
      .unique();

    if (!subscription) {
      return { success: true, missing: `subscription ${args.subscriptionId}` };
    }

    const now = Date.now();

    try {
      await ctx.db.patch(subscription._id, {
        status: "canceled",
        canceled_at: new Date().toISOString(),
        updated_at: now,
      });

      await tenancy.applySubscriptionAccess(ctx, subscription.restaurant_id);
      return { success: true };
    } catch (error) {
      console.error("Error canceling subscription:", error);
      throw error; // roll back; the webhook answers 500 and Stripe retries
    }
  },
});

// =============================================================================
// Invoice Handlers
// =============================================================================

/**
 * Handle invoice.created, invoice.finalized, invoice.updated webhooks.
 */
export const handleInvoiceUpsert = internalMutation({
  args: {
    invoiceId: v.string(),
    subscriptionId: v.union(v.string(), v.null()),
    customerId: v.string(),
    status: v.string(),
    amountDue: v.optional(v.number()),
    amountPaid: v.optional(v.number()),
    currency: v.optional(v.string()),
    invoicePdf: v.union(v.string(), v.null()),
    hostedInvoiceUrl: v.union(v.string(), v.null()),
    invoiceNumber: v.union(v.string(), v.null()),
    periodStart: v.optional(v.number()),
    periodEnd: v.optional(v.number()),
    dueDate: v.optional(v.union(v.number(), v.null())),
    paidAt: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args): Promise<MutationResult> => {
    // Find subscription
    const subscriptionId = await findSubscriptionId(ctx, args.subscriptionId, args.customerId);
    if (!subscriptionId) {
      return { success: true, missing: `subscription for invoice ${args.invoiceId}` };
    }

    const now = Date.now();

    // Check if invoice already exists
    const existingInvoice = await ctx.db
      .query("subscription_invoices")
      .withIndex("by_stripe_invoice_id", (q) => q.eq("stripe_invoice_id", args.invoiceId))
      .unique();

    try {
      const invoiceData = {
        restaurant_subscription_id: subscriptionId,
        stripe_invoice_id: args.invoiceId,
        amount_due: args.amountDue || 0,
        amount_paid: args.amountPaid || 0,
        currency: (args.currency || "eur").toUpperCase(),
        status: args.status as "draft" | "open" | "paid" | "uncollectible" | "void",
        invoice_pdf: args.invoicePdf ?? undefined,
        hosted_invoice_url: args.hostedInvoiceUrl ?? undefined,
        invoice_number: args.invoiceNumber ?? undefined,
        billing_period_start: args.periodStart
          ? new Date(args.periodStart * 1000).toISOString()
          : undefined,
        billing_period_end: args.periodEnd
          ? new Date(args.periodEnd * 1000).toISOString()
          : undefined,
        due_date: args.dueDate
          ? new Date(args.dueDate * 1000).toISOString()
          : undefined,
        paid_at: args.paidAt
          ? new Date(args.paidAt * 1000).toISOString()
          : undefined,
        updated_at: now,
      };

      if (existingInvoice) {
        await ctx.db.patch(existingInvoice._id, invoiceData);
      } else {
        await ctx.db.insert("subscription_invoices", {
          ...invoiceData,
          created_at: now,
        });
      }
      return { success: true };
    } catch (error) {
      console.error("Error upserting invoice:", error);
      throw error; // roll back; the webhook answers 500 and Stripe retries
    }
  },
});

/**
 * Handle invoice.paid and invoice.payment_succeeded webhooks.
 */
export const handleInvoicePaid = internalMutation({
  args: {
    invoiceId: v.string(),
    subscriptionId: v.union(v.string(), v.null()),
    customerId: v.string(),
    amountDue: v.optional(v.number()),
    amountPaid: v.optional(v.number()),
    currency: v.optional(v.string()),
    invoicePdf: v.union(v.string(), v.null()),
    hostedInvoiceUrl: v.union(v.string(), v.null()),
    invoiceNumber: v.union(v.string(), v.null()),
    periodStart: v.optional(v.number()),
    periodEnd: v.optional(v.number()),
    startingBalance: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<MutationResult> => {
    const subscriptionId = await findSubscriptionId(ctx, args.subscriptionId, args.customerId);
    if (!subscriptionId) {
      return { success: true, missing: `subscription for invoice ${args.invoiceId}` };
    }

    const now = Date.now();

    // Check if invoice already exists
    const existingInvoice = await ctx.db
      .query("subscription_invoices")
      .withIndex("by_stripe_invoice_id", (q) => q.eq("stripe_invoice_id", args.invoiceId))
      .unique();

    try {
      const invoiceData = {
        restaurant_subscription_id: subscriptionId,
        stripe_invoice_id: args.invoiceId,
        amount_due: args.amountDue || 0,
        amount_paid: args.amountPaid || 0,
        currency: (args.currency || "eur").toUpperCase(),
        status: "paid" as const,
        invoice_pdf: args.invoicePdf ?? undefined,
        hosted_invoice_url: args.hostedInvoiceUrl ?? undefined,
        invoice_number: args.invoiceNumber ?? undefined,
        billing_period_start: args.periodStart
          ? new Date(args.periodStart * 1000).toISOString()
          : undefined,
        billing_period_end: args.periodEnd
          ? new Date(args.periodEnd * 1000).toISOString()
          : undefined,
        starting_balance: args.startingBalance,
        paid_at: new Date().toISOString(),
        updated_at: now,
      };

      if (existingInvoice) {
        await ctx.db.patch(existingInvoice._id, invoiceData);
      } else {
        await ctx.db.insert("subscription_invoices", {
          ...invoiceData,
          created_at: now,
        });
      }
      return { success: true };
    } catch (error) {
      console.error("Error recording paid invoice:", error);
      throw error; // roll back; the webhook answers 500 and Stripe retries
    }
  },
});

/**
 * Handle invoice.payment_failed webhook.
 */
export const handleInvoicePaymentFailed = internalMutation({
  args: {
    invoiceId: v.string(),
    subscriptionId: v.union(v.string(), v.null()),
    customerId: v.string(),
    amountDue: v.optional(v.number()),
    currency: v.optional(v.string()),
    invoicePdf: v.union(v.string(), v.null()),
    hostedInvoiceUrl: v.union(v.string(), v.null()),
    invoiceNumber: v.union(v.string(), v.null()),
    periodStart: v.optional(v.number()),
    periodEnd: v.optional(v.number()),
    dueDate: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args): Promise<MutationResult> => {
    const subscriptionId = await findSubscriptionId(ctx, args.subscriptionId, args.customerId);
    if (!subscriptionId) {
      return { success: true, missing: `subscription for invoice ${args.invoiceId}` };
    }

    const now = Date.now();

    // Check if invoice already exists
    const existingInvoice = await ctx.db
      .query("subscription_invoices")
      .withIndex("by_stripe_invoice_id", (q) => q.eq("stripe_invoice_id", args.invoiceId))
      .unique();

    try {
      const invoiceData = {
        restaurant_subscription_id: subscriptionId,
        stripe_invoice_id: args.invoiceId,
        amount_due: args.amountDue || 0,
        amount_paid: 0,
        currency: (args.currency || "eur").toUpperCase(),
        status: "open" as const,
        invoice_pdf: args.invoicePdf ?? undefined,
        hosted_invoice_url: args.hostedInvoiceUrl ?? undefined,
        invoice_number: args.invoiceNumber ?? undefined,
        billing_period_start: args.periodStart
          ? new Date(args.periodStart * 1000).toISOString()
          : undefined,
        billing_period_end: args.periodEnd
          ? new Date(args.periodEnd * 1000).toISOString()
          : undefined,
        due_date: args.dueDate
          ? new Date(args.dueDate * 1000).toISOString()
          : undefined,
        updated_at: now,
      };

      if (existingInvoice) {
        await ctx.db.patch(existingInvoice._id, invoiceData);
      } else {
        await ctx.db.insert("subscription_invoices", {
          ...invoiceData,
          created_at: now,
        });
      }
      return { success: true };
    } catch (error) {
      console.error("Error recording failed invoice:", error);
      throw error; // roll back; the webhook answers 500 and Stripe retries
    }
  },
});

/**
 * Handle invoice.voided webhook.
 */
export const handleInvoiceVoided = internalMutation({
  args: {
    invoiceId: v.string(),
  },
  handler: handleInvoiceVoidedHandler,
});

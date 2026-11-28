/**
 * Convex HTTP Router
 *
 * Defines HTTP endpoints for webhooks (Clerk, Stripe) that don't use
 * Convex's standard function invocation. These endpoints receive raw
 * HTTP requests from external services.
 *
 * @see https://docs.convex.dev/functions/http-actions
 */

import { httpRouter } from "convex/server";
import { httpAction } from "./lib/server";
import { internal } from "./_generated/api";
import { Webhook } from "svix";
import Stripe from "stripe";
import type { MutationResult } from "./lib/stripeWebhookHelpers";

const http = httpRouter();

// =============================================================================
// Clerk Webhook Handler
// =============================================================================

/**
 * Clerk webhook endpoint.
 *
 * Receives user lifecycle events from Clerk:
 * - user.created: Create user in Convex
 * - user.updated: Update user in Convex
 * - user.deleted: Delete user from Convex
 *
 * Uses Svix for signature verification.
 *
 * @route POST /clerk/webhook
 */
http.route({
  path: "/clerk/webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {

    // Get webhook secret from environment
    const webhookSecret = process.env.CLERK_WEBHOOK_SECRET;
    if (!webhookSecret) {
      console.error("❌ CLERK_WEBHOOK_SECRET is not set");
      return new Response(
        JSON.stringify({ error: "Webhook secret not configured" }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    // Get Svix headers for signature verification
    const svixId = request.headers.get("svix-id");
    const svixTimestamp = request.headers.get("svix-timestamp");
    const svixSignature = request.headers.get("svix-signature");

    if (!svixId || !svixTimestamp || !svixSignature) {
      console.error("❌ Missing Svix headers");
      return new Response(
        JSON.stringify({ error: "Missing webhook signature headers" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Parse request body
    const bodyText = await request.text();
    let body: ClerkWebhookPayload;

    try {
      body = JSON.parse(bodyText) as ClerkWebhookPayload;
    } catch {
      console.error("❌ Invalid JSON body");
      return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Verify Svix signature
    const webhook = new Webhook(webhookSecret);

    try {
      webhook.verify(bodyText, {
        "svix-id": svixId,
        "svix-timestamp": svixTimestamp,
        "svix-signature": svixSignature,
      });
    } catch (err) {
      console.error("❌ Webhook signature verification failed:", err);
      return new Response(
        JSON.stringify({ error: "Invalid webhook signature" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Replay guard shared with Stripe (spec 6.7): the Svix id is the delivery id.
    const registration = await ctx.runMutation(internal.stripeWebhook.registerWebhookEvent, {
      provider: "clerk",
      eventId: svixId,
      eventType: body.type,
      eventCreatedAt: Number(svixTimestamp) * 1000 || Date.now(),
    });
    if (registration.alreadyProcessed) {
      return new Response(JSON.stringify({ received: true, deduped: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    let clerkFinalStatus: "processed" | "ignored" = "processed";

    // Process webhook event
    try {
      switch (body.type) {
        case "user.created": {
          const legalAcceptanceRaw =
            body.data.unsafe_metadata?.legalAcceptance;
          const legalAcceptance =
            legalAcceptanceRaw &&
            typeof legalAcceptanceRaw === "object" &&
            typeof (legalAcceptanceRaw as Record<string, unknown>).policyVersion === "string" &&
            typeof (legalAcceptanceRaw as Record<string, unknown>).locale === "string" &&
            typeof (legalAcceptanceRaw as Record<string, unknown>).sourceFlow === "string" &&
            typeof (legalAcceptanceRaw as Record<string, unknown>).legalTextChecksum === "string"
              ? {
                  accepted:
                    (legalAcceptanceRaw as Record<string, unknown>).accepted ===
                    true,
                  policyVersion: String(
                    (legalAcceptanceRaw as Record<string, unknown>).policyVersion
                  ),
                  locale: String(
                    (legalAcceptanceRaw as Record<string, unknown>).locale
                  ),
                  sourceFlow: String(
                    (legalAcceptanceRaw as Record<string, unknown>).sourceFlow
                  ),
                  legalTextChecksum: String(
                    (legalAcceptanceRaw as Record<string, unknown>).legalTextChecksum
                  ),
                  acceptedAt:
                    typeof (legalAcceptanceRaw as Record<string, unknown>)
                      .acceptedAt === "number"
                      ? (legalAcceptanceRaw as Record<string, unknown>)
                          .acceptedAt as number
                      : Date.now(),
                  metadata:
                    typeof (legalAcceptanceRaw as Record<string, unknown>)
                      .metadata === "object"
                      ? (legalAcceptanceRaw as Record<string, unknown>)
                          .metadata
                      : undefined,
                }
              : null;

          const result = await ctx.runMutation(internal.clerkWebhook.createUser, {
            clerkId: body.data.id,
            email: body.data.email_addresses[0]?.email_address || "",
            firstName: body.data.first_name || "",
            lastName: body.data.last_name || "",
            phone:
              (body.data.public_metadata?.phone as string | undefined) ||
              body.data.phone_numbers[0]?.phone_number ||
              null,
            avatarUrl:
              (body.data.public_metadata?.avatar_url as string | undefined) ||
              body.data.image_url ||
              null,
            invitationToken:
              typeof body.data.unsafe_metadata?.invitationToken === "string"
                ? body.data.unsafe_metadata.invitationToken
                : null,
            legalAcceptance,
          });

          if (!result.success) {
            console.error("❌ User creation failed:", result.error);
            return new Response(
              JSON.stringify({
                error: result.error,
                code: result.code,
                details: result.details,
              }),
              {
                status: result.code === "DUPLICATE_EMAIL" ? 409 : 500,
                headers: { "Content-Type": "application/json" },
              }
            );
          }
          break;
        }

        case "user.updated": {
          const result = await ctx.runMutation(internal.clerkWebhook.updateUser, {
            clerkId: body.data.id,
            email: body.data.email_addresses[0]?.email_address || "",
            firstName: body.data.first_name || null,
            lastName: body.data.last_name || null,
            phone:
              (body.data.public_metadata?.phone as string | undefined) ||
              body.data.phone_numbers[0]?.phone_number ||
              null,
            avatarUrl:
              (body.data.public_metadata?.avatar_url as string | undefined) ||
              body.data.image_url ||
              null,
          });

          if (!result.success) {
            console.error("❌ User update failed:", result.error);
            return new Response(
              JSON.stringify({ error: result.error }),
              { status: 500, headers: { "Content-Type": "application/json" } }
            );
          }
          break;
        }

        case "user.deleted": {
          const result = await ctx.runMutation(internal.clerkWebhook.deleteUser, {
            clerkId: body.data.id,
          });

          if (!result.success) {
            console.error("❌ User deletion failed:", result.error);
            return new Response(
              JSON.stringify({ error: result.error }),
              { status: 500, headers: { "Content-Type": "application/json" } }
            );
          }
          break;
        }

        default:
          clerkFinalStatus = "ignored";
      }
    } catch (error) {
      console.error("❌ Error processing Clerk webhook:", error);
      try {
        await ctx.runMutation(internal.stripeWebhook.finalizeWebhookEvent, {
          provider: "clerk",
          eventId: svixId,
          status: "failed",
          error: error instanceof Error ? error.message : String(error),
        });
      } catch (finalizeError) {
        console.error("❌ Failed to record Clerk webhook failure:", finalizeError);
      }
      return new Response(
        JSON.stringify({
          error: "Webhook processing error",
          details: error instanceof Error ? error.message : String(error),
        }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    await ctx.runMutation(internal.stripeWebhook.finalizeWebhookEvent, {
      provider: "clerk",
      eventId: svixId,
      status: clerkFinalStatus,
    });
    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }),
});

// =============================================================================
// Type Definitions for Clerk Webhooks
// =============================================================================

interface ClerkEmailAddress {
  email_address: string;
  id: string;
  verification?: {
    status: string;
    strategy: string;
  };
}

interface ClerkPhoneNumber {
  phone_number: string;
  id: string;
}

interface ClerkUserData {
  id: string;
  email_addresses: ClerkEmailAddress[];
  phone_numbers: ClerkPhoneNumber[];
  first_name: string | null;
  last_name: string | null;
  image_url: string | null;
  public_metadata?: Record<string, unknown>;
  unsafe_metadata?: Record<string, unknown>;
}

interface ClerkWebhookPayload {
  type: "user.created" | "user.updated" | "user.deleted";
  data: ClerkUserData;
}

// =============================================================================
// Stripe Webhook Handler
// =============================================================================

/**
 * Stripe webhook endpoint.
 *
 * Receives payment and subscription events from Stripe:
 * - payment_intent.succeeded: Update order payment status
 * - payment_intent.amount_capturable_updated: Mark payment as authorized
 * - checkout.session.completed: Handle checkout completion
 * - customer.subscription.created/updated/deleted: Subscription lifecycle
 * - invoice.*: Invoice tracking
 *
 * Uses Stripe signature verification.
 *
 * @route POST /stripe/webhook
 */
/** How long an event may wait for the record it points at before it is ignored. */
const STRIPE_MISSING_RECORD_RETRY_MS = 60 * 60 * 1000;

class StripeRetryLater extends Error {}

http.route({
  path: "/stripe/webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    // Each Stripe endpoint signs with its own secret: one for the platform
    // account's events, an optional second one for connected accounts.
    const webhookSecrets = [
      process.env.STRIPE_WEBHOOK_SECRET,
      process.env.STRIPE_CONNECT_WEBHOOK_SECRET,
    ].filter((secret): secret is string => Boolean(secret));

    if (webhookSecrets.length === 0) {
      console.error("❌ STRIPE_WEBHOOK_SECRET is not set");
      return new Response(
        JSON.stringify({ error: "Webhook secret not configured" }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    // Get Stripe signature header
    const signature = request.headers.get("stripe-signature");

    if (!signature) {
      console.error("❌ Missing stripe-signature header");
      return new Response(
        JSON.stringify({ error: "Missing signature" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Get request body
    const bodyText = await request.text();

    // Verify Stripe signature using Stripe SDK
    let event: Stripe.Event | undefined;
    let verifyError: unknown;
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "", {
      apiVersion: "2025-08-27.basil",
    });
    for (const secret of webhookSecrets) {
      try {
        // Convex runs on Web Crypto, where only the async check works.
        event = await stripe.webhooks.constructEventAsync(bodyText, signature, secret);
        break;
      } catch (err) {
        verifyError = err;
      }
    }
    if (!event) {
      const errorMessage = verifyError instanceof Error ? verifyError.message : "Unknown error";
      console.error("❌ Stripe signature verification failed:", errorMessage);

      return new Response(
        JSON.stringify({
          error: "Invalid signature",
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const registration = await ctx.runMutation(
      internal.stripeWebhook.registerWebhookEvent,
      {
        provider: "stripe",
        eventId: event.id,
        eventType: event.type,
        eventCreatedAt: (event.created ?? Math.floor(Date.now() / 1000)) * 1000,
      }
    );

    if (registration.alreadyProcessed) {
      return new Response(JSON.stringify({ received: true, deduped: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    let finalStatus: "processed" | "ignored" = "processed";
    let note: string | undefined;
    const eventAgeMs = Date.now() - (event.created ?? 0) * 1000;
    // A failed handler throws: the event is recorded as failed, Stripe gets a
    // 500 and retries it later. Stripe does not order events, so a record the
    // event points at (an invoice's subscription) may simply not exist yet;
    // that is retried for a while, then recorded as ignored.
    const settle = (result: MutationResult) => {
      if (!result.success) throw new Error(result.error ?? "Webhook handler failed");
      if (result.missing) {
        if (eventAgeMs < STRIPE_MISSING_RECORD_RETRY_MS) {
          throw new StripeRetryLater(`Waiting for ${result.missing}`);
        }
        finalStatus = "ignored";
        note = `${result.missing} never arrived`;
      } else if (result.ignored) {
        finalStatus = "ignored";
        note = result.ignored;
      }
    };

    // Process webhook event
    try {
      switch (event.type) {
        // Payment Intent Events
        case "payment_intent.succeeded": {
          const result = await ctx.runMutation(
            internal.stripeWebhook.handlePaymentIntentSucceeded,
            {
              paymentIntentId: event.data.object.id,
              metadata: event.data.object.metadata || {},
              paymentMethodType: event.data.object.payment_method_types?.[0] || "card",
              amountReceived: event.data.object.amount_received,
            }
          );
          settle(result);
          break;
        }

        case "payment_intent.amount_capturable_updated": {
          const result = await ctx.runMutation(
            internal.stripeWebhook.handlePaymentIntentAuthorized,
            {
              paymentIntentId: event.data.object.id,
              metadata: event.data.object.metadata || {},
              status: event.data.object.status || "requires_capture",
            }
          );
          settle(result);
          break;
        }

        case "payment_intent.payment_failed": {
          console.warn("⚠️ Payment failed:", event.data.object.id);
          break;
        }

        // Checkout Session Events
        case "checkout.session.completed": {
          const result = await ctx.runMutation(
            internal.stripeWebhook.handleCheckoutSessionCompleted,
            {
              sessionId: event.data.object.id,
              paymentStatus: event.data.object.payment_status || "unpaid",
              metadata: event.data.object.metadata || {},
              paymentIntentId:
                typeof event.data.object.payment_intent === "string"
                  ? event.data.object.payment_intent
                  : null,
              customerDetails: event.data.object.customer_details ? {
                email: event.data.object.customer_details.email || undefined,
                phone: event.data.object.customer_details.phone || undefined,
                name: event.data.object.customer_details.name || undefined,
              } : null,
            }
          );
          settle(result);
          break;
        }

        // Subscription Events
        case "customer.subscription.created": {
          // In Basil API, current_period is on subscription items, not subscription
          const firstItem = event.data.object.items?.data?.[0];
          const result = await ctx.runMutation(
            internal.stripeWebhook.handleSubscriptionCreated,
            {
              subscriptionId: event.data.object.id,
              customerId:
                typeof event.data.object.customer === "string"
                  ? event.data.object.customer
                  : "",
              status: event.data.object.status || "active",
              metadata: event.data.object.metadata || {},
              currentPeriodStart: firstItem?.current_period_start ?? 0,
              currentPeriodEnd: firstItem?.current_period_end ?? 0,
              trialStart: event.data.object.trial_start,
              trialEnd: event.data.object.trial_end,
              items: event.data.object.items?.data || [],
            }
          );
          settle(result);
          break;
        }

        case "customer.subscription.updated": {
          // In Basil API, current_period is on subscription items, not subscription
          const firstItem = event.data.object.items?.data?.[0];
          const result = await ctx.runMutation(
            internal.stripeWebhook.handleSubscriptionUpdated,
            {
              subscriptionId: event.data.object.id,
              status: event.data.object.status || "active",
              currentPeriodStart: firstItem?.current_period_start ?? 0,
              currentPeriodEnd: firstItem?.current_period_end ?? 0,
              trialStart: event.data.object.trial_start,
              trialEnd: event.data.object.trial_end,
              canceledAt: event.data.object.canceled_at,
              items: event.data.object.items?.data || [],
            }
          );
          settle(result);
          break;
        }

        case "customer.subscription.deleted": {
          const result = await ctx.runMutation(
            internal.stripeWebhook.handleSubscriptionDeleted,
            {
              subscriptionId: event.data.object.id,
            }
          );
          settle(result);
          break;
        }

        // Invoice Events
        case "invoice.created":
        case "invoice.finalized":
        case "invoice.updated": {
          // In Basil API, subscription is accessed via parent.subscription_details.subscription
          const invoiceParent = event.data.object.parent;
          const subscriptionId = invoiceParent?.type === "subscription_details"
            ? invoiceParent.subscription_details?.subscription ?? null
            : null;
          const result = await ctx.runMutation(
            internal.stripeWebhook.handleInvoiceUpsert,
            {
              invoiceId: event.data.object.id || "",
              subscriptionId:
                typeof subscriptionId === "string"
                  ? subscriptionId
                  : null,
              customerId:
                typeof event.data.object.customer === "string"
                  ? event.data.object.customer
                  : "",
              status: event.data.object.status || "draft",
              amountDue: event.data.object.amount_due || 0,
              amountPaid: event.data.object.amount_paid || 0,
              currency: event.data.object.currency || "eur",
              invoicePdf: event.data.object.invoice_pdf || null,
              hostedInvoiceUrl: event.data.object.hosted_invoice_url || null,
              invoiceNumber: event.data.object.number || null,
              periodStart: event.data.object.period_start,
              periodEnd: event.data.object.period_end,
              dueDate: event.data.object.due_date,
              paidAt: event.data.object.status_transitions?.paid_at || null,
            }
          );
          settle(result);
          break;
        }

        case "invoice.paid":
        case "invoice.payment_succeeded": {
          // In Basil API, subscription is accessed via parent.subscription_details.subscription
          const invoiceParentPaid = event.data.object.parent;
          const subscriptionIdPaid = invoiceParentPaid?.type === "subscription_details"
            ? invoiceParentPaid.subscription_details?.subscription ?? null
            : null;
          const result = await ctx.runMutation(
            internal.stripeWebhook.handleInvoicePaid,
            {
              invoiceId: event.data.object.id || "",
              subscriptionId:
                typeof subscriptionIdPaid === "string"
                  ? subscriptionIdPaid
                  : null,
              customerId:
                typeof event.data.object.customer === "string"
                  ? event.data.object.customer
                  : "",
              amountDue: event.data.object.amount_due || 0,
              amountPaid: event.data.object.amount_paid || 0,
              currency: event.data.object.currency || "eur",
              invoicePdf: event.data.object.invoice_pdf || null,
              hostedInvoiceUrl: event.data.object.hosted_invoice_url || null,
              invoiceNumber: event.data.object.number || null,
              periodStart: event.data.object.period_start || 0,
              periodEnd: event.data.object.period_end || 0,
              startingBalance: event.data.object.starting_balance || 0,
            }
          );
          settle(result);
          break;
        }

        case "invoice.payment_failed": {
          // In Basil API, subscription is accessed via parent.subscription_details.subscription
          const invoiceParentFailed = event.data.object.parent;
          const subscriptionIdFailed = invoiceParentFailed?.type === "subscription_details"
            ? invoiceParentFailed.subscription_details?.subscription ?? null
            : null;
          const result = await ctx.runMutation(
            internal.stripeWebhook.handleInvoicePaymentFailed,
            {
              invoiceId: event.data.object.id || "",
              subscriptionId:
                typeof subscriptionIdFailed === "string"
                  ? subscriptionIdFailed
                  : null,
              customerId:
                typeof event.data.object.customer === "string"
                  ? event.data.object.customer
                  : "",
              amountDue: event.data.object.amount_due || 0,
              currency: event.data.object.currency || "eur",
              invoicePdf: event.data.object.invoice_pdf || null,
              hostedInvoiceUrl: event.data.object.hosted_invoice_url || null,
              invoiceNumber: event.data.object.number || null,
              periodStart: event.data.object.period_start || 0,
              periodEnd: event.data.object.period_end || 0,
              dueDate: event.data.object.due_date,
            }
          );
          settle(result);
          break;
        }

        case "invoice.voided": {
          const result = await ctx.runMutation(
            internal.stripeWebhook.handleInvoiceVoided,
            {
              invoiceId: event.data.object.id || "",
            }
          );
          settle(result);
          break;
        }

        // The restaurant's Stripe account finished (or lost) its verification.
        case "account.updated": {
          const account = event.data.object;
          await ctx.runMutation(internal.stripeConnect.handleAccountUpdated, {
            accountId: account.id,
            chargesEnabled: account.charges_enabled ?? false,
            payoutsEnabled: account.payouts_enabled ?? false,
            detailsSubmitted: account.details_submitted ?? false,
            requirementsCurrentlyDue: account.requirements?.currently_due ?? [],
            requirementsEventuallyDue: account.requirements?.eventually_due ?? [],
          });
          break;
        }

        default:
          finalStatus = "ignored";
      }
    } catch (error) {
      if (error instanceof StripeRetryLater) {
        console.warn(`⏳ Stripe ${event.type} ${event.id}: ${error.message}; Stripe will retry`);
      } else {
        console.error("❌ Error processing Stripe webhook:", error);
      }
      try {
        await ctx.runMutation(internal.stripeWebhook.finalizeWebhookEvent, {
          provider: "stripe",
          eventId: event.id,
          status: "failed",
          error: error instanceof Error ? error.message : String(error),
        });
      } catch (finalizeError) {
        console.error("❌ Failed to record webhook failure:", finalizeError);
      }
      return new Response(
        JSON.stringify({
          error: "Webhook processing error",
          details: error instanceof Error ? error.message : String(error),
        }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    await ctx.runMutation(internal.stripeWebhook.finalizeWebhookEvent, {
      provider: "stripe",
      eventId: event.id,
      status: finalStatus,
      error: note,
    });
    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }),
});

// =============================================================================
// Export Router
// =============================================================================

export default http;

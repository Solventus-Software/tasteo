import { Id } from "../_generated/dataModel";
import { MutationCtx } from "../lib/server";

export interface MutationResult {
  success: boolean;
  error?: string;
  /** The event points at a record this deployment does not have (yet). */
  missing?: string;
  /** The event does not belong to Tasteo, e.g. a subscription created elsewhere. */
  ignored?: string;
}

export async function findSubscriptionId(
  ctx: Pick<MutationCtx, "db">,
  stripeSubscriptionId: string | null,
  stripeCustomerId: string
): Promise<Id<"restaurant_subscriptions"> | null> {
  if (stripeSubscriptionId) {
    const subscription = await ctx.db
      .query("restaurant_subscriptions")
      .withIndex("by_stripe_subscription_id", (q) =>
        q.eq("stripe_subscription_id", stripeSubscriptionId)
      )
      .unique();

    if (subscription) {
      return subscription._id;
    }
  }

  if (stripeCustomerId) {
    const subscription = await ctx.db
      .query("restaurant_subscriptions")
      .withIndex("by_stripe_customer_id", (q) => q.eq("stripe_customer_id", stripeCustomerId))
      .first();

    if (subscription) {
      return subscription._id;
    }
  }

  return null;
}

export async function ensureCustomerExists(
  ctx: Pick<MutationCtx, "db">,
  email: string,
  restaurantId: Id<"restaurants">
): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();

  const existingCustomer = await ctx.db
    .query("customers")
    .withIndex("by_restaurant_and_email", (q) =>
      q.eq("restaurant_id", restaurantId).eq("email", normalizedEmail)
    )
    .first();

  if (!existingCustomer) {
    await ctx.db.insert("customers", {
      restaurant_id: restaurantId,
      email: normalizedEmail,
      customer_type: "comensal",
      created_at: Date.now(),
    });
  }
}

export async function handleInvoiceVoidedHandler(
  ctx: MutationCtx,
  args: {
    invoiceId: string;
  }
): Promise<MutationResult> {
  const existingInvoice = await ctx.db
    .query("subscription_invoices")
    .withIndex("by_stripe_invoice_id", (q) => q.eq("stripe_invoice_id", args.invoiceId))
    .unique();

  if (!existingInvoice) {
    return { success: true, missing: `invoice ${args.invoiceId}` };
  }

  try {
    await ctx.db.patch(existingInvoice._id, {
      status: "void",
      updated_at: Date.now(),
    });
    return { success: true };
  } catch (error) {
    console.error("Error voiding invoice:", error);
    throw error; // roll back; the webhook answers 500 and Stripe retries
  }
}

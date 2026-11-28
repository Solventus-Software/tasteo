import { NextRequest, NextResponse } from 'next/server';
import { getStripe } from '@/lib/payments/stripe';
import { ConvexHttpClient } from 'convex/browser';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { withApiTelemetry } from '@/lib/observability/with-api-telemetry';

// Convex client for fetching transaction fees and validating orders (public query, no auth required)
const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

// Default fees used as fallback if Convex query fails
const DEFAULT_FEES = {
  percentage: 0.026, // 2.6%
  fixedCents: 30, // €0.30
};

/**
 * Payment Intent for Multiple Orders
 *
 * Note: All monetary values (totalAmount) are in CENTS.
 * This matches the database storage format and Stripe's expected format.
 */
interface PaymentIntentOrdersData {
  orderIds: string[]; // Array of order IDs to pay for
  restaurantSlug: string;
  guestToken: string;
  email?: string;
  totalAmount: number; // Sum of all selected orders (in cents)
}

export const POST = withApiTelemetry(
  {
    routeKey: '/api/stripe/create-payment-intent-orders',
  },
  async (request: NextRequest) => {
  try {
    const data: PaymentIntentOrdersData = await request.json();

    // Validate required fields
    if (!data.orderIds || data.orderIds.length === 0 || !data.restaurantSlug || !data.guestToken) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      );
    }

    // =========================================================================
    // Server-side validation: fetch orders and restaurant from Convex
    // Never trust client-provided amounts or Stripe account IDs
    // =========================================================================
    let paymentDetails;
    try {
      paymentDetails = await convex.query(api.public.getOrdersPaymentDetails, {
        orderIds: data.orderIds,
        guestToken: data.guestToken,
      });
    } catch {
      return NextResponse.json(
        { error: 'One or more orders not found or invalid' },
        { status: 400 }
      );
    }

    if (!paymentDetails) {
      return NextResponse.json(
        { error: 'One or more orders not found or invalid' },
        { status: 400 }
      );
    }

    // Validate the client-provided total matches the server-side summed total
    if (paymentDetails.totalAmount !== data.totalAmount) {
      return NextResponse.json(
        { error: 'Payment amount mismatch. Please refresh and try again.' },
        { status: 400 }
      );
    }

    // Use server-validated Stripe Connect account ID
    const stripeConnectAccountId = paymentDetails.stripeConnectAccountId;
    if (!stripeConnectAccountId) {
      return NextResponse.json(
        { error: 'Restaurant Stripe Connect account not configured' },
        { status: 400 }
      );
    }

    // Use server-validated restaurant ID
    const restaurantId = paymentDetails.restaurantId;

    // Get plan-specific transaction fees from Convex
    // Falls back to default fees (Basic tier) if query fails
    let transactionFees = DEFAULT_FEES;

    try {
      const fees = await convex.query(api.subscriptions.getTransactionFeesForRestaurant, {
        restaurantId: restaurantId as Id<"restaurants">,
      });
      transactionFees = {
        percentage: fees.percentage,
        fixedCents: fees.fixedCents,
      };
    } catch (feeError) {
      console.warn('[PAYMENT_INTENT_ORDERS] Failed to fetch plan-specific fees, using defaults:', feeError);
    }

    // Calculate platform fees (taken from the total, not added to it)
    // Note: All amounts are already in cents
    const totalAmountCents = paymentDetails.totalAmount;
    const applicationFeeAmount = Math.round((totalAmountCents * transactionFees.percentage) + transactionFees.fixedCents);

    // Create Payment Intent with destination and application fee
    // Captured on confirmation; the webhook settles and accepts the order.
    const paymentIntent = await getStripe().paymentIntents.create({
      amount: totalAmountCents, // Server-validated amount in cents
      currency: 'eur',
      application_fee_amount: applicationFeeAmount, // Your platform fee
      transfer_data: {
        destination: stripeConnectAccountId, // Server-validated Stripe account
      },
      receipt_email: data.email || undefined, // Automatic receipt if email provided
      on_behalf_of: stripeConnectAccountId, // Receipt shows restaurant as merchant
      metadata: {
        order_ids: data.orderIds.join(','), // Comma-separated list of order IDs
        order_amounts: paymentDetails.amounts.join(','), // Aligned with order_ids
        order_type: 'guest_order_payment',
        restaurant_slug: paymentDetails.restaurantSlug!,
        restaurant_id: restaurantId,
        orders_count: data.orderIds.length.toString(),
      },
      // Specify exact payment methods to enable (cannot use automatic_payment_methods with this)
      // Note: apple_pay and google_pay don't support on_behalf_of, so we exclude them when using Stripe Connect
      payment_method_types: ['card', 'revolut_pay'],
    });

    return NextResponse.json({
      client_secret: paymentIntent.client_secret,
      payment_intent_id: paymentIntent.id
    });

  } catch (error) {
    console.error('Payment Intent creation error:', error);
    return NextResponse.json(
      { error: 'Failed to create Payment Intent' },
      { status: 500 }
    );
  }
  }
);

/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { query, create } = vi.hoisted(() => ({ query: vi.fn(), create: vi.fn() }));

vi.mock('convex/browser', () => ({
  ConvexHttpClient: class {
    query = query;
  },
}));
vi.mock('@/lib/payments/stripe', () => ({ getStripe: () => ({ paymentIntents: { create } }) }));
vi.mock('@/lib/observability/with-api-telemetry', () => ({
  withApiTelemetry: (_options: unknown, handler: unknown) => handler,
}));

import { POST as payOrder } from '../create-payment-intent/route';
import { POST as payOrders } from '../create-payment-intent-orders/route';

const request = (body: unknown) =>
  new NextRequest('http://localhost/api', { method: 'POST', body: JSON.stringify(body) });

const DETAILS = { totalAmount: 2500, stripeConnectAccountId: 'acct_1', restaurantId: 'r1', restaurantSlug: 'bar' };
const FEES = { percentage: 0.02, fixedCents: 30 };
const ORDER_BODY = {
  orderId: 'o1',
  restaurantSlug: 'bar',
  guestToken: 'token',
  cartData: { items: [{}], total: 2500 },
};

beforeEach(() => {
  query.mockReset().mockResolvedValueOnce(DETAILS).mockResolvedValueOnce(FEES);
  create.mockReset().mockResolvedValue({ id: 'pi_1', client_secret: 'secret' });
});

describe('create-payment-intent', () => {
  it('charges the server amount to the restaurant with the plan fee, captured immediately', async () => {
    const response = await payOrder(request(ORDER_BODY));
    expect(response.status).toBe(200);
    const params = create.mock.calls[0][0];
    expect(params).toMatchObject({
      amount: 2500,
      currency: 'eur',
      application_fee_amount: 80,
      transfer_data: { destination: 'acct_1' },
      metadata: { order_id: 'o1', order_type: 'guest_order', restaurant_id: 'r1' },
    });
    expect(params).not.toHaveProperty('capture_method');
  });

  it('refuses an amount that is not the order total', async () => {
    const response = await payOrder(request({ ...ORDER_BODY, cartData: { items: [{}], total: 1 } }));
    expect(response.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it('refuses orders the token cannot see, missing fields and restaurants without Stripe', async () => {
    query.mockReset().mockResolvedValueOnce(null);
    expect((await payOrder(request(ORDER_BODY))).status).toBe(400);
    expect((await payOrder(request({ ...ORDER_BODY, guestToken: undefined }))).status).toBe(400);
    query.mockReset().mockResolvedValueOnce({ ...DETAILS, stripeConnectAccountId: undefined });
    expect((await payOrder(request(ORDER_BODY))).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it('falls back to default fees when the plan lookup fails', async () => {
    query.mockReset().mockResolvedValueOnce(DETAILS).mockRejectedValueOnce(new Error('down'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await payOrder(request(ORDER_BODY));
    expect(create.mock.calls[0][0].application_fee_amount).toBe(95);
  });
});

describe('create-payment-intent-orders', () => {
  it('charges several orders in one captured intent', async () => {
    query.mockReset().mockResolvedValueOnce({ ...DETAILS, amounts: [1000, 1500] }).mockResolvedValueOnce(FEES);
    const response = await payOrders(
      request({ orderIds: ['o1', 'o2'], restaurantSlug: 'bar', guestToken: 'token', amount: 2500, totalAmount: 2500 })
    );
    expect(response.status).toBe(200);
    const params = create.mock.calls[0][0];
    expect(params.metadata).toMatchObject({ order_ids: 'o1,o2', order_amounts: '1000,1500', order_type: 'guest_order_payment' });
    expect(params).not.toHaveProperty('capture_method');
  });
});

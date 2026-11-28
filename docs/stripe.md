# Stripe setup

Stripe is optional. Without `STRIPE_SECRET_KEY`, guests pay at the register and
restaurants have no plans or limits. With it, guests can pay by card and
restaurants subscribe to a plan. Set `SUBSCRIPTIONS_ENABLED=false` to keep card
payments without plans.

Start in test mode, with `sk_test_…` and `pk_test_…` keys.

## 1. Keys

```bash
npx convex env set STRIPE_SECRET_KEY sk_test_…
```

```bash
# .env.local
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_…
```

Enable **Connect** in the Stripe dashboard. Each restaurant connects its own
Stripe account from **Settings → Payments**. Guest payments go to that account,
and the platform keeps its fee.

## 2. Webhooks

Both endpoints use the same URL:
`https://<your-deployment>.convex.site/stripe/webhook`

**Endpoint A: events on your account.** In Developers → Webhooks, add an
endpoint that listens to "Your account" with these events:

- `payment_intent.succeeded`, `payment_intent.payment_failed`
- `checkout.session.completed`
- `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`
- `invoice.created`, `invoice.finalized`, `invoice.updated`, `invoice.paid`,
  `invoice.payment_succeeded`, `invoice.payment_failed`, `invoice.voided`

```bash
npx convex env set STRIPE_WEBHOOK_SECRET whsec_…   # signing secret of endpoint A
```

**Endpoint B: events on connected accounts.** This one is optional. Add an
endpoint that listens to "Connected accounts" with `account.updated`. A
restaurant's payment status then updates as soon as Stripe verifies the
account. Without it, the status updates when the owner opens Settings →
Payments.

```bash
npx convex env set STRIPE_CONNECT_WEBHOOK_SECRET whsec_…   # signing secret of endpoint B
```

## 3. Plans

Create products with recurring prices in Stripe. Then press **Sync plans** in
Settings → Subscription. The button shows while there are no plans yet.

## 4. Check that it works

Forward test events to your deployment and trigger one:

```bash
stripe listen --forward-to https://<your-deployment>.convex.site/stripe/webhook
stripe trigger payment_intent.succeeded
```

`stripe listen` prints its own signing secret. Set it as `STRIPE_WEBHOOK_SECRET`
while you use it. `npx convex logs` should show the event, and the
`processed_webhook_events` table should have a row for it with its status.

## How failures are handled

- Each event is recorded by its id, so Stripe can deliver it twice without the
  change being applied twice.
- If handling an event fails, none of its changes are kept. The event is
  recorded as `failed` with the error, and Stripe gets a 500 response. Stripe
  then retries the event, for up to three days in live mode.
- Stripe does not send events in order, so an invoice can arrive before its
  subscription. An event whose record does not exist yet is retried for one
  hour. After that it is recorded as `ignored`, with the reason. This also
  covers events from another app that uses the same Stripe account.
- If an endpoint keeps failing for days, Stripe disables it and emails you.
  Check **Developers → Webhooks** if payments stop updating.

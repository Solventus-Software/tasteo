<div align="center">

<img src="public/logo/tasteo_gradient.svg" alt="Tasteo logo" width="64">

# Tasteo

**Open-source point of sale and digital menus for restaurants.**

QR menus and guest ordering, table service, register, kitchen flow, invoicing, recipes and inventory.

[![CI](https://github.com/Solventus-Software/tasteo/actions/workflows/ci.yaml/badge.svg)](https://github.com/Solventus-Software/tasteo/actions/workflows/ci.yaml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/Solventus-Software/tasteo?style=flat)](https://github.com/Solventus-Software/tasteo/stargazers)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

[![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=nextdotjs)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![Convex](https://img.shields.io/badge/backend-Convex-EE342F)](https://convex.dev)
[![Clerk](https://img.shields.io/badge/auth-Clerk-6C47FF?logo=clerk&logoColor=white)](https://clerk.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)

[Hosted version](https://app.tasteo.es) · [Quick start](#quick-start-on-your-computer) · [Self-hosting](docs/self-hosting.md) · [Android app](https://github.com/Solventus-Software/tasteo-android)

<img src="docs/screenshots/register-sale.jpg" alt="Tasteo register: taking a sale with dish photos, categories and the order panel" width="100%">

</div>

## Screenshots

<table>
  <tr>
    <td width="66%"><img src="docs/screenshots/register-table.jpg" alt="A table with two open orders, running total and its QR code"><br><sub>Table service: open orders, running total and the table's QR code</sub></td>
    <td width="34%" valign="top"><img src="docs/screenshots/guest-menu.jpg" alt="The guest menu on a phone"><br><sub>What guests see after scanning the QR code</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/analytics.jpg" alt="Analytics: weekly revenue, orders, average ticket, revenue by day and orders by hour"><br><sub>Analytics: revenue, orders and average ticket against the previous period, sales by day and orders by hour</sub></td>
  </tr>
</table>

<sub>Demo data from `seed/index:runSeed`.</sub>

## Features

- Multi-restaurant with roles and permissions
- Digital menus in Spanish and English, QR codes per table, guest ordering and card payment
- Floor plan, table sessions, joined and moved tables, split bills
- Register with shifts, cash entries and exits, X/Z reports, internal consumption, USB thermal printing through the companion Android app ([tasteo-android](https://github.com/Solventus-Software/tasteo-android))
- Simplified, full and corrective invoices, one per payment (off by default, not certified; see *Responsibility*)
- Recipes, costs, margins net of VAT, stock deduction, automatic sold-out
- Optional subscriptions and Stripe Connect payouts

## Run it

### Quick start (on your computer)

You need Node 22 or 24 (`nvm use` reads `.nvmrc`), pnpm, and a free [Clerk](https://dashboard.clerk.com) application for sign-in. Nothing else: the backend runs on your machine, with no Convex account, Vercel, Stripe or email.

```bash
git clone <this repository> && cd <it>
pnpm install
pnpm setup:local    # paste your two Clerk keys (Clerk → API keys)
pnpm dev:local      # http://localhost:3000, then sign up
```

`pnpm setup:local` creates the `convex` JWT template in your Clerk application, writes `.env.local`, starts a local Convex backend and sets its secrets. Run it again any time; it keeps what is there.

### Hosted (your own servers)

You need Node 22 or 24, pnpm, and free accounts at Convex and Clerk. Stripe and email are optional:

| Without | What changes |
|---|---|
| Stripe | Guests order from their phone and pay at the register; no plans, limits or subscription screens |
| Email | You share invitations with **Copy link** instead |

```bash
pnpm install
cp .env.example .env.local      # fill in your keys
npx convex dev                  # creates your deployment and keeps it in sync
pnpm dev                        # http://localhost:3000
```

1. **Convex**: set the variables marked `(convex)` that you use in `.env.example` on the deployment with `npx convex env set`.
2. **Clerk**: create a JWT template named `convex`; its issuer is `CLERK_JWT_ISSUER_DOMAIN`. Add a webhook to `https://<deployment>.convex.site/clerk/webhook` with the user events. Without the webhook, users are still created on their first sign-in; the webhook also keeps profile changes and deletions in sync.
3. **Stripe** (optional): enable Connect and add the webhooks listed in [docs/stripe.md](docs/stripe.md). Restaurants then need a plan: press **Sync plans** in Settings → Subscription, or set `SUBSCRIPTIONS_ENABLED=false` to use Stripe only for guest card payments.
4. **Email** (optional): set `EMAIL_FROM` and either `RESEND_API_KEY` or the `SMTP_*` variables (Gmail, SES, Postmark, Brevo and most others).
5. **Demo data** (optional): `npx convex run seed/index:runSeed '{"clerkId":"user_..."}'`.

Set `NEXT_PUBLIC_EARLY_ACCESS_URL` to keep registration closed; leave it empty to let anyone sign up. To offer free digital menus with everything else in early access, set `FREE_TIER=menu`; [docs/plans.md](docs/plans.md) explains the tiers and the sign-up limits.

Tasteo records its own speed and errors in your database, never anywhere else. [docs/telemetry.md](docs/telemetry.md) lists what it records and how to turn it off.

## Architecture

```
app/            Next.js routes: (dashboard) staff, (public) guests, (admin) platform
components/     UI, grouped by feature
lib/            hooks, stores, i18n
convex/         backend
  lib/domain/   business rules: one service per context, facts and policies
test/convex/    backend tests that execute the real functions
docs/domain/    the specification the domain layer implements
```

A command (`recordPayment`, `transitionOrderStatus`, `openSession`...) writes its aggregate and emits a fact. Policies react to facts: synchronous ones commit with it (stock, invoices, projections), asynchronous ones run after it with retries (emails, Stripe refunds, aggregates). Failures show up under **Admin → Jobs**.

## Develop

```bash
pnpm typecheck   pnpm lint   pnpm test:run   pnpm build
```

See [CONTRIBUTING.md](CONTRIBUTING.md), [docs/TESTING.md](docs/TESTING.md) and [SECURITY.md](SECURITY.md).

## Deploy

Front end on Vercel (or any Next.js host), backend with `npx convex deploy`. After the first deploy over an older database, rebuild inventory analytics for each restaurant in **Admin → Jobs**.

## Responsibility

- Tasteo is MIT-licensed and provided **"as is", without warranty**.
- **Whoever deploys Tasteo is the operator:** the data controller under GDPR for their own data, and responsible for tax and invoicing, payments (through their own Stripe account), backups and security.
- **Solventus Software does not host, operate or access self-hosted installations.**
- **Invoicing is not certified** for Verifactu, TicketBAI or any country's e-invoicing, and sends nothing to a tax agency. It is **off by default** (`INVOICING_ENABLED`); turning it on is your decision and your responsibility. Check with a tax adviser.
- Paid installation or support from Solventus Software, if ever offered, is under a separate contract.

Details: [docs/self-hosting.md](docs/self-hosting.md).

## License

[MIT](LICENSE). Fonts keep their own terms: Satoshi (Indian Type Foundry) is loaded from [Fontshare](https://www.fontshare.com) under its free licence and is not in this repository, so browsers request it from Fontshare; change `lib/fonts.ts` to use another font. Nunito ships in `public/fonts/Nunito` under the [SIL Open Font License](public/fonts/Nunito/OFL.txt).

The MIT license covers the code, not the name. "Tasteo" and the Tasteo logo are trademarks of Solventus Software: if you run a public fork, please give it another name and logo.

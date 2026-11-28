# Self-hosting Tasteo

You can run Tasteo for your own restaurants. Setup is in the
[README](../README.md#run-it); this page covers what you take on when you do.

## You are the operator

Whoever deploys Tasteo runs it. Solventus Software publishes the code and
does not host, operate or have access to your installation.

- **Data protection.** You are the data controller (GDPR) for everything in
  your installation: staff, guests, orders, invoices. You choose where it is
  hosted (your Convex, Clerk and Vercel accounts), you answer access and
  deletion requests, and you need your own privacy policy and terms.
- **Payments.** Card payments go through *your* Stripe account and its terms.
- **Backups and security.** You keep backups (`npx convex export`), rotate
  secrets, keep dependencies up to date and watch for incidents. See
  [SECURITY.md](../SECURITY.md) to report a vulnerability in the code.
- **Telemetry** stays in your own database ([telemetry.md](telemetry.md)).

## Invoicing

Tasteo can issue simplified, full and rectifying invoices with a hash chain,
but **it is not certified** for Verifactu, TicketBAI or any country's
e-invoicing system, and it does not send anything to a tax agency.

It is **off by default**. To turn it on, set `INVOICING_ENABLED=true` on your
Convex deployment, then enable it per restaurant in Settings → Restaurant →
Fiscal data. When it is on, the dashboard shows a one-time reminder.

If you issue invoices with Tasteo, you are responsible for meeting your tax
obligations, including whether your invoicing software has to be certified
where you operate. Check with a tax adviser. Receipts and bills that are not
invoices work whether invoicing is on or off.

## No warranty

Tasteo is MIT-licensed and provided "as is", without warranty of any kind
(see [LICENSE](../LICENSE)). Installation or support from Solventus Software,
if ever offered, is under a separate written agreement.

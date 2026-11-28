import { query } from "./lib/server";
import { emailEnabled, freeTier, invoicingEnabled, stripeEnabled, subscriptionsEnabled, telemetryEnabled } from "./lib/serviceConfig";

/** Optional services of this installation, so screens hide what is off. */
export const status = query({
  args: {},
  handler: async () => ({
    email: emailEnabled(),
    onlinePayments: stripeEnabled(),
    subscriptions: subscriptionsEnabled(),
    telemetry: telemetryEnabled(),
    /** What a restaurant gets without a plan: none | menu | full. */
    freeTier: freeTier(),
    /** Invoices can be issued (INVOICING_ENABLED); off by default. */
    invoicing: invoicingEnabled(),
  }),
});

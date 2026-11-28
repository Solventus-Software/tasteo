import { afterEach } from "vitest";

/**
 * Environment for backend tests. Convex functions read these through
 * `process.env` inside convex-test; the values are fakes.
 */
process.env.SECURITY_EVENT_SECRET ??= "test-security-event-secret";
process.env.JWT_SECRET ??= "test-jwt-secret";
// Vitest sets BASE_URL to "/", which is no base for a link.
process.env.NEXT_PUBLIC_APP_URL ??= "http://localhost:3000";
// Plans, limits and guest card payments are on; tests that need them off unset it.
process.env.STRIPE_SECRET_KEY ??= "sk_test_fake";
// A restaurant without a subscription gets every feature, so tests about one
// area do not need a plan; plan and free-tier tests set FREE_TIER themselves.
process.env.FREE_TIER ??= "full";
// Invoicing is off by default; tests about invoices need it on.
process.env.INVOICING_ENABLED ??= "true";

afterEach(async () => {
  // Imported lazily so Convex modules load after the env defaults above.
  const { drainScheduledJobs } = await import("./harness");
  await drainScheduledJobs();
});

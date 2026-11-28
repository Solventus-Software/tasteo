/**
 * Restaurant access decision (spec 5.7). Reads no data, so
 * `convex/lib/permissions.ts` can import it without pulling the domain graph.
 */
import type { Doc } from "../../../_generated/dataModel";
import { subscriptionsEnabled } from "../../serviceConfig";

export interface AccessDecision {
  allowed: boolean;
  code?: "RESTAURANT_SUSPENDED" | "SUBSCRIPTION_REQUIRED";
  message?: string;
  /** True while a past-due restaurant may still write. */
  inGrace?: boolean;
  graceUntil?: number;
}

/** Pure decision from the restaurant document; no reads. */
export function decideRestaurantAccess(restaurant: Doc<"restaurants">, now = Date.now()): AccessDecision {
  if (!restaurant.is_active) {
    return {
      allowed: false,
      code: "RESTAURANT_SUSPENDED",
      message: "This restaurant is suspended. Contact support.",
    };
  }
  if (!subscriptionsEnabled()) return { allowed: true };
  const state = restaurant.access_state;
  if (state === "blocked") {
    return {
      allowed: false,
      code: "SUBSCRIPTION_REQUIRED",
      message: "The subscription for this restaurant is not active. Renew it in Settings to continue.",
    };
  }
  if (state === "grace") {
    const until = restaurant.access_grace_until ?? 0;
    if (now > until) {
      return {
        allowed: false,
        code: "SUBSCRIPTION_REQUIRED",
        message: "The payment for this restaurant's subscription is overdue and the grace period has ended. Update the payment method in Settings.",
        graceUntil: until,
      };
    }
    return { allowed: true, inGrace: true, graceUntil: until };
  }
  return { allowed: true };
}

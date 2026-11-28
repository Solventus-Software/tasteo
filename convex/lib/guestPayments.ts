import type { Doc } from "../_generated/dataModel";
import { stripeEnabled } from "./serviceConfig";

/** The Stripe account that takes guest card payments, when cards are on and Stripe can charge. */
export function cardPaymentAccount(restaurant: Doc<"restaurants">): string | undefined {
  if (!stripeEnabled()) return undefined;
  if (restaurant.can_pay_card === false || restaurant.stripe_connect_charges_enabled === false) return undefined;
  return restaurant.stripe_connect_account_id;
}

/**
 * Whether guests go through checkout. With no way to pay there, the order goes
 * straight to the kitchen and is charged at the register.
 */
export function guestChoosesPayment(restaurant: Doc<"restaurants">): boolean {
  if (!restaurant.can_pay_table) return false;
  return restaurant.can_pay_cash || Boolean(cardPaymentAccount(restaurant));
}

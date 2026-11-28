/**
 * Currency Utilities for Convex Backend
 *
 * Mirrors the frontend lib/utils/currency.ts for consistency.
 * All monetary values in the database are stored in cents to avoid
 * floating-point precision issues.
 *
 * Why cents?
 * - Integers are precise: 4150 cents is always exactly 4150 cents
 * - Avoids issues like: 0.1 + 0.2 !== 0.3 in JavaScript
 * - Matches how Stripe and most payment processors handle amounts
 */

/**
 * Converts an amount in euros to cents.
 *
 * Uses Math.round() to handle floating-point imprecision.
 * For example, 41.50 * 100 might equal 4149.9999999999995,
 * so we round to get the correct 4150.
 *
 * @param euros - Amount in euros (e.g., 12.50)
 * @returns Amount in cents as an integer (e.g., 1250)
 *
 * @example
 * eurosToCents(41.50) // 4150
 * eurosToCents(0.01)  // 1
 * eurosToCents(100)   // 10000
 */
export function eurosToCents(euros: number): number {
  if (typeof euros !== "number" || Number.isNaN(euros)) {
    return 0;
  }
  return Math.round(euros * 100);
}

/**
 * Converts an amount in cents to euros.
 *
 * @param cents - Amount in cents as an integer (e.g., 1250)
 * @returns Amount in euros (e.g., 12.50)
 */
export function centsToEuros(cents: number): number {
  if (typeof cents !== "number" || Number.isNaN(cents)) {
    return 0;
  }
  return cents / 100;
}

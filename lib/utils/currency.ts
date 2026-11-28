/**
 * Currency Utilities for Cents-Based System
 *
 * This module provides standardized functions for converting between cents (backend storage)
 * and euros (UI display). The entire application stores monetary values in cents to avoid
 * floating-point precision issues inherent in decimal arithmetic.
 *
 * Why cents?
 * - Integers are precise: 4150 cents is always exactly 4150 cents
 * - Avoids issues like: 0.1 + 0.2 !== 0.3 in JavaScript
 * - Matches how Stripe and most payment processors handle amounts
 * - Simplifies arithmetic operations (addition, multiplication)
 *
 * @example
 * // Convert user input (euros) to backend storage (cents)
 * const cents = eurosToCents(12.50); // 1250
 *
 * // Display to user (cents to formatted string)
 * const display = formatCurrency(1250); // "12,50 €"
 *
 * // Convert for calculations
 * const euros = centsToEuros(1250); // 12.50
 */

/** Default locale for currency formatting */
const DEFAULT_LOCALE = 'es-ES';

/** Default currency code */
const DEFAULT_CURRENCY = 'EUR';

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
 * eurosToCents(0)     // 0
 */
export function eurosToCents(euros: number): number {
  // Handle edge cases
  if (typeof euros !== 'number' || Number.isNaN(euros)) {
    return 0;
  }

  // Round to handle floating-point imprecision
  return Math.round(euros * 100);
}

/**
 * Converts an amount in cents to euros.
 *
 * @param cents - Amount in cents as an integer (e.g., 1250)
 * @returns Amount in euros (e.g., 12.50)
 *
 * @example
 * centsToEuros(4150)  // 41.50
 * centsToEuros(1)     // 0.01
 * centsToEuros(10000) // 100
 * centsToEuros(0)     // 0
 */
export function centsToEuros(cents: number): number {
  // Handle edge cases
  if (typeof cents !== 'number' || Number.isNaN(cents)) {
    return 0;
  }

  return cents / 100;
}

/**
 * Formats an amount in cents as a localized currency string.
 *
 * @param cents - Amount in cents (e.g., 4150)
 * @param locale - Locale string for formatting (defaults to 'es-ES')
 * @param currency - Currency code (defaults to 'EUR')
 * @returns Formatted currency string (e.g., "41,50 €")
 *
 * @example
 * formatCurrency(4150)           // "41,50 €"
 * formatCurrency(4150, 'en-US')  // "€41.50"
 * formatCurrency(100)            // "1,00 €"
 * formatCurrency(0)              // "0,00 €"
 * formatCurrency(-500)           // "-5,00 €"
 */
export function formatCurrency(
  cents: number,
  locale: string = DEFAULT_LOCALE,
  currency: string = DEFAULT_CURRENCY
): string {
  // Handle edge cases
  if (typeof cents !== 'number' || Number.isNaN(cents)) {
    cents = 0;
  }

  const euros = centsToEuros(cents);

  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(euros);
  } catch {
    // Fallback for invalid locale
    return `${euros.toFixed(2)} €`;
  }
}

/**
 * Formats an amount in cents as a simple decimal string without currency symbol.
 * Useful for input fields that need to show euros but handle cents internally.
 *
 * @param cents - Amount in cents (e.g., 4150)
 * @returns Decimal string (e.g., "41.50")
 *
 * @example
 * formatCentsAsDecimal(4150)  // "41.50"
 * formatCentsAsDecimal(100)   // "1.00"
 * formatCentsAsDecimal(5)     // "0.05"
 */
export function formatCentsAsDecimal(cents: number): string {
  if (typeof cents !== 'number' || Number.isNaN(cents)) {
    return '0.00';
  }

  return centsToEuros(cents).toFixed(2);
}

/**
 * Parses user input (which may use comma or period as decimal separator)
 * and converts to cents.
 *
 * Handles common Spanish input patterns:
 * - "41,50" (Spanish format with comma)
 * - "41.50" (International format with period)
 * - "41" (Whole euros)
 * - "0,05" (Cents only)
 *
 * @param input - User input string (e.g., "41,50" or "41.50")
 * @returns Amount in cents (e.g., 4150), or 0 if parsing fails
 *
 * @example
 * parseCurrencyInput("41,50")  // 4150
 * parseCurrencyInput("41.50")  // 4150
 * parseCurrencyInput("41")     // 4100
 * parseCurrencyInput("0,05")   // 5
 * parseCurrencyInput("")       // 0
 * parseCurrencyInput("invalid") // 0
 */
export function parseCurrencyInput(input: string): number {
  // Handle empty or non-string input
  if (!input || typeof input !== 'string') {
    return 0;
  }

  // Trim whitespace and remove currency symbols
  let cleaned = input.trim().replace(/[€\s]/g, '');

  // Handle empty after cleaning
  if (!cleaned) {
    return 0;
  }

  // Replace comma with period for parsing
  cleaned = cleaned.replace(',', '.');

  // Parse as float
  const euros = parseFloat(cleaned);

  // Handle invalid parsing
  if (Number.isNaN(euros)) {
    return 0;
  }

  // Convert to cents
  return eurosToCents(euros);
}

/**
 * Validates if a number represents valid cents (non-negative integer).
 * Useful for input validation.
 *
 * @param cents - Value to validate
 * @returns true if valid cents value
 *
 * @example
 * isValidCents(4150)   // true
 * isValidCents(0)      // true
 * isValidCents(-100)   // false (negative)
 * isValidCents(41.50)  // false (not an integer)
 * isValidCents(NaN)    // false
 */
export function isValidCents(cents: number): boolean {
  return (
    typeof cents === 'number' &&
    !Number.isNaN(cents) &&
    Number.isInteger(cents) &&
    cents >= 0
  );
}

/**
 * Rounds a euro amount to valid cents, useful when doing calculations
 * that might result in fractions of cents.
 *
 * @param euros - Euro amount that may have precision issues
 * @returns Cents as a clean integer
 *
 * @example
 * roundToCents(10.999) // 1100 (rounds to 11.00 euros)
 * roundToCents(10.001) // 1000 (rounds to 10.00 euros)
 * roundToCents(10.005) // 1001 (rounds to 10.01 euros)
 */
export function roundToCents(euros: number): number {
  return eurosToCents(euros);
}

/**
 * Adds two amounts in cents safely.
 * Validates inputs and returns 0 for invalid values.
 *
 * @param a - First amount in cents
 * @param b - Second amount in cents
 * @returns Sum in cents
 */
export function addCents(a: number, b: number): number {
  const safeA = typeof a === 'number' && !Number.isNaN(a) ? a : 0;
  const safeB = typeof b === 'number' && !Number.isNaN(b) ? b : 0;
  return Math.round(safeA + safeB);
}

/**
 * Subtracts one cents amount from another safely.
 *
 * @param a - Amount to subtract from (in cents)
 * @param b - Amount to subtract (in cents)
 * @returns Difference in cents (can be negative)
 */
export function subtractCents(a: number, b: number): number {
  const safeA = typeof a === 'number' && !Number.isNaN(a) ? a : 0;
  const safeB = typeof b === 'number' && !Number.isNaN(b) ? b : 0;
  return Math.round(safeA - safeB);
}

/**
 * Multiplies a cents amount by a quantity safely.
 *
 * @param cents - Unit price in cents
 * @param quantity - Number of units
 * @returns Total in cents
 */
export function multiplyCents(cents: number, quantity: number): number {
  const safeCents = typeof cents === 'number' && !Number.isNaN(cents) ? cents : 0;
  const safeQty = typeof quantity === 'number' && !Number.isNaN(quantity) ? quantity : 0;
  return Math.round(safeCents * safeQty);
}

/**
 * Calculates a percentage of a cents amount.
 * Useful for calculating VAT, discounts, tips, etc.
 *
 * @param cents - Base amount in cents
 * @param percentage - Percentage as a decimal (e.g., 0.10 for 10%)
 * @returns Calculated amount in cents
 *
 * @example
 * calculatePercentage(1000, 0.10)  // 100 (10% of 10€)
 * calculatePercentage(1000, 0.21)  // 210 (21% VAT on 10€)
 */
export function calculatePercentage(cents: number, percentage: number): number {
  const safeCents = typeof cents === 'number' && !Number.isNaN(cents) ? cents : 0;
  const safePercentage = typeof percentage === 'number' && !Number.isNaN(percentage) ? percentage : 0;
  return Math.round(safeCents * safePercentage);
}

/**
 * Cost of one gram, millilitre or unit. Kept to a ten-thousandth of a cent:
 * rounding to whole cents would turn 8 €/kg (0,8 cents per gram) into 10 €/kg.
 */
export function unitCostToCents(euros: number): number {
  return Math.round(euros * 1_000_000) / 10_000;
}

export function unitCostToEuros(cents: number): number {
  return Math.round(cents * 10_000) / 1_000_000;
}

export function formatUnitCost(
  cents: number,
  locale: string = DEFAULT_LOCALE,
  currency: string = DEFAULT_CURRENCY
): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format((cents || 0) / 100);
}

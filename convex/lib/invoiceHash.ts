/**
 * Invoice Hash Calculation Utility
 *
 * This module implements SHA-256 hash chaining as a tamper-evident chain of invoices, modelled on VeriFactu record chaining (not certified, and nothing is sent to the tax agency).
 * Each invoice's hash includes the previous invoice's hash, creating a tamper-evident chain.
 * If any invoice in the chain is modified, the chain breaks and manipulation is detectable.
 *
 * Hash Format:
 * - Input: 'invoice_number|issue_date_string|issue_time_string|issuer_nif|total_amount|previous_hash'
 * - Output: 64-character lowercase hexadecimal string (SHA-256)
 *
 * Chain Structure:
 * - First invoice uses GENESIS_HASH as previous_hash
 * - Each subsequent invoice references the previous invoice's hash
 * - Verification recalculates hashes and compares
 *
 * @module convex/lib/invoiceHash
 */

/**
 * Genesis hash for the first invoice in a series.
 * 64 zeros representing "no previous invoice"
 */
export const GENESIS_HASH = "0".repeat(64);

/**
 * Invoice data required for hash calculation.
 * All fields used in the hash input must be provided.
 */
export interface InvoiceHashData {
  /** Full invoice number (e.g., 'FS2026-000001') */
  invoice_number: string;
  /** Issue date in 'YYYY-MM-DD' format */
  issue_date_string: string;
  /** Issue time in 'HH:MM:SS' format */
  issue_time_string: string;
  /** Issuer's tax ID (NIF/CIF) */
  issuer_nif: string;
  /** Total invoice amount in cents */
  total_amount: number;
}

/**
 * Converts an ArrayBuffer to a hexadecimal string.
 *
 * @param buffer - The ArrayBuffer to convert
 * @returns Lowercase hexadecimal string
 */
function arrayBufferToHex(buffer: ArrayBuffer): string {
  const byteArray = new Uint8Array(buffer);
  return Array.from(byteArray)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Builds the hash input string from invoice data and previous hash.
 *
 * Format: 'invoice_number|issue_date_string|issue_time_string|issuer_nif|total_amount|previous_hash'
 *
 * @param invoiceData - Invoice data for hash calculation
 * @param previousHash - Hash of the previous invoice (or GENESIS_HASH for first invoice)
 * @returns Pipe-delimited string for hashing
 */
function buildHashInput(
  invoiceData: InvoiceHashData,
  previousHash: string
): string {
  return [
    invoiceData.invoice_number,
    invoiceData.issue_date_string,
    invoiceData.issue_time_string,
    invoiceData.issuer_nif,
    invoiceData.total_amount.toString(),
    previousHash,
  ].join("|");
}

/**
 * Calculates the SHA-256 hash for an invoice.
 *
 * The hash is calculated from a pipe-delimited string containing:
 * - invoice_number: Full formatted number (e.g., 'FS2026-000001')
 * - issue_date_string: Date in 'YYYY-MM-DD' format
 * - issue_time_string: Time in 'HH:MM:SS' format
 * - issuer_nif: Restaurant's tax ID
 * - total_amount: Total in cents (as string)
 * - previous_hash: Hash of previous invoice (or GENESIS_HASH)
 *
 * @param invoiceData - Invoice data for hash calculation
 * @param previousHash - Hash of the previous invoice in the chain (or GENESIS_HASH for first invoice)
 * @returns Promise resolving to 64-character lowercase hexadecimal hash string
 *
 * @example
 * ```typescript
 * const hash = await calculateInvoiceHash(
 *   {
 *     invoice_number: 'FS2026-000001',
 *     issue_date_string: '2026-02-05',
 *     issue_time_string: '14:30:00',
 *     issuer_nif: 'B12345678',
 *     total_amount: 1100, // 11.00 EUR in cents
 *   },
 *   GENESIS_HASH
 * );
 * // Returns: 64-character hex string like 'a1b2c3d4...'
 * ```
 */
export async function calculateInvoiceHash(
  invoiceData: InvoiceHashData,
  previousHash: string
): Promise<string> {
  const hashInput = buildHashInput(invoiceData, previousHash);

  // Encode the string as UTF-8 bytes
  const encoder = new TextEncoder();
  const data = encoder.encode(hashInput);

  // Calculate SHA-256 hash using Web Crypto API
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);

  // Convert to lowercase hexadecimal string
  return arrayBufferToHex(hashBuffer);
}

/**
 * Verifies that an invoice's hash is correct by recalculating it.
 *
 * This function recalculates the expected hash from the invoice data
 * and compares it to the stored hash. Used for chain validation.
 *
 * @param invoiceData - Invoice data for hash verification
 * @param previousHash - Hash of the previous invoice in the chain
 * @param expectedHash - The stored hash to verify against
 * @returns Promise resolving to true if hash matches, false otherwise
 *
 * @example
 * ```typescript
 * const isValid = await verifyInvoiceHash(
 *   invoiceData,
 *   previousInvoice.invoice_hash,
 *   invoice.invoice_hash
 * );
 *
 * if (!isValid) {
 *   console.error('Hash chain integrity violation detected!');
 * }
 * ```
 */
export async function verifyInvoiceHash(
  invoiceData: InvoiceHashData,
  previousHash: string,
  expectedHash: string
): Promise<boolean> {
  const calculatedHash = await calculateInvoiceHash(invoiceData, previousHash);
  return calculatedHash === expectedHash;
}

/**
 * Validates that a hash string has the correct format.
 *
 * A valid SHA-256 hash should be:
 * - Exactly 64 characters long
 * - Contain only hexadecimal characters (0-9, a-f)
 *
 * @param hash - The hash string to validate
 * @returns true if the hash has valid format, false otherwise
 *
 * @example
 * ```typescript
 * isValidHashFormat(GENESIS_HASH); // true
 * isValidHashFormat('invalid'); // false
 * isValidHashFormat(''); // false
 * ```
 */
export function isValidHashFormat(hash: string): boolean {
  return /^[0-9a-f]{64}$/.test(hash);
}

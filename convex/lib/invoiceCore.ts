import { ConvexError } from "convex/values";
import { invoicingEnabled } from "./serviceConfig";
import { Doc, Id } from "../_generated/dataModel";
import { MutationCtx, QueryCtx } from "../lib/server";

// =============================================================================
// Constants
// =============================================================================

/** Default number padding for invoice numbers (e.g., 6 = '000001') */
const DEFAULT_NUMBER_PADDING = 6;

/** Series code for simplified invoices */
const SERIES_CODE_SIMPLIFIED = "FS";

/** Series code for rectificative invoices */
const SERIES_CODE_RECTIFICATIVE = "FR";

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Formats a date as YYYY-MM-DD string in the given timezone
 */
export function formatDateString(timestamp: number, timezone: string): string {
  const date = new Date(timestamp);
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(date);
}

/**
 * Formats a time as HH:MM:SS string in the given timezone
 */
export function formatTimeString(timestamp: number, timezone: string): string {
  const date = new Date(timestamp);
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  return formatter.format(date);
}

/**
 * Generates the formatted invoice number
 * Format: {SERIES_CODE}{YEAR}-{PADDED_NUMBER}
 * Example: FS2026-000001
 */
export function generateInvoiceNumber(
  seriesCode: string,
  fiscalYear: number,
  sequenceNumber: number,
  padding: number
): string {
  const paddedNumber = sequenceNumber.toString().padStart(padding, "0");
  return `${seriesCode}${fiscalYear}-${paddedNumber}`;
}

/**
 * Gets or creates an invoice series for a restaurant
 */
export async function getOrCreateSeries(
  ctx: MutationCtx,
  restaurantId: Id<"restaurants">,
  seriesType: "simplified" | "rectificative"
): Promise<Doc<"invoice_series">> {
  const seriesCode =
    seriesType === "simplified"
      ? SERIES_CODE_SIMPLIFIED
      : SERIES_CODE_RECTIFICATIVE;
  const seriesName =
    seriesType === "simplified"
      ? "Factura Simplificada"
      : "Factura Rectificativa";

  // Try to find existing series
  const existingSeries = await ctx.db
    .query("invoice_series")
    .withIndex("by_restaurant_and_series_code", (q) =>
      q.eq("restaurant_id", restaurantId).eq("series_code", seriesCode)
    )
    .unique();

  if (existingSeries) {
    return existingSeries;
  }

  // Create new series
  const now = Date.now();
  const seriesId = await ctx.db.insert("invoice_series", {
    restaurant_id: restaurantId,
    series_code: seriesCode,
    series_name: seriesName,
    series_type: seriesType,
    last_number: 0,
    number_padding: DEFAULT_NUMBER_PADDING,
    is_active: true,
    created_at: now,
    updated_at: now,
  });

  // Log series creation
  await ctx.db.insert("invoice_audit_log", {
    restaurant_id: restaurantId,
    event_type: "series_created",
    description: `Created invoice series: ${seriesName} (${seriesCode})`,
    metadata: { series_code: seriesCode, series_type: seriesType },
    created_at: now,
  });

  const newSeries = await ctx.db.get(seriesId);
  if (!newSeries) {
    throw new ConvexError({
      code: "INTERNAL_ERROR",
      message: "Failed to create invoice series",
    });
  }

  return newSeries;
}

/**
 * Calculates VAT breakdown from a total price that includes VAT
 * Spanish hospitality VAT is typically 10%
 * Formula: base = total / (1 + rate/100), vat = total - base
 */
export function calculateVatFromTotal(
  totalWithVat: number,
  vatRate: number
): { base: number; vat: number } {
  const rate = vatRate / 100;
  const base = Math.round(totalWithVat / (1 + rate));
  const vat = totalWithVat - base;
  return { base, vat };
}

// =============================================================================
// Internal Functions (for use by other Convex modules)
// =============================================================================

/**
 * Result from checking restaurant invoicing eligibility
 */
export type InvoicingEligibility =
  | { canInvoice: true; restaurant: Doc<"restaurants"> }
  | { canInvoice: false; reason: string };

/**
 * Checks if a restaurant can issue invoices.
 * Returns the restaurant document if eligible, or an error reason if not.
 *
 * Requirements:
 * - Restaurant must exist
 * - invoicing_enabled must be true
 * - nif, legal_name, and fiscal_address must be present
 *
 * @param ctx - Convex query or mutation context
 * @param restaurantId - ID of the restaurant to check
 * @returns Object with canInvoice flag and either restaurant data or reason
 */
export async function checkInvoicingEligibility(
  ctx: QueryCtx | MutationCtx,
  restaurantId: Id<"restaurants">
): Promise<InvoicingEligibility> {
  if (!invoicingEnabled()) {
    return { canInvoice: false, reason: "Invoicing is turned off on this installation (INVOICING_ENABLED)" };
  }

  const restaurant = await ctx.db.get(restaurantId);

  if (!restaurant) {
    return { canInvoice: false, reason: "Restaurant not found" };
  }

  if (!restaurant.invoicing_enabled) {
    return { canInvoice: false, reason: "Invoicing not enabled for restaurant" };
  }

  if (!restaurant.nif || !restaurant.legal_name || !restaurant.fiscal_address) {
    return {
      canInvoice: false,
      reason: "Restaurant missing required fiscal data (NIF, legal name, or fiscal address)",
    };
  }

  return { canInvoice: true, restaurant };
}

/**
 * Result from internal invoice creation
 */
// Invoice issuance lives in convex/lib/domain/invoicing/service.ts (step 4).

/**
 * Invoicing application service.
 *
 * Spec 5.6 and 6.6. One function issues every Spanish invoice:
 * - the series counter and hash chain are per (series, fiscal year) in the
 *   restaurant timezone;
 * - lines carry their own VAT rate (item rate, else restaurant default) and
 *   the header is the sum of the rounded lines, never a separate rounding;
 * - the invoice documents one ledger row (`transaction_id`) and the row points
 *   back (`invoice_id`);
 * - writes happen in one order with no try/catch, so a failure aborts the
 *   whole mutation and can never leave an invoice without a counter advance.
 *
 * Facts: InvoiceIssued, RectificativeIssued.
 */
import { ConvexError } from "convex/values";
import type { Doc, Id } from "../../../_generated/dataModel";
import type { MutationCtx } from "../../../_generated/server";
import {
  calculateVatFromTotal,
  checkInvoicingEligibility,
  formatDateString,
  formatTimeString,
  generateInvoiceNumber,
} from "../../invoiceCore";
import { calculateInvoiceHash, GENESIS_HASH, type InvoiceHashData } from "../../invoiceHash";
import { emit, type Actor } from "../events";

const DEFAULT_NUMBER_PADDING = 6;
const SERIES: Record<Doc<"invoices">["document_type"], { code: string; name: string }> = {
  simplified: { code: "FS", name: "Factura Simplificada" },
  full: { code: "FC", name: "Factura Completa" },
  rectificative: { code: "FR", name: "Factura Rectificativa" },
};

export interface InvoiceLineInput {
  orderItemId?: Id<"order_items">;
  description: string;
  quantity: number;
  /** Gross (VAT-inclusive) amount for the whole line, in cents. */
  totalCents: number;
  vatRate: number;
}

export interface IssueInvoiceInput {
  restaurantId: Id<"restaurants">;
  actor: Actor;
  lines: InvoiceLineInput[];
  /** Amount actually charged, in cents. Lines are scaled to it when a discount applies. */
  totalCents: number;
  discountCents?: number;
  paymentMethod?: "cash" | "card" | "digital";
  orderId?: Id<"orders">;
  orderIds?: Id<"orders">[];
  transactionId?: Id<"session_payment_transactions">;
  customer?: { nif?: string; name?: string; address?: string };
  notes?: string;
  /** Present only for rectificatives. */
  rectifies?: { invoiceId: Id<"invoices">; reason: string };
}

export interface InvoiceIssuedPayload {
  invoiceId: Id<"invoices">;
  invoiceNumber: string;
  documentType: Doc<"invoices">["document_type"];
  totalCents: number;
  transactionId?: Id<"session_payment_transactions">;
  orderIds: Id<"orders">[];
  rectifiesInvoiceId?: Id<"invoices">;
}

/** Calendar year of `timestamp` in the restaurant timezone (spec 8, Time). */
export function fiscalYearFor(timestamp: number, timezone: string): number {
  return Number(formatDateString(timestamp, timezone).slice(0, 4));
}

/**
 * Series for (restaurant, type, year). A legacy series without a year is
 * adopted by the first year that issues from it, so existing numbering
 * continues unbroken within that year.
 */
export async function getOrCreateSeriesForYear(
  ctx: MutationCtx,
  restaurantId: Id<"restaurants">,
  type: Doc<"invoices">["document_type"],
  fiscalYear: number
): Promise<Doc<"invoice_series">> {
  const { code, name } = SERIES[type];
  const forYear = await ctx.db
    .query("invoice_series")
    .withIndex("by_restaurant_series_and_year", (q) =>
      q.eq("restaurant_id", restaurantId).eq("series_code", code).eq("fiscal_year", fiscalYear)
    )
    .unique();
  if (forYear) return forYear;

  const legacy = await ctx.db
    .query("invoice_series")
    .withIndex("by_restaurant_and_series_code", (q) => q.eq("restaurant_id", restaurantId).eq("series_code", code))
    .filter((q) => q.eq(q.field("fiscal_year"), undefined))
    .first();
  const now = Date.now();
  if (legacy) {
    await ctx.db.patch(legacy._id, { fiscal_year: fiscalYear, updated_at: now });
    return (await ctx.db.get(legacy._id))!;
  }

  const seriesId = await ctx.db.insert("invoice_series", {
    restaurant_id: restaurantId,
    series_code: code,
    series_name: name,
    series_type: type,
    fiscal_year: fiscalYear,
    last_number: 0,
    number_padding: DEFAULT_NUMBER_PADDING,
    is_active: true,
    created_at: now,
    updated_at: now,
  });
  await ctx.db.insert("invoice_audit_log", {
    restaurant_id: restaurantId,
    event_type: "series_created",
    description: `Created invoice series: ${name} (${code}) ${fiscalYear}`,
    metadata: { series_code: code, series_type: type, fiscal_year: fiscalYear },
    created_at: now,
  });
  return (await ctx.db.get(seriesId))!;
}

/**
 * Scale gross line amounts so they sum exactly to `targetCents` (largest
 * remainder), then split each into base and VAT at its own rate.
 */
function buildLines(lines: InvoiceLineInput[], targetCents: number) {
  const gross = lines.reduce((s, l) => s + l.totalCents, 0);
  const sign = targetCents < 0 ? -1 : 1;
  const scaled = lines.map((l) => (gross === 0 ? 0 : (l.totalCents * targetCents) / gross));
  const floored = scaled.map((v) => Math.trunc(v));
  let residue = Math.round(targetCents - floored.reduce((s, v) => s + v, 0));
  const order = scaled
    .map((v, i) => ({ i, frac: Math.abs(v - Math.trunc(v)) }))
    .sort((a, b) => b.frac - a.frac);
  for (const { i } of order) {
    if (residue === 0) break;
    floored[i] += sign;
    residue -= sign;
  }
  return lines.map((line, i) => {
    const total = floored[i];
    const { base, vat } = calculateVatFromTotal(Math.abs(total), line.vatRate);
    const s = total < 0 ? -1 : 1;
    return { ...line, total, base: s * base, vat: s * vat };
  });
}

export async function issueInvoice(
  ctx: MutationCtx,
  input: IssueInvoiceInput
): Promise<{ invoiceId: Id<"invoices">; invoiceNumber: string; invoiceHash: string }> {
  const eligibility = await checkInvoicingEligibility(ctx, input.restaurantId);
  if (!eligibility.canInvoice) {
    throw new ConvexError({ code: "INVOICING_DISABLED", message: eligibility.reason });
  }
  const restaurant = eligibility.restaurant;
  if (input.lines.length === 0) {
    throw new ConvexError({ code: "BAD_REQUEST", message: "An invoice needs at least one line" });
  }

  const now = Date.now();
  const timezone = restaurant.timezone || "Europe/Madrid";
  const fiscalYear = fiscalYearFor(now, timezone);
  // With the customer's fiscal data it is a full invoice, in its own series.
  const isFull = Boolean(input.customer?.nif && input.customer.name && input.customer.address);
  const type = input.rectifies ? "rectificative" : isFull ? "full" : "simplified";
  const series = await getOrCreateSeriesForYear(ctx, input.restaurantId, type, fiscalYear);

  const sequenceNumber = series.last_number + 1;
  const invoiceNumber = generateInvoiceNumber(series.series_code, fiscalYear, sequenceNumber, series.number_padding);
  const issueDateString = formatDateString(now, timezone);
  const issueTimeString = formatTimeString(now, timezone);

  const lines = buildLines(input.lines, Math.round(input.totalCents));
  const subtotal = lines.reduce((s, l) => s + l.base, 0);
  const taxAmount = lines.reduce((s, l) => s + l.vat, 0);
  const totalAmount = lines.reduce((s, l) => s + l.total, 0);
  const rates = [...new Set(lines.map((l) => l.vatRate))];
  const taxBreakdown = rates.map((rate) => {
    const of = lines.filter((l) => l.vatRate === rate);
    return {
      rate,
      base: of.reduce((s, l) => s + l.base, 0),
      tax: of.reduce((s, l) => s + l.vat, 0),
      total: of.reduce((s, l) => s + l.total, 0),
    };
  });

  const previousHash = series.last_invoice_hash || GENESIS_HASH;
  const hashData: InvoiceHashData = {
    invoice_number: invoiceNumber,
    issue_date_string: issueDateString,
    issue_time_string: issueTimeString,
    issuer_nif: restaurant.nif!,
    total_amount: totalAmount,
  };
  const invoiceHash = await calculateInvoiceHash(hashData, previousHash);

  const orderIds = [...new Set([...(input.orderIds ?? []), ...(input.orderId ? [input.orderId] : [])])];

  const invoiceId = await ctx.db.insert("invoices", {
    restaurant_id: input.restaurantId,
    series_id: series._id,
    order_id: input.orderId ?? (orderIds.length === 1 ? orderIds[0] : undefined),
    order_ids: orderIds.length > 0 ? orderIds : undefined,
    rectifies_invoice_id: input.rectifies?.invoiceId,
    transaction_id: input.transactionId,
    invoice_number: invoiceNumber,
    series_code: series.series_code,
    sequence_number: sequenceNumber,
    fiscal_year: fiscalYear,
    document_type: type,
    issue_date: now,
    issue_date_string: issueDateString,
    issue_time_string: issueTimeString,
    issuer_nif: restaurant.nif!,
    issuer_name: restaurant.legal_name!,
    issuer_address: restaurant.fiscal_address!,
    issuer_city: restaurant.fiscal_city || restaurant.city || "",
    issuer_postal_code: restaurant.fiscal_postal_code || restaurant.postal_code || "",
    issuer_province: restaurant.fiscal_province || restaurant.province || "",
    customer_nif: input.customer?.nif,
    customer_name: input.customer?.name,
    customer_address: input.customer?.address,
    subtotal,
    tax_rate: rates.length === 1 ? rates[0] : taxBreakdown.sort((a, b) => Math.abs(b.total) - Math.abs(a.total))[0].rate,
    tax_amount: taxAmount,
    total_amount: totalAmount,
    tax_breakdown: rates.length > 1 ? taxBreakdown : undefined,
    discount_amount: input.discountCents && input.discountCents > 0 ? input.discountCents : undefined,
    payment_method: input.paymentMethod,
    previous_invoice_hash: previousHash,
    invoice_hash: invoiceHash,
    hash_algorithm: "SHA-256",
    rectification_reason: input.rectifies?.reason,
    rectification_type: input.rectifies ? "full_cancellation" : undefined,
    notes: input.notes,
    created_by: input.actor.kind === "user" ? input.actor.userId : undefined,
    created_at: now,
  });

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const qty = line.quantity === 0 ? 1 : line.quantity;
    await ctx.db.insert("invoice_items", {
      invoice_id: invoiceId,
      order_item_id: line.orderItemId,
      description: line.description,
      quantity: line.quantity,
      unit_price: Math.round(line.base / qty),
      subtotal: line.base,
      tax_rate: line.vatRate,
      tax_amount: line.vat,
      total: line.total,
      sort_order: i,
      created_at: now,
    });
  }

  await ctx.db.patch(series._id, {
    last_number: sequenceNumber,
    last_invoice_hash: invoiceHash,
    updated_at: now,
  });

  if (input.transactionId) {
    await ctx.db.patch(input.transactionId, { invoice_id: invoiceId, updated_at: now });
  }

  await ctx.db.insert("invoice_audit_log", {
    restaurant_id: input.restaurantId,
    invoice_id: invoiceId,
    user_id: input.actor.kind === "user" ? input.actor.userId : undefined,
    event_type: input.rectifies ? "invoice_rectified" : "invoice_created",
    description: input.rectifies
      ? `Created rectificative ${invoiceNumber} for invoice ${input.rectifies.invoiceId}`
      : `Created invoice ${invoiceNumber} (${lines.length} lines, ${(totalAmount / 100).toFixed(2)}€)`,
    metadata: {
      transaction_id: input.transactionId,
      order_ids: orderIds,
      total_amount: totalAmount,
      payment_method: input.paymentMethod,
      rectifies_invoice_id: input.rectifies?.invoiceId,
      reason: input.rectifies?.reason,
      actor: input.actor,
    },
    created_at: now,
  });

  await emit<"InvoiceIssued" | "RectificativeIssued", InvoiceIssuedPayload>(ctx, {
    aggregateType: "invoice",
    aggregateId: invoiceId,
    restaurantId: input.restaurantId,
    actor: input.actor,
    occurredAt: now,
    fact: input.rectifies ? "RectificativeIssued" : "InvoiceIssued",
    payload: {
      invoiceId,
      invoiceNumber,
      documentType: type,
      totalCents: totalAmount,
      transactionId: input.transactionId,
      orderIds,
      rectifiesInvoiceId: input.rectifies?.invoiceId,
    },
  });

  return { invoiceId, invoiceNumber, invoiceHash };
}

/** Resolve the VAT rate for an order line: line snapshot, item, restaurant default. */
async function vatRateForOrderItem(
  ctx: MutationCtx,
  orderItem: Doc<"order_items"> | null,
  restaurant: Doc<"restaurants">
): Promise<number> {
  if (orderItem?.vat_rate !== undefined) return orderItem.vat_rate;
  const item = orderItem ? await ctx.db.get(orderItem.menu_item_id) : null;
  return item?.vat_rate ?? restaurant.default_vat_rate ?? 10;
}

export type IssueForTransactionResult =
  | { issued: true; invoiceId: Id<"invoices">; invoiceNumber: string; alreadyExisted: boolean }
  | { issued: false; reason: string };

/**
 * Build and issue the invoice documenting one payment row. Idempotent: a row
 * that already has an invoice returns it. Not eligible restaurants get a
 * reason, not an error, so payments never fail because invoicing is off.
 */
export async function issueInvoiceForTransaction(
  ctx: MutationCtx,
  transactionId: Id<"session_payment_transactions">,
  actor: Actor,
  customer?: { nif?: string; name?: string; address?: string }
): Promise<IssueForTransactionResult> {
  const tx = await ctx.db.get(transactionId);
  if (!tx || !tx.restaurant_id) return { issued: false, reason: "Transaction not found" };
  if (tx.invoice_id) {
    const existing = await ctx.db.get(tx.invoice_id);
    if (existing) return { issued: true, invoiceId: existing._id, invoiceNumber: existing.invoice_number, alreadyExisted: true };
  }
  if ((tx.kind ?? "payment") !== "payment") return { issued: false, reason: "Only payments are invoiced" };
  const charged = tx.charged_amount ?? 0;
  if (charged <= 0) return { issued: false, reason: "Nothing charged" };

  const eligibility = await checkInvoicingEligibility(ctx, tx.restaurant_id);
  if (!eligibility.canInvoice) return { issued: false, reason: eligibility.reason };
  const restaurant = eligibility.restaurant;

  const allocations = await ctx.db
    .query("session_payment_allocations")
    .withIndex("by_transaction_id", (q) => q.eq("transaction_id", transactionId))
    .collect();

  const lines: InvoiceLineInput[] = [];
  const orderIds = new Set<Id<"orders">>();
  if (tx.order_id) orderIds.add(tx.order_id);
  for (const a of allocations.sort((x, y) => (x.sort_order ?? 0) - (y.sort_order ?? 0))) {
    const amount = a.allocated_amount ?? 0;
    if (a.source_type === "adjustment" || amount <= 0) continue; // discounts live on the header
    if (a.source_type === "fee" && !a.order_id) continue; // tip: not part of the sale
    if (a.order_id) orderIds.add(a.order_id);

    if (a.order_item_id) {
      const orderItem = await ctx.db.get(a.order_item_id);
      const quantity =
        orderItem && orderItem.unit_price > 0 ? Math.max(1, Math.round(amount / orderItem.unit_price)) : 1;
      lines.push({
        orderItemId: a.order_item_id,
        description: a.description ?? "Item",
        quantity,
        totalCents: amount,
        vatRate: await vatRateForOrderItem(ctx, orderItem, restaurant),
      });
    } else {
      const order = a.order_id ? await ctx.db.get(a.order_id) : null;
      lines.push({
        description: order ? `Servicio de restauración - Pedido #${order.code ?? String(order._id).slice(-4).toUpperCase()}` : a.description ?? "Servicio",
        quantity: 1,
        totalCents: amount,
        vatRate: restaurant.default_vat_rate ?? 10,
      });
    }
  }
  if (lines.length === 0) return { issued: false, reason: "No invoiceable lines on the payment" };

  const ids = [...orderIds];
  // Lines are documented at what was charged; the header carries the total
  // discount the sale received (pre-applied and payment-time alike).
  const grossLines = lines.reduce((s, l) => s + l.totalCents, 0);
  const result = await issueInvoice(ctx, {
    restaurantId: tx.restaurant_id,
    actor,
    lines,
    totalCents: charged,
    discountCents: Math.max(0, grossLines - charged),
    paymentMethod: tx.payment_method as "cash" | "card" | "digital" | undefined,
    orderId: ids.length === 1 ? ids[0] : undefined,
    orderIds: ids,
    transactionId,
    customer,
  });
  return { issued: true, invoiceId: result.invoiceId, invoiceNumber: result.invoiceNumber, alreadyExisted: false };
}

/**
 * Full-cancellation rectificative for an issued invoice. One per original;
 * a rectificative cannot itself be rectified.
 */
export async function issueRectificative(
  ctx: MutationCtx,
  args: { invoiceId: Id<"invoices">; reason: string; actor: Actor; transactionId?: Id<"session_payment_transactions"> }
): Promise<{ invoiceId: Id<"invoices">; invoiceNumber: string; invoiceHash: string; rectifiedInvoiceNumber: string }> {
  const original = await ctx.db.get(args.invoiceId);
  if (!original) throw new ConvexError({ code: "NOT_FOUND", message: "Original invoice not found" });
  if (original.document_type === "rectificative") {
    throw new ConvexError({
      code: "INVALID_OPERATION",
      message: "Cannot create a rectificative invoice for another rectificative invoice. Rectify the original invoice instead.",
    });
  }
  const existing = await ctx.db
    .query("invoices")
    .withIndex("by_rectifies_invoice", (q) => q.eq("rectifies_invoice_id", args.invoiceId))
    .unique();
  if (existing) {
    throw new ConvexError({
      code: "ALREADY_EXISTS",
      message: `Rectificative invoice ${existing.invoice_number} already exists for invoice ${original.invoice_number}.`,
    });
  }
  const items = await ctx.db
    .query("invoice_items")
    .withIndex("by_invoice_id", (q) => q.eq("invoice_id", args.invoiceId))
    .collect();
  const result = await issueInvoice(ctx, {
    restaurantId: original.restaurant_id,
    actor: args.actor,
    lines: items
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((it) => ({
        orderItemId: it.order_item_id,
        description: it.description,
        quantity: -it.quantity,
        totalCents: -it.total,
        vatRate: it.tax_rate,
      })),
    totalCents: -original.total_amount,
    discountCents: undefined,
    paymentMethod: original.payment_method,
    orderId: original.order_id,
    orderIds: original.order_ids,
    transactionId: args.transactionId,
    customer: { nif: original.customer_nif, name: original.customer_name, address: original.customer_address },
    rectifies: { invoiceId: args.invoiceId, reason: args.reason },
  });
  return { ...result, rectifiedInvoiceNumber: original.invoice_number };
}

/**
 * InvoiceCustomerDataAdded (decision D6): an issued document is never edited.
 * The simplified invoice is cancelled by a rectificative and a full invoice
 * with the customer's data replaces it. No money moves.
 */
export async function replaceWithFullInvoice(
  ctx: MutationCtx,
  args: { invoice: Doc<"invoices">; customer: { nif: string; name: string; address: string }; actor: Actor }
): Promise<{ invoiceId: Id<"invoices">; invoiceNumber: string; rectificativeNumber: string }> {
  const { invoice } = args;
  const items = await ctx.db
    .query("invoice_items")
    .withIndex("by_invoice_id", (q) => q.eq("invoice_id", invoice._id))
    .collect();
  const rectificative = await issueRectificative(ctx, {
    invoiceId: invoice._id,
    reason: "Canje por factura completa",
    actor: args.actor,
  });
  const full = await issueInvoice(ctx, {
    restaurantId: invoice.restaurant_id,
    actor: args.actor,
    lines: items
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((it) => ({
        orderItemId: it.order_item_id,
        description: it.description,
        quantity: it.quantity,
        totalCents: it.total,
        vatRate: it.tax_rate,
      })),
    totalCents: invoice.total_amount,
    discountCents: invoice.discount_amount,
    paymentMethod: invoice.payment_method,
    orderId: invoice.order_id,
    orderIds: invoice.order_ids,
    transactionId: invoice.transaction_id,
    customer: args.customer,
  });
  return { invoiceId: full.invoiceId, invoiceNumber: full.invoiceNumber, rectificativeNumber: rectificative.invoiceNumber };
}

/** Invoices issued for an order that have not been rectified yet. */
export async function findOpenInvoicesForOrder(
  ctx: MutationCtx,
  orderId: Id<"orders">
): Promise<Doc<"invoices">[]> {
  const direct = await ctx.db
    .query("invoices")
    .withIndex("by_order_id", (q) => q.eq("order_id", orderId))
    .collect();
  const result: Doc<"invoices">[] = [];
  for (const inv of direct) {
    if (inv.document_type === "rectificative") continue;
    const rect = await ctx.db
      .query("invoices")
      .withIndex("by_rectifies_invoice", (q) => q.eq("rectifies_invoice_id", inv._id))
      .first();
    if (!rect) result.push(inv);
  }
  return result;
}

export type InvoiceInfo =
  | { invoiceId: Id<"invoices">; invoiceNumber: string; success: true }
  | { invoiceId: Id<"invoices">; invoiceNumber: string; success: false; error?: string };

/**
 * Shape the register screens expect after a payment: the invoice the policy
 * issued for the ledger row, or the reason there is none.
 */
export async function invoiceInfoForTransaction(
  ctx: MutationCtx,
  transactionId: Id<"session_payment_transactions">
): Promise<InvoiceInfo> {
  const tx = await ctx.db.get(transactionId);
  const invoice = tx?.invoice_id ? await ctx.db.get(tx.invoice_id) : null;
  if (invoice) return { invoiceId: invoice._id, invoiceNumber: invoice.invoice_number, success: true };
  const reason = tx?.restaurant_id
    ? await checkInvoicingEligibility(ctx, tx.restaurant_id).then((e) => (e.canInvoice ? "No invoiceable lines" : e.reason))
    : "Transaction not found";
  return { invoiceId: "" as Id<"invoices">, invoiceNumber: "", success: false, error: reason };
}

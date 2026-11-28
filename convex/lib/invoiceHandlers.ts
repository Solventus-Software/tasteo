import { ConvexError } from "convex/values";
import { Id } from "../_generated/dataModel";
import { MutationCtx, QueryCtx } from "../lib/server";
import { requireCurrentUser } from "./auth";
import { requirePermission } from "./permissions";
import { requireElevatedOrderEditPermission } from "./orderCore";
import { formatDateString, formatTimeString } from "./invoiceCore";
import { isValidSpanishNif } from "./spanishNif";
import { getOrderItemDisplayName } from "./sessionPayments";
import { calculateInvoiceHash, GENESIS_HASH, type InvoiceHashData } from "./invoiceHash";
import { issueInvoice, issueInvoiceForTransaction, issueRectificative, replaceWithFullInvoice } from "./domain";

export async function createFromOrderHandler(
  ctx: MutationCtx,
  args: {
    orderId: Id<"orders">;
    customerNif?: string;
    customerName?: string;
    customerAddress?: string;
    notes?: string;
  }
): Promise<{
  invoiceId: Id<"invoices">;
  invoiceNumber: string;
  invoiceHash: string;
}> {
  const user = await requireCurrentUser(ctx);
  const order = await ctx.db.get(args.orderId);
  if (!order) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Order not found" });
  }
  await requirePermission(ctx, order.restaurant_id, "orders");

  const restaurant = await ctx.db.get(order.restaurant_id);
  if (!restaurant) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Restaurant not found" });
  }
  if (!restaurant.invoicing_enabled) {
    throw new ConvexError({
      code: "INVOICING_DISABLED",
      message: "Invoicing is not enabled for this restaurant. Enable it in settings first.",
    });
  }
  if (!restaurant.nif || !restaurant.legal_name || !restaurant.fiscal_address) {
    throw new ConvexError({
      code: "MISSING_FISCAL_DATA",
      message:
        "Restaurant is missing required fiscal data (NIF, legal name, or fiscal address). Update fiscal settings first.",
    });
  }
  if (order.payment_status !== "paid") {
    throw new ConvexError({
      code: "INVALID_STATE",
      message: `Cannot create invoice for order with payment status '${order.payment_status}'. Order must be paid first.`,
    });
  }
  const existingInvoice = await ctx.db
    .query("invoices")
    .withIndex("by_order_id", (q) => q.eq("order_id", args.orderId))
    .first();
  if (existingInvoice) {
    throw new ConvexError({
      code: "ALREADY_EXISTS",
      message: `Invoice ${existingInvoice.invoice_number} already exists for this order.`,
    });
  }

  const actor = { kind: "user" as const, userId: user._id };
  const customer = { nif: args.customerNif, name: args.customerName, address: args.customerAddress };

  // Preferred: document the payment row that settled the order.
  const payment = await ctx.db
    .query("session_payment_transactions")
    .withIndex("by_order_id", (q) => q.eq("order_id", args.orderId))
    .filter((q) => q.eq(q.field("kind"), "payment"))
    .first();
  if (payment && !payment.invoice_id) {
    const issued = await issueInvoiceForTransaction(ctx, payment._id, actor, customer);
    if (issued.issued) {
      const invoice = (await ctx.db.get(issued.invoiceId))!;
      return { invoiceId: invoice._id, invoiceNumber: invoice.invoice_number, invoiceHash: invoice.invoice_hash };
    }
  }

  // Legacy orders paid before the ledger existed: build lines from the order.
  const orderItems = await ctx.db
    .query("order_items")
    .withIndex("by_order_id", (q) => q.eq("order_id", args.orderId))
    .collect();
  const lines = [];
  for (const orderItem of orderItems) {
    const menuItem = await ctx.db.get(orderItem.menu_item_id);
    lines.push({
      orderItemId: orderItem._id,
      description: getOrderItemDisplayName(menuItem, orderItem.special_instructions),
      quantity: orderItem.quantity,
      totalCents: orderItem.total_price,
      vatRate: orderItem.vat_rate ?? menuItem?.vat_rate ?? restaurant.default_vat_rate ?? 10,
    });
  }
  const total = order.total_amount ?? 0;
  const discount = Math.max(0, Math.min(order.discount_amount ?? 0, total));
  return issueInvoice(ctx, {
    restaurantId: order.restaurant_id,
    actor,
    lines,
    totalCents: total - discount,
    discountCents: discount,
    paymentMethod: order.payment_method,
    orderId: args.orderId,
    customer,
    notes: args.notes,
  });
}

export async function createRectificativeHandler(
  ctx: MutationCtx,
  args: {
    invoiceId: Id<"invoices">;
    reason: string;
    rectificationType: "full_cancellation" | "correction";
  }
): Promise<{
  invoiceId: Id<"invoices">;
  invoiceNumber: string;
  invoiceHash: string;
  rectifiedInvoiceNumber: string;
}> {
  const user = await requireCurrentUser(ctx);
  const original = await ctx.db.get(args.invoiceId);
  if (!original) {
    throw new ConvexError({ code: "NOT_FOUND", message: "Original invoice not found" });
  }
  // Cancelling an issued invoice is an accounting act, not table service.
  await requireElevatedOrderEditPermission(ctx, original.restaurant_id);
  if (args.rectificationType !== "full_cancellation") {
    // A "correction" used to copy the original with positive amounts, doubling
    // revenue in exports. Until a partial-correction model exists (spec D6),
    // only full cancellations are issued.
    throw new ConvexError({
      code: "INVALID_OPERATION",
      message: "Only full-cancellation rectificatives are supported",
    });
  }
  return issueRectificative(ctx, {
    invoiceId: args.invoiceId,
    reason: args.reason,
    actor: { kind: "user", userId: user._id },
  });
}

export async function recordPrintHandler(
  ctx: MutationCtx,
  args: { invoiceId: Id<"invoices"> }
): Promise<{ success: boolean }> {
  const user = await requireCurrentUser(ctx);
  const now = Date.now();

  const invoice = await ctx.db.get(args.invoiceId);
  if (!invoice) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Invoice not found",
    });
  }

  await requirePermission(ctx, invoice.restaurant_id, "orders");

  const currentPrintCount = invoice.printed_count || 0;
  const isFirstPrint = !invoice.printed_at;

  await ctx.db.patch(args.invoiceId, {
    printed_at: invoice.printed_at || now,
    printed_count: currentPrintCount + 1,
  });

  await ctx.db.insert("invoice_audit_log", {
    restaurant_id: invoice.restaurant_id,
    invoice_id: args.invoiceId,
    user_id: user._id,
    event_type: "invoice_printed",
    description: `Invoice ${invoice.invoice_number} printed (print #${currentPrintCount + 1})`,
    metadata: {
      print_number: currentPrintCount + 1,
      is_first_print: isFirstPrint,
      invoice_number: invoice.invoice_number,
    },
    created_at: now,
  });

  return { success: true };
}

export async function addCustomerDataHandler(
  ctx: MutationCtx,
  args: {
    invoiceId: Id<"invoices">;
    customerNif: string;
    customerName: string;
    customerAddress: string;
  }
): Promise<{
  success: boolean;
  invoiceId: Id<"invoices">;
  invoiceNumber: string;
}> {
  const user = await requireCurrentUser(ctx);
  const now = Date.now();

  const normalizedNif = args.customerNif.toUpperCase().trim();
  if (!isValidSpanishNif(normalizedNif)) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message:
        "NIF/CIF inválido: revisa el número y el carácter de control.",
    });
  }

  const invoice = await ctx.db.get(args.invoiceId);
  if (!invoice) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Factura no encontrada",
    });
  }

  await requirePermission(ctx, invoice.restaurant_id, "orders");

  if (invoice.document_type !== "simplified" || invoice.customer_nif) {
    throw new ConvexError({
      code: "CONFLICT",
      message: "Solo se pueden añadir datos del cliente a una factura simplificada sin ellos.",
    });
  }
  const rectifiedBy = await ctx.db
    .query("invoices")
    .withIndex("by_rectifies_invoice", (q) => q.eq("rectifies_invoice_id", invoice._id))
    .first();
  if (rectifiedBy) {
    throw new ConvexError({
      code: "CONFLICT",
      message: `La factura ${invoice.invoice_number} está anulada por ${rectifiedBy.invoice_number}; no se le pueden añadir datos del cliente.`,
    });
  }
  const customer = {
    nif: normalizedNif,
    name: args.customerName.trim(),
    address: args.customerAddress.trim(),
  };
  if (!customer.name || !customer.address) {
    throw new ConvexError({ code: "BAD_REQUEST", message: "El nombre y la dirección del cliente son obligatorios" });
  }

  const full = await replaceWithFullInvoice(ctx, {
    invoice,
    customer,
    actor: { kind: "user", userId: user._id },
  });

  await ctx.db.insert("invoice_audit_log", {
    restaurant_id: invoice.restaurant_id,
    invoice_id: full.invoiceId,
    user_id: user._id,
    event_type: "customer_data_added",
    description: `Factura simplificada ${invoice.invoice_number} canjeada por ${full.invoiceNumber} (rectificativa ${full.rectificativeNumber})`,
    metadata: {
      replaced_invoice_number: invoice.invoice_number,
      invoice_number: full.invoiceNumber,
      rectificative_number: full.rectificativeNumber,
      customer_nif: customer.nif,
      customer_name: customer.name,
      added_by_user_id: user._id,
    },
    created_at: now,
  });

  return { success: true, invoiceId: full.invoiceId, invoiceNumber: full.invoiceNumber };
}

export async function getByIdHandler(
  ctx: QueryCtx,
  args: { invoiceId: Id<"invoices"> }
) {
  await requireCurrentUser(ctx);

  const invoice = await ctx.db.get(args.invoiceId);
  if (!invoice) {
    return null;
  }

  await requirePermission(ctx, invoice.restaurant_id, "orders");

  const items = await ctx.db
    .query("invoice_items")
    .withIndex("by_invoice_id", (q) => q.eq("invoice_id", args.invoiceId))
    .collect();

  const sortedItems = items.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

  let originalInvoice = null;
  if (invoice.rectifies_invoice_id) {
    originalInvoice = await ctx.db.get(invoice.rectifies_invoice_id);
  }

  let rectificativeInvoice = null;
  const rectificative = await ctx.db
    .query("invoices")
    .withIndex("by_rectifies_invoice", (q) => q.eq("rectifies_invoice_id", args.invoiceId))
    .unique();

  if (rectificative) {
    rectificativeInvoice = rectificative;
  }

  // Resolve linked orders from order_ids (preferred), order_id, or partial_payment_id fallback
  const linkedOrdersMap = new Map<string, { _id: Id<"orders">; code?: string }>();

  // Primary: order_ids array (set at invoice creation for partial payments)
  if (invoice.order_ids && invoice.order_ids.length > 0) {
    for (const oid of invoice.order_ids) {
      const order = await ctx.db.get(oid);
      if (order) {
        linkedOrdersMap.set(order._id, { _id: order._id, code: order.code });
      }
    }
  }

  // Fallback: single order_id (full-order invoices, legacy partial payments)
  if (linkedOrdersMap.size === 0 && invoice.order_id) {
    const order = await ctx.db.get(invoice.order_id);
    if (order) {
      linkedOrdersMap.set(order._id, { _id: order._id, code: order.code });
    }
  }

  // Last resort: resolve via partial_payment_id on order items
  if (linkedOrdersMap.size === 0 && invoice.partial_payment_id) {
    const paidItems = await ctx.db
      .query("order_items")
      .withIndex("by_partial_payment_id", (q) =>
        q.eq("partial_payment_id", invoice.partial_payment_id!)
      )
      .collect();
    const orderIds = new Set(paidItems.map((item) => item.order_id));
    for (const orderId of orderIds) {
      const order = await ctx.db.get(orderId);
      if (order) {
        linkedOrdersMap.set(order._id, { _id: order._id, code: order.code });
      }
    }
  }

  const linkedOrders = Array.from(linkedOrdersMap.values());

  return {
    ...invoice,
    items: sortedItems,
    original_invoice: originalInvoice,
    rectificative_invoice: rectificativeInvoice,
    // Keep linked_order for backward compat (first order or null)
    linked_order: linkedOrders[0] ?? null,
    linked_orders: linkedOrders,
  };
}

export async function getByOrderIdHandler(
  ctx: QueryCtx,
  args: { orderId: Id<"orders"> }
) {
  await requireCurrentUser(ctx);

  const order = await ctx.db.get(args.orderId);
  if (!order) {
    return [];
  }

  await requirePermission(ctx, order.restaurant_id, "orders");

  // 1. Direct order_id link (fast indexed path — single-order invoices)
  const directInvoices = await ctx.db
    .query("invoices")
    .withIndex("by_order_id", (q) => q.eq("order_id", args.orderId))
    .collect();

  const seenIds = new Set(directInvoices.map((inv) => inv._id));
  const allInvoices = [...directInvoices];

  // 2. Invoices with this order in order_ids (multi-order partial payments)
  //    Scoped to restaurant + date window to keep the scan bounded.
  const orderDate = order.created_at ?? order._creationTime;
  const dayMs = 24 * 60 * 60 * 1000;
  const recentInvoices = await ctx.db
    .query("invoices")
    .withIndex("by_restaurant_and_date", (q) =>
      q
        .eq("restaurant_id", order.restaurant_id)
        .gte("issue_date", orderDate - dayMs)
        .lte("issue_date", orderDate + 7 * dayMs)
    )
    .collect();
  for (const inv of recentInvoices) {
    if (inv.order_ids?.includes(args.orderId) && !seenIds.has(inv._id)) {
      seenIds.add(inv._id);
      allInvoices.push(inv);
    }
  }

  // 3. Fallback: invoices via partial_payment_id on order items (legacy)
  if (allInvoices.length === 0) {
    const orderItems = await ctx.db
      .query("order_items")
      .withIndex("by_order_id", (q) => q.eq("order_id", args.orderId))
      .collect();

    const partialPaymentIds = new Set(
      orderItems
        .map((item) => item.partial_payment_id)
        .filter((id): id is string => !!id)
    );

    for (const ppId of partialPaymentIds) {
      const invoice = await ctx.db
        .query("invoices")
        .withIndex("by_partial_payment_id", (q) => q.eq("partial_payment_id", ppId))
        .unique();
      if (invoice && !seenIds.has(invoice._id)) {
        seenIds.add(invoice._id);
        allInvoices.push(invoice);
      }
    }
  }

  return allInvoices;
}

export async function getByDateRangeHandler(
  ctx: QueryCtx,
  args: {
    restaurantId: Id<"restaurants">;
    startDate: number;
    endDate: number;
    documentType?: "simplified" | "full" | "rectificative";
    limit?: number;
  }
) {
  await requireCurrentUser(ctx);

  await requirePermission(ctx, args.restaurantId, "orders");

  const invoicesQuery = ctx.db
    .query("invoices")
    .withIndex("by_restaurant_and_date", (q) =>
      q
        .eq("restaurant_id", args.restaurantId)
        .gte("issue_date", args.startDate)
        .lte("issue_date", args.endDate)
    );

  let invoices = await invoicesQuery.collect();

  if (args.documentType) {
    invoices = invoices.filter((invoice) => invoice.document_type === args.documentType);
  }

  invoices.sort((a, b) => b.issue_date - a.issue_date);

  if (args.limit && args.limit > 0) {
    invoices = invoices.slice(0, args.limit);
  }

  return invoices;
}

export async function validateChainHandler(
  ctx: QueryCtx,
  args: {
    restaurantId: Id<"restaurants">;
    seriesCode?: string;
    fiscalYear?: number;
  }
): Promise<{
  valid: boolean;
  message: string;
  checkedCount: number;
  errors: Array<{ invoiceNumber: string; error: string }>;
}> {
  await requireCurrentUser(ctx);

  await requirePermission(ctx, args.restaurantId, "orders");

  // One fiscal year at a time (spec step 9): the chain is per series and
  // year, so this is the natural unit and keeps the read bounded.
  const fiscalYear = args.fiscalYear ?? new Date().getUTCFullYear();
  const dayMs = 24 * 60 * 60 * 1000;
  const yearStart = Date.UTC(fiscalYear, 0, 1) - dayMs;
  const yearEnd = Date.UTC(fiscalYear + 1, 0, 1) + dayMs;
  const VALIDATE_CAP = 5000;
  const inRange = await ctx.db
    .query("invoices")
    .withIndex("by_restaurant_and_date", (q) =>
      q.eq("restaurant_id", args.restaurantId).gte("issue_date", yearStart).lt("issue_date", yearEnd)
    )
    .take(VALIDATE_CAP);
  let invoices = inRange.filter((invoice) => invoice.fiscal_year === fiscalYear);
  if (args.seriesCode) {
    invoices = invoices.filter((invoice) => invoice.series_code === args.seriesCode);
  }
  if (inRange.length === VALIDATE_CAP) {
    return {
      valid: false,
      message: `More than ${VALIDATE_CAP} invoices in ${fiscalYear}; validate one series at a time.`,
      checkedCount: 0,
      errors: [],
    };
  }

  invoices.sort((a, b) => a.issue_date - b.issue_date);

  if (invoices.length === 0) {
    return {
      valid: true,
      message: "No invoices to validate",
      checkedCount: 0,
      errors: [],
    };
  }

  const errors: Array<{ invoiceNumber: string; error: string }> = [];

  for (let i = 0; i < invoices.length; i++) {
    const invoice = invoices[i];

    const hashData: InvoiceHashData = {
      invoice_number: invoice.invoice_number,
      issue_date_string: invoice.issue_date_string,
      issue_time_string: invoice.issue_time_string,
      issuer_nif: invoice.issuer_nif,
      total_amount: invoice.total_amount,
    };

    const calculatedHash = await calculateInvoiceHash(hashData, invoice.previous_invoice_hash);

    if (calculatedHash !== invoice.invoice_hash) {
      errors.push({
        invoiceNumber: invoice.invoice_number,
        error:
          "Hash mismatch: stored hash doesn't match calculated hash. Invoice data may have been tampered with.",
      });
    }

    if (i > 0) {
      const previousInvoice = invoices[i - 1];

      if (invoice.series_code === previousInvoice.series_code) {
        if (invoice.previous_invoice_hash !== previousInvoice.invoice_hash) {
          errors.push({
            invoiceNumber: invoice.invoice_number,
            error: `Chain link broken: previous_invoice_hash doesn't match actual previous invoice (${previousInvoice.invoice_number}). Chain integrity compromised.`,
          });
        }
      }
    } else if (invoice.previous_invoice_hash !== GENESIS_HASH) {
      errors.push({
        invoiceNumber: invoice.invoice_number,
        error:
          "First invoice in set doesn't reference GENESIS_HASH. Either missing earlier invoices or chain start is corrupted.",
      });
    }
  }

  const valid = errors.length === 0;

  return {
    valid,
    message: valid
      ? `Successfully validated ${invoices.length} invoices. Hash chain integrity confirmed.`
      : `Found ${errors.length} error(s) in ${invoices.length} invoices. Hash chain integrity compromised.`,
    checkedCount: invoices.length,
    errors,
  };
}

export async function exportForAuditHandler(
  ctx: QueryCtx,
  args: {
    restaurantId: Id<"restaurants">;
    startDate: number;
    endDate: number;
  }
) {
  const user = await requireCurrentUser(ctx);
  const now = Date.now();

  await requirePermission(ctx, args.restaurantId, "orders");

  const restaurant = await ctx.db.get(args.restaurantId);
  if (!restaurant) {
    throw new ConvexError({
      code: "NOT_FOUND",
      message: "Restaurant not found",
    });
  }

  // Bounded export (spec step 9): the caller narrows the period when truncated.
  const EXPORT_CAP = 2000;
  const invoices = await ctx.db
    .query("invoices")
    .withIndex("by_restaurant_and_date", (q) =>
      q
        .eq("restaurant_id", args.restaurantId)
        .gte("issue_date", args.startDate)
        .lte("issue_date", args.endDate)
    )
    .take(EXPORT_CAP);
  const truncated = invoices.length === EXPORT_CAP;
  invoices.sort((a, b) => a.issue_date - b.issue_date);

  const invoicesWithItems = await Promise.all(
    invoices.map(async (invoice) => {
      const items = await ctx.db
        .query("invoice_items")
        .withIndex("by_invoice_id", (q) => q.eq("invoice_id", invoice._id))
        .collect();

      return {
        ...invoice,
        subtotal_euros: invoice.subtotal / 100,
        tax_amount_euros: invoice.tax_amount / 100,
        total_amount_euros: invoice.total_amount / 100,
        discount_amount_euros: invoice.discount_amount ? invoice.discount_amount / 100 : null,
        items: items
          .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
          .map((item) => ({
            ...item,
            unit_price_euros: item.unit_price / 100,
            subtotal_euros: item.subtotal / 100,
            tax_amount_euros: item.tax_amount / 100,
            total_euros: item.total / 100,
            discount_amount_euros: item.discount_amount ? item.discount_amount / 100 : null,
          })),
      };
    })
  );

  const auditLog = await ctx.db
    .query("invoice_audit_log")
    .withIndex("by_restaurant_and_date", (q) =>
      q
        .eq("restaurant_id", args.restaurantId)
        .gte("created_at", args.startDate)
        .lte("created_at", args.endDate)
    )
    .collect();

  auditLog.sort((a, b) => a.created_at - b.created_at);

  const simplifiedInvoices = invoices.filter((invoice) => invoice.document_type === "simplified");
  const rectificativeInvoices = invoices.filter(
    (invoice) => invoice.document_type === "rectificative"
  );

  const totalBase = invoices.reduce((sum, invoice) => sum + invoice.subtotal, 0);
  const totalTax = invoices.reduce((sum, invoice) => sum + invoice.tax_amount, 0);
  const totalAmount = invoices.reduce((sum, invoice) => sum + invoice.total_amount, 0);

  const timezone = restaurant.timezone || "Europe/Madrid";
  const startDateStr = formatDateString(args.startDate, timezone);
  const endDateStr = formatDateString(args.endDate, timezone);

  return {
    export_info: {
      timestamp: now,
      export_date: formatDateString(now, timezone),
      export_time: formatTimeString(now, timezone),
      exported_by: user._id,
      system: "Tasteo POS - Spanish Invoicing Module",
      period_start: startDateStr,
      period_end: endDateStr,
      truncated,
      cap: EXPORT_CAP,
    },
    issuer: {
      nif: restaurant.nif,
      name: restaurant.legal_name,
      address: restaurant.fiscal_address,
      city: restaurant.fiscal_city || restaurant.city,
      postal_code: restaurant.fiscal_postal_code || restaurant.postal_code,
      province: restaurant.fiscal_province || restaurant.province,
    },
    summary: {
      total_invoices: invoices.length,
      simplified_count: simplifiedInvoices.length,
      full_count: invoices.filter((invoice) => invoice.document_type === "full").length,
      rectificative_count: rectificativeInvoices.length,
      total_base_cents: totalBase,
      total_base_euros: totalBase / 100,
      total_tax_cents: totalTax,
      total_tax_euros: totalTax / 100,
      total_amount_cents: totalAmount,
      total_amount_euros: totalAmount / 100,
    },
    invoices: invoicesWithItems,
    audit_log: auditLog,
  };
}

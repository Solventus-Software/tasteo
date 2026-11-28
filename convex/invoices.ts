/**
 * Convex Invoices Queries and Mutations
 *
 * Public API wiring for invoice operations.
 * Core invoice logic and handler implementations live in
 * ./lib/invoiceCore and ./lib/invoiceHandlers.
 */

import { assertInvoicingEnabled } from "./lib/serviceConfig";
import { mutation, query } from "./lib/server";
import { v } from "convex/values";
import {
  addCustomerDataHandler,
  createFromOrderHandler,
  createRectificativeHandler,
  exportForAuditHandler,
  getByDateRangeHandler,
  getByIdHandler,
  getByOrderIdHandler,
  recordPrintHandler,
  validateChainHandler,
} from "./lib/invoiceHandlers";

export type { InvoicingEligibility } from "./lib/invoiceCore";
export { checkInvoicingEligibility } from "./lib/invoiceCore";

export const createFromOrder = mutation({
  args: {
    orderId: v.id("orders"),
    customerNif: v.optional(v.string()),
    customerName: v.optional(v.string()),
    customerAddress: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  returns: v.object({
    invoiceId: v.id("invoices"),
    invoiceNumber: v.string(),
    invoiceHash: v.string(),
  }),
  handler: async (ctx, args) => {
    assertInvoicingEnabled();
    return createFromOrderHandler(ctx, args);
  },
});

export const createRectificative = mutation({
  args: {
    invoiceId: v.id("invoices"),
    reason: v.string(),
    rectificationType: v.union(v.literal("full_cancellation"), v.literal("correction")),
  },
  returns: v.object({
    invoiceId: v.id("invoices"),
    invoiceNumber: v.string(),
    invoiceHash: v.string(),
    rectifiedInvoiceNumber: v.string(),
  }),
  handler: async (ctx, args) => {
    assertInvoicingEnabled();
    return createRectificativeHandler(ctx, args);
  },
});

export const recordPrint = mutation({
  args: {
    invoiceId: v.id("invoices"),
  },
  returns: v.object({
    success: v.boolean(),
  }),
  handler: async (ctx, args) => {
    assertInvoicingEnabled();
    return recordPrintHandler(ctx, args);
  },
});

export const addCustomerData = mutation({
  args: {
    invoiceId: v.id("invoices"),
    customerNif: v.string(),
    customerName: v.string(),
    customerAddress: v.string(),
  },
  returns: v.object({
    success: v.boolean(),
    invoiceId: v.id("invoices"),
    invoiceNumber: v.string(),
  }),
  handler: async (ctx, args) => {
    assertInvoicingEnabled();
    return addCustomerDataHandler(ctx, args);
  },
});

export const getById = query({
  args: {
    invoiceId: v.id("invoices"),
  },
  handler: getByIdHandler,
});

export const getByOrderId = query({
  args: {
    orderId: v.id("orders"),
  },
  handler: getByOrderIdHandler,
});

export const getByDateRange = query({
  args: {
    restaurantId: v.id("restaurants"),
    startDate: v.number(),
    endDate: v.number(),
    documentType: v.optional(v.union(v.literal("simplified"), v.literal("full"), v.literal("rectificative"))),
    limit: v.optional(v.number()),
  },
  handler: getByDateRangeHandler,
});

export const validateChain = query({
  args: {
    restaurantId: v.id("restaurants"),
    seriesCode: v.optional(v.string()),
    fiscalYear: v.optional(v.number()),
  },
  handler: validateChainHandler,
});

export const exportForAudit = query({
  args: {
    restaurantId: v.id("restaurants"),
    startDate: v.number(),
    endDate: v.number(),
  },
  handler: exportForAuditHandler,
});

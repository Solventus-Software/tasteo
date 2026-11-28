/**
 * React hooks for invoice operations
 *
 * These hooks provide access to the Spanish invoicing system API.
 * All operations require authentication and appropriate restaurant permissions.
 *
 * @see convex/invoices.ts for backend implementation
 * @see docs/self-hosting.md (Invoicing)
 */

import { getErrorMessage } from '@/lib/hooks/convex-mutation-helpers';
import { msg } from '@/lib/i18n/msg';
import { useQuery, useMutation } from 'convex/react';
import { useConvexAuth } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Id, Doc } from '@/convex/_generated/dataModel';
import { toast } from 'sonner';

// =============================================================================
// Types
// =============================================================================

/**
 * Invoice item with all fields from the database
 */
export type InvoiceItem = Doc<'invoice_items'>;

/**
 * Invoice with items and related invoice references
 * This is the type returned by getById query
 */
export type InvoiceWithItems = Doc<'invoices'> & {
  items: InvoiceItem[];
  original_invoice: Doc<'invoices'> | null;
  rectificative_invoice: Doc<'invoices'> | null;
};

/**
 * Invoice list item (without items, for list views)
 */
export type InvoiceListItem = Doc<'invoices'>;

/**
 * Chain validation result
 */
export type ChainValidationResult = {
  valid: boolean;
  message: string;
  checkedCount: number;
  errors: Array<{ invoiceNumber: string; error: string }>;
};

/**
 * Audit export result structure
 */
export type AuditExportResult = {
  export_info: {
    timestamp: number;
    export_date: string;
    export_time: string;
    exported_by: Id<'users'>;
    system: string;
    period_start: string;
    period_end: string;
  };
  issuer: {
    nif: string | undefined;
    name: string | undefined;
    address: string | undefined;
    city: string | undefined;
    postal_code: string | undefined;
    province: string | undefined;
  };
  summary: {
    total_invoices: number;
    simplified_count: number;
    rectificative_count: number;
    total_base_cents: number;
    total_base_euros: number;
    total_tax_cents: number;
    total_tax_euros: number;
    total_amount_cents: number;
    total_amount_euros: number;
  };
  invoices: Array<Doc<'invoices'> & {
    subtotal_euros: number;
    tax_amount_euros: number;
    total_amount_euros: number;
    discount_amount_euros: number | null;
    items: Array<Doc<'invoice_items'> & {
      unit_price_euros: number;
      subtotal_euros: number;
      tax_amount_euros: number;
      total_euros: number;
      discount_amount_euros: number | null;
    }>;
  }>;
  audit_log: Doc<'invoice_audit_log'>[];
};

// =============================================================================
// Query Hooks
// =============================================================================

/**
 * Get all invoices for an order
 *
 * Returns the invoices associated with an order. For split payments,
 * an order may have multiple invoices (one per partial payment).
 *
 * @param orderId - The order ID to look up
 * @returns Array of invoices (empty if none found)
 */
export function useInvoicesByOrderId(orderId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.invoices.getByOrderId,
    isAuthenticated && orderId
      ? { orderId: orderId as Id<'orders'> }
      : 'skip'
  );

  const raw = data ?? [];
  const invoices = Array.isArray(raw) ? raw : [raw];

  return {
    invoices,
    isLoading: data === undefined && !!orderId,
    error: null,
  };
}

/**
 * @deprecated Use useInvoicesByOrderId instead (returns array for split payments)
 */
export function useInvoiceByOrderId(orderId: string | undefined) {
  const { invoices, isLoading, error } = useInvoicesByOrderId(orderId);
  return {
    invoice: invoices[0] ?? null,
    isLoading,
    error,
  };
}

/**
 * Get an invoice by ID with full details including items
 *
 * Returns the invoice with:
 * - All invoice fields
 * - Items array (sorted by sort_order)
 * - original_invoice (if this is a rectificative)
 * - rectificative_invoice (if this has been rectified)
 *
 * @param invoiceId - The invoice ID to fetch
 * @returns Invoice with items and related invoices, or null if not found
 */
export function useInvoiceById(invoiceId: string | undefined) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.invoices.getById,
    isAuthenticated && invoiceId
      ? { invoiceId: invoiceId as Id<'invoices'> }
      : 'skip'
  );

  return {
    invoice: data ?? null,
    isLoading: data === undefined && !!invoiceId,
    error: null,
  };
}

/**
 * Get invoices for a restaurant within a date range
 *
 * @param restaurantId - Restaurant to query
 * @param startDate - Start of date range (timestamp in milliseconds)
 * @param endDate - End of date range (timestamp in milliseconds)
 * @param options - Optional filtering options
 * @returns Array of invoices (without items for performance)
 */
export function useInvoicesByDateRange(
  restaurantId: string | undefined,
  startDate: number | undefined,
  endDate: number | undefined,
  options?: {
    documentType?: 'simplified' | 'full' | 'rectificative';
    limit?: number;
  }
) {
  const { isAuthenticated } = useConvexAuth();

  const data = useQuery(
    api.invoices.getByDateRange,
    isAuthenticated && restaurantId && startDate !== undefined && endDate !== undefined
      ? {
          restaurantId: restaurantId as Id<'restaurants'>,
          startDate,
          endDate,
          documentType: options?.documentType,
          limit: options?.limit,
        }
      : 'skip'
  );

  return {
    invoices: data ?? [],
    isLoading: data === undefined && !!restaurantId,
    error: null,
  };
}

/**
 * Create a rectificative invoice to cancel or correct an existing invoice
 *
 * Spanish law prohibits modifying issued invoices. To cancel or correct,
 * a rectificative invoice must be issued that references the original.
 *
 * @returns Mutation function and state
 */
export function useCreateRectificativeInvoice() {
  const createRectificative = useMutation(api.invoices.createRectificative);

  return {
    mutateAsync: async (input: {
      invoiceId: string;
      reason: string;
      rectificationType: 'full_cancellation' | 'correction';
    }) => {
      try {
        const result = await createRectificative({
          invoiceId: input.invoiceId as Id<'invoices'>,
          reason: input.reason,
          rectificationType: input.rectificationType,
        });
        toast.success(msg("Factura rectificativa {invoiceNumber} creada correctamente", { invoiceNumber: result.invoiceNumber }));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al crear factura rectificativa: {message}", { message }));
        throw error;
      }
    },
    mutate: async (input: {
      invoiceId: string;
      reason: string;
      rectificationType: 'full_cancellation' | 'correction';
    }) => {
      try {
        const result = await createRectificative({
          invoiceId: input.invoiceId as Id<'invoices'>,
          reason: input.reason,
          rectificationType: input.rectificationType,
        });
        toast.success(msg("Factura rectificativa {invoiceNumber} creada correctamente", { invoiceNumber: result.invoiceNumber }));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al crear factura rectificativa: {message}", { message }));
        throw error;
      }
    },
  };
}

/**
 * Record that an invoice was printed
 *
 * Tracks print events in the audit log. Sets printed_at on first print
 * and increments printed_count on each subsequent print.
 *
 * @returns Mutation function and state
 */
export function useRecordInvoicePrint() {
  const recordPrint = useMutation(api.invoices.recordPrint);

  return {
    mutateAsync: async (invoiceId: string) => {
      try {
        const result = await recordPrint({
          invoiceId: invoiceId as Id<'invoices'>,
        });
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al registrar impresión: {message}", { message }));
        throw error;
      }
    },
    mutate: async (invoiceId: string) => {
      try {
        const result = await recordPrint({
          invoiceId: invoiceId as Id<'invoices'>,
        });
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al registrar impresión: {message}", { message }));
        throw error;
      }
    },
  };
}

/**
 * Add customer data (NIF, name, address) to an existing invoice
 *
 * When a customer requests their data on the invoice for tax deductions,
 * staff can add the required fields. Spanish law requires all three fields
 * (NIF, name, address) when customer data is added.
 *
 * Issued invoices are never edited: the simplified invoice is cancelled by a
 * rectificative and replaced by a full invoice, whose id is returned.
 *
 * @returns Mutation function and state
 */
export function useAddCustomerDataToInvoice() {
  const addCustomerData = useMutation(api.invoices.addCustomerData);

  return {
    mutateAsync: async (input: {
      invoiceId: string;
      customerNif: string;
      customerName: string;
      customerAddress: string;
    }) => {
      try {
        const result = await addCustomerData({
          invoiceId: input.invoiceId as Id<'invoices'>,
          customerNif: input.customerNif,
          customerName: input.customerName,
          customerAddress: input.customerAddress,
        });
        toast.success(msg("Datos del cliente añadidos a factura {invoiceNumber}", { invoiceNumber: result.invoiceNumber }));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al añadir datos del cliente: {message}", { message }));
        throw error;
      }
    },
    mutate: async (input: {
      invoiceId: string;
      customerNif: string;
      customerName: string;
      customerAddress: string;
    }) => {
      try {
        const result = await addCustomerData({
          invoiceId: input.invoiceId as Id<'invoices'>,
          customerNif: input.customerNif,
          customerName: input.customerName,
          customerAddress: input.customerAddress,
        });
        toast.success(msg("Datos del cliente añadidos a factura {invoiceNumber}", { invoiceNumber: result.invoiceNumber }));
        return result;
      } catch (error) {
        const message = getErrorMessage(error);
        toast.error(msg("Error al añadir datos del cliente: {message}", { message }));
        throw error;
      }
    },
  };
}

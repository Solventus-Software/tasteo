/**
 * TasteoPrinter - Native Android USB printer bridge
 *
 * This module provides TypeScript types and utilities for interacting with
 * the native Android printer bridge exposed as `window.TasteoPrinter`.
 *
 * The bridge is only available when the app is running inside the Tasteo Android WebView.
 */

// Type definitions for the native printer bridge
export interface PrinterStatus {
  connected: boolean;
  deviceName: string | null;
  hasPermission: boolean;
}

export interface PrintResult {
  success: boolean;
  errorCode?: 'NOT_CONNECTED' | 'PERMISSION_DENIED' | 'TRANSFER_FAILED' | 'INVALID_ORDER_JSON' | 'INVALID_PRINT_TYPE';
  errorMessage?: string;
}

export interface PrintOrderData {
  orderCode: string;
  orderDate: string; // ISO 8601 format
  restaurantName: string;
  restaurantAddress: string;
  items: PrintOrderItem[];
  total: number; // Total amount in cents
  paymentMethod: 'card' | 'cash' | 'online' | string;
}

export interface PrintOrderItem {
  name: string;
  quantity: number;
  unitPrice: number; // Unit price in cents
  totalPrice: number; // Total price in cents (quantity * unitPrice)
  options?: PrintItemOption[];
}

export interface PrintItemOption {
  name: string;
}

/**
 * Invoice item for printing on thermal receipt
 */
export interface PrintInvoiceItem {
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

/**
 * Pre-invoice item for 'la cuenta' printing
 */
export interface PrintPreInvoiceItem {
  name: string;
  quantity: number;
  unitPrice: number; // In cents
  totalPrice: number; // In cents
  options?: string[];
}

/**
 * Pre-invoice data for 'La Cuenta' (bill preview before payment)
 * This is NOT a legal invoice - it's a customer preview of what they'll pay.
 * Does not include fiscal data like NIF or invoice numbers.
 */
export interface PrintPreInvoiceData {
  restaurantName: string;
  tableNumber: string;
  orderCodes: string[];
  items: PrintPreInvoiceItem[];
  subtotal: number; // Amount before tax (in cents)
  taxRate: number; // VAT rate as percentage (e.g., 10 for 10%)
  taxAmount: number; // VAT amount (in cents)
  discountAmount?: number; // Discount in cents
  totalAmount: number; // Total including VAT (in cents)
  dateTime: string; // ISO 8601 format
  guestCount?: number; // Number of guests (comensales) for price per person calculation
}

/**
 * Invoice data for printing a simplified or full invoice
 */
export interface PrintInvoiceData {
  // Invoice identification
  invoiceNumber: string;
  invoiceDate: string; // 'YYYY-MM-DD' format
  invoiceTime: string; // 'HH:MM:SS' format
  documentType: 'simplified' | 'full' | 'rectificative';

  // Issuer (restaurant) data
  issuerName: string;
  issuerNif: string;
  issuerAddress: string;
  issuerCity: string;
  issuerPostalCode: string;

  // Customer data (optional - for Factura Simplificada with customer details)
  customerName?: string;
  customerNif?: string;
  customerAddress?: string;

  // Invoice items
  items: PrintInvoiceItem[];

  // Tax breakdown
  baseAmount: number; // Amount before VAT (in cents)
  vatRate: number; // VAT rate as decimal (e.g., 0.10 for 10%)
  vatAmount: number; // VAT amount (in cents)
  totalAmount: number; // Total including VAT (in cents)

  // Hash chain
  invoiceHash: string; // Last 8 characters shown on receipt

  // Rectificative invoice fields (optional)
  rectifies?: string; // Original invoice number being rectified
  rectificationReason?: string;
}

// Extend Window interface to include TasteoPrinter
declare global {
  interface Window {
    TasteoPrinter?: {
      print: (orderJson: string) => string;
      isConnected: () => boolean;
      getPrinterStatus: () => string;
    };
  }
}

/**
 * Check if the native printer bridge is available (running in Android WebView)
 */
export function isPrinterAvailable(): boolean {
  return typeof window !== 'undefined' && !!window.TasteoPrinter;
}

/**
 * Print an order receipt
 * @param orderData The order data to print
 * @returns PrintResult indicating success or failure
 */
export function printOrder(orderData: PrintOrderData): PrintResult {
  if (!isPrinterAvailable()) {
    return {
      success: false,
      errorCode: 'NOT_CONNECTED',
      errorMessage: 'Printer bridge not available (not running in Android app)',
    };
  }

  try {
    const resultJson = window.TasteoPrinter!.print(JSON.stringify(orderData));
    return JSON.parse(resultJson) as PrintResult;
  } catch (e) {
    console.error('Print error:', e);
    return {
      success: false,
      errorCode: 'TRANSFER_FAILED',
      errorMessage: e instanceof Error ? e.message : 'Unknown error',
    };
  }
}

// ============================================================================
// Invoice Printing
// ============================================================================

const PRINTER_WIDTH = 48; // Standard thermal printer width in characters

/**
 * Creates a separator line
 */
function separatorLine(char: string = '-', width: number = PRINTER_WIDTH): string {
  return char.repeat(width);
}

/**
 * Formats a currency amount from cents to euros string
 */
function formatCurrency(cents: number): string {
  const euros = cents / 100;
  return euros.toFixed(2) + ' €';
}

/**
 * Formats a line with left and right aligned text
 * Handles formatting markers (* and **) by excluding them from length calculation
 */
function formatLeftRight(left: string, right: string, width: number = PRINTER_WIDTH): string {
  // Calculate visible lengths (without formatting markers)
  const visibleLeft = left.replace(/\*\*/g, '').replace(/\*/g, '');
  const visibleRight = right.replace(/\*\*/g, '').replace(/\*/g, '');

  const availableSpace = width - visibleRight.length - 1;
  const truncatedLeft = visibleLeft.length > availableSpace
    ? left.substring(0, availableSpace)
    : left;
  const truncatedVisibleLeft = truncatedLeft.replace(/\*\*/g, '').replace(/\*/g, '');
  const spaces = width - truncatedVisibleLeft.length - visibleRight.length;
  return truncatedLeft + ' '.repeat(Math.max(1, spaces)) + right;
}

/**
 * Formats a date string from 'YYYY-MM-DD' to 'DD/MM/YYYY'
 */
function formatDateSpanish(dateStr: string): string {
  const [year, month, day] = dateStr.split('-');
  return `${day}/${month}/${year}`;
}

/**
 * Generates formatted invoice content for thermal printer (48-char width)
 *
 * Uses Android printer bridge formatting markers:
 * - **text** = Bold + double height + centered (for restaurant name, titles)
 * - *text* = Bold only (for section headers)
 * - ^^text^^ = Centered normal size (for footer messages)
 *
 * Clean design for Spanish simplified invoice:
 * - Restaurant name big at top with spacing
 * - Issuer data (NIF, address)
 * - Customer data section (if provided)
 * - Invoice number, date, time
 * - Items with quantity x price
 * - VAT breakdown (base, VAT %, VAT amount, total)
 * - Hash code (last 8 characters)
 *
 * @param data Invoice data to format
 * @returns Formatted string for thermal printer
 */
function generateInvoicePrintContent(data: PrintInvoiceData): string {
  const lines: string[] = [];

  // Restaurant name - bold + double height + centered using **text** marker
  lines.push(`**${data.issuerName.toUpperCase()}**`);
  lines.push(`NIF: ${data.issuerNif}`);
  lines.push(data.issuerAddress);
  lines.push(`${data.issuerPostalCode} ${data.issuerCity}`);
  lines.push('');

  // Customer data section (if any field is provided)
  if (data.customerName || data.customerNif || data.customerAddress) {
    lines.push(separatorLine('-'));
    lines.push('*DATOS DEL CLIENTE*');
    if (data.customerName) lines.push(data.customerName);
    if (data.customerNif) lines.push(`NIF: ${data.customerNif}`);
    if (data.customerAddress) lines.push(data.customerAddress);
    lines.push('');
  }

  lines.push(separatorLine('-'));
  lines.push(`Factura: ${data.invoiceNumber}`);
  lines.push(`Fecha: ${formatDateSpanish(data.invoiceDate)}  Hora: ${data.invoiceTime.substring(0, 5)}`);
  lines.push('');

  // Rectificative reference (if applicable)
  if (data.documentType === 'rectificative' && data.rectifies) {
    lines.push(`Rectifica a: ${data.rectifies}`);
    if (data.rectificationReason) {
      lines.push(`Motivo: ${data.rectificationReason}`);
    }
    lines.push('');
  }

  lines.push(separatorLine('-'));
  lines.push('*CONCEPTO*                *IMPORTE*');
  lines.push(separatorLine('-'));

  // Items - always show quantity: "1 Item Name ..... price"
  for (const item of data.items) {
    const itemDesc = `${item.quantity} ${item.name}`;
    lines.push(formatLeftRight(itemDesc, formatCurrency(item.totalPrice)));
  }
  lines.push('');

  // Tax breakdown
  lines.push(separatorLine('-'));
  lines.push(formatLeftRight('Base Imponible:', formatCurrency(data.baseAmount)));
  lines.push(formatLeftRight(`IVA (${(data.vatRate * 100).toFixed(0)}%):`, formatCurrency(data.vatAmount)));
  lines.push(separatorLine('='));
  lines.push(formatLeftRight('*TOTAL:*', `*${formatCurrency(data.totalAmount)}*`));
  lines.push(separatorLine('='));
  lines.push('');

  // Hash code (last 8 characters for receipt)
  lines.push(`Cod: ${data.invoiceHash.substring(data.invoiceHash.length - 8).toUpperCase()}`);
  lines.push('');

  lines.push(separatorLine('-'));

  // Footer - centered using ^^text^^ marker
  lines.push('^^Gracias por su visita^^');
  lines.push('');
  lines.push('');
  lines.push('');
  lines.push('');

  return lines.join('\n');
}

/**
 * Print an invoice using the native printer bridge
 * @param invoiceData The invoice data to print
 * @returns PrintResult indicating success or failure
 */
export function printInvoice(invoiceData: PrintInvoiceData): PrintResult {
  if (!isPrinterAvailable()) {
    return {
      success: false,
      errorCode: 'NOT_CONNECTED',
      errorMessage: 'Printer bridge not available (not running in Android app)',
    };
  }

  try {
    // Generate formatted content and send to printer
    // Note: The Android bridge expects JSON, so we wrap the content
    const printContent = generateInvoicePrintContent(invoiceData);
    const printData = {
      type: 'invoice',
      content: printContent,
      invoiceNumber: invoiceData.invoiceNumber,
    };
    const resultJson = window.TasteoPrinter!.print(JSON.stringify(printData));
    return JSON.parse(resultJson) as PrintResult;
  } catch (e) {
    console.error('Invoice print error:', e);
    return {
      success: false,
      errorCode: 'TRANSFER_FAILED',
      errorMessage: e instanceof Error ? e.message : 'Unknown error',
    };
  }
}

// ============================================================================
// Pre-Invoice (La Cuenta) Printing
// ============================================================================

/**
 * Formats a Date object or ISO string to Spanish date/time format
 */
function formatDateTimeSpanish(dateTime: string): { date: string; time: string } {
  const d = new Date(dateTime);
  const date = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return { date, time };
}

/**
 * Generates formatted pre-invoice content for thermal printer (48-char width)
 *
 * Uses Android printer bridge formatting markers:
 * - **text** = Bold + double height + centered (for restaurant name)
 * - *text* = Bold only (for section headers, totals)
 * - ^^text^^ = Centered normal size (for footer messages)
 *
 * Clean design with:
 * - Restaurant name big at top
 * - Items with quantity x price
 * - Subtotal, IVA, Total breakdown
 *
 * @param data Pre-invoice data to format
 * @returns Formatted string for thermal printer
 */
function generatePreInvoicePrintContent(data: PrintPreInvoiceData): string {
  const lines: string[] = [];
  const { date, time } = formatDateTimeSpanish(data.dateTime);

  // Restaurant name - bold + double height + centered using **text** marker
  lines.push(`**${data.restaurantName.toUpperCase()}**`);
  lines.push('');

  // Table and order info
  lines.push(`Mesa: ${data.tableNumber}`);
  if (data.orderCodes.length > 0) {
    lines.push(`Pedido(s): ${data.orderCodes.join(', ')}`);
  }
  lines.push('');
  lines.push(separatorLine('-'));
  lines.push('*CONCEPTO*                *IMPORTE*');
  lines.push(separatorLine('-'));

  // Items - always show quantity: "1 Item Name ..... price"
  for (const item of data.items) {
    const itemDesc = `${item.quantity} ${item.name}`;
    lines.push(formatLeftRight(itemDesc, formatCurrency(item.totalPrice)));
    // Print options if any - use formatLeftRight to ensure left alignment
    if (item.options && item.options.length > 0) {
      for (const option of item.options) {
        lines.push(formatLeftRight(`  + ${option}`, ''));
      }
    }
  }
  lines.push('');

  // Totals section
  lines.push(separatorLine('-'));
  lines.push(formatLeftRight('Subtotal:', formatCurrency(data.subtotal)));
  lines.push(formatLeftRight(`IVA (${data.taxRate}%):`, formatCurrency(data.taxAmount)));
  if (data.discountAmount && data.discountAmount > 0) {
    lines.push(formatLeftRight('Descuento:', `-${formatCurrency(data.discountAmount)}`));
  }
  lines.push(separatorLine('='));
  lines.push(formatLeftRight('*TOTAL:*', `*${formatCurrency(data.totalAmount)}*`));
  lines.push(separatorLine('='));

  // Price per person (if more than 1 guest)
  if (data.guestCount && data.guestCount > 1) {
    const pricePerPerson = Math.round(data.totalAmount / data.guestCount);
    lines.push('');
    lines.push(formatLeftRight(`Precio por persona (${data.guestCount}):`, formatCurrency(pricePerPerson)));
  }

  lines.push('');
  lines.push(separatorLine('-'));

  // Footer - centered using ^^text^^ marker
  lines.push('^^Gracias por su visita^^');
  lines.push('');
  lines.push('^^Este documento no es una factura^^');
  lines.push('^^a efectos fiscales^^');
  lines.push('');
  lines.push(`^^${date} ${time}^^`);
  lines.push('');
  lines.push('');
  lines.push('');
  lines.push('');

  return lines.join('\n');
}

/**
 * Print a pre-invoice (La Cuenta) using the native printer bridge
 * @param preInvoiceData The pre-invoice data to print
 * @returns PrintResult indicating success or failure
 */
export function printPreInvoice(preInvoiceData: PrintPreInvoiceData): PrintResult {
  if (!isPrinterAvailable()) {
    return {
      success: false,
      errorCode: 'NOT_CONNECTED',
      errorMessage: 'Printer bridge not available (not running in Android app)',
    };
  }

  try {
    // Generate formatted content and send to printer
    const printContent = generatePreInvoicePrintContent(preInvoiceData);
    const printData = {
      type: 'pre-invoice',
      content: printContent,
      tableNumber: preInvoiceData.tableNumber,
    };
    const resultJson = window.TasteoPrinter!.print(JSON.stringify(printData));
    return JSON.parse(resultJson) as PrintResult;
  } catch (e) {
    console.error('Pre-invoice print error:', e);
    return {
      success: false,
      errorCode: 'TRANSFER_FAILED',
      errorMessage: e instanceof Error ? e.message : 'Unknown error',
    };
  }
}

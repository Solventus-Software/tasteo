import * as XLSX from 'xlsx';
import { centsToEuros } from '@/lib/utils/currency';

type ExportableInvoice = {
  _id: string;
  invoice_number: string;
  issue_date: number;
  issue_date_string: string;
  issue_time_string: string;
  document_type: 'simplified' | 'full' | 'rectificative';
  customer_name?: string;
  customer_nif?: string;
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  total_amount: number;
  rectifies_invoice_id?: string;
  rectification_reason?: string;
};

export function exportInvoicesToXlsx(
  invoices: ExportableInvoice[],
  filename: string
) {
  // Build ID → invoice_number lookup so rectificatives can reference their original
  const idToNumber = new Map<string, string>();
  for (const inv of invoices) {
    idToNumber.set(inv._id, inv.invoice_number);
  }

  const rows = invoices.map((inv) => ({
    'Nº Factura': inv.invoice_number,
    Fecha: inv.issue_date_string,
    Hora: inv.issue_time_string.substring(0, 5),
    Tipo: { simplified: 'Simplificada', full: 'Completa', rectificative: 'Rectificativa' }[inv.document_type],
    Cliente: inv.customer_name ?? '',
    'NIF Cliente': inv.customer_nif ?? '',
    'Base Imponible': centsToEuros(inv.subtotal),
    'Tipo IVA (%)': inv.tax_rate,
    'Cuota IVA': centsToEuros(inv.tax_amount),
    Total: centsToEuros(inv.total_amount),
    'Factura Rectificada':
      inv.document_type === 'rectificative' && inv.rectifies_invoice_id
        ? (idToNumber.get(inv.rectifies_invoice_id) ?? inv.rectifies_invoice_id)
        : '',
    'Motivo Rectificación':
      inv.document_type === 'rectificative'
        ? (inv.rectification_reason ?? '')
        : '',
  }));

  const ws = XLSX.utils.json_to_sheet(rows);

  // Set column widths for readability
  ws['!cols'] = [
    { wch: 18 }, // Nº Factura
    { wch: 12 }, // Fecha
    { wch: 8 },  // Hora
    { wch: 14 }, // Tipo
    { wch: 25 }, // Cliente
    { wch: 14 }, // NIF Cliente
    { wch: 14 }, // Base Imponible
    { wch: 12 }, // Tipo IVA
    { wch: 12 }, // Cuota IVA
    { wch: 12 }, // Total
    { wch: 14 }, // Método Pago
    { wch: 18 }, // Factura Rectificada
    { wch: 25 }, // Motivo Rectificación
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Facturas');
  XLSX.writeFile(wb, filename);
}

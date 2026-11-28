import { centsToEuros } from '@/lib/utils/currency';

type PrintableInvoice = {
  invoice_number: string;
  issue_date_string: string;
  issue_time_string: string;
  document_type: 'simplified' | 'full' | 'rectificative';
  issuer_name: string;
  issuer_nif: string;
  issuer_address: string;
  issuer_city: string;
  issuer_postal_code: string;
  issuer_province?: string;
  customer_name?: string;
  customer_nif?: string;
  customer_address?: string;
  items: {
    description: string;
    quantity: number;
    unit_price: number;
    total: number;
  }[];
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  total_amount: number;
  discount_amount?: number;
  invoice_hash: string;
  original_invoice?: { invoice_number: string } | null;
  rectification_reason?: string;
};

function formatEuros(cents: number): string {
  return centsToEuros(Math.abs(cents)).toFixed(2).replace('.', ',') + ' €';
}

function buildInvoiceHtml(invoice: PrintableInvoice): string {
  const isRect = invoice.document_type === 'rectificative';
  const typeLabel = isRect
    ? 'FACTURA RECTIFICATIVA'
    : invoice.document_type === 'full'
      ? 'FACTURA'
      : 'FACTURA SIMPLIFICADA';

  const itemRows = invoice.items
    .map(
      (item) => `
      <tr>
        <td style="text-align:left;padding:4px 8px">${item.description}</td>
        <td style="text-align:center;padding:4px 8px">${Math.abs(item.quantity)}</td>
        <td style="text-align:right;padding:4px 8px">${formatEuros(item.unit_price)}</td>
        <td style="text-align:right;padding:4px 8px">${formatEuros(item.total)}</td>
      </tr>`
    )
    .join('');

  const customerSection = invoice.customer_nif
    ? `<div style="margin-bottom:16px">
        <strong>Cliente:</strong><br/>
        ${invoice.customer_name ?? ''}<br/>
        NIF: ${invoice.customer_nif}
        ${invoice.customer_address ? `<br/>${invoice.customer_address}` : ''}
      </div>`
    : '';

  const rectSection =
    isRect && invoice.original_invoice
      ? `<div style="margin-bottom:16px;padding:8px;border:1px solid #ccc;background:#fff3cd">
          <strong>Rectifica:</strong> ${invoice.original_invoice.invoice_number}<br/>
          ${invoice.rectification_reason ? `<strong>Motivo:</strong> ${invoice.rectification_reason}` : ''}
        </div>`
      : '';

  const discountRow =
    invoice.discount_amount && invoice.discount_amount !== 0
      ? `<tr>
          <td style="text-align:right;padding:4px 8px" colspan="3">Descuento</td>
          <td style="text-align:right;padding:4px 8px">${formatEuros(invoice.discount_amount)}</td>
        </tr>`
      : '';

  const hashShort = invoice.invoice_hash
    .substring(invoice.invoice_hash.length - 16)
    .toUpperCase();

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8"/>
  <title>${invoice.invoice_number}</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; font-size: 12px; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; }
    h1 { font-size: 16px; margin: 0 0 4px; }
    h2 { font-size: 13px; margin: 0 0 12px; color: #666; }
    table { width: 100%; border-collapse: collapse; }
    thead th { border-bottom: 2px solid #333; padding: 6px 8px; font-size: 11px; text-transform: uppercase; }
    tbody td { border-bottom: 1px solid #eee; }
    .totals td { border-bottom: none; font-weight: 600; }
    .grand-total td { border-top: 2px solid #333; font-size: 14px; font-weight: 700; }
    .hash { font-family: monospace; font-size: 10px; color: #999; margin-top: 20px; text-align: center; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <div style="text-align:center;margin-bottom:20px">
    <h1>${invoice.issuer_name}</h1>
    <div style="font-size:11px;color:#666">
      NIF: ${invoice.issuer_nif}<br/>
      ${invoice.issuer_address}<br/>
      ${invoice.issuer_postal_code} ${invoice.issuer_city}${invoice.issuer_province ? `, ${invoice.issuer_province}` : ''}
    </div>
  </div>

  <div style="margin-bottom:16px;text-align:center">
    <h2>${typeLabel}</h2>
    <strong>${invoice.invoice_number}</strong><br/>
    Fecha: ${invoice.issue_date_string} &nbsp; Hora: ${invoice.issue_time_string.substring(0, 5)}
  </div>

  ${rectSection}
  ${customerSection}

  <table>
    <thead>
      <tr>
        <th style="text-align:left">Descripción</th>
        <th style="text-align:center">Cant.</th>
        <th style="text-align:right">P. Unit.</th>
        <th style="text-align:right">Total</th>
      </tr>
    </thead>
    <tbody>
      ${itemRows}
    </tbody>
  </table>

  <table style="margin-top:12px">
    <tbody>
      <tr class="totals">
        <td style="text-align:right;padding:4px 8px" colspan="3">Base Imponible</td>
        <td style="text-align:right;padding:4px 8px">${formatEuros(invoice.subtotal)}</td>
      </tr>
      <tr class="totals">
        <td style="text-align:right;padding:4px 8px" colspan="3">IVA (${invoice.tax_rate}%)</td>
        <td style="text-align:right;padding:4px 8px">${formatEuros(invoice.tax_amount)}</td>
      </tr>
      ${discountRow}
      <tr class="grand-total">
        <td style="text-align:right;padding:8px" colspan="3">TOTAL</td>
        <td style="text-align:right;padding:8px">${formatEuros(invoice.total_amount)}</td>
      </tr>
    </tbody>
  </table>

  <div class="hash">${hashShort}</div>
</body>
</html>`;
}

export function printInvoiceBrowser(invoice: PrintableInvoice): void {
  const html = buildInvoiceHtml(invoice);

  // Create a hidden iframe for clean printing
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.top = '-10000px';
  iframe.style.left = '-10000px';
  iframe.style.width = '0';
  iframe.style.height = '0';
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentWindow?.document;
  if (!iframeDoc) {
    document.body.removeChild(iframe);
    return;
  }

  iframeDoc.open();
  iframeDoc.write(html);
  iframeDoc.close();

  // Wait for content to render before printing
  iframe.onload = () => {
    iframe.contentWindow?.print();
    // Clean up after a delay to allow print dialog to open
    setTimeout(() => {
      document.body.removeChild(iframe);
    }, 1000);
  };

  // Fallback: if onload doesn't fire (some browsers), trigger after a short delay
  setTimeout(() => {
    if (document.body.contains(iframe)) {
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 1000);
    }
  }, 500);
}

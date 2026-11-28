import { formatCurrency } from "@/lib/utils/currency"
import { dateLocale } from "@/lib/utils/date-fns-locale"
import { cardRefunds } from "./card-refunds-row"

interface ReportData {
  report_type: "x" | "z"
  generated_at: number
  generated_by_name: string
  total_sales: number
  total_orders: number
  subtotal?: number
  sales_cash: number
  sales_card: number
  card_tips_total?: number
  sales_digital: number
  cash_exits_total?: number
  refunds_total: number
  refunds_cash: number
  discount_total: number
  discount_cash?: number
  discount_card?: number
  total_tax: number
  internal_consumption_total_cost?: number
  internal_consumption_total_value?: number
  internal_consumption_paid_value_total?: number
  internal_consumption_unpaid_value_total?: number
  internal_consumption_count?: number
  internal_consumption_paid_count?: number
  internal_consumption_unpaid_count?: number
  average_ticket?: number
  opening_cash?: number
  expected_cash?: number
  counted_cash?: number
  difference?: number
  expected_card?: number
  counted_card?: number
  card_difference?: number
  cash_denomination_breakdown?: Record<string, number>
  notes?: string
}

interface ShiftData {
  shift_number: number
  opened_at: number
  opened_by_name: string
}

interface PrintLabels {
  reportType: string
  shiftNumber: string
  generatedBy: string
  generatedAt: string
  salesSummary: string
  totalSales: string
  totalOrders: string
  subtotal: string
  discounts: string
  netTotal: string
  paymentBreakdown: string
  salesCash: string
  salesCard: string
  salesDigital: string
  cashExits: string
  internalConsumptionCost: string
  internalConsumptionValue: string
  internalConsumptionPaidValue: string
  internalConsumptionUnpaidValue: string
  refunds: string
  tax: string
  averageTicket: string
  reconciliation: string
  cardReconciliation: string
  salesCardSystem: string
  cardTips: string
  expectedCard: string
  refundsCard: string
  countedCard: string
  cardDifference: string
  openingCash: string
  expectedCash: string
  countedCash: string
  difference: string
  balanced: string
  surplus: string
  shortage: string
  denominationTitle: string
  notes: string
  print: string
}

const DENOMINATION_LABELS: Record<string, string> = {
  bill_500: "€500",
  bill_200: "€200",
  bill_100: "€100",
  bill_50: "€50",
  bill_20: "€20",
  bill_10: "€10",
  bill_5: "€5",
  coin_2: "€2",
  coin_1: "€1",
  coin_050: "50c",
  coin_020: "20c",
  coin_010: "10c",
  coin_005: "5c",
  coin_002: "2c",
  coin_001: "1c",
}

export function printReport(
  report: ReportData,
  shift: ShiftData,
  labels: PrintLabels,
  locale: string
) {
  const date = new Date(report.generated_at).toLocaleString(dateLocale(locale), {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })

  // Pre-format all currency values
  const f = formatCurrency

  // Build denomination rows if present
  let denomRows = ""
  if (report.cash_denomination_breakdown) {
    const entries = Object.entries(report.cash_denomination_breakdown).filter(
      ([, count]) => (count as number) > 0
    )
    if (entries.length > 0) {
      denomRows = entries
        .map(
          ([key, count]) =>
            `<tr><td style="padding:4px 8px;color:#666">${DENOMINATION_LABELS[key] || key}</td><td style="padding:4px 8px;text-align:right;font-variant-numeric:tabular-nums">x${count}</td></tr>`
        )
        .join("")
    }
  }

  // Reconciliation section
  let reconciliationHtml = ""
  if (report.expected_cash !== undefined) {
    const diffVal = report.difference ?? 0
    const diffColor =
      diffVal === 0 ? "#16a34a" : diffVal > 0 ? "#2563eb" : "#dc2626"
    const diffLabel =
      diffVal === 0
        ? labels.balanced
        : diffVal > 0
          ? `+${f(diffVal)} (${labels.surplus})`
          : `${f(diffVal)} (${labels.shortage})`

    reconciliationHtml = `
      <div style="margin-top:16px">
        <h3 style="font-size:14px;font-weight:600;margin:0 0 8px">${labels.reconciliation}</h3>
        <table style="width:100%;border-collapse:collapse">
          <tr><td style="padding:4px 8px;color:#666">${labels.openingCash}</td><td style="padding:4px 8px;text-align:right;font-variant-numeric:tabular-nums">${f(report.opening_cash ?? 0)}</td></tr>
          <tr><td style="padding:4px 8px;color:#666">${labels.expectedCash}</td><td style="padding:4px 8px;text-align:right;font-variant-numeric:tabular-nums">${f(report.expected_cash ?? 0)}</td></tr>
          ${report.counted_cash !== undefined ? `<tr><td style="padding:4px 8px;color:#666">${labels.countedCash}</td><td style="padding:4px 8px;text-align:right;font-variant-numeric:tabular-nums">${f(report.counted_cash)}</td></tr>` : ""}
          <tr style="border-top:1px solid #e5e7eb"><td style="padding:8px 8px 4px;font-weight:600">${labels.difference}</td><td style="padding:8px 8px 4px;text-align:right;font-weight:700;font-variant-numeric:tabular-nums;color:${diffColor}">${diffLabel}</td></tr>
        </table>
        ${
          report.expected_card !== undefined
            ? `
          <h3 style="font-size:14px;font-weight:600;margin:12px 0 8px">${labels.cardReconciliation}</h3>
          <table style="width:100%;border-collapse:collapse">
            <tr><td style="padding:4px 8px;color:#666">${labels.salesCardSystem}</td><td style="padding:4px 8px;text-align:right;font-variant-numeric:tabular-nums">${f(report.sales_card)}</td></tr>
            ${report.card_tips_total ? `<tr><td style="padding:4px 8px;color:#166534">${labels.cardTips}</td><td style="padding:4px 8px;text-align:right;font-variant-numeric:tabular-nums;color:#166534">+${f(report.card_tips_total)}</td></tr>` : ""}
            ${cardRefunds(report.sales_card, report.card_tips_total ?? 0, report.expected_card) ? `<tr><td style="padding:4px 8px;color:#dc2626">${labels.refundsCard}</td><td style="padding:4px 8px;text-align:right;font-variant-numeric:tabular-nums;color:#dc2626">-${f(cardRefunds(report.sales_card, report.card_tips_total ?? 0, report.expected_card))}</td></tr>` : ""}
            <tr><td style="padding:4px 8px;color:#666">${labels.expectedCard}</td><td style="padding:4px 8px;text-align:right;font-variant-numeric:tabular-nums">${f(report.expected_card ?? 0)}</td></tr>
            ${report.counted_card !== undefined ? `<tr><td style="padding:4px 8px;color:#666">${labels.countedCard}</td><td style="padding:4px 8px;text-align:right;font-variant-numeric:tabular-nums">${f(report.counted_card)}</td></tr>` : ""}
            ${
              report.card_difference !== undefined
                ? `<tr style="border-top:1px solid #e5e7eb"><td style="padding:8px 8px 4px;font-weight:600">${labels.cardDifference}</td><td style="padding:8px 8px 4px;text-align:right;font-weight:700;font-variant-numeric:tabular-nums;color:${report.card_difference === 0 ? "#16a34a" : report.card_difference > 0 ? "#2563eb" : "#dc2626"}">${
                    report.card_difference === 0
                      ? labels.balanced
                      : report.card_difference > 0
                        ? `+${f(report.card_difference)} (${labels.surplus})`
                        : `${f(report.card_difference)} (${labels.shortage})`
                  }</td></tr>`
                : ""
            }
          </table>
        `
            : ""
        }
      </div>
    `
  }

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${labels.reportType} - ${labels.shiftNumber}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #1a1a1a; font-size: 13px; }
    h2 { font-size: 18px; margin-bottom: 4px; }
    h3 { font-size: 14px; margin-bottom: 8px; }
    .header { text-align: center; border-bottom: 2px solid #1a1a1a; padding-bottom: 12px; margin-bottom: 16px; }
    .meta { color: #666; font-size: 12px; margin-top: 4px; }
    .section { border: 1px solid #e5e7eb; border-radius: 8px; padding: 12px; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; }
    td { padding: 4px 8px; }
    .label { color: #666; }
    .value { text-align: right; font-variant-numeric: tabular-nums; }
    .bold { font-weight: 600; }
    .total-row { border-top: 1px solid #e5e7eb; }
    .total-row td { padding-top: 8px; font-weight: 700; }
    @media print { body { padding: 12px; } }
  </style>
</head>
<body>
  <div class="header">
    <h2>${labels.reportType}</h2>
    <div style="font-size:14px;font-weight:500">${labels.shiftNumber}</div>
    <div class="meta">${labels.generatedBy}: ${report.generated_by_name}</div>
    <div class="meta">${date}</div>
  </div>

  <div class="section">
    <h3>${labels.salesSummary}</h3>
    <table>
      ${report.subtotal !== undefined ? `<tr><td class="label">${labels.subtotal}</td><td class="value">${f(report.subtotal)}</td></tr>` : ""}
      ${report.discount_total ? `<tr><td class="label">${labels.discounts}</td><td class="value">-${f(report.discount_total)}</td></tr>` : ""}
      <tr class="${report.subtotal !== undefined || report.discount_total ? "total-row" : ""}"><td class="bold">${labels.totalSales}</td><td class="value bold">${f(report.total_sales)}</td></tr>
      <tr><td class="label">${labels.totalOrders}</td><td class="value">${report.total_orders}</td></tr>
      ${report.average_ticket ? `<tr><td class="label">${labels.averageTicket}</td><td class="value">${f(report.average_ticket)}</td></tr>` : ""}
      <tr><td class="label">${labels.tax}</td><td class="value">${f(report.total_tax)}</td></tr>
    </table>
  </div>

  <div class="section">
    <h3>${labels.paymentBreakdown}</h3>
    <table>
      <tr><td class="label">${labels.salesCash}</td><td class="value">${f(report.sales_cash)}</td></tr>
      <tr><td class="label">${labels.salesCard}</td><td class="value">${f(report.sales_card)}</td></tr>
      <tr><td class="label">${labels.salesDigital}</td><td class="value">${f(report.sales_digital)}</td></tr>
      ${(report.cash_exits_total ?? 0) > 0 ? `<tr><td class="label">${labels.cashExits}</td><td class="value" style="color:#b45309">-${f(report.cash_exits_total ?? 0)}</td></tr>` : ""}
      ${(report.internal_consumption_total_cost ?? 0) > 0 ? `<tr><td class="label">${labels.internalConsumptionCost}</td><td class="value" style="color:#be123c">${f(report.internal_consumption_total_cost ?? 0)}</td></tr>` : ""}
      ${(report.internal_consumption_total_value ?? 0) > 0 ? `<tr><td class="label">${labels.internalConsumptionValue}</td><td class="value">${f(report.internal_consumption_total_value ?? 0)}</td></tr>` : ""}
      ${report.refunds_total ? `<tr><td class="label">${labels.refunds}</td><td class="value" style="color:#dc2626">-${f(report.refunds_total)}</td></tr>` : ""}
    </table>
  </div>

  ${reconciliationHtml ? `<div class="section">${reconciliationHtml}</div>` : ""}

  ${denomRows ? `<div class="section"><h3>${labels.denominationTitle}</h3><table>${denomRows}</table></div>` : ""}

  ${report.notes ? `<div class="section"><h3>${labels.notes}</h3><p style="color:#666;font-size:13px">${report.notes}</p></div>` : ""}

  <script>window.onload=function(){window.print()}</script>
</body>
</html>`

  const win = window.open("", "_blank")
  if (win) {
    win.document.write(html)
    win.document.close()
  }
}

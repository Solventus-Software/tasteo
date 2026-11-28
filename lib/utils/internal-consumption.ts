import { msg } from "@/lib/i18n/msg"

export function isInternalConsumptionBatchId(
  partialPaymentId?: string | null
): boolean {
  return typeof partialPaymentId === "string" && partialPaymentId.startsWith("ic_")
}

type SettlementInput = {
  partialPaymentId?: string | null
  paymentStatus?: string | null
  paidQuantity?: number | null
  internalConsumptionQuantity?: number | null
  quantity?: number | null
}

export type SettlementBadge = {
  className: string
  key: "paid" | "internal-consumption"
  label: string
}

function getSettledQuantity(input: SettlementInput): number {
  const quantity = Math.max(0, input.quantity ?? 0)
  const paidQuantity = Math.max(0, input.paidQuantity ?? 0)

  if (input.paymentStatus === "paid") {
    return quantity
  }

  return Math.min(quantity, paidQuantity)
}

export function getSettlementBreakdown(input: SettlementInput) {
  const quantity = Math.max(0, input.quantity ?? 0)
  const settledQuantity = getSettledQuantity(input)
  const fallbackInternalConsumptionQuantity = isInternalConsumptionBatchId(
    input.partialPaymentId
  )
    ? settledQuantity
    : 0
  const internalConsumptionQuantity = Math.min(
    settledQuantity,
    Math.max(
      0,
      input.internalConsumptionQuantity ?? fallbackInternalConsumptionQuantity
    )
  )
  const paidQuantity = Math.max(0, settledQuantity - internalConsumptionQuantity)
  const unpaidQuantity = Math.max(0, quantity - settledQuantity)

  return {
    internalConsumptionQuantity,
    paidQuantity,
    quantity,
    settledQuantity,
    unpaidQuantity,
  }
}

function formatSettlementLabel(
  baseLabel: string,
  settledQuantity: number,
  quantity: number,
  isOnlySettlementType: boolean
): string {
  if (quantity <= 0) {
    return baseLabel
  }

  if (isOnlySettlementType && settledQuantity >= quantity) {
    return baseLabel
  }

  return `${baseLabel} (${settledQuantity}/${quantity})`
}

export function getSettlementBadges(
  input: SettlementInput
): SettlementBadge[] {
  const breakdown = getSettlementBreakdown(input)
  const badges: SettlementBadge[] = []

  if (breakdown.paidQuantity > 0) {
    badges.push({
      className:
        "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
      key: "paid",
      label: formatSettlementLabel(
        msg("Pagado"),
        breakdown.paidQuantity,
        breakdown.quantity,
        breakdown.internalConsumptionQuantity === 0
      ),
    })
  }

  if (breakdown.internalConsumptionQuantity > 0) {
    badges.push({
      className:
        "bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-300",
      key: "internal-consumption",
      label: formatSettlementLabel(
        msg("Consumo interno"),
        breakdown.internalConsumptionQuantity,
        breakdown.quantity,
        breakdown.paidQuantity === 0
      ),
    })
  }

  return badges
}

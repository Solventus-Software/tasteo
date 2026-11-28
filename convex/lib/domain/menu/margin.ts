/**
 * Margin and food-cost arithmetic. One implementation shared by the recipe
 * services, analytics and the recipe builder screen (spec 8, VAT):
 *
 *   net price = gross price / (1 + vat_rate / 100)
 *   margin %  = (net price − cost) / net price
 *   food cost % = cost / net price
 *
 * Prices are gross (IVA included) cents; costs are cents. Never compute a
 * margin on the gross price: at 10% VAT it overstates margin by ~4 points, at
 * 21% by ~7.
 */
export interface MarginInput {
  /** Gross selling price in cents (IVA included). */
  priceCents: number;
  /** Cost per unit in cents. */
  costCents: number;
  /** VAT percentage, e.g. 10 or 21. */
  vatRate: number;
}

export interface MarginResult {
  netPriceCents: number;
  /** Percentage with two decimals, e.g. 56.03. 0 when the price is 0. */
  marginPercent: number;
  /** Percentage with two decimals. 0 when the price is 0. */
  foodCostPercent: number;
}

export function netPriceCents(priceCents: number, vatRate: number): number {
  const rate = Math.max(0, vatRate) / 100;
  return Math.round(priceCents / (1 + rate));
}

export function computeMargin(input: MarginInput): MarginResult {
  const net = netPriceCents(input.priceCents, input.vatRate);
  if (net <= 0) {
    return { netPriceCents: net, marginPercent: 0, foodCostPercent: 0 };
  }
  const margin = ((net - input.costCents) / net) * 100;
  const foodCost = (input.costCents / net) * 100;
  return {
    netPriceCents: net,
    marginPercent: Math.round(margin * 100) / 100,
    foodCostPercent: Math.round(foodCost * 100) / 100,
  };
}

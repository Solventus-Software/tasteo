/** What the customer owes or paid: `total_amount` is before the order's discount. */
export function orderRevenue(order: { total_amount?: number; discount_amount?: number }): number {
  return Math.max(0, (order.total_amount ?? 0) - (order.discount_amount ?? 0));
}

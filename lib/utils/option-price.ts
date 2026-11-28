/**
 * Price of an option for the item it is shown on: shared category options may
 * override it per item. The server charges this same amount.
 */
export function optionPrice(option: { price_adjustment?: number; effective_price_adjustment?: number }): number {
  return option.effective_price_adjustment ?? option.price_adjustment ?? 0;
}

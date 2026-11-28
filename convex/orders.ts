/**
 * Convex Orders Queries and Mutations
 *
 * Split into focused handler modules to keep this entrypoint manageable.
 */

import {
  getAll as getAllQuery,
  getAllLightweight as getAllLightweightQuery,
  getById as getByIdQuery,
  getStats as getStatsQuery,
  getOrderHistory as getOrderHistoryQuery,
} from "./lib/orderQueryHandlers";
import {
  create as createMutation,
  quickSale as quickSaleMutation,
  update as updateMutation,
  cancel as cancelMutation,
  deleteOrder as deleteOrderMutation,
} from "./lib/orderLifecycleMutationHandlers";
import {
  addItem as addItemMutation,
  updateItem as updateItemMutation,
  removeItem as removeItemMutation,
  addStructuredMenu as addStructuredMenuMutation,
  updateStructuredMenuQuantity as updateStructuredMenuQuantityMutation,
  removeStructuredMenu as removeStructuredMenuMutation,
  setDiscount as setDiscountMutation,
  processPayment as processPaymentMutation,
  refund as refundMutation,
  updatePaymentDetails as updatePaymentDetailsMutation,
} from "./lib/orderItemPaymentMutationHandlers";

export const getAll = getAllQuery;
export const getAllLightweight = getAllLightweightQuery;
export const getById = getByIdQuery;
export const getStats = getStatsQuery;
export const getOrderHistory = getOrderHistoryQuery;

export const create = createMutation;
export const quickSale = quickSaleMutation;
export const update = updateMutation;
export const cancel = cancelMutation;
export const deleteOrder = deleteOrderMutation;

export const addItem = addItemMutation;
export const updateItem = updateItemMutation;
export const removeItem = removeItemMutation;
export const addStructuredMenu = addStructuredMenuMutation;
export const updateStructuredMenuQuantity = updateStructuredMenuQuantityMutation;
export const removeStructuredMenu = removeStructuredMenuMutation;
export const setDiscount = setDiscountMutation;
export const processPayment = processPaymentMutation;
export const refund = refundMutation;
export const updatePaymentDetails = updatePaymentDetailsMutation;

export type { StockWarning } from "./lib/orderCore";

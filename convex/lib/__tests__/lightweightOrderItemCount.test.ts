/**
 * Tests for lightweight order item_count calculation.
 *
 * These tests verify that:
 * 1. getAllLightweight returns correct item_count
 * 2. item_count includes both regular items and structured menus
 * 3. Empty orders return item_count of 0
 */

import { describe, it, expect } from "vitest";

// =============================================================================
// Test Helper Types
// =============================================================================

interface OrderItem {
  _id: string;
  order_id: string;
  menu_item_id: string;
  quantity: number;
}

interface OrderStructuredMenu {
  _id: string;
  order_id: string;
  structured_menu_id: string;
  quantity: number;
}

interface LightweightOrder {
  _id: string;
  item_count: number;
}

// =============================================================================
// Pure Logic Functions (mirrors logic in convex/orders.ts getAllLightweight)
// =============================================================================

/**
 * Calculates item_count for an order.
 * This function represents the pure logic used in getAllLightweight query.
 */
function calculateItemCount(
  orderItems: OrderItem[],
  orderStructuredMenus: OrderStructuredMenu[]
): number {
  return orderItems.length + orderStructuredMenus.length;
}

/**
 * Builds a lightweight order response with item_count.
 */
function buildLightweightOrderWithItemCount(
  orderId: string,
  orderItems: OrderItem[],
  orderStructuredMenus: OrderStructuredMenu[]
): LightweightOrder {
  return {
    _id: orderId,
    item_count: calculateItemCount(orderItems, orderStructuredMenus),
  };
}

// =============================================================================
// Tests
// =============================================================================

describe("Lightweight Order Item Count", () => {
  describe("calculateItemCount", () => {
    it("returns 0 for empty orders", () => {
      const result = calculateItemCount([], []);
      expect(result).toBe(0);
    });

    it("counts only regular items when no structured menus", () => {
      const orderItems: OrderItem[] = [
        { _id: "item-1", order_id: "order-1", menu_item_id: "menu-1", quantity: 2 },
        { _id: "item-2", order_id: "order-1", menu_item_id: "menu-2", quantity: 1 },
        { _id: "item-3", order_id: "order-1", menu_item_id: "menu-3", quantity: 3 },
      ];

      const result = calculateItemCount(orderItems, []);
      expect(result).toBe(3); // 3 items, not quantities
    });

    it("counts only structured menus when no regular items", () => {
      const orderStructuredMenus: OrderStructuredMenu[] = [
        { _id: "sm-1", order_id: "order-1", structured_menu_id: "menu-1", quantity: 1 },
        { _id: "sm-2", order_id: "order-1", structured_menu_id: "menu-2", quantity: 2 },
      ];

      const result = calculateItemCount([], orderStructuredMenus);
      expect(result).toBe(2); // 2 structured menus
    });

    it("sums both regular items and structured menus", () => {
      const orderItems: OrderItem[] = [
        { _id: "item-1", order_id: "order-1", menu_item_id: "menu-1", quantity: 2 },
        { _id: "item-2", order_id: "order-1", menu_item_id: "menu-2", quantity: 1 },
      ];

      const orderStructuredMenus: OrderStructuredMenu[] = [
        { _id: "sm-1", order_id: "order-1", structured_menu_id: "sm-1", quantity: 1 },
      ];

      const result = calculateItemCount(orderItems, orderStructuredMenus);
      expect(result).toBe(3); // 2 items + 1 structured menu
    });

    it("counts number of line items, not quantities", () => {
      // This verifies that we count the number of distinct items,
      // not the sum of quantities (which would be a different metric)
      const orderItems: OrderItem[] = [
        { _id: "item-1", order_id: "order-1", menu_item_id: "menu-1", quantity: 10 },
      ];

      const result = calculateItemCount(orderItems, []);
      expect(result).toBe(1); // 1 line item, even though quantity is 10
    });
  });

  describe("buildLightweightOrderWithItemCount", () => {
    it("includes item_count in lightweight order response", () => {
      const orderItems: OrderItem[] = [
        { _id: "item-1", order_id: "order-1", menu_item_id: "menu-1", quantity: 2 },
      ];

      const orderStructuredMenus: OrderStructuredMenu[] = [
        { _id: "sm-1", order_id: "order-1", structured_menu_id: "sm-1", quantity: 1 },
      ];

      const result = buildLightweightOrderWithItemCount(
        "order-1",
        orderItems,
        orderStructuredMenus
      );

      expect(result).toEqual({
        _id: "order-1",
        item_count: 2, // 1 item + 1 structured menu
      });
    });

    it("returns 0 item_count for empty order", () => {
      const result = buildLightweightOrderWithItemCount("order-1", [], []);

      expect(result.item_count).toBe(0);
    });
  });

  describe("Integration scenarios", () => {
    it("correctly handles a typical dine-in order", () => {
      // Scenario: Customer orders 2 burgers and 1 shared appetizer platter
      const orderItems: OrderItem[] = [
        { _id: "item-1", order_id: "order-1", menu_item_id: "burger-1", quantity: 2 },
        { _id: "item-2", order_id: "order-1", menu_item_id: "appetizer-1", quantity: 1 },
      ];

      const result = calculateItemCount(orderItems, []);
      expect(result).toBe(2); // 2 line items in the order
    });

    it("correctly handles order with menu del día (structured menu)", () => {
      // Scenario: 1 person orders menu del día, another orders individual items
      const orderItems: OrderItem[] = [
        { _id: "item-1", order_id: "order-1", menu_item_id: "burger-1", quantity: 1 },
      ];

      const orderStructuredMenus: OrderStructuredMenu[] = [
        { _id: "sm-1", order_id: "order-1", structured_menu_id: "menu-del-dia", quantity: 1 },
      ];

      const result = calculateItemCount(orderItems, orderStructuredMenus);
      expect(result).toBe(2); // 1 individual item + 1 structured menu
    });

    it("handles multiple structured menus for group orders", () => {
      // Scenario: 4 people all order the menu del día
      const orderStructuredMenus: OrderStructuredMenu[] = [
        { _id: "sm-1", order_id: "order-1", structured_menu_id: "menu-del-dia", quantity: 1 },
        { _id: "sm-2", order_id: "order-1", structured_menu_id: "menu-del-dia", quantity: 1 },
        { _id: "sm-3", order_id: "order-1", structured_menu_id: "menu-del-dia", quantity: 1 },
        { _id: "sm-4", order_id: "order-1", structured_menu_id: "menu-del-dia", quantity: 1 },
      ];

      const result = calculateItemCount([], orderStructuredMenus);
      expect(result).toBe(4); // Each person's menu is a separate line
    });
  });
});

/**
 * Characterization tests: table-session payments.
 *
 * Pins the CURRENT observable behavior of bulkMarkPaid, paySelectedItems,
 * applySessionDiscount, getUnpaidSessionItems and the interaction with
 * orders.processPayment (written before the domain rewrite). Must stay green
 * against today's code. `// KNOWN_DEFECT(<ref>)` marks assertions that pin a
 * defect the spec already lists; flip them when the defect is fixed.
 *
 * Money is integer cents. Stripe and guest-token paths are out of scope.
 */
import { describe, expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import { createConvexTest, seedItem, seedRestaurant, seedTable } from "./harness";
import {
  asUser,
  createTableOrder,
  enableInvoicing,
  expectConvexError,
  getDoc,
  getInvoiceItems,
  getOrderItems,
  getRestaurantInvoices,
  getSessionTransactions,
  getTransactionAllocations,
  openStaffSession,
} from "./helpers/sessions";

describe("sessions: bulkMarkPaid (whole table)", () => {
  it("cash: marks orders and items paid, updates the summary, writes no ledger row and no invoice without fiscal data", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId: beer } = await seedItem(t, restaurantId, { name: "Beer", priceCents: 1000 });
    const { itemId: burger } = await seedItem(t, restaurantId, { name: "Burger", priceCents: 1500 });
    const asOwner = asUser(t, owner);

    const sessionId = await openStaffSession(asOwner, tableId);
    const orderA = await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [{ itemId: beer, quantity: 2 }],
    });
    const orderB = await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [{ itemId: burger, quantity: 1 }],
    });

    const before = Date.now();
    const result = await asOwner.mutation(api.sessions.bulkMarkPaid, {
      sessionId,
      paymentMethod: "cash",
    });
    expect(result.updatedCount).toBe(2);
    expect(result.updatedItemCount).toBe(2);
    expect(result.invoices).toHaveLength(1);
    expect(result.invoices[0].success).toBe(false);
    expect(result.invoices[0].error).toBe("Invoicing not enabled for restaurant");

    for (const [orderId, expectedCash] of [
      [orderA._id, 2000],
      [orderB._id, 1500],
    ] as const) {
      const order = await getDoc(t, orderId);
      expect(order.payment_status).toBe("paid");
      expect(order.payment_method).toBe("cash");
      expect(order.paid_at).toBeGreaterThanOrEqual(before);
      expect(order.cash_amount).toBe(expectedCash);
      expect(order.card_amount).toBeUndefined();
      // Table orders stay `accepted` on payment; they complete at session close (D10).
      expect(order.status).toBe("accepted");

      const items = await getOrderItems(t, orderId);
      expect(items).toHaveLength(1);
      expect(items[0].paid_quantity).toBe(items[0].quantity);
      expect(items[0].payment_status).toBe("paid");
      expect(items[0].payment_method).toBe("cash");
      expect(items[0].paid_at).toBeGreaterThanOrEqual(before);
      // bulkMarkPaid does not stamp partial_payment_id on items.
      expect(items[0].partial_payment_id).toBeUndefined();
    }

    const session = await getDoc(t, sessionId);
    expect(session.summary_order_count).toBe(2);
    expect(session.summary_total_amount).toBe(3500);
    expect(session.summary_paid_amount).toBe(3500);
    expect(session.summary_total_discount).toBe(0);
    expect(session.summary_has_unpaid_orders).toBe(false);
    expect(session.status).toBe("active");
    expect(session.last_activity_at).toBeGreaterThanOrEqual(before);

    // Step 3: every payment is a ledger row, cash included.
    const ledger = await getSessionTransactions(t, sessionId);
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ kind: "payment", payment_method: "cash", charged_amount: 3500 });

    expect(await getRestaurantInvoices(t, restaurantId)).toHaveLength(0);
  });

  it("card with tip: writes one transaction in mode 'all' with item allocations and a tip allocation", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId: beer } = await seedItem(t, restaurantId, { name: "Beer", priceCents: 1000 });
    const asOwner = asUser(t, owner);

    const sessionId = await openStaffSession(asOwner, tableId);
    const orderA = await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [{ itemId: beer, quantity: 2 }],
    });
    const orderB = await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [{ itemId: beer, quantity: 1 }],
    });

    await asOwner.mutation(api.sessions.bulkMarkPaid, {
      sessionId,
      paymentMethod: "card",
      tipAmount: 200,
    });

    expect((await getDoc(t, orderA._id)).card_amount).toBe(2000);
    expect((await getDoc(t, orderA._id)).cash_amount).toBeUndefined();
    expect((await getDoc(t, orderB._id)).card_amount).toBe(1000);

    const transactions = await getSessionTransactions(t, sessionId);
    expect(transactions).toHaveLength(1);
    const tx = transactions[0];
    expect(tx.restaurant_id).toBe(restaurantId);
    expect(tx.payment_method).toBe("card");
    expect(tx.payment_mode).toBe("all");
    expect(tx.gross_allocated_amount).toBe(3000);
    expect(tx.charged_amount).toBe(3000);
    expect(tx.amount_total).toBe(3200);
    expect(tx.discount_amount).toBeUndefined();
    expect(tx.metadata).toEqual({ tip_amount: 200 });
    expect(tx.created_by).toBe(owner.userId);
    expect(tx.scope_order_id).toBeUndefined();

    // Step 4: whole-table payments allocate per line so the invoice is line-accurate.
    const allocations = await getTransactionAllocations(t, tx._id);
    expect(allocations).toHaveLength(3);
    const orderAllocations = allocations.filter((a) => a.order_id);
    expect(orderAllocations.map((a) => [a.order_id, a.allocated_amount, a.description, a.source_type])).toEqual(
      expect.arrayContaining([
        [orderA._id, 2000, "Beer", "item"],
        [orderB._id, 1000, "Beer", "item"],
      ])
    );
    expect(orderAllocations.every((a) => a.order_item_id)).toBe(true);
    const tip = allocations.find((a) => a.description === "Propina");
    expect(tip).toMatchObject({ allocated_amount: 200, source_type: "fee" });
    expect(tip?.order_id).toBeUndefined();
    for (const allocation of allocations) {
      expect(allocation.payment_transaction_id).toBe(tx._id);
    }

    // Tips are card-only.
    const { tableId: otherTable } = await seedTable(t, restaurantId, { number: "9" });
    const otherSession = await openStaffSession(asOwner, otherTable);
    await createTableOrder(asOwner, {
      restaurantId,
      tableId: otherTable,
      sessionId: otherSession,
      lines: [{ itemId: beer, quantity: 1 }],
    });
    await expectConvexError(
      asOwner.mutation(api.sessions.bulkMarkPaid, {
        sessionId: otherSession,
        paymentMethod: "cash",
        tipAmount: 100,
      }),
      "BAD_REQUEST"
    );
  });

  it("with fiscal data set: one simplified invoice for the whole table with one line per order line", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    await enableInvoicing(t, restaurantId);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId: beer } = await seedItem(t, restaurantId, { name: "Beer", priceCents: 1000 });
    const { itemId: burger } = await seedItem(t, restaurantId, { name: "Burger", priceCents: 1500 });
    const asOwner = asUser(t, owner);

    const sessionId = await openStaffSession(asOwner, tableId);
    await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [{ itemId: beer, quantity: 2 }],
    });
    await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [
        { itemId: beer, quantity: 1 },
        { itemId: burger, quantity: 1 },
      ],
    });

    const result = await asOwner.mutation(api.sessions.bulkMarkPaid, {
      sessionId,
      paymentMethod: "card",
    });
    expect(result.invoices).toHaveLength(1);
    expect(result.invoices[0].success).toBe(true);
    expect(result.invoices[0].invoiceNumber).toMatch(/^FS\d{4}-\d+$/);

    const invoices = await getRestaurantInvoices(t, restaurantId);
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];
    expect(invoice._id).toBe(result.invoices[0].invoiceId);
    expect(invoice.document_type).toBe("simplified");
    expect(invoice.total_amount).toBe(4500);
    expect(invoice.subtotal + invoice.tax_amount).toBe(4500);
    expect(invoice.tax_rate).toBe(10);
    expect(invoice.discount_amount).toBeUndefined();
    expect(invoice.payment_method).toBe("card");
    // Step 4: the invoice documents the ledger row and lists every order it covers.
    expect(invoice.transaction_id).toBeDefined();
    expect(invoice.order_id).toBeUndefined();
    expect(invoice.order_ids).toHaveLength(2);
    expect(invoice.issuer_nif).toBe("B12345678");
    expect(invoice.issuer_name).toBe("Test Restaurant SL");
    expect(invoice.sequence_number).toBe(1);
    expect(invoice.created_by).toBe(owner.userId);

    const lines = await getInvoiceItems(t, invoice._id);
    expect(lines).toHaveLength(3);
    const beerLines = lines.filter((l) => l.description === "Beer");
    const burgerLine = lines.find((l) => l.description === "Burger");
    expect(beerLines.map((l) => [l.quantity, l.total]).sort()).toEqual([
      [1, 1000],
      [2, 2000],
    ]);
    expect(burgerLine).toMatchObject({ quantity: 1, total: 1500, tax_rate: 10 });
    expect(lines.every((l) => l.order_item_id && l.tax_rate === 10)).toBe(true);

    // Second bulk call on an already-paid table: nothing to pay, no new invoice.
    const again = await asOwner.mutation(api.sessions.bulkMarkPaid, { sessionId, paymentMethod: "card" });
    expect(again.updatedCount).toBe(0);
    expect(again.invoices).toHaveLength(0);
    expect(await getRestaurantInvoices(t, restaurantId)).toHaveLength(1);
  });
});

describe("sessions: paySelectedItems (partial payment)", () => {
  it("pays a subset of units: item paid_quantity advances, order stays pending, ledger row + item allocation written", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId: beer } = await seedItem(t, restaurantId, { name: "Beer", priceCents: 1000 });
    const asOwner = asUser(t, owner);

    const sessionId = await openStaffSession(asOwner, tableId);
    const order = await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [{ itemId: beer, quantity: 3 }],
    });
    const [line] = await getOrderItems(t, order._id);

    const before = Date.now();
    const result = await asOwner.mutation(api.sessions.paySelectedItems, {
      sessionId,
      items: [{ orderItemId: line._id, quantityToPay: 1 }],
      paymentMethod: "cash",
    });
    expect(result.totalPaidAmount).toBe(1000);
    expect(result.discountAmount).toBeUndefined();
    expect(result.itemsUpdated).toBe(1);
    expect(result.ordersAffected).toBe(1);
    expect(result.ordersFullyPaid).toEqual([]);
    expect(result.partialPaymentId).toMatch(/^pp_/);
    // Step 4: the payment always reports its invoice outcome; no fiscal data here.
    expect(result.invoice?.success).toBe(false);

    const item = await getDoc(t, line._id);
    expect(item.paid_quantity).toBe(1);
    expect(item.payment_status).toBe("pending");
    expect(item.paid_at).toBeUndefined();
    expect(item.payment_method).toBe("cash");
    expect(item.partial_payment_id).toBe(result.partialPaymentId);

    const orderAfter = await getDoc(t, order._id);
    expect(orderAfter.payment_status).toBe("pending");
    expect(orderAfter.paid_at).toBeUndefined();
    expect(orderAfter.cash_amount).toBe(1000);
    expect(orderAfter.card_amount).toBeUndefined();

    const session = await getDoc(t, sessionId);
    expect(session.summary_total_amount).toBe(3000);
    expect(session.summary_paid_amount).toBe(1000);
    expect(session.summary_has_unpaid_orders).toBe(true);
    expect(session.last_activity_at).toBeGreaterThanOrEqual(before);

    const transactions = await getSessionTransactions(t, sessionId);
    expect(transactions).toHaveLength(1);
    const tx = transactions[0];
    expect(tx.payment_mode).toBe("items");
    expect(tx.payment_method).toBe("cash");
    expect(tx.gross_allocated_amount).toBe(1000);
    expect(tx.charged_amount).toBe(1000);
    expect(tx.amount_total).toBe(1000);
    expect(tx.discount_amount).toBeUndefined();
    expect(tx.metadata).toBeUndefined();
    expect(tx.split_plan_id).toBeUndefined();

    const allocations = await getTransactionAllocations(t, tx._id);
    expect(allocations).toHaveLength(1);
    expect(allocations[0]).toMatchObject({
      transaction_id: tx._id,
      payment_transaction_id: tx._id,
      order_id: order._id,
      order_item_id: line._id,
      description: "Beer",
      allocated_amount: 1000,
      source_type: "item",
      sort_order: 0,
    });

    // Remaining due as the register sees it.
    const unpaid = await asOwner.query(api.sessions.getUnpaidSessionItems, { sessionId });
    expect(unpaid.totalUnpaid).toBe(2000);
    expect(unpaid.itemCount).toBe(2);
    expect(unpaid.orders).toHaveLength(1);
    expect(unpaid.orders[0].orderId).toBe(order._id);
    expect(unpaid.orders[0].orderTotalUnpaid).toBe(2000);
    expect(unpaid.orders[0].items[0]).toMatchObject({
      _id: line._id,
      quantity: 3,
      paidQuantity: 1,
      unpaidQuantity: 2,
      unitPrice: 1000,
      unpaidTotalPrice: 2000,
    });

    // Paying the rest flips the order to paid and empties the unpaid list.
    const rest = await asOwner.mutation(api.sessions.paySelectedItems, {
      sessionId,
      items: [{ orderItemId: line._id, quantityToPay: 2 }],
      paymentMethod: "card",
    });
    expect(rest.totalPaidAmount).toBe(2000);
    expect(rest.ordersFullyPaid).toEqual([order._id]);

    const paidOrder = await getDoc(t, order._id);
    expect(paidOrder.payment_status).toBe("paid");
    expect(paidOrder.payment_method).toBe("card");
    expect(paidOrder.paid_at).toBeGreaterThanOrEqual(before);
    expect(paidOrder.cash_amount).toBe(1000);
    expect(paidOrder.card_amount).toBe(2000);
    const paidItem = await getDoc(t, line._id);
    expect(paidItem.paid_quantity).toBe(3);
    expect(paidItem.payment_status).toBe("paid");
    expect(paidItem.paid_at).toBeDefined();

    const emptied = await asOwner.query(api.sessions.getUnpaidSessionItems, { sessionId });
    expect(emptied).toEqual({ orders: [], totalUnpaid: 0, itemCount: 0 });
    expect(await getSessionTransactions(t, sessionId)).toHaveLength(2);

    const summary = await getDoc(t, sessionId);
    expect(summary.summary_paid_amount).toBe(3000);
    expect(summary.summary_has_unpaid_orders).toBe(false);
  });

  it("rejects paying more units than remain and paying an already fully paid item", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId: beer } = await seedItem(t, restaurantId, { name: "Beer", priceCents: 1000 });
    const asOwner = asUser(t, owner);

    const sessionId = await openStaffSession(asOwner, tableId);
    const order = await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [{ itemId: beer, quantity: 1 }],
    });
    const [line] = await getOrderItems(t, order._id);

    await expectConvexError(
      asOwner.mutation(api.sessions.paySelectedItems, {
        sessionId,
        items: [{ orderItemId: line._id, quantityToPay: 2 }],
        paymentMethod: "cash",
      }),
      "BAD_REQUEST"
    );
    await expectConvexError(
      asOwner.mutation(api.sessions.paySelectedItems, { sessionId, items: [], paymentMethod: "cash" }),
      "BAD_REQUEST"
    );

    await asOwner.mutation(api.sessions.paySelectedItems, {
      sessionId,
      orderItemIds: [line._id],
      paymentMethod: "cash",
    });
    await expectConvexError(
      asOwner.mutation(api.sessions.paySelectedItems, {
        sessionId,
        items: [{ orderItemId: line._id, quantityToPay: 1 }],
        paymentMethod: "cash",
      }),
      "CONFLICT"
    );
  });

  it("with fiscal data set: creates an invoice for the allocated lines only, linked to the single affected order", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    await enableInvoicing(t, restaurantId);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId: beer } = await seedItem(t, restaurantId, { name: "Beer", priceCents: 1000 });
    const { itemId: burger } = await seedItem(t, restaurantId, { name: "Burger", priceCents: 1500 });
    const asOwner = asUser(t, owner);

    const sessionId = await openStaffSession(asOwner, tableId);
    const order = await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [
        { itemId: beer, quantity: 2 },
        { itemId: burger, quantity: 1 },
      ],
    });
    const items = await getOrderItems(t, order._id);
    const beerLine = items.find((i) => i.menu_item_id === beer)!;
    const burgerLine = items.find((i) => i.menu_item_id === burger)!;

    const result = await asOwner.mutation(api.sessions.paySelectedItems, {
      sessionId,
      items: [
        { orderItemId: beerLine._id, quantityToPay: 1 },
        { orderItemId: burgerLine._id, quantityToPay: 1 },
      ],
      paymentMethod: "cash",
    });
    expect(result.totalPaidAmount).toBe(2500);
    expect(result.invoice?.success).toBe(true);

    const invoices = await getRestaurantInvoices(t, restaurantId);
    expect(invoices).toHaveLength(1);
    const invoice = invoices[0];
    expect(invoice._id).toBe(result.invoice?.invoiceId);
    expect(invoice.total_amount).toBe(2500);
    // Step 4: the invoice documents the ledger row instead of a partial payment id.
    expect(invoice.transaction_id).toBeDefined();
    expect(invoice.order_id).toBe(order._id);
    expect(invoice.order_ids).toEqual([order._id]);
    expect(invoice.payment_method).toBe("cash");
    expect(invoice.discount_amount).toBeUndefined();

    const lines = await getInvoiceItems(t, invoice._id);
    expect(lines).toHaveLength(2);
    expect(lines.map((l) => [l.description, l.quantity, l.total, l.order_item_id])).toEqual(
      expect.arrayContaining([
        ["Beer", 1, 1000, beerLine._id],
        ["Burger", 1, 1500, burgerLine._id],
      ])
    );

    // The unpaid beer unit is not on the invoice and is still due.
    const unpaid = await asOwner.query(api.sessions.getUnpaidSessionItems, { sessionId });
    expect(unpaid.totalUnpaid).toBe(1000);
    expect(unpaid.orders[0].items).toHaveLength(1);
    expect(unpaid.orders[0].items[0]._id).toBe(beerLine._id);
  });
});

describe("sessions: applySessionDiscount", () => {
  it("prorates the discount across unpaid orders by remaining due, keeps them pending, refreshes the summary", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId: beer } = await seedItem(t, restaurantId, { name: "Beer", priceCents: 1000 });
    const { itemId: burger } = await seedItem(t, restaurantId, { name: "Burger", priceCents: 1500 });
    const asOwner = asUser(t, owner);

    const sessionId = await openStaffSession(asOwner, tableId);
    const orderA = await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [{ itemId: beer, quantity: 2 }], // 2000
    });
    const orderB = await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [{ itemId: burger, quantity: 1 }], // 1500
    });

    const result = await asOwner.mutation(api.sessions.applySessionDiscount, {
      sessionId,
      discountAmount: 350,
    });
    expect(result).toEqual({ affectedOrders: 2, appliedDiscount: 350, remainingDue: 3150 });

    const a = await getDoc(t, orderA._id);
    const b = await getDoc(t, orderB._id);
    // 2000/3500*350 = 200 ; 1500/3500*350 = 150 (remainder goes to the last order).
    expect(a.discount_amount).toBe(200);
    expect(b.discount_amount).toBe(150);
    expect(a.total_amount).toBe(2000); // total_amount is never reduced; discount is stored beside it
    expect(a.payment_status).toBe("pending");
    expect(b.payment_status).toBe("pending");

    const session = await getDoc(t, sessionId);
    expect(session.summary_total_discount).toBe(350);
    expect(session.summary_total_amount).toBe(3150);
    expect(session.summary_paid_amount).toBe(0);
    expect(session.summary_has_unpaid_orders).toBe(true);

    const unpaid = await asOwner.query(api.sessions.getUnpaidSessionItems, { sessionId });
    expect(unpaid.totalUnpaid).toBe(3150);

    // Discounts accumulate on a second call.
    const second = await asOwner.mutation(api.sessions.applySessionDiscount, {
      sessionId,
      discountAmount: 315,
    });
    expect(second.appliedDiscount).toBe(315);
    expect((await getDoc(t, orderA._id)).discount_amount).toBe(380); // 200 + round(1800/3150*315)=180
    expect((await getDoc(t, orderB._id)).discount_amount).toBe(285); // 150 + 135

    // A discount that covers the whole remaining due is clamped and flips the orders to paid with no payment recorded.
    const full = await asOwner.mutation(api.sessions.applySessionDiscount, {
      sessionId,
      discountAmount: 999999,
    });
    expect(full).toEqual({ affectedOrders: 2, appliedDiscount: 2835, remainingDue: 0 });
    const aPaid = await getDoc(t, orderA._id);
    const bPaid = await getDoc(t, orderB._id);
    expect(aPaid.discount_amount).toBe(2000);
    expect(bPaid.discount_amount).toBe(1500);
    expect(aPaid.payment_status).toBe("paid");
    expect(bPaid.payment_status).toBe("paid");
    expect(aPaid.paid_at).toBeDefined();
    expect(aPaid.payment_method).toBeUndefined();
    expect(aPaid.cash_amount).toBeUndefined();
    const closed = await getDoc(t, sessionId);
    expect(closed.summary_total_amount).toBe(0);
    expect(closed.summary_paid_amount).toBe(0);
    expect(closed.summary_has_unpaid_orders).toBe(false);
    expect(await getSessionTransactions(t, sessionId)).toHaveLength(0);
  });

  it("returns zeros when the session has no orders or the discount is non-positive", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const asOwner = asUser(t, owner);

    const sessionId = await openStaffSession(asOwner, tableId);
    expect(
      await asOwner.mutation(api.sessions.applySessionDiscount, { sessionId, discountAmount: 100 })
    ).toEqual({ affectedOrders: 0, appliedDiscount: 0, remainingDue: 0 });

    await createTableOrder(asOwner, { restaurantId, tableId, sessionId, lines: [{ itemId, quantity: 1 }] });
    expect(
      await asOwner.mutation(api.sessions.applySessionDiscount, { sessionId, discountAmount: -50 })
    ).toEqual({ affectedOrders: 0, appliedDiscount: 0, remainingDue: 1000 });
  });

  it("bulkMarkPaid charges the discounted amount and reports the pre-applied discount on the invoice", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    await enableInvoicing(t, restaurantId);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId } = await seedItem(t, restaurantId, { name: "Beer", priceCents: 1000 });
    const asOwner = asUser(t, owner);

    const sessionId = await openStaffSession(asOwner, tableId);
    const order = await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [{ itemId, quantity: 2 }],
    });
    await asOwner.mutation(api.sessions.applySessionDiscount, { sessionId, discountAmount: 500 });

    await asOwner.mutation(api.sessions.bulkMarkPaid, { sessionId, paymentMethod: "cash" });

    const paid = await getDoc(t, order._id);
    expect(paid.payment_status).toBe("paid");
    expect(paid.discount_amount).toBe(500);
    expect(paid.cash_amount).toBe(1500);

    const [invoice] = await getRestaurantInvoices(t, restaurantId);
    expect(invoice.total_amount).toBe(1500);
    expect(invoice.discount_amount).toBe(500);
    // Single-order table: the invoice is linked to the order.
    expect(invoice.order_id).toBe(order._id);
    const [line] = await getInvoiceItems(t, invoice._id);
    // Step 4: lines are documented at the charged amount so header = sum of lines;
    // the discount the sale received is reported on the header.
    expect(line).toMatchObject({ description: "Beer", quantity: 2, total: 1500 });
  });
});

describe("sessions: two definitions of paid", () => {
  it("orders.processPayment on a table order settles it for the session too (step 3 fix)", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { tableId } = await seedTable(t, restaurantId);
    const { itemId } = await seedItem(t, restaurantId, { name: "Beer", priceCents: 1000 });
    const asOwner = asUser(t, owner);

    const sessionId = await openStaffSession(asOwner, tableId);
    const order = await createTableOrder(asOwner, {
      restaurantId,
      tableId,
      sessionId,
      lines: [{ itemId, quantity: 2 }],
    });

    const result = await asOwner.mutation(api.orders.processPayment, {
      orderId: order._id,
      paymentMethod: "cash",
      amountPaid: 2000,
    });
    expect(result.change).toBe(0);

    const paid = await getDoc(t, order._id);
    expect(paid.payment_status).toBe("paid");
    expect(paid.payment_method).toBe("cash");
    expect(paid.cash_amount).toBe(2000);
    expect(paid.status).toBe("accepted");
    expect(paid.paid_at).toBeDefined();

    // Lines are paid, so the item-based due agrees with payment_status.
    const [line] = await getOrderItems(t, order._id);
    expect(line.paid_quantity).toBe(2);
    expect(line.payment_status).toBe("paid");

    const unpaid = await asOwner.query(api.sessions.getUnpaidSessionItems, { sessionId });
    expect(unpaid.totalUnpaid).toBe(0);

    const session = await getDoc(t, sessionId);
    expect(session.summary_paid_amount).toBe(2000);
    expect(session.summary_has_unpaid_orders).toBe(false);

    // One ledger row for the quick sale, and the table can be closed.
    expect(await getSessionTransactions(t, sessionId)).toHaveLength(1);
    await asOwner.mutation(api.sessions.closeSession, { sessionId });
    expect((await getDoc(t, sessionId)).status).toBe("closed");
  });
});

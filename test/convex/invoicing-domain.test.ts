import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { createConvexTest, seedItem, seedRestaurant, seedTable, type Harness } from "./harness";
import {
  asUser,
  createTableOrder,
  enableInvoicing,
  getDoc,
  getInvoiceItems,
  getRestaurantInvoices,
  openStaffSession,
} from "./helpers/sessions";

/**
 * Step 4 contract (docs/domain/DOMAIN_SPEC.md 5.6, 6.6): one invoice per
 * payment row, issued by policy, per-year series in the restaurant timezone,
 * per-line VAT with the header as the sum of lines, invoice <-> transaction
 * links, automatic rectificative on refund, restaurant-scoped customers.
 */

async function ledgerFor(t: Harness, orderId: Id<"orders">) {
  return t.run(async (ctx) =>
    ctx.db
      .query("session_payment_transactions")
      .withIndex("by_order_id", (q) => q.eq("order_id", orderId))
      .collect()
  );
}

async function setup(t: Harness, opts: Partial<{ vatRate: number; itemVat: number; price: number }> = {}) {
  const { restaurantId, owner } = await seedRestaurant(t, { vatRate: opts.vatRate ?? 10 });
  await enableInvoicing(t, restaurantId);
  const { itemId } = await seedItem(t, restaurantId, { name: "Menu del dia", priceCents: opts.price ?? 1000 });
  if (opts.itemVat !== undefined) {
    await t.run(async (ctx) => ctx.db.patch(itemId, { vat_rate: opts.itemVat } as never));
  }
  return { restaurantId, owner, itemId, asOwner: asUser(t, owner) };
}

describe("InvoiceIssued on PaymentRecorded", () => {
  afterEach(() => vi.useRealTimers());

  it("issues one simplified invoice per payment, linked both ways, numbered per year with a hash chain", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, asOwner } = await setup(t);
    const year = new Date().getFullYear();

    const pay = async (qty: number) => {
      const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: qty }] });
      await asOwner.mutation(api.orders.processPayment, { orderId: order!._id, paymentMethod: "cash", amountPaid: qty * 1000 });
      return order!._id;
    };
    const a = await pay(2);
    const b = await pay(1);

    const invoices = (await getRestaurantInvoices(t, restaurantId)).sort((x, y) => x.sequence_number - y.sequence_number);
    expect(invoices).toHaveLength(2);
    expect(invoices[0].invoice_number).toBe(`FS${year}-000001`);
    expect(invoices[1].invoice_number).toBe(`FS${year}-000002`);
    expect(invoices[1].previous_invoice_hash).toBe(invoices[0].invoice_hash);
    expect(invoices[0].fiscal_year).toBe(year);

    const [txA] = await ledgerFor(t, a);
    expect(invoices[0].transaction_id).toBe(txA._id);
    expect(txA.invoice_id).toBe(invoices[0]._id);
    expect(invoices[0].order_id).toBe(a);
    expect(invoices[0].order_ids).toEqual([a]);
    expect(invoices[0].created_by).toBeDefined();
    expect(invoices[1].order_id).toBe(b);

    // 2000 gross at 10%: base 1818, VAT 182; header equals its single line.
    expect(invoices[0]).toMatchObject({ total_amount: 2000, subtotal: 1818, tax_amount: 182, tax_rate: 10, document_type: "simplified", payment_method: "cash" });
    const lines = await getInvoiceItems(t, invoices[0]._id);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ description: "Menu del dia", quantity: 2, total: 2000, subtotal: 1818, tax_amount: 182, tax_rate: 10, unit_price: 909 });

    const series = await t.run(async (ctx) =>
      ctx.db.query("invoice_series").withIndex("by_restaurant_id", (q) => q.eq("restaurant_id", restaurantId)).collect()
    );
    expect(series.map((s) => [s.series_code, s.fiscal_year, s.last_number])).toEqual([["FS", year, 2]]);
  });

  it("uses the item's own VAT rate, records a per-rate breakdown, and keeps header = sum of lines with a discount", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, asOwner } = await setup(t, { vatRate: 10, itemVat: 21 });
    const { itemId: food } = await seedItem(t, restaurantId, { name: "Tapa", priceCents: 500 });
    const { order } = await asOwner.mutation(api.orders.create, {
      restaurantId,
      items: [
        { menuItemId: itemId, quantity: 1 }, // 1000 @ 21
        { menuItemId: food, quantity: 1 }, // 500 @ 10 (restaurant default)
      ],
    });
    await asOwner.mutation(api.orders.processPayment, { orderId: order!._id, paymentMethod: "card", amountPaid: 1200, discountAmount: 300 });

    const [invoice] = await getRestaurantInvoices(t, restaurantId);
    const lines = (await getInvoiceItems(t, invoice._id)).sort((a, b) => a.sort_order - b.sort_order);
    // 1500 gross scaled to 1200 charged: 800 @21 and 400 @10.
    expect(lines.map((l) => [l.description, l.total, l.tax_rate])).toEqual([
      ["Menu del dia", 800, 21],
      ["Tapa", 400, 10],
    ]);
    expect(lines.reduce((s, l) => s + l.total, 0)).toBe(invoice.total_amount);
    expect(lines.reduce((s, l) => s + l.subtotal, 0)).toBe(invoice.subtotal);
    expect(lines.reduce((s, l) => s + l.tax_amount, 0)).toBe(invoice.tax_amount);
    expect(invoice.total_amount).toBe(1200);
    expect(invoice.discount_amount).toBe(300);
    expect(invoice.tax_breakdown).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rate: 21, total: 800 }),
        expect.objectContaining({ rate: 10, total: 400 }),
      ])
    );
    // Order lines carry the VAT snapshot the invoice used.
    const orderLines = await t.run(async (ctx) =>
      ctx.db.query("order_items").withIndex("by_order_id", (q) => q.eq("order_id", order!._id)).collect()
    );
    expect(orderLines.find((l) => l.menu_item_id === itemId)?.vat_rate).toBe(21);
  });

  it("does not issue when the restaurant cannot invoice, and the payment still succeeds", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 700 });
    const asOwner = asUser(t, owner);
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }] });
    await asOwner.mutation(api.orders.processPayment, { orderId: order!._id, paymentMethod: "cash", amountPaid: 700 });
    expect(await getRestaurantInvoices(t, restaurantId)).toHaveLength(0);
    const [tx] = await ledgerFor(t, order!._id);
    expect(tx.invoice_id).toBeUndefined();
    expect((await getDoc(t, order!._id)).payment_status).toBe("paid");
  });

  it("starts a new series when the fiscal year changes in the restaurant timezone", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, asOwner } = await setup(t);
    const pay = async () => {
      const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }] });
      await asOwner.mutation(api.orders.processPayment, { orderId: order!._id, paymentMethod: "cash", amountPaid: 1000 });
    };
    vi.useFakeTimers();
    // 31 Dec 2030 23:30 UTC is already 1 Jan 2031 in Europe/Madrid.
    vi.setSystemTime(new Date("2030-12-31T23:30:00Z"));
    await pay();
    vi.setSystemTime(new Date("2031-06-01T12:00:00Z"));
    await pay();
    const invoices = (await getRestaurantInvoices(t, restaurantId)).sort((x, y) => x.sequence_number - y.sequence_number);
    expect(invoices.map((i) => i.invoice_number)).toEqual(["FS2031-000001", "FS2031-000002"]);
    expect(invoices[0].issue_date_string).toBe("2031-01-01");
  });

  it("bulkMarkPaid produces one invoice for the table with item-accurate lines and returns it in the result", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, asOwner } = await setup(t);
    const { tableId } = await seedTable(t, restaurantId);
    const sessionId = await openStaffSession(asOwner, tableId);
    const a = await createTableOrder(asOwner, { restaurantId, tableId, sessionId, lines: [{ itemId, quantity: 1 }] });
    const b = await createTableOrder(asOwner, { restaurantId, tableId, sessionId, lines: [{ itemId, quantity: 2 }] });

    const result = await asOwner.mutation(api.sessions.bulkMarkPaid, { sessionId, paymentMethod: "card", tipAmount: 200 });
    expect(result.invoices).toHaveLength(1);
    expect(result.invoices[0].success).toBe(true);

    const invoices = await getRestaurantInvoices(t, restaurantId);
    expect(invoices).toHaveLength(1);
    expect(invoices[0].total_amount).toBe(3000); // tip excluded
    expect(new Set(invoices[0].order_ids)).toEqual(new Set([a._id, b._id]));
    const lines = await getInvoiceItems(t, invoices[0]._id);
    expect(lines.map((l) => l.quantity).sort()).toEqual([1, 2]);
  });
});

describe("RectificativeIssued", () => {
  it("a refund automatically issues a negative FR referencing the original", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, asOwner } = await setup(t);
    const year = new Date().getFullYear();
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 2 }] });
    await asOwner.mutation(api.orders.processPayment, { orderId: order!._id, paymentMethod: "card", amountPaid: 2000 });
    await asOwner.mutation(api.orders.refund, { orderId: order!._id, reason: "wrong table" });

    const invoices = (await getRestaurantInvoices(t, restaurantId)).sort((x, y) => x.issue_date - y.issue_date);
    expect(invoices).toHaveLength(2);
    const [original, rect] = invoices;
    expect(rect.document_type).toBe("rectificative");
    expect(rect.invoice_number).toBe(`FR${year}-000001`);
    expect(rect.rectifies_invoice_id).toBe(original._id);
    expect(rect.total_amount).toBe(-2000);
    expect(rect.subtotal).toBe(-original.subtotal);
    expect(rect.tax_amount).toBe(-original.tax_amount);
    expect(rect.rectification_reason).toBe("Reembolso");
    const refundRow = (await ledgerFor(t, order!._id)).find((r) => r.kind === "refund")!;
    expect(rect.transaction_id).toBe(refundRow._id);
    const lines = await getInvoiceItems(t, rect._id);
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(-2);
    expect(lines[0].total).toBe(-2000);

    // A second manual rectification of the same original is refused.
    await expect(
      asOwner.mutation(api.invoices.createRectificative, { invoiceId: original._id, reason: "again", rectificationType: "full_cancellation" })
    ).rejects.toThrow();
  });

  it("the legacy 'correction' type is refused", async () => {
    const t = createConvexTest();
    const { restaurantId, itemId, asOwner } = await setup(t);
    const { order } = await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }] });
    await asOwner.mutation(api.orders.processPayment, { orderId: order!._id, paymentMethod: "cash", amountPaid: 1000 });
    const [original] = await getRestaurantInvoices(t, restaurantId);
    await expect(
      asOwner.mutation(api.invoices.createRectificative, { invoiceId: original._id, reason: "typo", rectificationType: "correction" })
    ).rejects.toThrow();
  });
});

describe("customers", () => {
  it("are created per restaurant and only readable by its members", async () => {
    const t = createConvexTest();
    const { restaurantId, owner } = await seedRestaurant(t);
    const other = await seedRestaurant(t);

    const created = await t.mutation(api.customers.createIfNotExists, { email: "Guest@Example.com", restaurantId });
    expect(created.isNew).toBe(true);
    const again = await t.mutation(api.customers.createIfNotExists, { email: "guest@example.com", restaurantId });
    expect(again.isNew).toBe(false);
    // Same email at another restaurant is a separate customer.
    const elsewhere = await t.mutation(api.customers.createIfNotExists, { email: "guest@example.com", restaurantId: other.restaurantId });
    expect(elsewhere.isNew).toBe(true);

    const doc = await getDoc(t, created.customer.id);
    expect(doc.restaurant_id).toBe(restaurantId);

    await expect(t.query(api.customers.getById, { customerId: created.customer.id })).rejects.toThrow();
    await expect(asUser(t, other.owner).query(api.customers.getById, { customerId: created.customer.id })).rejects.toThrow();
    const mine = await asUser(t, owner).query(api.customers.getById, { customerId: created.customer.id });
    expect(mine?.email).toBe("guest@example.com");
  });
});

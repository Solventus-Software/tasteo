import { describe, expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { runRetentionSweep } from "../../convex/lib/domain";
import { isValidSpanishNif } from "../../convex/lib/spanishNif";
import { createConvexTest, expectConvexError, seedItem, seedRestaurant } from "./harness";
import { seedIngredient, seedRecipe } from "./helpers/ordering";
import { seedStaffMember } from "./helpers/register";
import { asUser, enableInvoicing, getDoc, getInvoiceItems, getRestaurantInvoices } from "./helpers/sessions";

async function setup() {
  const t = createConvexTest();
  const { restaurantId, owner } = await seedRestaurant(t, { inventory: true });
  const asOwner = asUser(t, owner);
  const supplierId = (await asOwner.mutation(api.suppliers.create, { restaurantId, name: "Makro" } as never)) as unknown as {
    _id: Id<"suppliers">;
  };
  return { t, restaurantId, owner, asOwner, supplierId: supplierId._id };
}

describe("supplier prices (D8)", () => {
  it("the preferred supplier's price becomes the cost and reaches recipes", async () => {
    const { t, restaurantId, asOwner, supplierId } = await setup();
    const ingredientId = await seedIngredient(t, restaurantId);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    await seedRecipe(t, restaurantId, itemId, [{ ingredientId, quantity: 10 }]);

    const link = await asOwner.mutation(api.suppliers.linkIngredient, {
      ingredientId, supplierId, restaurantId, costPerUnit: 20, isPreferred: true,
    });
    expect((await getDoc(t, ingredientId)).current_cost_per_unit).toBe(20);
    expect((await getDoc(t, itemId)).calculated_cost).toBe(200);

    await asOwner.mutation(api.suppliers.updateIngredientLink, { linkId: link!._id, restaurantId, costPerUnit: 30 });
    expect((await getDoc(t, ingredientId)).current_cost_per_unit).toBe(30);
    const history = await t.run(async (ctx) => ctx.db.query("ingredient_cost_history").collect());
    expect(history.map((h) => [h.change_reason, h.new_cost_per_unit])).toEqual([
      ["supplier_change", 20],
      ["supplier_change", 30],
    ]);
  });

  it("a non-preferred price changes nothing until it is preferred", async () => {
    const { t, restaurantId, asOwner, supplierId } = await setup();
    const ingredientId = await seedIngredient(t, restaurantId);
    const link = await asOwner.mutation(api.suppliers.linkIngredient, { ingredientId, supplierId, restaurantId, costPerUnit: 20 });
    expect((await getDoc(t, ingredientId)).current_cost_per_unit).toBe(1);
    await asOwner.mutation(api.suppliers.setPreferred, { linkId: link!._id, restaurantId });
    expect((await getDoc(t, ingredientId)).current_cost_per_unit).toBe(20);
  });

  it("deactivating closes links, reactivating reopens them, and inactive suppliers cannot be linked", async () => {
    const { t, restaurantId, asOwner, supplierId } = await setup();
    const ingredientId = await seedIngredient(t, restaurantId);
    const link = await asOwner.mutation(api.suppliers.linkIngredient, { ingredientId, supplierId, restaurantId, costPerUnit: 5, isPreferred: true });
    await asOwner.mutation(api.suppliers.deleteSupplier, { supplierId, restaurantId });
    expect(await getDoc(t, link!._id)).toMatchObject({ is_available: false, is_preferred: false });
    const other = await seedIngredient(t, restaurantId, { name: "Other" });
    await expectConvexError(
      asOwner.mutation(api.suppliers.linkIngredient, { ingredientId: other, supplierId, restaurantId, costPerUnit: 5 }),
      "INVALID_OPERATION"
    );
    await asOwner.mutation(api.suppliers.reactivate, { supplierId, restaurantId });
    expect(await getDoc(t, link!._id)).toMatchObject({ is_available: true, is_preferred: false });
  });
});

describe("stock receipts", () => {
  it("average the cost over what is on the shelf", async () => {
    const { t, restaurantId, asOwner } = await setup();
    const ingredientId = await seedIngredient(t, restaurantId, { stock: 100 }); // cost 1
    await asOwner.mutation(api.ingredients.updateStock, {
      ingredientId, restaurantId, quantityChange: 300, adjustmentType: "stock_in", referenceType: "supplier_delivery", unitCost: 5,
    });
    expect(await getDoc(t, ingredientId)).toMatchObject({ current_cost_per_unit: 4, current_stock_quantity: 400 });
  });

  it("negative shelf stock does not distort the average, and only receipts take a cost", async () => {
    const { t, restaurantId, asOwner } = await setup();
    const ingredientId = await seedIngredient(t, restaurantId, { stock: -50 });
    await asOwner.mutation(api.ingredients.updateStock, {
      ingredientId, restaurantId, quantityChange: 100, adjustmentType: "stock_in", referenceType: "supplier_delivery", unitCost: 7,
    });
    expect((await getDoc(t, ingredientId)).current_cost_per_unit).toBe(7);
    await expectConvexError(
      asOwner.mutation(api.ingredients.updateStock, {
        ingredientId, restaurantId, quantityChange: -1, adjustmentType: "waste", referenceType: "manual", unitCost: 1,
      }),
      "BAD_REQUEST"
    );
  });
});

describe("ingredient validation", () => {
  it.each([
    { name: "  " },
    { category: "" },
    { currentStockQuantity: -1 },
    { minimumStockQuantity: -1 },
    { defaultShrinkageRate: 1 },
    { currentCostPerUnit: -1 },
  ])("refuses %o", async (bad) => {
    const { restaurantId, asOwner } = await setup();
    await expectConvexError(
      asOwner.mutation(api.ingredients.create, {
        restaurantId, name: "Tomato", category: "Veg", baseUnit: "kg", currentCostPerUnit: 100, ...bad,
      }),
      "BAD_REQUEST"
    );
  });
});

describe("option replace cost", () => {
  it("subtracts what the base recipe uses, and may save money", async () => {
    const { t, restaurantId, asOwner } = await setup();
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const chicken = await seedIngredient(t, restaurantId, { name: "Chicken" });
    const tofu = await seedIngredient(t, restaurantId, { name: "Tofu" });
    await t.run(async (ctx) => {
      await ctx.db.patch(chicken, { current_cost_per_unit: 4 });
      await ctx.db.patch(tofu, { current_cost_per_unit: 2 });
    });
    await seedRecipe(t, restaurantId, itemId, [{ ingredientId: chicken, quantity: 150 }]);
    const now = Date.now();
    const optionId = await t.run(async (ctx) => {
      const groupId = await ctx.db.insert("item_option_groups", {
        item_id: itemId, restaurant_id: restaurantId, name: "Protein", min_selections: 0, max_selections: 1,
        sort_order: 0, is_active: true, created_at: now, updated_at: now,
      });
      return ctx.db.insert("item_options", {
        option_group_id: groupId, name: "Tofu", price_adjustment: 0, is_default: false, is_available: true,
        max_quantity: 1, sort_order: 0, created_at: now, updated_at: now,
      });
    });
    await asOwner.mutation(api.optionRecipes.addIngredient, {
      restaurantId, itemOptionId: optionId, ingredientId: tofu, quantity: 200, operation: "replace", replacesIngredientId: chicken,
    } as never);
    const line = (await t.run(async (ctx) => ctx.db.query("option_recipe_items").collect()))[0];
    expect((await getDoc(t, optionId)).calculated_cost).toBe(line.total_cost - 600);
  });
});

describe("permissions", () => {
  it("costs and margins need the inventory permission", async () => {
    const { t, restaurantId } = await setup();
    const waiter = await seedStaffMember(t, restaurantId, ["inventory"]);
    await expectConvexError(
      asUser(t, waiter).query(api.inventoryAnalytics.getDashboardSummary, { restaurantId }),
      "FORBIDDEN"
    );
  });

  it("waiters cannot issue corrective invoices", async () => {
    const { t, restaurantId, asOwner } = await setup();
    await enableInvoicing(t, restaurantId);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    await asOwner.mutation(api.orders.quickSale, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }], payment: { method: "card" } });
    const [invoice] = await getRestaurantInvoices(t, restaurantId);
    const waiter = await seedStaffMember(t, restaurantId);
    await expectConvexError(
      asUser(t, waiter).mutation(api.invoices.createRectificative, { invoiceId: invoice._id, reason: "x", rectificationType: "full_cancellation" }),
      "FORBIDDEN"
    );
  });
});

describe("customer data on an issued invoice (D6)", () => {
  it("cancels the simplified invoice and issues a full one; a later refund rectifies the full one", async () => {
    const { t, restaurantId, asOwner } = await setup();
    await enableInvoicing(t, restaurantId);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    const { order } = await asOwner.mutation(api.orders.quickSale, {
      restaurantId, items: [{ menuItemId: itemId, quantity: 1 }], payment: { method: "card" },
    });
    const [simplified] = await getRestaurantInvoices(t, restaurantId);
    const customer = { customerNif: "12345678Z", customerName: "Ana", customerAddress: "Calle 1" };
    const result = await asOwner.mutation(api.invoices.addCustomerData, { invoiceId: simplified._id, ...customer });

    const after = await getRestaurantInvoices(t, restaurantId);
    expect(after.map((i) => [i.document_type, i.total_amount])).toEqual(
      expect.arrayContaining([["simplified", 1000], ["rectificative", -1000], ["full", 1000]])
    );
    expect(await getDoc(t, simplified._id)).toEqual(simplified);
    const full = await getDoc(t, result.invoiceId);
    expect(full).toMatchObject({ customer_nif: "12345678Z", series_code: "FC", sequence_number: 1 });
    expect(await getInvoiceItems(t, full._id)).toHaveLength(1);
    const [tx] = await t.run(async (ctx) => ctx.db.query("session_payment_transactions").collect());
    expect(tx.invoice_id).toBe(full._id);

    await expectConvexError(asOwner.mutation(api.invoices.addCustomerData, { invoiceId: full._id, ...customer }), "CONFLICT");

    await asOwner.mutation(api.orders.refund, { orderId: order!._id });
    const rectified = (await getRestaurantInvoices(t, restaurantId)).filter((i) => i.document_type === "rectificative");
    expect(rectified.map((i) => i.rectifies_invoice_id).sort()).toEqual([simplified._id, full._id].sort());
  });

  it("refuses customer data on a voided simplified invoice", async () => {
    const { t, restaurantId, asOwner } = await setup();
    await enableInvoicing(t, restaurantId);
    const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
    await asOwner.mutation(api.orders.quickSale, { restaurantId, items: [{ menuItemId: itemId, quantity: 1 }], payment: { method: "card" } });
    const [simplified] = await getRestaurantInvoices(t, restaurantId);
    await asOwner.mutation(api.invoices.createRectificative, {
      invoiceId: simplified._id,
      reason: "returned",
      rectificationType: "full_cancellation",
    });
    await expectConvexError(
      asOwner.mutation(api.invoices.addCustomerData, {
        invoiceId: simplified._id,
        customerNif: "12345678Z",
        customerName: "Ana",
        customerAddress: "Calle 1",
      }),
      "CONFLICT"
    );
    expect((await getRestaurantInvoices(t, restaurantId)).filter((i) => i.document_type === "full")).toHaveLength(0);
  });

  it.each([
    ["12345678Z", true], ["12345678A", false], ["X1234567L", true], ["X1234567A", false],
    ["B12345674", true], ["B12345678", false], ["Q2818002D", true], ["nope", false],
  ])("NIF %s valid: %s", (nif, valid) => {
    expect(isValidSpanishNif(nif)).toBe(valid);
  });
});

describe("retention", () => {
  it("drops idle rate-limit rows and keeps live ones", async () => {
    const t = createConvexTest();
    const now = Date.now();
    await t.run(async (ctx) => {
      for (const [key, age] of [["old", 3], ["new", 0]] as const) {
        const at = now - age * 24 * 60 * 60 * 1000;
        await ctx.db.insert("security_rate_limits", {
          scope: "s", key_hash: key, status: "active", window_ms: 1, max_attempts: 1, count: 1,
          window_started_at: at, last_seen_at: at, created_at: at, updated_at: at,
        });
      }
    });
    await t.run(async (ctx) => {
      await runRetentionSweep(ctx as never, now);
    });
    const left = await t.run(async (ctx) => ctx.db.query("security_rate_limits").collect());
    expect(left.map((r) => r.key_hash)).toEqual(["new"]);
  });
});

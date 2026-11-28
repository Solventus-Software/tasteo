import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../../convex/_generated/api";
import { createConvexTest, expectConvexError, seedItem, seedRestaurant } from "./harness";
import { createPaidStandaloneOrder } from "./helpers/register";
import { asUser, enableInvoicing, getRestaurantInvoices } from "./helpers/sessions";

/**
 * Invoicing is off unless INVOICING_ENABLED=true: the module is not certified
 * for Verifactu/TicketBAI, so an installation must opt in. Payments and
 * receipts keep working without invoices.
 */
afterEach(() => vi.unstubAllEnvs());

async function paidOrder() {
  const t = createConvexTest();
  const { restaurantId, owner } = await seedRestaurant(t);
  await enableInvoicing(t, restaurantId);
  const { itemId } = await seedItem(t, restaurantId);
  const asOwner = asUser(t, owner);
  return { t, restaurantId, asOwner, orderId: await createPaidStandaloneOrder(asOwner, restaurantId, itemId, "cash") };
}

describe("invoicing switch", () => {
  it("off by default: payments settle, but no invoice is issued and invoice actions are refused", async () => {
    vi.stubEnv("INVOICING_ENABLED", "");
    const { t, restaurantId, asOwner, orderId } = await paidOrder();

    const order = await t.run((ctx) => ctx.db.get(orderId));
    expect(order?.payment_status).toBe("paid");
    expect(await getRestaurantInvoices(t, restaurantId)).toHaveLength(0);
    expect(await t.query(api.services.status, {})).toMatchObject({ invoicing: false });

    await expectConvexError(asOwner.mutation(api.invoices.createFromOrder, { orderId }), "INVOICING_DISABLED");
    // A restaurant cannot switch invoicing on while the installation has it off.
    await t.run((ctx) => ctx.db.patch(restaurantId, { invoicing_enabled: false }));
    await expectConvexError(
      asOwner.mutation(api.restaurantSettings.updateFiscalSettings, { restaurantId, invoicing_enabled: true }),
      "INVOICING_DISABLED"
    );
    // Fiscal data itself can still be kept up to date.
    await asOwner.mutation(api.restaurantSettings.updateFiscalSettings, { restaurantId, legal_name: "Casa Pepe SL" });
  });

  it("on: the payment issues its invoice", async () => {
    vi.stubEnv("INVOICING_ENABLED", "true");
    const { t, restaurantId } = await paidOrder();
    expect(await getRestaurantInvoices(t, restaurantId)).toHaveLength(1);
    expect(await t.query(api.services.status, {})).toMatchObject({ invoicing: true });
  });
});

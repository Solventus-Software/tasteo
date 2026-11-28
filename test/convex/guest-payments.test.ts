import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { createGuestToken } from "../../convex/lib/guestTokens";
import { spreadMenuPrice } from "../../convex/lib/orderPricing";
import { createConvexTest, expectConvexError, seedItem, seedRestaurant, seedTable } from "./harness";
import { seedIngredient } from "./helpers/ordering";
import { asUser, getDoc, getOrderItems, openStaffSession } from "./helpers/sessions";

/** Online payments end to end, including what can go wrong between paying and settling. */

async function setup() {
  const t = createConvexTest();
  const { restaurantId, owner } = await seedRestaurant(t);
  const asOwner = asUser(t, owner);
  const { itemId } = await seedItem(t, restaurantId, { priceCents: 1000 });
  const { tableId } = await seedTable(t, restaurantId);
  const sessionId = await openStaffSession(asOwner, tableId);
  const guestToken = await createGuestToken({
    session_id: "device",
    restaurant_id: restaurantId,
    table_id: tableId,
    table_session_id: sessionId,
  });
  let key = 0;
  const order = async (items: unknown[], total: number) =>
    (
      (await t.mutation(api.guestOrders.createPendingOrder, {
        restaurantId,
        guestToken,
        idempotencyKey: String(key++),
        cartData: { items, total },
      })) as { orderId: Id<"orders"> }
    ).orderId;
  const line = (over: Record<string, unknown> = {}) => ({ type: "item", menu_item_id: itemId, quantity: 1, ...over });
  const capture = (metadata: Record<string, string>, amountReceived: number) =>
    t.mutation(internal.stripeWebhook.handlePaymentIntentSucceeded, {
      paymentIntentId: "pi_1",
      metadata: { order_type: "guest_order", ...metadata },
      paymentMethodType: "card",
      amountReceived,
    });
  const ledger = (orderId: Id<"orders">) =>
    t.run(async (ctx) =>
      (
        await ctx.db
          .query("session_payment_transactions")
          .withIndex("by_order_id", (q) => q.eq("order_id", orderId))
          .collect()
      ).map((row) => row.charged_amount)
    );
  const details = (orderId: Id<"orders">) => t.query(api.public.getOrderPaymentDetails, { orderId, guestToken });
  const payOne = async (orderId: Id<"orders">, paymentMethod: "cash" | "card") => {
    const item = (await getOrderItems(t, orderId)).find((i) => i.menu_item_id === itemId)!;
    await asOwner.mutation(api.sessions.paySelectedItems, {
      sessionId,
      items: [{ orderItemId: item._id, quantityToPay: 1 }],
      paymentMethod,
    } as never);
  };
  return { t, restaurantId, asOwner, itemId, sessionId, guestToken, order, line, capture, ledger, details, payOne };
}
type Ctx = Awaited<ReturnType<typeof setup>>;

async function seedMenu(ctx: Ctx, price: number, dishPrice: number) {
  const now = Date.now();
  const stamps = { created_at: now, updated_at: now };
  return ctx.t.run(async (db) => {
    const menuId = await db.db.insert("structured_menus", {
      restaurant_id: ctx.restaurantId,
      name: "Menu",
      price,
      kind: "selection",
      sort_order: 0,
      is_active: true,
      ...stamps,
    });
    const item = await db.db.get(ctx.itemId);
    const courses: Array<{ id: Id<"menu_courses">; dishes: Array<Id<"items">> }> = [];
    for (let i = 0; i < 3; i++) {
      const courseId = await db.db.insert("menu_courses", {
        structured_menu_id: menuId,
        name: `Course ${i}`,
        course_type: "main",
        course_order: i,
        is_required: true,
        max_selections: 1,
        ...stamps,
      });
      const dishes: Array<Id<"items">> = [];
      for (let k = 0; k < 2; k++) {
        const dishId = await db.db.insert("items", {
          restaurant_id: ctx.restaurantId,
          category_id: item!.category_id,
          name: `Dish ${i}${k}`,
          price: dishPrice,
          is_available: true,
          is_popular: false,
          is_menu_only: true,
          sort_order: 0,
          ...stamps,
        } as never);
        await db.db.insert("menu_course_items", { course_id: courseId, item_id: dishId, ...stamps });
        dishes.push(dishId);
      }
      courses.push({ id: courseId, dishes });
    }
    return { menuId, courses };
  });
}

const menuLine = (menu: Awaited<ReturnType<typeof seedMenu>>) => ({
  type: "structured_menu",
  structured_menu_id: menu.menuId,
  quantity: 1,
  courses: menu.courses.map((course) => ({ id: course.id, selectedItems: [{ id: course.dishes[0] }] })),
});

/** Bodies of the refunds sent to Stripe. */
function stripeCalls(): string[] {
  process.env.STRIPE_SECRET_KEY = "sk_test_fake";
  const bodies: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      bodies.push(String(init.body));
      return new Response(JSON.stringify({ id: "re" }), { status: 200 });
    })
  );
  vi.useFakeTimers();
  return bodies;
}

async function drain(ctx: Ctx) {
  for (let i = 0; i < 4; i++) {
    vi.runOnlyPendingTimers();
    await ctx.t.finishInProgressScheduledFunctions();
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete process.env.STRIPE_SECRET_KEY;
});

describe("set menus", () => {
  it("spread their price over their dishes without losing a cent", () => {
    expect(spreadMenuPrice(1000, 3)).toEqual([334, 333, 333]);
    expect(spreadMenuPrice(1000, 0)).toEqual([]);
  });

  it.each([0, 800])("an order that is only a menu settles once (dish price %i)", async (dishPrice) => {
    const ctx = await setup();
    const menu = await seedMenu(ctx, 1500, dishPrice);
    const orderId = await ctx.order([menuLine(menu)], 1500);
    await ctx.capture({ order_id: orderId }, 1500);
    expect(await getDoc(ctx.t, orderId)).toMatchObject({ payment_status: "paid", status: "accepted" });
    expect(await ctx.details(orderId)).toBeNull();
    expect(await ctx.ledger(orderId)).toEqual([1500]);
  });

  it("paying one line of a mixed order charges that line", async () => {
    const ctx = await setup();
    const menu = await seedMenu(ctx, 1500, 0);
    const orderId = await ctx.order([ctx.line(), menuLine(menu)], 2500);
    await ctx.asOwner.mutation(api.orders.update, { id: orderId, status: "accepted" });
    await ctx.payOne(orderId, "card");
    expect(await getDoc(ctx.t, orderId)).toMatchObject({ payment_status: "pending" });
    expect((await ctx.details(orderId))!.totalAmount).toBe(1500);
  });

  it("enforce their course limits", async () => {
    const ctx = await setup();
    const menu = await seedMenu(ctx, 1500, 0);
    const tooMany = menuLine(menu);
    tooMany.courses[0].selectedItems = menu.courses[0].dishes.map((id) => ({ id }));
    await expectConvexError(ctx.order([tooMany], 1500), "BAD_REQUEST");
    const missing = menuLine(menu);
    missing.courses = missing.courses.slice(1);
    await expectConvexError(ctx.order([missing], 1500), "BAD_REQUEST");
  });
});

describe("option limits", () => {
  it("cannot be repeated to lower the price, and required groups must be answered", async () => {
    const ctx = await setup();
    const stamps = { created_at: Date.now(), updated_at: Date.now() };
    const { groupId, optionId } = await ctx.t.run(async (db) => {
      const groupId = await db.db.insert("item_option_groups", {
        item_id: ctx.itemId,
        restaurant_id: ctx.restaurantId,
        name: "Size",
        min_selections: 1,
        max_selections: 1,
        sort_order: 0,
        is_active: true,
        ...stamps,
      });
      const optionId = await db.db.insert("item_options", {
        option_group_id: groupId,
        name: "Small",
        price_adjustment: -200,
        is_default: false,
        is_available: true,
        max_quantity: 1,
        sort_order: 0,
        ...stamps,
      });
      return { groupId, optionId };
    });
    const pick = (n: number) => ctx.line({ selected_options: { [groupId]: Array(n).fill(optionId) } });
    await expectConvexError(ctx.order([pick(5)], 0), "BAD_REQUEST");
    await expectConvexError(ctx.order([ctx.line()], 1000), "BAD_REQUEST");
    const orderId = await ctx.order([pick(1)], 800);
    expect((await getDoc(ctx.t, orderId)).total_amount).toBe(800);
  });
});

describe("paying an order that changed", () => {
  it("offers only what is left to pay", async () => {
    const ctx = await setup();
    const orderId = await ctx.order([ctx.line({ quantity: 2 })], 2000);
    await ctx.asOwner.mutation(api.orders.setDiscount, { orderId, discountAmount: 300 });
    expect((await ctx.details(orderId))!.totalAmount).toBe(1700);
    const [listed] = await ctx.t.query(api.guestOrders.getTableOrders, { guestToken: ctx.guestToken });
    expect(listed.remaining_due).toBe(1700);
    const many = (orderIds: string[]) =>
      ctx.t.query(api.public.getOrdersPaymentDetails, { orderIds, guestToken: ctx.guestToken });
    expect(await many([orderId])).toMatchObject({ totalAmount: 1700, amounts: [1700] });
    expect(await many([orderId, orderId])).toBeNull();
    await ctx.asOwner.mutation(api.orders.cancel, { id: orderId });
    expect(await ctx.details(orderId)).toBeNull();
  });

  it("a discounted order is captured, recorded and refunded for the same amount", async () => {
    const bodies = stripeCalls();
    const ctx = await setup();
    const orderId = await ctx.order([ctx.line()], 1000);
    await ctx.asOwner.mutation(api.orders.setDiscount, { orderId, discountAmount: 300 });
    await ctx.capture({ order_id: orderId }, 700);
    await ctx.asOwner.mutation(api.orders.cancel, { id: orderId });
    await drain(ctx);
    expect(await ctx.ledger(orderId)).toEqual([700, -700]);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain("amount=700");
  });

  it.each(["cancelled", "paid at the till"])("returns the money once when the order was %s meanwhile", async (how) => {
    const bodies = stripeCalls();
    const ctx = await setup();
    const orderId = await ctx.order([ctx.line()], 1000);
    if (how === "cancelled") await ctx.asOwner.mutation(api.orders.cancel, { id: orderId });
    else await ctx.asOwner.mutation(api.orders.processPayment, { orderId, paymentMethod: "cash", amountPaid: 1000 });
    const before = await ctx.ledger(orderId);
    await ctx.capture({ order_id: orderId }, 1000);
    await ctx.capture({ order_id: orderId }, 1000);
    await drain(ctx);
    expect(await ctx.ledger(orderId)).toEqual(before);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain("amount=1000");
  });

  it("returns only the excess when part was paid meanwhile", async () => {
    const bodies = stripeCalls();
    const ctx = await setup();
    const orderId = await ctx.order([ctx.line({ quantity: 2 })], 2000);
    await ctx.asOwner.mutation(api.orders.update, { id: orderId, status: "accepted" });
    await ctx.payOne(orderId, "cash");
    await ctx.capture({ order_id: orderId }, 2000);
    await drain(ctx);
    expect(await getDoc(ctx.t, orderId)).toMatchObject({ payment_status: "paid" });
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain("amount=1000");
  });

  it("keeps what arrived and leaves the rest due when the bill grew", async () => {
    const ctx = await setup();
    const orderId = await ctx.order([ctx.line()], 1000);
    await ctx.asOwner.mutation(api.orders.addItem, { orderId, menuItemId: ctx.itemId, quantity: 1 });
    await ctx.capture({ order_id: orderId }, 1000);
    expect(await getDoc(ctx.t, orderId)).toMatchObject({ payment_status: "pending" });
    expect((await ctx.details(orderId))!.totalAmount).toBe(1000);
  });

  it("settles several orders with the amount of each", async () => {
    const bodies = stripeCalls();
    const ctx = await setup();
    const kept = await ctx.order([ctx.line()], 1000);
    const cancelled = await ctx.order([ctx.line({ quantity: 2 })], 2000);
    await ctx.asOwner.mutation(api.orders.cancel, { id: cancelled });
    await ctx.capture(
      { order_type: "guest_order_payment", order_ids: `${kept},${cancelled}`, order_amounts: "1000,2000" },
      3000
    );
    await drain(ctx);
    expect(await getDoc(ctx.t, kept)).toMatchObject({ payment_status: "paid" });
    expect(await ctx.ledger(cancelled)).toEqual([]);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain("amount=2000");
  });
});

describe("corrections on online payments", () => {
  it("cannot be marked unpaid, and their lines cannot be removed", async () => {
    const ctx = await setup();
    const orderId = await ctx.order([ctx.line({ quantity: 3 })], 3000);
    await ctx.capture({ order_id: orderId }, 3000);
    await expectConvexError(
      ctx.asOwner.mutation(api.orders.update, { id: orderId, paymentStatus: "pending" }),
      "INVALID_OPERATION"
    );
    const [item] = await getOrderItems(ctx.t, orderId);
    await expectConvexError(ctx.asOwner.mutation(api.orders.removeItem, { id: item._id }), "INVALID_OPERATION");
  });
});

describe("supplier link edits", () => {
  it("leave the average cost alone unless the price changes", async () => {
    const ctx = await setup();
    const { restaurantId } = ctx;
    const ingredientId = await seedIngredient(ctx.t, restaurantId, { stock: 100 });
    const supplier = (await ctx.asOwner.mutation(api.suppliers.create, {
      restaurantId,
      name: "Makro",
    } as never)) as unknown as { _id: Id<"suppliers"> };
    const link = await ctx.asOwner.mutation(api.suppliers.linkIngredient, {
      ingredientId,
      supplierId: supplier._id,
      restaurantId,
      costPerUnit: 1.2,
      isPreferred: true,
    });
    await ctx.t.run(async (db) => db.db.patch(ingredientId, { current_cost_per_unit: 5 }));
    const edit = (costPerUnit: number) =>
      ctx.asOwner.mutation(api.suppliers.updateIngredientLink, {
        linkId: link!._id,
        restaurantId,
        costPerUnit,
        notes: "edited",
      });
    await edit(1.2);
    expect((await getDoc(ctx.t, ingredientId)).current_cost_per_unit).toBe(5);
    await edit(1.3);
    expect((await getDoc(ctx.t, ingredientId)).current_cost_per_unit).toBe(1.3);
  });
});

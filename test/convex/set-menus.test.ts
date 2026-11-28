import { describe, expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { createConvexTest, expectConvexError, seedItem, seedRestaurant, seedTable } from "./harness";
import { seedIngredient, seedRecipe } from "./helpers/ordering";
import { asUser, getDoc, getDocOrNull, getOrderItems, openStaffSession } from "./helpers/sessions";

/** Set menus sold by staff from the register. */

async function setup() {
  const t = createConvexTest();
  const { restaurantId, owner } = await seedRestaurant(t, { inventory: true });
  const { itemId: plainItemId, categoryId } = await seedItem(t, restaurantId, { priceCents: 900 });
  const stamps = { created_at: Date.now(), updated_at: Date.now() };
  const { menuId, courses, optionId, groupId } = await t.run(async (ctx) => {
    const menuId = await ctx.db.insert("structured_menus", {
      restaurant_id: restaurantId,
      name: "Menú del día",
      price: 1000,
      kind: "selection",
      sort_order: 0,
      is_active: true,
      ...stamps,
    });
    const courses: Array<{ id: Id<"menu_courses">; dishes: Array<Id<"items">> }> = [];
    for (let i = 0; i < 3; i++) {
      const courseId = await ctx.db.insert("menu_courses", {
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
        const dishId = await ctx.db.insert("items", {
          restaurant_id: restaurantId,
          category_id: categoryId,
          name: `Dish ${i}${k}`,
          price: 0,
          is_available: true,
          is_popular: false,
          is_menu_only: true,
          sort_order: 0,
          ...stamps,
        } as never);
        await ctx.db.insert("menu_course_items", { course_id: courseId, item_id: dishId, ...stamps } as never);
        dishes.push(dishId);
      }
      courses.push({ id: courseId, dishes });
    }
    const groupId = await ctx.db.insert("item_option_groups", {
      item_id: courses[1].dishes[0],
      restaurant_id: restaurantId,
      name: "Side",
      min_selections: 0,
      max_selections: 1,
      sort_order: 0,
      is_active: true,
      ...stamps,
    });
    const optionId = await ctx.db.insert("item_options", {
      option_group_id: groupId,
      name: "Truffle",
      price_adjustment: 250,
      is_default: false,
      is_available: true,
      max_quantity: 1,
      sort_order: 0,
      ...stamps,
    });
    return { menuId, courses, optionId, groupId };
  });
  const asOwner = asUser(t, owner);
  const menuLine = (over: { quantity?: number; supplement?: boolean } = {}) => ({
    structuredMenuId: menuId,
    quantity: over.quantity ?? 1,
    courseSelections: courses.map((course, index) => ({
      courseId: course.id,
      selectedItems: [
        {
          menuItemId: course.dishes[0],
          selectedOptions:
            over.supplement && index === 1 ? [{ optionGroupId: groupId, optionId, quantity: 1 }] : undefined,
        },
      ],
    })),
  });
  const create = async (line = menuLine(), over: Record<string, unknown> = {}) => {
    const { order } = await asOwner.mutation(api.orders.create, {
      restaurantId,
      autoAccept: true,
      structuredMenus: [line],
      ...over,
    });
    return order!._id;
  };
  const orderMenu = async (orderId: Id<"orders">) =>
    t.run(async (ctx) =>
      (await ctx.db
        .query("order_structured_menus")
        .withIndex("by_order_id", (q) => q.eq("order_id", orderId))
        .first())!
    );
  /** What the lines weigh in settlement and split bills. */
  const weight = async (orderId: Id<"orders">) =>
    (await getOrderItems(t, orderId)).reduce((sum, line) => sum + line.quantity * line.unit_price, 0);
  return { t, restaurantId, asOwner, plainItemId, menuId, courses, optionId, menuLine, create, orderMenu, weight };
}

describe("selling a set menu from the register", () => {
  it("charges the menu and its supplements, one portion of each dish per menu", async () => {
    const ctx = await setup();
    const orderId = await ctx.create(ctx.menuLine({ quantity: 2, supplement: true }), {
      items: [{ menuItemId: ctx.plainItemId, quantity: 1 }],
    });
    expect(await getDoc(ctx.t, orderId)).toMatchObject({ total_amount: 2 * (1000 + 250) + 900 });
    const dishes = (await getOrderItems(ctx.t, orderId)).filter((line) => line.menu_item_id !== ctx.plainItemId);
    expect(dishes.map((line) => [line.quantity, line.unit_price, line.total_price])).toEqual([
      [2, 334, 0],
      [2, 333 + 250, 500],
      [2, 333, 0],
    ]);
    expect(await ctx.weight(orderId)).toBe(3400);
  });

  it("quick sale takes the payment with the order", async () => {
    const ctx = await setup();
    const { order } = await ctx.asOwner.mutation(api.orders.quickSale, {
      restaurantId: ctx.restaurantId,
      structuredMenus: [ctx.menuLine({ quantity: 2 })],
      payment: { method: "cash", cashReceived: 2000 },
    });
    expect(await getDoc(ctx.t, order!._id)).toMatchObject({ total_amount: 2000, payment_status: "paid" });
  });

  it("refuses dishes the course does not offer, missing courses and inactive menus", async () => {
    const ctx = await setup();
    const line = ctx.menuLine();
    const foreign = structuredClone(line);
    foreign.courseSelections[0].selectedItems[0].menuItemId = ctx.plainItemId;
    await expectConvexError(ctx.create(foreign), "BAD_REQUEST");

    const tooMany = structuredClone(line);
    tooMany.courseSelections[0].selectedItems.push({
      menuItemId: ctx.courses[0].dishes[1],
      selectedOptions: undefined,
    });
    await expectConvexError(ctx.create(tooMany), "BAD_REQUEST");

    const missing = { ...line, courseSelections: line.courseSelections.slice(1) };
    await expectConvexError(ctx.create(missing), "BAD_REQUEST");

    await ctx.t.run((db) => db.db.patch(ctx.menuId, { is_active: false }));
    await expectConvexError(ctx.create(line), "UNAVAILABLE");
    // Nothing was left behind.
    expect(await ctx.t.run((db) => db.db.query("orders").collect())).toEqual([]);
  });

  it("lists only menus that can be sold", async () => {
    const ctx = await setup();
    const list = () => ctx.asOwner.query(api.menus.getRegisterMenus, { restaurantId: ctx.restaurantId });
    const [menu] = await list();
    expect(menu.courses.map((course) => course.dishes.map((dish) => dish.has_option_groups))).toEqual([
      [false, false],
      [true, false],
      [false, false],
    ]);
    await ctx.t.run((db) => db.db.patch(ctx.menuId, { is_active: false }));
    expect(await list()).toEqual([]);
  });
});

describe("a set menu inside an order", () => {
  it("stock follows the dishes: sale, quantity change, added menu and removal", async () => {
    const ctx = await setup();
    const ingredientId = await seedIngredient(ctx.t, ctx.restaurantId, { stock: 100 });
    await seedRecipe(ctx.t, ctx.restaurantId, ctx.courses[0].dishes[0], [{ ingredientId, quantity: 10 }]);
    const stock = async () => (await getDoc(ctx.t, ingredientId)).current_stock_quantity;

    const orderId = await ctx.create(ctx.menuLine({ quantity: 2 }));
    await ctx.asOwner.mutation(api.orders.update, { id: orderId, status: "preparing" });
    expect(await stock()).toBe(80);

    const { _id } = await ctx.orderMenu(orderId);
    await ctx.asOwner.mutation(api.orders.updateStructuredMenuQuantity, { id: _id, quantity: 3 });
    expect(await stock()).toBe(70);
    expect(await getDoc(ctx.t, orderId)).toMatchObject({ total_amount: 3000 });
    expect(await ctx.weight(orderId)).toBe(3000);

    await ctx.asOwner.mutation(api.orders.addStructuredMenu, { orderId, ...ctx.menuLine() });
    expect(await stock()).toBe(60);
    expect(await getDoc(ctx.t, orderId)).toMatchObject({ total_amount: 4000 });

    await ctx.asOwner.mutation(api.orders.removeStructuredMenu, { id: _id });
    expect(await stock()).toBe(90);
    expect(await getDoc(ctx.t, orderId)).toMatchObject({ total_amount: 1000 });
    expect(await getOrderItems(ctx.t, orderId)).toHaveLength(3);
  });

  it("a dish cannot be changed or removed on its own", async () => {
    const ctx = await setup();
    const orderId = await ctx.create();
    const [dish] = await getOrderItems(ctx.t, orderId);
    await expectConvexError(
      ctx.asOwner.mutation(api.orders.updateItem, { id: dish._id, quantity: 2 }),
      "INVALID_OPERATION"
    );
    await expectConvexError(ctx.asOwner.mutation(api.orders.removeItem, { id: dish._id }), "INVALID_OPERATION");
    // A note for the kitchen is fine.
    await ctx.asOwner.mutation(api.orders.updateItem, { id: dish._id, specialInstructions: "No salt" });
    expect(await getDoc(ctx.t, orderId)).toMatchObject({ total_amount: 1000 });
  });

  it("removing the only menu removes the order", async () => {
    const ctx = await setup();
    const orderId = await ctx.create();
    const { _id } = await ctx.orderMenu(orderId);
    await ctx.asOwner.mutation(api.orders.removeStructuredMenu, { id: _id });
    expect(await getDocOrNull(ctx.t, orderId)).toBeNull();
  });

  it("splits by dish at the table and settles to the cent", async () => {
    const ctx = await setup();
    const { tableId } = await seedTable(ctx.t, ctx.restaurantId);
    const sessionId = await openStaffSession(ctx.asOwner, tableId);
    const orderId = await ctx.create(ctx.menuLine({ quantity: 2, supplement: true }), {
      tableId,
      tableSessionId: sessionId,
    });

    const session = await ctx.asOwner.query(api.sessions.getSessionDetails, { sessionId });
    const lines = (session as unknown as { orders: Array<{ order_items: Array<{ menu?: object }> }> }).orders[0]
      .order_items;
    expect(lines.map((line) => line.menu)).toEqual(
      [0, 1, 2].map((i) =>
        expect.objectContaining({
          menuName: "Menú del día",
          menuQuantity: 2,
          dishCount: 3,
          courseName: `Course ${i}`,
        })
      )
    );

    // One diner pays one portion of each dish: exactly one menu.
    const items = await getOrderItems(ctx.t, orderId);
    const pay = () =>
      ctx.asOwner.mutation(api.sessions.paySelectedItems, {
        sessionId,
        items: items.map((item) => ({ orderItemId: item._id, quantityToPay: 1 })),
        paymentMethod: "card",
      } as never);
    await pay();
    const charged = async () =>
      ctx.t.run(async (db) =>
        (await db.db.query("session_payment_transactions").collect()).map((row) => row.charged_amount)
      );
    expect(await charged()).toEqual([1250]);
    await pay();
    expect(await charged()).toEqual([1250, 1250]);
    expect(await getDoc(ctx.t, orderId)).toMatchObject({ payment_status: "paid" });
  });
});

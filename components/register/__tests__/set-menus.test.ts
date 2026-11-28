import { describe, expect, it } from "vitest"
import { courseMinimum, isCourseValid } from "@/convex/lib/menuCourses"
import { addMenuLine, buildOrderLines, cartDishes, menuCartLine } from "../cart-order"
import { billLines, groupMenuLines, type MenuDish } from "../menu-lines"
import { findMissingGroup, toggleOption } from "../option-group-picker"
import type { CartItem, MenuChoice, RegisterMenu } from "../types"

const menu = {
  _id: "menu",
  name: "Menú del día",
  price: 1500,
  kind: "selection",
  courses: [
    { _id: "first", name: "Primero", dishes: [] },
    { _id: "dessert", name: "Postre", is_required: false, min_selections: 1, dishes: [] },
  ],
} as unknown as RegisterMenu

const soup: MenuChoice = {
  courseId: "first",
  itemId: "soup",
  name: "Sopa",
  selectedOptions: { size: ["big"] },
  optionNames: ["Grande"],
}
const line = (over: Partial<{ quantity: number; notes: string; choices: MenuChoice[] }> = {}) =>
  menuCartLine(menu, { choices: [soup], quantity: 1, notes: "", unitPrice: 1500, ...over })

describe("cart", () => {
  it("sends menus and loose items apart, without empty courses", () => {
    const beer = { menuItem: { _id: "beer" }, quantity: 2, unitPrice: 250, selectedOptions: {} } as unknown as CartItem
    const lines = buildOrderLines([beer, line({ quantity: 3 })])
    expect(lines.items.map((item) => item.menuItemId)).toEqual(["beer"])
    expect(lines.structuredMenus).toEqual([
      {
        structuredMenuId: "menu",
        quantity: 3,
        specialInstructions: undefined,
        courseSelections: [
          {
            courseId: "first",
            selectedItems: [
              { menuItemId: "soup", selectedOptions: [{ optionGroupId: "size", optionId: "big", quantity: 1 }] },
            ],
          },
        ],
      },
    ])
    // The stock check never sees a menu id.
    expect(cartDishes([beer, line({ quantity: 3 })]).map((dish) => [dish.itemId, dish.quantity])).toEqual([
      ["beer", 2],
      ["soup", 3],
    ])
  })

  it("joins identical menus only", () => {
    const cart = addMenuLine([line()], line())
    expect(cart.map((entry) => entry.quantity)).toEqual([2])
    expect(addMenuLine(cart, line({ notes: "sin sal" }))).toHaveLength(2)
    expect(addMenuLine(cart, line({ choices: [{ ...soup, itemId: "salad" }] }))).toHaveLength(2)
  })
})

describe("course rules", () => {
  it("an optional course can stay empty but not half chosen", () => {
    const optional = { is_required: false, min_selections: 2, max_selections: 3 }
    expect([0, 1, 2, 3, 4].map((count) => isCourseValid(optional, count))).toEqual([true, false, true, true, false])
    expect(courseMinimum({ is_required: true }, 0)).toBe(1)
    expect(isCourseValid({}, 0)).toBe(true)
  })
})

describe("options", () => {
  it("swaps in single groups and stops at the maximum in the others", () => {
    expect(toggleOption({ g: ["a"] }, "g", "b", 1)).toEqual({ g: ["b"] })
    expect(toggleOption({ g: ["a", "b"] }, "g", "c", 2)).toEqual({ g: ["a", "b"] })
    expect(toggleOption({ g: ["a", "b"] }, "g", "a", 2)).toEqual({ g: ["b"] })
  })

  it("names the first required group that is incomplete", () => {
    const groups = [{ _id: "g", name: "Punto", min_selections: 1 }] as never
    expect(findMissingGroup(groups, {})).toMatchObject({ missing: 1 })
    expect(findMissingGroup(groups, { g: ["x"] })).toBeUndefined()
  })
})

const dishOf = (courseId: string): MenuDish => ({
  orderMenuId: "om",
  menuName: "Menú del día",
  menuQuantity: 2,
  dishCount: 2,
  courseId,
  courseName: courseId,
})

describe("menus in an order", () => {
  const base = { quantity: 2, priceAtTime: 750, totalPrice: 0 }
  const lines = [
    { ...base, id: "l1", itemName: "Sopa", menu: dishOf("first"), paid_quantity: 2, payment_status: "paid" as const },
    { ...base, id: "beer", itemName: "Caña", quantity: 1 },
    { ...base, id: "l2", itemName: "Flan", menu: dishOf("dessert"), paid_quantity: 1 },
  ]

  it("folds the dishes into their menu, pending until the last one is paid", () => {
    const grouped = groupMenuLines(lines)
    expect(grouped.map((entry) => [entry.id, entry.itemName, entry.quantity])).toEqual([
      ["om", "Menú del día", 2],
      ["beer", "Caña", 1],
    ])
    expect(grouped[0]).toMatchObject({
      isStructuredMenu: true,
      structuredMenuId: "om",
      payment_status: "pending",
      paid_quantity: 1,
      courses: [
        { courseName: "first", selectedItems: [{ name: "Sopa" }] },
        { courseName: "dessert", selectedItems: [{ name: "Flan" }] },
      ],
    })
  })

  it("prints whole menus as one line and loose dishes one by one, with the same total", () => {
    const soupItem = { itemName: "Sopa", unitPrice: 800, menu: dishOf("first"), options: [{ optionName: "Grande" }] }
    const flan = { itemName: "Flan", unitPrice: 700, menu: dishOf("dessert"), options: [] }
    const whole = billLines([
      { item: soupItem, quantity: 2 },
      { item: flan, quantity: 2 },
    ])
    expect(whole).toEqual([
      { name: "Menú del día", quantity: 2, unitPrice: 1500, totalPrice: 3000, options: ["Sopa (Grande)", "Flan"] },
    ])
    expect(
      billLines([
        { item: soupItem, quantity: 2 },
        { item: flan, quantity: 1 },
      ]).map((entry) => [entry.name, entry.totalPrice])
    ).toEqual([
      ["Sopa", 1600],
      ["Flan", 700],
    ])
  })
})

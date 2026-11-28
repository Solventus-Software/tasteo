import type { MenuItem } from "@/components/menu/types"
import type { CartItem, MenuChoice, RegisterMenu } from "./types"

type SelectedOptions = { [optionGroupId: string]: string[] }

function optionLines(selectedOptions: SelectedOptions) {
  return Object.entries(selectedOptions).flatMap(([optionGroupId, optionIds]) =>
    optionIds.map((optionId) => ({ optionGroupId, optionId, quantity: 1 }))
  )
}

/** Cart lines in the shape the order mutations take. */
export function buildOrderLines(cart: CartItem[]) {
  return {
    items: cart
      .filter((line) => !line.menu)
      .map((line) => ({
        menuItemId: line.menuItem._id as string,
        quantity: line.quantity,
        specialInstructions: line.notes,
        customPrice: line.customPrice,
        preparationZoneId: line.preparationZoneId,
        selectedOptions: line.selectedOptions ? optionLines(line.selectedOptions) : undefined,
      })),
    structuredMenus: cart.flatMap((line) => {
      if (!line.menu) return []
      const { definition, choices } = line.menu
      return [
        {
          structuredMenuId: definition._id as string,
          quantity: line.quantity,
          specialInstructions: line.notes || undefined,
          courseSelections: definition.courses
            .map((course) => ({
              courseId: course._id as string,
              selectedItems: choices
                .filter((choice) => choice.courseId === course._id)
                .map((choice) => ({
                  menuItemId: choice.itemId,
                  selectedOptions: optionLines(choice.selectedOptions),
                })),
            }))
            .filter((course) => course.selectedItems.length > 0),
        },
      ]
    }),
  }
}

export type RegisterOrderLines = ReturnType<typeof buildOrderLines>

/** Every dish in the cart, those inside set menus included, for the stock check. */
export function cartDishes(cart: CartItem[]) {
  const stockOptions = (selected: SelectedOptions) =>
    optionLines(selected).map(({ optionId, quantity }) => ({ optionId, quantity }))
  return cart.flatMap((line) =>
    line.menu
      ? line.menu.choices.map((choice) => ({
          itemId: choice.itemId,
          quantity: line.quantity,
          selectedOptions: stockOptions(choice.selectedOptions),
        }))
      : [
          {
            itemId: line.menuItem._id as string,
            quantity: line.quantity,
            selectedOptions: line.selectedOptions ? stockOptions(line.selectedOptions) : undefined,
          },
        ]
  )
}

export function menuCartLine(
  definition: RegisterMenu,
  draft: { choices: MenuChoice[]; quantity: number; notes: string; unitPrice: number }
): CartItem {
  return {
    menuItem: { _id: definition._id, name: definition.name, price: definition.price } as unknown as MenuItem,
    quantity: draft.quantity,
    notes: draft.notes,
    unitPrice: draft.unitPrice,
    menu: { definition, choices: draft.choices },
  }
}

/** Add a set menu to the cart, joining an identical one. */
export function addMenuLine(cart: CartItem[], line: CartItem): CartItem[] {
  const same = cart.findIndex(
    (other) =>
      other.menu?.definition._id === line.menu?.definition._id &&
      other.menu !== undefined &&
      (other.notes ?? "") === (line.notes ?? "") &&
      other.unitPrice === line.unitPrice &&
      JSON.stringify(other.menu.choices) === JSON.stringify(line.menu?.choices)
  )
  if (same < 0) return [...cart, line]
  return cart.map((other, index) =>
    index === same ? { ...other, quantity: other.quantity + line.quantity } : other
  )
}

/** Where a dish of a set menu belongs; present on the lines the server marks. */
export interface MenuDish {
  orderMenuId: string
  menuName: string
  menuQuantity: number
  dishCount: number
  courseId: string
  courseName?: string
}

interface Line {
  id: string
  quantity: number
  itemName?: string
  priceAtTime: number
  totalPrice: number
  specialInstructions?: string | null
  selectedOptions?: unknown[]
  payment_status?: "pending" | "paid"
  paid_quantity?: number
  internal_consumption_quantity?: number
  partial_payment_id?: string | null
  menu?: MenuDish
}

/**
 * Show the dishes of a set menu as one line. The menu counts as settled when
 * all its dishes are, so a split bill leaves it pending until the last one.
 */
export function groupMenuLines<T extends Line>(lines: T[]) {
  const seen = new Set<string>()
  return lines.flatMap((line) => {
    if (!line.menu) return [{ ...line, isStructuredMenu: false }]
    const { orderMenuId, menuName, menuQuantity } = line.menu
    if (seen.has(orderMenuId)) return []
    seen.add(orderMenuId)
    const dishes = lines.filter((other) => other.menu?.orderMenuId === orderMenuId)
    const courses = [...new Set(dishes.map((dish) => dish.menu!.courseId))].map((courseId, index) => {
      const inCourse = dishes.filter((dish) => dish.menu!.courseId === courseId)
      return {
        courseId,
        courseName: inCourse[0].menu!.courseName,
        courseOrder: index,
        selectedItems: inCourse.map((dish) => ({
          id: dish.id,
          name: dish.itemName,
          quantity: dish.quantity,
          price: 0,
          options: (dish.selectedOptions ?? []) as Array<{
            groupName?: string
            optionName?: string
            priceAdjustment: number
            quantity: number
          }>,
        })),
      }
    })
    const least = (read: (dish: T) => number) => Math.min(...dishes.map(read))
    return [
      {
        ...line,
        id: orderMenuId,
        structuredMenuId: orderMenuId,
        isStructuredMenu: true,
        itemName: menuName,
        quantity: menuQuantity,
        specialInstructions: undefined,
        selectedOptions: undefined,
        courses,
        payment_status: dishes.every((dish) => dish.payment_status === "paid")
          ? ("paid" as const)
          : ("pending" as const),
        paid_quantity: least((dish) => dish.paid_quantity ?? 0),
        internal_consumption_quantity: least((dish) => dish.internal_consumption_quantity ?? 0),
      },
    ]
  })
}

/**
 * Lines of a printed bill: a set menu whose dishes are all charged together
 * prints as one line with its price, anything else prints dish by dish.
 */
export function billLines<
  T extends {
    itemName: string
    unitPrice: number
    menu?: MenuDish
    options: Array<{ optionName?: string }>
  },
>(selected: Array<{ item: T; quantity: number }>) {
  const printed = new Set<string>()
  return selected.flatMap(({ item, quantity }) => {
    const optionNames = item.options.flatMap((option) => option.optionName || [])
    if (item.menu) {
      const { orderMenuId, menuName, dishCount } = item.menu
      const dishes = selected.filter((other) => other.item.menu?.orderMenuId === orderMenuId)
      if (dishes.length === dishCount && dishes.every((dish) => dish.quantity === quantity)) {
        if (printed.has(orderMenuId)) return []
        printed.add(orderMenuId)
        const unitPrice = dishes.reduce((sum, dish) => sum + dish.item.unitPrice, 0)
        return [
          {
            name: menuName,
            quantity,
            unitPrice,
            totalPrice: unitPrice * quantity,
            options: dishes.map(({ item: dish }) => {
              const names = dish.options.flatMap((option) => option.optionName || [])
              return names.length > 0 ? `${dish.itemName} (${names.join(", ")})` : dish.itemName
            }),
          },
        ]
      }
    }
    return [
      {
        name: item.itemName,
        quantity,
        unitPrice: item.unitPrice,
        totalPrice: item.unitPrice * quantity,
        options: optionNames,
      },
    ]
  })
}

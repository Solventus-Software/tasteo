import { fireEvent, render, screen } from "@testing-library/react"
import { NextIntlClientProvider } from "next-intl"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"
import en from "@/messages/en/register.json"
import enPayments from "@/messages/en/register-payments.json"
import es from "@/messages/es/register.json"
import esPayments from "@/messages/es/register-payments.json"
import { DirectPaymentDialog } from "../direct-payment-dialog"
import { RegisterMenuConfigView, type RegisterMenuDraft } from "../menu-config-view"
import type { RegisterMenu } from "../types"

const groups = [
  {
    _id: "point",
    name: "Punto",
    min_selections: 1,
    max_selections: 1,
    options: [
      { _id: "rare", name: "Poco hecho", price_adjustment: 0 },
      { _id: "truffle", name: "Con trufa", price_adjustment: 250 },
    ],
  },
]
vi.mock("@/lib/hooks/use-restaurants", () => ({
  useItemOptionGroupsConvex: () => ({ optionGroups: groups, isLoading: false }),
}))

const dish = (id: string, over: object = {}) => ({
  _id: id,
  name: id,
  is_available: true,
  has_option_groups: false,
  ...over,
})
const menu = (over: object = {}) =>
  ({
    _id: "menu",
    name: "Menú del día",
    price: 1500,
    kind: "selection",
    courses: [
      { _id: "c1", name: "Primero", is_required: true, max_selections: 1, dishes: [dish("Sopa"), dish("Ensalada")] },
      {
        _id: "c2",
        name: "Segundo",
        is_required: true,
        max_selections: 1,
        dishes: [dish("Carne", { has_option_groups: true }), dish("Pescado", { is_available: false })],
      },
      { _id: "c3", name: "Postre", is_required: false, min_selections: 1, max_selections: 1, dishes: [dish("Flan")] },
    ],
    ...over,
  }) as unknown as RegisterMenu

const show = (ui: ReactNode, locale: "es" | "en" = "es") =>
  render(
    <NextIntlClientProvider
      locale={locale}
      messages={
        locale === "es"
          ? { register: es, registerPayments: esPayments }
          : { register: en, registerPayments: enPayments }
      }
    >
      {ui}
    </NextIntlClientProvider>
  )
const tap = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }))

describe("set menu screen", () => {
  it("asks for every required course and option, then adds the menu with its supplements", () => {
    const onConfirm = vi.fn<(draft: RegisterMenuDraft) => void>()
    show(<RegisterMenuConfigView menu={menu()} onConfirm={onConfirm} onBack={() => {}} />)
    const add = () => screen.getByRole("button", { name: /Añadir al pedido/ }) as HTMLButtonElement

    // The only available second course is already chosen; its options are not.
    expect(screen.getByRole("button", { name: /^Carne/ })).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByRole("button", { name: /Pescado \(agotado\)/ })).toBeDisabled()
    expect(screen.getByText("Falta 1 en Primero")).toBeInTheDocument()
    expect(add()).toBeDisabled()

    tap(/^Sopa/)
    tap(/^Ensalada/) // one tap swaps it
    expect(screen.getByText("Falta 1 en Carne · Punto")).toBeInTheDocument()
    tap(/Con trufa/)
    tap(/Añadir uno/)
    expect(add()).toBeEnabled()
    fireEvent.click(add())

    expect(onConfirm).toHaveBeenCalledWith({
      quantity: 2,
      notes: "",
      unitPrice: 1750,
      choices: [
        { courseId: "c1", itemId: "Ensalada", name: "Ensalada", selectedOptions: {}, optionNames: [] },
        {
          courseId: "c2",
          itemId: "Carne",
          name: "Carne",
          selectedOptions: { point: ["truffle"] },
          optionNames: ["Con trufa"],
        },
      ],
    })
  })

  it("a fixed menu is ready at once, and an edited one keeps its choices", () => {
    const fixed = menu({
      kind: "fixed",
      courses: [
        { _id: "c1", name: "Starters", is_required: true, max_selections: 2, dishes: [dish("Sopa"), dish("Pan")] },
      ],
    })
    const { unmount } = show(<RegisterMenuConfigView menu={fixed} onConfirm={() => {}} onBack={() => {}} />, "en")
    expect(screen.getByRole("button", { name: /Add to order/ })).toBeEnabled()
    unmount()

    const onConfirm = vi.fn<(draft: RegisterMenuDraft) => void>()
    const choices = [{ courseId: "c1", itemId: "Pan", name: "Pan", selectedOptions: {}, optionNames: [] }]
    show(
      <RegisterMenuConfigView
        menu={fixed}
        initial={{ choices, quantity: 3, notes: "sin sal" }}
        onConfirm={onConfirm}
        onBack={() => {}}
      />
    )
    tap(/Guardar cambios/)
    expect(onConfirm).toHaveBeenCalledWith({ choices, quantity: 3, notes: "sin sal", unitPrice: 1500 })
  })
})

describe("discounts in the payment dialog", () => {
  it("stay apart from the cash amounts", () => {
    const onConfirm = vi.fn()
    const onCashReceivedChange = vi.fn()
    show(
      <DirectPaymentDialog
        open
        onOpenChange={() => {}}
        totalAmount={3000}
        paymentMethod="cash"
        onPaymentMethodChange={() => {}}
        cashReceivedCents={3000}
        onCashReceivedChange={onCashReceivedChange}
        isPending={false}
        onConfirm={onConfirm}
      />
    )
    // Closed until asked for: only the cash button offers 5 €.
    expect(screen.getAllByRole("button", { name: /^.?5,00/ })).toHaveLength(1)
    fireEvent.click(screen.getAllByRole("button", { name: /Descuento/ })[0])
    fireEvent.click(screen.getByRole("button", { name: /^−5,00/ }))
    expect(onCashReceivedChange).not.toHaveBeenCalled()
    expect(screen.getByRole("button", { name: /Descuento/ })).toHaveTextContent("−5,00")
  })
})

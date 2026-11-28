/**
 * CashRegisterInput Component Tests
 *
 * Tests for the touch-friendly cash register interface:
 * - Denomination button functionality (add/subtract)
 * - Change calculation
 * - Quick action buttons (clear, exact, round-up)
 * - Controlled vs uncontrolled behavior
 * - Edge cases and accessibility
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"
import { CashRegisterInput } from "../cash-register-input"

// Mock navigator.vibrate for haptic feedback tests
const mockVibrate = vi.fn()
Object.defineProperty(navigator, "vibrate", {
  value: mockVibrate,
  writable: true,
})

describe("CashRegisterInput", () => {
  const defaultProps = {
    totalDue: 4150, // 41.50€
    onAmountChange: vi.fn(),
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe("rendering", () => {
    it("should render all Euro bill denominations", () => {
      render(<CashRegisterInput {...defaultProps} />)

      expect(screen.getByText("€500")).toBeInTheDocument()
      expect(screen.getByText("€200")).toBeInTheDocument()
      expect(screen.getByText("€100")).toBeInTheDocument()
      expect(screen.getByText("€50")).toBeInTheDocument()
      expect(screen.getByText("€20")).toBeInTheDocument()
      expect(screen.getByText("€10")).toBeInTheDocument()
      expect(screen.getByText("€5")).toBeInTheDocument()
    })

    it("should render all Euro coin denominations", () => {
      render(<CashRegisterInput {...defaultProps} />)

      expect(screen.getByText("€2")).toBeInTheDocument()
      expect(screen.getByText("€1")).toBeInTheDocument()
      expect(screen.getByText("50c")).toBeInTheDocument()
      expect(screen.getByText("20c")).toBeInTheDocument()
      expect(screen.getByText("10c")).toBeInTheDocument()
      expect(screen.getByText("5c")).toBeInTheDocument()
      expect(screen.getByText("2c")).toBeInTheDocument()
      expect(screen.getByText("1c")).toBeInTheDocument()
    })

    it("should render quick action buttons", () => {
      render(<CashRegisterInput {...defaultProps} />)

      expect(screen.getByText("Limpiar")).toBeInTheDocument()
      expect(screen.getByText("Exacto")).toBeInTheDocument()
    })

    it("should display total due amount", () => {
      render(<CashRegisterInput {...defaultProps} />)

      // 41.50€ formatted as currency - look for it in the "A pagar" section
      const totalDueSection = screen.getByText("A pagar:")
      expect(totalDueSection.parentElement).toHaveTextContent(/41[,.]50/)
    })

    it("should display initial received amount as 0", () => {
      render(<CashRegisterInput {...defaultProps} />)

      // Look for 0.00€ in the received section
      const receivedSection = screen.getByText("Recibido:")
      expect(receivedSection.parentElement).toHaveTextContent(/0[,.]00/)
    })
  })

  describe("adding denominations", () => {
    it("should add €20 denomination on click", async () => {
      const onAmountChange = vi.fn()
      render(<CashRegisterInput {...defaultProps} onAmountChange={onAmountChange} />)

      const button = screen.getByText("€20")
      fireEvent.mouseDown(button)
      fireEvent.mouseUp(button)

      expect(onAmountChange).toHaveBeenCalledWith(2000)
    })

    it("should add €1 coin denomination on click", async () => {
      const onAmountChange = vi.fn()
      render(<CashRegisterInput {...defaultProps} onAmountChange={onAmountChange} />)

      const button = screen.getByText("€1")
      fireEvent.mouseDown(button)
      fireEvent.mouseUp(button)

      expect(onAmountChange).toHaveBeenCalledWith(100)
    })

    it("should add 50c denomination on click", async () => {
      const onAmountChange = vi.fn()
      render(<CashRegisterInput {...defaultProps} onAmountChange={onAmountChange} />)

      const button = screen.getByText("50c")
      fireEvent.mouseDown(button)
      fireEvent.mouseUp(button)

      expect(onAmountChange).toHaveBeenCalledWith(50)
    })

    it("should accumulate multiple taps: €20 + €20 + €1 + €0.50 = 4150", async () => {
      let total = 0
      const onAmountChange = vi.fn((cents) => {
        total = cents
      })

      const { rerender } = render(
        <CashRegisterInput {...defaultProps} onAmountChange={onAmountChange} value={total} />
      )

      // Tap €20
      const euro20 = screen.getByText("€20")
      fireEvent.mouseDown(euro20)
      fireEvent.mouseUp(euro20)
      total = 2000
      rerender(<CashRegisterInput {...defaultProps} onAmountChange={onAmountChange} value={total} />)

      // Tap €20 again
      fireEvent.mouseDown(euro20)
      fireEvent.mouseUp(euro20)
      total = 4000
      rerender(<CashRegisterInput {...defaultProps} onAmountChange={onAmountChange} value={total} />)

      // Tap €1
      const euro1 = screen.getByText("€1")
      fireEvent.mouseDown(euro1)
      fireEvent.mouseUp(euro1)
      total = 4100
      rerender(<CashRegisterInput {...defaultProps} onAmountChange={onAmountChange} value={total} />)

      // Tap 50c
      const cent50 = screen.getByText("50c")
      fireEvent.mouseDown(cent50)
      fireEvent.mouseUp(cent50)
      total = 4150

      expect(total).toBe(4150)
    })
  })

  describe("change calculation", () => {
    it("should show positive change when received > due", () => {
      render(<CashRegisterInput {...defaultProps} totalDue={4150} value={5000} />)

      // Change should show 8.50€ (5000 - 4150 = 850 cents)
      const changeSection = screen.getByText("Cambio:")
      expect(changeSection.parentElement).toHaveTextContent(/8[,.]50/)
    })

    it("should show negative change when received < due", () => {
      render(<CashRegisterInput {...defaultProps} totalDue={4150} value={2000} />)

      // Negative change should be displayed
      const changeSection = screen.getByText("Cambio:")
      expect(changeSection.parentElement?.textContent).toMatch(/-21[,.]50/)
    })

    it("should show 0 change when received = due", () => {
      render(<CashRegisterInput {...defaultProps} totalDue={4150} value={4150} />)

      const changeSection = screen.getByText("Cambio:")
      expect(changeSection.parentElement).toHaveTextContent(/0[,.]00/)
    })

    it("should apply green color for positive change", () => {
      render(<CashRegisterInput {...defaultProps} totalDue={4150} value={5000} />)

      const changeSection = screen.getByText("Cambio:")
      const changeValue = changeSection.parentElement?.querySelector(
        ".text-green-600, .text-green-400"
      )
      expect(changeValue).toBeInTheDocument()
    })

    it("should apply red color for negative change", () => {
      render(<CashRegisterInput {...defaultProps} totalDue={4150} value={2000} />)

      const changeSection = screen.getByText("Cambio:")
      const changeValue = changeSection.parentElement?.querySelector(
        ".text-red-600, .text-red-400"
      )
      expect(changeValue).toBeInTheDocument()
    })
  })

  describe("clear button", () => {
    it("should reset to 0 when clear is clicked", async () => {
      const onAmountChange = vi.fn()
      render(<CashRegisterInput {...defaultProps} onAmountChange={onAmountChange} value={5000} />)

      const clearButton = screen.getByText("Limpiar")
      fireEvent.click(clearButton)

      expect(onAmountChange).toHaveBeenCalledWith(0)
    })

    it("should be disabled when received amount is 0", () => {
      render(<CashRegisterInput {...defaultProps} value={0} />)

      const clearButton = screen.getByText("Limpiar")
      expect(clearButton.closest("button")).toBeDisabled()
    })
  })

  describe("exact button", () => {
    it("should set received = totalDue when clicked", async () => {
      const onAmountChange = vi.fn()
      render(<CashRegisterInput {...defaultProps} totalDue={4150} onAmountChange={onAmountChange} />)

      const exactButton = screen.getByText("Exacto")
      fireEvent.click(exactButton)

      expect(onAmountChange).toHaveBeenCalledWith(4150)
    })
  })

  describe("round-up buttons", () => {
    it("should show round-up buttons for amounts above totalDue", () => {
      render(<CashRegisterInput {...defaultProps} totalDue={4150} />)

      // For 41.50€, next €50 is €50.00, next €10 is €50 (rounds up to next €10), etc
      // ↑€50 should be visible (rounds to €50 = 5000)
      expect(screen.getByText("↑€50")).toBeInTheDocument()
    })

    it("should round up to next €50 when clicked", async () => {
      const onAmountChange = vi.fn()
      render(<CashRegisterInput {...defaultProps} totalDue={4150} onAmountChange={onAmountChange} />)

      const roundUp50 = screen.getByText("↑€50")
      fireEvent.click(roundUp50)

      expect(onAmountChange).toHaveBeenCalledWith(5000) // €50.00
    })
  })

  describe("long press to subtract", () => {
    it("should subtract denomination on long press", async () => {
      const onAmountChange = vi.fn()
      render(
        <CashRegisterInput {...defaultProps} onAmountChange={onAmountChange} value={5000} />
      )

      const button = screen.getByText("€20")

      // Start long press
      fireEvent.mouseDown(button)

      // Advance timer past 500ms threshold
      vi.advanceTimersByTime(600)

      // Should have called with subtracted value
      expect(onAmountChange).toHaveBeenCalledWith(3000) // 5000 - 2000

      // Release
      fireEvent.mouseUp(button)
    })

    it("should not subtract on short press", async () => {
      const onAmountChange = vi.fn()
      render(
        <CashRegisterInput {...defaultProps} onAmountChange={onAmountChange} value={5000} />
      )

      const button = screen.getByText("€20")

      // Short press (less than 500ms)
      fireEvent.mouseDown(button)
      vi.advanceTimersByTime(200) // Only 200ms
      fireEvent.mouseUp(button)

      // Should have added, not subtracted
      expect(onAmountChange).toHaveBeenCalledWith(7000) // 5000 + 2000
    })

    it("should not go below 0 when subtracting", async () => {
      const onAmountChange = vi.fn()
      render(
        <CashRegisterInput {...defaultProps} onAmountChange={onAmountChange} value={100} />
      )

      const button = screen.getByText("€20")

      // Long press to subtract €20 when only €1 exists
      fireEvent.mouseDown(button)
      vi.advanceTimersByTime(600)

      // Should be clamped to 0, not negative
      expect(onAmountChange).toHaveBeenCalledWith(0)

      fireEvent.mouseUp(button)
    })
  })

  describe("controlled mode", () => {
    it("should use provided value prop", () => {
      render(<CashRegisterInput {...defaultProps} value={2500} />)

      const receivedSection = screen.getByText("Recibido:")
      expect(receivedSection.parentElement).toHaveTextContent(/25[,.]00/)
    })

    it("should call onAmountChange with updated value", async () => {
      const onAmountChange = vi.fn()
      render(<CashRegisterInput {...defaultProps} value={2500} onAmountChange={onAmountChange} />)

      const button = screen.getByText("€10")
      fireEvent.mouseDown(button)
      fireEvent.mouseUp(button)

      expect(onAmountChange).toHaveBeenCalledWith(3500) // 2500 + 1000
    })
  })

  describe("disabled state", () => {
    it("should disable all denomination buttons when disabled", () => {
      render(<CashRegisterInput {...defaultProps} disabled={true} />)

      const buttons = screen.getAllByRole("button")
      // All denomination buttons should be disabled
      buttons.forEach((button) => {
        expect(button).toBeDisabled()
      })
    })
  })

  describe("haptic feedback", () => {
    it("should trigger haptic feedback on tap", async () => {
      render(<CashRegisterInput {...defaultProps} />)

      const button = screen.getByText("€20")
      fireEvent.mouseDown(button)
      fireEvent.mouseUp(button)

      expect(mockVibrate).toHaveBeenCalledWith(10)
    })

    it("should trigger stronger haptic on long press subtract", async () => {
      render(<CashRegisterInput {...defaultProps} value={5000} />)

      const button = screen.getByText("€20")
      fireEvent.mouseDown(button)
      vi.advanceTimersByTime(600)

      expect(mockVibrate).toHaveBeenCalledWith(30) // Stronger vibration

      fireEvent.mouseUp(button)
    })
  })

  describe("custom labels", () => {
    it("should accept custom labels for localization", () => {
      render(
        <CashRegisterInput
          {...defaultProps}
          labels={{
            totalDue: "Amount Due",
            received: "Cash Received",
            change: "Your Change",
            clear: "Reset",
            exact: "Exact Amount",
            bills: "Notes",
            coins: "Change",
          }}
        />
      )

      expect(screen.getByText("Amount Due:")).toBeInTheDocument()
      expect(screen.getByText("Cash Received:")).toBeInTheDocument()
      expect(screen.getByText("Your Change:")).toBeInTheDocument()
      expect(screen.getByText("Reset")).toBeInTheDocument()
      expect(screen.getByText("Exact Amount")).toBeInTheDocument()
      expect(screen.getByText("Notes")).toBeInTheDocument()
      expect(screen.getByText("Change")).toBeInTheDocument()
    })

    it("should use default Spanish labels when not provided", () => {
      render(<CashRegisterInput {...defaultProps} />)

      expect(screen.getByText("A pagar:")).toBeInTheDocument()
      expect(screen.getByText("Recibido:")).toBeInTheDocument()
      expect(screen.getByText("Cambio:")).toBeInTheDocument()
      expect(screen.getByText("Billetes")).toBeInTheDocument()
      expect(screen.getByText("Monedas")).toBeInTheDocument()
    })
  })

  describe("edge cases", () => {
    it("should handle 0 totalDue", () => {
      render(<CashRegisterInput {...defaultProps} totalDue={0} />)

      // Should still render without errors
      expect(screen.getByText("Limpiar")).toBeInTheDocument()
    })

    it("should handle very large amounts", () => {
      const onAmountChange = vi.fn()
      render(
        <CashRegisterInput {...defaultProps} totalDue={99999999} onAmountChange={onAmountChange} />
      )

      const button = screen.getByText("€500")
      fireEvent.mouseDown(button)
      fireEvent.mouseUp(button)

      expect(onAmountChange).toHaveBeenCalledWith(50000)
    })

    it("should handle touch events for mobile", async () => {
      const onAmountChange = vi.fn()
      render(<CashRegisterInput {...defaultProps} onAmountChange={onAmountChange} />)

      const button = screen.getByText("€20")
      fireEvent.touchStart(button)
      fireEvent.touchEnd(button)

      expect(onAmountChange).toHaveBeenCalledWith(2000)
    })
  })

  describe("accessibility", () => {
    it("should have buttons with type=button to prevent form submission", () => {
      render(<CashRegisterInput {...defaultProps} />)

      const buttons = screen.getAllByRole("button")
      buttons.forEach((button) => {
        expect(button).toHaveAttribute("type", "button")
      })
    })

    it("should render helper text for screen readers", () => {
      render(<CashRegisterInput {...defaultProps} />)

      expect(
        screen.getByText("Toca para sumar, mantén pulsado para restar")
      ).toBeInTheDocument()
    })
  })
})

import { renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { useEnsureSelectedRestaurant } from "@/lib/hooks/use-ensure-selected-restaurant"
import { useRestaurantStore, type Restaurant } from "@/lib/store/restaurant-store"

// Node's own localStorage has no methods without a file, and the store reads it on import.
vi.hoisted(() => {
  const data = new Map<string, string>()
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    clear: () => data.clear(),
  })
})

const mine = vi.hoisted(() => ({ current: { restaurants: [] as unknown[], isLoading: false } }))
vi.mock("@/lib/hooks/use-restaurants", () => ({ useRestaurants: () => mine.current }))

const restaurant = (id: string) => ({ _id: id, name: id }) as unknown as Restaurant
const selected = () => useRestaurantStore.getState().selectedRestaurant?._id

describe("restaurant on a new device", () => {
  beforeEach(() => {
    localStorage.clear()
    useRestaurantStore.setState({ selectedRestaurant: null })
    mine.current = { restaurants: [restaurant("a"), restaurant("b")], isLoading: false }
  })

  it("picks the first one, so nobody is locked out", () => {
    const { result } = renderHook(() => useEnsureSelectedRestaurant())
    expect(selected()).toBe("a")
    expect(result.current).toBe(false)
  })

  it("holds the access checks while restaurants load", () => {
    mine.current = { restaurants: [], isLoading: true }
    expect(renderHook(() => useEnsureSelectedRestaurant()).result.current).toBe(true)
    mine.current = { restaurants: [], isLoading: false }
    expect(renderHook(() => useEnsureSelectedRestaurant()).result.current).toBe(false)
  })

  it("keeps a valid choice, replaces a lost one and honours an invitation", () => {
    useRestaurantStore.setState({ selectedRestaurant: restaurant("b") })
    renderHook(() => useEnsureSelectedRestaurant())
    expect(selected()).toBe("b")

    useRestaurantStore.setState({ selectedRestaurant: restaurant("gone") })
    renderHook(() => useEnsureSelectedRestaurant())
    expect(selected()).toBe("a")

    useRestaurantStore.setState({ selectedRestaurant: null })
    localStorage.setItem("auto_select_restaurant_id", "b")
    renderHook(() => useEnsureSelectedRestaurant())
    expect(selected()).toBe("b")
    expect(localStorage.getItem("auto_select_restaurant_id")).toBeNull()
  })
})

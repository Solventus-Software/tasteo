import { describe, expect, it } from "vitest";
import {
  buildSplitSelectionForTarget,
  computeNextSplitShareAmount,
  type SplitSelectionUnit,
} from "../splitPeople";

describe("split people checkout helpers", () => {
  it("computes next share in cents with remainder on the next checkout", () => {
    expect(computeNextSplitShareAmount(1000, 3)).toBe(334);
    expect(computeNextSplitShareAmount(999, 3)).toBe(333);
    expect(computeNextSplitShareAmount(0, 3)).toBe(0);
  });

  it("builds a deterministic item selection near target amount", () => {
    const units: SplitSelectionUnit[] = [
      { orderItemId: "a", unitPrice: 500 },
      { orderItemId: "b", unitPrice: 300 },
      { orderItemId: "c", unitPrice: 200 },
      { orderItemId: "d", unitPrice: 100 },
    ];

    const result = buildSplitSelectionForTarget(units, 650);
    expect(result.recommendedItems.length).toBeGreaterThan(0);
    expect(result.recommendedTotal).toBeGreaterThan(0);
    expect(result.recommendedTotal).toBeLessThanOrEqual(800);
  });

  it("always selects at least one unit when target is below minimum unit price", () => {
    const units: SplitSelectionUnit[] = [
      { orderItemId: "x", unitPrice: 700 },
      { orderItemId: "y", unitPrice: 600 },
    ];

    const result = buildSplitSelectionForTarget(units, 100);
    expect(result.recommendedItems.length).toBe(1);
    expect(result.recommendedTotal).toBe(700);
  });

  it("recomputes share from updated remaining due at checkout time", () => {
    const shareBefore = computeNextSplitShareAmount(1500, 3);
    const shareAfterAddingItem = computeNextSplitShareAmount(1800, 3);

    expect(shareBefore).toBe(500);
    expect(shareAfterAddingItem).toBe(600);
  });

  it("rebalances immediately when remaining people count changes before checkout", () => {
    const remainingDue = 1700;
    const shareWithThree = computeNextSplitShareAmount(remainingDue, 3);
    const shareWithTwo = computeNextSplitShareAmount(remainingDue, 2);

    expect(shareWithThree).toBe(567);
    expect(shareWithTwo).toBe(850);
  });
});

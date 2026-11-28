export type SplitSelectionUnit = {
  orderItemId: string;
  unitPrice: number;
};

export type SplitSelection = {
  recommendedItems: Array<{
    orderItemId: string;
    quantityToPay: number;
  }>;
  recommendedTotal: number;
};

export function computeNextSplitShareAmount(
  remainingDue: number,
  remainingPeople: number
): number {
  if (remainingDue <= 0) return 0;
  const people = Math.max(1, remainingPeople);
  const base = Math.floor(remainingDue / people);
  const remainder = remainingDue % people;
  return base + (remainder > 0 ? 1 : 0);
}

export function buildSplitSelectionForTarget(
  units: SplitSelectionUnit[],
  targetCents: number
): SplitSelection {
  if (units.length === 0) {
    return { recommendedItems: [], recommendedTotal: 0 };
  }

  const indexedUnits = units
    .map((unit, idx) => ({ ...unit, idx }))
    .sort((a, b) => {
      if (b.unitPrice !== a.unitPrice) return b.unitPrice - a.unitPrice;
      if (a.orderItemId !== b.orderItemId) return a.orderItemId.localeCompare(b.orderItemId);
      return a.idx - b.idx;
    });

  const selectedIndices = new Set<number>();
  let runningTotal = 0;

  for (const unit of indexedUnits) {
    if (runningTotal + unit.unitPrice <= targetCents) {
      selectedIndices.add(unit.idx);
      runningTotal += unit.unitPrice;
    }
  }

  if (selectedIndices.size === 0) {
    selectedIndices.add(indexedUnits[0].idx);
    runningTotal += indexedUnits[0].unitPrice;
  } else if (runningTotal < targetCents) {
    let bestIdx: number | null = null;
    let bestDiff = Number.POSITIVE_INFINITY;

    for (const unit of indexedUnits) {
      if (selectedIndices.has(unit.idx)) continue;
      const diff = Math.abs(targetCents - (runningTotal + unit.unitPrice));
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = unit.idx;
      }
    }

    if (bestIdx !== null) {
      selectedIndices.add(bestIdx);
      runningTotal += units[bestIdx]?.unitPrice ?? 0;
    }
  }

  const quantityByItem = new Map<string, number>();
  for (const idx of selectedIndices) {
    const unit = units[idx];
    quantityByItem.set(unit.orderItemId, (quantityByItem.get(unit.orderItemId) ?? 0) + 1);
  }

  const recommendedItems = [...quantityByItem.entries()]
    .map(([orderItemId, quantityToPay]) => ({ orderItemId, quantityToPay }))
    .sort((a, b) => a.orderItemId.localeCompare(b.orderItemId));

  return { recommendedItems, recommendedTotal: runningTotal };
}

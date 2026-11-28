export type LatencyHistogram = {
  lt100: number;
  between100And300: number;
  between300And1000: number;
  between1000And3000: number;
  gte3000: number;
};

export const LATENCY_SLOW_THRESHOLD_MS = 1500;
export const ONE_MINUTE_MS = 60_000;

export function minuteBucketStart(timestamp: number): number {
  return Math.floor(timestamp / ONE_MINUTE_MS) * ONE_MINUTE_MS;
}

export function buildTelemetryIdentityKey(input: {
  source: string;
  routeKey: string;
  method: string;
  restaurantId?: string | null;
}): string {
  const restaurantPart = input.restaurantId ?? "global";
  return [
    input.source.trim().toLowerCase(),
    input.routeKey.trim().toLowerCase(),
    input.method.trim().toUpperCase(),
    restaurantPart,
  ].join("|");
}

export function createEmptyLatencyHistogram(): LatencyHistogram {
  return {
    lt100: 0,
    between100And300: 0,
    between300And1000: 0,
    between1000And3000: 0,
    gte3000: 0,
  };
}

export function addDurationToHistogram(
  histogram: LatencyHistogram,
  durationMs: number
): LatencyHistogram {
  const next = { ...histogram };

  if (durationMs < 100) {
    next.lt100 += 1;
  } else if (durationMs < 300) {
    next.between100And300 += 1;
  } else if (durationMs < 1000) {
    next.between300And1000 += 1;
  } else if (durationMs < 3000) {
    next.between1000And3000 += 1;
  } else {
    next.gte3000 += 1;
  }

  return next;
}

export function mergeLatencyHistograms(
  left: LatencyHistogram,
  right: LatencyHistogram
): LatencyHistogram {
  return {
    lt100: left.lt100 + right.lt100,
    between100And300: left.between100And300 + right.between100And300,
    between300And1000: left.between300And1000 + right.between300And1000,
    between1000And3000: left.between1000And3000 + right.between1000And3000,
    gte3000: left.gte3000 + right.gte3000,
  };
}

export function histogramTotalCount(histogram: LatencyHistogram): number {
  return (
    histogram.lt100 +
    histogram.between100And300 +
    histogram.between300And1000 +
    histogram.between1000And3000 +
    histogram.gte3000
  );
}

export function percentileFromHistogram(
  histogram: LatencyHistogram,
  percentile: number
): number | null {
  const total = histogramTotalCount(histogram);
  if (total === 0) return null;

  const clampedPercentile = Math.min(100, Math.max(0, percentile));
  const target = Math.max(1, Math.ceil((clampedPercentile / 100) * total));

  // Midpoints for each bucket used as approximation for percentiles.
  const buckets: Array<{ count: number; representative: number }> = [
    { count: histogram.lt100, representative: 50 },
    { count: histogram.between100And300, representative: 200 },
    { count: histogram.between300And1000, representative: 650 },
    { count: histogram.between1000And3000, representative: 2000 },
    { count: histogram.gte3000, representative: 4000 },
  ];

  let cumulative = 0;
  for (const bucket of buckets) {
    cumulative += bucket.count;
    if (cumulative >= target) {
      return bucket.representative;
    }
  }

  return 4000;
}

export function averageDurationMs(totalDurationMs: number, count: number): number | null {
  if (count <= 0) return null;
  return totalDurationMs / count;
}

export function normalizeRouteKey(raw: string): string {
  const value = raw.trim();
  if (!value) return "unknown";
  return value.toLowerCase();
}

export function normalizeTelemetryMethod(raw: string | undefined): string {
  return (raw ?? "UNKNOWN").trim().toUpperCase();
}

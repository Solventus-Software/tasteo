/* eslint-disable @typescript-eslint/no-explicit-any */
import { telemetryEnabled } from "./lib/serviceConfig";
import { action, internalMutation, mutation, query } from "./lib/server";
import { api, internal } from "./_generated/api";
import { ConvexError, v } from "convex/values";
import { MutationCtx, QueryCtx } from "./lib/server";
import {
  LATENCY_SLOW_THRESHOLD_MS,
  addDurationToHistogram,
  averageDurationMs,
  buildTelemetryIdentityKey,
  createEmptyLatencyHistogram,
  mergeLatencyHistograms,
  minuteBucketStart,
  normalizeRouteKey,
  normalizeTelemetryMethod,
  percentileFromHistogram,
} from "./lib/telemetry";
import { requireCurrentUser } from "./lib/auth";
import { requirePlatformAdmin, requirePlatformAdminAction } from "./lib/platformAdmin";
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 31;
const MAX_MINUTE_SERIES_POINTS = 4096;
const REQUEST_METRICS_TABLE = "platform_request_minute_metrics" as any;
const WEB_VITALS_TABLE = "platform_web_vital_events" as any;
const CLIENT_ERRORS_TABLE = "platform_client_error_events" as any;
const PROVIDER_COSTS_TABLE = "platform_provider_cost_snapshots" as any;
const apiAny = api as any;
const internalAny = internal as any;
type ProviderName = "stripe" | "vercel" | "convex";
type ProviderStatus = "ok" | "error" | "unavailable";
type Range = {
  from: number;
  to: number;
};
function toDiagnosticMessage(error: unknown): string {
  if (error instanceof ConvexError) {
    const payload = (error as any).data;
    if (payload && typeof payload === "object" && typeof payload.message === "string") {
      return payload.message;
    }
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Unknown telemetry backend error";
}
function getTelemetryIngestSecret(): string | null {
  const secret = process.env.TELEMETRY_INGEST_SECRET?.trim();
  return secret && secret.length > 0 ? secret : null;
}
function getTelemetryRetentionDays(): number {
  const raw = Number(process.env.PLATFORM_TELEMETRY_RETENTION_DAYS ?? 30);
  if (!Number.isFinite(raw) || raw <= 0) {
    return 30;
  }
  return Math.floor(raw);
}
function ensureRange(from: number | undefined, to: number | undefined, fallbackDays: number): Range {
  const now = Date.now();
  const safeTo = to ?? now;
  const safeFrom = from ?? safeTo - fallbackDays * DAY_MS;
  if (!Number.isFinite(safeFrom) || !Number.isFinite(safeTo) || safeFrom > safeTo) {
    throw new ConvexError({
      code: "BAD_REQUEST",
      message: "Invalid date range",
    });
  }
  const days = Math.max(1, Math.ceil((safeTo - safeFrom) / DAY_MS));
  if (days > MAX_RANGE_DAYS) {
    throw new ConvexError({
      code: "RANGE_TOO_LARGE",
      message: `Date range cannot exceed ${MAX_RANGE_DAYS} days`,
    });
  }
  return {
    from: safeFrom,
    to: safeTo,
  };
}
function computePercentile(values: number[], percentile: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const clamped = Math.min(100, Math.max(0, percentile));
  const index = Math.ceil((clamped / 100) * sorted.length) - 1;
  const safeIndex = Math.max(0, Math.min(sorted.length - 1, index));
  return sorted[safeIndex];
}
async function upsertMinuteMetric(
  ctx: MutationCtx,
  input: {
    timestamp?: number;
    source: "next_api" | "convex_query" | "browser";
    routeKey: string;
    method: string;
    statusCode: number;
    durationMs: number;
    restaurantId?: any;
  }
) {
  const now = Date.now();
  const createdAt = input.timestamp ?? now;
  const minuteBucket = minuteBucketStart(createdAt);
  const source = input.source;
  const routeKey = normalizeRouteKey(input.routeKey);
  const method = normalizeTelemetryMethod(input.method);
  const durationMs = Math.max(0, Math.round(input.durationMs));
  const statusCode = Math.max(100, Math.round(input.statusCode));
  const identityKey = buildTelemetryIdentityKey({
    source,
    routeKey,
    method,
    restaurantId: input.restaurantId ? String(input.restaurantId) : null,
  });
  const histogram = addDurationToHistogram(createEmptyLatencyHistogram(), durationMs);
  const errorCount = statusCode >= 400 ? 1 : 0;
  const clientErrorCount = statusCode >= 400 && statusCode < 500 ? 1 : 0;
  const serverErrorCount = statusCode >= 500 ? 1 : 0;
  const existing = (await ctx.db
    .query(REQUEST_METRICS_TABLE)
    .withIndex("by_bucket_identity", (q: any) =>
      q.eq("minute_bucket", minuteBucket).eq("identity_key", identityKey)
    )
    .unique()) as any;
  if (!existing) {
    await ctx.db.insert(REQUEST_METRICS_TABLE, {
      minute_bucket: minuteBucket,
      source,
      route_key: routeKey,
      method,
      identity_key: identityKey,
      restaurant_id: input.restaurantId,
      request_count: 1,
      error_count: errorCount,
      client_error_count: clientErrorCount,
      server_error_count: serverErrorCount,
      slow_count: durationMs > LATENCY_SLOW_THRESHOLD_MS ? 1 : 0,
      total_duration_ms: durationMs,
      latency_lt_100_count: histogram.lt100,
      latency_100_300_count: histogram.between100And300,
      latency_300_1000_count: histogram.between300And1000,
      latency_1000_3000_count: histogram.between1000And3000,
      latency_gte_3000_count: histogram.gte3000,
      created_at: now,
      updated_at: now,
    });
    return;
  }
  await ctx.db.patch(existing._id, {
    request_count: (existing.request_count ?? 0) + 1,
    error_count: (existing.error_count ?? 0) + errorCount,
    client_error_count: (existing.client_error_count ?? 0) + clientErrorCount,
    server_error_count: (existing.server_error_count ?? 0) + serverErrorCount,
    slow_count:
      (existing.slow_count ?? 0) + (durationMs > LATENCY_SLOW_THRESHOLD_MS ? 1 : 0),
    total_duration_ms: (existing.total_duration_ms ?? 0) + durationMs,
    latency_lt_100_count: (existing.latency_lt_100_count ?? 0) + histogram.lt100,
    latency_100_300_count:
      (existing.latency_100_300_count ?? 0) + histogram.between100And300,
    latency_300_1000_count:
      (existing.latency_300_1000_count ?? 0) + histogram.between300And1000,
    latency_1000_3000_count:
      (existing.latency_1000_3000_count ?? 0) + histogram.between1000And3000,
    latency_gte_3000_count: (existing.latency_gte_3000_count ?? 0) + histogram.gte3000,
    updated_at: now,
  });
}
function toHistogram(row: any) {
  return {
    lt100: row.latency_lt_100_count ?? 0,
    between100And300: row.latency_100_300_count ?? 0,
    between300And1000: row.latency_300_1000_count ?? 0,
    between1000And3000: row.latency_1000_3000_count ?? 0,
    gte3000: row.latency_gte_3000_count ?? 0,
  };
}
function getDaysInMonth(timestamp: number): number {
  const date = new Date(timestamp);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
}
function getMonthStart(timestamp: number): number {
  const date = new Date(timestamp);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
}
function projectMonthEndFromCurrentMonth(costCents: number, now: number): number {
  const monthStart = getMonthStart(now);
  const elapsedDays = Math.max(1, Math.ceil((now - monthStart + 1) / DAY_MS));
  const daysInMonth = getDaysInMonth(now);
  return Math.round((costCents / elapsedDays) * daysInMonth);
}
function toProviderErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown provider error";
}
async function collectTechnicalRows(
  ctx: QueryCtx,
  range: Range,
  restaurantId?: any,
  diagnostics?: string[]
): Promise<any[]> {
  try {
    const fromBucket = minuteBucketStart(range.from);
    const toBucket = minuteBucketStart(range.to);
    if (restaurantId) {
      return (await ctx.db
        .query(REQUEST_METRICS_TABLE)
        .withIndex("by_restaurant_and_minute", (q: any) =>
          q.eq("restaurant_id", restaurantId).gte("minute_bucket", fromBucket).lte("minute_bucket", toBucket)
        )
        .collect()) as any[];
    }
    return (await ctx.db
      .query(REQUEST_METRICS_TABLE)
      .withIndex("by_minute_bucket", (q: any) =>
        q.gte("minute_bucket", fromBucket).lte("minute_bucket", toBucket)
      )
      .collect()) as any[];
  } catch (error) {
    diagnostics?.push(`request_metrics_unavailable: ${toDiagnosticMessage(error)}`);
    return [];
  }
}
async function collectVitalsRows(
  ctx: QueryCtx,
  range: Range,
  restaurantId?: any,
  diagnostics?: string[]
): Promise<any[]> {
  try {
    if (restaurantId) {
      return (await ctx.db
        .query(WEB_VITALS_TABLE)
        .withIndex("by_restaurant_and_created", (q: any) =>
          q.eq("restaurant_id", restaurantId).gte("created_at", range.from).lte("created_at", range.to)
        )
        .collect()) as any[];
    }
    return (await ctx.db
      .query(WEB_VITALS_TABLE)
      .withIndex("by_created_at", (q: any) => q.gte("created_at", range.from).lte("created_at", range.to))
      .collect()) as any[];
  } catch (error) {
    diagnostics?.push(`web_vitals_unavailable: ${toDiagnosticMessage(error)}`);
    return [];
  }
}
async function collectClientErrorRows(
  ctx: QueryCtx,
  range: Range,
  restaurantId?: any,
  diagnostics?: string[]
): Promise<any[]> {
  try {
    if (restaurantId) {
      return (await ctx.db
        .query(CLIENT_ERRORS_TABLE)
        .withIndex("by_restaurant_and_created", (q: any) =>
          q.eq("restaurant_id", restaurantId).gte("created_at", range.from).lte("created_at", range.to)
        )
        .collect()) as any[];
    }
    return (await ctx.db
      .query(CLIENT_ERRORS_TABLE)
      .withIndex("by_created_at", (q: any) => q.gte("created_at", range.from).lte("created_at", range.to))
      .collect()) as any[];
  } catch (error) {
    diagnostics?.push(`client_errors_unavailable: ${toDiagnosticMessage(error)}`);
    return [];
  }
}
function buildTechnicalSummary(rows: any[], range: Range) {
  const now = Date.now();
  const liveCutoffBucket = minuteBucketStart(now - 60_000);
  const quarterHourCutoffBucket = minuteBucketStart(now - 15 * 60_000);
  const routeMap = new Map<
    string,
    {
      requests: number;
      errors: number;
      slow: number;
      totalDuration: number;
    }
  >();
  const minuteMap = new Map<
    number,
    {
      requestCount: number;
      errorCount: number;
      slowCount: number;
      totalDuration: number;
      histogram: ReturnType<typeof createEmptyLatencyHistogram>;
    }
  >();
  let liveRequestsRolling60s = 0;
  let requestsLast15m = 0;
  let totalRequests = 0;
  let totalErrors = 0;
  let totalSlow = 0;
  let totalDuration = 0;
  let mergedHistogram = createEmptyLatencyHistogram();
  for (const row of rows) {
    const requests = row.request_count ?? 0;
    const errors = row.error_count ?? 0;
    const slow = row.slow_count ?? 0;
    const duration = row.total_duration_ms ?? 0;
    const histogram = toHistogram(row);
    totalRequests += requests;
    totalErrors += errors;
    totalSlow += slow;
    totalDuration += duration;
    mergedHistogram = mergeLatencyHistograms(mergedHistogram, histogram);

    if ((row.minute_bucket ?? 0) >= liveCutoffBucket) {
      liveRequestsRolling60s += requests;
    }
    if ((row.minute_bucket ?? 0) >= quarterHourCutoffBucket) {
      requestsLast15m += requests;
    }

    const routeKey = row.route_key ?? "unknown";
    const routeSummary = routeMap.get(routeKey) ?? {
      requests: 0,
      errors: 0,
      slow: 0,
      totalDuration: 0,
    };
    routeSummary.requests += requests;
    routeSummary.errors += errors;
    routeSummary.slow += slow;
    routeSummary.totalDuration += duration;
    routeMap.set(routeKey, routeSummary);

    const bucket = row.minute_bucket ?? minuteBucketStart(Date.now());
    const minuteSummary = minuteMap.get(bucket) ?? {
      requestCount: 0,
      errorCount: 0,
      slowCount: 0,
      totalDuration: 0,
      histogram: createEmptyLatencyHistogram(),
    };
    minuteSummary.requestCount += requests;
    minuteSummary.errorCount += errors;
    minuteSummary.slowCount += slow;
    minuteSummary.totalDuration += duration;
    minuteSummary.histogram = mergeLatencyHistograms(minuteSummary.histogram, histogram);
    minuteMap.set(bucket, minuteSummary);
  }

  const fromBucket = minuteBucketStart(range.from);
  const toBucket = minuteBucketStart(range.to);
  const totalMinuteBuckets = Math.max(1, Math.floor((toBucket - fromBucket) / 60_000) + 1);
  const seriesGranularityMinutes = Math.max(
    1,
    Math.ceil(totalMinuteBuckets / MAX_MINUTE_SERIES_POINTS)
  );
  const seriesStepMs = seriesGranularityMinutes * 60_000;
  const minuteSeries: Array<{
    minuteBucket: number;
    requestCount: number;
    errorCount: number;
    avgCompletionMs: number | null;
    p95CompletionMs: number | null;
    slowCount: number;
  }> = [];

  for (let bucket = fromBucket; bucket <= toBucket; bucket += seriesStepMs) {
    const segmentEnd = Math.min(toBucket, bucket + seriesStepMs - 60_000);
    let requestCount = 0;
    let errorCount = 0;
    let slowCount = 0;
    let totalDuration = 0;
    let segmentHistogram = createEmptyLatencyHistogram();

    for (let minute = bucket; minute <= segmentEnd; minute += 60_000) {
      const summary = minuteMap.get(minute);
      if (!summary) continue;
      requestCount += summary.requestCount;
      errorCount += summary.errorCount;
      slowCount += summary.slowCount;
      totalDuration += summary.totalDuration;
      segmentHistogram = mergeLatencyHistograms(segmentHistogram, summary.histogram);
    }

    minuteSeries.push({
      minuteBucket: bucket,
      requestCount,
      errorCount,
      avgCompletionMs: averageDurationMs(totalDuration, requestCount),
      p95CompletionMs: percentileFromHistogram(segmentHistogram, 95),
      slowCount,
    });
  }

  const topSlowRoutes = [...routeMap.entries()]
    .map(([routeKey, summary]) => ({
      routeKey,
      requestCount: summary.requests,
      slowCount: summary.slow,
      slowRate: summary.requests > 0 ? summary.slow / summary.requests : 0,
      avgCompletionMs: summary.requests > 0 ? summary.totalDuration / summary.requests : null,
    }))
    .sort((a, b) => {
      if (b.slowRate !== a.slowRate) return b.slowRate - a.slowRate;
      return b.requestCount - a.requestCount;
    })
    .slice(0, 10);

  const topErrorRoutes = [...routeMap.entries()]
    .map(([routeKey, summary]) => ({
      routeKey,
      requestCount: summary.requests,
      errorCount: summary.errors,
      errorRate: summary.requests > 0 ? summary.errors / summary.requests : 0,
    }))
    .sort((a, b) => {
      if (b.errorCount !== a.errorCount) return b.errorCount - a.errorCount;
      return b.errorRate - a.errorRate;
    })
    .slice(0, 10);

  return {
    liveRequestsRolling60s,
    requestsLast15m,
    totalRequests,
    totalErrors,
    totalSlow,
    totalDuration,
    mergedHistogram,
    minuteSeries,
    seriesGranularityMinutes,
    topSlowRoutes,
    topErrorRoutes,
  };
}

function buildWebVitalsSummary(rows: any[]) {
  const metricValues: Record<string, number[]> = {
    lcp: [],
    inp: [],
    cls: [],
    fcp: [],
    ttfb: [],
  };

  for (const row of rows) {
    const metric = String(row.metric ?? "").toLowerCase();
    const value = Number(row.value ?? NaN);
    if (!Number.isFinite(value) || !(metric in metricValues)) continue;
    metricValues[metric].push(value);
  }

  return {
    lcpP75: computePercentile(metricValues.lcp, 75),
    inpP75: computePercentile(metricValues.inp, 75),
    clsP75: computePercentile(metricValues.cls, 75),
    fcpP75: computePercentile(metricValues.fcp, 75),
    ttfbP75: computePercentile(metricValues.ttfb, 75),
  };
}

function buildClientErrorSummary(rows: any[]) {
  const byFingerprint = new Map<string, { count: number; message: string }>();

  for (const row of rows) {
    const fingerprint = row.fingerprint ?? "unknown";
    const existing = byFingerprint.get(fingerprint) ?? {
      count: 0,
      message: row.message ?? "Unknown error",
    };
    existing.count += 1;
    byFingerprint.set(fingerprint, existing);
  }

  const topFingerprints = [...byFingerprint.entries()]
    .map(([fingerprint, value]) => ({ fingerprint, message: value.message, count: value.count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  return {
    totalClientErrors: rows.length,
    topFingerprints,
  };
}

async function getLatestProviderSnapshot(
  ctx: QueryCtx,
  provider: ProviderName,
  range: Range,
  diagnostics?: string[]
): Promise<any | null> {
  try {
    const candidates = (await ctx.db
      .query(PROVIDER_COSTS_TABLE)
      .withIndex("by_provider_and_created", (q: any) => q.eq("provider", provider))
      .order("desc")
      .take(25)) as any[];

    const exact = candidates.find((row) => row.from === range.from && row.to === range.to);
    if (exact) return exact;
    return candidates[0] ?? null;
  } catch (error) {
    diagnostics?.push(`provider_snapshot_unavailable(${provider}): ${toDiagnosticMessage(error)}`);
    return null;
  }
}

export const ingestRequestMetric = mutation({
  args: {
    ingestSecret: v.string(),
    source: v.optional(v.union(v.literal("next_api"), v.literal("convex_query"), v.literal("browser"))),
    routeKey: v.string(),
    method: v.optional(v.string()),
    statusCode: v.number(),
    durationMs: v.number(),
    restaurantId: v.optional(v.id("restaurants")),
    timestamp: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    if (!telemetryEnabled()) return { ingested: false, reason: "TELEMETRY_DISABLED" };
    const secret = getTelemetryIngestSecret();
    if (!secret || args.ingestSecret !== secret) {
      return {
        ingested: false,
        reason: "INVALID_SECRET",
      };
    }

    await upsertMinuteMetric(ctx, {
      timestamp: args.timestamp,
      source: args.source ?? "next_api",
      routeKey: args.routeKey,
      method: args.method ?? "UNKNOWN",
      statusCode: args.statusCode,
      durationMs: args.durationMs,
      restaurantId: args.restaurantId,
    });

    return {
      ingested: true,
    };
  },
});

export const ingestClientQueryTiming = mutation({
  args: {
    queryKey: v.string(),
    durationMs: v.number(),
    restaurantId: v.optional(v.id("restaurants")),
  },
  handler: async (ctx, args) => {
    if (!telemetryEnabled()) return { success: false };
    await requireCurrentUser(ctx);

    await upsertMinuteMetric(ctx, {
      source: "convex_query",
      routeKey: args.queryKey,
      method: "QUERY",
      statusCode: 200,
      durationMs: args.durationMs,
      restaurantId: args.restaurantId,
    });

    return {
      success: true,
    };
  },
});

export const ingestWebVitalEvent = mutation({
  args: {
    metric: v.union(
      v.literal("lcp"),
      v.literal("inp"),
      v.literal("cls"),
      v.literal("fcp"),
      v.literal("ttfb")
    ),
    value: v.number(),
    routeKey: v.string(),
    source: v.optional(v.union(v.literal("browser"), v.literal("next_api"), v.literal("convex_query"))),
    restaurantId: v.optional(v.id("restaurants")),
  },
  handler: async (ctx, args) => {
    if (!telemetryEnabled()) return { success: false };
    const user = await requireCurrentUser(ctx);

    await ctx.db.insert(WEB_VITALS_TABLE, {
      metric: args.metric,
      value: args.value,
      route_key: normalizeRouteKey(args.routeKey),
      source: args.source ?? "browser",
      restaurant_id: args.restaurantId,
      user_id: user._id,
      created_at: Date.now(),
    });

    return {
      success: true,
    };
  },
});

export const ingestClientErrorEvent = mutation({
  args: {
    fingerprint: v.string(),
    message: v.string(),
    stack: v.optional(v.string()),
    routeKey: v.string(),
    source: v.optional(v.union(v.literal("browser"), v.literal("next_api"), v.literal("convex_query"))),
    severity: v.optional(v.string()),
    metadata: v.optional(v.any()),
    restaurantId: v.optional(v.id("restaurants")),
  },
  handler: async (ctx, args) => {
    if (!telemetryEnabled()) return { success: false };
    const user = await requireCurrentUser(ctx);

    await ctx.db.insert(CLIENT_ERRORS_TABLE, {
      fingerprint: args.fingerprint,
      message: args.message,
      stack: args.stack,
      route_key: normalizeRouteKey(args.routeKey),
      source: args.source ?? "browser",
      restaurant_id: args.restaurantId,
      user_id: user._id,
      severity: args.severity ?? "error",
      metadata: args.metadata,
      created_at: Date.now(),
    });

    return {
      success: true,
    };
  },
});

export const getTechnicalDashboard = query({
  args: {
    from: v.optional(v.number()),
    to: v.optional(v.number()),
    restaurantId: v.optional(v.id("restaurants")),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);

    const range = ensureRange(args.from, args.to, 1);
    const diagnostics: string[] = [];

    const requestRows = await collectTechnicalRows(ctx, range, args.restaurantId, diagnostics);
    const vitalsRows = await collectVitalsRows(ctx, range, args.restaurantId, diagnostics);
    const clientErrorRows = await collectClientErrorRows(ctx, range, args.restaurantId, diagnostics);

    const summary = buildTechnicalSummary(requestRows, range);
    const vitals = buildWebVitalsSummary(vitalsRows);
    const clientErrors = buildClientErrorSummary(clientErrorRows);

    const errorRate = summary.totalRequests > 0 ? summary.totalErrors / summary.totalRequests : 0;
    const slowRequestRate =
      summary.totalRequests > 0 ? summary.totalSlow / summary.totalRequests : 0;

    return {
      range,
      liveRequestsRolling60s: summary.liveRequestsRolling60s,
      requestsLast15m: summary.requestsLast15m,
      totalRequests: summary.totalRequests,
      totalErrors: summary.totalErrors,
      errorRate,
      avgCompletionMs: averageDurationMs(summary.totalDuration, summary.totalRequests),
      p95CompletionMs: percentileFromHistogram(summary.mergedHistogram, 95),
      slowRequestRate,
      topSlowRoutes: summary.topSlowRoutes,
      topErrorRoutes: summary.topErrorRoutes,
      minuteSeries: summary.minuteSeries,
      seriesGranularityMinutes: summary.seriesGranularityMinutes,
      webVitals: vitals,
      clientErrors,
      degraded: diagnostics.length > 0,
      diagnostics: diagnostics.slice(0, 5),
    };
  },
});

export const getPlatformCostDashboard = query({
  args: {
    from: v.optional(v.number()),
    to: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);

    const now = Date.now();
    const monthStart = getMonthStart(now);
    const range = ensureRange(args.from ?? monthStart, args.to ?? now, 31);
    const diagnostics: string[] = [];

    const stripe = await getLatestProviderSnapshot(ctx, "stripe", range, diagnostics);
    const vercel = await getLatestProviderSnapshot(ctx, "vercel", range, diagnostics);
    const convexCost = await getLatestProviderSnapshot(ctx, "convex", range, diagnostics);

    const providers = {
      stripe,
      vercel,
      convex: convexCost,
    };

    const totalInfraCostCents = [stripe, vercel, convexCost]
      .filter((row) => row?.status === "ok")
      .reduce((sum, row) => sum + (row?.cost_cents ?? 0), 0);

    const projectedMonthEndInfraCostCents = [stripe, vercel, convexCost]
      .filter((row) => row?.status === "ok")
      .reduce((sum, row) => sum + (row?.projected_month_end_cents ?? row?.cost_cents ?? 0), 0);

    let paidInvoices: any[] = [];
    try {
      paidInvoices = await ctx.db
        .query("subscription_invoices")
        .withIndex("by_created_at", (q) => q.gte("created_at", range.from).lte("created_at", range.to))
        .collect();
    } catch (error) {
      diagnostics.push(`subscription_revenue_unavailable: ${toDiagnosticMessage(error)}`);
    }

    const paidRevenueInRangeCents = paidInvoices
      .filter((invoice) => invoice.status === "paid")
      .reduce((sum, invoice) => sum + (invoice.amount_paid ?? 0), 0);

    let projectedMonthEndRevenueCents: number | null = null;
    if (range.from === monthStart && range.to === now) {
      const elapsedDays = Math.max(1, Math.ceil((now - monthStart + 1) / DAY_MS));
      projectedMonthEndRevenueCents = Math.round(
        (paidRevenueInRangeCents / elapsedDays) * getDaysInMonth(now)
      );
    }

    return {
      range,
      providers,
      totalInfraCostCents,
      projectedMonthEndInfraCostCents,
      paidRevenueInRangeCents,
      projectedMonthEndRevenueCents,
      projectedNetInRangeCents: paidRevenueInRangeCents - totalInfraCostCents,
      projectedMonthEndNetCents:
        projectedMonthEndRevenueCents === null
          ? null
          : projectedMonthEndRevenueCents - projectedMonthEndInfraCostCents,
      degraded: diagnostics.length > 0,
      diagnostics: diagnostics.slice(0, 5),
    };
  },
});

export const refreshProviderCostSnapshots = action({
  args: {
    from: v.optional(v.number()),
    to: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdminAction(ctx);

    const now = Date.now();
    const monthStart = getMonthStart(now);
    const range = ensureRange(args.from ?? monthStart, args.to ?? now, 31);

    const snapshots: Record<ProviderName, any> = {
      stripe: null,
      vercel: null,
      convex: null,
    };

    // Stripe snapshot via existing Stripe-first action.
    try {
      const stripeSnapshot = await ctx.runAction(apiAny.platformAdmin.getStripeAccountCostSnapshot, {
        from: range.from,
        to: range.to,
      });

      const stripeCostCents = stripeSnapshot?.stripeFeesCents ?? 0;
      const projected =
        range.from === monthStart && range.to === now
          ? projectMonthEndFromCurrentMonth(stripeCostCents, now)
          : stripeCostCents;

      snapshots.stripe = {
        provider: "stripe" as ProviderName,
        status: "ok" as ProviderStatus,
        from: range.from,
        to: range.to,
        currency: stripeSnapshot?.currency ?? "EUR",
        costCents: stripeCostCents,
        projectedMonthEndCents: projected,
        metadata: stripeSnapshot,
      };
    } catch (error) {
      snapshots.stripe = {
        provider: "stripe" as ProviderName,
        status: "error" as ProviderStatus,
        from: range.from,
        to: range.to,
        errorMessage: toProviderErrorMessage(error),
      };
    }

    // Vercel billing snapshot using real billing endpoint.
    try {
      const token = process.env.VERCEL_API_TOKEN?.trim();
      if (!token) {
        snapshots.vercel = {
          provider: "vercel" as ProviderName,
          status: "unavailable" as ProviderStatus,
          from: range.from,
          to: range.to,
          errorMessage: "VERCEL_API_TOKEN is not configured",
        };
      } else {
        const teamId = process.env.VERCEL_TEAM_ID?.trim();
        const query = new URLSearchParams({
          from: new Date(range.from).toISOString(),
          to: new Date(range.to).toISOString(),
        });
        if (teamId) {
          query.set("teamId", teamId);
        }

        const response = await fetch(`https://api.vercel.com/v1/billing/charges?${query.toString()}`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!response.ok) {
          const body = await response.text();
          throw new Error(`Vercel billing API failed (${response.status}): ${body.slice(0, 300)}`);
        }

        const payload = (await response.json()) as any;
        const charges = Array.isArray(payload?.charges) ? payload.charges : [];

        const sumCents = charges.reduce((sum: number, charge: any) => {
          if (typeof charge?.amountInCents === "number") {
            return sum + Math.round(charge.amountInCents);
          }
          if (typeof charge?.amount === "number") {
            return sum + Math.round(charge.amount * 100);
          }
          if (typeof charge?.cost === "number") {
            return sum + Math.round(charge.cost * 100);
          }
          return sum;
        }, 0);

        const projected =
          range.from === monthStart && range.to === now
            ? projectMonthEndFromCurrentMonth(sumCents, now)
            : sumCents;

        snapshots.vercel = {
          provider: "vercel" as ProviderName,
          status: "ok" as ProviderStatus,
          from: range.from,
          to: range.to,
          currency: "USD",
          costCents: sumCents,
          projectedMonthEndCents: projected,
          metadata: payload,
        };
      }
    } catch (error) {
      snapshots.vercel = {
        provider: "vercel" as ProviderName,
        status: "error" as ProviderStatus,
        from: range.from,
        to: range.to,
        errorMessage: toProviderErrorMessage(error),
      };
    }

    snapshots.convex = {
      provider: "convex" as ProviderName,
      status: "unavailable" as ProviderStatus,
      from: range.from,
      to: range.to,
      errorMessage: "Convex billing API connector not available",
    };

    for (const provider of ["stripe", "vercel", "convex"] as const) {
      const snapshot = snapshots[provider];
      await ctx.runMutation(internalAny.platformTechnical.recordProviderCostSnapshotInternal, {
        provider: snapshot.provider,
        status: snapshot.status,
        from: snapshot.from,
        to: snapshot.to,
        currency: snapshot.currency,
        costCents: snapshot.costCents,
        projectedMonthEndCents: snapshot.projectedMonthEndCents,
        metadata: snapshot.metadata,
        errorMessage: snapshot.errorMessage,
      });
    }

    return {
      range,
      snapshots,
    };
  },
});

export const cleanupTelemetryData = mutation({
  args: {
    before: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePlatformAdmin(ctx);

    const retentionDays = getTelemetryRetentionDays();
    const cutoff = args.before ?? Date.now() - retentionDays * DAY_MS;
    return await runCleanup(ctx, cutoff);
  },
});

export const cleanupTelemetryDataInternal = internalMutation({
  args: {
    before: v.optional(v.number()),
    continuation: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const retentionDays = getTelemetryRetentionDays();
    const cutoff = args.before ?? Date.now() - retentionDays * DAY_MS;
    const result = await runCleanup(ctx, cutoff);
    const continuation = (args.continuation ?? 0) + 1;
    if (result.more && continuation < 50) {
      await ctx.scheduler.runAfter(5_000, internal.platformTechnical.cleanupTelemetryDataInternal, {
        before: cutoff,
        continuation,
      });
    }
    return result;
  },
});

const CLEANUP_BATCH = 500;

async function runCleanup(ctx: MutationCtx, cutoff: number) {
  // Bounded batches: a backlog must not exceed one mutation and fail forever.
  const cutoffBucket = minuteBucketStart(cutoff);

  const minuteRows = (await ctx.db
    .query(REQUEST_METRICS_TABLE)
    .withIndex("by_minute_bucket", (q: any) => q.lte("minute_bucket", cutoffBucket))
    .take(CLEANUP_BATCH)) as any[];

  const vitalRows = (await ctx.db
    .query(WEB_VITALS_TABLE)
    .withIndex("by_created_at", (q: any) => q.lte("created_at", cutoff))
    .take(CLEANUP_BATCH)) as any[];

  const clientErrorRows = (await ctx.db
    .query(CLIENT_ERRORS_TABLE)
    .withIndex("by_created_at", (q: any) => q.lte("created_at", cutoff))
    .take(CLEANUP_BATCH)) as any[];

  for (const row of minuteRows) {
    await ctx.db.delete(row._id);
  }
  for (const row of vitalRows) {
    await ctx.db.delete(row._id);
  }
  for (const row of clientErrorRows) {
    await ctx.db.delete(row._id);
  }

  const more = [minuteRows, vitalRows, clientErrorRows].some((rows) => rows.length === CLEANUP_BATCH);
  return {
    more,
    cutoff,
    deleted: {
      platformRequestMinuteMetrics: minuteRows.length,
      platformWebVitalEvents: vitalRows.length,
      platformClientErrorEvents: clientErrorRows.length,
    },
  };
}

export const recordProviderCostSnapshotInternal = internalMutation({
  args: {
    provider: v.union(v.literal("stripe"), v.literal("vercel"), v.literal("convex")),
    status: v.union(v.literal("ok"), v.literal("error"), v.literal("unavailable")),
    from: v.number(),
    to: v.number(),
    currency: v.optional(v.string()),
    costCents: v.optional(v.number()),
    projectedMonthEndCents: v.optional(v.number()),
    metadata: v.optional(v.any()),
    errorMessage: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    await ctx.db.insert(PROVIDER_COSTS_TABLE, {
      provider: args.provider,
      status: args.status,
      from: args.from,
      to: args.to,
      currency: args.currency,
      cost_cents: args.costCents,
      projected_month_end_cents: args.projectedMonthEndCents,
      metadata: args.metadata,
      error_message: args.errorMessage,
      created_at: now,
      updated_at: now,
    });
  },
});

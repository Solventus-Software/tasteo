#!/usr/bin/env node

import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import dotenv from "dotenv";
import { ConvexHttpClient } from "convex/browser";
import {
  DEFAULT_CONFIG,
  applyCliOverrides,
  assertConfig,
  buildPosClient,
  maskToken,
  mergeDeep,
  normalizeError,
  parseArgs,
  percentile,
  preflight,
  printHelp,
  readConfig,
  renderMarkdownReport,
  round,
  timestampSlug,
} from "./lib/workload-common.mjs";
import { runGuestLauncher, runPosWorker } from "./lib/workload-flows.mjs";

dotenv.config({ path: ".env.local" });
dotenv.config();

class Metrics {
  constructor() {
    this.startedAt = Date.now();
    this.operations = new Map();
    this.errorCounts = new Map();
    this.flowCounts = {
      orderingSuccess: 0,
      orderingFail: 0,
      menuOnlySuccess: 0,
      menuOnlyFail: 0,
      staffCreatedSuccess: 0,
      staffCreatedFail: 0,
      droppedFlows: 0,
    };
    this.lifecycleCounts = {
      attempted: 0,
      completed: 0,
      failed: 0,
      skippedByMix: 0,
      skippedNoStaffAuth: 0,
    };
    this.mediaCounts = {
      requested: 0,
      cacheHits: 0,
      networkFetches: 0,
      networkFailures: 0,
      approxTransferredBytes: 0,
    };
    this.cacheSimCounts = {
      restaurantHits: 0,
      menuHits: 0,
      structuredMenuHits: 0,
    };
    this.maxConcurrentGuestFlows = 0;
    this.posWorkersStarted = 0;
    this.posWorkersCompleted = 0;
  }

  updateMaxConcurrentGuestFlows(current) {
    if (current > this.maxConcurrentGuestFlows) {
      this.maxConcurrentGuestFlows = current;
    }
  }

  recordOperation(name, durationMs, ok, errorMessage) {
    if (!this.operations.has(name)) {
      this.operations.set(name, {
        count: 0,
        ok: 0,
        fail: 0,
        durations: [],
      });
    }

    const op = this.operations.get(name);
    op.count += 1;
    if (ok) {
      op.ok += 1;
    } else {
      op.fail += 1;
      const errorKey = `${name} :: ${errorMessage}`;
      this.errorCounts.set(errorKey, (this.errorCounts.get(errorKey) || 0) + 1);
    }
    op.durations.push(durationMs);
  }

  markFlow(type, ok) {
    if (type === "ordering") {
      if (ok) this.flowCounts.orderingSuccess += 1;
      else this.flowCounts.orderingFail += 1;
      return;
    }

    if (type === "menu") {
      if (ok) this.flowCounts.menuOnlySuccess += 1;
      else this.flowCounts.menuOnlyFail += 1;
      return;
    }

    if (type === "staff") {
      if (ok) this.flowCounts.staffCreatedSuccess += 1;
      else this.flowCounts.staffCreatedFail += 1;
    }
  }

  markDroppedFlow() {
    this.flowCounts.droppedFlows += 1;
  }

  markLifecycle(event) {
    if (this.lifecycleCounts[event] !== undefined) {
      this.lifecycleCounts[event] += 1;
    }
  }

  markMedia(event, payload = 0) {
    if (event === "requested") {
      this.mediaCounts.requested += 1;
      return;
    }
    if (event === "cacheHit") {
      this.mediaCounts.cacheHits += 1;
      return;
    }
    if (event === "networkFetch") {
      this.mediaCounts.networkFetches += 1;
      return;
    }
    if (event === "networkFailure") {
      this.mediaCounts.networkFailures += 1;
      return;
    }
    if (event === "bytes") {
      this.mediaCounts.approxTransferredBytes += Math.max(0, Number(payload) || 0);
    }
  }

  markCacheHit(type) {
    if (type === "restaurant") this.cacheSimCounts.restaurantHits += 1;
    if (type === "menu") this.cacheSimCounts.menuHits += 1;
    if (type === "structuredMenus") this.cacheSimCounts.structuredMenuHits += 1;
  }

  topErrors(limit = 12) {
    return [...this.errorCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([key, count]) => {
        const separator = key.indexOf(" :: ");
        return {
          operation: separator >= 0 ? key.slice(0, separator) : "unknown",
          error: separator >= 0 ? key.slice(separator + 4) : key,
          count,
        };
      });
  }

  buildSummary(durationSeconds) {
    const operations = [];
    let totalRequests = 0;
    let totalFailures = 0;

    for (const [name, value] of this.operations.entries()) {
      const sortedDurations = [...value.durations].sort((a, b) => a - b);
      totalRequests += value.count;
      totalFailures += value.fail;

      const avg =
        sortedDurations.length === 0
          ? 0
          : sortedDurations.reduce((acc, current) => acc + current, 0) /
            sortedDurations.length;

      operations.push({
        operation: name,
        count: value.count,
        ok: value.ok,
        fail: value.fail,
        errorRate: value.count === 0 ? 0 : value.fail / value.count,
        avgMs: round(avg, 2),
        p50Ms: round(percentile(sortedDurations, 0.5), 2),
        p95Ms: round(percentile(sortedDurations, 0.95), 2),
        p99Ms: round(percentile(sortedDurations, 0.99), 2),
        minMs: round(sortedDurations[0] || 0, 2),
        maxMs: round(sortedDurations[sortedDurations.length - 1] || 0, 2),
        throughputPerSec: durationSeconds === 0 ? 0 : round(value.count / durationSeconds, 4),
      });
    }

    operations.sort((a, b) => b.count - a.count);

    return {
      totalRequests,
      totalFailures,
      overallErrorRate: totalRequests === 0 ? 0 : totalFailures / totalRequests,
      operations,
    };
  }
}

async function main() {
  const cliArgs = parseArgs(process.argv.slice(2));
  if (cliArgs.help) {
    printHelp();
    return;
  }

  const scenarioFile = cliArgs.configPath;
  const scenario = await readConfig(scenarioFile);
  let config = mergeDeep(DEFAULT_CONFIG, scenario);
  config = applyCliOverrides(config, cliArgs);
  assertConfig(config);

  const convexUrl = process.env[config.convexUrlEnv];
  if (!convexUrl) {
    throw new Error(`Missing ${config.convexUrlEnv} environment variable.`);
  }

  const metrics = new Metrics();
  const publicClient = new ConvexHttpClient(convexUrl, { logger: false });

  const preflightResult = await preflight(publicClient, config, metrics);
  const preflightData = preflightResult.summary;
  const warmCache = preflightResult.warmCache;

  const {
    client: posClient,
    authMode,
    authType,
    supportsMutations,
  } = buildPosClient(config, convexUrl);
  const posEnabled = config.pos.enabled && posClient !== null;
  const posMutationClient =
    config.lifecycle.enabled &&
    posClient !== null &&
    (supportsMutations || config.lifecycle.allowWithAdminAuth)
      ? posClient
      : null;

  if (config.pos.enabled && !posEnabled) {
    console.warn(
      `[stress] POS load disabled automatically. Missing ${config.pos.staffJwtEnv} or ${config.pos.adminKeyEnv}.`,
    );
  }

  if (config.lifecycle.enabled && !posMutationClient) {
    console.warn(
      "[stress] lifecycle enabled but no staff-capable auth. Set STRESS_STAFF_JWT or disable lifecycle.",
    );
  }

  if (config.flowMix.staffCreatedShare > 0 && !posMutationClient) {
    console.warn(
      "[stress] staffCreatedShare > 0 but no staff-capable auth. Staff share will be redirected to menu/ordering flows.",
    );
  }

  console.log("[stress] starting run", {
    restaurantSlug: config.restaurantSlug,
    durationSeconds: config.durationSeconds,
    guestArrivalRatePerSecond: config.guestArrivalRatePerSecond,
    maxConcurrentGuestFlows: config.maxConcurrentGuestFlows,
    qrTokenCount: config.qrTokens.length,
    posEnabled,
    posAuthMode: authMode,
    posAuthType: authType,
    lifecycleEnabled: config.lifecycle.enabled,
    lifecycleMutationClientReady: posMutationClient !== null,
  });

  const startedAt = Date.now();
  const runUntilMs = startedAt + config.durationSeconds * 1000;

  const context = {
    config,
    publicClient,
    posClient,
    posMutationClient,
    preflightData,
    warmCache,
    metrics,
    runUntilMs,
  };

  const runnerPromises = [runGuestLauncher(context)];

  if (posEnabled) {
    for (let i = 0; i < config.pos.clients; i += 1) {
      runnerPromises.push(runPosWorker(context, i + 1));
    }
  }

  await Promise.all(runnerPromises);

  const finishedAt = Date.now();
  const durationSeconds = (finishedAt - startedAt) / 1000;

  const summary = metrics.buildSummary(durationSeconds);
  const reportConfig = {
    ...config,
    qrTokens: config.qrTokens.map(maskToken),
  };

  const report = {
    startedAt: new Date(startedAt).toISOString(),
    finishedAt: new Date(finishedAt).toISOString(),
    durationSeconds: round(durationSeconds, 2),
    scenarioFile,
    config: reportConfig,
    preflight: preflightData,
    flowCounts: metrics.flowCounts,
    lifecycleCounts: metrics.lifecycleCounts,
    mediaCounts: metrics.mediaCounts,
    cacheSimCounts: metrics.cacheSimCounts,
    maxConcurrentGuestFlows: metrics.maxConcurrentGuestFlows,
    posWorkersStarted: metrics.posWorkersStarted,
    posWorkersCompleted: metrics.posWorkersCompleted,
    summary,
    topErrors: metrics.topErrors(),
  };

  const outputDir = config.report.outputDir;
  await fs.mkdir(outputDir, { recursive: true });

  const stamp = timestampSlug();
  const jsonPath = path.join(outputDir, `stress-report-${stamp}.json`);
  await fs.writeFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  let markdownPath = null;
  if (config.report.includeMarkdown) {
    markdownPath = path.join(outputDir, `stress-report-${stamp}.md`);
    await fs.writeFile(markdownPath, renderMarkdownReport(report), "utf8");
  }

  console.log(`[stress] completed: ${jsonPath}`);
  if (markdownPath) {
    console.log(`[stress] summary:   ${markdownPath}`);
  }

  console.log("[stress] key metrics", {
    totalRequests: summary.totalRequests,
    totalFailures: summary.totalFailures,
    overallErrorRatePct: round(summary.overallErrorRate * 100, 2),
    orderingFlows: {
      success: metrics.flowCounts.orderingSuccess,
      fail: metrics.flowCounts.orderingFail,
    },
    menuFlows: {
      success: metrics.flowCounts.menuOnlySuccess,
      fail: metrics.flowCounts.menuOnlyFail,
    },
    staffFlows: {
      success: metrics.flowCounts.staffCreatedSuccess,
      fail: metrics.flowCounts.staffCreatedFail,
    },
    lifecycle: metrics.lifecycleCounts,
    media: {
      requested: metrics.mediaCounts.requested,
      cacheHits: metrics.mediaCounts.cacheHits,
      networkFetches: metrics.mediaCounts.networkFetches,
      networkFailures: metrics.mediaCounts.networkFailures,
      approxTransferredMb: round(
        metrics.mediaCounts.approxTransferredBytes / (1024 * 1024),
        2,
      ),
    },
    cacheSimulation: metrics.cacheSimCounts,
  });
}

main().catch((error) => {
  console.error("[stress] failed", normalizeError(error));
  process.exitCode = 1;
});

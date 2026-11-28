import fs from "node:fs/promises";
import process from "node:process";
import { ConvexHttpClient } from "convex/browser";

export const DEFAULT_CONFIG = {
  convexUrlEnv: "NEXT_PUBLIC_CONVEX_URL",
  restaurantSlug: "",
  languageCode: "es",
  durationSeconds: 900,
  guestArrivalRatePerSecond: 1.5,
  maxConcurrentGuestFlows: 250,
  qrTokens: [],
  flowMix: {
    orderingShare: 0.75,
    menuOnlyShare: 0.25,
    staffCreatedShare: 0,
    cardPaymentShare: 0.7,
    itemOptionsLookupShare: 0.45,
    optionalOptionSelectionShare: 0.35,
  },
  orderProfile: {
    ordersPerGuestMin: 3,
    ordersPerGuestMax: 9,
    itemsPerOrderMin: 1,
    itemsPerOrderMax: 3,
    quantityPerItemMin: 1,
    quantityPerItemMax: 2,
    tipAmountRangeCents: [0, 300],
  },
  thinkTimeMs: {
    betweenOrders: [12000, 45000],
    betweenScreenActions: [400, 2200],
  },
  pos: {
    enabled: true,
    clients: 5,
    pollEveryMs: 2500,
    fullOrdersEveryIterations: 8,
    ordersLightweightLimit: 100,
    ordersFullLimit: 50,
    staffJwtEnv: "STRESS_STAFF_JWT",
    adminKeyEnv: "CONVEX_DEPLOY_KEY",
  },
  lifecycle: {
    enabled: true,
    runForOrderShare: 0.9,
    paymentTiming: "after_completion",
    stepDelayMs: [1000, 7000],
    failFlowOnError: true,
    allowWithAdminAuth: false,
  },
  cacheSimulation: {
    enabled: false,
    restaurantHitRate: 0.8,
    menuHitRate: 0.75,
    structuredMenusHitRate: 0.75,
    hitLatencyMs: [5, 40],
  },
  media: {
    imageLoad: {
      enabled: true,
      requestsPerFlowMin: 2,
      requestsPerFlowMax: 8,
      browserCacheHitRate: 0.75,
      fetchMethod: "GET",
      timeoutMs: 5000,
      fetchSampleRate: 1,
    },
  },
  report: {
    outputDir: "reports/stress",
    includeMarkdown: true,
  },
};

export function printHelp() {
  console.log(`Usage: node scripts/stress/run-convex-workload.mjs [options]

Options:
  --config <path>          Scenario JSON file
  --duration <seconds>     Override duration
  --arrival <rate>         Override guest arrivals per second
  --slug <restaurantSlug>  Override restaurant slug
  --output-dir <path>      Report directory
  --no-pos                 Disable POS worker load
  --no-lifecycle           Disable order lifecycle transitions
  --no-images              Disable image load simulation
  --help                   Show help

Environment:
  NEXT_PUBLIC_CONVEX_URL   Convex deployment URL (default)
  STRESS_STAFF_JWT         Optional Clerk JWT for POS staff queries
  CONVEX_DEPLOY_KEY        Optional admin key fallback for POS queries
`);
}

export function parseArgs(argv) {
  const args = {
    configPath: "scripts/stress/scenarios/launch-1500.json",
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    const next = argv[i + 1];

    if (token === "--help") {
      args.help = true;
      continue;
    }
    if (token === "--no-pos") {
      args.noPos = true;
      continue;
    }
    if (token === "--no-lifecycle") {
      args.noLifecycle = true;
      continue;
    }
    if (token === "--no-images") {
      args.noImages = true;
      continue;
    }
    if (token === "--config" && next) {
      args.configPath = next;
      i += 1;
      continue;
    }
    if (token === "--duration" && next) {
      args.durationSeconds = Number(next);
      i += 1;
      continue;
    }
    if (token === "--arrival" && next) {
      args.guestArrivalRatePerSecond = Number(next);
      i += 1;
      continue;
    }
    if (token === "--slug" && next) {
      args.restaurantSlug = next;
      i += 1;
      continue;
    }
    if (token === "--output-dir" && next) {
      args.outputDir = next;
      i += 1;
      continue;
    }
  }

  return args;
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function mergeDeep(base, override) {
  if (!isObject(base) || !isObject(override)) {
    return override;
  }

  const merged = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) {
      continue;
    }

    if (Array.isArray(value)) {
      merged[key] = [...value];
      continue;
    }

    if (isObject(value) && isObject(merged[key])) {
      merged[key] = mergeDeep(merged[key], value);
      continue;
    }

    merged[key] = value;
  }

  return merged;
}

export function sanitizeTokens(tokens) {
  return (tokens || [])
    .map((token) => String(token || "").trim())
    .filter((token) => token.length > 0 && !token.startsWith("REPLACE_WITH_"));
}

export function maskToken(token) {
  if (!token || token.length < 8) return "***";
  return `${token.slice(0, 4)}...${token.slice(-4)}`;
}

export function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function randomBetween(min, max) {
  return Math.random() * (max - min) + min;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function sampleUnique(items, count) {
  if (count <= 0) return [];
  if (count >= items.length) return [...items];

  const clone = [...items];
  for (let i = clone.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [clone[i], clone[j]] = [clone[j], clone[i]];
  }
  return clone.slice(0, count);
}

export function percentile(sortedValues, p) {
  if (sortedValues.length === 0) return 0;
  const idx = Math.ceil(p * sortedValues.length) - 1;
  return sortedValues[Math.max(0, Math.min(idx, sortedValues.length - 1))];
}

export function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function timestampSlug() {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\..+$/, "Z");
}

export function round(value, digits = 2) {
  const power = 10 ** digits;
  return Math.round(value * power) / power;
}

export function flattenMenuItems(menuCategories) {
  const list = [];
  for (const category of menuCategories || []) {
    for (const item of category.items || []) {
      list.push({
        id: String(item.id),
        name: item.name,
        price: Number(item.price || 0),
        imageUrl:
          typeof item.image_url === "string" && item.image_url.trim().length > 0
            ? item.image_url
            : null,
      });
    }
  }
  return list;
}

export function normalizeError(error) {
  if (!error) return "unknown error";

  if (typeof error === "string") return error;

  if (error?.data?.code && error?.data?.message) {
    return `${error.data.code}: ${error.data.message}`;
  }

  if (error?.message) return String(error.message);

  try {
    return JSON.stringify(error);
  } catch {
    return "unknown error";
  }
}

export async function withTiming(metrics, operationName, fn) {
  const startedAt = performance.now();
  try {
    const result = await fn();
    metrics.recordOperation(operationName, performance.now() - startedAt, true);
    return result;
  } catch (error) {
    metrics.recordOperation(
      operationName,
      performance.now() - startedAt,
      false,
      normalizeError(error),
    );
    throw error;
  }
}

export async function readConfig(configPath) {
  const raw = await fs.readFile(configPath, "utf8");
  return JSON.parse(raw);
}

export function applyCliOverrides(config, cliArgs) {
  const nextConfig = { ...config };

  if (Number.isFinite(cliArgs.durationSeconds) && cliArgs.durationSeconds > 0) {
    nextConfig.durationSeconds = cliArgs.durationSeconds;
  }
  if (
    Number.isFinite(cliArgs.guestArrivalRatePerSecond) &&
    cliArgs.guestArrivalRatePerSecond > 0
  ) {
    nextConfig.guestArrivalRatePerSecond = cliArgs.guestArrivalRatePerSecond;
  }
  if (cliArgs.restaurantSlug) {
    nextConfig.restaurantSlug = cliArgs.restaurantSlug;
  }
  if (cliArgs.outputDir) {
    nextConfig.report = {
      ...nextConfig.report,
      outputDir: cliArgs.outputDir,
    };
  }
  if (cliArgs.noPos) {
    nextConfig.pos = {
      ...nextConfig.pos,
      enabled: false,
    };
  }
  if (cliArgs.noLifecycle) {
    nextConfig.lifecycle = {
      ...nextConfig.lifecycle,
      enabled: false,
    };
  }
  if (cliArgs.noImages) {
    nextConfig.media = {
      ...nextConfig.media,
      imageLoad: {
        ...nextConfig.media?.imageLoad,
        enabled: false,
      },
    };
  }

  if (nextConfig.qrTokens.length === 0 && process.env.STRESS_QR_TOKENS) {
    nextConfig.qrTokens = process.env.STRESS_QR_TOKENS.split(",");
  }

  nextConfig.qrTokens = sanitizeTokens(nextConfig.qrTokens);
  return nextConfig;
}

export function assertConfig(config) {
  if (!config.restaurantSlug || config.restaurantSlug.trim().length === 0) {
    throw new Error("restaurantSlug is required in scenario config.");
  }

  if (config.durationSeconds <= 0) {
    throw new Error("durationSeconds must be greater than 0.");
  }

  if (config.guestArrivalRatePerSecond <= 0) {
    throw new Error("guestArrivalRatePerSecond must be greater than 0.");
  }

  if (config.flowMix.orderingShare > 0 && config.qrTokens.length === 0) {
    throw new Error(
      "orderingShare > 0 requires at least one valid qrToken. Use discover-restaurant-fixture script first.",
    );
  }

  if (
    config.lifecycle.stepDelayMs?.length !== 2 ||
    config.lifecycle.stepDelayMs[0] < 0 ||
    config.lifecycle.stepDelayMs[1] < config.lifecycle.stepDelayMs[0]
  ) {
    throw new Error("lifecycle.stepDelayMs must be [minMs, maxMs] with max >= min.");
  }

  if (
    config.media?.imageLoad?.enabled &&
    (config.media.imageLoad.requestsPerFlowMax < config.media.imageLoad.requestsPerFlowMin ||
      config.media.imageLoad.requestsPerFlowMin < 0)
  ) {
    throw new Error(
      "media.imageLoad requests range is invalid. Use requestsPerFlowMin <= requestsPerFlowMax.",
    );
  }
}

export function buildPosClient(config, convexUrl) {
  const client = new ConvexHttpClient(convexUrl, { logger: false });

  const staffJwt = process.env[config.pos.staffJwtEnv] || "";
  const adminKey = process.env[config.pos.adminKeyEnv] || "";

  if (staffJwt) {
    client.setAuth(staffJwt);
    return {
      client,
      authMode: `jwt:${config.pos.staffJwtEnv}`,
      authType: "staffJwt",
      supportsMutations: true,
    };
  }

  if (adminKey) {
    // Staging-only fallback for backend load tests when staff JWT is unavailable.
    client.setAdminAuth(adminKey);
    return {
      client,
      authMode: `admin:${config.pos.adminKeyEnv}`,
      authType: "adminKey",
      supportsMutations: false,
    };
  }

  return { client: null, authMode: "none", authType: "none", supportsMutations: false };
}

export async function preflight(client, config, metrics) {
  const restaurant = await withTiming(metrics, "public.getRestaurant", () =>
    client.query("public:getRestaurant", {
      slug: config.restaurantSlug,
      languageCode: config.languageCode,
    }),
  );

  const menu = await withTiming(metrics, "public.getMenu", () =>
    client.query("public:getMenu", {
      restaurantSlug: config.restaurantSlug,
      languageCode: config.languageCode,
    }),
  );

  const structuredMenus = await withTiming(metrics, "public.getStructuredMenus", () =>
    client.query("public:getStructuredMenus", {
      restaurantSlug: config.restaurantSlug,
      languageCode: config.languageCode,
    }),
  );

  const menuItems = flattenMenuItems(menu);
  if (menuItems.length === 0) {
    throw new Error("No available menu items found in preflight.");
  }

  return {
    summary: {
      restaurantId: String(restaurant.id),
      restaurantName: restaurant.name,
      menuCategoryCount: menu.length,
      menuItemCount: menuItems.length,
      structuredMenuCount: structuredMenus.length,
    },
    warmCache: {
      restaurant,
      menu,
      structuredMenus,
      menuItems,
    },
  };
}

export function renderMarkdownReport(report) {
  const lines = [];
  lines.push(`# Stress Report`);
  lines.push("");
  lines.push(`- Run started: ${report.startedAt}`);
  lines.push(`- Run finished: ${report.finishedAt}`);
  lines.push(`- Scenario file: ${report.scenarioFile}`);
  lines.push(`- Restaurant: ${report.preflight.restaurantName} (${report.config.restaurantSlug})`);
  lines.push(`- Duration (s): ${report.durationSeconds}`);
  lines.push(`- Total requests: ${report.summary.totalRequests}`);
  lines.push(`- Total failures: ${report.summary.totalFailures}`);
  lines.push(`- Overall error rate: ${(report.summary.overallErrorRate * 100).toFixed(2)}%`);
  lines.push("");

  lines.push(`## Flow Outcomes`);
  lines.push("");
  lines.push(`- Ordering success: ${report.flowCounts.orderingSuccess}`);
  lines.push(`- Ordering fail: ${report.flowCounts.orderingFail}`);
  lines.push(`- Menu-only success: ${report.flowCounts.menuOnlySuccess}`);
  lines.push(`- Menu-only fail: ${report.flowCounts.menuOnlyFail}`);
  lines.push(`- Staff-created success: ${report.flowCounts.staffCreatedSuccess}`);
  lines.push(`- Staff-created fail: ${report.flowCounts.staffCreatedFail}`);
  lines.push(`- Dropped flows (concurrency cap): ${report.flowCounts.droppedFlows}`);
  lines.push(`- Peak concurrent guest flows: ${report.maxConcurrentGuestFlows}`);
  lines.push(`- POS workers started/completed: ${report.posWorkersStarted}/${report.posWorkersCompleted}`);
  lines.push("");

  lines.push(`## Lifecycle Coverage`);
  lines.push("");
  lines.push(`- Attempted lifecycle runs: ${report.lifecycleCounts.attempted}`);
  lines.push(`- Completed lifecycle runs: ${report.lifecycleCounts.completed}`);
  lines.push(`- Failed lifecycle runs: ${report.lifecycleCounts.failed}`);
  lines.push(`- Skipped by runForOrderShare: ${report.lifecycleCounts.skippedByMix}`);
  lines.push(`- Skipped due to missing staff auth: ${report.lifecycleCounts.skippedNoStaffAuth}`);
  lines.push("");

  lines.push(`## Cache + Media`);
  lines.push("");
  lines.push(`- Simulated cache hits (restaurant): ${report.cacheSimCounts.restaurantHits}`);
  lines.push(`- Simulated cache hits (menu): ${report.cacheSimCounts.menuHits}`);
  lines.push(
    `- Simulated cache hits (structured menus): ${report.cacheSimCounts.structuredMenuHits}`,
  );
  lines.push(`- Image requests sampled: ${report.mediaCounts.requested}`);
  lines.push(`- Image browser cache hits: ${report.mediaCounts.cacheHits}`);
  lines.push(`- Image network fetches: ${report.mediaCounts.networkFetches}`);
  lines.push(`- Image network failures: ${report.mediaCounts.networkFailures}`);
  lines.push(
    `- Approx media bytes transferred: ${Math.round(report.mediaCounts.approxTransferredBytes).toLocaleString()}`,
  );
  lines.push("");

  lines.push(`## Operations`);
  lines.push("");
  lines.push(`| Operation | Count | Fail | p95 ms | p99 ms | Avg ms | Req/s |`);
  lines.push(`|---|---:|---:|---:|---:|---:|---:|`);
  for (const op of report.summary.operations) {
    lines.push(
      `| ${op.operation} | ${op.count} | ${op.fail} | ${op.p95Ms} | ${op.p99Ms} | ${op.avgMs} | ${op.throughputPerSec} |`,
    );
  }

  if (report.topErrors.length > 0) {
    lines.push("");
    lines.push(`## Top Errors`);
    lines.push("");
    for (const error of report.topErrors) {
      lines.push(`- ${error.operation}: ${error.error} (${error.count})`);
    }
  }

  return `${lines.join("\n")}\n`;
}

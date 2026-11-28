#!/usr/bin/env node

import fs from "node:fs/promises";
import process from "node:process";

const DEFAULT_MODEL = {
  workload: {
    restaurants: 1,
    customersPerRestaurantPerDay: 1500,
    daysPerMonth: 30,
    ordersPerCustomer: {
      min: 3,
      avg: 6,
      max: 9,
    },
    paymentsPerCustomer: 1,
    cardPaymentShare: 0.7,
    avgTicketEur: 38,
    staffMruPerRestaurant: 30,
  },
  trafficModel: {
    convexCallsPerCustomerBase: 7,
    convexCacheableCallsPerCustomer: 4,
    convexCacheHitRate: 0.6,
    convexCallsPerOrder: 2.7,
    convexPosRecomputeCallsPerOrderAcrossAllPos: 10,
    convexAvgDbBandwidthKbPerCall: 3,
    convexStorageGbPerRestaurant: 3,

    nextApiCallsPerCardPayment: 1.1,
    nextSsrRequestsPerCustomer: 1.2,
    nextSsrCacheHitRate: 0.65,
    nextCacheableTransferMbPerCustomer: 6,
    nextDynamicTransferMbPerCustomer: 2,
    browserAssetCacheHitRate: 0.65,
    transferServedByVercelShare: 0.35,
    nextAvgFunctionCpuSeconds: 0.08,
    nextAvgFunctionMemoryGb: 0.256,

    posthogEventsPerCustomer: 45,
    posthogReplayCaptureRate: 0.35,

    sentryErrorsPerCustomer: 0.02,
    resendEmailsPerCustomer: 0.01,
    resendFixedEmailsPerMonth: 300,
  },
  pricing: {
    convex: {
      planBaseUsd: 25,
      includedFunctionCalls: 25000000,
      functionCallsPerMillionUsd: 2,
      includedDbBandwidthGb: 50,
      dbBandwidthPerGbUsd: 0.2,
      includedDbStorageGb: 50,
      dbStoragePerGbMonthUsd: 0.2,
      euSurchargeMultiplier: 1.3,
      applyEuSurcharge: false,
    },
    vercel: {
      planBaseUsd: 20,
      includedFunctionInvocations: 1000000,
      functionInvocationsPerMillionUsd: 0.6,
      includedActiveCpuHours: 4,
      activeCpuPerHourUsd: 0.128,
      includedProvisionedMemoryGbHours: 360,
      provisionedMemoryPerGbHourUsd: 0.0106,
      includedFastDataTransferGb: 1024,
      fastDataTransferPerGbUsd: 0.15,
    },
    clerk: {
      planBaseUsd: 20,
      includedMru: 50000,
      mruOveragePerUserUsd: 0.02,
    },
    posthog: {
      includedEvents: 1000000,
      eventUnitPriceUsd: 0.00005,
      includedRecordings: 5000,
      recordingUnitPriceUsd: 0.005,
    },
    sentry: {
      planBaseUsd: 29,
      includedErrors: 50000,
      errorOveragePerThousandUsd: 0,
    },
    resend: {
      useProPlan: true,
      planBaseUsd: 20,
      freeMonthlyQuota: 3000,
      proMonthlyQuota: 50000,
      overagePerThousandUsd: 0.9,
    },
    stripe: {
      usDomesticRatePct: 0.029,
      usDomesticFixedUsd: 0.3,
      eeaStandardRatePct: 0.015,
      eeaStandardFixedEur: 0.25,
    },
  },
};

function parseArgs(argv) {
  const args = {
    configPath: "scripts/stress/scenarios/cost-model.json",
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    const next = argv[i + 1];

    if (token === "--config" && next) {
      args.configPath = next;
      i += 1;
      continue;
    }
    if (token === "--help") {
      args.help = true;
    }
  }

  return args;
}

function printHelp() {
  console.log(`Usage: node scripts/stress/estimate-costs.mjs [--config path]

Estimates monthly platform cost ranges (low/base/high) for your launch workload.
The model is transparent and fully configurable in JSON.
`);
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function mergeDeep(base, override) {
  if (!isObject(base) || !isObject(override)) return override;
  const merged = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue;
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

function round(value, digits = 2) {
  const power = 10 ** digits;
  return Math.round(value * power) / power;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function money(value) {
  return `$${round(value, 2).toFixed(2)}`;
}

function monthlyCustomers(model) {
  return (
    model.workload.restaurants *
    model.workload.customersPerRestaurantPerDay *
    model.workload.daysPerMonth
  );
}

function monthlyOrders(model, ordersPerCustomer) {
  return monthlyCustomers(model) * ordersPerCustomer;
}

function monthlyCardPayments(model) {
  return (
    monthlyCustomers(model) *
    model.workload.paymentsPerCustomer *
    model.workload.cardPaymentShare
  );
}

function estimateVolumes(model, ordersPerCustomer) {
  const customers = monthlyCustomers(model);
  const orders = monthlyOrders(model, ordersPerCustomer);
  const cardPayments = monthlyCardPayments(model);

  const rawConvexCustomerCalls =
    customers * model.trafficModel.convexCallsPerCustomerBase;
  const convexCacheableCalls =
    customers *
    Math.min(
      model.trafficModel.convexCallsPerCustomerBase,
      Math.max(0, model.trafficModel.convexCacheableCallsPerCustomer ?? 0),
    );
  const convexCallsSavedByCache =
    convexCacheableCalls *
    clamp(Number(model.trafficModel.convexCacheHitRate ?? 0), 0, 1);

  const convexCalls =
    rawConvexCustomerCalls -
    convexCallsSavedByCache +
    orders *
      (model.trafficModel.convexCallsPerOrder +
        model.trafficModel.convexPosRecomputeCallsPerOrderAcrossAllPos);

  const convexDbBandwidthGb =
    (convexCalls * model.trafficModel.convexAvgDbBandwidthKbPerCall) / (1024 * 1024);

  const convexStorageGb =
    model.workload.restaurants * model.trafficModel.convexStorageGbPerRestaurant;

  const rawSsrRequests = customers * model.trafficModel.nextSsrRequestsPerCustomer;
  const ssrInvocationsSavedByCache =
    rawSsrRequests *
    clamp(Number(model.trafficModel.nextSsrCacheHitRate ?? 0), 0, 1);
  const vercelFunctionInvocations =
    cardPayments * model.trafficModel.nextApiCallsPerCardPayment +
    (rawSsrRequests - ssrInvocationsSavedByCache);

  const vercelActiveCpuHours =
    (vercelFunctionInvocations * model.trafficModel.nextAvgFunctionCpuSeconds) / 3600;

  const vercelMemoryGbHours =
    (vercelFunctionInvocations *
      model.trafficModel.nextAvgFunctionCpuSeconds *
      model.trafficModel.nextAvgFunctionMemoryGb) /
    3600;

  const cacheableTransferMb =
    customers * Number(model.trafficModel.nextCacheableTransferMbPerCustomer ?? 0);
  const dynamicTransferMb =
    customers * Number(model.trafficModel.nextDynamicTransferMbPerCustomer ?? 0);
  const browserTransferSavedMb =
    cacheableTransferMb *
    clamp(Number(model.trafficModel.browserAssetCacheHitRate ?? 0), 0, 1);
  const transferServedByVercelShare = clamp(
    Number(model.trafficModel.transferServedByVercelShare ?? 1),
    0,
    1,
  );
  const transferToUsersMb =
    dynamicTransferMb + (cacheableTransferMb - browserTransferSavedMb);
  const vercelFastDataTransferGb =
    (transferToUsersMb * transferServedByVercelShare) / 1024;

  const posthogEvents = customers * model.trafficModel.posthogEventsPerCustomer;
  const posthogRecordings =
    customers * model.trafficModel.posthogReplayCaptureRate;

  const sentryErrors = customers * model.trafficModel.sentryErrorsPerCustomer;

  const resendEmails =
    customers * model.trafficModel.resendEmailsPerCustomer +
    model.trafficModel.resendFixedEmailsPerMonth;

  const clerkMru = model.workload.restaurants * model.workload.staffMruPerRestaurant;

  const gmvEur = customers * model.workload.avgTicketEur;

  return {
    customers,
    orders,
    cardPayments,
    rawConvexCustomerCalls,
    convexCallsSavedByCache,
    convexCalls,
    convexDbBandwidthGb,
    convexStorageGb,
    rawSsrRequests,
    ssrInvocationsSavedByCache,
    vercelFunctionInvocations,
    vercelActiveCpuHours,
    vercelMemoryGbHours,
    transferToUsersMb,
    browserTransferSavedMb,
    transferServedByVercelShare,
    vercelFastDataTransferGb,
    posthogEvents,
    posthogRecordings,
    sentryErrors,
    resendEmails,
    clerkMru,
    gmvEur,
  };
}

function convexCost(pricing, volumes) {
  const functionOverage = Math.max(0, volumes.convexCalls - pricing.includedFunctionCalls);
  const functionCost = (functionOverage / 1000000) * pricing.functionCallsPerMillionUsd;

  const dbBandwidthOverage = Math.max(0, volumes.convexDbBandwidthGb - pricing.includedDbBandwidthGb);
  const dbBandwidthCost = dbBandwidthOverage * pricing.dbBandwidthPerGbUsd;

  const dbStorageOverage = Math.max(0, volumes.convexStorageGb - pricing.includedDbStorageGb);
  const dbStorageCost = dbStorageOverage * pricing.dbStoragePerGbMonthUsd;

  let subtotal = pricing.planBaseUsd + functionCost + dbBandwidthCost + dbStorageCost;
  if (pricing.applyEuSurcharge) {
    subtotal *= pricing.euSurchargeMultiplier;
  }

  return {
    subtotal,
    details: {
      planBaseUsd: pricing.planBaseUsd,
      includedFunctionCalls: pricing.includedFunctionCalls,
      functionOverageCalls: functionOverage,
      functionCost,
      includedDbBandwidthGb: pricing.includedDbBandwidthGb,
      dbBandwidthOverageGb: dbBandwidthOverage,
      dbBandwidthCost,
      includedDbStorageGb: pricing.includedDbStorageGb,
      dbStorageOverageGb: dbStorageOverage,
      dbStorageCost,
      euMultiplierApplied: pricing.applyEuSurcharge,
    },
  };
}

function vercelCost(pricing, volumes) {
  const invocationOverage = Math.max(
    0,
    volumes.vercelFunctionInvocations - pricing.includedFunctionInvocations,
  );
  const invocationCost =
    (invocationOverage / 1000000) * pricing.functionInvocationsPerMillionUsd;

  const activeCpuOverage = Math.max(0, volumes.vercelActiveCpuHours - pricing.includedActiveCpuHours);
  const activeCpuCost = activeCpuOverage * pricing.activeCpuPerHourUsd;

  const memoryOverage = Math.max(
    0,
    volumes.vercelMemoryGbHours - pricing.includedProvisionedMemoryGbHours,
  );
  const memoryCost = memoryOverage * pricing.provisionedMemoryPerGbHourUsd;

  const transferOverage = Math.max(
    0,
    volumes.vercelFastDataTransferGb - pricing.includedFastDataTransferGb,
  );
  const transferCost = transferOverage * pricing.fastDataTransferPerGbUsd;

  const subtotal =
    pricing.planBaseUsd + invocationCost + activeCpuCost + memoryCost + transferCost;

  return {
    subtotal,
    details: {
      planBaseUsd: pricing.planBaseUsd,
      includedFunctionInvocations: pricing.includedFunctionInvocations,
      invocationOverage,
      invocationCost,
      includedActiveCpuHours: pricing.includedActiveCpuHours,
      activeCpuOverage,
      activeCpuCost,
      includedProvisionedMemoryGbHours: pricing.includedProvisionedMemoryGbHours,
      memoryOverage,
      memoryCost,
      includedFastDataTransferGb: pricing.includedFastDataTransferGb,
      transferOverage,
      transferCost,
    },
  };
}

function clerkCost(pricing, volumes) {
  const overage = Math.max(0, volumes.clerkMru - pricing.includedMru);
  const overageCost = overage * pricing.mruOveragePerUserUsd;
  return {
    subtotal: pricing.planBaseUsd + overageCost,
    details: {
      planBaseUsd: pricing.planBaseUsd,
      includedMru: pricing.includedMru,
      overageUsers: overage,
      overageCost,
    },
  };
}

function posthogCost(pricing, volumes) {
  const eventOverage = Math.max(0, volumes.posthogEvents - pricing.includedEvents);
  const eventCost = eventOverage * pricing.eventUnitPriceUsd;

  const recordingOverage = Math.max(
    0,
    volumes.posthogRecordings - pricing.includedRecordings,
  );
  const recordingCost = recordingOverage * pricing.recordingUnitPriceUsd;

  return {
    subtotal: eventCost + recordingCost,
    details: {
      includedEvents: pricing.includedEvents,
      eventOverage,
      eventCost,
      includedRecordings: pricing.includedRecordings,
      recordingOverage,
      recordingCost,
    },
  };
}

function sentryCost(pricing, volumes) {
  const errorOverage = Math.max(0, volumes.sentryErrors - pricing.includedErrors);
  const overageCost = (errorOverage / 1000) * pricing.errorOveragePerThousandUsd;

  return {
    subtotal: pricing.planBaseUsd + overageCost,
    details: {
      planBaseUsd: pricing.planBaseUsd,
      includedErrors: pricing.includedErrors,
      errorOverage,
      overageCost,
    },
  };
}

function resendCost(pricing, volumes) {
  if (!pricing.useProPlan) {
    const overFree = Math.max(0, volumes.resendEmails - pricing.freeMonthlyQuota);
    return {
      subtotal: overFree > 0 ? Number.NaN : 0,
      details: {
        mode: "free",
        overFree,
      },
    };
  }

  const overageEmails = Math.max(0, volumes.resendEmails - pricing.proMonthlyQuota);
  const overageBuckets = Math.ceil(overageEmails / 1000);
  const overageCost = overageBuckets * pricing.overagePerThousandUsd;

  return {
    subtotal: pricing.planBaseUsd + overageCost,
    details: {
      planBaseUsd: pricing.planBaseUsd,
      includedMonthlyQuota: pricing.proMonthlyQuota,
      overageEmails,
      overageCost,
      overageBuckets,
    },
  };
}

function stripeCost(pricing, volumes) {
  const transactions = volumes.cardPayments;

  const usFee =
    volumes.gmvEur * pricing.usDomesticRatePct +
    transactions * pricing.usDomesticFixedUsd;

  const eeaFee =
    volumes.gmvEur * pricing.eeaStandardRatePct +
    transactions * pricing.eeaStandardFixedEur;

  return {
    usFee,
    eeaFee,
  };
}

function estimateScenario(model, label, ordersPerCustomer) {
  const volumes = estimateVolumes(model, ordersPerCustomer);

  const convex = convexCost(model.pricing.convex, volumes);
  const vercel = vercelCost(model.pricing.vercel, volumes);
  const clerk = clerkCost(model.pricing.clerk, volumes);
  const posthog = posthogCost(model.pricing.posthog, volumes);
  const sentry = sentryCost(model.pricing.sentry, volumes);
  const resend = resendCost(model.pricing.resend, volumes);
  const stripe = stripeCost(model.pricing.stripe, volumes);

  const platformInfra =
    convex.subtotal +
    vercel.subtotal +
    clerk.subtotal +
    posthog.subtotal +
    sentry.subtotal +
    resend.subtotal;

  return {
    label,
    ordersPerCustomer,
    volumes,
    costs: {
      convex,
      vercel,
      clerk,
      posthog,
      sentry,
      resend,
      stripe,
      platformInfra,
      platformWithStripeUS: platformInfra + stripe.usFee,
      platformWithStripeEEA: platformInfra + stripe.eeaFee,
    },
  };
}

function printScenarioEstimate(estimate) {
  const { volumes, costs } = estimate;
  console.log(`\n=== ${estimate.label.toUpperCase()} (orders/customer=${estimate.ordersPerCustomer}) ===`);

  console.log("Volumes/month:");
  console.log(`  customers:               ${Math.round(volumes.customers).toLocaleString()}`);
  console.log(`  orders:                  ${Math.round(volumes.orders).toLocaleString()}`);
  console.log(`  card payments:           ${Math.round(volumes.cardPayments).toLocaleString()}`);
  console.log(
    `  convex calls (effective):${Math.round(volumes.convexCalls).toLocaleString()}`,
  );
  console.log(
    `  convex cache saved:      ${Math.round(volumes.convexCallsSavedByCache).toLocaleString()}`,
  );
  console.log(
    `  vercel invocations:      ${Math.round(volumes.vercelFunctionInvocations).toLocaleString()}`,
  );
  console.log(
    `  SSR cache saved invoc.:  ${Math.round(volumes.ssrInvocationsSavedByCache).toLocaleString()}`,
  );
  console.log(
    `  transfer to users (GB):  ${round(volumes.transferToUsersMb / 1024, 2)}`,
  );
  console.log(
    `  browser cache saved (GB):${round(volumes.browserTransferSavedMb / 1024, 2)}`,
  );
  console.log(
    `  Vercel transfer (GB):    ${round(volumes.vercelFastDataTransferGb, 2)}`,
  );
  console.log(`  posthog events:          ${Math.round(volumes.posthogEvents).toLocaleString()}`);
  console.log(`  posthog recordings:      ${Math.round(volumes.posthogRecordings).toLocaleString()}`);
  console.log(`  sentry errors:           ${Math.round(volumes.sentryErrors).toLocaleString()}`);
  console.log(`  resend emails:           ${Math.round(volumes.resendEmails).toLocaleString()}`);
  console.log(`  GMV (EUR):               €${Math.round(volumes.gmvEur).toLocaleString()}`);

  const convexOverageUsd =
    costs.convex.details.functionCost +
    costs.convex.details.dbBandwidthCost +
    costs.convex.details.dbStorageCost;
  const vercelOverageUsd =
    costs.vercel.details.invocationCost +
    costs.vercel.details.activeCpuCost +
    costs.vercel.details.memoryCost +
    costs.vercel.details.transferCost;
  const clerkOverageUsd = costs.clerk.details.overageCost;
  const posthogOverageUsd =
    costs.posthog.details.eventCost + costs.posthog.details.recordingCost;
  const sentryOverageUsd = costs.sentry.details.overageCost;
  const resendOverageUsd = costs.resend.details.overageCost || 0;

  console.log("Cost/month (USD, except where noted):");
  console.log(
    `  Convex:                  ${money(costs.convex.subtotal)} (overage ${money(convexOverageUsd)})`,
  );
  console.log(
    `  Vercel:                  ${money(costs.vercel.subtotal)} (overage ${money(vercelOverageUsd)})`,
  );
  console.log(
    `  Clerk:                   ${money(costs.clerk.subtotal)} (overage ${money(clerkOverageUsd)})`,
  );
  console.log(
    `  PostHog:                 ${money(costs.posthog.subtotal)} (overage ${money(posthogOverageUsd)})`,
  );
  console.log(
    `  Sentry:                  ${money(costs.sentry.subtotal)} (overage ${money(sentryOverageUsd)})`,
  );
  console.log(
    `  Resend:                  ${money(costs.resend.subtotal)} (overage ${money(resendOverageUsd)})`,
  );
  console.log(`  Infra subtotal:          ${money(costs.platformInfra)}`);
  console.log(`  Stripe fees (US model):  ${money(costs.stripe.usFee)}`);
  console.log(`  Stripe fees (EEA model): €${round(costs.stripe.eeaFee, 2).toFixed(2)}`);
  console.log(`  Total + Stripe (US):     ${money(costs.platformWithStripeUS)}`);
  console.log(`  Total + Stripe (EEA):    €${round(costs.platformWithStripeEEA, 2).toFixed(2)}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  let model = DEFAULT_MODEL;
  try {
    const raw = await fs.readFile(args.configPath, "utf8");
    model = mergeDeep(DEFAULT_MODEL, JSON.parse(raw));
  } catch (error) {
    if (error.code === "ENOENT") {
      console.warn(`[costs] config not found at ${args.configPath}, using defaults.`);
    } else {
      throw error;
    }
  }

  const low = estimateScenario(
    model,
    "low",
    model.workload.ordersPerCustomer.min,
  );
  const base = estimateScenario(
    model,
    "base",
    model.workload.ordersPerCustomer.avg,
  );
  const high = estimateScenario(
    model,
    "high",
    model.workload.ordersPerCustomer.max,
  );

  printScenarioEstimate(low);
  printScenarioEstimate(base);
  printScenarioEstimate(high);

  const output = {
    generatedAt: new Date().toISOString(),
    model,
    estimates: {
      low,
      base,
      high,
    },
  };

  console.log("\nJSON summary:");
  console.log(JSON.stringify(output, null, 2));
}

main().catch((error) => {
  const message = error?.message || String(error);
  console.error(`[costs] failed: ${message}`);
  process.exitCode = 1;
});

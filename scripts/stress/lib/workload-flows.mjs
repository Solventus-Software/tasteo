import { randomUUID } from "node:crypto";
import {
  clamp,
  flattenMenuItems,
  normalizeError,
  randomBetween,
  randomInt,
  sampleUnique,
  sleep,
  withTiming,
} from "./workload-common.mjs";

function chooseOptionsForGroup(group, config) {
  const options = (group.options || []).filter((option) => option.is_available !== false);
  if (options.length === 0) return { optionIds: [], totalAdjustment: 0 };

  const minSelections = Math.max(0, Number(group.min_selections || 0));
  const maxSelections = Math.max(minSelections, Number(group.max_selections || options.length));

  let wanted = minSelections;
  if (minSelections === 0) {
    const shouldSelect = Math.random() < config.flowMix.optionalOptionSelectionShare;
    wanted = shouldSelect ? 1 : 0;
  } else if (maxSelections > minSelections && Math.random() < 0.4) {
    wanted = randomInt(minSelections, Math.min(maxSelections, options.length));
  }

  wanted = clamp(wanted, 0, options.length);
  if (wanted === 0) return { optionIds: [], totalAdjustment: 0 };

  const chosen = sampleUnique(options, wanted);
  const totalAdjustment = chosen.reduce(
    (sum, option) => sum + Number(option.price_adjustment || 0),
    0,
  );

  return {
    optionIds: chosen.map((option) => String(option.id)),
    totalAdjustment,
  };
}

async function buildCartData(client, config, metrics, menuItems) {
  const itemCount = randomInt(
    config.orderProfile.itemsPerOrderMin,
    config.orderProfile.itemsPerOrderMax,
  );

  const chosenItems = sampleUnique(menuItems, Math.min(itemCount, menuItems.length));
  const cartItems = [];
  let subtotal = 0;

  for (const item of chosenItems) {
    const quantity = randomInt(
      config.orderProfile.quantityPerItemMin,
      config.orderProfile.quantityPerItemMax,
    );

    let selectedOptions = undefined;
    let optionUnitAdjustment = 0;

    if (Math.random() < config.flowMix.itemOptionsLookupShare) {
      const optionGroups = await withTiming(metrics, "public.getItemOptions", () =>
        client.query("public:getItemOptions", {
          restaurantSlug: config.restaurantSlug,
          itemId: item.id,
          languageCode: config.languageCode,
        }),
      );

      const selectedMap = {};
      for (const group of optionGroups || []) {
        const chosen = chooseOptionsForGroup(group, config);
        if (chosen.optionIds.length > 0) {
          selectedMap[String(group.id)] = chosen.optionIds;
          optionUnitAdjustment += chosen.totalAdjustment;
        }
      }

      if (Object.keys(selectedMap).length > 0) {
        selectedOptions = selectedMap;
      }
    }

    const unitPrice = Number(item.price || 0);
    const totalPrice = (unitPrice + optionUnitAdjustment) * quantity;
    subtotal += totalPrice;

    cartItems.push({
      type: "item",
      menu_item_id: item.id,
      name: item.name,
      quantity,
      unit_price: unitPrice,
      total_price: totalPrice,
      ...(selectedOptions ? { selected_options: selectedOptions } : {}),
      special_instructions: null,
    });
  }

  const minTip = Number(config.orderProfile.tipAmountRangeCents?.[0] || 0);
  const maxTip = Number(config.orderProfile.tipAmountRangeCents?.[1] || 0);
  const tipAmount = maxTip > minTip ? randomInt(minTip, maxTip) : minTip;

  return {
    items: cartItems,
    total: subtotal + tipAmount,
    tipAmount,
  };
}

function getCacheLatencyRange(config) {
  const min = Number(config.cacheSimulation?.hitLatencyMs?.[0] || 5);
  const max = Number(config.cacheSimulation?.hitLatencyMs?.[1] || 40);
  return [Math.max(0, min), Math.max(min, max)];
}

async function readRestaurant(context) {
  const { config, metrics, publicClient, warmCache } = context;
  const cacheConfig = config.cacheSimulation;
  const [minCacheMs, maxCacheMs] = getCacheLatencyRange(config);

  if (
    cacheConfig.enabled &&
    warmCache?.restaurant &&
    Math.random() < clamp(Number(cacheConfig.restaurantHitRate || 0), 0, 1)
  ) {
    metrics.markCacheHit("restaurant");
    await withTiming(metrics, "cache.restaurant.hit", () =>
      sleep(randomBetween(minCacheMs, maxCacheMs)),
    );
    return warmCache.restaurant;
  }

  return withTiming(metrics, "public.getRestaurant", () =>
    publicClient.query("public:getRestaurant", {
      slug: config.restaurantSlug,
      languageCode: config.languageCode,
    }),
  );
}

async function readMenu(context) {
  const { config, metrics, publicClient, warmCache } = context;
  const cacheConfig = config.cacheSimulation;
  const [minCacheMs, maxCacheMs] = getCacheLatencyRange(config);

  if (
    cacheConfig.enabled &&
    warmCache?.menu &&
    Math.random() < clamp(Number(cacheConfig.menuHitRate || 0), 0, 1)
  ) {
    metrics.markCacheHit("menu");
    await withTiming(metrics, "cache.menu.hit", () =>
      sleep(randomBetween(minCacheMs, maxCacheMs)),
    );
    return warmCache.menu;
  }

  return withTiming(metrics, "public.getMenu", () =>
    publicClient.query("public:getMenu", {
      restaurantSlug: config.restaurantSlug,
      languageCode: config.languageCode,
    }),
  );
}

async function readStructuredMenus(context) {
  const { config, metrics, publicClient, warmCache } = context;
  const cacheConfig = config.cacheSimulation;
  const [minCacheMs, maxCacheMs] = getCacheLatencyRange(config);

  if (
    cacheConfig.enabled &&
    warmCache?.structuredMenus &&
    Math.random() <
      clamp(Number(cacheConfig.structuredMenusHitRate || 0), 0, 1)
  ) {
    metrics.markCacheHit("structuredMenus");
    await withTiming(metrics, "cache.structuredMenus.hit", () =>
      sleep(randomBetween(minCacheMs, maxCacheMs)),
    );
    return warmCache.structuredMenus;
  }

  return withTiming(metrics, "public.getStructuredMenus", () =>
    publicClient.query("public:getStructuredMenus", {
      restaurantSlug: config.restaurantSlug,
      languageCode: config.languageCode,
    }),
  );
}

function normalizeImageUrl(imageUrl) {
  if (!imageUrl || typeof imageUrl !== "string") return null;
  const trimmed = imageUrl.trim();
  if (trimmed.length === 0) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }

  return null;
}

async function simulateImageLoads(context, menuItems) {
  const imageConfig = context.config.media?.imageLoad;
  if (!imageConfig?.enabled) return;
  if (typeof fetch !== "function") return;

  const urls = [];
  const seen = new Set();
  for (const item of menuItems || []) {
    const normalized = normalizeImageUrl(item.imageUrl);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    urls.push(normalized);
  }

  if (urls.length === 0) return;

  const sampleCount = clamp(
    randomInt(
      Number(imageConfig.requestsPerFlowMin || 0),
      Number(imageConfig.requestsPerFlowMax || 0),
    ),
    0,
    urls.length,
  );

  const fetchMethod = imageConfig.fetchMethod === "HEAD" ? "HEAD" : "GET";
  const timeoutMs = Math.max(200, Number(imageConfig.timeoutMs || 5000));
  const browserCacheHitRate = clamp(
    Number(imageConfig.browserCacheHitRate ?? 0),
    0,
    1,
  );
  const fetchSampleRate = clamp(Number(imageConfig.fetchSampleRate ?? 1), 0, 1);
  const selected = sampleUnique(urls, sampleCount);

  for (const url of selected) {
    context.metrics.markMedia("requested");

    if (Math.random() < browserCacheHitRate) {
      context.metrics.markMedia("cacheHit");
      await withTiming(context.metrics, "media.image.cacheHit", () =>
        sleep(randomBetween(3, 35)),
      );
      continue;
    }

    if (Math.random() > fetchSampleRate) {
      continue;
    }

    try {
      await withTiming(context.metrics, "media.image.fetch", async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const response = await fetch(url, {
            method: fetchMethod,
            signal: controller.signal,
            redirect: "follow",
            cache: "no-store",
          });

          if (!response.ok) {
            throw new Error(`HTTP_${response.status}`);
          }

          const contentLength = Number(response.headers.get("content-length") || 0);
          if (contentLength > 0) {
            context.metrics.markMedia("bytes", contentLength);
          }
        } finally {
          clearTimeout(timer);
        }
      });
      context.metrics.markMedia("networkFetch");
    } catch {
      context.metrics.markMedia("networkFailure");
    }
  }
}

async function lifecycleStepDelay(config) {
  const min = Number(config.lifecycle?.stepDelayMs?.[0] || 0);
  const max = Number(config.lifecycle?.stepDelayMs?.[1] || min);
  if (max <= 0) return;
  await sleep(randomBetween(Math.max(0, min), Math.max(min, max)));
}

async function runOrderLifecycle(context, params) {
  const { config, metrics, posMutationClient } = context;
  if (!config.lifecycle?.enabled) return false;

  metrics.markLifecycle("attempted");
  if (Math.random() > clamp(Number(config.lifecycle.runForOrderShare ?? 1), 0, 1)) {
    metrics.markLifecycle("skippedByMix");
    return false;
  }

  if (!posMutationClient) {
    metrics.markLifecycle("skippedNoStaffAuth");
    if (config.lifecycle.failFlowOnError) {
      throw new Error(
        "Lifecycle requires STRESS_STAFF_JWT (or allowWithAdminAuth=true in trusted staging).",
      );
    }
    return false;
  }

  const paymentMethod =
    params.paymentMethod === "card" || params.paymentMethod === "cash"
      ? params.paymentMethod
      : "cash";
  const orderId = String(params.orderId);
  const amountPaid = Math.max(0, Number(params.totalAmount || 0));

  try {
    if (config.lifecycle.paymentTiming === "before_preparing") {
      await withTiming(metrics, "orders.processPayment", () =>
        posMutationClient.mutation("orders:processPayment", {
          orderId,
          paymentMethod,
          amountPaid,
        }),
      );
      await lifecycleStepDelay(config);
    }

    await withTiming(metrics, "orders.update.accepted", () =>
      posMutationClient.mutation("orders:update", {
        id: orderId,
        status: "accepted",
      }),
    );
    await lifecycleStepDelay(config);

    await withTiming(metrics, "orders.update.preparing", () =>
      posMutationClient.mutation("orders:update", {
        id: orderId,
        status: "preparing",
      }),
    );
    await lifecycleStepDelay(config);

    await withTiming(metrics, "orders.update.ready", () =>
      posMutationClient.mutation("orders:update", {
        id: orderId,
        status: "ready",
      }),
    );
    await lifecycleStepDelay(config);

    await withTiming(metrics, "orders.update.completed", () =>
      posMutationClient.mutation("orders:update", {
        id: orderId,
        status: "completed",
      }),
    );
    await lifecycleStepDelay(config);

    if (config.lifecycle.paymentTiming !== "before_preparing") {
      await withTiming(metrics, "orders.processPayment", () =>
        posMutationClient.mutation("orders:processPayment", {
          orderId,
          paymentMethod,
          amountPaid,
        }),
      );
    }

    if (params.guestToken) {
      await withTiming(metrics, "guestOrders.getTableOrders.postLifecycle", () =>
        context.publicClient.query("guestOrders:getTableOrders", {
          guestToken: params.guestToken,
        }),
      );
    }

    metrics.markLifecycle("completed");
    return true;
  } catch (error) {
    metrics.markLifecycle("failed");
    if (config.lifecycle.failFlowOnError) {
      throw error;
    }
    return false;
  }
}

async function runStaffCreatedFlow(context) {
  const { config, metrics, posMutationClient, preflightData, warmCache } = context;
  if (!posMutationClient) {
    throw new Error("staff-created flow requires STRESS_STAFF_JWT.");
  }

  const menuItems = warmCache?.menuItems || [];
  if (menuItems.length === 0) {
    throw new Error("No menu items available for staff-created flow.");
  }

  const itemCount = randomInt(
    config.orderProfile.itemsPerOrderMin,
    config.orderProfile.itemsPerOrderMax,
  );
  const selectedItems = sampleUnique(menuItems, Math.min(itemCount, menuItems.length));
  const items = selectedItems.map((item) => ({
    menuItemId: item.id,
    quantity: randomInt(
      config.orderProfile.quantityPerItemMin,
      config.orderProfile.quantityPerItemMax,
    ),
  }));

  const created = await withTiming(metrics, "orders.create.staff", () =>
    posMutationClient.mutation("orders:create", {
      restaurantId: preflightData.restaurantId,
      orderType: "takeaway",
      autoAccept: false,
      items,
    }),
  );

  const order = created?.order;
  if (!order?._id) {
    throw new Error("orders.create did not return an order id");
  }

  const paymentMethod =
    Math.random() < config.flowMix.cardPaymentShare ? "card" : "cash";
  await runOrderLifecycle(context, {
    orderId: order._id,
    totalAmount: Number(order.total_amount || 0),
    paymentMethod,
  });
}

async function runMenuOnlyFlow(context) {
  const { publicClient, config, metrics } = context;

  await readRestaurant(context);
  const menu = await readMenu(context);
  await readStructuredMenus(context);

  const menuItems = flattenMenuItems(menu);
  await simulateImageLoads(context, menuItems);
  const previews = sampleUnique(menuItems, Math.min(2, menuItems.length));

  for (const item of previews) {
    if (Math.random() < config.flowMix.itemOptionsLookupShare) {
      await withTiming(metrics, "public.getItemOptions", () =>
        publicClient.query("public:getItemOptions", {
          restaurantSlug: config.restaurantSlug,
          itemId: item.id,
          languageCode: config.languageCode,
        }),
      );
      await sleep(
        randomBetween(
          config.thinkTimeMs.betweenScreenActions[0],
          config.thinkTimeMs.betweenScreenActions[1],
        ),
      );
    }
  }
}

async function runOrderingFlow(context) {
  const { publicClient, config, metrics, preflightData } = context;

  const qrToken = config.qrTokens[randomInt(0, config.qrTokens.length - 1)];

  await withTiming(metrics, "sessions.checkTableSession", () =>
    publicClient.query("sessions:checkTableSession", {
      qrToken,
    }),
  );

  const exchange = await withTiming(metrics, "guestOrders.exchangeToken", () =>
    publicClient.mutation("guestOrders:exchangeToken", {
      token: qrToken,
      device_type: "mobile",
      user_agent: "tasteo-stress-runner/1.0",
      screen_resolution: "1170x2532",
    }),
  );

  const guestToken = exchange.token;
  const restaurantId = exchange.restaurant?.id || preflightData.restaurantId;

  await readRestaurant(context);
  const menu = await readMenu(context);
  await readStructuredMenus(context);

  const menuItems = flattenMenuItems(menu);
  await simulateImageLoads(context, menuItems);
  const orderCount = randomInt(
    config.orderProfile.ordersPerGuestMin,
    config.orderProfile.ordersPerGuestMax,
  );

  for (let i = 0; i < orderCount; i += 1) {
    const cartData = await buildCartData(publicClient, config, metrics, menuItems);
    const paymentMethod =
      Math.random() < config.flowMix.cardPaymentShare ? "card" : "cash";

    const created = await withTiming(metrics, "guestOrders.createPendingOrder", () =>
      publicClient.mutation("guestOrders:createPendingOrder", {
        restaurantId,
        guestToken,
        idempotencyKey: randomUUID(),
        cartData,
        paymentMethod,
      }),
    );

    await withTiming(metrics, "guestOrders.getTableOrders", () =>
      publicClient.query("guestOrders:getTableOrders", {
        guestToken,
      }),
    );

    await runOrderLifecycle(context, {
      orderId: created.orderId,
      totalAmount: cartData.total,
      paymentMethod,
      guestToken,
    });

    if (i < orderCount - 1) {
      await sleep(
        randomBetween(
          config.thinkTimeMs.betweenOrders[0],
          config.thinkTimeMs.betweenOrders[1],
        ),
      );
    }
  }
}

export async function runPosWorker(context, workerIndex) {
  const { posClient, config, metrics, preflightData, runUntilMs } = context;

  metrics.posWorkersStarted += 1;
  let iteration = 0;

  while (Date.now() < runUntilMs) {
    iteration += 1;

    try {
      await withTiming(metrics, "tables.getAll", () =>
        posClient.query("tables:getAll", {
          restaurantId: preflightData.restaurantId,
        }),
      );

      await withTiming(metrics, "orders.getAllLightweight", () =>
        posClient.query("orders:getAllLightweight", {
          restaurantId: preflightData.restaurantId,
          excludeCompletedPaid: true,
          excludeCancelled: true,
          limit: config.pos.ordersLightweightLimit,
        }),
      );

      await withTiming(metrics, "sessions.getAllActiveSessions", () =>
        posClient.query("sessions:getAllActiveSessions", {
          restaurantId: preflightData.restaurantId,
        }),
      );

      if (iteration % config.pos.fullOrdersEveryIterations === 0) {
        await withTiming(metrics, "orders.getAll", () =>
          posClient.query("orders:getAll", {
            restaurantId: preflightData.restaurantId,
            excludeCompletedPaid: true,
            excludeCancelled: true,
            limit: config.pos.ordersFullLimit,
            skip: 0,
          }),
        );
      }
    } catch (error) {
      const message = normalizeError(error);
      if (
        message.includes("FORBIDDEN") ||
        message.includes("unauth") ||
        message.includes("Not authorized")
      ) {
        console.warn(`[stress][pos:${workerIndex}] auth error, stopping worker: ${message}`);
        break;
      }
    }

    const jitter = randomBetween(0.7, 1.3);
    await sleep(config.pos.pollEveryMs * jitter);
  }

  metrics.posWorkersCompleted += 1;
}

export async function runGuestLauncher(context) {
  const { config, metrics, runUntilMs } = context;
  const active = new Set();
  let arrivalCarry = 0;
  const orderingShare = clamp(
    Number(
      config.flowMix.orderingShare ??
        1 - Number(config.flowMix.menuOnlyShare ?? 0.25),
    ),
    0,
    1,
  );
  const menuShare = clamp(Number(config.flowMix.menuOnlyShare ?? 0), 0, 1);
  const staffShare = clamp(Number(config.flowMix.staffCreatedShare ?? 0), 0, 1);
  const shareTotal = orderingShare + menuShare + staffShare;
  const normalizedOrdering = shareTotal > 0 ? orderingShare / shareTotal : 0;
  const normalizedMenu = shareTotal > 0 ? menuShare / shareTotal : 0;

  while (Date.now() < runUntilMs) {
    const expected = config.guestArrivalRatePerSecond + arrivalCarry;
    const launchesThisTick = Math.floor(expected);
    arrivalCarry = expected - launchesThisTick;

    for (let i = 0; i < launchesThisTick; i += 1) {
      if (active.size >= config.maxConcurrentGuestFlows) {
        metrics.markDroppedFlow();
        continue;
      }

      let flowType = "ordering";
      const roll = Math.random();
      if (roll <= normalizedOrdering) {
        flowType = "ordering";
      } else if (roll <= normalizedOrdering + normalizedMenu) {
        flowType = "menu";
      } else {
        flowType = "staff";
      }

      if (flowType === "staff" && !context.posMutationClient) {
        flowType = normalizedOrdering >= normalizedMenu ? "ordering" : "menu";
      }

      const flowPromise = (async () => {
        try {
          if (flowType === "ordering") {
            await runOrderingFlow(context);
          } else if (flowType === "menu") {
            await runMenuOnlyFlow(context);
          } else {
            await runStaffCreatedFlow(context);
          }
          metrics.markFlow(flowType, true);
        } catch {
          metrics.markFlow(flowType, false);
        }
      })().finally(() => {
        active.delete(flowPromise);
      });

      active.add(flowPromise);
      metrics.updateMaxConcurrentGuestFlows(active.size);
    }

    await sleep(1000);
  }

  if (active.size > 0) {
    await Promise.allSettled([...active]);
  }
}

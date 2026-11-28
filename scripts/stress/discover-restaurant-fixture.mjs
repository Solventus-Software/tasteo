#!/usr/bin/env node

import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import dotenv from "dotenv";
import { ConvexHttpClient } from "convex/browser";

dotenv.config({ path: ".env.local" });
dotenv.config();

function parseArgs(argv) {
  const parsed = {
    slug: "",
    output: "",
    convexUrlEnv: "NEXT_PUBLIC_CONVEX_URL",
    adminKeyEnv: "CONVEX_DEPLOY_KEY",
    limit: 20,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    const next = argv[i + 1];

    if (token === "--slug" && next) {
      parsed.slug = next;
      i += 1;
      continue;
    }
    if (token === "--output" && next) {
      parsed.output = next;
      i += 1;
      continue;
    }
    if (token === "--limit" && next) {
      parsed.limit = Number(next);
      i += 1;
      continue;
    }
    if (token === "--convex-url-env" && next) {
      parsed.convexUrlEnv = next;
      i += 1;
      continue;
    }
    if (token === "--admin-key-env" && next) {
      parsed.adminKeyEnv = next;
      i += 1;
      continue;
    }
    if (token === "--help") {
      parsed.help = true;
    }
  }

  return parsed;
}

function printHelp() {
  console.log(`Usage: node scripts/stress/discover-restaurant-fixture.mjs --slug <restaurant-slug> [options]

Options:
  --slug <slug>              Restaurant slug (required)
  --output <path>            Write fixture JSON to file
  --limit <n>                Maximum number of QR tokens to output (default: 20)
  --convex-url-env <name>    Env var for Convex URL (default: NEXT_PUBLIC_CONVEX_URL)
  --admin-key-env <name>     Env var for Convex admin key (default: CONVEX_DEPLOY_KEY)
  --help                     Show help

Notes:
  - This script uses public.getRestaurant plus tables.getAll.
  - tables.getAll requires staff/admin auth. Provide CONVEX_DEPLOY_KEY for staging.
`);
}

function normalizeError(error) {
  if (!error) return "unknown error";
  if (typeof error === "string") return error;
  if (error?.message) return String(error.message);
  try {
    return JSON.stringify(error);
  } catch {
    return "unknown error";
  }
}

function normalizeTableNumber(value) {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return "";
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  if (!args.slug || args.slug.trim().length === 0) {
    throw new Error("--slug is required");
  }

  const convexUrl = process.env[args.convexUrlEnv];
  if (!convexUrl) {
    throw new Error(`Missing ${args.convexUrlEnv}`);
  }

  const client = new ConvexHttpClient(convexUrl, { logger: false });

  const adminKey = process.env[args.adminKeyEnv] || "";
  if (!adminKey) {
    throw new Error(
      `Missing ${args.adminKeyEnv}. Required to call tables:getAll for fixture discovery.`,
    );
  }

  client.setAdminAuth(adminKey);

  const restaurant = await client.query("public:getRestaurant", {
    slug: args.slug,
    languageCode: "es",
  });

  const tables = await client.query("tables:getAll", {
    restaurantId: restaurant.id,
  });

  const tableList = (tables || [])
    .map((table) => {
      const tableNumber = normalizeTableNumber(table.table_number);
      return {
        id: String(table._id),
        tableNumber,
        qrTokenUuid: table.qr_token_uuid ? String(table.qr_token_uuid) : null,
        qrStaticId: table.qr_static_id ? String(table.qr_static_id) : null,
      };
    })
    .sort((a, b) => a.tableNumber.localeCompare(b.tableNumber, undefined, { numeric: true }));

  const qrTokens = tableList
    .flatMap((table) => [table.qrTokenUuid, table.qrStaticId])
    .filter((token) => token && token.length > 0)
    .slice(0, Math.max(1, args.limit));

  const fixture = {
    generatedAt: new Date().toISOString(),
    restaurant: {
      id: String(restaurant.id),
      slug: restaurant.slug,
      name: restaurant.name,
    },
    tables: tableList,
    suggestedQrTokens: qrTokens,
  };

  if (args.output) {
    await fs.mkdir(path.dirname(args.output), { recursive: true });
    await fs.writeFile(args.output, `${JSON.stringify(fixture, null, 2)}\n`, "utf8");
    console.log(`[fixture] wrote ${args.output}`);
  }

  console.log(JSON.stringify(fixture, null, 2));
}

main().catch((error) => {
  console.error(`[fixture] failed: ${normalizeError(error)}`);
  process.exitCode = 1;
});

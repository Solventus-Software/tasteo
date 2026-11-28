/**
 * Backend test harness.
 *
 * Executes real Convex functions against the real schema using `convex-test`.
 * Nothing here re-implements production logic: tests call the same mutations
 * and queries the app calls, and assert on the documents they write.
 *
 * Usage:
 *   const t = createConvexTest();
 *   const { restaurantId, owner } = await seedRestaurant(t);
 *   const asOwner = t.withIdentity(owner.identity);
 *   await asOwner.mutation(api.orders.create, {...});
 */
import { convexTest, type TestConvex } from "convex-test";
import { expect } from "vitest";
import schema from "../../convex/schema";
import type { Id } from "../../convex/_generated/dataModel";

// Every backend module, so `api.*` / `internal.*` references resolve.
// The pattern excludes files with two dots (tests, d.ts) like the convex-test docs.
export const modules = import.meta.glob("../../convex/**/!(*.*.*)*.*s");

export type Harness = TestConvex<typeof schema>;

let live: Harness | null = null;

export function createConvexTest(): Harness {
  live = convexTest(schema, modules);
  return live;
}

/**
 * Let the async policies scheduled by the current test finish.
 *
 * convex-test runs `scheduler.runAfter(0, ...)` on a real timer against a
 * process-wide database that the next `convexTest()` replaces. A job still
 * running at that point throws "Write outside of transaction" as an unhandled
 * rejection, which fails the run even though every assertion passed. Called
 * after every test from `setup.ts`.
 *
 * Polls job states instead of `finishInProgressScheduledFunctions`, whose
 * listener is attached after it reads the states and misses a job that ends in
 * between. Due jobs that never start (their fake timer was discarded) are given
 * a few rounds, then ignored; delayed jobs (retry backoff) are left alone.
 */
export async function drainScheduledJobs(timeoutMs = 5_000): Promise<void> {
  const t = live;
  live = null;
  if (!t) return;
  const deadline = Date.now() + timeoutMs;
  let quietRounds = 0;
  while (quietRounds < 3) {
    await new Promise((resolve) => setTimeout(resolve, 2));
    const running = await t.run(async (ctx) => {
      const jobs = await ctx.db.system.query("_scheduled_functions").collect();
      return jobs.filter((job) => job.state.kind === "inProgress").map((job) => job.name);
    });
    quietRounds = running.length === 0 ? quietRounds + 1 : 0;
    if (Date.now() > deadline) {
      throw new Error(`Scheduled jobs did not finish: ${running.join(", ")}`);
    }
  }
}

export interface SeededUser {
  userId: Id<"users">;
  clerkId: string;
  /** Pass to `t.withIdentity(...)` so `ctx.auth.getUserIdentity()` resolves. */
  identity: { subject: string; tokenIdentifier: string; email: string; name: string };
}

export interface SeededRestaurant {
  restaurantId: Id<"restaurants">;
  owner: SeededUser;
  slug: string;
}

const ALL_PERMISSIONS = {
  dashboard: true,
  register: true,
  orders: true,
  menu: true,
  tables: true,
  analytics: true,
  staff: true,
  settings: true,
  inventory: true,
} as const;

let seq = 0;
function nextSeq(): number {
  seq += 1;
  return seq;
}

/**
 * Insert a user directly (Clerk webhook is the only production writer; tests
 * bypass it) and return the identity to impersonate.
 */
export async function seedUser(
  t: Harness,
  overrides: Partial<{ email: string; role: string; name: string }> = {}
): Promise<SeededUser> {
  const n = nextSeq();
  const clerkId = `user_test_${n}`;
  const email = overrides.email ?? `user${n}@test.local`;
  const name = overrides.name ?? `Test User ${n}`;
  const now = Date.now();
  const userId = await t.run(async (ctx) => {
    return ctx.db.insert("users", {
      clerk_id: clerkId,
      email,
      first_name: name.split(" ")[0] ?? name,
      last_name: name.split(" ").slice(1).join(" ") || "Tester",
      role: overrides.role ?? "restaurant_owner",
      is_active: true,
      created_at: now,
      updated_at: now,
    } as never);
  });
  return {
    userId,
    clerkId,
    identity: {
      subject: clerkId,
      tokenIdentifier: `https://clerk.test|${clerkId}`,
      email,
      name,
    },
  };
}

/**
 * Seed a restaurant with an owner membership holding every permission.
 * Inventory is off by default; pass `inventory: true` to enable auto-deduct.
 * A register shift is open by default because staff cash needs one (D3); pass
 * `openShift: false` to test the register itself.
 */
export async function seedRestaurant(
  t: Harness,
  options: Partial<{ inventory: boolean; name: string; vatRate: number; openShift: boolean }> = {}
): Promise<SeededRestaurant> {
  const owner = await seedUser(t);
  const n = nextSeq();
  const slug = `test-restaurant-${n}`;
  const now = Date.now();
  const restaurantId = await t.run(async (ctx) => {
    const restaurantId = await ctx.db.insert("restaurants", {
      name: options.name ?? `Test Restaurant ${n}`,
      slug,
      owner_id: owner.userId,
      is_active: true,
      timezone: "Europe/Madrid",
      currency: "EUR",
      tax_rate: 0,
      service_fee: 0,
      default_vat_rate: options.vatRate ?? 10,
      can_order: true,
      can_pay_cash: true,
      can_pay_card: true,
      can_pay_table: true,
      supported_languages: ["es", "en"],
      default_language: "es",
      inventory_enabled: options.inventory ?? false,
      inventory_auto_deduct: options.inventory ?? false,
      created_at: now,
      updated_at: now,
    } as never);
    await ctx.db.insert("restaurant_staff", {
      user_id: owner.userId,
      restaurant_id: restaurantId,
      role: "restaurant_owner",
      permissions: ALL_PERMISSIONS,
      is_active: true,
      created_at: now,
      updated_at: now,
    } as never);
    if (options.openShift ?? true) {
      await ctx.db.insert("register_shifts", {
        restaurant_id: restaurantId,
        shift_number: 1,
        status: "open",
        opening_cash: 0,
        opened_by: owner.userId,
        opened_at: now,
      } as never);
    }
    return restaurantId;
  });
  return { restaurantId, owner, slug };
}

/**
 * Seed a category and an item with a price in cents. Returns ids.
 */
export async function seedItem(
  t: Harness,
  restaurantId: Id<"restaurants">,
  options: Partial<{ name: string; priceCents: number; categoryName: string }> = {}
): Promise<{ categoryId: Id<"categories">; itemId: Id<"items"> }> {
  const now = Date.now();
  return t.run(async (ctx) => {
    const categoryId = await ctx.db.insert("categories", {
      restaurant_id: restaurantId,
      name: options.categoryName ?? "Test Category",
      is_active: true,
      sort_order: 0,
      created_at: now,
      updated_at: now,
    } as never);
    const itemId = await ctx.db.insert("items", {
      restaurant_id: restaurantId,
      category_id: categoryId,
      name: options.name ?? "Test Item",
      price: options.priceCents ?? 1000,
      is_available: true,
      is_popular: false,
      is_menu_only: false,
      sort_order: 0,
      created_at: now,
      updated_at: now,
    } as never);
    return { categoryId, itemId };
  });
}

/**
 * Seed a table in a section.
 */
export async function seedTable(
  t: Harness,
  restaurantId: Id<"restaurants">,
  options: Partial<{ number: string; capacity: number }> = {}
): Promise<{ sectionId: Id<"restaurant_sections">; tableId: Id<"restaurant_tables"> }> {
  const now = Date.now();
  return t.run(async (ctx) => {
    const sectionId = await ctx.db.insert("restaurant_sections", {
      restaurant_id: restaurantId,
      name: "Main",
      sort_order: 0,
      created_at: now,
      updated_at: now,
    } as never);
    const tableId = await ctx.db.insert("restaurant_tables", {
      restaurant_id: restaurantId,
      section_id: sectionId,
      table_number: options.number ?? "1",
      capacity: options.capacity ?? 4,
      status: "available",
      is_active: true,
      position_x: 0,
      position_y: 0,
      qr_token_uuid: `qr-${Math.random().toString(36).slice(2)}`,
      created_at: now,
      updated_at: now,
    } as never);
    return { sectionId, tableId };
  });
}

// ---------------------------------------------------------------------------
// Assertions
// ---------------------------------------------------------------------------

export interface ConvexErrorData {
  code: string;
  message?: string;
  [key: string]: unknown;
}

/**
 * Assert that a Convex call rejects with a `ConvexError` carrying `code`.
 * convex-test re-throws `ConvexError` with `data` serialized as a JSON string,
 * while the real client delivers the object; this accepts both and returns the
 * parsed data for further assertions.
 */
export async function expectConvexError(
  promise: Promise<unknown>,
  code: string
): Promise<ConvexErrorData> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught, `expected rejection with ConvexError code ${code}`).toBeDefined();
  const raw = (caught as { data?: unknown }).data;
  const data = (typeof raw === "string" ? JSON.parse(raw) : raw) as ConvexErrorData | undefined;
  expect(data?.code, `ConvexError code (message: ${(caught as Error).message})`).toBe(code);
  return data as ConvexErrorData;
}

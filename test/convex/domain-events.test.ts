import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MutationCtx } from "../../convex/_generated/server";
import {
  emit,
  listPolicies,
  registerAsyncPolicy,
  registerSyncPolicy,
  resetPolicyRegistryForTests,
  systemActor,
} from "../../convex/lib/domain";
import { createConvexTest, seedRestaurant } from "./harness";

/**
 * Contract of the domain event mechanism (docs/domain/DOMAIN_SPEC.md section 2).
 * Policies here are test doubles registered per test; production policies are
 * registered by each context's `policies.ts` from step 2 onward.
 */
describe("domain events: emit", () => {
  beforeEach(() => {
    resetPolicyRegistryForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("appends the fact and runs synchronous policies inside the same transaction", async () => {
    const t = createConvexTest();
    const { restaurantId } = await seedRestaurant(t);

    const seen: string[] = [];
    registerSyncPolicy("TestFactHappened", "record-it", async (ctx, event) => {
      seen.push(event.fact);
      // A sync policy may write: here it appends a second, derived fact.
      await ctx.db.insert("domain_events", {
        restaurant_id: event.restaurant_id,
        aggregate_type: "test",
        aggregate_id: event.aggregate_id,
        fact: "DerivedFact",
        payload: null,
        payload_version: 1,
        actor: event.actor,
        occurred_at: event.occurred_at,
      });
    });

    const result = await t.run(async (ctx) =>
      emit(ctx as unknown as MutationCtx, {
        fact: "TestFactHappened",
        aggregateType: "test",
        aggregateId: "agg-1",
        restaurantId,
        payload: { amount_cents: 1250 },
        actor: systemActor("test"),
      })
    );

    expect(result.deduplicated).toBe(false);
    expect(result.syncPoliciesRun).toEqual(["record-it"]);
    expect(seen).toEqual(["TestFactHappened"]);

    const events = await t.run(async (ctx) =>
      ctx.db
        .query("domain_events")
        .withIndex("by_aggregate", (q) => q.eq("aggregate_type", "test").eq("aggregate_id", "agg-1"))
        .collect()
    );
    expect(events.map((e) => e.fact).sort()).toEqual(["DerivedFact", "TestFactHappened"]);
    const stored = events.find((e) => e.fact === "TestFactHappened")!;
    expect(stored.payload).toEqual({ amount_cents: 1250 });
    expect(stored.actor).toEqual({ kind: "system", source: "test" });
    expect(stored.restaurant_id).toBe(restaurantId);
  });

  it("rolls the whole mutation back when a synchronous policy throws", async () => {
    const t = createConvexTest();
    registerSyncPolicy("Fragile", "explode", async () => {
      throw new Error("policy failed");
    });

    await expect(
      t.run(async (ctx) =>
        emit(ctx as unknown as MutationCtx, {
          fact: "Fragile",
          aggregateType: "test",
          aggregateId: "agg-2",
          payload: null,
          actor: systemActor("test"),
        })
      )
    ).rejects.toThrow("policy failed");

    const events = await t.run(async (ctx) => ctx.db.query("domain_events").collect());
    expect(events).toHaveLength(0);
  });

  it("deduplicates by eventKey and runs nothing the second time", async () => {
    const t = createConvexTest();
    let runs = 0;
    registerSyncPolicy("Keyed", "count", async () => {
      runs += 1;
    });

    const fact = {
      fact: "Keyed",
      aggregateType: "order",
      aggregateId: "order-1",
      payload: null,
      actor: systemActor("test"),
      eventKey: "order:order-1:committed",
    };
    const first = await t.run(async (ctx) => emit(ctx as unknown as MutationCtx, fact));
    const second = await t.run(async (ctx) => emit(ctx as unknown as MutationCtx, fact));

    expect(first.deduplicated).toBe(false);
    expect(second.deduplicated).toBe(true);
    expect(second.eventId).toBe(first.eventId);
    expect(runs).toBe(1);
    const events = await t.run(async (ctx) => ctx.db.query("domain_events").collect());
    expect(events).toHaveLength(1);
  });

  it("schedules asynchronous policies after commit and records failures with a retry", async () => {
    // convex-test drives the scheduler with timers: fake them so runAfter(0)
    // fires deterministically and the 30 s retry stays pending.
    vi.useFakeTimers();
    const t = createConvexTest();
    const { restaurantId } = await seedRestaurant(t);

    let asyncRuns = 0;
    registerAsyncPolicy("Paid", "send-receipt", async () => {
      asyncRuns += 1;
    });
    registerAsyncPolicy("Paid", "flaky-notifier", async () => {
      throw new Error("smtp down");
    });

    const result = await t.run(async (ctx) =>
      emit(ctx as unknown as MutationCtx, {
        fact: "Paid",
        aggregateType: "order",
        aggregateId: "order-9",
        restaurantId,
        payload: { cents: 100 },
        actor: systemActor("test"),
      })
    );
    expect(result.asyncPoliciesScheduled.sort()).toEqual(["flaky-notifier", "send-receipt"]);
    // Nothing ran inside the emitting transaction.
    expect(asyncRuns).toBe(0);

    vi.runOnlyPendingTimers();
    await t.finishInProgressScheduledFunctions();

    expect(asyncRuns).toBe(1);
    const failures = await t.run(async (ctx) => ctx.db.query("policy_failures").collect());
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatchObject({
      fact: "Paid",
      policy: "flaky-notifier",
      status: "retrying",
      attempts: 1,
      last_error: "smtp down",
      restaurant_id: restaurantId,
    });
    expect(failures[0].next_attempt_at).toBeGreaterThan(failures[0].last_failed_at);
  });

  it("exposes registered policies for the contract suite", () => {
    registerSyncPolicy("X", "a", async () => {});
    registerAsyncPolicy("X", "b", async () => {});
    expect(listPolicies("X")).toEqual({ sync: ["a"], async: ["b"] });
    expect(listPolicies("Y")).toEqual({ sync: [], async: [] });
  });
});

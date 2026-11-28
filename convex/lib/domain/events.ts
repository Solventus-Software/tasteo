/**
 * Domain events: the single mechanism through which business facts leave an
 * aggregate and reach the policies that react to them.
 *
 * Spec: docs/domain/DOMAIN_SPEC.md, section 2 "Mechanism in Convex".
 *
 * - `emit` runs inside the mutation that produced the fact. It appends the
 *   fact to `domain_events`, runs every synchronous policy in the same
 *   transaction (so ledgers, stock, invoices and projections commit with the
 *   fact or not at all) and schedules every asynchronous policy.
 * - Synchronous policies must be bounded by the size of the fact (lines,
 *   ingredients), never by restaurant history. Anything else is asynchronous.
 * - Asynchronous policies run in `internal.domain.runAsyncPolicy`, which
 *   records failures in `policy_failures` and retries with backoff.
 * - Idempotency: pass `eventKey` for facts with a natural key. A repeated emit
 *   with the same key returns the existing event and runs nothing.
 *
 * Policies register at module load through `registerSyncPolicy` /
 * `registerAsyncPolicy`. Each bounded context registers its own policies in
 * `convex/lib/domain/<context>/policies.ts`, and `convex/lib/domain/index.ts`
 * imports all of them so a mutation that emits sees the full registry.
 */
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx } from "../../_generated/server";
import { internal } from "../../_generated/api";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Actor =
  | { kind: "user"; userId: Id<"users"> }
  | { kind: "guest"; sessionId: Id<"table_sessions"> }
  | { kind: "system"; source: string };

export const systemActor = (source: string): Actor => ({ kind: "system", source });

/** A fact as produced by an application service, before it is stored. */
export interface DomainFact<TName extends string = string, TPayload = unknown> {
  fact: TName;
  aggregateType: string;
  aggregateId: string;
  restaurantId?: Id<"restaurants">;
  payload: TPayload;
  /** Bump when the payload shape changes so replays can migrate. Default 1. */
  payloadVersion?: number;
  actor: Actor;
  occurredAt?: number;
  correlationId?: string;
  shiftId?: Id<"register_shifts">;
  /** Natural idempotency key. Same key twice = second emit is a no-op. */
  eventKey?: string;
}

export type StoredEvent = Doc<"domain_events">;

export type SyncPolicy = (ctx: MutationCtx, event: StoredEvent) => Promise<void>;
/** `meta.attempt` starts at 1 and grows with each retry of the same event. */
export type AsyncPolicy = (ctx: MutationCtx, event: StoredEvent, meta: { attempt: number }) => Promise<void>;

interface PolicyEntry<T> {
  name: string;
  handler: T;
}

interface Registry {
  sync: Map<string, PolicyEntry<SyncPolicy>[]>;
  async: Map<string, PolicyEntry<AsyncPolicy>[]>;
}

const registry: Registry = {
  sync: new Map(),
  async: new Map(),
};

export interface EmitResult {
  eventId: Id<"domain_events">;
  /** True when `eventKey` matched an existing event and nothing ran. */
  deduplicated: boolean;
  syncPoliciesRun: string[];
  asyncPoliciesScheduled: string[];
}

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

function addPolicy<T>(map: Map<string, PolicyEntry<T>[]>, fact: string, entry: PolicyEntry<T>) {
  const list = map.get(fact) ?? [];
  if (list.some((p) => p.name === entry.name)) {
    // Module re-evaluation (hot reload, tests) must not double-register.
    return;
  }
  list.push(entry);
  map.set(fact, list);
}

/**
 * Register a policy that must commit atomically with the fact.
 * `name` is unique per fact and appears in `policy_failures` and logs.
 */
export function registerSyncPolicy(fact: string, name: string, handler: SyncPolicy): void {
  addPolicy(registry.sync, fact, { name, handler });
}

/**
 * Register a policy that runs after commit in `internal.domain.runAsyncPolicy`.
 * It must be idempotent: it may run more than once for the same event.
 */
export function registerAsyncPolicy(fact: string, name: string, handler: AsyncPolicy): void {
  addPolicy(registry.async, fact, { name, handler });
}

/** Look up an async policy by fact and name. Used by the async runner. */
export function getAsyncPolicy(fact: string, name: string): AsyncPolicy | undefined {
  return registry.async.get(fact)?.find((p) => p.name === name)?.handler;
}

/** Introspection for tests and the contract suite (spec section 11). */
export function listPolicies(fact: string): { sync: string[]; async: string[] } {
  return {
    sync: (registry.sync.get(fact) ?? []).map((p) => p.name),
    async: (registry.async.get(fact) ?? []).map((p) => p.name),
  };
}

/** Test-only: clear the registry between suites. */
export function resetPolicyRegistryForTests(): void {
  registry.sync.clear();
  registry.async.clear();
}

// ---------------------------------------------------------------------------
// Emit
// ---------------------------------------------------------------------------

/**
 * Append a fact and run its policies. Call from an application service, never
 * from a screen-facing handler directly.
 *
 * Throws if a synchronous policy throws: the whole mutation rolls back, which
 * is the intended behavior (spec section 2, decision 3). Never wrap the call in
 * a try/catch that swallows the error.
 */
export async function emit<TName extends string, TPayload>(
  ctx: MutationCtx,
  fact: DomainFact<TName, TPayload>
): Promise<EmitResult> {
  if (fact.eventKey) {
    const existing = await ctx.db
      .query("domain_events")
      .withIndex("by_event_key", (q) => q.eq("event_key", fact.eventKey))
      .unique();
    if (existing) {
      return {
        eventId: existing._id,
        deduplicated: true,
        syncPoliciesRun: [],
        asyncPoliciesScheduled: [],
      };
    }
  }

  const occurredAt = fact.occurredAt ?? Date.now();
  const eventId = await ctx.db.insert("domain_events", {
    restaurant_id: fact.restaurantId,
    aggregate_type: fact.aggregateType,
    aggregate_id: fact.aggregateId,
    fact: fact.fact,
    payload: sanitizePayload(fact.payload),
    payload_version: fact.payloadVersion ?? 1,
    actor: fact.actor,
    occurred_at: occurredAt,
    correlation_id: fact.correlationId,
    shift_id: fact.shiftId,
    event_key: fact.eventKey,
  });

  const stored = (await ctx.db.get(eventId)) as StoredEvent;

  const syncPoliciesRun: string[] = [];
  for (const policy of registry.sync.get(fact.fact) ?? []) {
    await policy.handler(ctx, stored);
    syncPoliciesRun.push(policy.name);
  }

  const asyncPoliciesScheduled: string[] = [];
  for (const policy of registry.async.get(fact.fact) ?? []) {
    await ctx.scheduler.runAfter(0, internal.domain.runAsyncPolicy, {
      eventId,
      policy: policy.name,
      attempt: 1,
    });
    asyncPoliciesScheduled.push(policy.name);
  }

  return { eventId, deduplicated: false, syncPoliciesRun, asyncPoliciesScheduled };
}

/** Payloads must be plain JSON: no class instances, no undefined holes. */
function sanitizePayload(payload: unknown): unknown {
  if (payload === undefined) return null;
  return JSON.parse(JSON.stringify(payload));
}

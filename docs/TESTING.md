# Testing

Two Vitest projects are configured in `vitest.config.ts`.

| Project | Runtime | What it covers | Run |
|---|---|---|---|
| `unit` | jsdom | React components, hooks, pure helpers (`**/*.test.ts(x)`) | `pnpm test:unit` |
| `convex` | edge-runtime via `convex-test` | Backend functions executed against the real schema (`test/convex/**/*.test.ts`) | `pnpm test:convex` |

`pnpm test:run` runs both. CI runs typecheck, lint (including the domain write lint) and both projects.

## Backend tests (`convex` project)

The harness in `test/convex/harness.ts` boots `convex-test` with the real schema and every module under `convex/`. Tests call the same mutations and queries the app calls and assert on the documents they write. Nothing in a test re-implements production logic.

```ts
import { api } from "../../convex/_generated/api";
import { createConvexTest, seedRestaurant, seedItem, seedTable } from "./harness";

const t = createConvexTest();
const { restaurantId, owner } = await seedRestaurant(t, { inventory: true });
const { itemId } = await seedItem(t, restaurantId, { priceCents: 1250 });
const asOwner = t.withIdentity(owner.identity);
await asOwner.mutation(api.orders.create, { restaurantId, items: [{ menuItemId: itemId, quantity: 2 }] /* ... */ });
const orders = await t.run((ctx) => ctx.db.query("orders").collect());
```

Seed helpers insert documents directly (users are normally created only by the Clerk webhook). Domain-specific helpers live in `test/convex/helpers/`.

### Characterization tests

`test/convex/*.characterization.test.ts` pin the current behavior of the production-proven POS paths before the domain refactor. Assertions that pin a known defect carry a comment on the line above:

```ts
// KNOWN_DEFECT(D1): quick-sale payment does not deduct stock
expect(adjustments).toHaveLength(0);
```

When the defect is fixed, flip the assertion and remove the marker. A characterization test failing without a code change in that path means behavior drifted.

### Version pin

`convex-test` is pinned to `0.0.40`, the last release whose peer range includes `convex@1.31`. Newer releases require `convex@^1.32` (`0.0.45+`) or `^1.43` (`0.0.55+`) and fail with `Right-hand side of 'instanceof' is not an object` at the syscall boundary. Bump both together.

## Domain write lint

`node scripts/lint/domain-writes.mjs` enforces that writes to owned tables and state-machine fields happen only inside `convex/lib/domain/**`. It is a ratchet against `scripts/lint/domain-writes.baseline.json`: existing violations are allowed, new ones fail, and the baseline may only shrink (`--update-baseline` after moving writes into the domain layer, `--report` to list everything). `pnpm lint` runs it after `next lint`.

## Stress and latency

`scripts/stress/` drives a Convex deployment with realistic POS traffic. It reads the deployment URL from the env var named in each scenario file; point it at a dev deployment, never production. The p95 budgets it must respect are in `docs/domain/DOMAIN_SPEC.md` section 12.

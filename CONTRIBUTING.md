# Contributing

1. Follow the setup in [README.md](README.md) and create a branch.
2. Read [docs/domain/DOMAIN_SPEC.md](docs/domain/DOMAIN_SPEC.md) for the part you touch. Business facts are written by the application services in `convex/lib/domain/`, never directly from a handler; `pnpm lint` enforces it.
3. Add a test that runs the real function (see [docs/TESTING.md](docs/TESTING.md)).
4. Before opening a pull request run `pnpm typecheck && pnpm lint && pnpm test:run && pnpm build`.

Conventions

- Money is integer cents. Quantities of order lines are positive integers.
- Text shown to people is translated: `next-intl` in components, `msg()` from `lib/i18n/msg.ts` elsewhere.
- The register runs on old Android tablets. Do not add client dependencies or subscriptions to it, and keep `/dashboard/register` at or below the First Load JS budget in the domain spec.
- Never commit customer data, credentials or production document ids.

# Contributing

Thanks for helping build an open control plane for AI agents.

## Setup

```bash
pnpm install
cp .env.example .env
pnpm db:migrate
pnpm dev        # API (+embedded worker)
pnpm dev:web    # dashboard
```

Requirements: Node ≥ 20, pnpm 11, PostgreSQL, Redis (or `DATABASE_URL=pglite://memory` for local dev/tests).

## Workflow

1. Branch from `main`; keep changes focused and typed end-to-end (strict TypeScript, Zod at every boundary).
2. Respect module boundaries (`apps/api/src/modules/*`): no cross-module DB queries — call the owning module's service. PostgreSQL is the source of truth; Redis is infrastructure only.
3. Add/extend tests for behavior changes: unit (`*.unit.test.ts`) for domain logic, integration (`*.integration.test.ts`) for repositories/services/queues/WS. Don't use mocks as substitutes for critical integration paths.
4. Schema changes: edit `packages/database/src/schema.ts`, run `pnpm --filter @ao/database generate`, review the SQL, and make sure migrations apply on a fresh database.
5. Run the gates: `pnpm typecheck && pnpm test && pnpm build`.

## Style

- No business logic for a specific agent runtime in the core domain — put it in `packages/agent-adapters` or the SDK.
- Never log secrets; agent tokens are shown once and stored hashed.
- Security-sensitive changes (auth, credentials, approvals, dispatch) need tests and a note in the PR description.

By contributing you agree your work is licensed under AGPL-3.0, the license of this project.

# Agent Operations

Self-hosted, open-source **control plane for autonomous AI agents**: register agents on any machine, assign tasks, watch executions in real time, approve sensitive actions, and audit everything. Runtime-agnostic — agents connect **outbound** with per-agent credentials; no agent machine is exposed to the internet and there is no remote shell.

![stack](https://img.shields.io/badge/TypeScript-strict-blue) ![license](https://img.shields.io/badge/license-AGPL--3.0-green)

## Highlights

- **Agent registry** with capabilities, heartbeats, health/offline detection, credential rotation/revocation.
- **Tasks ≠ Runs**: a task is intent; a run is one execution attempt. Failed runs return the task to `todo` — never permanently failed.
- **Reliable dispatch**: PostgreSQL transactional outbox → BullMQ (Redis) → authenticated agent WebSocket. Idempotent jobs (`jobId = outboxId`), exponential backoff, deadline sweeper, no lost tasks during Redis outages (outbox rows stay unpublished).
- **Realtime**: typed, versioned, Zod-validated events with persisted sequence numbers; replay via `GET /events?after=<seq>` or WS `?after=`. Redis Pub/Sub fan-out for multi-instance.
- **Human approval workflows** for sensitive operations; RBAC (`admin|operator|viewer`) + per-project membership; audit log.
- **SDK + adapters**: guaranteed path is the TypeScript SDK over outbound WebSocket. Hermes / Claude Code adapters probe honestly and report `unsupported` instead of inventing control (see [docs/integrations.md](docs/integrations.md)).

## Documentation / Documentación

- **Usage guide:** [English](docs/usage.en.md) · [Español](docs/uso.es.md) — running the platform, connecting remote agents (any PC/VPS, outbound only), tasks, approvals, monitoring, troubleshooting.
- [API reference](docs/api.md) · [SDK guide](docs/sdk.md) · [Integrations](docs/integrations.md) · [Architecture](docs/architecture.md)

## Quick start (Docker)

```bash
cp .env.example .env   # set JWT_SECRET and AGENT_TOKEN_PEPPER
docker compose up --build
# web: http://localhost:5173  ·  api: http://localhost:3000/health
```

Register the first account (it becomes `admin`), create a project, register an agent (token shown once), then:

```bash
CONTROL_PLANE_URL=http://localhost:3000 AGENT_TOKEN=<agent-token> pnpm --filter @ao/example-agent start
```

Assign a task from the dashboard and watch it execute live.

## Local development (no Docker)

Requires Node ≥ 20, pnpm, PostgreSQL and Redis.

```bash
pnpm install
cp .env.example .env            # point DATABASE_URL / REDIS_URL at your services
pnpm db:migrate                 # applies packages/database/migrations/*.sql
pnpm dev                        # api on :3000 (embedded worker by default)
pnpm dev:web                    # web on :5173 (proxies /api and /ws)
```

> Restricted environments without a native PostgreSQL (e.g. proot) can use `DATABASE_URL=pglite://memory` — the same Drizzle schema/migrations run on embedded WASM PostgreSQL. Production should use real PostgreSQL.

## Architecture

Modular monolith (Fastify + Drizzle + PostgreSQL + Redis/BullMQ) with clear module boundaries, extractable later. React + Vite + Tailwind + TanStack (Query/Router) + Zustand frontend. See [docs/architecture.md](docs/architecture.md) for domain entities, event contracts, dispatch reliability and trade-offs, and [docs/api.md](docs/api.md) for the HTTP/WS API.

```
apps/api      Fastify modular monolith (auth, agents, projects, tasks, runs, activity, approvals, integrations…)
apps/worker   Outbox relay + BullMQ dispatch worker + sweepers
apps/web      Operational dashboard (dark, dense, responsive)
packages/     config · database (Drizzle schema+migrations) · contracts · event-schemas · sdk · agent-adapters · ui
examples/     custom-agent (SDK reference)
```

## Security notes

scrypt password hashing; short-lived JWT access tokens + rotating hashed refresh tokens; agent tokens shown once and stored hashed; rate limiting; WS auth; run-ownership checks on every agent report; secrets never logged. See [SECURITY.md](SECURITY.md).

## Testing

```bash
pnpm typecheck
pnpm test:unit          # domain/event/adapter/security units
pnpm test:integration   # full flow against real DB+Redis PGlite/pg: dispatch, SDK agent, approvals, rotation, deps, WS
pnpm check              # typecheck + tests + build
```

## Open source

AGPL-3.0 licensed. Contributions welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

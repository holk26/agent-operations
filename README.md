# Agent Operations

[![CI](https://github.com/holk26/agent-operations/actions/workflows/ci.yml/badge.svg)](https://github.com/holk26/agent-operations/actions/workflows/ci.yml)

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
- [Open-core boundary (EN/ES)](docs/open-core.md) · [Skills & MCP Library (EN/ES)](docs/library.md) · [Deployment on a VPS (EN/ES)](docs/deployment.md) · [MCP server (EN/ES)](docs/mcp.md) · [API reference](docs/api.md) · [SDK guide](docs/sdk.md) · [Integrations](docs/integrations.md) · [Architecture](docs/architecture.md)

## Quick start — zero config / arranque sin configurar nada

**Docker (one command / un solo comando):**

```bash
docker compose up --build        # nothing to configure; dev secrets are pre-set
# web: http://localhost:5173  ·  api: http://localhost:3000/health
```

**Local (no Docker, no database server needed / sin servidor de BD):**

```bash
pnpm setup   # creates .env with random secrets, installs deps, prepares the embedded DB
pnpm dev     # API (:3000) + dashboard (:5173) together — Ctrl-C stops both
```

Then, in both cases: register the first account (it becomes `admin`), create a project,
register an agent (token shown once), and run an agent anywhere:

```bash
CONTROL_PLANE_URL=http://localhost:3000 AGENT_TOKEN=<agent-token> pnpm --filter @ao/example-agent start
```

Assign a task from the dashboard and watch it execute live. Using Claude Code or another MCP
client? Copy [`.mcp.json.example`](.mcp.json.example) to your project and paste a token — see
[docs/mcp.md](docs/mcp.md).

> Production tip: set your own `JWT_SECRET` / `AGENT_TOKEN_PEPPER` in `.env` (Docker) or via
> `pnpm setup` (local, auto-generated), and use real PostgreSQL + Redis via `DATABASE_URL` /
> `REDIS_URL` when you scale beyond a single machine. The local default uses embedded
> PostgreSQL (PGlite) with the identical schema/migrations — no separate services required.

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

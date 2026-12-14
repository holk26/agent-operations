# Architecture

## Vision
Self-hosted, open-source control plane to observe, manage and coordinate autonomous AI agents regardless of runtime, framework or location. Agents connect **outbound** with per-agent credentials; no agent machine is exposed publicly and no unrestricted shell is offered.

## Principles (non-negotiable)
Modular monolith with domain boundaries; strict TS + Zod at every boundary; PostgreSQL is the source of truth; Redis only for queues/cache/pub-sub; reliable async processing via Transactional Outbox → BullMQ; runtime-agnostic core (adapters/SDK only know runtimes); security by default; no premature microservices; no fake functionality.

## Topology
```
Browser ──HTTPS/WS──▶ apps/api (Fastify, modular monolith)
                        │  ├─ modules: agents tasks projects runs activity events
                        │  │          integrations notifications users auth permissions
                        │  │          approvals billing-metrics
                        │  ├─ Outbox relay ──▶ BullMQ (Redis) ──▶ apps/worker
                        │  └─ WS fan-out (Redis Pub/Sub) ──▶ user dashboards
Agents ──outbound WS/HTTPS (agent token)──▶ apps/api
PostgreSQL ◀── Drizzle ── apps/api, apps/worker
Redis ◀── BullMQ queues, pub/sub, rate-limit counters
```

## Domain entities
User ─< ProjectMember >─ Project ─< Task ─< TaskDependency, TaskComment, TaskAttachment
Task ─< AgentRun (attempt) ─< ActivityEvent ; Agent ─< AgentRun, AgentCredential, AgentCapability, Heartbeat
Task ─< Approval ; OutboxEvent (dispatch) ; Notification ; AuditLog ; RefreshToken ; Integration

**Task ≠ Run.** A Task is intent; an AgentRun is one execution attempt. A failed run never permanently fails its task (task returns to Todo/Inbox unless cancelled). An agent may have only one non-terminal run unless `allow_concurrent` is explicitly set on the agent.

Task statuses: `inbox backlog todo in_progress blocked in_review completed cancelled`.
Run statuses: `queued dispatched acknowledged running blocked pending_approval completed failed cancelled timed_out`.

## Event contracts (versioned, Zod-validated)
`agent.connected|disconnected|heartbeat|status_changed`, `task.created|assigned|progress|blocked|completed|status_changed`, `run.started|failed|completed|acknowledged`, `activity.created`, `approval.requested|approved|rejected`, `notification.created`. Every event: `{id, seq, type, version:1, occurredAt, projectId?, actor:{kind,id}, payload}`. `seq` is a persisted monotonic sequence (activity_events identity) enabling replay via `GET /events?after=<seq>` and WS `?after=`. Dashboards receive incremental events only.

## Dispatch reliability
1. Assign task (tx): update task + insert `outbox_events(task.assigned)` + create AgentRun(`queued`).
2. Relay polls outbox (SELECT … FOR UPDATE SKIP LOCKED), enqueues BullMQ job `jobId=outboxId` (idempotent), marks published.
3. Worker delivers `task.dispatch` frame over the agent's outbound WS (Redis pub/sub routes it to the API/worker instance holding the socket). Agent ACKs → run `acknowledged/running`.
4. Progress/completion reported via WS frames or REST (`/agent/runs/:id/*`, agent-token auth, run-ownership checked).
5. Retries: BullMQ exponential backoff (5 attempts); exhausted → run `failed`, dead-letter inspection via `GET /runs?status=failed` + outbox row retained. Redis outage ⇒ outbox rows stay unpublished and relay retries — **no lost tasks**. Timeouts: sweeper marks runs past `deadline_at` as `timed_out` and cancels dispatch.

## SDK & adapters
`packages/sdk` `AgentClient{connect, reportStatus, reportProgress, completeTask, failTask, onDispatch}` over WS with heartbeat, reconnect backoff and Zod-validated frames. `packages/agent-adapters` defines `AgentAdapter{probe(), dispatch(), cancel()}`; `GenericHttpAdapter` is the reference; Hermes and Claude Code adapters probe their documented local/remote HTTP surfaces and report `unsupported` capabilities honestly rather than fabricating control (see docs/integrations.md).

## Security
scrypt password hashing; short-lived HS256 JWT access tokens + rotating hashed refresh tokens; agent tokens shown once, stored as SHA-256 hashes, rotatable/revocable; RBAC (`admin|operator|viewer`) + per-project membership; rate limiting; WS auth (ticket/token, project-scoped); audit log on sensitive mutations; replay protection via token rotation, run-ownership checks and idempotency keys (`Idempotency-Key` header on dispatch/report endpoints is honoured via run state checks); secrets never logged.

## Risks & trade-offs
- Modular monolith in one deployable keeps ops simple; module boundaries (no cross-module DB queries — services call other modules' services) allow extraction later.
- BullMQ needs Redis; mitigated by outbox (Postgres truth).
- WS held by API instance ⇒ Redis pub/sub fan-out for multi-instance; single-instance works without it.
- Hermes/Claude Code have no stable remote-control API ⇒ adapters are probe-based and capability-gated (honest `unsupported`), generic SDK is the guaranteed path.
- Email/password only for v1 (no OAuth provider lock-in); refresh rotation limits theft window.

## Phase plan
1. Foundation/infra/DB/auth · 2. Agent registry/credentials/heartbeats · 3. Tasks · 4. Execution/dispatch/queues · 5. Realtime/activity · 6. Dashboard · 7. SDK/adapters · 8. Hardening/tests/docs/deploy. Each phase ends with typecheck + tests + migration verification.

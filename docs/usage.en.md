# Agent Operations — Usage Guide (English)

Control plane for observing, assigning work to, and coordinating distributed AI agents — from any machine, runtime, or network.

> Spanish version: [uso.es.md](uso.es.md) · API reference: [api.md](api.md) · SDK: [sdk.md](sdk.md) · Architecture: [architecture.md](architecture.md)

## 1. Concepts

| Concept | Meaning |
|---|---|
| **Project** | Grouping and permission boundary for tasks, agents and activity. |
| **Task** | *What* needs to be done. Statuses: `inbox → backlog → todo → in_progress → blocked/in_review → completed/cancelled`. |
| **Agent** | A registered runtime on some machine (another PC, a VPS, a home mini-PC…). |
| **Run** | One *execution attempt* of a task by an agent. A failed run never permanently fails its task — the task returns to `todo` for reassignment or retry. |
| **Approval** | Human gate required before a sensitive task/action executes. |

An agent may have only **one active run** unless `allowConcurrent` is enabled for that agent.

## 2. Run the platform

### Option A — Docker (recommended for a VPS)

```bash
cp .env.example .env          # set long random JWT_SECRET and AGENT_TOKEN_PEPPER
docker compose up --build
# web: http://localhost:5173 · api: http://localhost:3000/health
```

Put Caddy/nginx with TLS in front of the `web` service (host root) so both `/api` and `/ws` and `/agent/ws` are reachable over HTTPS/WSS from the internet. The bundled `apps/web/nginx.conf` already proxies API and WebSockets for the compose setup.

### Option B — Local development

Requires Node ≥ 20, pnpm, PostgreSQL and Redis:

```bash
pnpm install
cp .env.example .env          # point DATABASE_URL / REDIS_URL at your services
pnpm db:migrate
pnpm dev                      # API on :3000 (embedded worker by default)
pnpm dev:web                  # dashboard on :5173
```

> Restricted environments without a native PostgreSQL can use `DATABASE_URL=pglite://memory` (same schema/migrations on embedded PostgreSQL). Use real PostgreSQL in production.

First account to register becomes `admin`; later accounts are `viewer`. Promote users from **Settings** (admins only).

## 3. Connect an agent (from anywhere)

Agents connect **outbound** — no inbound ports on the agent's machine, no VPN, NAT-friendly:

```
Agent machine (anywhere with internet)
   └─ outbound WSS ──► https://your-domain/agent/ws  (agent token)
```

1. In the dashboard go to **Agents → Register agent**. The agent token is shown **once** — copy it now; only its hash is stored.
2. On the agent's machine, run the SDK example or your own agent:

```bash
CONTROL_PLANE_URL=https://your-domain AGENT_TOKEN=<agent-token> \
  pnpm --filter @ao/example-agent start
```

`CONTROL_PLANE_URL` must be reachable from the agent's network. `http://localhost:3000` only works when the agent runs on the same machine as the API.

3. The agent appears as **online** in the dashboard (heartbeat every 15 s by default in the SDK). If it stops beating for `AGENT_OFFLINE_AFTER_SEC` (default 45 s) it is marked **offline**.

### Write your own agent (TypeScript SDK)

```ts
import { AgentClient } from "@agent-operations/sdk";

const agent = new AgentClient({
  endpoint: process.env.CONTROL_PLANE_URL!,   // https://… — SDK upgrades to wss://
  token: process.env.AGENT_TOKEN!,
  heartbeatMs: 15_000,
  handler: async (task, client) => {
    await client.reportProgress({ taskId: task.taskId, progress: 45, message: "Analyzing documentation" });
    // … do the work with your runtime (Hermes, Claude Code, your own code) …
    return { summary: "Task completed successfully" };   // auto-completes the run
  },
});

await agent.connect();                 // outbound WS, auto-reconnect with backoff
await agent.reportStatus("working");   // explicit heartbeat/status
// manual completion: await agent.completeTask({ taskId, result: { summary } })
```

Throwing inside the handler fails that **run**; the task returns to `todo`.

### Hermes and Claude Code

Neither exposes a stable remote-dispatch API. Run the SDK sidecar next to them on the same machine (see [integrations.md](integrations.md)); the bundled adapters only dispatch if an operator wrapper implements the generic HTTP contract below. There is **never** shell access.

### Generic HTTP agents (alternative)

Register the agent with a `webhookUrl`. The platform then calls, with `Authorization: Bearer <agent-token>`:

- `GET {webhook}/health` → `{ version?, capabilities? }`
- `POST {webhook}/dispatch` `{runId, taskId, title, description}` → `{ accepted, reason? }`
- `POST {webhook}/cancel` `{runId}`

This requires the agent endpoint to be reachable from the platform (e.g. a VPS with a public address). Behind home NAT, use the WebSocket SDK instead.

## 4. Work with tasks

1. **Projects** page → create a project (you become a member; add teammates under project members).
2. **Tasks** page → create a task (title, project, priority, optional due date/tags). Use *subtasks* (`parentId`) to break work down and *dependencies* to order it — assignment is blocked until dependencies are `completed`, and cycles are rejected.
3. To execute it, open the task → select an agent → **Assign & dispatch**. The platform creates a run and a transactional-outbox event; the worker (BullMQ/Redis) delivers it to the agent over its authenticated connection. You will see progress live.
4. Move the card through the Kanban (or use the list view) as work advances. Add comments and attachments (metadata links to files in your storage) from the task detail.
5. **My Tasks** = tasks assigned to you as a user; **Agent Tasks** filter shows an agent's queue.

Statuses and priorities are enforced: illegal transitions return `409`, assignments to a busy agent (without `allowConcurrent`) return `409`, and stale edits are caught by optimistic concurrency (`version`).

### Approvals

Tasks created with `approvalRequired` create a pending approval when the agent acknowledges them. Decide in **Settings → Pending approvals** (or `POST /approvals/:id/approve|reject`). Agents can also request approval mid-run (`approval_requested`). Approved runs resume; rejected runs become `blocked` with the reason recorded.

## 5. Monitor operations

- **Overview** — totals: online/working/idle/offline agents, active tasks, failed runs, recent activity.
- **Agents** — status, heartbeat age, runtime/version, capabilities, current run; rotate a credential (`Agents → Rotate credential`) or revoke it (admin) — the old token stops working immediately.
- **Runs** — every attempt: timestamps, progress, errors, result summary, token usage and cost when the agent reports them. Cancel a live run from here.
- **Activity** — the unified, sequenced timeline; filter by event type and replay missed events with `?after=<seq>`.
- **Settings → Token usage & cost** — aggregate input/output tokens and USD cost across runs.

## 6. Quick API tour (curl)

```bash
API=http://localhost:3000

# first user = admin
TOKEN=$(curl -s $API/auth/register -H 'content-type: application/json' \
  -d '{"email":"you@example.com","password":"a-long-password","name":"You"}' | jq -r .accessToken)

PROJECT=$(curl -s $API/projects -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"name":"Core"}' | jq -r .id)

# register an agent — token is shown only here
curl -s $API/agents -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"name":"worker-1","runtimeType":"generic","capabilities":["code"]}'

TASK=$(curl -s $API/tasks -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d "{\"projectId\":\"$PROJECT\",\"title\":\"Do the thing\"}" | jq -r .id)

# assign + dispatch to the agent id returned above
curl -s $API/tasks/$TASK/assign -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"agentId":"<agent-id>"}'
```

Full reference: [api.md](api.md).

## 7. Security essentials

- Set long random `JWT_SECRET` and `AGENT_TOKEN_PEPPER`; terminate TLS in front of the API for internet-facing deployments.
- Agent tokens are shown once, stored hashed, rotatable and revocable per agent.
- Report endpoints enforce **run ownership**: an agent can only report on its own runs.
- Enable `approvalRequired` for sensitive tasks; every sensitive mutation lands in the audit log (`GET /audit`, admins).
- The platform never offers unrestricted remote shell access to agents.

## 8. Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| Agent stays **offline** | `CONTROL_PLANE_URL` unreachable from that network, wrong token (rotated/revoked?), or SDK not running. Check the token under Agents → rotate if unsure. |
| Assignment returns `409` "already has an active run" | Agent is busy; wait for the run to finish, cancel it, or enable `allowConcurrent` on the agent. |
| Assignment returns `409` dependency blocked | One of the task's dependencies is not `completed` yet. |
| WS `unauthorized` | JWT expired (dashboard) or agent token rotated/revoked. Re-login / issue a new agent token. |
| Task created but agent never receives it | Agent offline: the dispatch retries with backoff and the task stays queued in PostgreSQL (outbox) — it is not lost during Redis outages. Bring the agent online or cancel/reassign the run. |
| Viewer cannot create projects/tasks | Roles: `viewer` is read-only. An admin promotes users in **Settings**, or add them as project members with operator role. |

## Teams & invitations

Projects have members with a **project role**: `admin` (manage team + everything),
`operator` (create/assign/edit work), or `viewer` (read-only — enforced by the API,
even if their global account role is higher). Global `admin`s bypass project roles.

- **Manage a team:** Projects page → open a project's **Team** panel: see members with
  emails and roles, change roles, remove people, or invite by email.
- **Invite by email:** if the person already has an account they join immediately;
  otherwise you get a one-time invite code to share — they register with that email
  and accept from **Settings → Team invitations** (or `POST /invitations/accept` with the code).
- **My tasks:** toggle in Tasks to see only what is assigned to you. Assignments to you
  also create a **notification** (Settings → Notifications).
- The first account to register becomes global `admin`; promote people in Settings → Users.

## 9. Development & tests

```bash
pnpm typecheck
pnpm test:unit          # domain logic, event contracts, adapters, security
pnpm test:integration   # full flow: dispatch, SDK agent, approvals, rotation, WS
pnpm test:e2e           # Playwright (dashboard smoke flow)
pnpm check              # typecheck + tests + build
```

See [architecture.md](architecture.md) for the design and trade-offs behind this system.

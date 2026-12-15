# API reference

Base URL: `http://localhost:3000`. All bodies JSON. Errors: `{ "error": string, "issues"?: ZodIssue[] }` with proper HTTP status (400 validation, 401 auth, 403 role/project, 404, 409 conflict/cycle/transition, 429 rate limit).

## Auth (users)

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/auth/register` | public | First user becomes `admin`; later users `viewer`. Returns `{accessToken,user}` + refresh cookie |
| POST | `/auth/login` | public | Same shape |
| POST | `/auth/refresh` | refresh cookie/body | Rotating: old refresh token is revoked |
| POST | `/auth/logout` | cookie | Revokes refresh token |
| GET | `/auth/me` | user | |
| GET/PATCH | `/users`, `/users/:id` | admin | List / set role+name |

Roles: `admin > operator > viewer`. Project membership additionally gates project-scoped resources (`403` if not a member; admins bypass).

## Projects

`POST/GET /projects`, `GET/PATCH/DELETE /projects/:id` (delete admin), `GET/POST /projects/:id/members`, `DELETE /projects/:id/members/:userId`.

## Agents

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/agents` | operator+ | Returns `{…, token}` — **shown once**, stored hashed |
| GET | `/agents`, `/agents/:id` | user | Includes capabilities + current run |
| PATCH/DELETE | `/agents/:id` | operator+ / admin | Delete disables the agent |
| POST | `/agents/:id/credentials/rotate` | operator+ | Revokes old credentials, returns new token once |
| POST | `/agents/:id/credentials/revoke` | admin | |
| GET | `/agents/:id/heartbeats`, `/agents/:id/runs` | user | History |
| POST | `/agent/heartbeat` | agent token | `{status?, currentRunId?}` |
| PUT | `/agent/capabilities` | agent token | Replace declared capabilities |
| PATCH | `/agent/me` | agent token | Self-describe (name/version/host/env) |

Agent status is derived from heartbeats: `online|working|idle` while fresh, `offline` after `AGENT_OFFLINE_AFTER_SEC` (default 45s) without heartbeat, `disabled` when revoked by an admin.

## Tasks

`POST /tasks` (operator+): `{projectId,title,description?,priority,status?,dueAt?,parentId?,tags[],assigneeUserId?,assigneeAgentId?,approvalRequired}` — assigning an agent at creation dispatches immediately.
`GET /tasks?projectId&status&assigneeAgentId&mine&parentId&search`, `GET /tasks/:id` (with subtasks, dependencies, runs), `PATCH /tasks/:id` (validated transitions + optimistic `version`), `DELETE /tasks/:id` (soft), `POST /tasks/:id/cancel`.

Statuses: `inbox backlog todo in_progress blocked in_review completed cancelled`.

- `POST /tasks/:id/assign {agentId|userId}` — agent assignment creates an `AgentRun(queued)` + outbox event **in one transaction**, enforces: agent not disabled, no conflicting active run unless `allowConcurrent`, all dependencies `completed`. Returns the task with `.run`.
- Subtasks: `parentId` on create, `GET /tasks/:id/subtasks`.
- Dependencies: `POST/GET /tasks/:id/dependencies {dependsOnTaskId}`, `DELETE /tasks/:id/dependencies/:depId` (cycle-checked).
- Comments/attachments: `GET/POST /tasks/:id/comments`, `GET/POST /tasks/:id/attachments {name,url,mimeType?,sizeBytes?}` (metadata; store files in object storage and link).
- `GET /tasks/:id/runs` via task detail; all runs: `GET /runs?status&taskId&agentId`, `GET /runs/:id`, `POST /runs/:id/cancel` (operator+; notifies agent).

## Agent execution reporting (agent-token auth)

Run ownership is enforced: an agent can only report on its own runs (`403` otherwise).

`POST /agent/runs/:id/ack|progress|complete|fail|blocked|approval-requested`

### Agent-to-agent collaboration (agent token)

| Method | Path | Purpose |
|---|---|---|
| GET | `/agent/directory` | Peer agents (status, runtime, capabilities) + projects |
| GET | `/agent/tasks` | Shared tasks (`projectId`, `status`, `assigneeAgentId`, `parentId` filters) |
| GET | `/agent/tasks/:id` | Task detail with subtasks, dependencies and runs |
| POST | `/agent/tasks` | Create a delegated task/subtask (`parentId` must be in the same project); dispatches if `assigneeAgentId` is set |
| POST | `/agent/tasks/:id/assign` | Assign an existing task to a peer agent (`{agentId}`) |
| GET/POST | `/agent/tasks/:id/comments` | Read / post task comments (`{body}`, 1..20000 chars) |

When a subtask with `parentId` completes, its `resultSummary` is automatically posted as a comment on the parent task (handoff back to the delegator) and emitted as `activity.created`. Concurrency (`409` if busy and not `allowConcurrent`), `approvalRequired`, and run ownership rules apply identically to human-created assignments.
progress: `{progress 0..100, message?, tokenUsage?{inputTokens,outputTokens,costUsd}}` · complete: `{resultSummary,tokenUsage?,output?}` · fail: `{error}` (task returns to `todo`) · blocked: `{reason}` (task → `blocked`).

## Approvals

`GET /approvals?status=pending`, `POST /approvals/:id/approve|reject {reason?}` (operator+). Approval moves the run `pending_approval → acknowledged` (approved) or `blocked` (rejected) and notifies the agent over WS. Tasks with `approvalRequired` create a pending approval on agent ACK instead of starting execution.

## Events / activity / overview / metrics

- `GET /events?after=<seq>&projectId&type&actorId&limit` and alias `GET /activity` — persisted, sequenced (`seq` monotonic), versioned events: `{id,seq,type,version:1,occurredAt,projectId,actor,payload}`. Types: `agent.connected|disconnected|heartbeat|status_changed`, `task.created|assigned|progress|blocked|completed|status_changed`, `run.started|failed|completed|acknowledged`, `approval.requested|approved|rejected`, `activity.created`, `notification.created`.
- `GET /overview` — agent/task/run counts.
- `GET /metrics/tokens` — aggregate token usage & cost, run outcomes.
- `GET /notifications`, `PATCH /notifications/:id/read`, `GET /audit` (admin).

## Integrations

`POST/GET /integrations {agentId?,type,name,config,enabled}`, `POST /integrations/:id/probe` → adapter probe `{reachable,version?,capabilities,notes}`. Types: `generic|hermes|claude-code`.

## WebSockets

- **Dashboard**: `GET /ws?token=<userJWT>&after=<seq>` — receives incremental `DomainEvent`s, project-scoped; `after` replays missed events first. Send `{type:"ping"}` → `{type:"pong"}`.
- **Agent**: `GET /agent/ws` with `Authorization: Bearer <agentToken>`. Server→agent: `task.dispatch{runId,taskId,title,description,requestId}`, `task.cancel`, `approval.decision`, `ping`. Agent→server: `heartbeat|ack|progress|blocked|approval_requested|complete|fail` (all Zod-validated, see `@ao/event-schemas`). Reconnect with backoff is handled by the SDK.

## Health

`GET /health` → `{status,uptime,ts,db,redis}`.

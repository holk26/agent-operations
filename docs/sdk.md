# SDK (`@agent-operations/sdk`) and agent adapters

## TypeScript SDK

Register an agent in the dashboard/API (`POST /agents`) — the token is shown **once**. Then:

```ts
import { AgentClient } from "@agent-operations/sdk";

const agent = new AgentClient({
  endpoint: process.env.CONTROL_PLANE_URL!,   // e.g. http://localhost:3000
  token: process.env.AGENT_TOKEN!,
  heartbeatMs: 15_000,
  handler: async (task, client) => {
    await client.reportProgress({ taskId: task.taskId, progress: 45, message: "Analyzing documentation" });
    // ... do the work with your runtime ...
    return { summary: "Task completed successfully" }; // auto-completes the run
  },
});

await agent.connect();              // outbound WS, auto-reconnect with backoff
await agent.reportStatus("working"); // heartbeat with status
// manual completion: await agent.completeTask({ taskId, result: { summary } })
```

The SDK sends the per-run `ack` automatically before invoking your handler, validates every frame with Zod (`@ao/event-schemas`), and reconnects if the socket drops. Throwing inside the handler fails the run (the task returns to `todo` for reassignment — it is never permanently failed).

See `examples/custom-agent` for a runnable reference agent.

## Generic HTTP agents

Agents that cannot hold a WebSocket can register a `webhookUrl`. The platform then uses the generic adapter contract:

- `GET  {webhook}/health` → `{ version?, capabilities? }`
- `POST {webhook}/dispatch` `{runId,taskId,title,description}` → `{accepted:boolean, reason?}` (Bearer token = the agent token if configured)
- `POST {webhook}/cancel` `{runId}`

Unreachable agents are retried by BullMQ with exponential backoff; after exhausting attempts the run is `failed` and the task returns to `todo`.

## Hermes & Claude Code

Neither runtime exposes a stable remote dispatch API, so their adapters (`@ao/agent-adapters`) probe configured endpoints and only dispatch if an operator wrapper implements the generic HTTP contract above; otherwise they report `capabilities: []` with guidance. The recommended bridge is running the SDK next to the runtime. See [integrations.md](integrations.md). No adapter ever falls back to shell access.

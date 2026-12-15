# Integrations — capabilities investigated

The core platform is runtime-agnostic. Adapters must never invent control a runtime does not expose.

## Generic custom agents (guaranteed path)
Any agent that can open an outbound WebSocket (or HTTPS) and present an agent token can use `@agent-operations/sdk`: connect, heartbeat, receive `task.dispatch`, ack, report progress, complete/fail. This is the reference integration and is covered by SDK + contract tests.

## Hermes Agent (Nous Research)
Hermes runs locally/gateway-style on the user's machine; it does not offer a public, stable remote task-dispatch API suitable for unsupervised control. The Hermes adapter therefore:
- probes a configured endpoint (`GET /health` / gateway status) and reports reachability + version when present;
- declares `dispatch: unsupported` unless the endpoint implements the platform's generic HTTP dispatch contract (`POST /dispatch` receiving a signed task envelope, `POST /cancel`);
- never falls back to shell access.
Operators typically run the platform SDK sidecar (or `examples/custom-agent`) next to Hermes to bridge tasks in.

## Muse Code (Meta)
Muse Code is a local coding CLI. It runs headless one-shot prompts via `muse exec "<prompt>"` (and `--json` / `--prompt-file`), and serves local stdio protocols via `muse serve` (MSP) and `muse acp` (ACP) — neither is a remote task-dispatch API. The Muse adapter probes honestly and only dispatches via the generic HTTP contract when an operator wrapper implements it. On a machine that already has Muse Code, run the SDK sidecar with `AGENT_COMMAND='muse exec --disable-approval "$TASK_PROMPT"'`. Muse Code can also consume remote MCP servers (`streamable_http` with URL + headers) once the platform exposes an HTTP MCP endpoint.

## Contract
```ts
interface AgentAdapter {
  readonly type: "generic" | "hermes" | "claude-code" | "muse";
  probe(config): Promise<AdapterProbe>; // {reachable, version?, capabilities, notes}
  dispatch(config, envelope): Promise<{accepted:boolean; reason?:string}>;
  cancel(config, runId): Promise<{accepted:boolean; reason?:string}>;
}
```
See `packages/agent-adapters`.

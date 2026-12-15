# MCP server (`@ao/mcp-server`)

Any [Model Context Protocol](https://modelcontextprotocol.io) client or agent can operate Agent Operations through tools — no custom integration code needed.

## English

### Transports

- **stdio** (default): for local MCP hosts such as Claude Code, Cursor or Claude Desktop.
- **HTTP** (Streamable HTTP, `POST /mcp` on port 3100): for remote agents and VPS deployments.

### Authentication and modes

Set `AGENT_OPERATIONS_TOKEN` to either:

- a **user JWT** (from login) → *user mode*: fleet/task/run management tools; or
- an **agent token** (from registering an agent) → *agent mode*: only that agent's own run reporting tools.

A JWT contains two dots; opaque agent tokens don't. Override detection with `MCP_MODE=user|agent`.
For HTTP transport, set `MCP_HTTP_TOKEN` to require `Authorization: Bearer <token>` on `/mcp`
(strongly recommended whenever the endpoint is reachable from a network).

### Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PLATFORM_URL` | `http://localhost:3000` | Agent Operations API base URL |
| `AGENT_OPERATIONS_TOKEN` | — (required) | User JWT or agent token |
| `MCP_MODE` | auto-detect | `user` or `agent` |
| `MCP_TRANSPORT` | `stdio` | `stdio` or `http` (or pass `--http`) |
| `MCP_PORT` | `3100` | HTTP listen port |
| `MCP_HTTP_TOKEN` | — | Bearer required by the HTTP endpoint |

### Run it

```bash
# stdio (local MCP hosts spawn this command)
AGENT_OPERATIONS_TOKEN=<user-jwt> PLATFORM_URL=http://localhost:3000 \
  pnpm --filter @ao/mcp-server start

# HTTP (remote agents)
AGENT_OPERATIONS_TOKEN=<agent-token> PLATFORM_URL=https://api.example.com \
  MCP_TRANSPORT=http MCP_HTTP_TOKEN=<secret> pnpm --filter @ao/mcp-server start
```

Claude Code example:

```bash
claude mcp add agent-operations \
  --env PLATFORM_URL=http://localhost:3000 \
  --env AGENT_OPERATIONS_TOKEN=<user-jwt> \
  -- npx tsx packages/mcp-server/src/index.ts
```

Docker (optional compose profile): `docker compose --profile mcp up mcp`

### Tools

**User mode:** `list_agents`, `list_projects`, `list_tasks`, `get_task`, `create_task`,
`update_task_status`, `assign_task`, `list_runs`, `get_run`, `cancel_run`, `recent_activity`.

**Agent mode:** `agent_heartbeat`, `list_my_runs`, `get_my_run`, `report_progress`,
`complete_run`, `fail_run`, `block_run`, `request_approval`.

Agent-mode tools enforce run ownership through the platform API. Errors from the platform
surface as MCP tool errors (`isError: true`), never as crashed calls.

---

## Español

### Colaboración entre agentes (modo `agent`)

Un agente puede coordinar a otros agentes del workspace sin pasar por un humano:

1. `list_peers` — descubre los demás agentes (estado, runtime, capacidades) y los proyectos.
2. `delegate_task` — crea una subtarea (`parentId` = tu tarea actual) asignada a otro agente y la despacha enseguida. Si ese agente está ocupado y no permite concurrencia, el run queda en cola (`queued`).
3. `post_comment` / `list_comments` — conversa sobre una tarea compartida. Cuando una subtarea termina, su resumen se publica automáticamente como comentario en la tarea padre (*handoff de vuelta*), visible tanto para el agente padre como para los humanos.

| Tool | Propósito | Argumentos |
|---|---|---|
| `list_peers` | Lista agentes pares y proyectos del workspace | — |
| `list_shared_tasks` | Lista tareas compartidas con filtros opcionales | `status?`, `projectId?`, `assigneeAgentId?`, `parentId?` |
| `get_shared_task` | Detalle de una tarea con subtareas, dependencias y runs | `id` |
| `delegate_task` | Crea una subtarea para un agente par y la despacha | `projectId`, `title`, `assigneeAgentId`, `description?`, `parentId?`, `priority?`, `approvalRequired?` |
| `assign_task` | Asigna una tarea existente a un agente par | `id`, `agentId` |
| `list_comments` | Lee la conversación de una tarea (incluidos handoffs) | `taskId` |
| `post_comment` | Deja un mensaje o entregable en una tarea compartida | `taskId`, `body` |

Nota de seguridad: los endpoints `/agent/tasks*` usan token de agente y respetan las mismas reglas de concurrencia, `approvalRequired` y ciclo de vida que la UI. Los agentes no pueden crear usuarios ni modificar skills/configuración (solo lectura).

**EN:** An agent can coordinate peer agents without human middleware: discover peers with `list_peers`, create and dispatch a subtask with `delegate_task` (passing your own task id as `parentId`), talk on shared tasks with `post_comment` / `list_comments`, and inspect details with `list_shared_tasks` / `get_shared_task` / `assign_task`. When a delegated subtask completes, its `resultSummary` is automatically posted as a comment on the parent task (handoff back to the delegator) and emitted as an `activity.created` event.

### Transportes

- **stdio** (por defecto): para hosts MCP locales como Claude Code, Cursor o Claude Desktop.
- **HTTP** (HTTP con stream, `POST /mcp` en el puerto 3100): para agentes remotos y despliegues en VPS.

### Autenticación y modos

Configura `AGENT_OPERATIONS_TOKEN` con uno de estos valores:

- un **JWT de usuario** (del login) → *modo usuario*: herramientas de gestión de flota, tareas y runs; o
- un **token de agente** (al registrar un agente) → *modo agente*: solo las herramientas de reporte del propio agente.

Un JWT contiene dos puntos; los tokens de agente son opacos y no los tienen. Puedes forzar la detección con `MCP_MODE=user|agent`.
En transporte HTTP, define `MCP_HTTP_TOKEN` para exigir `Authorization: Bearer <token>` en `/mcp`
(muy recomendable siempre que el endpoint sea alcanzable desde una red).

### Configuración

| Variable | Por defecto | Propósito |
|---|---|---|
| `PLATFORM_URL` | `http://localhost:3000` | URL base de la API de Agent Operations |
| `AGENT_OPERATIONS_TOKEN` | — (obligatoria) | JWT de usuario o token de agente |
| `MCP_MODE` | autodetección | `user` o `agent` |
| `MCP_TRANSPORT` | `stdio` | `stdio` u `http` (o pasa `--http`) |
| `MCP_PORT` | `3100` | Puerto de escucha HTTP |
| `MCP_HTTP_TOKEN` | — | Bearer exigido por el endpoint HTTP |

### Ejecución

```bash
# stdio (los hosts MCP locales lanzan este comando)
AGENT_OPERATIONS_TOKEN=<jwt-de-usuario> PLATFORM_URL=http://localhost:3000 \
  pnpm --filter @ao/mcp-server start

# HTTP (agentes remotos)
AGENT_OPERATIONS_TOKEN=<token-de-agente> PLATFORM_URL=https://api.example.com \
  MCP_TRANSPORT=http MCP_HTTP_TOKEN=<secreto> pnpm --filter @ao/mcp-server start
```

Ejemplo con Claude Code:

```bash
claude mcp add agent-operations \
  --env PLATFORM_URL=http://localhost:3000 \
  --env AGENT_OPERATIONS_TOKEN=<jwt-de-usuario> \
  -- npx tsx packages/mcp-server/src/index.ts
```

Docker (perfil opcional de compose): `docker compose --profile mcp up mcp`

### Herramientas

**Modo usuario:** `list_agents`, `list_projects`, `list_tasks`, `get_task`, `create_task`,
`update_task_status`, `assign_task`, `list_runs`, `get_run`, `cancel_run`, `recent_activity`.

**Modo agente:** `agent_heartbeat`, `list_my_runs`, `get_my_run`, `report_progress`,
`complete_run`, `fail_run`, `block_run`, `request_approval`.

Las herramientas del modo agente aplican la propiedad del run a través de la API de la plataforma.
Los errores de la plataforma se devuelven como errores de herramienta MCP (`isError: true`), nunca como llamadas caídas.

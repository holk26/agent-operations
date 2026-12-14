# Agent Operations — Guía de uso (Español)

Plataforma de control para observar, asignar trabajo y coordinar agentes de IA distribuidos, desde cualquier máquina, runtime o red.

> Versión en inglés: [usage.en.md](usage.en.md) · Referencia de API: [api.md](api.md) · SDK: [sdk.md](sdk.md) · Arquitectura: [architecture.md](architecture.md)

## 1. Conceptos

| Concepto | Significado |
|---|---|
| **Proyecto** | Agrupación y límite de permisos para tareas, agentes y actividad. |
| **Tarea** | *Qué* hay que hacer. Estados: `inbox → backlog → todo → in_progress → blocked/in_review → completed/cancelled`. |
| **Agente** | Un runtime registrado en alguna máquina (otro PC, un VPS, un mini-PC en casa…). |
| **Run** | Un *intento de ejecución* de una tarea por un agente. Un run fallido nunca marca la tarea como fallida para siempre: la tarea vuelve a `todo` para reasignarla o reintentarla. |
| **Aprobación** | Puerta humana requerida antes de ejecutar una tarea/acción sensible. |

Un agente puede tener un solo **run activo** salvo que tenga activado `allowConcurrent`.

## 2. Ejecutar la plataforma

### Opción A — Docker (recomendado para un VPS)

```bash
cp .env.example .env          # pon un JWT_SECRET y un AGENT_TOKEN_PEPPER largos y aleatorios
docker compose up --build
# web: http://localhost:5173 · api: http://localhost:3000/health
```

Pon Caddy/nginx con TLS delante del servicio `web` (raíz del host) para que `/api`, `/ws` y `/agent/ws` sean accesibles por HTTPS/WSS desde internet. El `apps/web/nginx.conf` incluido ya hace de proxy de la API y de los WebSockets en el setup de compose.

### Opción B — Desarrollo local

Requiere Node ≥ 20, pnpm, PostgreSQL y Redis:

```bash
pnpm install
cp .env.example .env          # apunta DATABASE_URL / REDIS_URL a tus servicios
pnpm db:migrate
pnpm dev                      # API en :3000 (worker embebido por defecto)
pnpm dev:web                  # dashboard en :5173
```

> En entornos restringidos sin PostgreSQL nativo puedes usar `DATABASE_URL=pglite://memory` (mismo esquema y migraciones sobre PostgreSQL embebido). En producción usa PostgreSQL real.

La primera cuenta registrada pasa a ser `admin`; las siguientes son `viewer`. Un admin puede promover usuarios en **Settings**.

## 3. Conectar un agente (desde cualquier sitio)

Los agentes se conectan **hacia fuera** — sin puertos entrantes en la máquina del agente, sin VPN, compatibles con NAT:

```
Máquina del agente (en cualquier lugar con internet)
   └─ WSS saliente ──► https://tu-dominio/agent/ws  (token del agente)
```

1. En el dashboard ve a **Agents → Register agent**. El token del agente se muestra **una sola vez**: cópialo ahora; solo se guarda su hash.
2. En la máquina del agente, ejecuta el agente de ejemplo o el tuyo:

```bash
CONTROL_PLANE_URL=https://tu-dominio AGENT_TOKEN=<token-del-agente> \
  pnpm --filter @ao/example-agent start
```

`CONTROL_PLANE_URL` debe ser alcanzable desde la red del agente. `http://localhost:3000` solo funciona si el agente corre en la misma máquina que la API.

3. El agente aparece como **online** en el dashboard (heartbeat cada 15 s por defecto en el SDK). Si deja de latir durante `AGENT_OFFLINE_AFTER_SEC` (45 s por defecto) pasa a **offline**.

### Escribe tu propio agente (SDK TypeScript)

```ts
import { AgentClient } from "@agent-operations/sdk";

const agent = new AgentClient({
  endpoint: process.env.CONTROL_PLANE_URL!,   // https://… — el SDK lo pasa a wss://
  token: process.env.AGENT_TOKEN!,
  heartbeatMs: 15_000,
  handler: async (task, client) => {
    await client.reportProgress({ taskId: task.taskId, progress: 45, message: "Analizando la documentación" });
    // … haz el trabajo con tu runtime (Hermes, Claude Code, tu propio código) …
    return { summary: "Tarea completada correctamente" };   // completa el run automáticamente
  },
});

await agent.connect();                 // WS saliente, reconexión automática con backoff
await agent.reportStatus("working");   // heartbeat/estado explícito
// completar manualmente: await agent.completeTask({ taskId, result: { summary } })
```

Si el handler lanza un error, falla ese **run**; la tarea vuelve a `todo`.

### Hermes y Claude Code

Ninguno de los dos expone una API remota estable de despacho. Ejecuta el sidecar del SDK junto a ellos en la misma máquina (ver [integrations.md](integrations.md)); los adaptadores incluidos solo despachan si un wrapper del operador implementa el contrato HTTP genérico siguiente. **Nunca** hay acceso por shell.

### Agentes HTTP genéricos (alternativa)

Registra el agente con un `webhookUrl`. La plataforma llamará, con `Authorization: Bearer <token-del-agente>`:

- `GET {webhook}/health` → `{ version?, capabilities? }`
- `POST {webhook}/dispatch` `{runId, taskId, title, description}` → `{ accepted, reason? }`
- `POST {webhook}/cancel` `{runId}`

Esto requiere que el endpoint del agente sea alcanzable desde la plataforma (p. ej. un VPS con dirección pública). Detrás de un NAT doméstico usa el SDK por WebSocket.

## 4. Trabajar con tareas

1. Página **Projects** → crea un proyecto (quedas como miembro; añade compañeros en los miembros del proyecto).
2. Página **Tasks** → crea una tarea (título, proyecto, prioridad, fecha límite y tags opcionales). Usa *subtareas* (`parentId`) para dividir el trabajo y *dependencias* para ordenarlo: la asignación se bloquea hasta que las dependencias estén `completed`, y se rechazan los ciclos.
3. Para ejecutarla, abre la tarea → selecciona un agente → **Assign & dispatch**. La plataforma crea un run y un evento de outbox transaccional; el worker (BullMQ/Redis) lo entrega al agente por su conexión autenticada. Verás el progreso en vivo.
4. Mueve la tarjeta por el Kanban (o usa la vista de lista) a medida que avanza el trabajo. Añade comentarios y adjuntos (enlaces/metadatos a ficheros de tu almacenamiento) desde el detalle de la tarea.
5. **My Tasks** = tareas asignadas a ti como usuario; el filtro **Agent Tasks** muestra la cola de un agente.

Los estados y prioridades se validan: las transiciones ilegales devuelven `409`, la asignación a un agente ocupado (sin `allowConcurrent`) devuelve `409`, y las ediciones obsoletas se detectan con concurrencia optimista (`version`).

### Aprobaciones

Las tareas creadas con `approvalRequired` generan una aprobación pendiente cuando el agente las confirma (ack). Decide en **Settings → Pending approvals** (o `POST /approvals/:id/approve|reject`). Los agentes también pueden pedir aprobación a mitad de ejecución (`approval_requested`). Si se aprueba, el run continúa; si se rechaza, pasa a `blocked` con el motivo registrado.

## 5. Monitorizar la operación

- **Overview** — totales: agentes online/working/idle/offline, tareas activas, runs fallidos, actividad reciente.
- **Agents** — estado, antigüedad del heartbeat, runtime/versión, capacidades, run actual; rota una credencial (**Agents → Rotate credential**) o revócala (admin): el token antiguo deja de funcionar al instante.
- **Runs** — cada intento: timestamps, progreso, errores, resumen de resultado, tokens usados y coste cuando el agente los reporta. Cancela un run en vivo desde aquí.
- **Activity** — la línea temporal unificada y secuenciada; filtra por tipo de evento y reproduce eventos perdidos con `?after=<seq>`.
- **Settings → Token usage & cost** — tokens de entrada/salida y coste en USD agregados de todos los runs.

## 6. Tour rápido de API (curl)

```bash
API=http://localhost:3000

# el primer usuario = admin
TOKEN=$(curl -s $API/auth/register -H 'content-type: application/json' \
  -d '{"email":"you@example.com","password":"una-password-larga","name":"You"}' | jq -r .accessToken)

PROJECT=$(curl -s $API/projects -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"name":"Core"}' | jq -r .id)

# registra un agente — el token solo se muestra aquí
curl -s $API/agents -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"name":"worker-1","runtimeType":"generic","capabilities":["code"]}'

TASK=$(curl -s $API/tasks -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d "{\"projectId\":\"$PROJECT\",\"title\":\"Haz la cosa\"}" | jq -r .id)

# asigna y despacha al id de agente devuelto arriba
curl -s $API/tasks/$TASK/assign -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"agentId":"<id-del-agente>"}'
```

Referencia completa: [api.md](api.md).

## 7. Seguridad esencial

- Pon un `JWT_SECRET` y un `AGENT_TOKEN_PEPPER` largos y aleatorios; termina TLS delante de la API en despliegues expuestos a internet.
- Los tokens de agente se muestran una vez, se guardan hasheados, y son rotables y revocables por agente.
- Los endpoints de reporte validan la **propiedad del run**: un agente solo puede reportar sobre sus propios runs.
- Activa `approvalRequired` en las tareas sensibles; toda mutación sensible queda en el audit log (`GET /audit`, admins).
- La plataforma nunca ofrece acceso por shell remoto sin restricciones a los agentes.

## 8. Solución de problemas

| Síntoma | Causa probable / arreglo |
|---|---|
| El agente se queda **offline** | `CONTROL_PLANE_URL` inalcanzable desde esa red, token incorrecto (¿rotado/revocado?) o el SDK no está corriendo. Revisa el token en Agents y rótalo si dudas. |
| La asignación devuelve `409` "already has an active run" | El agente está ocupado; espera a que termine el run, cancélalo o activa `allowConcurrent` en el agente. |
| La asignación devuelve `409` por dependencia bloqueada | Alguna dependencia de la tarea aún no está `completed`. |
| WS `unauthorized` | JWT caducado (dashboard) o token de agente rotado/revocado. Vuelve a iniciar sesión / emite un token nuevo. |
| Tarea creada pero el agente nunca la recibe | Agente offline: el dispatch reintenta con backoff y la tarea queda en cola en PostgreSQL (outbox) — no se pierde durante caídas de Redis. Enciende el agente o cancela/reasigna el run. |
| Un viewer no puede crear proyectos/tareas | Roles: `viewer` es solo lectura. Un admin promueve usuarios en **Settings**, o añádelos como miembros del proyecto con rol operator. |

## Equipos e invitaciones

Los proyectos tienen miembros con un **rol de proyecto**: `admin` (gestiona el equipo y todo),
`operator` (crea/asigna/edita trabajo) o `viewer` (solo lectura — lo aplica la API,
aunque el rol global de la cuenta sea superior). Los `admin` globales tienen acceso total.

- **Gestionar un equipo:** página Projects → abre el panel **Team** de un proyecto: ves
  miembros con emails y roles, cambias roles, quitas personas o invitas por email.
- **Invitar por email:** si la persona ya tiene cuenta se une al instante; si no, recibes
  un código de invitación único para compartir — se registra con ese email y acepta desde
  **Settings → Team invitations** (o `POST /invitations/accept` con el código).
- **My tasks:** interruptor en Tasks para ver solo lo asignado a ti. Las asignaciones a tu
  nombre también crean una **notificación** (Settings → Notifications).
- La primera cuenta registrada pasa a ser `admin` global; promociona a personas en Settings → Users.

## 9. Desarrollo y tests

```bash
pnpm typecheck
pnpm test:unit          # lógica de dominio, contratos de eventos, adaptadores, seguridad
pnpm test:integration   # flujo completo: dispatch, agente SDK, aprobaciones, rotación, WS
pnpm test:e2e           # Playwright (flujo básico del dashboard)
pnpm check              # typecheck + tests + build
```

Consulta [architecture.md](architecture.md) para el diseño y las decisiones detrás del sistema.

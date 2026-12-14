# Skills & MCP Library — centralized catalog

## English

With many agents, skills and MCP servers end up scattered: nobody knows what exists, what version, or which one fits a job. The **Library** is the single catalog the whole fleet reads from.

### Skills

A **skill** is a versioned, reusable instruction bundle (markdown an agent fetches and follows):

- `GET /skills` — catalog list (category/tag filters). `GET /skills/:slug[?version=x]` — full content of the latest (or requested) version.
- `POST /skills` / `POST /skills/:slug/versions` — publish (operators/admins only, from the Library page or API).
- Every publish is a new immutable version; agents can pin `?version=` for reproducibility.

### MCP servers

An **MCP server entry** is a connection template: transport (`stdio` command or `http` URL), arguments, required environment variables (names only — never secrets), tags and description.

- `GET /mcp-servers`, `GET /mcp-servers/:slug` — templates agents copy into their MCP client config.
- In the dashboard, **Library → MCP servers → Config for my client** generates the exact `.mcp.json` snippet.

### How agents discover them

1. **MCP tools** (either mode): `list_skills`, `get_skill`, `list_mcp_servers`, `get_mcp_server`.
2. **SDK**: `agent.listSkills()`, `await agent.getSkill("code-review")`, `agent.listMcpServers()`, `agent.getMcpServer("filesystem")`.
3. **REST** with an agent token: `GET /skills`, `GET /mcp-servers`.

Reads work with a user JWT **or** an agent token; writes require an operator/admin user.
Three example skills and three MCP templates are seeded automatically on first use.

---

## Español

Con muchos agentes, las skills y los servidores MCP acaban dispersos: nadie sabe qué hay, qué versión, ni qué encaja con cada trabajo. La **Library** es el catálogo único que lee toda la flota.

### Skills

Una **skill** es un paquete de instrucciones reutilizable y versionado (markdown que un agente obtiene y sigue):

- `GET /skills` — lista del catálogo (filtros por categoría/tag). `GET /skills/:slug[?version=x]` — contenido completo de la última versión (o la pedida).
- `POST /skills` / `POST /skills/:slug/versions` — publicar (solo operadores/admins, desde la página Library o la API).
- Cada publicación es una versión inmutable nueva; los agentes pueden fijar `?version=` para reproducibilidad.

### Servidores MCP

Una **entrada de servidor MCP** es una plantilla de conexión: transporte (comando `stdio` o URL `http`), argumentos, variables de entorno requeridas (solo nombres — nunca secretos), tags y descripción.

- `GET /mcp-servers`, `GET /mcp-servers/:slug` — plantillas que los agentes copian a su configuración de cliente MCP.
- En el dashboard, **Library → MCP servers → Config for my client** genera el snippet `.mcp.json` exacto.

### Cómo los descubren los agentes

1. **Tools MCP** (en ambos modos): `list_skills`, `get_skill`, `list_mcp_servers`, `get_mcp_server`.
2. **SDK**: `agent.listSkills()`, `await agent.getSkill("code-review")`, `agent.listMcpServers()`, `agent.getMcpServer("filesystem")`.
3. **REST** con token de agente: `GET /skills`, `GET /mcp-servers`.

La lectura funciona con JWT de usuario **o** token de agente; la escritura exige usuario operator/admin.
Tres skills de ejemplo y tres plantillas MCP se siembran automáticamente en el primer uso.

# Open-core boundary / Frontera open-core

## English — decision (2026-12-14)

Agent Operations is **AGPL-3.0** so the core can be self-hosted by anyone, while a future
hosted SaaS can be built on the same codebase without a third party offering the identical
service as a closed product.

### Open (this repository, AGPL-3.0)

- Control plane: API, worker, dashboard, database schema and migrations.
- Agent SDK (`@agent-operations/sdk`), example agents and runtime sidecars.
- MCP server and tools, Skills & MCP Library catalog.
- Adapters (probe-based: Hermes, Claude Code, generic HTTP).
- Docker deployment, backups/upgrade tooling and documentation.

### Candidates for a paid SaaS (outside this repository, until decided otherwise)

- Multi-tenant organizations at scale, plan limits and billing (Stripe).
- SSO/OIDC and 2FA.
- Advanced audit retention/export and compliance reporting.
- Managed notifications (email/SMS/WhatsApp/Slack delivery), managed backups.
- Per-project budgets and cost controls as a hosted feature.

### Contribution terms

No CLA for now: contributions are inbound under AGPL-3.0 (inbound = outbound).
If a future SaaS feature needs different terms, that decision will be documented here
*before* code is written, and issues for organizations/billing will only be created after it.

---

## Español — decisión (2026-12-14)

Agent Operations es **AGPL-3.0** para que cualquiera pueda auto-alojarlo, mientras un futuro
SaaS alojado puede construirse sobre la misma base sin que un tercero ofrezca el mismo
servicio como producto cerrado.

### Abierto (este repositorio, AGPL-3.0)

- Control plane: API, worker, dashboard, esquema de BD y migraciones.
- SDK de agentes (`@agent-operations/sdk`), agentes de ejemplo y sidecars por runtime.
- Servidor MCP y tools, catálogo Library de Skills y MCPs.
- Adaptadores (basados en probe: Hermes, Claude Code, HTTP genérico).
- Despliegue Docker, herramientas de backup/upgrade y documentación.

### Candidatos a SaaS de pago (fuera de este repositorio, hasta nueva decisión)

- Organizaciones multi-tenant en serio, límites por plan y billing (Stripe).
- SSO/OIDC y 2FA.
- Retención/exportación avanzada de auditoría y reporting de compliance.
- Notificaciones gestionadas (email/SMS/WhatsApp/Slack), backups gestionados.
- Presupuestos por proyecto y control de costes como feature alojada.

### Términos de contribución

Sin CLA por ahora: las contribuciones entran bajo AGPL-3.0 (inbound = outbound).
Si una futura feature SaaS necesitara otros términos, se documentaría aquí *antes* de
escribir código, y las issues de organizaciones/billing solo se crearán tras esa decisión.

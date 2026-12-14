# Deployment on a VPS — production guide (EN/ES)

## English

Yes — the platform is designed to run on a VPS with Docker Compose. This guide hardens the defaults for a public deployment.

### Architecture on the VPS

```
Internet ──HTTPS──► Caddy (host, TLS) ──► 127.0.0.1:5173 ──► web (nginx SPA + /api + WS proxy)
                                              │
                        internal Docker network only (no host ports):
                        api:3000 · worker · postgres:5432 · redis:6379 · mcp:3100 (loopback)
```

Only ports **80/443** (and SSH) need to be open on the VPS firewall. PostgreSQL, Redis and the API publish **no host ports**.

### 1. Prepare secrets (never skip)

```bash
cp .env.example .env
# set long random values (openssl rand -hex 32):
JWT_SECRET=...
AGENT_TOKEN_PEPPER=...
POSTGRES_PASSWORD=...
CORS_ORIGIN=https://agentops.example.com
```

The development defaults in `docker-compose.yml` exist only so `docker compose up` works for a first look — **change every secret before exposing it to the internet.**

### 2. Start the stack

```bash
docker compose up -d --build
docker compose ps            # postgres/redis/api/worker/web should be up (restart: unless-stopped)
curl -s http://localhost:3000/health   # via compose network exec if needed: docker compose exec api wget -qO- http://localhost:3000/health
```

### 3. Put TLS in front

Point your domain's DNS (A/AAAA) at the VPS, install Caddy on the host, copy
[`deploy/Caddyfile.example`](../deploy/Caddyfile.example) to `/etc/caddy/Caddyfile`
(replace the domain), reload Caddy. Caddy obtains and renews Let's Encrypt certificates
automatically. The web container already sends security headers
(CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`) and forwards
`X-Forwarded-For/Proto`; the API trusts proxies only when `TRUST_PROXY=true`
(set in compose) so per-IP rate limiting sees real client IPs.

### 4. Firewall (example with ufw)

```bash
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw enable
# Do NOT open 3000, 3100, 5432 or 6379.
```

### 5. First use

Open `https://your-domain`, register the first account (it becomes `admin`), create a
project, register agents (tokens shown once), and connect agents from anywhere via the
outbound WebSocket SDK or MCP (see [mcp.md](mcp.md)). Agent machines need **no open ports**.

### 6. Updates and backups

```bash
git pull && docker compose up -d --build   # rolling update; volumes keep your data
# Backup database:
docker compose exec postgres pg_dump -U ao agent_ops > backup-$(date +%F).sql
# Restore:
docker compose exec -T postgres psql -U ao agent_ops < backup-YYYY-MM-DD.sql
```

### Security posture (summary)

- Passwords: scrypt. Sessions: short-lived JWT + rotating, hashed refresh tokens (`Secure` cookie in production).
- Agent tokens: shown once, stored hashed, rotatable/revocable; disabled agents are rejected everywhere.
- Dispatch: transactional outbox → BullMQ; no lost tasks during Redis outages. Run ownership enforced on every agent report.
- SSRF guard: agent `webhookUrl` values pointing at loopback/private/link-local/metadata addresses are rejected.
- Rate limiting on the API (stricter on auth), Helmet headers on the API, CSP/security headers in nginx, request logs redact `Authorization` and URLs (tokens).
- Containers run as the unprivileged `node` user; PostgreSQL/Redis/API are unreachable from the host network namespace except through the published web port.
- Human approval gates for sensitive tasks; audit log for sensitive mutations.
- MCP over HTTP: set `MCP_HTTP_TOKEN` and publish it only via your TLS proxy (compose binds it to loopback by default).

---

## Español

Sí — la plataforma está diseñada para correr en un VPS con Docker Compose. Esta guía endurece los valores por defecto para una publicación pública.

### Arquitectura en el VPS

```
Internet ──HTTPS──► Caddy (host, TLS) ──► 127.0.0.1:5173 ──► web (nginx SPA + proxy /api + WS)
                                              │
                        solo red interna de Docker (sin puertos del host):
                        api:3000 · worker · postgres:5432 · redis:6379 · mcp:3100 (loopback)
```

Solo deben estar abiertos los puertos **80/443** (y SSH) en el firewall del VPS. PostgreSQL, Redis y la API **no publican puertos**.

### 1. Prepara los secretos (nunca lo saltes)

```bash
cp .env.example .env
# pon valores largos y aleatorios (openssl rand -hex 32):
JWT_SECRET=...
AGENT_TOKEN_PEPPER=...
POSTGRES_PASSWORD=...
CORS_ORIGIN=https://agentops.example.com
```

Los valores de desarrollo por defecto en `docker-compose.yml` existen solo para que `docker compose up` funcione en una primera prueba: **cambia todos los secretos antes de exponerlo a internet.**

### 2. Arranca el stack

```bash
docker compose up -d --build
docker compose ps
curl -s http://localhost:3000/health   # o vía exec: docker compose exec api wget -qO- http://localhost:3000/health
```

### 3. Pon TLS delante

Apunta el DNS de tu dominio (A/AAAA) al VPS, instala Caddy en el host, copia
[`deploy/Caddyfile.example`](../deploy/Caddyfile.example) a `/etc/caddy/Caddyfile`
(sustituye el dominio) y recarga Caddy. Caddy obtiene y renueva certificados Let's Encrypt
automáticamente. El contenedor web ya envía cabeceras de seguridad
(CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`) y reenvía
`X-Forwarded-For/Proto`; la API solo confía en proxies cuando `TRUST_PROXY=true`
(definido en compose) para que el rate-limit por IP vea las IPs reales.

### 4. Firewall (ejemplo con ufw)

```bash
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw enable
# No abras 3000, 3100, 5432 ni 6379.
```

### 5. Primer uso

Abre `https://tu-dominio`, registra la primera cuenta (se convierte en `admin`), crea un
proyecto, registra agentes (tokens mostrados una sola vez) y conecta agentes desde
cualquier lugar vía el SDK WebSocket saliente o MCP (ver [mcp.md](mcp.md)).
Las máquinas de los agentes **no necesitan ningún puerto abierto**.

### 6. Actualizaciones y copias de seguridad

```bash
git pull && docker compose up -d --build   # actualización continua; los volúmenes conservan los datos
docker compose exec postgres pg_dump -U ao agent_ops > backup-$(date +%F).sql
docker compose exec -T postgres psql -U ao agent_ops < backup-AAAA-MM-DD.sql
```

### Postura de seguridad (resumen)

- Contraseñas: scrypt. Sesiones: JWT de corta vida + refresh tokens rotatorios hasheados (cookie `Secure` en producción).
- Tokens de agente: mostrados una vez, guardados hasheados, rotables y revocables; los agentes deshabilitados son rechazados en todas partes.
- Dispatch: outbox transaccional → BullMQ; sin pérdida de tareas durante caídas de Redis. Propiedad del run verificada en cada reporte del agente.
- Guardia SSRF: se rechazan los `webhookUrl` de agentes que apuntan a loopback/privadas/link-local/metadatos.
- Rate limiting en la API (más estricto en auth), cabeceras Helmet en la API, cabeceras CSP/de seguridad en nginx, logs con `Authorization` y URLs redactadas (tokens).
- Los contenedores corren como el usuario sin privilegios `node`; PostgreSQL/Redis/API no son alcanzables desde la red del host salvo por el puerto web publicado.
- Aprobación humana para tareas sensibles; audit log de mutaciones sensibles.
- MCP por HTTP: define `MCP_HTTP_TOKEN` y publícalo solo a través de tu proxy TLS (compose lo ata a loopback por defecto).

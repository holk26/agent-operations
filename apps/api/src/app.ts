import Fastify from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import helmet from "@fastify/helmet";
import multipart from "@fastify/multipart";
import websocket from "@fastify/websocket";
import cookie from "@fastify/cookie";
import { EventEmitter } from "node:events";
import { loadEnv, type Env } from "@ao/config";
import { createDb, runMigrations, type DbHandle } from "@ao/database";
import type { Ctx } from "./lib/context.js";
import { registerAuth } from "./modules/auth/routes.js";
import { registerProjects } from "./modules/projects/routes.js";
import { registerAgents } from "./modules/agents/routes.js";
import { registerTasks } from "./modules/tasks/routes.js";
import { registerActivity } from "./modules/activity/routes.js";
import { registerApprovals } from "./modules/approvals/routes.js";
import { registerLibrary } from "./modules/library/routes.js";
import { registerWs } from "./lib/ws.js";
import { relayOutboxOnce, makeQueue, startQueueWorker, sweepTimeoutsAndOffline } from "./lib/dispatch.js";
import Redis from "ioredis";
export async function buildApp(opts: { env?: Partial<Env> & Record<string, unknown>; dbh?: DbHandle; migrate?: boolean; embedWorker?: boolean } = {}) {
  const env: Env = { ...loadEnv(), ...(opts.env as any) };
  if (!env.REDIS_URL?.trim()) env.REDIS_URL = undefined;
  const dbh = opts.dbh ?? (await createDb(env.DATABASE_URL));
  if (opts.migrate !== false) await runMigrations(dbh);
  const app = Fastify({ trustProxy: env.TRUST_PROXY, logger: env.LOG_LEVEL !== "silent" && env.NODE_ENV !== "test" ? { level: env.LOG_LEVEL, redact: { paths: ["req.headers.authorization", "req.url", "res.headers[\"set-cookie\"]"], censor: "[Redacted]" } } : false });
  app.decorate("ctx", undefined as any);
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(multipart, { limits: { fileSize: env.ATTACHMENT_MAX_MB * 1024 * 1024, files: 1 } });
  await app.register(cookie);
  await app.register(cors, { origin: env.CORS_ORIGIN.split(","), credentials: true });
  await app.register(rateLimit, { global: true, max: env.RATE_LIMIT_MAX, timeWindow: "1 minute" });
  await app.register(websocket);
  let redis: Redis | undefined; let publisher: Redis | undefined;
  if (env.REDIS_URL) { try { redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: false }); publisher = redis.duplicate(); await Promise.race([redis.ping(), new Promise((_, rej) => setTimeout(() => rej(new Error("redis timeout")), 2000))]); } catch { redis = undefined; publisher = undefined; } }
  const ctx: Ctx = { env, dbh, get db() { return dbh.db; }, redis, publisher, bus: new EventEmitter(), agentSockets: new Map(), userSockets: new Set(), startedAt: new Date() } as Ctx;
  let queue: any; let worker: any; let relayTimer: any; let sweepTimer: any;
  if (redis) { try { queue = makeQueue(redis as any); } catch { queue = undefined; } }
  (app as any).ctx = ctx; (ctx as any).queue = queue;
  app.get("/health", async () => ({ status: "ok", uptime: process.uptime(), ts: new Date().toISOString(), db: dbh.kind, redis: !!redis }));
  app.get("/", async () => ({ name: "agent-operations", version: "0.1.0", docs: "/docs" }));
  await registerAuth(app, ctx); await registerProjects(app, ctx); await registerAgents(app, ctx); await registerTasks(app, ctx); await registerActivity(app, ctx); await registerApprovals(app, ctx); await registerLibrary(app, ctx);
  await registerWs(app, ctx);
  app.setErrorHandler((err: any, _req, reply) => {
    const status = err.statusCode ?? (err.name === "ZodError" ? 400 : 500);
    if (status >= 500) app.log.error(err);
    reply.status(status).send({ error: err.message, ...(err.issues ? { issues: err.issues } : {}) });
  });
  if (opts.embedWorker !== false && env.EMBED_WORKER === "1") {
    const tick = async () => { try { await relayOutboxOnce(ctx, queue); } catch (e) { app.log.error(e); } };
    await tick();
    relayTimer = setInterval(tick, 1500);
    sweepTimer = setInterval(() => sweepTimeoutsAndOffline(ctx).catch(() => {}), 15000);
    if (queue && redis) { try { worker = startQueueWorker(ctx, queue, redis as any); } catch {} }
  }
  app.addHook("onClose", async () => { clearInterval(relayTimer); clearInterval(sweepTimer); try { await worker?.close(); } catch {} try { await queue?.close(); } catch {} try { await (ctx as any)._redisSub?.quit(); } catch {} try { await redis?.quit(); } catch {} try { await publisher?.quit(); } catch {} });
  return { app, ctx, dbh, closeDb: async () => { if (!opts.dbh) await dbh.close(); } };
}

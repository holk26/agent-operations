import { EventEmitter } from "node:events";
import Redis from "ioredis";
import { loadEnv } from "@ao/config";
import { createDb } from "@ao/database";
// Relative import of the API's dispatch infrastructure (shared modular core).
// In a multi-service deployment this package is extracted first (see docs/architecture.md).
import { relayOutboxOnce, makeQueue, startQueueWorker, sweepTimeoutsAndOffline } from "../../api/src/lib/dispatch.js";
const env = loadEnv();
const dbh = await createDb(env.DATABASE_URL);
const redis = env.REDIS_URL ? new Redis(env.REDIS_URL, { maxRetriesPerRequest: null }) : undefined;
const ctx: any = { env, dbh, get db() { return dbh.db; }, redis, publisher: redis?.duplicate(), bus: new EventEmitter(), agentSockets: new Map(), userSockets: new Set(), startedAt: new Date() };
const queue = redis ? makeQueue(redis as any) : undefined;
const worker = redis ? startQueueWorker(ctx, queue!, redis as any) : undefined;
console.log(`[worker] started redis=${!!redis} queue=${!!queue}`);
const relay = setInterval(() => relayOutboxOnce(ctx, queue).catch((e) => console.error(e)), 1500);
const sweep = setInterval(() => sweepTimeoutsAndOffline(ctx).catch(() => {}), 15000);
process.on("SIGTERM", async () => { clearInterval(relay); clearInterval(sweep); await worker?.close().catch(() => {}); await queue?.close().catch(() => {}); await dbh.close().catch(() => {}); process.exit(0); });

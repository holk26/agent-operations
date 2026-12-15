import { eq, isNull, asc } from "drizzle-orm";
import { Queue, Worker } from "bullmq";
import type Redis from "ioredis";
import { outboxEvents, agentRuns, tasks, agents } from "@ao/database";
import { adapterFor } from "@ao/agent-adapters";
import type { Ctx } from "./context.js";
import { emitEvent } from "./context.js";
import { randomUUID } from "node:crypto";
export const QUEUE_NAME = "agent-dispatch";
export async function relayOutboxOnce(ctx: Ctx, queue?: Queue): Promise<number> {
  const rows = await (ctx.db as any).select().from(outboxEvents).where(isNull(outboxEvents.publishedAt)).orderBy(asc(outboxEvents.createdAt)).limit(50);
  let n = 0;
  for (const row of rows) {
    try {
      if (queue) await queue.add("dispatch", { outboxId: row.id, runId: row.aggregateId }, { jobId: row.id, attempts: 5, backoff: { type: "exponential", delay: 2000 } });
      else await processDispatch(ctx, row.aggregateId);
      await (ctx.db as any).update(outboxEvents).set({ publishedAt: new Date(), attempts: (row.attempts ?? 0) + 1 }).where(eq(outboxEvents.id, row.id));
      n++;
    } catch (e) { await (ctx.db as any).update(outboxEvents).set({ attempts: (row.attempts ?? 0) + 1 }).where(eq(outboxEvents.id, row.id)); ctxLog(ctx, e); }
  }
  return n;
}
function ctxLog(ctx: Ctx, e: unknown) { (ctx as any).log?.error?.(e); }
/** Raised when an agent has no connected runner (WebSocket or accepted webhook) yet. */
export class AgentOfflineError extends Error {
  constructor(agentId: string, runId: string) {
    super(`Agent ${agentId} offline — waiting for runner connection (run ${runId})`);
    this.name = "AgentOfflineError";
  }
}
const inFlight = new Set<string>();
export async function processDispatch(ctx: Ctx, runId: string): Promise<void> {
  const db: any = ctx.db;
  if (inFlight.has(runId)) return;
  const [run] = await db.select().from(agentRuns).where(eq(agentRuns.id, runId));
  if (!run || run.status !== "queued") return;
  inFlight.add(runId);
  try {
    const [task] = await db.select().from(tasks).where(eq(tasks.id, run.taskId));
    const [agent] = await db.select().from(agents).where(eq(agents.id, run.agentId));
    if (!task || !agent) throw new Error("run/task/agent missing");
    await db.update(agentRuns).set({ attempts: (run.attempts ?? 0) + 1, updatedAt: new Date() }).where(eq(agentRuns.id, runId));
    const frame = { type: "task.dispatch" as const, runId, taskId: task.id, title: task.title, description: task.description ?? null, requestId: randomUUID() };
    let delivered = false;
    // 1) local socket
    const sock = ctx.agentSockets.get(agent.id);
    if (sock && (sock as any).readyState === 1) { sock.send(JSON.stringify(frame)); delivered = true; }
    // 2) redis-routed to another API instance holding the socket
    if (!delivered && ctx.publisher) {
      delivered = await redisDeliver(ctx, agent.id, frame);
    }
    // 3) generic HTTP webhook adapter
    if (!delivered && agent.webhookUrl) {
      const adapter = adapterFor(agent.runtimeType);
      const r = await adapter.dispatch({ endpoint: agent.webhookUrl }, { runId, taskId: task.id, title: task.title, description: task.description });
      delivered = r.accepted;
    }
    if (!delivered) throw new AgentOfflineError(agent.id, runId);
    await db.update(agentRuns).set({ status: "dispatched", error: null, startedAt: run.startedAt ?? new Date(), updatedAt: new Date() }).where(eq(agentRuns.id, runId));
    await emitEvent(ctx, { type: "run.started", projectId: task.projectId, actor: { kind: "system", id: "dispatch" }, payload: { runId, taskId: task.id, agentId: agent.id } });
  } finally {
    inFlight.delete(runId);
  }
}
/** Deliver queued runs for an agent as soon as its runner connects. */
export async function dispatchQueuedRuns(ctx: Ctx, agentId: string): Promise<number> {
  const db: any = ctx.db;
  const rows = await db.select().from(agentRuns).where(eq(agentRuns.agentId, agentId));
  const queued = rows.filter((r: any) => r.status === "queued");
  for (const r of queued) await processDispatch(ctx, r.id).catch((e) => ctxLog(ctx, e));
  return queued.length;
}
async function redisDeliver(ctx: Ctx, agentId: string, frame: unknown): Promise<boolean> {
  if (!ctx.redis || !ctx.publisher) return false;
  const replyChannel = `ao:deliver-reply:${randomUUID()}`;
  const sub = ctx.redis.duplicate();
  try {
    await sub.subscribe(replyChannel);
    const reply = new Promise<boolean>((resolve) => { sub.on("message", (_ch: string, msg: string) => { try { resolve(JSON.parse(msg).delivered === true); } catch { resolve(false); } }); setTimeout(() => resolve(false), 3000); });
    await ctx.publisher.publish("ao:deliver", JSON.stringify({ agentId, frame, replyChannel }));
    return await reply;
  } catch { return false; } finally { await sub.quit().catch(() => {}); }
}
export async function handleDispatchFailure(ctx: Ctx, runId: string, error: string, opts: { offline?: boolean } = {}) {
  const db: any = ctx.db;
  const [run] = await db.select().from(agentRuns).where(eq(agentRuns.id, runId)); if (!run) return;
  if (["completed", "cancelled", "timed_out", "failed"].includes(run.status)) return;
  const [task] = await db.select().from(tasks).where(eq(tasks.id, run.taskId));
  if (opts.offline) {
    // Keep the run queued and the task assigned: a sleeping/offline runner should not fail the run.
    await db.update(agentRuns).set({ status: "queued", error: "Agent offline — waiting for runner connection", updatedAt: new Date() }).where(eq(agentRuns.id, runId));
    if (task) await emitEvent(ctx, { type: "task.progress", projectId: task.projectId, actor: { kind: "system", id: "dispatch" }, payload: { runId, taskId: task.id, agentId: run.agentId, progress: run.progress, message: "Agent offline — task queued until the runner connects" } });
    return;
  }
  await db.update(agentRuns).set({ status: "failed", error: error.slice(0, 20000), finishedAt: new Date(), updatedAt: new Date() }).where(eq(agentRuns.id, runId));
  // Failed run != permanently failed task: return it to todo for reassignment/retry.
  if (task && !["completed", "cancelled"].includes(task.status)) await db.update(tasks).set({ status: "todo", assigneeAgentId: null, version: (task.version ?? 1) + 1, updatedAt: new Date() }).where(eq(tasks.id, task.id));
  if (task) await emitEvent(ctx, { type: "run.failed", projectId: task.projectId, actor: { kind: "system", id: "dispatch" }, payload: { runId, taskId: task.id, agentId: run.agentId, error } });
}
export function startQueueWorker(ctx: Ctx, queue: Queue, connection: any): Worker {
  const worker = new Worker(QUEUE_NAME, async (job) => { await processDispatch(ctx, String(job.data.runId)); }, { connection, concurrency: 10 });
  worker.on("failed", async (job, err) => { if (job && job.attemptsMade >= (job.opts.attempts ?? 5)) await handleDispatchFailure(ctx, String(job.data.runId), err.message, { offline: err instanceof AgentOfflineError }).catch(() => {}); });
  return worker;
}
export function makeQueue(connection: any): Queue { return new Queue(QUEUE_NAME, { connection }); }
export async function sweepTimeoutsAndOffline(ctx: Ctx): Promise<void> {
  const db: any = ctx.db; const now = new Date();
  const runs = await db.select().from(agentRuns);
  for (const r of runs) {
    if (r.deadlineAt && new Date(r.deadlineAt) < now && !["completed", "failed", "cancelled", "timed_out"].includes(r.status)) {
      await db.update(agentRuns).set({ status: "timed_out", finishedAt: now, error: "Execution deadline exceeded", updatedAt: now }).where(eq(agentRuns.id, r.id));
      const [task] = await db.select().from(tasks).where(eq(tasks.id, r.taskId));
      if (task && !["completed", "cancelled"].includes(task.status)) await db.update(tasks).set({ status: "todo", version: (task.version ?? 1) + 1, updatedAt: now }).where(eq(tasks.id, task.id));
    }
  }
  const cutoff = new Date(now.getTime() - ctx.env.AGENT_OFFLINE_AFTER_SEC * 1000);
  const stale = await db.select().from(agents).where(eq(agents.status, "online"));
  void stale;
  const all = await db.select().from(agents);
  for (const a of all) {
    if (a.status !== "offline" && a.status !== "disabled" && (!a.lastHeartbeatAt || new Date(a.lastHeartbeatAt) < cutoff) && !ctx.agentSockets.has(a.id)) {
      await db.update(agents).set({ status: "offline", updatedAt: now }).where(eq(agents.id, a.id));
      await emitEvent(ctx, { type: "agent.disconnected", actor: { kind: "system", id: "sweeper" }, payload: { agentId: a.id, reason: "heartbeat_timeout" } }).catch(() => {});
    }
  }
}

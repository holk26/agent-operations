import type { FastifyInstance } from "fastify";
import { eq, desc, gt } from "drizzle-orm";
import { activityEvents, agents, tasks, agentRuns, notifications, auditLogs } from "@ao/database";
import type { Ctx } from "../../lib/context.js";
import { assertProjectAccess, projectIdsForUser } from "../../lib/context.js";
import { requireUser, requireRole, httpErr } from "../../lib/http.js";
export async function registerActivity(app: FastifyInstance, ctx: Ctx) {
  const db: any = ctx.db; const auth = [requireUser(ctx)];
  const listEvents = async (req: any) => {
    const q = req.query as any; const after = Number(q.after ?? 0); const limit = Math.min(Number(q.limit ?? 100), 500);
    let rows = await db.select().from(activityEvents).where(eq(activityEvents.seq, activityEvents.seq)).orderBy(activityEvents.seq);
    rows = rows.filter((r: any) => Number(r.seq) > after);
    if (q.projectId) rows = rows.filter((r: any) => r.projectId === q.projectId);
    if (q.type) rows = rows.filter((r: any) => r.type === q.type);
    if (q.actorId) rows = rows.filter((r: any) => r.actorId === q.actorId);
    const memberOf = await projectIdsForUser(ctx, req.authUser!.id, req.authUser!.role);
    if (memberOf) rows = rows.filter((r: any) => !r.projectId || memberOf.includes(r.projectId));
    return rows.sort((a: any, b: any) => Number(a.seq) - Number(b.seq)).slice(0, limit).map((r: any) => ({ id: r.id, seq: Number(r.seq), type: r.type, version: r.version, occurredAt: new Date(r.occurredAt).toISOString(), projectId: r.projectId, actor: { kind: r.actorKind, id: r.actorId }, payload: r.payload }));
  };
  app.get("/events", { preHandler: auth }, listEvents);
  app.get("/activity", { preHandler: auth }, listEvents);
  app.get("/overview", { preHandler: auth }, async () => {
    const a = await db.select().from(agents); const t = await db.select().from(tasks); const r = await db.select().from(agentRuns);
    const activeTasks = t.filter((x: any) => !["completed", "cancelled"].includes(x.status));
    return {
      totalAgents: a.length, onlineAgents: a.filter((x: any) => x.status === "online").length,
      workingAgents: a.filter((x: any) => x.status === "working").length, idleAgents: a.filter((x: any) => x.status === "idle").length,
      offlineAgents: a.filter((x: any) => x.status === "offline" || x.status === "disabled").length,
      activeTasks: activeTasks.length, failedRuns: r.filter((x: any) => x.status === "failed").length,
      runningRuns: r.filter((x: any) => ["dispatched", "acknowledged", "running", "blocked", "pending_approval"].includes(x.status)).length,
      byTaskStatus: Object.fromEntries(["inbox", "backlog", "todo", "in_progress", "blocked", "in_review", "completed", "cancelled"].map((s) => [s, t.filter((x: any) => x.status === s).length])),
    };
  });
  app.get("/metrics", async (req, reply) => {
    const bearer = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
    if (!(ctx.env.METRICS_TOKEN && bearer === ctx.env.METRICS_TOKEN)) await requireUser(ctx)(req, reply);
    const a = await db.select().from(agents); const t = await db.select().from(tasks); const r = await db.select().from(agentRuns);
    const count = (rows: any[], key: string, val: string) => rows.filter((x: any) => x[key] === val).length;
    const lines: string[] = ["# HELP ao_agents Registered agents by status", "# TYPE ao_agents gauge"];
    for (const s of ["online", "working", "idle", "offline", "disabled"]) lines.push(`ao_agents{status="${s}"} ${count(a, "status", s)}`);
    lines.push("# HELP ao_tasks Tasks by status", "# TYPE ao_tasks gauge");
    for (const s of ["inbox", "backlog", "todo", "in_progress", "blocked", "in_review", "completed", "cancelled"]) lines.push(`ao_tasks{status="${s}"} ${count(t, "status", s)}`);
    lines.push("# HELP ao_runs Execution runs by status", "# TYPE ao_runs gauge");
    for (const s of ["queued", "dispatched", "acknowledged", "running", "blocked", "pending_approval", "completed", "failed", "cancelled", "timed_out"]) lines.push(`ao_runs{status="${s}"} ${count(r, "status", s)}`);
    lines.push(`ao_process_uptime_seconds ${Math.round(process.uptime())}`);
    reply.header("content-type", "text/plain; version=0.0.4; charset=utf-8");
    return lines.join("\n") + "\n";
  });
  app.get("/metrics/tokens", { preHandler: auth }, async () => {
    const r = await db.select().from(agentRuns);
    const sum = (k: string) => r.reduce((acc: number, x: any) => acc + (Number(x[k]) || 0), 0);
    return { inputTokens: sum("inputTokens"), outputTokens: sum("outputTokens"), costUsd: sum("costUsd"), runs: r.length, completedRuns: r.filter((x: any) => x.status === "completed").length, failedRuns: r.filter((x: any) => x.status === "failed").length };
  });
  app.get("/notifications", { preHandler: auth }, async (req) => {
    let rows = await db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(100);
    if (req.authUser!.role !== "admin") rows = rows.filter((n: any) => !n.userId || n.userId === req.authUser!.id);
    return rows;
  });
  app.patch("/notifications/:id/read", { preHandler: auth }, async (req) => { await db.update(notifications).set({ readAt: new Date() }).where(eq(notifications.id, (req.params as any).id)); return { ok: true }; });
  app.get("/audit", { preHandler: [...auth, requireRole("admin")] }, async () => db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(200));
  void gt; void assertProjectAccess; void httpErr;
}

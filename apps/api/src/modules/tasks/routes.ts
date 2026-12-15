import type { FastifyInstance } from "fastify";
import { createReadStream } from "node:fs";
import { mkdir, writeFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { eq, and, desc } from "drizzle-orm";
import { tasks, taskDependencies, taskComments, taskAttachments, agents, agentCapabilities, agentRuns, outboxEvents, notifications, projects, projectMembers, users } from "@ao/database";
import { CreateTaskInput, UpdateTaskInput, ProgressInput, CompleteInput, FailInput, CreateCommentInput, assertTaskTransition, detectCycle } from "@ao/contracts";
import type { Ctx } from "../../lib/context.js";
import { emitEvent, audit, assertProjectAccess, assertProjectWrite, projectIdsForUser } from "../../lib/context.js";
import { requireUser, requireRole, requireAgent, httpErr } from "../../lib/http.js";
import { ackRun, progressRun, completeRun, failRun, blockedRun, approvalRequestedRun, cancelRunByUser } from "../runs/service.js";
export async function registerTasks(app: FastifyInstance, ctx: Ctx) {
  const db: any = ctx.db; const auth = [requireUser(ctx)];
  app.post("/tasks", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => {
    const input = CreateTaskInput.parse(req.body); await assertProjectWrite(ctx, req.authUser!, input.projectId);
    const [t] = await db.insert(tasks).values({ projectId: input.projectId, title: input.title, description: input.description ?? null, priority: input.priority, status: input.status ?? "inbox", dueAt: input.dueAt ? new Date(input.dueAt) : null, parentId: input.parentId ?? null, tags: input.tags, assigneeUserId: input.assigneeUserId ?? null, assigneeAgentId: null, approvalRequired: input.approvalRequired, createdBy: req.authUser!.id }).returning();
    await emitEvent(ctx, { type: "task.created", projectId: t.projectId, actor: { kind: "user", id: req.authUser!.id }, payload: { taskId: t.id, title: t.title } });
    if (input.assigneeAgentId) return assignToAgent(ctx, { kind: "user", id: req.authUser!.id }, t, input.assigneeAgentId);
    return t;
  });
  app.get("/tasks", { preHandler: auth }, async (req) => {
    const q = req.query as any; let rows = await db.select().from(tasks).orderBy(desc(tasks.createdAt));
    rows = rows.filter((t: any) => !t.deletedAt);
    const memberOf = await projectIdsForUser(ctx, req.authUser!.id, req.authUser!.role);
    if (memberOf) rows = rows.filter((t: any) => memberOf.includes(t.projectId));
    if (q.projectId) { await assertProjectAccess(ctx, req.authUser!, q.projectId).catch(() => { rows = []; }); rows = rows.filter((t: any) => t.projectId === q.projectId); }
    if (q.status) rows = rows.filter((t: any) => t.status === q.status);
    if (q.assigneeAgentId) rows = rows.filter((t: any) => t.assigneeAgentId === q.assigneeAgentId);
    if (q.mine === "true") rows = rows.filter((t: any) => t.assigneeUserId === req.authUser!.id);
    if (q.parentId) rows = rows.filter((t: any) => t.parentId === q.parentId);
    if (q.search) rows = rows.filter((t: any) => t.title.includes(q.search));
    return withAssignees(db, rows);
  });
  app.get("/tasks/:id", { preHandler: auth }, async (req) => { const t = await getTask(ctx, (req.params as any).id); await assertProjectAccess(ctx, req.authUser!, t.projectId); const subs = await db.select().from(tasks).where(eq(tasks.parentId, t.id)); const deps = await db.select().from(taskDependencies).where(eq(taskDependencies.taskId, t.id)); const runs = await db.select().from(agentRuns).where(eq(agentRuns.taskId, t.id)).orderBy(desc(agentRuns.createdAt)); const [enriched] = await withAssignees(db, [t]); return { ...enriched, subtasks: subs, dependencies: deps, runs }; });
  app.patch("/tasks/:id", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => {
    const { id } = req.params as any; const input: any = UpdateTaskInput.parse(req.body); const t = await getTask(ctx, id); await assertProjectWrite(ctx, req.authUser!, t.projectId);
    if (input.version != null && input.version !== t.version) throw httpErr(409, "Stale task version (optimistic concurrency)");
    if (input.status && input.status !== t.status) assertTaskTransitionSafe(t.status, input.status);
    const patch: any = { updatedAt: new Date(), version: (t.version ?? 1) + 1 };
    for (const k of ["title", "description", "priority", "status", "tags", "assigneeUserId", "approvalRequired", "parentId"]) if (input[k] !== undefined) patch[k] = input[k];
    if (input.dueAt !== undefined) patch.dueAt = input.dueAt ? new Date(input.dueAt) : null;
    const [u] = await db.update(tasks).set(patch).where(eq(tasks.id, id)).returning();
    if (input.status && input.status !== t.status) await emitEvent(ctx, { type: "task.status_changed", projectId: t.projectId, actor: { kind: "user", id: req.authUser!.id }, payload: { taskId: id, from: t.status, to: input.status } });
    return u;
  });
  app.delete("/tasks/:id", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => { const { id } = req.params as any; const t = await getTask(ctx, id); await assertProjectWrite(ctx, req.authUser!, t.projectId); await db.update(tasks).set({ deletedAt: new Date() }).where(eq(tasks.id, id)); return { ok: true }; });
  app.post("/tasks/:id/assign", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => {
    const { id } = req.params as any; const b = req.body as any; const t = await getTask(ctx, id); await assertProjectWrite(ctx, req.authUser!, t.projectId);
    if (b.agentId) return assignToAgent(ctx, { kind: "user", id: req.authUser!.id }, t, b.agentId);
    if (b.userId) { const ms = await db.select().from(projectMembers).where(and(eq(projectMembers.projectId, t.projectId), eq(projectMembers.userId, b.userId))); if (!ms.length) throw httpErr(409, "User is not a member of this project"); const [u] = await db.update(tasks).set({ assigneeUserId: b.userId, assigneeAgentId: null, version: (t.version ?? 1) + 1, updatedAt: new Date() }).where(eq(tasks.id, id)).returning(); await db.insert(notifications).values({ userId: b.userId, projectId: t.projectId, type: "task.assigned", title: "Task assigned to you", body: t.title, taskId: t.id }).catch(() => {}); await emitEvent(ctx, { type: "task.assigned", projectId: t.projectId, actor: { kind: "user", id: req.authUser!.id }, payload: { taskId: id, userId: b.userId } }); return u; }
    throw httpErr(400, "agentId or userId required");
  });
  app.post("/tasks/:id/cancel", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => {
    const t = await getTask(ctx, (req.params as any).id); await assertProjectAccess(ctx, req.authUser!, t.projectId);
    const runs = await db.select().from(agentRuns).where(eq(agentRuns.taskId, t.id));
    for (const r of runs) {
      if (["queued", "dispatched", "acknowledged", "running", "blocked", "pending_approval"].includes(r.status)) {
        await db.update(agentRuns).set({ status: "cancelled", finishedAt: new Date(), updatedAt: new Date() }).where(eq(agentRuns.id, r.id));
        const sock = ctx.agentSockets.get(r.agentId); if (sock && (sock as any).readyState === 1) sock.send(JSON.stringify({ type: "task.cancel", runId: r.id, requestId: crypto.randomUUID() }));
      }
    }
    await db.update(tasks).set({ status: "cancelled", assigneeAgentId: null, version: (t.version ?? 1) + 1, updatedAt: new Date() }).where(eq(tasks.id, t.id));
    await emitEvent(ctx, { type: "activity.created", projectId: t.projectId, actor: { kind: "user", id: req.authUser!.id }, payload: { taskId: t.id, message: "Task cancelled (active runs cancelled)" } });
    return { ok: true };
  });
  // Subtasks / dependencies / comments / attachments
  app.get("/tasks/:id/subtasks", { preHandler: auth }, async (req) => { const { id } = req.params as any; return db.select().from(tasks).where(eq(tasks.parentId, id)); });
  app.post("/tasks/:id/dependencies", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => {
    const { id } = req.params as any; const depId = (req.body as any).dependsOnTaskId ?? (req.body as any).dependencyId; const depTask0 = await getTask(ctx, id); await assertProjectWrite(ctx, req.authUser!, depTask0.projectId);
    if (!depId) throw httpErr(400, "dependsOnTaskId required");
    if (id === depId) throw httpErr(400, "Task cannot depend on itself");
    const [depTask] = await db.select().from(tasks).where(eq(tasks.id, depId)); if (!depTask || depTask.deletedAt) throw httpErr(404, "Dependency task not found");
    const all = await db.select().from(taskDependencies); const edges: [string, string][] = all.map((d: any) => [d.taskId, d.dependsOnTaskId]); edges.push([id, depId]);
    if (detectCycle(edges)) throw httpErr(400, "Dependency cycle detected");
    const [d] = await db.insert(taskDependencies).values({ taskId: id, dependsOnTaskId: depId }).returning(); return d;
  });
  app.get("/tasks/:id/dependencies", { preHandler: auth }, async (req) => { const { id } = req.params as any; return db.select().from(taskDependencies).where(eq(taskDependencies.taskId, id)); });
  app.delete("/tasks/:id/dependencies/:depId", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => { const { id, depId } = req.params as any; const t0 = await getTask(ctx, id); await assertProjectWrite(ctx, req.authUser!, t0.projectId); await db.delete(taskDependencies).where(and(eq(taskDependencies.taskId, id), eq(taskDependencies.dependsOnTaskId, depId))); return { ok: true }; });
  app.get("/tasks/:id/comments", { preHandler: auth }, async (req) => { const { id } = req.params as any; await getTask(ctx, id); return listCommentsWithAuthors(db, id); });
  app.post("/tasks/:id/comments", { preHandler: auth }, async (req) => { const { id } = req.params as any; const t0 = await getTask(ctx, id); await assertProjectAccess(ctx, req.authUser!, t0.projectId); const b = CreateCommentInput.parse(req.body); const [c] = await db.insert(taskComments).values({ taskId: id, authorUserId: req.authUser!.id, body: b.body }).returning(); return c; });
  app.get("/tasks/:id/attachments", { preHandler: auth }, async (req) => { const { id } = req.params as any; return db.select().from(taskAttachments).where(eq(taskAttachments.taskId, id)); });
  app.post("/tasks/:id/attachments/upload", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req, reply) => {
    const { id } = req.params as any; const t0 = await getTask(ctx, id); await assertProjectWrite(ctx, req.authUser!, t0.projectId);
    const data: any = await (req as any).file();
    if (!data) throw httpErr(400, "multipart field 'file' is required");
    const buf: Buffer = await data.toBuffer();
    if (data.file?.truncated) throw httpErr(413, `File exceeds ${ctx.env.ATTACHMENT_MAX_MB}MB limit`);
    const fileId = crypto.randomUUID();
    const ext = (String(data.filename ?? "").split(".").pop() ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "bin";
    const dir = ctx.env.STORAGE_DIR || join(process.cwd(), "data", "uploads");
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, `${fileId}.${ext}`), buf);
    const [a] = await db.insert(taskAttachments).values({ id: fileId, taskId: id, name: String(data.filename ?? "file").slice(0, 200), url: `/attachments/${fileId}/download`, mimeType: data.mimetype ?? null, sizeBytes: buf.length, createdBy: req.authUser!.id }).returning();
    reply.status(201);
    return a;
  });
  app.get("/attachments/:attachmentId/download", { preHandler: auth }, async (req, reply) => {
    const { attachmentId } = req.params as any;
    const [a] = await db.select().from(taskAttachments).where(eq(taskAttachments.id, attachmentId));
    if (!a) throw httpErr(404, "Attachment not found");
    const t0 = await getTask(ctx, a.taskId); await assertProjectAccess(ctx, req.authUser!, t0.projectId);
    const dir = ctx.env.STORAGE_DIR || join(process.cwd(), "data", "uploads");
    const ext = (String(a.name).split(".").pop() ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "bin";
    try { await stat(join(dir, `${a.id}.${ext}`)); } catch { throw httpErr(404, "Attachment file missing on server storage"); }
    reply.header("content-type", a.mimeType ?? "application/octet-stream");
    reply.header("content-disposition", `attachment; filename="${a.name.replace(/["\r\n]/g, "")}"`);
    return reply.send(createReadStream(join(dir, `${a.id}.${ext}`)));
  });
  app.post("/tasks/:id/attachments", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => { const { id } = req.params as any; const t0 = await getTask(ctx, id); await assertProjectWrite(ctx, req.authUser!, t0.projectId); const b = req.body as any; const [a] = await db.insert(taskAttachments).values({ taskId: id, name: b.name, url: b.url, mimeType: b.mimeType ?? null, sizeBytes: b.sizeBytes ?? null, createdBy: req.authUser!.id }).returning(); return a; });
  // Runs (user-facing)
  app.get("/runs", { preHandler: auth }, async (req) => { const q = req.query as any; let rows = await db.select().from(agentRuns).orderBy(desc(agentRuns.createdAt)); if (q.status) rows = rows.filter((r: any) => r.status === q.status); if (q.taskId) rows = rows.filter((r: any) => r.taskId === q.taskId); if (q.agentId) rows = rows.filter((r: any) => r.agentId === q.agentId); return rows; });
  app.get("/runs/:id", { preHandler: auth }, async (req) => { const [r] = await db.select().from(agentRuns).where(eq(agentRuns.id, (req.params as any).id)); if (!r) throw httpErr(404, "Run not found"); return r; });
  app.post("/runs/:id/cancel", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => { const [r] = await db.select().from(agentRuns).where(eq(agentRuns.id, (req.params as any).id)); if (!r) throw httpErr(404, "Run not found"); const [tk] = await db.select().from(tasks).where(eq(tasks.id, r.taskId)); if (tk) await assertProjectWrite(ctx, req.authUser!, tk.projectId); return cancelRunByUser(ctx, req.authUser!.id, (req.params as any).id); });
  // Agent REST reporting (agent-token auth, run ownership enforced in service)
  const agent = async (req: any) => requireAgent(ctx, req);
  app.get("/agent/runs", async (req) => { const agentId = await agent(req); const q = req.query as any; let rows = await db.select().from(agentRuns).where(eq(agentRuns.agentId, agentId)).orderBy(desc(agentRuns.createdAt)); if (q.status) rows = rows.filter((r: any) => r.status === q.status); return rows; });
  app.get("/agent/runs/:id", async (req) => { const agentId = await agent(req); const [r] = await db.select().from(agentRuns).where(eq(agentRuns.id, (req.params as any).id)); if (!r) throw httpErr(404, "Run not found"); if (r.agentId !== agentId) throw httpErr(403, "Run belongs to another agent"); return r; });
  app.post("/agent/runs/:id/ack", async (req) => ackRun(ctx, await agent(req), (req.params as any).id));
  app.post("/agent/runs/:id/progress", async (req) => { const b = ProgressInput.parse(req.body); return progressRun(ctx, await agent(req), (req.params as any).id, b.progress, b.message ?? undefined, b.tokenUsage ?? undefined); });
  app.post("/agent/runs/:id/complete", async (req) => { const b = CompleteInput.parse(req.body); return completeRun(ctx, await agent(req), (req.params as any).id, b.resultSummary, b.tokenUsage ?? undefined, b.output); });
  app.post("/agent/runs/:id/fail", async (req) => { const b = FailInput.parse(req.body); return failRun(ctx, await agent(req), (req.params as any).id, b.error); });
  app.post("/agent/runs/:id/blocked", async (req) => blockedRun(ctx, await agent(req), (req.params as any).id, (req.body as any).reason));
  app.post("/agent/runs/:id/approval-requested", async (req) => approvalRequestedRun(ctx, await agent(req), (req.params as any).id, (req.body as any).action, (req.body as any).detail));
  // Agent-to-agent collaboration (agent-token auth): discover peers, delegate tasks, and talk on shared tasks
  app.get("/agent/directory", async (req) => {
    const agentId = await agent(req);
    const allAgents = await db.select().from(agents).orderBy(desc(agents.createdAt));
    const caps = await db.select().from(agentCapabilities);
    const projs = await db.select().from(projects).orderBy(desc(projects.createdAt));
    return {
      selfAgentId: agentId,
      agents: allAgents.map((a: any) => ({ id: a.id, name: a.name, description: a.description, runtimeType: a.runtimeType, status: a.status, allowConcurrent: a.allowConcurrent, capabilities: caps.filter((c: any) => c.agentId === a.id).map((c: any) => c.capability) })),
      projects: projs.map((p: any) => ({ id: p.id, name: p.name, key: p.key, description: p.description })),
    };
  });
  app.get("/agent/tasks", async (req) => {
    await agent(req);
    const q = req.query as any;
    let rows = (await db.select().from(tasks).orderBy(desc(tasks.createdAt))).filter((t: any) => !t.deletedAt);
    if (q.projectId) rows = rows.filter((t: any) => t.projectId === q.projectId);
    if (q.status) rows = rows.filter((t: any) => t.status === q.status);
    if (q.assigneeAgentId) rows = rows.filter((t: any) => t.assigneeAgentId === q.assigneeAgentId);
    if (q.parentId) rows = rows.filter((t: any) => t.parentId === q.parentId);
    return rows;
  });
  app.get("/agent/tasks/:id", async (req) => {
    await agent(req);
    const t = await getTask(ctx, (req.params as any).id);
    const subs = await db.select().from(tasks).where(eq(tasks.parentId, t.id));
    const deps = await db.select().from(taskDependencies).where(eq(taskDependencies.taskId, t.id));
    const runs = await db.select().from(agentRuns).where(eq(agentRuns.taskId, t.id)).orderBy(desc(agentRuns.createdAt));
    return { ...t, subtasks: subs, dependencies: deps, runs };
  });
  app.post("/agent/tasks", async (req) => {
    const agentId = await agent(req);
    const input = CreateTaskInput.omit({ assigneeUserId: true }).parse(req.body);
    if (input.parentId) {
      const parent = await getTask(ctx, input.parentId);
      if (parent.projectId !== input.projectId) throw httpErr(400, "Parent task must belong to the same project");
    }
    const [t] = await db.insert(tasks).values({ projectId: input.projectId, title: input.title, description: input.description ?? null, priority: input.priority, status: input.status ?? "inbox", dueAt: input.dueAt ? new Date(input.dueAt) : null, parentId: input.parentId ?? null, tags: input.tags, assigneeUserId: null, assigneeAgentId: null, approvalRequired: input.approvalRequired }).returning();
    await emitEvent(ctx, { type: "task.created", projectId: t.projectId, actor: { kind: "agent", id: agentId }, payload: { taskId: t.id, title: t.title, parentId: t.parentId, delegatedByAgentId: agentId } });
    await audit(ctx, { agentId }, "task.create", "task", t.id, { parentId: t.parentId, assigneeAgentId: input.assigneeAgentId });
    if (input.assigneeAgentId) return assignToAgent(ctx, { kind: "agent", id: agentId }, t, input.assigneeAgentId);
    return t;
  });
  app.post("/agent/tasks/:id/assign", async (req) => {
    const agentId = await agent(req);
    const t = await getTask(ctx, (req.params as any).id);
    const targetAgentId = (req.body as any)?.agentId;
    if (!targetAgentId) throw httpErr(400, "agentId required");
    return assignToAgent(ctx, { kind: "agent", id: agentId }, t, targetAgentId);
  });
  app.get("/agent/tasks/:id/comments", async (req) => {
    await agent(req);
    return listCommentsWithAuthors(db, (req.params as any).id);
  });
  app.post("/agent/tasks/:id/comments", async (req) => {
    const agentId = await agent(req);
    const t0 = await getTask(ctx, (req.params as any).id);
    const parsed = CreateCommentInput.parse(req.body);
    const [c] = await db.insert(taskComments).values({ taskId: t0.id, authorAgentId: agentId, body: parsed.body }).returning();
    await emitEvent(ctx, { type: "activity.created", projectId: t0.projectId, actor: { kind: "agent", id: agentId }, payload: { taskId: t0.id, commentId: c.id, message: parsed.body.slice(0, 500) } });
    return c;
  });
}
function assertTaskTransitionSafe(from: string, to: string) { try { assertTaskTransition(from as any, to as any); } catch (e: any) { throw httpErr(409, e.message); } }
async function getTask(ctx: Ctx, id: string) { const db: any = ctx.db; const [t] = await db.select().from(tasks).where(eq(tasks.id, id)); if (!t || t.deletedAt) throw httpErr(404, "Task not found"); return t; }
async function withAssignees(db: any, rows: any[]) {
  if (!rows.length) return rows;
  const [us, ags] = await Promise.all([db.select().from(users), db.select().from(agents)]);
  return rows.map((t: any) => ({
    ...t,
    assigneeKind: t.assigneeAgentId ? "agent" : t.assigneeUserId ? "user" : null,
    assigneeName: t.assigneeAgentId ? ags.find((a: any) => a.id === t.assigneeAgentId)?.name ?? "Agent" : t.assigneeUserId ? us.find((u: any) => u.id === t.assigneeUserId)?.name ?? "User" : null,
  }));
}
async function listCommentsWithAuthors(db: any, taskId: string) {
  const rows = await db.select().from(taskComments).where(eq(taskComments.taskId, taskId)).orderBy(desc(taskComments.createdAt));
  const [us, ags] = await Promise.all([db.select().from(users), db.select().from(agents)]);
  return rows.map((c: any) => ({
    ...c,
    authorKind: c.authorAgentId ? "agent" : "user",
    authorName: c.authorAgentId ? ags.find((a: any) => a.id === c.authorAgentId)?.name ?? "Agent" : us.find((u: any) => u.id === c.authorUserId)?.name ?? "User",
  }));
}
async function assignToAgent(ctx: Ctx, actor: { kind: "user" | "agent"; id: string }, task: any, agentId: string) {
  const db: any = ctx.db;
  const [agent] = await db.select().from(agents).where(eq(agents.id, agentId)); if (!agent) throw httpErr(404, "Agent not found");
  if (agent.status === "disabled") throw httpErr(409, "Agent disabled");
  const active = await db.select().from(agentRuns).where(eq(agentRuns.agentId, agentId));
  const hasActive = active.some((r: any) => ["queued", "dispatched", "acknowledged", "running", "blocked", "pending_approval"].includes(r.status));
  if (hasActive && !agent.allowConcurrent) throw httpErr(409, "Agent already has an active run (enable allowConcurrent to override)");
  if (["completed", "cancelled"].includes(task.status)) throw httpErr(409, `Task is ${task.status} and cannot be assigned`);
  const activeForTask = await db.select().from(agentRuns).where(eq(agentRuns.taskId, task.id));
  if (activeForTask.some((r: any) => ["queued", "dispatched", "acknowledged", "running", "blocked", "pending_approval"].includes(r.status))) throw httpErr(409, "Task already has an active run");
  // Dependency gate: all dependencies must be completed
  const deps = await db.select().from(taskDependencies).where(eq(taskDependencies.taskId, task.id));
  for (const d of deps) { const [dt] = await db.select().from(tasks).where(eq(tasks.id, d.dependsOnTaskId)); if (dt && dt.status !== "completed") throw httpErr(409, `Blocked by incomplete dependency ${d.dependsOnTaskId}`); }
  const deadline = new Date(Date.now() + ctx.env.RUN_TIMEOUT_SEC * 1000);
  const work = async (tx: any) => {
    const [run] = await tx.insert(agentRuns).values({ taskId: task.id, agentId, status: "queued", deadlineAt: deadline }).returning();
    await tx.update(tasks).set({ assigneeAgentId: agentId, assigneeUserId: null, status: task.status === "inbox" || task.status === "backlog" ? "todo" : task.status, version: (task.version ?? 1) + 1, updatedAt: new Date() }).where(eq(tasks.id, task.id));
    await tx.insert(outboxEvents).values({ type: "task.assigned", aggregateId: run.id, payload: { runId: run.id, taskId: task.id, agentId } });
    return run;
  };
  let run: any;
  try { run = await db.transaction(work); } catch { run = await work(db); }
  await db.insert(notifications).values({ projectId: task.projectId, type: "task.assigned", title: "Task assigned to agent", body: task.title, taskId: task.id }).catch(() => {});
  await emitEvent(ctx, { type: "task.assigned", projectId: task.projectId, actor, payload: { taskId: task.id, runId: run.id, agentId } }).catch(() => {});
  await audit(ctx, actor.kind === "user" ? { userId: actor.id } : { agentId: actor.id }, "task.assign", "task", task.id, { agentId, runId: run.id });
  const fresh = await getTask(ctx, task.id);
  return { ...fresh, run };
}

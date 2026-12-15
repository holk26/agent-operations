import { eq } from "drizzle-orm";
import { agentRuns, tasks, approvals, taskComments, users, agents } from "@ao/database";
import { notifyProjectUsers, sendEmail } from "../../lib/mailer.js";
import type { Ctx } from "../../lib/context.js";
import { emitEvent, audit } from "../../lib/context.js";
import { httpErr } from "../../lib/http.js";
const ACTIVE = ["queued", "dispatched", "acknowledged", "running", "blocked", "pending_approval"];
async function loadRun(ctx: Ctx, runId: string, agentId?: string) {
  const db: any = ctx.db; const [run] = await db.select().from(agentRuns).where(eq(agentRuns.id, runId));
  if (!run) throw httpErr(404, "Run not found");
  if (agentId && run.agentId !== agentId) throw httpErr(403, "Run belongs to another agent");
  const [task] = await db.select().from(tasks).where(eq(tasks.id, run.taskId));
  return { run, task };
}
export async function ackRun(ctx: Ctx, agentId: string, runId: string) {
  const db: any = ctx.db; const { run, task } = await loadRun(ctx, runId, agentId);
  if (!["dispatched", "queued"].includes(run.status)) throw httpErr(409, `Run not acknowledgeable from ${run.status}`);
  let status = "acknowledged";
  // approvalRequired tasks need human approval before execution starts
  if (task?.approvalRequired) {
    const [ap] = await db.insert(approvals).values({ runId, taskId: run.taskId, requestedByAgentId: agentId, action: "execute", detail: task.title, status: "pending" }).returning();
    status = "pending_approval";
    await db.update(agentRuns).set({ status, startedAt: run.startedAt ?? new Date(), updatedAt: new Date() }).where(eq(agentRuns.id, runId));
    await emitEvent(ctx, { type: "approval.requested", projectId: task.projectId, actor: { kind: "agent", id: agentId }, payload: { runId, taskId: task.id, approvalId: ap.id } });
    void notifyProjectUsers(ctx, task.projectId, `Approval needed: ${task.title}`, `An agent is waiting for your approval to start:\n"${task.title}"\nOpen Agent Operations → Settings → Pending approvals.`);
    return { runId, status, approvalId: ap.id };
  }
  await db.update(agentRuns).set({ status, startedAt: run.startedAt ?? new Date(), updatedAt: new Date() }).where(eq(agentRuns.id, runId));
  if (task && task.status === "todo") await db.update(tasks).set({ status: "in_progress", updatedAt: new Date() }).where(eq(tasks.id, task.id));
  await emitEvent(ctx, { type: "run.acknowledged", projectId: task?.projectId, actor: { kind: "agent", id: agentId }, payload: { runId, taskId: run.taskId } });
  return { runId, status };
}
export async function progressRun(ctx: Ctx, agentId: string, runId: string, progress: number, message?: string, tokenUsage?: any) {
  const db: any = ctx.db; const { run, task } = await loadRun(ctx, runId, agentId);
  if (run.status === "pending_approval") throw httpErr(409, "Run is awaiting human approval");
  const patch: any = { status: "running", progress, updatedAt: new Date() };
  if (tokenUsage?.inputTokens != null) patch.inputTokens = tokenUsage.inputTokens;
  if (tokenUsage?.outputTokens != null) patch.outputTokens = tokenUsage.outputTokens;
  if (tokenUsage?.costUsd != null) patch.costUsd = String(tokenUsage.costUsd);
  await db.update(agentRuns).set(patch).where(eq(agentRuns.id, runId));
  if (task && task.status === "todo") await db.update(tasks).set({ status: "in_progress", updatedAt: new Date() }).where(eq(tasks.id, task.id));
  await emitEvent(ctx, { type: "task.progress", projectId: task?.projectId, actor: { kind: "agent", id: agentId }, payload: { runId, taskId: runId, progress, message: message ?? null } });
  return { runId, progress };
}
export async function completeRun(ctx: Ctx, agentId: string, runId: string, resultSummary?: string, tokenUsage?: any, output?: unknown) {
  const db: any = ctx.db; const { run, task } = await loadRun(ctx, runId, agentId);
  if (["completed", "failed", "cancelled", "timed_out"].includes(run.status)) throw httpErr(409, "Run already terminal");
  if (run.status === "pending_approval") throw httpErr(409, "Run is awaiting human approval");
  const patch: any = { status: "completed", progress: 100, resultSummary: resultSummary ?? run.resultSummary, finishedAt: new Date(), updatedAt: new Date() };
  if (tokenUsage?.inputTokens != null) patch.inputTokens = tokenUsage.inputTokens;
  if (tokenUsage?.outputTokens != null) patch.outputTokens = tokenUsage.outputTokens;
  if (tokenUsage?.costUsd != null) patch.costUsd = String(tokenUsage.costUsd);
  if (output !== undefined) patch.output = output;
  await db.update(agentRuns).set(patch).where(eq(agentRuns.id, runId));
  if (task) await db.update(tasks).set({ status: "completed", updatedAt: new Date() }).where(eq(tasks.id, task.id));
  // Handoff back to the delegator: when a subtask finishes, post its result on the parent task
  // so the parent agent (or the humans following the project) can pick it up without polling runs.
  if (task?.parentId && patch.resultSummary) {
    const [parent] = await db.select().from(tasks).where(eq(tasks.id, task.parentId));
    if (parent && !parent.deletedAt) {
      const [agentRow] = await db.select().from(agents).where(eq(agents.id, agentId));
      const handoff = `✅ Subtarea completada: "${task.title}" (por ${agentRow?.name ?? "agent"})\n\n${patch.resultSummary}`;
      await db.insert(taskComments).values({ taskId: parent.id, authorAgentId: agentId, body: handoff }).catch(() => {});
      await emitEvent(ctx, { type: "activity.created", projectId: parent.projectId, actor: { kind: "agent", id: agentId }, payload: { taskId: parent.id, subtaskId: task.id, runId, message: handoff.slice(0, 500), resultSummary: patch.resultSummary } });
    }
  }
  await emitEvent(ctx, { type: "run.completed", projectId: task?.projectId, actor: { kind: "agent", id: agentId }, payload: { runId, taskId: run.taskId, resultSummary: patch.resultSummary } });
  await emitEvent(ctx, { type: "task.completed", projectId: task?.projectId, actor: { kind: "agent", id: agentId }, payload: { runId, taskId: run.taskId } });
  return { runId, status: "completed" };
}
export async function failRun(ctx: Ctx, agentId: string, runId: string, error: string) {
  const db: any = ctx.db; const { run, task } = await loadRun(ctx, runId, agentId);
  if (["completed", "failed", "cancelled", "timed_out"].includes(run.status)) throw httpErr(409, "Run already terminal");
  await db.update(agentRuns).set({ status: "failed", error, finishedAt: new Date(), updatedAt: new Date() }).where(eq(agentRuns.id, runId));
  // Failed run != failed task: task returns to todo (reassignable), never terminal-failed.
  if (task && !["completed", "cancelled"].includes(task.status)) await db.update(tasks).set({ status: "todo", assigneeAgentId: null, version: (task.version ?? 1) + 1, updatedAt: new Date() }).where(eq(tasks.id, task.id));
  await emitEvent(ctx, { type: "run.failed", projectId: task?.projectId, actor: { kind: "agent", id: agentId }, payload: { runId, taskId: run.taskId, error } });
  if (task?.assigneeUserId) { const [u] = await db.select().from(users).where(eq(users.id, task.assigneeUserId)); if (u) void sendEmail(ctx, { to: u.email, subject: `Run failed: ${task.title}`, text: `An agent run failed: ${error}\nTask: ${task.title}\nThe task was returned to To-do for reassignment.` }).catch(() => {}); }
  else if (task) void notifyProjectUsers(ctx, task.projectId, `Run failed: ${task.title}`, `An agent run failed: ${error}\nTask: ${task.title}\nThe task was returned to To-do for reassignment.`);
  return { runId, status: "failed" };
}
export async function blockedRun(ctx: Ctx, agentId: string, runId: string, reason: string) {
  const db: any = ctx.db; const { task } = await loadRun(ctx, runId, agentId);
  await db.update(agentRuns).set({ status: "blocked", error: reason, updatedAt: new Date() }).where(eq(agentRuns.id, runId));
  if (task) { await db.update(tasks).set({ status: "blocked", updatedAt: new Date() }).where(eq(tasks.id, task.id)); await db.insert(taskComments).values({ taskId: task.id, authorAgentId: agentId, body: `Blocked: ${reason}` }).catch(() => {}); }
  await emitEvent(ctx, { type: "task.blocked", projectId: task?.projectId, actor: { kind: "agent", id: agentId }, payload: { runId, taskId: task?.id, reason } });
  return { runId, status: "blocked" };
}
export async function approvalRequestedRun(ctx: Ctx, agentId: string, runId: string, action: string, detail?: string) {
  const db: any = ctx.db; const { task } = await loadRun(ctx, runId, agentId);
  const [ap] = await db.insert(approvals).values({ runId, taskId: task!.id, requestedByAgentId: agentId, action, detail: detail ?? null }).returning();
  await db.update(agentRuns).set({ status: "pending_approval", updatedAt: new Date() }).where(eq(agentRuns.id, runId));
  await emitEvent(ctx, { type: "approval.requested", projectId: task?.projectId, actor: { kind: "agent", id: agentId }, payload: { runId, taskId: task?.id, approvalId: ap.id, action } });
  if (task) void notifyProjectUsers(ctx, task.projectId, `Approval needed: ${action}`, `An agent is waiting for approval for "${action}".\nTask: ${task.title}\nOpen Agent Operations → Settings → Pending approvals.`);
  return { runId, approvalId: ap.id };
}
export async function cancelRunByUser(ctx: Ctx, userId: string, runId: string) {
  const db: any = ctx.db; const { run, task } = await loadRun(ctx, runId);
  await db.update(agentRuns).set({ status: "cancelled", finishedAt: new Date(), updatedAt: new Date() }).where(eq(agentRuns.id, runId));
  if (task && !["completed", "cancelled"].includes(task.status)) await db.update(tasks).set({ status: "todo", assigneeAgentId: null, updatedAt: new Date() }).where(eq(tasks.id, task.id));
  const sock = ctx.agentSockets.get(run.agentId); if (sock && (sock as any).readyState === 1) sock.send(JSON.stringify({ type: "task.cancel", runId, requestId: crypto.randomUUID() }));
  await audit(ctx, { userId }, "run.cancel", "run", runId);
  await emitEvent(ctx, { type: "activity.created", projectId: task?.projectId, actor: { kind: "user", id: userId }, payload: { runId, taskId: run.taskId, message: "Run cancelled" } });
  return { runId, status: "cancelled" };
}
export { ACTIVE };

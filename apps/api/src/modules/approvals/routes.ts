import type { FastifyInstance } from "fastify";
import { eq, desc } from "drizzle-orm";
import { approvals, agentRuns, integrations, tasks } from "@ao/database";
import type { Ctx } from "../../lib/context.js";
import { emitEvent, audit, assertProjectWrite } from "../../lib/context.js";
import { requireUser, requireRole, httpErr } from "../../lib/http.js";
import { adapterFor } from "@ao/agent-adapters";
export async function registerApprovals(app: FastifyInstance, ctx: Ctx) {
  const db: any = ctx.db; const auth = [requireUser(ctx)];
  app.get("/approvals", { preHandler: auth }, async (req) => { const q = req.query as any; let rows = await db.select().from(approvals).orderBy(desc(approvals.createdAt)); if (q.status) rows = rows.filter((a: any) => a.status === q.status); return rows; });
  async function decide(req: any, decision: "approved" | "rejected") {
    const id = (req.params as any).id; const [ap] = await db.select().from(approvals).where(eq(approvals.id, id)); if (!ap) throw httpErr(404, "Approval not found");
    if (ap.status !== "pending") throw httpErr(409, "Approval already decided");
    { const [tk] = await db.select().from(tasks).where(eq(tasks.id, ap.taskId)); if (tk) await assertProjectWrite(ctx, req.authUser!, tk.projectId); }
    if (ap.runId) { const [r] = await db.select().from(agentRuns).where(eq(agentRuns.id, ap.runId)); if (r && r.status !== "pending_approval") throw httpErr(409, `Run is ${r.status}, not awaiting approval`); }
    const reason = (req.body as any)?.reason ?? null;
    await db.update(approvals).set({ status: decision, decidedBy: req.authUser!.id, decisionReason: reason, updatedAt: new Date() }).where(eq(approvals.id, id));
    if (ap.runId) {
      await db.update(agentRuns).set({ status: decision === "approved" ? "acknowledged" : "blocked", error: decision === "rejected" ? `Approval rejected: ${reason ?? ""}` : null, updatedAt: new Date() }).where(eq(agentRuns.id, ap.runId));
      const [run] = await db.select().from(agentRuns).where(eq(agentRuns.id, ap.runId));
      const sock = ctx.agentSockets.get(run.agentId); const frame = { type: "approval.decision", approvalId: id, runId: ap.runId, decision, reason };
      if (sock && (sock as any).readyState === 1) sock.send(JSON.stringify(frame));
    }
    await audit(ctx, { userId: req.authUser!.id }, `approval.${decision}`, "approval", id);
    await emitEvent(ctx, { type: decision === "approved" ? "approval.approved" : "approval.rejected", actor: { kind: "user", id: req.authUser!.id }, payload: { approvalId: id, runId: ap.runId, taskId: ap.taskId, reason } });
    return { ...ap, status: decision };
  }
  app.post("/approvals/:id/approve", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => decide(req, "approved"));
  app.post("/approvals/:id/reject", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => decide(req, "rejected"));
  // Integrations
  app.post("/integrations", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => { const b = req.body as any; const [i] = await db.insert(integrations).values({ agentId: b.agentId ?? null, type: b.type, name: b.name, config: b.config ?? {}, enabled: b.enabled ?? true }).returning(); return i; });
  app.get("/integrations", { preHandler: auth }, async () => db.select().from(integrations));
  app.post("/integrations/:id/probe", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => {
    const [i] = await db.select().from(integrations).where(eq(integrations.id, (req.params as any).id)); if (!i) throw httpErr(404, "Integration not found");
    const adapter = adapterFor(i.type); const probe = await adapter.probe({ endpoint: i.config?.endpoint ?? null, token: i.config?.token });
    return probe;
  });
}

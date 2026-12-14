import type { FastifyInstance } from "fastify";
import { eq, desc } from "drizzle-orm";
import { agents, agentCredentials, agentCapabilities, heartbeats, agentRuns } from "@ao/database";
import { RegisterAgentInput, isBlockedWebhookHost } from "@ao/contracts";
import { newToken, hashToken } from "../../lib/security.js";
import type { Ctx } from "../../lib/context.js";
import { emitEvent, audit } from "../../lib/context.js";
import { requireUser, requireRole, requireAgent, httpErr } from "../../lib/http.js";
export async function issueCredential(ctx: Ctx, agentId: string): Promise<string> {
  const token = newToken(); const db: any = ctx.db;
  await db.insert(agentCredentials).values({ agentId, tokenHash: hashToken(token, ctx.env.AGENT_TOKEN_PEPPER) });
  return token;
}
export async function recordHeartbeat(ctx: Ctx, agentId: string, status?: string, currentRunId?: string | null) {
  const db: any = ctx.db; const now = new Date();
  const [prev] = await db.select().from(agents).where(eq(agents.id, agentId));
  if (!prev || prev.status === "disabled") return;
  const st = status === "working" ? "working" : status === "idle" ? "idle" : "online";
  await db.update(agents).set({ status: st, lastHeartbeatAt: now, updatedAt: now }).where(eq(agents.id, agentId));
  await db.insert(heartbeats).values({ agentId, status: st, currentRunId: currentRunId ?? null });
  // Only broadcast on status change: a heartbeat every 15s must not flood the timeline.
  if (prev.status !== st) await emitEvent(ctx, { type: "agent.status_changed", actor: { kind: "agent", id: agentId }, payload: { agentId, from: prev.status, status: st, currentRunId: currentRunId ?? null } }).catch(() => {});
}
export async function registerAgents(app: FastifyInstance, ctx: Ctx) {
  const db: any = ctx.db;
  app.post("/agents", { preHandler: [requireUser(ctx), requireRole("admin", "operator")] }, async (req) => {
    const input = RegisterAgentInput.parse(req.body);
    const [a] = await db.insert(agents).values({ name: input.name, description: input.description ?? null, runtimeType: input.runtimeType, host: input.host ?? null, environment: input.environment ?? null, version: input.version ?? null, allowConcurrent: input.allowConcurrent, webhookUrl: input.webhookUrl ?? null }).returning();
    for (const c of input.capabilities) await db.insert(agentCapabilities).values({ agentId: a.id, capability: c }).catch(() => {});
    const token = await issueCredential(ctx, a.id);
    await audit(ctx, { userId: req.authUser!.id }, "agent.register", "agent", a.id);
    await emitEvent(ctx, { type: "agent.connected", actor: { kind: "user", id: req.authUser!.id }, payload: { agentId: a.id, name: a.name, registered: true } });
    return { ...a, token }; // shown once
  });
  app.get("/agents", { preHandler: [requireUser(ctx)] }, async () => {
    const rows = await db.select().from(agents).orderBy(desc(agents.createdAt));
    const caps = await db.select().from(agentCapabilities);
    const runs = await db.select().from(agentRuns);
    return rows.map((a: any) => ({ ...a, capabilities: caps.filter((c: any) => c.agentId === a.id).map((c: any) => c.capability), currentRun: runs.find((r: any) => r.agentId === a.id && ["queued", "dispatched", "acknowledged", "running", "blocked", "pending_approval"].includes(r.status)) ?? null }));
  });
  app.get("/agents/:id", { preHandler: [requireUser(ctx)] }, async (req) => { const { id } = req.params as any; const [a] = await db.select().from(agents).where(eq(agents.id, id)); if (!a) throw httpErr(404, "Agent not found"); const caps = await db.select().from(agentCapabilities).where(eq(agentCapabilities.agentId, id)); return { ...a, capabilities: caps.map((c: any) => c.capability) }; });
  app.patch("/agents/:id", { preHandler: [requireUser(ctx), requireRole("admin", "operator")] }, async (req) => { const { id } = req.params as any; const b = req.body as any; if (b.webhookUrl && isBlockedWebhookHost(b.webhookUrl)) throw httpErr(400, "webhookUrl must be a public http(s) URL (private/loopback hosts are blocked to prevent SSRF)"); const [a] = await db.update(agents).set({ name: b.name, description: b.description, host: b.host, environment: b.environment, version: b.version, webhookUrl: b.webhookUrl ?? null, allowConcurrent: b.allowConcurrent, updatedAt: new Date() }).where(eq(agents.id, id)).returning(); if (Array.isArray(b.capabilities)) { await db.delete(agentCapabilities).where(eq(agentCapabilities.agentId, id)); for (const c of b.capabilities) await db.insert(agentCapabilities).values({ agentId: id, capability: c }).catch(() => {}); } await audit(ctx, { userId: req.authUser!.id }, "agent.update", "agent", id); return a; });
  app.delete("/agents/:id", { preHandler: [requireUser(ctx), requireRole("admin")] }, async (req) => { const { id } = req.params as any; await db.update(agents).set({ status: "disabled" }).where(eq(agents.id, id)); await audit(ctx, { userId: req.authUser!.id }, "agent.disable", "agent", id); return { ok: true }; });
  app.post("/agents/:id/enable", { preHandler: [requireUser(ctx), requireRole("admin")] }, async (req) => { const { id } = req.params as any; const [a] = await db.update(agents).set({ status: "offline", updatedAt: new Date() }).where(eq(agents.id, id)).returning(); if (!a) throw httpErr(404, "Agent not found"); await audit(ctx, { userId: req.authUser!.id }, "agent.enable", "agent", id); return a; });
  app.post("/agents/:id/credentials/rotate", { preHandler: [requireUser(ctx), requireRole("admin", "operator")] }, async (req) => {
    const { id } = req.params as any;
    await db.update(agentCredentials).set({ revokedAt: new Date() }).where(eq(agentCredentials.agentId, id));
    const token = await issueCredential(ctx, id);
    await audit(ctx, { userId: req.authUser!.id }, "agent.credential.rotate", "agent", id);
    return { token };
  });
  app.post("/agents/:id/credentials/revoke", { preHandler: [requireUser(ctx), requireRole("admin")] }, async (req) => { const { id } = req.params as any; await db.update(agentCredentials).set({ revokedAt: new Date() }).where(eq(agentCredentials.agentId, id)); await audit(ctx, { userId: req.authUser!.id }, "agent.credential.revoke", "agent", id); return { ok: true }; });
  app.get("/agents/:id/heartbeats", { preHandler: [requireUser(ctx)] }, async (req) => { const { id } = req.params as any; return db.select().from(heartbeats).where(eq(heartbeats.agentId, id)).orderBy(desc(heartbeats.createdAt)).limit(100); });
  app.get("/agents/:id/runs", { preHandler: [requireUser(ctx)] }, async (req) => { const { id } = req.params as any; return db.select().from(agentRuns).where(eq(agentRuns.agentId, id)).orderBy(desc(agentRuns.createdAt)).limit(100); });
  // Agent-authenticated REST surface
  app.post("/agent/heartbeat", async (req) => { const agentId = await requireAgent(ctx, req as any); const b = (req.body as any) ?? {}; await recordHeartbeat(ctx, agentId, b.status, b.currentRunId); return { ok: true }; });
  app.put("/agent/capabilities", async (req) => { const agentId = await requireAgent(ctx, req as any); const caps: string[] = (req.body as any)?.capabilities ?? []; const db2: any = ctx.db; await db2.delete(agentCapabilities).where(eq(agentCapabilities.agentId, agentId)); for (const c of caps) await db2.insert(agentCapabilities).values({ agentId, capability: c }).catch(() => {}); return { ok: true, capabilities: caps }; });
  app.patch("/agent/me", async (req) => { const agentId = await requireAgent(ctx, req as any); const b = req.body as any; const [a] = await db.update(agents).set({ name: b.name, version: b.version, host: b.host, environment: b.environment, updatedAt: new Date() }).where(eq(agents.id, agentId)).returning(); return a; });
}

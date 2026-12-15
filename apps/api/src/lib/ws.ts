import type { FastifyInstance } from "fastify";
import { AgentToServerFrame, DomainEvent } from "@ao/event-schemas";
import { verifyJwt } from "./security.js";
import { requireAgent } from "./http.js";
import { recordHeartbeat } from "../modules/agents/routes.js";
import { ackRun, progressRun, completeRun, failRun, blockedRun, approvalRequestedRun } from "../modules/runs/service.js";
import { projectIdsForUser } from "./context.js";
import type { Ctx } from "./context.js";
export async function registerWs(app: FastifyInstance, ctx: Ctx) {
  app.get("/ws", { websocket: true } as any, async (socket: any, req: any) => {
    const q = req.query as any; const token = q.token as string;
    let user: any;
    try { user = verifyJwt(token, ctx.env.JWT_SECRET); } catch { socket.send(JSON.stringify({ error: "unauthorized" })); socket.close(4401, "unauthorized"); return; }
    const projectIds = await projectIdsForUser(ctx, user.sub, user.role);
    const entry = { ws: socket as any, userId: user.sub, role: user.role, projectIds };
    ctx.userSockets.add(entry);
    // replay missed events
    if (q.after) {
      const db: any = ctx.db; const { activityEvents } = await import("@ao/database");
      const rows = await db.select().from(activityEvents);
      for (const r of rows.filter((x: any) => Number(x.seq) > Number(q.after)).sort((a: any, b: any) => Number(a.seq) - Number(b.seq))) {
        if (projectIds && r.projectId && !projectIds.includes(r.projectId)) continue;
        socket.send(JSON.stringify({ id: r.id, seq: Number(r.seq), type: r.type, version: 1, occurredAt: new Date(r.occurredAt).toISOString(), projectId: r.projectId, actor: { kind: r.actorKind, id: r.actorId }, payload: r.payload }));
      }
    }
    socket.on("close", () => ctx.userSockets.delete(entry));
    socket.on("message", (raw: any) => { try { const m = JSON.parse(String(raw)); if (m.type === "ping") socket.send(JSON.stringify({ type: "pong" })); } catch {} });
  });
  app.get("/agent/ws", { websocket: true } as any, async (socket: any, req: any) => {
    let agentId: string;
    try { agentId = await requireAgent(ctx, req as any); } catch { socket.send(JSON.stringify({ error: "unauthorized" })); socket.close(4401, "unauthorized"); return; }
    ctx.agentSockets.set(agentId, socket as any);
    await recordHeartbeat(ctx, agentId, "online").catch(() => {});
    const { emitEvent } = await import("./context.js");
    const { dispatchQueuedRuns } = await import("./dispatch.js");
    await emitEvent(ctx, { type: "agent.connected", actor: { kind: "agent", id: agentId }, payload: { agentId } }).catch(() => {});
    // Deliver any runs that were queued while this agent's runner was offline.
    void dispatchQueuedRuns(ctx, agentId).catch(() => {});
    socket.on("message", async (raw: any) => {
      let frame: any;
      try { frame = AgentToServerFrame.parse(JSON.parse(String(raw))); } catch { return; }
      try {
        switch (frame.type) {
          case "heartbeat": await recordHeartbeat(ctx, agentId, frame.status, frame.currentRunId ?? null); break;
          case "ack": { const r: any = await ackRun(ctx, agentId, frame.runId); socket.send(JSON.stringify({ type: "run.accepted", runId: frame.runId, requiresApproval: r.status === "pending_approval" })); break; }
          case "progress": await progressRun(ctx, agentId, frame.runId, frame.progress, frame.message, frame.tokenUsage ?? undefined); break;
          case "complete": await completeRun(ctx, agentId, frame.runId, frame.resultSummary, frame.tokenUsage ?? undefined); break;
          case "fail": await failRun(ctx, agentId, frame.runId, frame.error); break;
          case "blocked": await blockedRun(ctx, agentId, frame.runId, frame.reason); break;
          case "approval_requested": await approvalRequestedRun(ctx, agentId, frame.runId, frame.action, frame.detail); break;
        }
      } catch (e: any) { socket.send(JSON.stringify({ type: "error", error: e.message })); }
    });
    socket.on("close", async () => {
      if (ctx.agentSockets.get(agentId) === (socket as any)) ctx.agentSockets.delete(agentId);
      const db: any = ctx.db; const { agents } = await import("@ao/database"); const { eq } = await import("drizzle-orm");
      const [a] = await db.select().from(agents).where(eq(agents.id, agentId));
      if (a && a.status !== "disabled") await db.update(agents).set({ status: "offline" }).where(eq(agents.id, agentId));
      await emitEvent(ctx, { type: "agent.disconnected", actor: { kind: "agent", id: agentId }, payload: { agentId } }).catch(() => {});
    });
  });
  // fan-out in-process + redis
  const onEvent = (evt: any) => {
    const parsed = DomainEvent.safeParse(evt); if (!parsed.success) return;
    for (const u of ctx.userSockets) {
      if (u.projectIds && evt.projectId && !u.projectIds.includes(evt.projectId)) continue;
      try { u.ws.send(JSON.stringify(evt)); } catch {}
    }
  };
  ctx.bus.on("event", onEvent);
  if (ctx.redis) {
    const sub = ctx.redis.duplicate();
    await sub.subscribe("ao:events", "ao:deliver").catch(() => {});
    sub.on("message", async (channel: string, msg: string) => {
      if (channel === "ao:events") { try { onEvent(JSON.parse(msg)); } catch {} }
      if (channel === "ao:deliver") {
        try { const { agentId, frame, replyChannel } = JSON.parse(msg); const sock = ctx.agentSockets.get(agentId); const ok = !!(sock && (sock as any).readyState === 1); if (ok) sock!.send(JSON.stringify(frame));
          const pub = ctx.redis!.duplicate(); await pub.publish(replyChannel, JSON.stringify({ delivered: ok })); await pub.quit(); } catch {}
      }
    });
    (ctx as any)._redisSub = sub;
  }
}

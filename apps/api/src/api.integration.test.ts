import { describe, it, expect, beforeAll, afterAll } from "vitest";
import WebSocket from "ws";
import { AgentClient } from "@ao/sdk";
import { buildApp } from "./app.js";
let app: any, base: string, token: string, projectId: string;
const auth = () => ({ authorization: `Bearer ${token}`, "content-type": "application/json" });
async function req(method: string, path: string, body?: unknown, headers: any = auth()) {
  const res = await app.inject({ method, url: path, headers, payload: body ? JSON.stringify(body) : undefined });
  let parsed: any = {}; try { parsed = res.json(); } catch {}
  return { status: res.statusCode, body: parsed };
}
async function waitFor(fn: () => Promise<boolean>, timeout = 20000) { const t0 = Date.now(); while (Date.now() - t0 < timeout) { if (await fn()) return; await new Promise((r) => setTimeout(r, 300)); } throw new Error("waitFor timeout"); }
beforeAll(async () => {
  const built = await buildApp({ env: { NODE_ENV: "test", DATABASE_URL: "pglite://memory", REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6379", JWT_SECRET: "test-secret-for-integration-1234", AGENT_TOKEN_PEPPER: "test-pepper-integration", LOG_LEVEL: "silent", EMBED_WORKER: "1" } as any });
  app = built.app; await app.listen({ port: 0, host: "127.0.0.1" });
  base = `http://127.0.0.1:${app.server.address().port}`;
  const r = await req("POST", "/auth/register", { email: "admin@test.local", password: "password-123", name: "Admin" }, { "content-type": "application/json" });
  expect(r.status, JSON.stringify(r.body)).toBe(200); token = r.body.accessToken; expect(r.body.user.role).toBe("admin");
});
afterAll(async () => { await app?.close(); });
describe("agent operations platform", () => {
  it("health + rbac: second user is viewer and cannot create projects", async () => {
    expect((await req("GET", "/health", undefined, {})).body.status).toBe("ok");
    const u2 = await req("POST", "/auth/register", { email: "viewer@test.local", password: "password-123", name: "V" }, { "content-type": "application/json" });
    expect(u2.body.user.role).toBe("viewer");
    const denied = await req("POST", "/projects", { name: "nope" }, { authorization: `Bearer ${u2.body.accessToken}`, "content-type": "application/json" });
    expect(denied.status).toBe(403);
  });
  it("full dispatch flow: task -> outbox -> queue -> SDK agent -> completed", async () => {
    projectId = (await req("POST", "/projects", { name: "Core" })).body.id;
    const agentRes = await req("POST", "/agents", { name: "worker-1", runtimeType: "generic", capabilities: ["code"] });
    expect(agentRes.status, JSON.stringify(agentRes.body)).toBe(200);
    const agentToken = agentRes.body.token; expect(typeof agentToken).toBe("string"); expect(agentToken.length).toBeGreaterThan(20);
    const client = new AgentClient({ endpoint: base, token: agentToken, heartbeatMs: 2000, handler: async (task, c) => { await c.reportProgress({ taskId: task.taskId, progress: 50, message: "halfway" }); return { summary: "done by sdk" }; } });
    await client.connect();
    await waitFor(async () => (await req("GET", `/agents/${agentRes.body.id}`)).body.status === "online");
    const task = (await req("POST", "/tasks", { projectId, title: "Do the thing" })).body;
    const assigned = await req("POST", `/tasks/${task.id}/assign`, { agentId: agentRes.body.id });
    expect(assigned.status, JSON.stringify(assigned.body)).toBe(200);
    const runId = assigned.body.run.id;
    await waitFor(async () => (await req("GET", `/runs/${runId}`)).body.status === "completed");
    const run = (await req("GET", `/runs/${runId}`)).body; expect(run.resultSummary).toBe("done by sdk"); expect(run.progress).toBe(100);
    const doneTask = (await req("GET", `/tasks/${task.id}`)).body; expect(doneTask.status).toBe("completed");
    const events = (await req("GET", `/events?projectId=${projectId}`)).body;
    expect(events.some((e: any) => e.type === "task.created")).toBe(true);
    expect(events.some((e: any) => e.type === "run.completed")).toBe(true);
    const seqs = events.map((e: any) => e.seq); expect(seqs).toEqual([...seqs].sort((a: number, b: number) => a - b));
    const replay = (await req("GET", `/events?after=${seqs[0]}`)).body; expect(replay.every((e: any) => e.seq > seqs[0])).toBe(true);
    await client.disconnect();
  }, 60000);
  it("failed run returns task to todo (never permanently failed)", async () => {
    const agentRes = await req("POST", "/agents", { name: "flaky", runtimeType: "generic" });
    const client = new AgentClient({ endpoint: base, token: agentRes.body.token, heartbeatMs: 2000, handler: async () => { throw new Error("boom"); } });
    await client.connect();
    const task = (await req("POST", "/tasks", { projectId, title: "Will fail" })).body;
    const assigned = await req("POST", `/tasks/${task.id}/assign`, { agentId: agentRes.body.id });
    const runId = assigned.body.run.id;
    await waitFor(async () => (await req("GET", `/runs/${runId}`)).body.status === "failed");
    expect((await req("GET", `/tasks/${task.id}`)).body.status).toBe("todo");
    await client.disconnect();
  }, 60000);
  it("agent credential rotation revokes the old token", async () => {
    const a = (await req("POST", "/agents", { name: "rotator" })).body;
    const rotated = (await req("POST", `/agents/${a.id}/credentials/rotate`, {})).body;
    expect(rotated.token).not.toBe(a.token);
    const res = await app.inject({ method: "POST", url: "/agent/heartbeat", headers: { authorization: `Bearer ${a.token}`, "content-type": "application/json" }, payload: "{}" });
    expect(res.statusCode).toBe(401);
    const res2 = await app.inject({ method: "POST", url: "/agent/heartbeat", headers: { authorization: `Bearer ${rotated.token}`, "content-type": "application/json" }, payload: "{}" });
    expect(res2.statusCode).toBe(200);
  });
  it("approval-required task gates execution until a human decides", async () => {
    const agentRes = await req("POST", "/agents", { name: "gated" });
    const wsUrl = `${base.replace("http", "ws")}/agent/ws`;
    const ws = new WebSocket(wsUrl, { headers: { authorization: `Bearer ${agentRes.body.token}` } });
    await new Promise<void>((res, rej) => { ws.once("open", () => res()); ws.once("error", rej); });
    const task = (await req("POST", "/tasks", { projectId, title: "Needs approval", approvalRequired: true })).body;
    const assigned = await req("POST", `/tasks/${task.id}/assign`, { agentId: agentRes.body.id });
    const runId = assigned.body.run.id;
    const dispatch: any = await new Promise((resolve) => { ws.on("message", (m) => { const f = JSON.parse(String(m)); if (f.type === "task.dispatch") resolve(f); }); setTimeout(() => resolve(null), 15000); });
    expect(dispatch?.runId).toBe(runId);
    ws.send(JSON.stringify({ type: "ack", runId }));
    await waitFor(async () => (await req("GET", `/runs/${runId}`)).body.status === "pending_approval");
    const approvals = (await req("GET", "/approvals?status=pending")).body; const ap = approvals.find((a: any) => a.runId === runId); expect(ap).toBeTruthy();
    const decided = await req("POST", `/approvals/${ap.id}/approve`, {});
    expect(decided.body.status).toBe("approved");
    await waitFor(async () => (await req("GET", `/runs/${runId}`)).body.status === "acknowledged");
    ws.send(JSON.stringify({ type: "complete", runId, resultSummary: "after approval" }));
    await waitFor(async () => (await req("GET", `/runs/${runId}`)).body.status === "completed");
    ws.close();
  }, 60000);
  it("dependency cycle is rejected and incomplete deps block assignment", async () => {
    const t1 = (await req("POST", "/tasks", { projectId, title: "A" })).body;
    const t2 = (await req("POST", "/tasks", { projectId, title: "B" })).body;
    expect((await req("POST", `/tasks/${t1.id}/dependencies`, { dependsOnTaskId: t2.id })).status).toBe(200);
    expect((await req("POST", `/tasks/${t2.id}/dependencies`, { dependsOnTaskId: t1.id })).status).toBe(400);
    const a = (await req("POST", "/agents", { name: "dep-agent" })).body;
    expect((await req("POST", `/tasks/${t1.id}/assign`, { agentId: a.id })).status).toBe(409);
  });
  it("user ws receives incremental events", async () => {
    const ws = new WebSocket(`${base.replace("http", "ws")}/ws?token=${token}`);
    await new Promise<void>((res, rej) => { ws.once("open", () => res()); ws.once("error", rej); });
    const gotP = new Promise<any>((resolve) => { ws.on("message", (m) => { const e = JSON.parse(String(m)); if (e.type === "task.created") resolve(e); }); setTimeout(() => resolve(null), 8000); });
    await req("POST", "/tasks", { projectId, title: "live event" });
    const got = await gotP;
    expect(got?.type).toBe("task.created");
    ws.close();
  }, 30000);
});

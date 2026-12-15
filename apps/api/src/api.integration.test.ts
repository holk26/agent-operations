import { describe, it, expect, beforeAll, afterAll } from "vitest";
import WebSocket from "ws";
import { AgentClient } from "@agent-operations/sdk";
import { buildApp } from "./app.js";
import { agentRuns } from "@ao/database";
import { sweepTimeoutsAndOffline, handleDispatchFailure } from "./lib/dispatch.js";
import { sentEmails } from "./lib/mailer.js";
let app: any, base: string, token: string, projectId: string;
const auth = () => ({ authorization: `Bearer ${token}`, "content-type": "application/json" });
async function req(method: string, path: string, body?: unknown, headers: any = auth()) {
  const hdrs = { ...headers }; if (body === undefined) delete hdrs["content-type"];
  const res = await app.inject({ method, url: path, headers: hdrs, payload: body ? JSON.stringify(body) : undefined });
  let parsed: any = {}; try { parsed = res.json(); } catch {}
  return { status: res.statusCode, body: parsed };
}
async function waitFor(fn: () => Promise<boolean>, timeout = 20000) { const t0 = Date.now(); while (Date.now() - t0 < timeout) { if (await fn()) return; await new Promise((r) => setTimeout(r, 300)); } throw new Error("waitFor timeout"); }
beforeAll(async () => {
  const built = await buildApp({ env: { NODE_ENV: "test", DATABASE_URL: "pglite://memory", REDIS_URL: process.env.REDIS_URL && process.env.REDIS_URL.trim() ? process.env.REDIS_URL : "redis://localhost:6379/9", JWT_SECRET: "test-secret-for-integration-1234", AGENT_TOKEN_PEPPER: "test-pepper-integration", LOG_LEVEL: "silent", EMBED_WORKER: "1", STORAGE_DIR: "/tmp/opencode/test-uploads", RATE_LIMIT_MAX: 100000 } as any });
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
  it("offline runner: run stays queued on dispatch failure and is delivered when the runner connects", async () => {
    const agentRes = await req("POST", "/agents", { name: "sleepy-runner", runtimeType: "hermes" });
    const agentId = agentRes.body.id;
    const task = (await req("POST", "/tasks", { projectId, title: "Run after wakeup" })).body;
    const assigned = await req("POST", `/tasks/${task.id}/assign`, { agentId });
    const runId = assigned.body.run.id;
    await waitFor(async () => (await req("GET", `/runs/${runId}`)).body.status === "queued");
    await handleDispatchFailure(app.ctx, runId, "Agent offline — waiting for runner connection", { offline: true });
    const queuedRun = (await req("GET", `/runs/${runId}`)).body;
    expect(queuedRun.status).toBe("queued");
    expect(queuedRun.error).toContain("waiting for runner");
    expect(queuedRun.finishedAt).toBeNull();
    const stillAssigned = (await req("GET", `/tasks/${task.id}`)).body;
    expect(stillAssigned.status).toBe("todo");
    expect(stillAssigned.assigneeAgentId).toBe(agentId);
    let received = "";
    const client = new AgentClient({ endpoint: base, token: agentRes.body.token, heartbeatMs: 2000, handler: async (t) => { received = t.title; return { summary: "woke up and finished" }; } });
    await client.connect();
    await waitFor(async () => (await req("GET", `/runs/${runId}`)).body.status === "completed");
    expect(received).toBe("Run after wakeup");
    expect((await req("GET", `/runs/${runId}`)).body.resultSummary).toBe("woke up and finished");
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

  it("agent registration rejects SSRF webhook targets", async () => {
    expect((await req("POST", "/agents", { name: "ssrf", webhookUrl: "http://169.254.169.254/latest/meta-data" })).status).toBe(400);
    expect((await req("POST", "/agents", { name: "ssrf2", webhookUrl: "http://localhost:9000/hook" })).status).toBe(400);
  });
  it("disabled agent credentials are rejected everywhere", async () => {
    const a = (await req("POST", "/agents", { name: "to-disable" })).body;
    expect((await req("DELETE", `/agents/${a.id}`)).status).toBe(200);
    const res = await app.inject({ method: "POST", url: "/agent/heartbeat", headers: { authorization: `Bearer ${a.token}`, "content-type": "application/json" }, payload: "{}" });
    expect(res.statusCode).toBe(401);
    expect((await req("POST", `/agents/${a.id}/enable`, {})).status).toBe(200);
    const res2 = await app.inject({ method: "POST", url: "/agent/heartbeat", headers: { authorization: `Bearer ${a.token}`, "content-type": "application/json" }, payload: "{}" });
    expect(res2.statusCode).toBe(200);
  });
  it("heartbeat broadcasts status_changed only on change (no timeline spam)", async () => {
    const a = (await req("POST", "/agents", { name: "hb-agent" })).body;
    const hb = (status: string) => app.inject({ method: "POST", url: "/agent/heartbeat", headers: { authorization: `Bearer ${a.token}`, "content-type": "application/json" }, payload: JSON.stringify({ status }) });
    expect((await hb("online")).statusCode).toBe(200);
    expect((await hb("online")).statusCode).toBe(200);
    expect((await hb("working")).statusCode).toBe(200);
    const evs = (await req("GET", `/events?actorId=${a.id}&type=agent.status_changed`)).body;
    expect(evs.length).toBe(2);
    expect(evs.some((e: any) => e.type === "agent.heartbeat")).toBe(false);
  });
  it("assignment guards: completed task and double-assignment are rejected", async () => {
    const done = (await req("POST", "/tasks", { projectId, title: "already done" })).body;
    await req("PATCH", `/tasks/${done.id}`, { status: "todo" });
    await req("PATCH", `/tasks/${done.id}`, { status: "in_progress" });
    await req("PATCH", `/tasks/${done.id}`, { status: "completed" });
    const a1 = (await req("POST", "/agents", { name: "guard-agent" })).body;
    expect((await req("POST", `/tasks/${done.id}/assign`, { agentId: a1.id })).status).toBe(409);
    const t = (await req("POST", "/tasks", { projectId, title: "single assignment" })).body;
    expect((await req("POST", `/tasks/${t.id}/assign`, { agentId: a1.id })).status).toBe(200);
    const a2 = (await req("POST", "/agents", { name: "guard-agent-2" })).body;
    expect((await req("POST", `/tasks/${t.id}/assign`, { agentId: a2.id })).status).toBe(409);
  });
  it("cancelling a task cancels its active run", async () => {
    const a = (await req("POST", "/agents", { name: "cancel-agent" })).body;
    const t = (await req("POST", "/tasks", { projectId, title: "cancel me" })).body;
    const runId = (await req("POST", `/tasks/${t.id}/assign`, { agentId: a.id })).body.run.id;
    expect((await req("POST", `/tasks/${t.id}/cancel`, {})).status).toBe(200);
    expect((await req("GET", `/runs/${runId}`)).body.status).toBe("cancelled");
    expect((await req("GET", `/tasks/${t.id}`)).body.status).toBe("cancelled");
  });
  it("approval gate: progress is blocked while pending; SDK handler waits for approval", async () => {
    // raw agent: progress during pending_approval -> 409, after approve -> 200
    const raw = (await req("POST", "/agents", { name: "gate-raw" })).body;
    const ws = new WebSocket(`${base.replace("http", "ws")}/agent/ws`, { headers: { authorization: `Bearer ${raw.token}` } });
    await new Promise<void>((res, rej) => { ws.once("open", () => res()); ws.once("error", rej); });
    const t1 = (await req("POST", "/tasks", { projectId, title: "gate raw", approvalRequired: true })).body;
    const runId1 = (await req("POST", `/tasks/${t1.id}/assign`, { agentId: raw.id })).body.run.id;
    const dispatch: any = await new Promise((resolve) => { ws.on("message", (m) => { const f = JSON.parse(String(m)); if (f.type === "task.dispatch") resolve(f); }); setTimeout(() => resolve(null), 15000); });
    expect(dispatch?.runId).toBe(runId1);
    ws.send(JSON.stringify({ type: "ack", runId: runId1 }));
    await waitFor(async () => (await req("GET", `/runs/${runId1}`)).body.status === "pending_approval");
    const prog = await app.inject({ method: "POST", url: `/agent/runs/${runId1}/progress`, headers: { authorization: `Bearer ${raw.token}`, "content-type": "application/json" }, payload: JSON.stringify({ progress: 10 }) });
    expect(prog.statusCode).toBe(409);
    const ap = (await req("GET", "/approvals?status=pending")).body.find((x: any) => x.runId === runId1);
    await req("POST", `/approvals/${ap.id}/approve`, {});
    const prog2 = await app.inject({ method: "POST", url: `/agent/runs/${runId1}/progress`, headers: { authorization: `Bearer ${raw.token}`, "content-type": "application/json" }, payload: JSON.stringify({ progress: 10 }) });
    expect(prog2.statusCode).toBe(200);
    ws.close();
    // SDK agent: handler must not run until approved
    let ran = false;
    const sdkAgent = (await req("POST", "/agents", { name: "gate-sdk" })).body;
    const client = new AgentClient({ endpoint: base, token: sdkAgent.token, heartbeatMs: 2000, handler: async () => { ran = true; return { summary: "sdk gated done" }; } });
    await client.connect();
    const t2 = (await req("POST", "/tasks", { projectId, title: "gate sdk", approvalRequired: true })).body;
    const runId2 = (await req("POST", `/tasks/${t2.id}/assign`, { agentId: sdkAgent.id })).body.run.id;
    await waitFor(async () => (await req("GET", `/runs/${runId2}`)).body.status === "pending_approval");
    await new Promise((r) => setTimeout(r, 800));
    expect(ran).toBe(false);
    const ap2 = (await req("GET", "/approvals?status=pending")).body.find((x: any) => x.runId === runId2);
    await req("POST", `/approvals/${ap2.id}/approve`, {});
    await waitFor(async () => (await req("GET", `/runs/${runId2}`)).body.status === "completed");
    expect(ran).toBe(true);
    await client.disconnect();
  }, 90000);
  it("project isolation: task/event lists are scoped; member removal is per-project", async () => {
    const u = await req("POST", "/auth/register", { email: `iso-${Date.now()}@test.local`, password: "password-123", name: "Iso" }, { "content-type": "application/json" });
    const uH = { authorization: `Bearer ${u.body.accessToken}`, "content-type": "application/json" };
    const p2 = (await req("POST", "/projects", { name: "IsoProj" })).body;
    await req("POST", `/projects/${projectId}/members`, { userId: u.body.user.id });
    await req("POST", `/projects/${p2.id}/members`, { userId: u.body.user.id });
    const t2 = (await req("POST", "/tasks", { projectId: p2.id, title: "iso secret" })).body;
    let mine = (await req("GET", "/tasks", undefined, uH)).body;
    expect(mine.some((t: any) => t.id === t2.id)).toBe(true);
    await req("DELETE", `/projects/${p2.id}/members/${u.body.user.id}`);
    mine = (await req("GET", "/tasks", undefined, uH)).body;
    expect(mine.some((t: any) => t.id === t2.id)).toBe(false);
    expect((await req("GET", `/projects/${p2.id}`, undefined, uH)).status).toBe(403);
    expect((await req("GET", `/projects/${projectId}`, undefined, uH)).status).toBe(200);
    const evs = (await req("GET", `/events?projectId=${p2.id}`, undefined, uH)).body;
    expect(evs.length).toBe(0);
  });
  it("teams: project roles are enforced, invites accepted by new users, members listed with emails", async () => {
    const reg = await req("POST", "/auth/register", { email: `team-${Date.now()}@test.local`, password: "password-123", name: "Teammate" }, { "content-type": "application/json" });
    const uid = reg.body.user.id;
    const uH = { authorization: `Bearer ${reg.body.accessToken}`, "content-type": "application/json" };
    // promote to global operator, but project role starts as viewer
    expect((await req("PATCH", `/users/${uid}`, { role: "operator" })).status).toBe(200);
    const p3 = (await req("POST", "/projects", { name: "TeamProj" })).body;
    await req("POST", `/projects/${p3.id}/members`, { userId: uid, role: "viewer" });
    expect((await req("POST", "/tasks", { projectId: p3.id, title: "viewer cannot" }, uH)).status).toBe(403);
    expect((await req("PATCH", `/projects/${p3.id}/members/${uid}`, { role: "operator" })).status).toBe(200);
    // JWT claims are frozen at login; re-login to pick up the operator role
    const relogin = await req("POST", "/auth/login", { email: reg.body.user.email, password: "password-123" }, { "content-type": "application/json" });
    const uH2 = { authorization: `Bearer ${relogin.body.accessToken}`, "content-type": "application/json" };
    expect((await req("POST", "/tasks", { projectId: p3.id, title: "operator can" }, uH2)).status).toBe(200);
    const members = (await req("GET", `/projects/${p3.id}/members`)).body;
    expect(members.some((m: any) => m.email?.startsWith("team-") && m.role === "operator")).toBe(true);
    // invite flow for a not-yet-registered email
    const invEmail = `invited-${Date.now()}@test.local`;
    const inv = await req("POST", `/projects/${p3.id}/invite`, { email: invEmail, role: "operator" });
    expect(inv.status).toBe(200); expect(inv.body.inviteToken).toBeTruthy();
    const reg2 = await req("POST", "/auth/register", { email: invEmail, password: "password-123", name: "Invited" }, { "content-type": "application/json" });
    const u2H = { authorization: `Bearer ${reg2.body.accessToken}`, "content-type": "application/json" };
    const mine = (await req("GET", "/invitations", undefined, u2H)).body;
    expect(mine.length).toBe(1);
    expect((await req("POST", `/invitations/${mine[0].id}/accept`, {}, u2H)).status).toBe(200);
    expect((await req("GET", `/projects/${p3.id}`, undefined, u2H)).status).toBe(200);
    // assigning a task to a user creates a notification for them
    const t = (await req("POST", "/tasks", { projectId: p3.id, title: "notify me" })).body;
    await req("POST", `/tasks/${t.id}/assign`, { userId: uid });
    const notifs = (await req("GET", "/notifications", undefined, uH2)).body;
    expect(notifs.some((n: any) => n.taskId === t.id)).toBe(true);
    // shared workspace: enriched assignee + named comments, and non-members cannot be assigned
    const enriched = (await req("GET", `/tasks/${t.id}`, undefined, uH2)).body;
    expect(enriched.assigneeName).toBe("Teammate");
    expect(enriched.assigneeKind).toBe("user");
    const outsider = await req("POST", "/auth/register", { email: `outsider-${Date.now()}@test.local`, password: "password-123", name: "Outsider" }, { "content-type": "application/json" });
    expect((await req("POST", `/tasks/${t.id}/assign`, { userId: outsider.body.user.id })).status).toBe(409);
    await req("POST", `/tasks/${t.id}/comments`, { body: "Human + agent thread" });
    const thread = (await req("GET", `/tasks/${t.id}/comments`, undefined, uH2)).body;
    expect(thread[0].authorName).toBe("Admin");
    expect(thread[0].authorKind).toBe("user");
  });
  it("skill & MCP catalog: seeded entries, versioning, agent-token reads, write protection", async () => {
    const skills = (await req("GET", "/skills")).body;
    expect(skills.some((s: any) => s.slug === "code-review")).toBe(true);
    const mcps = (await req("GET", "/mcp-servers")).body;
    expect(mcps.some((m: any) => m.slug === "filesystem")).toBe(true);
    const created = await req("POST", "/skills", { slug: "deploy-checklist", name: "Deploy checklist", description: "Pre-release checks", category: "ops", tags: ["deploy"], version: "1.0.0", content: "# v1\nchecklist one" });
    expect(created.status).toBe(200);
    const v2 = await req("POST", "/skills/deploy-checklist/versions", { version: "1.1.0", content: "# v2\nchecklist two", changelog: "added rollback step" });
    expect(v2.status).toBe(200);
    const latest: any = (await req("GET", "/skills/deploy-checklist")).body;
    expect(latest.version).toBe("1.1.0"); expect(latest.content).toContain("checklist two");
    const old: any = (await req("GET", "/skills/deploy-checklist?version=1.0.0")).body;
    expect(old.content).toContain("checklist one");
    const mcpCreated = await req("POST", "/mcp-servers", { slug: "my-db", name: "My DB", transport: "http", url: "https://db.example.com/mcp", envVars: [{ name: "DB_TOKEN", required: true }] });
    expect(mcpCreated.status).toBe(200);
    // agents can read the catalog with their agent token, but cannot write
    const ag = (await req("POST", "/agents", { name: "catalog-reader" })).body;
    const aH = { authorization: `Bearer ${ag.token}`, "content-type": "application/json" };
    expect((await req("GET", "/skills/code-review", undefined, aH)).status).toBe(200);
    expect((await req("GET", "/mcp-servers", undefined, aH)).status).toBe(200);
    expect((await req("POST", "/skills", { slug: "nope", name: "Nope", content: "x" }, aH)).status).toBe(401);
    expect((await req("GET", "/skills/does-not-exist")).status).toBe(404);
  });
  it("password reset flow: forgot → reset → login (token single-use)", async () => {
    await req("POST", "/auth/register", { email: "reset-me@test.local", password: "password-123", name: "Reset Me" }, { "content-type": "application/json" });
    const ghost = await req("POST", "/auth/forgot", { email: "ghost@test.local" }, { "content-type": "application/json" });
    expect(ghost.body.ok).toBe(true); expect(ghost.body.resetToken).toBeUndefined();
    const forgot = await req("POST", "/auth/forgot", { email: "reset-me@test.local" }, { "content-type": "application/json" });
    expect(forgot.body.resetToken).toBeTruthy();
    expect((await req("POST", "/auth/reset", { token: forgot.body.resetToken, password: "new-password-456" }, { "content-type": "application/json" })).status).toBe(200);
    expect((await req("POST", "/auth/login", { email: "reset-me@test.local", password: "password-123" }, { "content-type": "application/json" })).status).toBe(401);
    expect((await req("POST", "/auth/login", { email: "reset-me@test.local", password: "new-password-456" }, { "content-type": "application/json" })).status).toBe(200);
    expect((await req("POST", "/auth/reset", { token: forgot.body.resetToken, password: "another-pass-789" }, { "content-type": "application/json" })).status).toBe(401);
  });
  it("approval requested emails project operators (log-only mode)", async () => {
    const before = sentEmails.length;
    const ag = (await req("POST", "/agents", { name: "mail-agent" })).body;
    const ws = new WebSocket(`${base.replace("http", "ws")}/agent/ws`, { headers: { authorization: `Bearer ${ag.token}` } });
    await new Promise<void>((res, rej) => { ws.once("open", () => res()); ws.once("error", rej); });
    const t = (await req("POST", "/tasks", { projectId, title: "mail approval", approvalRequired: true })).body;
    const runId = (await req("POST", `/tasks/${t.id}/assign`, { agentId: ag.id })).body.run.id;
    await new Promise((resolve) => { ws.on("message", (m) => { const f = JSON.parse(String(m)); if (f.type === "task.dispatch") resolve(f); }); setTimeout(resolve, 15000); });
    ws.send(JSON.stringify({ type: "ack", runId }));
    await waitFor(async () => sentEmails.slice(before).some((m) => m.subject.includes("Approval needed") && m.to === "admin@test.local"));
    ws.close();
  }, 60000);
  it("dispatch survives Redis being unavailable (outbox fallback, no lost tasks)", async () => {
    const built2 = await buildApp({ env: { NODE_ENV: "test", DATABASE_URL: "pglite://memory", REDIS_URL: "redis://127.0.0.1:6399", JWT_SECRET: "test-secret-for-integration-1234", AGENT_TOKEN_PEPPER: "test-pepper-integration", LOG_LEVEL: "silent", EMBED_WORKER: "1" } as any });
    const app2: any = built2.app;
    await app2.listen({ port: 0, host: "127.0.0.1" });
    const base2 = `http://127.0.0.1:${app2.server.address().port}`;
    try {
      const inj = async (m: string, p: string, b?: any, h?: any) => { const r = await app2.inject({ method: m, url: p, headers: h ?? { authorization: `Bearer ${tok2}`, "content-type": "application/json" }, payload: b ? JSON.stringify(b) : undefined }); let body: any = {}; try { body = r.json(); } catch {} return { status: r.statusCode, body }; };
      const reg2 = await app2.inject({ method: "POST", url: "/auth/register", headers: { "content-type": "application/json" }, payload: JSON.stringify({ email: "noredis@test.local", password: "password-123", name: "NoRedis" }) });
      var tok2 = reg2.json().accessToken;
      const proj2 = (await inj("POST", "/projects", { name: "NoRedisProj" })).body;
      const ag2 = (await inj("POST", "/agents", { name: "offline-redis-agent" })).body;
      const client = new AgentClient({ endpoint: base2, token: ag2.token, heartbeatMs: 2000, handler: async () => ({ summary: "done without redis" }) });
      await client.connect();
      const t = (await inj("POST", "/tasks", { projectId: proj2.id, title: "no redis task" })).body;
      const runId = (await inj("POST", `/tasks/${t.id}/assign`, { agentId: ag2.id })).body.run.id;
      await waitFor(async () => (await inj("GET", `/runs/${runId}`)).body.status === "completed");
      await client.disconnect();
    } finally { await app2.close(); }
  }, 90000);
  it("agent disconnecting mid-run loses nothing: reconnect and complete via REST", async () => {
    let captured = ""; let release: (v: any) => void = () => {};
    const gate = new Promise<any>((r) => { release = r; });
    const ag = (await req("POST", "/agents", { name: "flaky-conn" })).body;
    const c1 = new AgentClient({ endpoint: base, token: ag.token, heartbeatMs: 2000, handler: async (task, c) => { captured = task.runId; await c.reportProgress({ taskId: task.taskId, progress: 10 }); await gate; return { summary: "late" }; } });
    await c1.connect();
    await waitFor(async () => (await req("GET", `/agents/${ag.id}`)).body.status === "online");
    const t = (await req("POST", "/tasks", { projectId, title: "mid-run disconnect" })).body;
    const runId = (await req("POST", `/tasks/${t.id}/assign`, { agentId: ag.id })).body.run.id;
    await waitFor(async () => captured === runId);
    await c1.disconnect();
    await waitFor(async () => (await req("GET", `/agents/${ag.id}`)).body.status === "offline");
    expect((await req("GET", `/runs/${runId}`)).body.status).toBe("running");
    const c2 = new AgentClient({ endpoint: base, token: ag.token, heartbeatMs: 2000 });
    await c2.connect();
    const done = await app.inject({ method: "POST", url: `/agent/runs/${runId}/complete`, headers: { authorization: `Bearer ${ag.token}`, "content-type": "application/json" }, payload: JSON.stringify({ resultSummary: "finished after reconnect" }) });
    expect(done.statusCode).toBe(200);
    expect((await req("GET", `/runs/${runId}`)).body.status).toBe("completed");
    const ackAgain = await app.inject({ method: "POST", url: `/agent/runs/${runId}/ack`, headers: { authorization: `Bearer ${ag.token}`, "content-type": "application/json" }, payload: "{}" });
    expect(ackAgain.statusCode).toBe(409);
    release(null);
    await c2.disconnect();
  }, 90000);
  it("deadline sweeper times out overdue runs and returns the task to todo", async () => {
    const ctx: any = (app as any).ctx;
    const ag = (await req("POST", "/agents", { name: "sweep-agent" })).body;
    const t = (await req("POST", "/tasks", { projectId, title: "will time out" })).body;
    await req("PATCH", `/tasks/${t.id}`, { status: "todo" });
    await req("PATCH", `/tasks/${t.id}`, { status: "in_progress" });
    const [run] = await ctx.db.insert(agentRuns).values({ taskId: t.id, agentId: ag.id, status: "running", deadlineAt: new Date(Date.now() - 1000) }).returning();
    await sweepTimeoutsAndOffline(ctx);
    expect((await req("GET", `/runs/${run.id}`)).body.status).toBe("timed_out");
    expect((await req("GET", `/tasks/${t.id}`)).body.status).toBe("todo");
  });
  it("attachments upload to disk and download; /metrics exposition", async () => {
    const t = (await req("POST", "/tasks", { projectId, title: "attachment test" })).body;
    const boundary = "----ao-test-boundary";
    const payload = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="hello.txt"\r\nContent-Type: text/plain\r\n\r\nfile-content-here\r\n--${boundary}--\r\n`;
    const up = await app.inject({ method: "POST", url: `/tasks/${t.id}/attachments/upload`, headers: { authorization: `Bearer ${token}`, "content-type": `multipart/form-data; boundary=${boundary}` }, payload });
    expect(up.statusCode, up.body).toBe(201);
    const att = up.json(); expect(att.sizeBytes).toBe(17); expect(att.url).toContain("/download");
    const down = await app.inject({ method: "GET", url: att.url, headers: { authorization: `Bearer ${token}` } });
    expect(down.statusCode).toBe(200); expect(down.body).toContain("file-content-here");
    const met = await app.inject({ method: "GET", url: "/metrics", headers: { authorization: `Bearer ${token}` } });
    expect(met.statusCode).toBe(200); expect(met.body).toContain("ao_agents{"); expect(met.body).toContain("ao_tasks{");
    expect((await app.inject({ method: "GET", url: "/metrics" })).statusCode).toBe(401);
  });
  it("agent collaboration: peer discovery, delegation, shared comments, and subtask handoff", async () => {
    const aH = (t: string) => ({ authorization: "Bearer " + t, "content-type": "application/json" });
    const proj = (await req("POST", "/projects", { name: `Collab ${Date.now()}` })).body;
    const otherProj = (await req("POST", "/projects", { name: `Other ${Date.now()}` })).body;
    const agentA = (await req("POST", "/agents", { name: `Coordinator ${Date.now()}`, runtimeType: "hermes" })).body;
    const agentB = (await req("POST", "/agents", { name: `Worker ${Date.now()}`, runtimeType: "muse" })).body;
    const root = (await req("POST", "/tasks", { projectId: proj.id, title: "Parent goal", assigneeAgentId: agentA.id })).body;

    expect((await req("POST", `/agent/runs/${root.run.id}/ack`, {}, aH(agentA.token))).status).toBe(200);
    const dir = await req("GET", "/agent/directory", undefined, aH(agentA.token));
    expect(dir.status).toBe(200);
    expect(dir.body.selfAgentId).toBe(agentA.id);
    expect(dir.body.agents.some((a: any) => a.id === agentB.id)).toBe(true);
    expect("tokenHash" in dir.body.agents[0]).toBe(false);

    const sub = await req("POST", "/agent/tasks", { projectId: proj.id, parentId: root.id, title: "Subtask for B", assigneeAgentId: agentB.id }, aH(agentA.token));
    expect(sub.status, JSON.stringify(sub.body)).toBe(200);
    expect(sub.body.parentId).toBe(root.id);
    expect(sub.body.assigneeAgentId).toBe(agentB.id);
    expect(sub.body.run.id).toBeTruthy();

    const cross = await req("POST", "/agent/tasks", { projectId: otherProj.id, parentId: root.id, title: "Bad cross-project", assigneeAgentId: agentB.id }, aH(agentA.token));
    expect(cross.status).toBe(400);
    expect((await req("POST", `/agent/tasks/${root.id}/comments`, { body: "" }, aH(agentA.token))).status).toBe(400);

    const comment = await req("POST", `/agent/tasks/${root.id}/comments`, { body: "Delegating subtask to B" }, aH(agentA.token));
    expect(comment.status).toBe(200);
    expect(comment.body.authorAgentId).toBe(agentA.id);

    const complete = await req("POST", `/agent/runs/${sub.body.run.id}/complete`, { resultSummary: "Finished by B" }, aH(agentB.token));
    expect(complete.status, JSON.stringify(complete.body)).toBe(200);
    const parentComments = (await req("GET", `/agent/tasks/${root.id}/comments`, undefined, aH(agentA.token))).body;
    expect(parentComments.some((c: any) => c.authorAgentId === agentB.id && c.body.includes("Finished by B"))).toBe(true);

    const parentDetail = (await req("GET", `/agent/tasks/${root.id}`, undefined, aH(agentB.token))).body;
    expect(parentDetail.id).toBe(root.id);
    expect(parentDetail.subtasks.some((s: any) => s.id === sub.body.id)).toBe(true);
  });
  it("refresh token rotation: reuse of the old refresh token fails", async () => {
    const login = await app.inject({ method: "POST", url: "/auth/login", headers: { "content-type": "application/json" }, payload: JSON.stringify({ email: "admin@test.local", password: "password-123" }) });
    expect(login.statusCode).toBe(200);
    const cookie1 = String(login.headers["set-cookie"]).split(";")[0];
    const r1 = await app.inject({ method: "POST", url: "/auth/refresh", headers: { cookie: cookie1, "content-type": "application/json" }, payload: "{}" });
    expect(r1.statusCode).toBe(200);
    expect(r1.json().accessToken).toBeTruthy();
    const reuse = await app.inject({ method: "POST", url: "/auth/refresh", headers: { cookie: cookie1, "content-type": "application/json" }, payload: "{}" });
    expect(reuse.statusCode).toBe(401);
    const cookie2 = String(r1.headers["set-cookie"]).split(";")[0];
    const r2 = await app.inject({ method: "POST", url: "/auth/refresh", headers: { cookie: cookie2, "content-type": "application/json" }, payload: "{}" });
    expect(r2.statusCode).toBe(200);
  });
});

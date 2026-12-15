import { describe, it, expect, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildMcpServer } from "./server.js";
import { PlatformClient } from "./client.js";
import { detectMode } from "./config.js";

function fakeFetch() {
  return vi.fn(async (url: string, init?: any) => {
    const json = (body: unknown, status = 200) => ({ ok: status < 300, status, headers: { get: (k: string) => (k.toLowerCase() === "content-type" ? "application/json" : null) }, json: async () => body });
    if (String(url).endsWith("/agents")) return json([{ id: "a1", name: "worker-1", status: "online" }]);
    if (String(url).includes("/agent/runs/")) return json({ ok: true, url: String(url), sent: JSON.parse(init?.body ?? "{}") });
    if (String(url).endsWith("/agent/runs")) return json([{ id: "r1", status: "running" }]);
    if (String(url).endsWith("/tasks")) return json([{ id: "t1", title: "demo" }]);
    return json({ error: "boom" }, 500);
  }) as unknown as typeof fetch;
}
async function connect(mode: "user" | "agent") {
  const client = new PlatformClient({ baseUrl: "http://platform.test", token: mode === "user" ? "h.p.s" : "agent-token", fetchImpl: fakeFetch() });
  const server = buildMcpServer(client, mode);
  const [ct, st] = InMemoryTransport.createLinkedPair();
  const mcp = new Client({ name: "test", version: "0.0.0" });
  await Promise.all([server.connect(st), mcp.connect(ct)]);
  return mcp;
}
describe("MCP mode detection", () => {
  it("JWT tokens are user mode, opaque tokens are agent mode", () => {
    expect(detectMode("aaa.bbb.ccc")).toBe("user");
    expect(detectMode("xK29f8sKldowq9ekdm2mzmdk")).toBe("agent");
    expect(detectMode("aaa.bbb.ccc", "agent")).toBe("agent");
  });
});
describe("user mode tools", () => {
  it("registers operator tools and not agent-reporting tools", async () => {
    const mcp = await connect("user");
    const names = (await mcp.listTools()).tools.map((t) => t.name);
    expect(names).toContain("list_agents");
    expect(names).toContain("create_task");
    expect(names).toContain("assign_task");
    expect(names).not.toContain("report_progress");
    await mcp.close();
  });
  it("list_tasks calls the platform API", async () => {
    const mcp = await connect("user");
    const r: any = await mcp.callTool({ name: "list_tasks", arguments: {} });
    expect(r.isError).toBeFalsy();
    expect(r.content[0].text).toContain("demo");
    await mcp.close();
  });
});
describe("agent mode tools", () => {
  it("registers agent tools only", async () => {
    const mcp = await connect("agent");
    const names = (await mcp.listTools()).tools.map((t) => t.name);
    expect(names).toContain("report_progress");
    expect(names).toContain("complete_run");
    expect(names).toContain("request_approval");
    expect(names).toContain("get_skill");
    expect(names).toContain("list_mcp_servers");
    expect(names).not.toContain("create_task");
    await mcp.close();
  });
  it("exposes agent-to-agent collaboration tools in agent mode only", async () => {
    const mcp = await connect("agent");
    const names = (await mcp.listTools()).tools.map((t) => t.name);
    for (const tool of ["list_peers", "list_shared_tasks", "get_shared_task", "delegate_task", "assign_task", "list_comments", "post_comment"]) expect(names).toContain(tool);
    await mcp.close();
    const userMcp = await connect("user");
    const userNames = (await userMcp.listTools()).tools.map((t) => t.name);
    expect(userNames).not.toContain("delegate_task");
    expect(userNames).not.toContain("post_comment");
    await userMcp.close();
  });
  it("report_progress forwards to the agent REST endpoint", async () => {
    const mcp = await connect("agent");
    const runId = crypto.randomUUID();
    const r: any = await mcp.callTool({ name: "report_progress", arguments: { runId, progress: 42, message: "halfway" } });
    expect(r.isError).toBeFalsy();
    expect(r.content[0].text).toContain("/agent/runs/");
    expect(r.content[0].text).toContain("42");
    await mcp.close();
  });
  it("platform errors surface as tool errors, not crashes", async () => {
    const client = new PlatformClient({ baseUrl: "http://platform.test", token: "x", fetchImpl: (async () => ({ ok: false, status: 500, json: async () => ({ error: "boom" }) })) as any });
    const server = buildMcpServer(client, "agent");
    const [ct, st] = InMemoryTransport.createLinkedPair();
    const mcp = new Client({ name: "test", version: "0.0.0" });
    await Promise.all([server.connect(st), mcp.connect(ct)]);
    const r: any = await mcp.callTool({ name: "list_my_runs", arguments: {} });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toContain("boom");
    await mcp.close();
  });
});

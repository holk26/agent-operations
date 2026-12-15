import { describe, it, expect, vi } from "vitest";
import { EventEmitter } from "node:events";
import { AgentClient, resolveApiBase } from "./index.js";

const runId = "11111111-1111-4111-8111-111111111111";
const taskId = "22222222-2222-4222-8222-222222222222";

class FakeSocket extends EventEmitter {
  static OPEN = 1;
  readyState = 1;
  sent: any[] = [];
  constructor(public url: string, public opts: any) { super(); queueMicrotask(() => this.emit("open")); }
  send(raw: string) { this.sent.push(JSON.parse(raw)); }
  receive(frame: unknown) { this.emit("message", Buffer.from(JSON.stringify(frame))); }
  close() { this.readyState = 3; this.emit("close", 1000, Buffer.from("")); }
}

describe("AgentClient", () => {
  it("aborts the handler signal on task.cancel and does not report completion afterwards", async () => {
    let socket!: FakeSocket;
    let observedSignal: AbortSignal | undefined;
    const client = new AgentClient({
      endpoint: "ws://platform.test", token: "tok",
      WebSocketImpl: class extends FakeSocket { constructor(u: string, o: any) { super(u, o); socket = this; } } as any,
      handler: async (_task, _c, signal) => {
        observedSignal = signal;
        await new Promise((r) => setTimeout(r, 40));
        return { summary: "should not be sent" };
      },
    });
    await client.connect();
    socket.receive({ type: "task.dispatch", runId, taskId, title: "Long task", requestId: "req-1" });
    await new Promise((r) => setTimeout(r, 5));
    socket.receive({ type: "run.accepted", runId, requiresApproval: false });
    await new Promise((r) => setTimeout(r, 5));
    socket.receive({ type: "task.cancel", runId, requestId: "req-2" });
    expect(observedSignal?.aborted).toBe(true);
    await new Promise((r) => setTimeout(r, 60));
    expect(socket.sent.map((f) => f.type)).toEqual(["ack"]);
    await client.disconnect();
  });

  it("resolveApiBase falls back to /api when the origin serves the SPA", async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      calls.push(String(url));
      const isApi = String(url).startsWith("https://ops.example.com/api/");
      return new Response(isApi ? '{"status":"ok"}' : "<html></html>", { status: 200, headers: { "content-type": isApi ? "application/json" : "text/html" } });
    });
    expect(await resolveApiBase("https://ops.example.com/", fetchImpl as any)).toBe("https://ops.example.com/api");
    expect(calls).toEqual(["https://ops.example.com/health", "https://ops.example.com/api/health"]);
  });
});

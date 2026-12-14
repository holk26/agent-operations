import WebSocket from "ws";
import { AgentToServerFrame, ServerToAgentFrame, type ServerToAgentFrame as Frame } from "@ao/event-schemas";
export interface AgentClientOptions { endpoint: string; token: string; heartbeatMs?: number; reconnectMs?: number; handler?: (task: Extract<Frame, { type: "task.dispatch" }>, client: AgentClient) => Promise<{ summary?: string } | void>; WebSocketImpl?: typeof WebSocket; }
export class AgentClient {
  private ws: WebSocket | null = null; private hb: ReturnType<typeof setInterval> | null = null; private closed = false; private timer: ReturnType<typeof setTimeout> | null = null; private runsByTask = new Map<string, string>();
  constructor(private opts: AgentClientOptions) {}
  get connected() { return this.ws?.readyState === WebSocket.OPEN; }
  async connect(): Promise<void> {
    this.closed = false;
    const Impl = this.opts.WebSocketImpl ?? WebSocket;
    const url = `${this.opts.endpoint.replace(/^http/, "ws").replace(/\/$/, "")}/agent/ws`;
    const ws = new Impl(url, { headers: { authorization: `Bearer ${this.opts.token}` } });
    this.ws = ws;
    await new Promise<void>((resolve, reject) => { ws.once("open", () => resolve()); ws.once("error", (e) => reject(e)); });
    ws.on("message", async (raw: any) => {
      let frame: Frame; try { frame = ServerToAgentFrame.parse(JSON.parse(String(raw))); } catch { return; }
      if (frame.type === "ping") { this.send({ type: "heartbeat" }); return; }
      if (frame.type === "task.dispatch") this.runsByTask.set(frame.taskId, frame.runId);
      if (frame.type === "task.dispatch" && this.opts.handler) {
        try { this.send({ type: "ack", runId: frame.runId }); const r = await this.opts.handler(frame, this); this.send({ type: "complete", runId: frame.runId, resultSummary: r?.summary ?? "Completed" }); }
        catch (e) { this.send({ type: "fail", runId: frame.runId, error: (e as Error).message }); }
      }
    });
    ws.on("close", () => { this.stopHeartbeat(); if (!this.closed) this.scheduleReconnect(); });
    this.startHeartbeat();
  }
  private scheduleReconnect() { if (this.timer) return; this.timer = setTimeout(() => { this.timer = null; this.connect().catch(() => this.scheduleReconnect()); }, this.opts.reconnectMs ?? 2000); }
  private startHeartbeat() { this.stopHeartbeat(); this.hb = setInterval(() => this.send({ type: "heartbeat" }), this.opts.heartbeatMs ?? 15000); }
  private stopHeartbeat() { if (this.hb) clearInterval(this.hb); this.hb = null; }
  private send(frame: import("@ao/event-schemas").AgentToServerFrame) { const parsed = AgentToServerFrame.parse(frame); if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(parsed)); }
  async reportStatus(status: "online" | "working" | "idle") { this.send({ type: "heartbeat", status }); }
  async reportProgress(args: { taskId: string; progress: number; message?: string }) { const runId = this.runsByTask.get(args.taskId); if (!runId) throw new Error(`Unknown task ${args.taskId} (no dispatch received)`); this.send({ type: "progress", runId, progress: args.progress, message: args.message }); }
  async reportRunProgress(runId: string, progress: number, message?: string, tokenUsage?: any) { this.send({ type: "progress", runId, progress, message, tokenUsage }); }
  async completeTask(args: { taskId: string; result?: { summary?: string } }) { const runId = this.runsByTask.get(args.taskId); if (!runId) throw new Error(`Unknown task ${args.taskId}`); this.completeRun(runId, args.result?.summary); }
  async completeRun(runId: string, summary = "Completed") { this.send({ type: "complete", runId, resultSummary: summary }); }
  async failRun(runId: string, error: string) { this.send({ type: "fail", runId, error }); }
  async blocked(runId: string, reason: string) { this.send({ type: "blocked", runId, reason }); }
  onDispatch(handler: AgentClientOptions["handler"]) { this.opts.handler = handler; }
  async disconnect() { this.closed = true; this.stopHeartbeat(); if (this.timer) clearTimeout(this.timer); this.ws?.close(); this.ws = null; }
}

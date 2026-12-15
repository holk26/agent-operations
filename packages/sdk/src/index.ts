import WebSocket from "ws";
import { AgentToServerFrame, ServerToAgentFrame, type ServerToAgentFrame as Frame } from "@ao/event-schemas";
export type DispatchFrame = Extract<Frame, { type: "task.dispatch" }>;
export interface AgentClientOptions {
  endpoint: string;
  /** REST base URL for catalog/health calls. Defaults to `endpoint`; behind the SPA proxy this is usually `${endpoint}/api`. */
  apiBase?: string;
  token: string;
  heartbeatMs?: number;
  reconnectMs?: number;
  handler?: (task: DispatchFrame, client: AgentClient, signal?: AbortSignal) => Promise<{ summary?: string } | void>;
  onDisconnect?: (code: number, reason: string) => void;
  WebSocketImpl?: typeof WebSocket;
  fetchImpl?: typeof fetch;
}
async function parseJson(res: Response, url: string): Promise<any> {
  const contentType = res.headers.get("content-type")?.toLowerCase() ?? "";
  if (contentType && !contentType.includes("application/json") && !contentType.includes("+json")) {
    const hint = !url.includes("/api/") ? " Check that the API base URL includes /api when it sits behind the web dashboard." : "";
    throw new Error(`Expected JSON from ${url}, got ${contentType || "a non-JSON response"}.${hint}`);
  }
  let body: any;
  try { body = await res.json(); } catch { throw new Error(`Invalid JSON response from ${url} (HTTP ${res.status}).`); }
  if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status} on ${url}`);
  return body;
}
/** Probe `/health` (and `/api/health` as fallback) so a control-plane origin pointing at the SPA finds the API. */
export async function resolveApiBase(endpoint: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const base = endpoint.replace(/\/$/, "");
  const candidates = base.endsWith("/api") ? [base] : [base, `${base}/api`];
  for (const candidate of candidates) {
    try {
      const res = await fetchImpl(`${candidate}/health`);
      const body = await parseJson(res, `${candidate}/health`);
      if (body && typeof body === "object") return candidate;
    } catch { /* try next candidate */ }
  }
  throw new Error(`Could not reach the Agent Operations API at ${candidates.join(" or ")}. Set CONTROL_PLANE_URL to the API base (for example https://<host>/api).`);
}
export class AgentClient {
  private ws: WebSocket | null = null; private hb: ReturnType<typeof setInterval> | null = null; private closed = false; private timer: ReturnType<typeof setTimeout> | null = null; private runsByTask = new Map<string, string>();
  private pending = new Map<string, DispatchFrame>(); private running = new Set<string>(); private controllers = new Map<string, AbortController>(); private connecting: Promise<void> | null = null;
  constructor(private opts: AgentClientOptions) {}
  get connected() { return this.ws?.readyState === WebSocket.OPEN; }
  connect(): Promise<void> {
    if (this.connecting) return this.connecting;
    this.connecting = this.connectLoop().finally(() => { this.connecting = null; });
    return this.connecting;
  }
  private async connectLoop(): Promise<void> {
    this.closed = false;
    let lastErr: unknown;
    while (!this.closed) {
      try { await this.connectOnce(); return; }
      catch (e: any) { lastErr = e; if (this.closed) break; if (/4401|401|403/.test(String(e?.message ?? e))) throw e; await new Promise((r) => setTimeout(r, this.opts.reconnectMs ?? 2000)); }
    }
    if (lastErr) throw lastErr;
  }
  private async runHandler(frame: DispatchFrame) {
    if (this.running.has(frame.runId)) return; this.running.add(frame.runId);
    const controller = new AbortController(); this.controllers.set(frame.runId, controller);
    try {
      const r = await this.opts.handler?.(frame, this, controller.signal);
      if (!controller.signal.aborted) this.send({ type: "complete", runId: frame.runId, resultSummary: r?.summary ?? "Completed" });
    }
    catch (e) { if (!controller.signal.aborted) this.send({ type: "fail", runId: frame.runId, error: (e as Error).message }); }
    finally { this.running.delete(frame.runId); this.pending.delete(frame.runId); this.controllers.delete(frame.runId); }
  }
  private cancelRun(runId: string) {
    this.controllers.get(runId)?.abort();
    this.controllers.delete(runId); this.pending.delete(runId); this.running.delete(runId);
  }
  private async connectOnce(): Promise<void> {
    const Impl = this.opts.WebSocketImpl ?? WebSocket;
    const url = `${this.opts.endpoint.replace(/^http/, "ws").replace(/\/$/, "")}/agent/ws`;
    const ws = new Impl(url, { headers: { authorization: `Bearer ${this.opts.token}` } });
    this.ws = ws;
    // Attach message/close listeners inside the open callback before resolving: a server
    // that pushes queued work immediately on connect would otherwise race the listener.
    await new Promise<void>((resolve, reject) => {
      ws.once("open", () => {
        ws.on("message", async (raw: any) => {
          let frame: Frame; try { frame = ServerToAgentFrame.parse(JSON.parse(String(raw))); } catch { return; }
          if (frame.type === "ping") { this.send({ type: "heartbeat" }); return; }
          if (frame.type === "task.cancel") { this.cancelRun(frame.runId); return; }
          if (frame.type === "task.dispatch") { this.runsByTask.set(frame.taskId, frame.runId); this.pending.set(frame.runId, frame); this.send({ type: "ack", runId: frame.runId }); return; }
          if (frame.type === "run.accepted") { const f = this.pending.get(frame.runId); if (f && !frame.requiresApproval) void this.runHandler(f); return; }
          if (frame.type === "approval.decision") { const f = this.pending.get(frame.runId); if (frame.decision === "approved" && f) void this.runHandler(f); else if (frame.decision === "rejected") this.cancelRun(frame.runId); return; }
        });
        ws.on("close", (code: number, reason: Buffer) => { this.stopHeartbeat(); this.opts.onDisconnect?.(code, reason.toString()); if (!this.closed) this.scheduleReconnect(); });
        resolve();
      });
      ws.once("error", (e) => reject(e));
    });
    this.startHeartbeat();
  }
  private scheduleReconnect() { if (this.timer || this.closed) return; this.timer = setTimeout(() => { this.timer = null; this.connect().catch(() => {}); }, this.opts.reconnectMs ?? 2000); }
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
  // --- Central skill / MCP catalog discovery ---
  private async catalogGet(path: string) {
    const url = `${(this.opts.apiBase ?? this.opts.endpoint).replace(/\/$/, "")}${path}`;
    const res = await (this.opts.fetchImpl ?? fetch)(url, { headers: { authorization: ["Bearer", this.opts.token].join(" ") } });
    return parseJson(res, url);
  }
  health() { return this.catalogGet("/health"); }
  async listSkills(q: { category?: string; tag?: string } = {}) { const sp = new URLSearchParams(q as any); const qs = sp.toString(); return this.catalogGet(`/skills${qs ? `?${qs}` : ""}`); }
  async getSkill(slug: string, version?: string) { return this.catalogGet(`/skills/${slug}${version ? `?version=${encodeURIComponent(version)}` : ""}`); }
  async listMcpServers(q: { category?: string; tag?: string } = {}) { const sp = new URLSearchParams(q as any); const qs = sp.toString(); return this.catalogGet(`/mcp-servers${qs ? `?${qs}` : ""}`); }
  async getMcpServer(slug: string) { return this.catalogGet(`/mcp-servers/${slug}`); }
  async disconnect() { this.closed = true; this.stopHeartbeat(); if (this.timer) clearTimeout(this.timer); for (const c of this.controllers.values()) c.abort(); this.ws?.close(); this.ws = null; }
}

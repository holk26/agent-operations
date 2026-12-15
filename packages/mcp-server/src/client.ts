/** Minimal REST client for the Agent Operations platform (used by the MCP tools). */
export async function parsePlatformJson(res: Response | { ok: boolean; status: number; headers?: { get?(name: string): string | null }; json(): Promise<unknown> }, url: string): Promise<any> {
  const contentType = res.headers?.get?.("content-type")?.toLowerCase() ?? "";
  if (contentType && !contentType.includes("application/json") && !contentType.includes("+json")) {
    const base = url.replace(/\/$/, "");
    const hint = !base.endsWith("/api") ? ` If ${base} serves the web dashboard, set PLATFORM_URL to ${base}/api.` : "";
    throw new Error(`Expected JSON from ${url}, got ${contentType || "a non-JSON response"}.${hint}`);
  }
  let body: any;
  try { body = await res.json(); }
  catch { throw new Error(`Invalid JSON response from ${url} (HTTP ${res.status}).`); }
  if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status} on ${url}`);
  return body;
}

export class PlatformClient {
  constructor(private opts: { baseUrl: string; token: string; fetchImpl?: typeof fetch }) {}
  private async request(path: string, init: RequestInit = {}): Promise<any> {
    const f = this.opts.fetchImpl ?? fetch;
    const url = `${this.opts.baseUrl.replace(/\/$/, "")}${path}`;
    const res = await f(url, { ...init, headers: { "content-type": "application/json", authorization: ["Bearer", this.opts.token].join(" "), ...init?.headers } });
    return parsePlatformJson(res, url);
  }
  health() { return this.get("/health"); }
  private get(path: string) { return this.request(path); }
  private post(path: string, body: unknown = {}) { return this.request(path, { method: "POST", body: JSON.stringify(body) }); }
  private patch(path: string, body: unknown) { return this.request(path, { method: "PATCH", body: JSON.stringify(body) }); }

  // operator (user token)
  listAgents() { return this.get("/agents"); }
  listProjects() { return this.get("/projects"); }
  listTasks(q: { status?: string; projectId?: string; assigneeAgentId?: string; mine?: boolean } = {}) {
    const sp = new URLSearchParams(); for (const [k, v] of Object.entries(q)) if (v !== undefined) sp.set(k, String(v));
    return this.get(`/tasks${sp.toString() ? `?${sp}` : ""}`);
  }
  getTask(id: string) { return this.get(`/tasks/${id}`); }
  createTask(input: Record<string, unknown>) { return this.post("/tasks", input); }
  updateTaskStatus(id: string, status: string) { return this.patch(`/tasks/${id}`, { status }); }
  assignTask(id: string, agentId: string) { return this.post(`/tasks/${id}/assign`, { agentId }); }
  listRuns(q: { status?: string; taskId?: string; agentId?: string } = {}) {
    const sp = new URLSearchParams(); for (const [k, v] of Object.entries(q)) if (v !== undefined) sp.set(k, String(v));
    return this.get(`/runs${sp.toString() ? `?${sp}` : ""}`);
  }
  getRun(id: string) { return this.get(`/runs/${id}`); }
  cancelRun(id: string) { return this.post(`/runs/${id}/cancel`, {}); }
  recentActivity(q: { after?: number; type?: string; limit?: number } = {}) {
    const sp = new URLSearchParams(); for (const [k, v] of Object.entries(q)) if (v !== undefined) sp.set(k, String(v));
    return this.get(`/events${sp.toString() ? `?${sp}` : ""}`);
  }

  // skill / MCP catalog (user JWT or agent token both work)
  listSkills(q: { category?: string; tag?: string } = {}) { const sp = new URLSearchParams(q as any); const qs = sp.toString(); return this.get(`/skills${qs ? `?${qs}` : ""}`); }
  getSkill(slug: string, version?: string) { return this.get(`/skills/${slug}${version ? `?version=${encodeURIComponent(version)}` : ""}`); }
  listMcpServers(q: { category?: string; tag?: string } = {}) { const sp = new URLSearchParams(q as any); const qs = sp.toString(); return this.get(`/mcp-servers${qs ? `?${qs}` : ""}`); }
  getMcpServer(slug: string) { return this.get(`/mcp-servers/${slug}`); }

  // agent (agent token)
  heartbeat(input: { status?: string; currentRunId?: string } = {}) { return this.post("/agent/heartbeat", input); }
  listMyRuns(status?: string) { return this.get(`/agent/runs${status ? `?status=${status}` : ""}`); }
  getMyRun(id: string) { return this.get(`/agent/runs/${id}`); }
  reportProgress(runId: string, input: { progress: number; message?: string }) { return this.post(`/agent/runs/${runId}/progress`, input); }
  completeRun(runId: string, resultSummary: string) { return this.post(`/agent/runs/${runId}/complete`, { resultSummary }); }
  failRun(runId: string, error: string) { return this.post(`/agent/runs/${runId}/fail`, { error }); }
  blockRun(runId: string, reason: string) { return this.post(`/agent/runs/${runId}/blocked`, { reason }); }
  requestApproval(runId: string, action: string, detail?: string) { return this.post(`/agent/runs/${runId}/approval-requested`, { action, detail }); }
  // agent-to-agent collaboration (agent token)
  agentDirectory() { return this.get("/agent/directory"); }
  listAgentTasks(q: { status?: string; projectId?: string; assigneeAgentId?: string; parentId?: string } = {}) {
    const sp = new URLSearchParams(); for (const [k, v] of Object.entries(q)) if (v !== undefined) sp.set(k, String(v));
    return this.get(`/agent/tasks${sp.toString() ? `?${sp}` : ""}`);
  }
  getAgentTask(id: string) { return this.get(`/agent/tasks/${id}`); }
  createAgentTask(input: Record<string, unknown>) { return this.post("/agent/tasks", input); }
  assignAgentTask(id: string, agentId: string) { return this.post(`/agent/tasks/${id}/assign`, { agentId }); }
  listTaskComments(taskId: string) { return this.get(`/agent/tasks/${taskId}/comments`); }
  postTaskComment(taskId: string, body: string) { return this.post(`/agent/tasks/${taskId}/comments`, { body }); }
}

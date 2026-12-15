import { z } from "zod";
export const AdapterType = z.enum(["generic", "hermes", "claude-code", "muse"]);
export type AdapterType = z.infer<typeof AdapterType>;
export interface DispatchEnvelope { runId: string; taskId: string; title: string; description?: string | null; }
export interface AdapterProbe { reachable: boolean; version?: string; capabilities: string[]; notes: string; }
export interface AdapterResult { accepted: boolean; reason?: string; }
export interface AgentAdapter {
  readonly type: AdapterType;
  probe(config: AdapterConfig): Promise<AdapterProbe>;
  dispatch(config: AdapterConfig, envelope: DispatchEnvelope): Promise<AdapterResult>;
  cancel(config: AdapterConfig, runId: string): Promise<AdapterResult>;
}
export interface AdapterConfig { endpoint?: string | null; token?: string; }
async function httpJson(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; body: any }> {
  const res = await fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(5000), headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body };
}
/** Reference adapter: speaks the platform generic HTTP contract
 *  POST {endpoint}/dispatch {runId,taskId,title,description} -> {accepted}
 *  POST {endpoint}/cancel {runId}; GET {endpoint}/health -> {version?,capabilities?} */
export class GenericHttpAdapter implements AgentAdapter {
  readonly type: AdapterType = "generic";
  async probe(config: AdapterConfig): Promise<AdapterProbe> {
    if (!config.endpoint) return { reachable: false, capabilities: ["sdk-websocket"], notes: "No webhook endpoint configured; use the SDK over outbound WebSocket (guaranteed path)." };
    try { const r = await httpJson(`${config.endpoint.replace(/\/$/, "")}/health`, { headers: config.token ? { authorization: `Bearer ${config.token}` } : {} });
      return { reachable: r.ok, version: r.body?.version, capabilities: Array.isArray(r.body?.capabilities) ? r.body.capabilities : ["dispatch", "cancel"], notes: r.ok ? "Generic HTTP agent reachable." : `Health returned HTTP ${r.status}` };
    } catch (e) { return { reachable: false, capabilities: [], notes: `Unreachable: ${(e as Error).message}` }; }
  }
  async dispatch(config: AdapterConfig, envelope: DispatchEnvelope): Promise<AdapterResult> {
    if (!config.endpoint) return { accepted: false, reason: "No endpoint configured; agent must connect via SDK WebSocket." };
    try { const r = await httpJson(`${config.endpoint.replace(/\/$/, "")}/dispatch`, { method: "POST", body: JSON.stringify(envelope), headers: config.token ? { authorization: `Bearer ${config.token}` } : {} });
      return r.ok && r.body?.accepted !== false ? { accepted: true } : { accepted: false, reason: r.body?.reason ?? `HTTP ${r.status}` };
    } catch (e) { return { accepted: false, reason: (e as Error).message }; }
  }
  async cancel(config: AdapterConfig, runId: string): Promise<AdapterResult> {
    if (!config.endpoint) return { accepted: false, reason: "No endpoint configured." };
    try { const r = await httpJson(`${config.endpoint.replace(/\/$/, "")}/cancel`, { method: "POST", body: JSON.stringify({ runId }), headers: config.token ? { authorization: `Bearer ${config.token}` } : {} });
      return r.ok ? { accepted: true } : { accepted: false, reason: `HTTP ${r.status}` };
    } catch (e) { return { accepted: false, reason: (e as Error).message }; }
  }
}
/** Hermes (Nous) and Claude Code expose no stable remote dispatch API.
 *  These adapters probe honestly and only dispatch if the operator's wrapper
 *  implements the generic HTTP contract. Never shell access. See docs/integrations.md */
export class HermesAdapter extends GenericHttpAdapter { override readonly type = "hermes" as const;
  override async probe(config: AdapterConfig): Promise<AdapterProbe> { const p = await super.probe(config); return { ...p, capabilities: p.reachable && p.capabilities.includes("dispatch") ? p.capabilities : [], notes: `${p.notes} Hermes has no native remote-dispatch API; run the platform SDK sidecar next to Hermes, or a wrapper implementing POST /dispatch.` }; } }
export class ClaudeCodeAdapter extends GenericHttpAdapter { override readonly type = "claude-code" as const;
  override async probe(config: AdapterConfig): Promise<AdapterProbe> { const p = await super.probe(config); return { ...p, capabilities: p.reachable && p.capabilities.includes("dispatch") ? p.capabilities : [], notes: `${p.notes} Claude Code is a local CLI with no remote dispatch API; run the platform SDK inside its environment.` }; } }
export class MuseAdapter extends GenericHttpAdapter { override readonly type = "muse" as const;
  override async probe(config: AdapterConfig): Promise<AdapterProbe> { const p = await super.probe(config); return { ...p, capabilities: p.reachable && p.capabilities.includes("dispatch") ? p.capabilities : [], notes: `${p.notes} Muse Code exposes local stdio protocols (muse serve / acp) and headless 'muse exec'; run the platform sidecar with AGENT_COMMAND='muse exec "$TASK_PROMPT"' on the Muse machine.` }; } }
export function adapterFor(type: string): AgentAdapter {
  switch (type) { case "hermes": return new HermesAdapter(); case "claude-code": return new ClaudeCodeAdapter(); case "muse": return new MuseAdapter(); default: return new GenericHttpAdapter(); }
}

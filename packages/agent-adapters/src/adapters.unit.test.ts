import { describe, it, expect, vi, afterEach } from "vitest";
import { GenericHttpAdapter, HermesAdapter, ClaudeCodeAdapter, adapterFor } from "./index.js";
afterEach(() => vi.restoreAllMocks());
describe("generic adapter", () => {
  it("reports sdk path when no endpoint", async () => { const p = await new GenericHttpAdapter().probe({}); expect(p.reachable).toBe(false); expect(p.capabilities).toContain("sdk-websocket"); });
  it("dispatches via generic HTTP contract", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ accepted: true }) })));
    const r = await new GenericHttpAdapter().dispatch({ endpoint: "http://agent.local" }, { runId: crypto.randomUUID(), taskId: crypto.randomUUID(), title: "t" });
    expect(r.accepted).toBe(true);
  });
  it("surfaces rejection reasons", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 409, json: async () => ({ reason: "busy" }) })));
    const r = await new GenericHttpAdapter().dispatch({ endpoint: "http://x" }, { runId: crypto.randomUUID(), taskId: crypto.randomUUID(), title: "t" });
    expect(r.accepted).toBe(false); expect(r.reason).toBe("busy");
  });
});
describe("hermes / claude-code adapters are honest about capabilities", () => {
  it("never claim dispatch without a wrapper endpoint", async () => {
    for (const a of [new HermesAdapter(), new ClaudeCodeAdapter()]) {
      const p = await a.probe({}); expect(p.capabilities).not.toContain("dispatch"); expect(p.notes).toMatch(/SDK|no .*API|wrapper/i);
      const d = await a.dispatch({}, { runId: crypto.randomUUID(), taskId: crypto.randomUUID(), title: "t" }); expect(d.accepted).toBe(false);
    }
  });
  it("adapterFor maps types", () => { expect(adapterFor("hermes").type).toBe("hermes"); expect(adapterFor("claude-code").type).toBe("claude-code"); expect(adapterFor("muse").type).toBe("muse"); expect(adapterFor("whatever").type).toBe("generic"); });
});

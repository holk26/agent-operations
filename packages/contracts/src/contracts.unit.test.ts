import { describe, it, expect } from "vitest";
import { assertTaskTransition, detectCycle, CreateTaskInput, RegisterAgentInput, isBlockedWebhookHost } from "./index.js";
describe("task transitions", () => {
  it("allows legal transitions", () => { expect(() => assertTaskTransition("todo", "in_progress")).not.toThrow(); expect(() => assertTaskTransition("in_progress", "completed")).not.toThrow(); });
  it("rejects illegal transitions out of terminal states", () => { expect(() => assertTaskTransition("completed", "todo")).toThrow(); expect(() => assertTaskTransition("inbox", "completed")).toThrow(); });
});
describe("dependency cycle detection", () => {
  it("detects cycles", () => { expect(detectCycle([["a", "b"], ["b", "c"], ["c", "a"]])).toBe(true); });
  it("allows DAGs", () => { expect(detectCycle([["a", "b"], ["a", "c"], ["b", "c"]])).toBe(false); });
});
describe("CreateTaskInput", () => {
  it("applies defaults and rejects bad priority", () => {
    const t = CreateTaskInput.parse({ projectId: "00000000-0000-4000-8000-000000000001", title: "x" });
    expect(t.priority).toBe("medium"); expect(t.tags).toEqual([]);
    expect(() => CreateTaskInput.parse({ projectId: "00000000-0000-4000-8000-000000000001", title: "x", priority: "nope" })).toThrow();
  });
});

describe("webhook SSRF guard", () => {
  it("blocks loopback, private, link-local and metadata hosts", () => {
    for (const u of ["http://localhost:9000/hook", "http://127.0.0.1/hook", "http://10.0.0.5/hook", "http://172.16.0.9/hook", "http://192.168.1.50/hook", "http://169.254.169.254/latest/meta-data/", "http://[::1]/hook", "ftp://example.com/hook"])
      expect(isBlockedWebhookHost(u), u).toBe(true);
  });
  it("allows public hosts", () => {
    for (const u of ["https://agents.example.com/hook", "http://8.8.8.8/hook", "https://172.32.0.1/hook"])
      expect(isBlockedWebhookHost(u), u).toBe(false);
  });
  it("RegisterAgentInput rejects a metadata webhook", () => {
    expect(() => RegisterAgentInput.parse({ name: "x", webhookUrl: "http://169.254.169.254/latest" })).toThrow();
    expect(RegisterAgentInput.parse({ name: "x", webhookUrl: "https://hooks.example.com/in" }).webhookUrl).toContain("hooks.example.com");
  });
});

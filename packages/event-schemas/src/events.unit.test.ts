import { describe, it, expect } from "vitest";
import { DomainEvent, AgentToServerFrame, ServerToAgentFrame, EVENT_TYPES } from "./index.js";
describe("event contracts", () => {
  it("validates a versioned domain event", () => {
    const e = DomainEvent.parse({ id: crypto.randomUUID(), seq: 1, type: "task.created", version: 1, occurredAt: new Date().toISOString(), actor: { kind: "user", id: "u1" }, payload: { taskId: "t1" } });
    expect(e.type).toBe("task.created");
  });
  it("rejects unknown types and bad versions", () => {
    expect(() => DomainEvent.parse({ id: crypto.randomUUID(), seq: 1, type: "nope", version: 1, occurredAt: new Date().toISOString(), actor: { kind: "user", id: "u" }, payload: {} })).toThrow();
    expect(() => DomainEvent.parse({ id: crypto.randomUUID(), seq: 1, type: "task.created", version: 2, occurredAt: new Date().toISOString(), actor: { kind: "user", id: "u" }, payload: {} })).toThrow();
  });
  it("covers the required event taxonomy", () => {
    for (const t of ["agent.connected", "agent.disconnected", "agent.heartbeat", "agent.status_changed", "task.created", "task.assigned", "task.progress", "task.blocked", "task.completed", "run.started", "run.failed", "run.completed", "activity.created"]) expect(EVENT_TYPES).toContain(t);
  });
});
describe("agent frames", () => {
  it("validates progress frames and rejects out-of-range progress", () => {
    expect((AgentToServerFrame.parse({ type: "progress", runId: crypto.randomUUID(), progress: 50 }) as any).progress).toBe(50);
    expect(() => AgentToServerFrame.parse({ type: "progress", runId: crypto.randomUUID(), progress: 150 })).toThrow();
  });
  it("validates dispatch frames", () => {
    expect(ServerToAgentFrame.parse({ type: "task.dispatch", runId: crypto.randomUUID(), taskId: crypto.randomUUID(), title: "t", requestId: "r" }).type).toBe("task.dispatch");
  });
});

import { describe, it, expect } from "vitest";
import { assertTaskTransition, detectCycle, CreateTaskInput } from "./index.js";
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

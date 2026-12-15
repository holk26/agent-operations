import { describe, it, expect } from "vitest";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPrompt, renderCommand, runCommand } from "./prompt.js";

const task = { runId: "11111111-1111-4111-8111-111111111111", taskId: "22222222-2222-4222-8222-222222222222", title: "Summarise the changelog", description: "Focus on breaking changes." };

describe("buildPrompt", () => {
  it("includes title, details and run id", () => {
    const p = buildPrompt(task);
    expect(p).toContain("Summarise the changelog");
    expect(p).toContain("breaking changes");
    expect(p).toContain(task.runId);
  });
});
describe("renderCommand", () => {
  it("substitutes known placeholders only", () => {
    expect(renderCommand("run {taskId} {unknown}", { taskId: "abc" })).toBe("run abc {unknown}");
  });
});
describe("runCommand", () => {
  it("passes the prompt via env (no shell quoting breakouts) and captures output", async () => {
    const r = await runCommand(`node -e "process.stdout.write(process.env.TASK_PROMPT + '|' + process.env.TASK_TITLE)"`, task);
    expect(r.exitCode).toBe(0);
    expect(r.stdoutTail).toContain("You are executing a task");
    expect(r.stdoutTail).toContain("Summarise the changelog");
    expect(r.stdoutTail.endsWith("|Summarise the changelog")).toBe(true);
  });
  it("reports non-zero exits instead of throwing", async () => {
    const r = await runCommand(`node -e "process.stderr.write('boom'); process.exit(3)"`, task);
    expect(r.exitCode).toBe(3);
    expect(r.stderrTail).toContain("boom");
  });
  it.skipIf(process.platform === "win32")("kills background grandchildren on abort and on timeout", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ao-sidecar-test-"));
    try {
      const marker = join(dir, "orphan.txt");
      const script = `const{spawn}=require('node:child_process');spawn('node',['-e','setTimeout(()=>require("node:fs").writeFileSync(process.argv[1],"alive"),250)',${JSON.stringify(marker)}],{stdio:'ignore'});setTimeout(()=>{},5000)`;
      const cmd = `node -e ${JSON.stringify(script)}`;
      const ac = new AbortController();
      setTimeout(() => ac.abort(), 60);
      const aborted = await runCommand(cmd, task, { signal: ac.signal, timeoutMs: 5000 });
      expect(aborted.cancelled).toBe(true);
      const timedOut = await runCommand(cmd, task, { timeoutMs: 60 });
      expect(timedOut.timedOut).toBe(true);
      await new Promise((r) => setTimeout(r, 350));
      expect(existsSync(marker)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

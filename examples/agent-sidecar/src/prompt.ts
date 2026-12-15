import { spawn } from "node:child_process";

export interface DispatchLike { runId: string; taskId: string; title: string; description?: string | null }

export function buildPrompt(task: DispatchLike, extraInstructions?: string): string {
  return [
    `You are executing a task assigned by Agent Operations (run ${task.runId}, task ${task.taskId}).`,
    "If your Agent Operations MCP tools are configured, use them to report progress, delegate subtasks to peer agents, or read/post comments on this task.",
    extraInstructions ? `Additional instructions:\n${extraInstructions}` : "",
    "Task:",
    task.title,
    task.description ? `\nDetails:\n${task.description}` : "",
    "\nDo the work, then finish with a short summary of what was done (if this is a delegated subtask, your summary is posted back to the parent task automatically).",
  ].filter(Boolean).join("\n");
}

/** Render {prompt}/{title}/{taskId}/{runId} placeholders inside a shell command template. */
export function renderCommand(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(prompt|title|taskId|runId)\}/g, (_m, k: string) => vars[k] ?? "");
}

export interface RunResult { exitCode: number | null; stdoutTail: string; stderrTail: string; timedOut: boolean; cancelled: boolean }

/** Kill the spawned shell and every child it started (process group on POSIX). */
function killTree(child: import("node:child_process").ChildProcess) {
  if (child.pid && process.platform !== "win32") {
    try { process.kill(-child.pid, "SIGKILL"); return; } catch { /* already exited or no group */ }
  }
  child.kill("SIGKILL");
}

/**
 * Run the runtime CLI via the shell. The prompt is passed through the
 * TASK_PROMPT environment variable (never interpolated into the shell
 * string), so task text cannot break out of quoting. Timeout or `signal`
 * abort kills the whole process group so grandchildren are not orphaned.
 */
export function runCommand(commandTemplate: string, task: DispatchLike, opts: { timeoutMs?: number; extraInstructions?: string; signal?: AbortSignal } = {}): Promise<RunResult> {
  const prompt = buildPrompt(task, opts.extraInstructions);
  const command = renderCommand(commandTemplate, { prompt: '"$TASK_PROMPT"', title: task.title, taskId: task.taskId, runId: task.runId });
  const timeoutMs = opts.timeoutMs ?? 30 * 60 * 1000;
  return new Promise((resolve) => {
    const child = spawn(command, { shell: true, detached: process.platform !== "win32", env: { ...process.env, TASK_PROMPT: prompt, TASK_TITLE: task.title, TASK_ID: task.taskId, RUN_ID: task.runId } });
    let out = ""; let err = ""; let timedOut = false; let cancelled = false; let settled = false;
    const finish = (r: RunResult) => { if (settled) return; settled = true; clearTimeout(timer); opts.signal?.removeEventListener("abort", onAbort); resolve(r); };
    const timer = setTimeout(() => { timedOut = true; killTree(child); }, timeoutMs);
    const onAbort = () => { cancelled = true; killTree(child); };
    if (opts.signal?.aborted) onAbort(); else opts.signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout?.on("data", (d) => { out = (out + d.toString()).slice(-8000); });
    child.stderr?.on("data", (d) => { err = (err + d.toString()).slice(-8000); });
    child.on("error", (e) => finish({ exitCode: null, stdoutTail: out, stderrTail: `${err}\n${(e as Error).message}`.trim(), timedOut, cancelled }));
    child.on("close", (code) => finish({ exitCode: code, stdoutTail: out.trim(), stderrTail: err.trim(), timedOut, cancelled }));
  });
}

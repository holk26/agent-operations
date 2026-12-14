import { spawn } from "node:child_process";

export interface DispatchLike { runId: string; taskId: string; title: string; description?: string | null }

export function buildPrompt(task: DispatchLike, extraInstructions?: string): string {
  return [
    `You are executing a task assigned by Agent Operations (run ${task.runId}).`,
    extraInstructions ? `Additional instructions:\n${extraInstructions}` : "",
    "Task:",
    task.title,
    task.description ? `\nDetails:\n${task.description}` : "",
    "\nDo the work, then finish with a short summary of what was done.",
  ].filter(Boolean).join("\n");
}

/** Render {prompt}/{title}/{taskId}/{runId} placeholders inside a shell command template. */
export function renderCommand(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(prompt|title|taskId|runId)\}/g, (_m, k: string) => vars[k] ?? "");
}

export interface RunResult { exitCode: number | null; stdoutTail: string; stderrTail: string; timedOut: boolean }

/**
 * Run the runtime CLI via the shell. The prompt is passed through the
 * TASK_PROMPT environment variable (never interpolated into the shell
 * string), so task text cannot break out of quoting.
 */
export function runCommand(commandTemplate: string, task: DispatchLike, opts: { timeoutMs?: number; extraInstructions?: string } = {}): Promise<RunResult> {
  const prompt = buildPrompt(task, opts.extraInstructions);
  const command = renderCommand(commandTemplate, { prompt: '\"$TASK_PROMPT\"', title: task.title, taskId: task.taskId, runId: task.runId });
  const timeoutMs = opts.timeoutMs ?? 30 * 60 * 1000;
  return new Promise((resolve) => {
    const child = spawn(command, { shell: true, env: { ...process.env, TASK_PROMPT: prompt, TASK_TITLE: task.title, TASK_ID: task.taskId, RUN_ID: task.runId } });
    let out = ""; let err = ""; let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, timeoutMs);
    child.stdout?.on("data", (d) => { out = (out + d.toString()).slice(-8000); });
    child.stderr?.on("data", (d) => { err = (err + d.toString()).slice(-8000); });
    child.on("error", (e) => { clearTimeout(timer); resolve({ exitCode: null, stdoutTail: out, stderrTail: `${err}\n${(e as Error).message}`.trim(), timedOut }); });
    child.on("close", (code) => { clearTimeout(timer); resolve({ exitCode: code, stdoutTail: out.trim(), stderrTail: err.trim(), timedOut }); });
  });
}

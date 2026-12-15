import { AgentClient, resolveApiBase } from "@agent-operations/sdk";
import { runCommand } from "./prompt.js";

/**
 * Generic runtime sidecar: translates a platform task into a local CLI
 * invocation (Claude Code, Hermes, or any command) and reports the run back.
 *
 *   AGENT_COMMAND='claude -p "$TASK_PROMPT"'  (default)
 *   AGENT_COMMAND='hermes chat -Q -q "$TASK_PROMPT" --oneshot'
 *   AGENT_COMMAND='./my-agent.sh'             (reads $TASK_PROMPT from env)
 */
const endpoint = process.env.CONTROL_PLANE_URL ?? "http://localhost:3000";
const token = process.env.AGENT_TOKEN;
const command = process.env.AGENT_COMMAND ?? 'claude -p "$TASK_PROMPT"';
const instructions = process.env.AGENT_INSTRUCTIONS || undefined;
if (!token) throw new Error("AGENT_TOKEN is required (register an agent in the dashboard first)");

// Verify the API is reachable (and find /api behind the SPA) before going online.
const apiBase = process.env.CONTROL_PLANE_API_URL ?? (await resolveApiBase(endpoint));
const agent = new AgentClient({
  endpoint, apiBase, token, heartbeatMs: 10000,
  onDisconnect: (code, reason) => console.warn(`[sidecar] disconnected (${code}${reason ? ` ${reason}` : ""}); reconnecting…`),
  handler: async (task, client, signal) => {
    console.log(`[sidecar] dispatch ${task.runId} "${task.title}" via: ${command}`);
    await client.reportProgress({ taskId: task.taskId, progress: 10, message: `Running: ${command}` });
    const r = await runCommand(command, task, { extraInstructions: instructions, signal });
    if (r.cancelled) throw new Error("Run cancelled");
    if (r.timedOut) throw new Error(`Runtime timed out. Stderr tail: ${r.stderrTail.slice(-500)}`);
    if (r.exitCode !== 0) throw new Error(`Runtime exited ${r.exitCode}. Stderr: ${r.stderrTail.slice(-500) || "(empty)"}`);
    const summary = r.stdoutTail ? r.stdoutTail.split("\n").filter(Boolean).slice(-3).join(" ").slice(0, 1000) : "Runtime finished without output.";
    await client.reportProgress({ taskId: task.taskId, progress: 90, message: "Finalising" });
    return { summary };
  },
});
await agent.connect();
console.log(`[sidecar] connected to ${endpoint} (api: ${apiBase}) — command: ${command}`);
const shutdown = async () => { await agent.disconnect(); process.exit(0); };
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

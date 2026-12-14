import { AgentClient } from "@agent-operations/sdk";
const endpoint = process.env.CONTROL_PLANE_URL ?? "http://localhost:3000";
const token = process.env.AGENT_TOKEN;
if (!token) throw new Error("AGENT_TOKEN is required (register an agent in the dashboard to get one)");
const agent = new AgentClient({
  endpoint, token, heartbeatMs: 10000,
  handler: async (task, client) => {
    console.log(`[example-agent] dispatch ${task.runId} "${task.title}"`);
    await client.reportProgress({ taskId: task.taskId, progress: 25, message: "Reading instructions" });
    await new Promise((r) => setTimeout(r, 500));
    await client.reportProgress({ taskId: task.taskId, progress: 75, message: "Doing the work (replace with your runtime)" });
    await new Promise((r) => setTimeout(r, 500));
    return { summary: `Example agent completed: ${task.title}` };
  },
});
await agent.connect();
console.log("[example-agent] connected, waiting for tasks…");
process.on("SIGINT", async () => { await agent.disconnect(); process.exit(0); });

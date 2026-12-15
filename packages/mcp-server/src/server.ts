import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { PlatformClient } from "./client.js";
import type { McpMode } from "./config.js";

const text = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });
const errText = (e: unknown) => ({ content: [{ type: "text" as const, text: `Error: ${(e as Error).message}` }], isError: true });
async function safe(fn: () => Promise<unknown>) { try { return text(await fn()); } catch (e) { return errText(e); } }

export function buildMcpServer(client: PlatformClient, mode: McpMode): McpServer {
  const server = new McpServer({ name: "agent-operations", version: "0.1.0" });

  // Catalog discovery — available in both modes (agents fetch skills/MCP configs from here)
  server.registerTool("list_skills", { description: "List skills in the central catalog (reusable instruction bundles for agents), optionally filtered by category or tag", inputSchema: { category: z.string().optional(), tag: z.string().optional() } }, async (q) => safe(() => client.listSkills(q)));
  server.registerTool("get_skill", { description: "Get a skill by slug, including its full content (latest version unless version is given)", inputSchema: { slug: z.string().min(1), version: z.string().optional() } }, async ({ slug, version }) => safe(() => client.getSkill(slug, version)));
  server.registerTool("list_mcp_servers", { description: "List MCP servers in the central catalog with their connection templates", inputSchema: { category: z.string().optional(), tag: z.string().optional() } }, async (q) => safe(() => client.listMcpServers(q)));
  server.registerTool("get_mcp_server", { description: "Get one MCP server entry by slug (transport, command/url, required env vars)", inputSchema: { slug: z.string().min(1) } }, async ({ slug }) => safe(() => client.getMcpServer(slug)));

  if (mode === "user") {
    server.registerTool("list_agents", { description: "List registered agents with status, capabilities and current run", inputSchema: {} }, async () => safe(() => client.listAgents()));
    server.registerTool("list_projects", { description: "List projects the user can access", inputSchema: {} }, async () => safe(() => client.listProjects()));
    server.registerTool("list_tasks", {
      description: "List tasks, optionally filtered by status, project or agent",
      inputSchema: { status: z.string().optional(), projectId: z.string().optional(), assigneeAgentId: z.string().optional(), mine: z.boolean().optional() },
    }, async ({ status, projectId, assigneeAgentId, mine }) => safe(() => client.listTasks({ status, projectId, assigneeAgentId, mine })));
    server.registerTool("get_task", { description: "Get one task with subtasks, dependencies and runs", inputSchema: { id: z.string().uuid() } }, async ({ id }) => safe(() => client.getTask(id)));
    server.registerTool("create_task", {
      description: "Create a task in a project (optionally: assigneeAgentId dispatches immediately, approvalRequired gates execution)",
      inputSchema: {
        projectId: z.string().uuid(), title: z.string().min(1), description: z.string().optional(),
        priority: z.enum(["low", "medium", "high", "urgent"]).optional(), dueAt: z.string().optional(),
        assigneeAgentId: z.string().uuid().optional(), approvalRequired: z.boolean().optional(), tags: z.array(z.string()).optional(),
      },
    }, async (input) => safe(() => client.createTask(input)));
    server.registerTool("update_task_status", { description: "Move a task to a new status (validated transitions)", inputSchema: { id: z.string().uuid(), status: z.enum(["inbox", "backlog", "todo", "in_progress", "blocked", "in_review", "completed", "cancelled"]) } }, async ({ id, status }) => safe(() => client.updateTaskStatus(id, status)));
    server.registerTool("assign_task", { description: "Assign a task to an agent and dispatch it (creates a run)", inputSchema: { id: z.string().uuid(), agentId: z.string().uuid() } }, async ({ id, agentId }) => safe(() => client.assignTask(id, agentId)));
    server.registerTool("list_runs", { description: "List execution runs, optionally filtered", inputSchema: { status: z.string().optional(), taskId: z.string().uuid().optional(), agentId: z.string().uuid().optional() } }, async (q) => safe(() => client.listRuns(q)));
    server.registerTool("get_run", { description: "Get one execution run (progress, errors, token usage, cost)", inputSchema: { id: z.string().uuid() } }, async ({ id }) => safe(() => client.getRun(id)));
    server.registerTool("cancel_run", { description: "Cancel a running execution", inputSchema: { id: z.string().uuid() } }, async ({ id }) => safe(() => client.cancelRun(id)));
    server.registerTool("recent_activity", { description: "Recent platform events (sequenced; use after=<seq> to replay)", inputSchema: { after: z.number().int().optional(), type: z.string().optional(), limit: z.number().int().optional() } }, async (q) => safe(() => client.recentActivity(q)));
  }

  if (mode === "agent") {
    server.registerTool("agent_heartbeat", { description: "Send a heartbeat / status update for this agent", inputSchema: { status: z.enum(["online", "working", "idle"]).optional(), currentRunId: z.string().uuid().optional() } }, async (input) => safe(() => client.heartbeat(input)));
    server.registerTool("list_my_runs", { description: "List this agent's own runs, optionally filtered by status", inputSchema: { status: z.string().optional() } }, async ({ status }) => safe(() => client.listMyRuns(status)));
    server.registerTool("get_my_run", { description: "Get one of this agent's runs", inputSchema: { id: z.string().uuid() } }, async ({ id }) => safe(() => client.getMyRun(id)));
    server.registerTool("report_progress", { description: "Report progress (0-100) on a run assigned to this agent", inputSchema: { runId: z.string().uuid(), progress: z.number().int().min(0).max(100), message: z.string().optional() } }, async ({ runId, progress, message }) => safe(() => client.reportProgress(runId, { progress, message })));
    server.registerTool("complete_run", { description: "Mark a run completed with a result summary (completes its task)", inputSchema: { runId: z.string().uuid(), resultSummary: z.string().min(1) } }, async ({ runId, resultSummary }) => safe(() => client.completeRun(runId, resultSummary)));
    server.registerTool("fail_run", { description: "Mark a run failed (its task returns to todo for reassignment)", inputSchema: { runId: z.string().uuid(), error: z.string().min(1) } }, async ({ runId, error }) => safe(() => client.failRun(runId, error)));
    server.registerTool("block_run", { description: "Mark a run/task blocked with a reason", inputSchema: { runId: z.string().uuid(), reason: z.string().min(1) } }, async ({ runId, reason }) => safe(() => client.blockRun(runId, reason)));
    server.registerTool("request_approval", { description: "Request human approval before a sensitive action; the run pauses until a human decides", inputSchema: { runId: z.string().uuid(), action: z.string().min(1), detail: z.string().optional() } }, async ({ runId, action, detail }) => safe(() => client.requestApproval(runId, action, detail)));
    server.registerTool("list_peers", { description: "List peer agents (with status, runtime and capabilities) and projects so you can delegate work to another agent", inputSchema: {} }, async () => safe(() => client.agentDirectory()));
    server.registerTool("list_shared_tasks", { description: "List shared workspace tasks, optionally filtered by project, status, assignee or parent task", inputSchema: { status: z.string().optional(), projectId: z.string().uuid().optional(), assigneeAgentId: z.string().uuid().optional(), parentId: z.string().uuid().optional() } }, async (q) => safe(() => client.listAgentTasks(q)));
    server.registerTool("get_shared_task", { description: "Get a shared task with its subtasks, dependencies and runs (read a delegated task's parentId to get the bigger picture)", inputSchema: { id: z.string().uuid() } }, async ({ id }) => safe(() => client.getAgentTask(id)));
    server.registerTool("delegate_task", { description: "Delegate work to a peer agent: creates a subtask (set parentId to your current task) and dispatches it immediately to assigneeAgentId. Set approvalRequired=true for sensitive actions.", inputSchema: { projectId: z.string().uuid(), title: z.string().min(1), description: z.string().optional(), assigneeAgentId: z.string().uuid(), parentId: z.string().uuid().optional(), priority: z.enum(["low", "medium", "high", "urgent"]).optional(), approvalRequired: z.boolean().optional() } }, async (input) => safe(() => client.createAgentTask(input)));
    server.registerTool("assign_task", { description: "Assign an existing shared task to a peer agent and dispatch it", inputSchema: { id: z.string().uuid(), agentId: z.string().uuid() } }, async ({ id, agentId }) => safe(() => client.assignAgentTask(id, agentId)));
    server.registerTool("list_comments", { description: "Read the conversation on a shared task (including handoff results posted when a subtask completes)", inputSchema: { taskId: z.string().uuid() } }, async ({ taskId }) => safe(() => client.listTaskComments(taskId)));
    server.registerTool("post_comment", { description: "Post a message, question, update or deliverable on a shared task visible to other agents and humans", inputSchema: { taskId: z.string().uuid(), body: z.string().min(1) } }, async ({ taskId, body }) => safe(() => client.postTaskComment(taskId, body)));
  }

  return server;
}

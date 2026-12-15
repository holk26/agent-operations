import { z } from "zod";
export const UserRole = z.enum(["admin", "operator", "viewer"]);
export type UserRole = z.infer<typeof UserRole>;
export const TaskStatus = z.enum(["inbox", "backlog", "todo", "in_progress", "blocked", "in_review", "completed", "cancelled"]);
export type TaskStatus = z.infer<typeof TaskStatus>;
export const TaskPriority = z.enum(["low", "medium", "high", "urgent"]);
export type TaskPriority = z.infer<typeof TaskPriority>;
export const RunStatus = z.enum(["queued", "dispatched", "acknowledged", "running", "blocked", "pending_approval", "completed", "failed", "cancelled", "timed_out"]);
export type RunStatus = z.infer<typeof RunStatus>;
export const AgentStatus = z.enum(["online", "working", "idle", "offline", "disabled"]);
export type AgentStatus = z.infer<typeof AgentStatus>;
export const RuntimeType = z.enum(["generic", "hermes", "claude-code", "muse", "custom"]);
export type RuntimeType = z.infer<typeof RuntimeType>;
export const ApprovalStatus = z.enum(["pending", "approved", "rejected"]);
export type ApprovalStatus = z.infer<typeof ApprovalStatus>;
export const Id = z.string().uuid();
export const isoDate = z.string().datetime({ offset: true }).or(z.date());
export const CreateTaskInput = z.object({
  projectId: Id, title: z.string().min(1).max(500), description: z.string().max(20000).nullish(),
  priority: TaskPriority.default("medium"), status: TaskStatus.optional(), dueAt: z.string().datetime().nullish(),
  parentId: Id.nullish(), tags: z.array(z.string().max(64)).max(32).default([]),
  assigneeUserId: Id.nullish(), assigneeAgentId: Id.nullish(), approvalRequired: z.boolean().default(false),
});
export const UpdateTaskInput = CreateTaskInput.partial().extend({ projectId: Id.optional(), version: z.number().int().positive().optional() });
export const CreateProjectInput = z.object({ name: z.string().min(1).max(200), description: z.string().max(5000).nullish(), key: z.string().max(32).regex(/^[a-z0-9-]+$/).optional() });
/** Block obvious SSRF targets for agent webhook URLs (loopback/private/link-local). */
export function isBlockedWebhookHost(rawUrl: string): boolean {
  let u: URL; try { u = new URL(rawUrl); } catch { return true; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return true;
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h === "metadata.google.internal") return true;
  const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) { const a = Number(m[1]), b = Number(m[2]); return a === 0 || a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127); }
  if (h.includes(":")) return h === "::1" || h.startsWith("fe80:") || h.startsWith("fc") || h.startsWith("fd");
  return false;
}
export const RegisterAgentInput = z.object({
  name: z.string().min(1).max(200), description: z.string().max(5000).nullish(), runtimeType: RuntimeType.default("generic"),
  host: z.string().max(500).nullish(), environment: z.string().max(100).nullish(), version: z.string().max(64).nullish(),
  capabilities: z.array(z.string().min(1).max(100)).max(64).default([]), allowConcurrent: z.boolean().default(false), webhookUrl: z.string().url().refine((v) => !isBlockedWebhookHost(v), "webhookUrl must be a public http(s) URL (private/loopback hosts are blocked to prevent SSRF)").nullish(),
});
export const RegisterInput = z.object({ email: z.string().email(), password: z.string().min(8).max(200), name: z.string().min(1).max(200), inviteToken: z.string().optional() });
export const LoginInput = z.object({ email: z.string().email(), password: z.string().min(1) });
export const ProgressInput = z.object({ progress: z.number().int().min(0).max(100), message: z.string().max(2000).nullish(), tokenUsage: z.object({ inputTokens: z.number().int().nonnegative().nullish(), outputTokens: z.number().int().nonnegative().nullish(), costUsd: z.number().nonnegative().nullish() }).nullish() });
export const CompleteInput = z.object({ resultSummary: z.string().max(20000), tokenUsage: ProgressInput.shape.tokenUsage, output: z.unknown().optional() });
export const FailInput = z.object({ error: z.string().min(1).max(20000) });
export const CreateCommentInput = z.object({ body: z.string().min(1).max(20000) });
const slug = z.string().min(1).max(80).regex(/^[a-z0-9][a-z0-9-_]*$/, "slug must be lowercase letters, digits, - or _");
export const CreateSkillInput = z.object({
  slug, name: z.string().min(1).max(200), description: z.string().max(5000).nullish(),
  category: z.string().max(80).default("general"), tags: z.array(z.string().max(48)).max(32).default([]),
  authorName: z.string().max(120).nullish(), version: z.string().min(1).max(40).default("1.0.0"),
  content: z.string().min(1).max(200000), changelog: z.string().max(5000).nullish(),
});
export const CreateSkillVersionInput = z.object({
  version: z.string().min(1).max(40), content: z.string().min(1).max(200000), changelog: z.string().max(5000).nullish(),
});
export const McpEnvVar = z.object({ name: z.string().min(1).max(120), description: z.string().max(500).nullish(), required: z.boolean().default(false) });
export const CreateMcpServerInput = z.object({
  slug, name: z.string().min(1).max(200), description: z.string().max(5000).nullish(),
  category: z.string().max(80).default("general"), tags: z.array(z.string().max(48)).max(32).default([]),
  transport: z.enum(["stdio", "http"]).default("stdio"),
  command: z.string().max(500).nullish(), args: z.array(z.string().max(500)).max(32).default([]),
  url: z.string().url().nullish(), envVars: z.array(McpEnvVar).max(32).default([]), version: z.string().max(40).nullish(),
}).refine((v) => v.transport === "http" ? !!v.url : !!v.command, "stdio servers need command, http servers need url");
export const TERMINAL_RUN_STATUSES: RunStatus[] = ["completed", "failed", "cancelled", "timed_out"];
export const TASK_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  inbox: ["backlog", "todo", "in_progress", "cancelled"], backlog: ["todo", "inbox", "cancelled"],
  todo: ["in_progress", "backlog", "blocked", "cancelled"], in_progress: ["blocked", "in_review", "todo", "completed", "cancelled"],
  blocked: ["todo", "in_progress", "cancelled"], in_review: ["in_progress", "completed", "todo"],
  completed: [], cancelled: ["todo"],
};
export function assertTaskTransition(from: TaskStatus, to: TaskStatus): void {
  if (from === to) return;
  if (!TASK_TRANSITIONS[from].includes(to)) throw new Error(`Illegal task transition ${from} -> ${to}`);
}
export function detectCycle(edges: [string, string][]): boolean {
  const adj = new Map<string, string[]>(); for (const [a, b] of edges) { adj.set(a, [...(adj.get(a) ?? []), b]); }
  const state = new Map<string, number>(); const visit = (n: string): boolean => { state.set(n, 1); for (const m of adj.get(n) ?? []) { if (state.get(m) === 1) return true; if (!state.get(m) && visit(m)) return true; } state.set(n, 2); return false; };
  return [...adj.keys()].some((n) => !state.get(n) && visit(n));
}

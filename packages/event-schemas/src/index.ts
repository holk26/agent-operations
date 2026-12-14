import { z } from "zod";
export const EVENT_TYPES = ["agent.connected","agent.disconnected","agent.heartbeat","agent.status_changed","task.created","task.assigned","task.progress","task.blocked","task.completed","task.status_changed","run.started","run.failed","run.completed","run.acknowledged","activity.created","approval.requested","approval.approved","approval.rejected","notification.created"] as const;
export type EventType = (typeof EVENT_TYPES)[number];
export const DomainEvent = z.object({
  id: z.string().uuid(), seq: z.number().int().positive(), type: z.enum(EVENT_TYPES), version: z.literal(1),
  occurredAt: z.string().datetime(), projectId: z.string().uuid().nullish(),
  actor: z.object({ kind: z.enum(["user", "agent", "system"]), id: z.string() }),
  payload: z.record(z.string(), z.unknown()),
});
export type DomainEvent = z.infer<typeof DomainEvent>;
// Frames over the agent WebSocket (server <-> agent), all Zod-validated.
export const AgentToServerFrame = z.discriminatedUnion("type", [
  z.object({ type: z.literal("heartbeat"), status: z.enum(["online", "working", "idle"]).optional(), currentRunId: z.string().uuid().nullish() }),
  z.object({ type: z.literal("ack"), runId: z.string().uuid() }),
  z.object({ type: z.literal("progress"), runId: z.string().uuid(), progress: z.number().int().min(0).max(100), message: z.string().max(2000).optional(), tokenUsage: z.object({ inputTokens: z.number().int().nonnegative().nullish(), outputTokens: z.number().int().nonnegative().nullish(), costUsd: z.number().nonnegative().nullish() }).nullish() }),
  z.object({ type: z.literal("blocked"), runId: z.string().uuid(), reason: z.string().min(1).max(5000) }),
  z.object({ type: z.literal("approval_requested"), runId: z.string().uuid(), action: z.string().min(1).max(500), detail: z.string().max(5000).optional() }),
  z.object({ type: z.literal("complete"), runId: z.string().uuid(), resultSummary: z.string().max(20000).optional(), tokenUsage: z.object({ inputTokens: z.number().int().nonnegative().nullish(), outputTokens: z.number().int().nonnegative().nullish(), costUsd: z.number().nonnegative().nullish() }).nullish() }),
  z.object({ type: z.literal("fail"), runId: z.string().uuid(), error: z.string().min(1).max(20000) }),
]);
export type AgentToServerFrame = z.infer<typeof AgentToServerFrame>;
export const ServerToAgentFrame = z.discriminatedUnion("type", [
  z.object({ type: z.literal("task.dispatch"), runId: z.string().uuid(), taskId: z.string().uuid(), title: z.string(), description: z.string().nullish(), requestId: z.string() }),
  z.object({ type: z.literal("task.cancel"), runId: z.string().uuid(), requestId: z.string() }),
  z.object({ type: z.literal("approval.decision"), approvalId: z.string().uuid(), runId: z.string().uuid(), decision: z.enum(["approved", "rejected"]), reason: z.string().nullish() }),
  z.object({ type: z.literal("run.accepted"), runId: z.string().uuid(), requiresApproval: z.boolean() }),
  z.object({ type: z.literal("ping") }),
  z.object({ type: z.literal("pong") }),
]);
export type ServerToAgentFrame = z.infer<typeof ServerToAgentFrame>;

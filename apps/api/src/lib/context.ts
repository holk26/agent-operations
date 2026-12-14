import { EventEmitter } from "node:events";
import { eq } from "drizzle-orm";
import type { DbHandle } from "@ao/database";
import { projects, projectMembers, auditLogs } from "@ao/database";
import type { Env } from "@ao/config";
import type { DomainEvent } from "@ao/event-schemas";
import { activityEvents } from "@ao/database";
import type Redis from "ioredis";
import type WebSocket from "ws";
export interface Ctx {
  env: Env; dbh: DbHandle; get db(): DbHandle["db"];
  redis?: Redis; publisher?: Redis;
  bus: EventEmitter; // 'event' DomainEvent (in-process)
  agentSockets: Map<string, WebSocket>;
  userSockets: Set<{ ws: WebSocket; userId: string; role: string; projectIds: string[] | null }>;
  startedAt: Date;
}
export async function emitEvent(ctx: Ctx, e: Omit<DomainEvent, "id" | "seq" | "version" | "occurredAt"> & { version?: 1 }) {
  const [row] = await (ctx.db as any).insert(activityEvents).values({ type: e.type, version: 1, projectId: e.projectId ?? null, actorKind: e.actor.kind, actorId: e.actor.id, payload: e.payload }).returning();
  const event: DomainEvent = { id: row.id, seq: Number(row.seq), type: row.type, version: 1, occurredAt: new Date(row.occurredAt).toISOString(), projectId: row.projectId ?? null, actor: e.actor, payload: e.payload };
  ctx.bus.emit("event", event);
  if (ctx.publisher) ctx.publisher.publish("ao:events", JSON.stringify(event)).catch(() => {});
  return event;
}
export async function audit(ctx: Ctx, actor: { userId?: string; agentId?: string }, action: string, targetType: string, targetId?: string, metadata: Record<string, unknown> = {}) {
  await (ctx.db as any).insert(auditLogs).values({ actorUserId: actor.userId ?? null, actorAgentId: actor.agentId ?? null, action, targetType, targetId: targetId ?? null, metadata });
}
export async function projectIdsForUser(ctx: Ctx, userId: string, role: string): Promise<string[] | null> {
  if (role === "admin") return null;
  const rows = await (ctx.db as any).select({ projectId: projectMembers.projectId }).from(projectMembers).where(eq(projectMembers.userId, userId));
  return rows.map((r: any) => r.projectId);
}
export async function projectRoleOf(ctx: Ctx, userId: string, projectId: string): Promise<string | null> {
  const db: any = ctx.db;
  const [m] = await db.select().from(projectMembers).where(eq(projectMembers.userId, userId));
  const all = await db.select().from(projectMembers).where(eq(projectMembers.userId, userId));
  const row = all.find((r: any) => r.projectId === projectId);
  void m; return row?.role ?? null;
}
/** Global admins always pass. Otherwise the member's project role decides:
 *  write = project admin/operator, manage = project admin. */
export async function assertProjectWrite(ctx: Ctx, user: { id: string; role: string }, projectId: string) {
  if (user.role === "admin") return;
  const r = await projectRoleOf(ctx, user.id, projectId);
  if (r !== "admin" && r !== "operator") { const e: any = new Error("Forbidden: project role viewer (or non-member) cannot modify this project"); e.statusCode = 403; throw e; }
}
export async function assertProjectAdmin(ctx: Ctx, user: { id: string; role: string }, projectId: string) {
  if (user.role === "admin") return;
  const r = await projectRoleOf(ctx, user.id, projectId);
  if (r !== "admin") { const e: any = new Error("Forbidden: only project admins can manage members"); e.statusCode = 403; throw e; }
}
export async function assertProjectAccess(ctx: Ctx, user: { id: string; role: string }, projectId: string) {
  if (user.role === "admin") return;
  const [m] = await (ctx.db as any).select().from(projectMembers).where(eq(projectMembers.userId, user.id));
  const all = await (ctx.db as any).select().from(projectMembers).where(eq(projectMembers.userId, user.id));
  if (!all.some((r: any) => r.projectId === projectId)) { const err: any = new Error("Forbidden: not a project member"); err.statusCode = 403; throw err; }
  void m;
}
export { projects };

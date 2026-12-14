import type { FastifyInstance } from "fastify";
import { eq, and } from "drizzle-orm";
import { projects, projectMembers } from "@ao/database";
import { CreateProjectInput } from "@ao/contracts";
import type { Ctx } from "../../lib/context.js";
import { emitEvent, audit, assertProjectAccess } from "../../lib/context.js";
import { requireUser, requireRole, httpErr } from "../../lib/http.js";
export async function registerProjects(app: FastifyInstance, ctx: Ctx) {
  const db: any = ctx.db; const auth = [requireUser(ctx)];
  app.post("/projects", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => {
    const input = CreateProjectInput.parse(req.body);
    const [p] = await db.insert(projects).values({ ...input, description: input.description ?? null, createdBy: req.authUser!.id }).returning();
    await db.insert(projectMembers).values({ projectId: p.id, userId: req.authUser!.id, role: "admin" }).catch(() => {});
    await emitEvent(ctx, { type: "activity.created", projectId: p.id, actor: { kind: "user", id: req.authUser!.id }, payload: { message: `Project ${p.name} created`, projectId: p.id } });
    return p;
  });
  app.get("/projects", { preHandler: auth }, async (req) => {
    if (req.authUser!.role === "admin") return db.select().from(projects);
    const ms = await db.select({ projectId: projectMembers.projectId }).from(projectMembers).where(eq(projectMembers.userId, req.authUser!.id));
    const ids = ms.map((m: any) => m.projectId); const all = await db.select().from(projects);
    return all.filter((p: any) => ids.includes(p.id));
  });
  app.get("/projects/:id", { preHandler: auth }, async (req) => { const { id } = req.params as any; await assertProjectAccess(ctx, req.authUser!, id); const [p] = await db.select().from(projects).where(eq(projects.id, id)); if (!p) throw httpErr(404, "Project not found"); return p; });
  app.patch("/projects/:id", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => { const { id } = req.params as any; await assertProjectAccess(ctx, req.authUser!, id); const [p] = await db.update(projects).set({ ...(req.body as any), updatedAt: new Date() }).where(eq(projects.id, id)).returning(); return p; });
  app.delete("/projects/:id", { preHandler: [...auth, requireRole("admin")] }, async (req) => { const { id } = req.params as any; await db.delete(projects).where(eq(projects.id, id)); await audit(ctx, { userId: req.authUser!.id }, "project.delete", "project", id); return { ok: true }; });
  app.get("/projects/:id/members", { preHandler: auth }, async (req) => { const { id } = req.params as any; await assertProjectAccess(ctx, req.authUser!, id); return db.select().from(projectMembers).where(eq(projectMembers.projectId, id)); });
  app.post("/projects/:id/members", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => { const { id } = req.params as any; const b = req.body as any; const [m] = await db.insert(projectMembers).values({ projectId: id, userId: b.userId, role: b.role ?? "operator" }).returning(); await audit(ctx, { userId: req.authUser!.id }, "project.member.add", "project", id, { userId: b.userId }); return m; });
  app.delete("/projects/:id/members/:userId", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => { const { id, userId } = req.params as any; await db.delete(projectMembers).where(and(eq(projectMembers.projectId, id), eq(projectMembers.userId, userId))); return { ok: true }; });
}

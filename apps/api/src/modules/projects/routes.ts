import type { FastifyInstance } from "fastify";
import { eq, and } from "drizzle-orm";
import { projects, projectMembers, users, projectInvitations, tasks } from "@ao/database";
import { CreateProjectInput } from "@ao/contracts";
import type { Ctx } from "../../lib/context.js";
import { emitEvent, audit, assertProjectAccess, assertProjectAdmin, assertProjectWrite } from "../../lib/context.js";
import { newToken, hashToken } from "../../lib/security.js";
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
  app.patch("/projects/:id", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => { const { id } = req.params as any; await assertProjectWrite(ctx, req.authUser!, id); const [p] = await db.update(projects).set({ ...(req.body as any), updatedAt: new Date() }).where(eq(projects.id, id)).returning(); return p; });
  app.delete("/projects/:id", { preHandler: [...auth, requireRole("admin")] }, async (req) => { const { id } = req.params as any; await db.delete(projects).where(eq(projects.id, id)); await audit(ctx, { userId: req.authUser!.id }, "project.delete", "project", id); return { ok: true }; });
  app.post("/demo/seed", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => {
    const all = await db.select().from(projects);
    const existing = all.find((p: any) => p.name === "Demo project");
    if (existing) return { project: existing, tasksCreated: 0, alreadySeeded: true };
    const [p] = await db.insert(projects).values({ name: "Demo project", description: "Sample workspace to explore the platform — delete it anytime.", createdBy: req.authUser!.id }).returning();
    await db.insert(projectMembers).values({ projectId: p.id, userId: req.authUser!.id, role: "admin" }).catch(() => {});
    const demoTasks = [
      { title: "Welcome — open the Library and read the Code review skill", priority: "medium", status: "todo", tags: ["demo"] },
      { title: "Try it: register an agent and assign it a task", priority: "high", status: "in_progress", tags: ["demo"] },
      { title: "Example of a completed task", priority: "low", status: "completed", tags: ["demo"] },
    ];
    for (const t of demoTasks) await db.insert(tasks).values({ projectId: p.id, title: t.title, description: "Seeded demo data (POST /demo/seed).", priority: t.priority, status: t.status, tags: t.tags, createdBy: req.authUser!.id });
    await audit(ctx, { userId: req.authUser!.id }, "demo.seed", "project", p.id);
    return { project: p, tasksCreated: demoTasks.length, alreadySeeded: false };
  });
  app.get("/projects/:id/members", { preHandler: auth }, async (req) => {
    const { id } = req.params as any; await assertProjectAccess(ctx, req.authUser!, id);
    const ms = await db.select().from(projectMembers).where(eq(projectMembers.projectId, id));
    const us = await db.select().from(users);
    return ms.map((m: any) => { const u = us.find((x: any) => x.id === m.userId); return { id: m.id, userId: m.userId, email: u?.email ?? null, name: u?.name ?? null, globalRole: u?.role ?? null, role: m.role, projectRole: m.role, createdAt: m.createdAt }; });
  });
  app.post("/projects/:id/members", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => { const { id } = req.params as any; await assertProjectAdmin(ctx, req.authUser!, id); const b = req.body as any; const [m] = await db.insert(projectMembers).values({ projectId: id, userId: b.userId, role: b.role ?? "operator" }).returning(); await audit(ctx, { userId: req.authUser!.id }, "project.member.add", "project", id, { userId: b.userId }); return m; });
  app.delete("/projects/:id/members/:userId", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => { const { id, userId } = req.params as any; await assertProjectAdmin(ctx, req.authUser!, id); await db.delete(projectMembers).where(and(eq(projectMembers.projectId, id), eq(projectMembers.userId, userId))); await audit(ctx, { userId: req.authUser!.id }, "project.member.remove", "project", id, { removedUserId: userId }); return { ok: true }; });
  app.patch("/projects/:id/members/:userId", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => {
    const { id, userId } = req.params as any; await assertProjectAdmin(ctx, req.authUser!, id);
    const role = (req.body as any)?.role; if (!["admin", "operator", "viewer"].includes(role)) throw httpErr(400, "role must be admin, operator or viewer");
    const [m] = await db.update(projectMembers).set({ role }).where(and(eq(projectMembers.projectId, id), eq(projectMembers.userId, userId))).returning();
    if (!m) throw httpErr(404, "Member not found");
    await audit(ctx, { userId: req.authUser!.id }, "project.member.role", "project", id, { memberUserId: userId, role });
    return m;
  });
  // Invitations: by email (existing users join immediately; new emails get an invite token)
  app.post("/projects/:id/invite", { preHandler: [...auth, requireRole("admin", "operator")] }, async (req) => {
    const { id } = req.params as any; await assertProjectAdmin(ctx, req.authUser!, id);
    const b = req.body as any; const email = String(b.email ?? "").toLowerCase().trim(); const role = ["admin", "operator", "viewer"].includes(b.role) ? b.role : "viewer";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw httpErr(400, "Valid email required");
    const [existing] = await db.select().from(users).where(eq(users.email, email));
    if (existing) { const [m] = await db.insert(projectMembers).values({ projectId: id, userId: existing.id, role }).returning().catch(() => [null]); await audit(ctx, { userId: req.authUser!.id }, "project.invite.existing", "project", id, { email }); return { invited: true, existingUser: true, member: m }; }
    const token = newToken(); const expiresAt = new Date(Date.now() + 7 * 864e5);
    const [inv] = await db.insert(projectInvitations).values({ projectId: id, email, role, tokenHash: hashToken(token, ctx.env.JWT_SECRET), invitedBy: req.authUser!.id, expiresAt }).returning();
    await audit(ctx, { userId: req.authUser!.id }, "project.invite", "project", id, { email, role });
    return { invited: true, existingUser: false, invitation: { id: inv.id, email, role, expiresAt }, inviteToken: token };
  });
  app.get("/invitations", { preHandler: auth }, async (req) => {
    const rows = await db.select().from(projectInvitations).where(eq(projectInvitations.email, req.authUser!.email));
    const ps = await db.select().from(projects);
    return rows.filter((i: any) => !i.acceptedAt && new Date(i.expiresAt) > new Date()).map((i: any) => ({ id: i.id, projectId: i.projectId, projectName: ps.find((p: any) => p.id === i.projectId)?.name ?? null, email: i.email, role: i.role, expiresAt: i.expiresAt }));
  });
  async function doAccept(inv: any, user: any) {
    if (inv.acceptedAt) throw httpErr(409, "Invitation already accepted");
    if (new Date(inv.expiresAt) < new Date()) throw httpErr(410, "Invitation expired");
    await db.insert(projectMembers).values({ projectId: inv.projectId, userId: user.id, role: inv.role }).catch(() => {});
    await db.update(projectInvitations).set({ acceptedAt: new Date() }).where(eq(projectInvitations.id, inv.id));
    await audit(ctx, { userId: user.id }, "project.invite.accept", "project", inv.projectId, { invitationId: inv.id });
    return { ok: true, projectId: inv.projectId, role: inv.role };
  }
  app.post("/invitations/:id/accept", { preHandler: auth }, async (req) => {
    const [inv] = await db.select().from(projectInvitations).where(eq(projectInvitations.id, (req.params as any).id));
    if (!inv) throw httpErr(404, "Invitation not found");
    if (inv.email !== req.authUser!.email) throw httpErr(403, "This invitation was sent to a different email");
    return doAccept(inv, req.authUser!);
  });
  app.post("/invitations/accept", { preHandler: auth }, async (req) => {
    const token = (req.body as any)?.token; if (!token) throw httpErr(400, "token required");
    const [inv] = await db.select().from(projectInvitations).where(eq(projectInvitations.tokenHash, hashToken(token, ctx.env.JWT_SECRET)));
    if (!inv) throw httpErr(404, "Invitation not found");
    return doAccept(inv, req.authUser!);
  });
}

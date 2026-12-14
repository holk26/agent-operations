import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { users, refreshTokens, projectInvitations, projectMembers, passwordResetTokens } from "@ao/database";
import { RegisterInput, LoginInput } from "@ao/contracts";
import { hashPassword, verifyPassword, signJwt, newToken, hashToken } from "../../lib/security.js";
import type { Ctx } from "../../lib/context.js";
import { audit } from "../../lib/context.js";
import { requireUser, requireRole, httpErr } from "../../lib/http.js";
import { sendEmail } from "../../lib/mailer.js";
export async function registerAuth(app: FastifyInstance, ctx: Ctx) {
  const db: any = ctx.db;
  async function issue(user: any, reply: any) {
    const refresh = newToken(); const hash = hashToken(refresh, ctx.env.JWT_SECRET);
    await db.insert(refreshTokens).values({ userId: user.id, tokenHash: hash, expiresAt: new Date(Date.now() + 30 * 864e5) });
    const access = signJwt({ sub: user.id, email: user.email, role: user.role, name: user.name }, ctx.env.JWT_SECRET);
    (reply as any).setCookie("refresh_token", refresh, { httpOnly: true, path: "/", maxAge: 30 * 86400, sameSite: "lax", secure: ctx.env.NODE_ENV === "production" });
    return { accessToken: access, user: { id: user.id, email: user.email, name: user.name, role: user.role } };
  }
  app.post("/auth/register", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (req, reply) => {
    const input = RegisterInput.parse(req.body); const existing = await db.select().from(users).where(eq(users.email, input.email));
    if (existing.length) throw httpErr(409, "Email already registered");
    const count = await db.select({ id: users.id }).from(users);
    let invite: any = null;
    if (count.length > 0 && ctx.env.ALLOW_REGISTRATION === "closed") {
      if (!input.inviteToken) throw httpErr(403, "Registration is closed — ask a project admin for an invitation code");
      const [inv] = await db.select().from(projectInvitations).where(eq(projectInvitations.tokenHash, hashToken(input.inviteToken, ctx.env.JWT_SECRET)));
      if (!inv || inv.acceptedAt || new Date(inv.expiresAt) < new Date() || inv.email !== input.email) throw httpErr(403, "Invalid or expired invitation");
      invite = inv;
    }
    const role = count.length === 0 ? "admin" : "viewer";
    const [user] = await db.insert(users).values({ email: input.email, name: input.name, passwordHash: await hashPassword(input.password), role }).returning();
    if (invite) {
      await db.insert(projectMembers).values({ projectId: invite.projectId, userId: user.id, role: invite.role }).catch(() => {});
      await db.update(projectInvitations).set({ acceptedAt: new Date() }).where(eq(projectInvitations.id, invite.id));
    }
    await audit(ctx, { userId: user.id }, "auth.register", "user", user.id);
    return issue(user, reply);
  });
  app.post("/auth/login", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (req, reply) => {
    const input = LoginInput.parse(req.body); const [user] = await db.select().from(users).where(eq(users.email, input.email));
    if (!user || !(await verifyPassword(input.password, user.passwordHash))) throw httpErr(401, "Invalid credentials");
    return issue(user, reply);
  });
  app.post("/auth/refresh", async (req, reply) => {
    const token = (req as any).cookies?.refresh_token ?? (req.body as any)?.refreshToken;
    if (!token) throw httpErr(401, "Missing refresh token");
    const hash = hashToken(token, ctx.env.JWT_SECRET);
    const [row] = await db.select().from(refreshTokens).where(eq(refreshTokens.tokenHash, hash));
    if (!row || row.revokedAt || new Date(row.expiresAt) < new Date()) throw httpErr(401, "Invalid refresh token");
    await db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.id, row.id));
    const [user] = await db.select().from(users).where(eq(users.id, row.userId)); if (!user) throw httpErr(401, "User gone");
    return issue(user, reply);
  });
  app.post("/auth/logout", async (req, reply) => {
    const token = (req as any).cookies?.refresh_token; if (token) { const hash = hashToken(token, ctx.env.JWT_SECRET); await db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.tokenHash, hash)).catch(() => {}); }
    (reply as any).clearCookie("refresh_token"); return { ok: true };
  });
  app.get("/auth/me", { preHandler: [requireUser(ctx)] }, async (req) => {
    const [u] = await db.select().from(users).where(eq(users.id, req.authUser!.id));
    if (!u) throw httpErr(404, "User not found");
    return { id: u.id, email: u.email, name: u.name, role: u.role, createdAt: u.createdAt };
  });
  app.post("/auth/forgot", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req) => {
    const email = String((req.body as any)?.email ?? "").toLowerCase().trim();
    const [user] = email ? await db.select().from(users).where(eq(users.email, email)) : [];
    if (user) {
      const token = newToken();
      await db.insert(passwordResetTokens).values({ userId: user.id, tokenHash: hashToken(token, ctx.env.JWT_SECRET), expiresAt: new Date(Date.now() + 3600_000) });
      const origin = ctx.env.CORS_ORIGIN.split(",")[0];
      await sendEmail(ctx, { to: email, subject: "Reset your Agent Operations password", text: `Reset your password (link expires in 1 hour):\n${origin}/?token=${token}\n\nIf you didn't ask for this, ignore this email.` }).catch(() => {});
      if (ctx.env.NODE_ENV !== "production") return { ok: true, delivered: "log-only", resetToken: token };
    }
    return { ok: true };
  });
  app.post("/auth/reset", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req) => {
    const { token, password } = (req.body ?? {}) as any;
    if (!token || !password || String(password).length < 8) throw httpErr(400, "token and a password of at least 8 characters are required");
    const [row] = await db.select().from(passwordResetTokens).where(eq(passwordResetTokens.tokenHash, hashToken(String(token), ctx.env.JWT_SECRET)));
    if (!row || row.usedAt) throw httpErr(401, "Invalid reset token");
    if (new Date(row.expiresAt) < new Date()) throw httpErr(410, "Reset token expired — request a new one");
    await db.update(users).set({ passwordHash: await hashPassword(String(password)), updatedAt: new Date() }).where(eq(users.id, row.userId));
    await db.update(passwordResetTokens).set({ usedAt: new Date() }).where(eq(passwordResetTokens.id, row.id));
    await db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.userId, row.userId));
    return { ok: true };
  });
  // User administration (admin)
  app.get("/users", { preHandler: [requireUser(ctx), requireRole("admin")] }, async () => {
    const rows = await db.select({ id: users.id, email: users.email, name: users.name, role: users.role, createdAt: users.createdAt }).from(users);
    return rows;
  });
  app.patch("/users/:id", { preHandler: [requireUser(ctx), requireRole("admin")] }, async (req) => {
    const { id } = req.params as any; const body = req.body as any;
    const [u] = await db.update(users).set({ role: body.role, name: body.name, updatedAt: new Date() }).where(eq(users.id, id)).returning();
    await audit(ctx, { userId: req.authUser!.id }, "user.update", "user", id, { role: body.role });
    return { id: u.id, email: u.email, name: u.name, role: u.role };
  });
}

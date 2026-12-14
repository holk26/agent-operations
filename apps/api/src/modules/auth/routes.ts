import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { users, refreshTokens } from "@ao/database";
import { RegisterInput, LoginInput } from "@ao/contracts";
import { hashPassword, verifyPassword, signJwt, newToken, hashToken } from "../../lib/security.js";
import type { Ctx } from "../../lib/context.js";
import { audit } from "../../lib/context.js";
import { requireUser, requireRole, httpErr } from "../../lib/http.js";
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
    const role = count.length === 0 ? "admin" : "viewer";
    const [user] = await db.insert(users).values({ email: input.email, name: input.name, passwordHash: await hashPassword(input.password), role }).returning();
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

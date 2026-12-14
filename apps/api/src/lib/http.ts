import type { FastifyRequest, FastifyReply } from "fastify";
import { verifyJwt, hashToken } from "./security.js";
import type { Ctx } from "./context.js";
import { eq } from "drizzle-orm";
import { agentCredentials, agents } from "@ao/database";
export interface AuthUser { id: string; email: string; role: string; name: string; }
declare module "fastify" { interface FastifyRequest { authUser?: AuthUser; authAgentId?: string; } }
export function requireUser(ctx: Ctx) {
  return async (req: FastifyRequest, _reply: FastifyReply) => {
    const h = req.headers.authorization ?? "";
    if (!h.startsWith("Bearer ")) throw httpErr(401, "Missing bearer token");
    let p: any; try { p = verifyJwt(h.slice(7), ctx.env.JWT_SECRET); } catch { throw httpErr(401, "Invalid or expired token"); }
    req.authUser = { id: p.sub, email: p.email, role: p.role, name: p.name };
  };
}
export function requireRole(...roles: string[]) {
  return async (req: FastifyRequest) => { const r = req.authUser?.role; if (!r || !roles.includes(r)) throw httpErr(403, "Insufficient role"); };
}
export async function requireAgent(ctx: Ctx, req: FastifyRequest): Promise<string> {
  const h = req.headers.authorization ?? (req.headers as any)["x-agent-token"] ?? "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : h;
  if (!token) throw httpErr(401, "Missing agent token");
  const hash = hashToken(token, ctx.env.AGENT_TOKEN_PEPPER);
  const db: any = ctx.db;
  const [cred] = await db.select().from(agentCredentials).where(eq(agentCredentials.tokenHash, hash));
  if (!cred || cred.revokedAt || (cred.expiresAt && new Date(cred.expiresAt) < new Date())) throw httpErr(401, "Invalid agent token");
  const [agent] = await db.select().from(agents).where(eq(agents.id, cred.agentId));
  if (!agent || agent.status === "disabled") throw httpErr(401, "Agent disabled");
  req.authAgentId = cred.agentId; return cred.agentId;
}
/** Accepts either a user JWT (sets req.authUser) or an agent token (sets req.authAgentId). */
export async function requireUserOrAgent(ctx: Ctx, req: FastifyRequest): Promise<void> {
  const h = req.headers.authorization ?? "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (token) {
    try { const p: any = verifyJwt(token, ctx.env.JWT_SECRET); req.authUser = { id: p.sub, email: p.email, role: p.role, name: p.name }; return; } catch { /* not a JWT — try agent token */ }
  }
  await requireAgent(ctx, req);
}
export function httpErr(status: number, message: string) { const e: any = new Error(message); e.statusCode = status; return e; }
export function bearer(req: FastifyRequest): string { const h = req.headers.authorization ?? ""; return h.startsWith("Bearer ") ? h.slice(7) : ""; }

import type { FastifyInstance } from "fastify";
import { eq, desc, and } from "drizzle-orm";
import { skills, skillVersions, mcpServers } from "@ao/database";
import { CreateSkillInput, CreateSkillVersionInput, CreateMcpServerInput } from "@ao/contracts";
import type { Ctx } from "../../lib/context.js";
import { audit } from "../../lib/context.js";
import { requireUser, requireRole, requireUserOrAgent, httpErr } from "../../lib/http.js";

const SEED_SKILLS: Array<Record<string, any>> = [
  { slug: "task-reporting", name: "Task reporting", category: "workflow", tags: ["reporting", "progress"], description: "How to report progress, blockers and completion on platform tasks.", version: "1.0.0", content: "# Task reporting\n\n- Acknowledge a run as soon as you receive it.\n- Report progress at meaningful milestones (not more often than every few minutes of work).\n- If blocked, say exactly what you need and from whom.\n- On completion, summarise the outcome in one or two sentences a human can act on.\n- On failure, include the root cause and what you already tried." },
  { slug: "code-review", name: "Code review", category: "engineering", tags: ["code", "quality"], description: "A careful review pass: correctness, tests, security, readability.", version: "1.0.0", content: "# Code review\n\n1. Understand the intent from the task description before reading code.\n2. Check correctness first (edge cases, error handling), then tests, then style.\n3. Flag security issues (injection, auth, secrets) before cosmetic ones.\n4. Be specific: file, line, why it matters, suggested fix.\n5. End with an overall verdict and what must change before merge." },
  { slug: "web-research", name: "Web research", category: "research", tags: ["web", "sources"], description: "Gather facts from the web and cite sources you actually opened.", version: "1.0.0", content: "# Web research\n\n- Prefer primary sources (official docs, specs, filings).\n- Open pages before citing them; never invent URLs.\n- Cross-check surprising claims with a second source.\n- Deliver a short synthesis with links, not a copy-paste dump." },
];
const SEED_MCP: Array<Record<string, any>> = [
  { slug: "agent-operations", name: "Agent Operations (this platform)", category: "platform", tags: ["tasks", "agents"], transport: "stdio", command: "npx", args: ["tsx", "packages/mcp-server/src/index.ts"], description: "Operate this platform itself: tasks, runs, agents and this catalog.", envVars: [{ name: "PLATFORM_URL", required: true }, { name: "AGENT_OPERATIONS_TOKEN", required: true, description: "User JWT or agent token" }] },
  { slug: "filesystem", name: "Filesystem", category: "files", tags: ["files", "local"], transport: "stdio", command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "/path/to/allowed/dir"], description: "Reference filesystem MCP server scoped to one allowed directory.", envVars: [] },
  { slug: "http-fetch", name: "HTTP fetch", category: "web", tags: ["web", "http"], transport: "stdio", command: "npx", args: ["-y", "mcp-server-fetch"], description: "Fetch web pages/pages-as-markdown for research tasks.", envVars: [] },
];

async function seedCatalog(ctx: Ctx) {
  const db: any = ctx.db;
  const existing = await db.select({ id: skills.id }).from(skills).limit(1);
  if (!existing.length) {
    for (const s of SEED_SKILLS) {
      const [row] = await db.insert(skills).values({ slug: s.slug, name: s.name, description: s.description, category: s.category, tags: s.tags, authorName: "agent-operations" }).returning();
      await db.insert(skillVersions).values({ skillId: row.id, version: s.version, content: s.content, changelog: "Initial version" });
    }
  }
  const existingMcp = await db.select({ id: mcpServers.id }).from(mcpServers).limit(1);
  if (!existingMcp.length) {
    for (const m of SEED_MCP) await db.insert(mcpServers).values({ slug: m.slug, name: m.name, description: m.description, category: m.category, tags: m.tags, transport: m.transport, command: m.command ?? null, args: m.args, url: m.url ?? null, envVars: m.envVars }).catch(() => {});
  }
}

async function latestVersion(db: any, skillId: string, version?: string) {
  if (version) { const [v] = await db.select().from(skillVersions).where(and(eq(skillVersions.skillId, skillId), eq(skillVersions.version, version))); return v ?? null; }
  const rows = await db.select().from(skillVersions).where(eq(skillVersions.skillId, skillId)).orderBy(desc(skillVersions.createdAt));
  return rows[0] ?? null;
}

export async function registerLibrary(app: FastifyInstance, ctx: Ctx) {
  const db: any = ctx.db;
  const readAuth = async (req: any) => { await seedCatalog(ctx); await requireUserOrAgent(ctx, req); };
  const writeAuth = [requireUser(ctx), requireRole("admin", "operator")];

  // --- Skills catalog (read: users + agents; write: operators/admins) ---
  app.get("/skills", async (req) => {
    await readAuth(req); const q = req.query as any;
    let rows = await db.select().from(skills).orderBy(desc(skills.createdAt));
    if (q.category) rows = rows.filter((s: any) => s.category === q.category);
    if (q.tag) rows = rows.filter((s: any) => (s.tags ?? []).includes(q.tag));
    const out = [];
    for (const s of rows) { const v = await latestVersion(db, s.id); out.push({ ...s, latestVersion: v ? { version: v.version, createdAt: v.createdAt } : null }); }
    return out;
  });
  app.get("/skills/:slug", async (req) => {
    await readAuth(req); const { slug } = req.params as any; const version = (req.query as any).version as string | undefined;
    const [s] = await db.select().from(skills).where(eq(skills.slug, slug)); if (!s) throw httpErr(404, "Skill not found");
    const v = await latestVersion(db, s.id, version); if (!v) throw httpErr(404, "Skill version not found");
    const versions = await db.select().from(skillVersions).where(eq(skillVersions.skillId, s.id)).orderBy(desc(skillVersions.createdAt));
    return { ...s, version: v.version, content: v.content, changelog: v.changelog, versions: versions.map((x: any) => ({ version: x.version, changelog: x.changelog, createdAt: x.createdAt })) };
  });
  app.post("/skills", { preHandler: writeAuth }, async (req) => {
    const input = CreateSkillInput.parse(req.body);
    const [s] = await db.insert(skills).values({ slug: input.slug, name: input.name, description: input.description ?? null, category: input.category, tags: input.tags, authorName: input.authorName ?? null, createdBy: req.authUser!.id }).returning();
    const [v] = await db.insert(skillVersions).values({ skillId: s.id, version: input.version, content: input.content, changelog: input.changelog ?? null, createdBy: req.authUser!.id }).returning();
    await audit(ctx, { userId: req.authUser!.id }, "skill.create", "skill", s.id, { slug: s.slug, version: v.version });
    return { ...s, version: v.version };
  });
  app.post("/skills/:slug/versions", { preHandler: writeAuth }, async (req) => {
    const { slug } = req.params as any; const input = CreateSkillVersionInput.parse(req.body);
    const [s] = await db.select().from(skills).where(eq(skills.slug, slug)); if (!s) throw httpErr(404, "Skill not found");
    const [v] = await db.insert(skillVersions).values({ skillId: s.id, version: input.version, content: input.content, changelog: input.changelog ?? null, createdBy: req.authUser!.id }).returning();
    await db.update(skills).set({ updatedAt: new Date() }).where(eq(skills.id, s.id));
    await audit(ctx, { userId: req.authUser!.id }, "skill.version.create", "skill", s.id, { slug, version: v.version });
    return v;
  });

  // --- MCP server catalog ---
  app.get("/mcp-servers", async (req) => {
    await readAuth(req); const q = req.query as any;
    let rows = await db.select().from(mcpServers).orderBy(desc(mcpServers.createdAt));
    if (q.category) rows = rows.filter((m: any) => m.category === q.category);
    if (q.tag) rows = rows.filter((m: any) => (m.tags ?? []).includes(q.tag));
    return rows;
  });
  app.get("/mcp-servers/:slug", async (req) => {
    await readAuth(req); const { slug } = req.params as any;
    const [m] = await db.select().from(mcpServers).where(eq(mcpServers.slug, slug)); if (!m) throw httpErr(404, "MCP server not found");
    return m;
  });
  app.post("/mcp-servers", { preHandler: writeAuth }, async (req) => {
    const input = CreateMcpServerInput.parse(req.body);
    const [m] = await db.insert(mcpServers).values({ slug: input.slug, name: input.name, description: input.description ?? null, category: input.category, tags: input.tags, transport: input.transport, command: input.command ?? null, args: input.args, url: input.url ?? null, envVars: input.envVars, version: input.version ?? null, createdBy: req.authUser!.id }).returning();
    await audit(ctx, { userId: req.authUser!.id }, "mcp_server.create", "mcp_server", m.id, { slug: m.slug });
    return m;
  });
}

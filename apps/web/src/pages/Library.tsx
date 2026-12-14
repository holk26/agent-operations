import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Avatar, Badge, Button, Card, EmptyState, Progress, Skeleton, shortId, statusTone, timeAgo } from "@ao/ui";
import { api, post, patch, del, useAuth } from "../lib/store";
import { Icon } from "../components/icons";
import { Loading, QueryError, Stat, eventDot } from "./shared";
const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function Library() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"skills" | "mcp">("skills");
  const [selSkill, setSelSkill] = useState(""); const [selVersion, setSelVersion] = useState(""); const [showSkill, setShowSkill] = useState(false); const [showMcp, setShowMcp] = useState(false);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") { setShowSkill(false); setShowMcp(false); } }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);
  const [selMcp, setSelMcp] = useState(""); const [copied, setCopied] = useState("");
  const [msg, setMsg] = useState("");
  const skillsQ = useQuery({ queryKey: ["skills"], queryFn: () => api("/skills") });
  const mcpsQ = useQuery({ queryKey: ["mcp-servers"], queryFn: () => api("/mcp-servers") });
  const skillQ = useQuery({ queryKey: ["skill", selSkill, selVersion], queryFn: () => api(`/skills/${selSkill}${selVersion ? `?version=${selVersion}` : ""}`), enabled: !!selSkill });
  const [sf, setSf] = useState({ name: "", slug: "", description: "", category: "general", tags: "", content: "", version: "1.0.0" });
  const [sv, setSv] = useState({ version: "", content: "", changelog: "" });
  const [mf, setMf] = useState({ name: "", slug: "", description: "", transport: "stdio", command: "", url: "", tags: "" });
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setCopied("ok"); setTimeout(() => setCopied(""), 1500); } catch {} };
  const createSkill = useMutation({ mutationFn: () => post("/skills", { slug: sf.slug || slugify(sf.name), name: sf.name, description: sf.description, category: sf.category, tags: sf.tags.split(",").map((t) => t.trim()).filter(Boolean), version: sf.version, content: sf.content }), onSuccess: (r: any) => { setShowSkill(false); setMsg(`Skill “${r.slug}” saved ✓ Agents can now fetch it with get_skill / GET /skills/${r.slug}.`); setSf({ name: "", slug: "", description: "", category: "general", tags: "", content: "", version: "1.0.0" }); qc.invalidateQueries({ queryKey: ["skills"] }); }, onError: (e) => setMsg((e as Error).message) });
  const addVersion = useMutation({ mutationFn: () => post(`/skills/${selSkill}/versions`, sv), onSuccess: () => { setMsg(`Version ${sv.version} published ✓`); setSv({ version: "", content: "", changelog: "" }); skillQ.refetch(); qc.invalidateQueries({ queryKey: ["skills"] }); }, onError: (e) => setMsg((e as Error).message) });
  const createMcp = useMutation({ mutationFn: () => post("/mcp-servers", { slug: mf.slug || slugify(mf.name), name: mf.name, description: mf.description, transport: mf.transport, command: mf.transport === "stdio" ? mf.command : undefined, url: mf.transport === "http" ? mf.url : undefined, tags: mf.tags.split(",").map((t) => t.trim()).filter(Boolean) }), onSuccess: (r: any) => { setShowMcp(false); setMsg(`MCP server “${r.slug}” saved ✓`); setMf({ name: "", slug: "", description: "", transport: "stdio", command: "", url: "", tags: "" }); qc.invalidateQueries({ queryKey: ["mcp-servers"] }); }, onError: (e) => setMsg((e as Error).message) });
  const mcpSnippet = (m: any) => JSON.stringify({ mcpServers: { [m.slug]: m.transport === "http" ? { url: m.url } : { command: m.command, args: m.args ?? [], env: Object.fromEntries((m.envVars ?? []).map((e: any) => [e.name, `<${e.name}>`])) } } }, null, 2);
  const inp = "mt-1.5";
  return <div className="space-y-4">
    <p className="max-w-3xl text-sm leading-relaxed text-zinc-400">One central place for everything your agents can reuse: <strong className="text-zinc-200">skills</strong> (instruction bundles they can fetch and follow) and <strong className="text-zinc-200">MCP servers</strong> (tools they can connect to). Agents discover them with the <span className="font-mono text-xs">list_skills</span> / <span className="font-mono text-xs">list_mcp_servers</span> tools or <span className="font-mono text-xs">GET /skills</span> — no more guessing what each agent has.</p>
    <div className="flex rounded-xl border border-white/10 bg-zinc-900/80 p-1 sm:w-fit" role="tablist" aria-label="Library type">
      {(["skills", "mcp"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-lg px-4 py-1.5 text-sm ${tab === t ? "bg-white/10 font-semibold text-white" : "text-zinc-400 hover:text-zinc-200"}`}>{t === "skills" ? "Skills" : "MCP servers"}</button>)}
    </div>
    {msg && <p role="status" className="break-all rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">{msg} {copied && "· copied"}</p>}

    {tab === "skills" && <div className="space-y-4">
      <div className="flex justify-end"><Button onClick={() => setShowSkill(true)}><Icon name="plus" className="h-4 w-4" />New skill</Button></div>
      {showSkill && <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="New skill">
        <div className="fade-in absolute inset-0 bg-black/60" onClick={() => setShowSkill(false)} />
        <section className="drawer-in relative max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl border border-white/10 bg-zinc-950 p-5 shadow-2xl sm:max-w-2xl sm:rounded-3xl">
        <header className="mb-4 flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold">New skill</h2><p className="mt-0.5 text-sm text-zinc-500">Instructions your agents can fetch & follow.</p></div>
        <button onClick={() => setShowSkill(false)} className="rounded-lg p-2 text-zinc-400 hover:bg-white/[0.06] hover:text-white" aria-label="Close new skill dialog"><Icon name="x" className="h-5 w-5" /></button></header>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); createSkill.mutate(); }}>
          <label>Name<input className={inp} required placeholder="Code review" value={sf.name} onChange={(e) => setSf({ ...sf, name: e.target.value, slug: slugify(e.target.value) })} aria-label="Skill name" /></label>
          <label>Identifier (slug)<input className={inp} required placeholder="code-review" value={sf.slug} onChange={(e) => setSf({ ...sf, slug: e.target.value })} aria-label="Skill slug" /></label>
          <label>What it does<textarea className={inp} rows={2} value={sf.description} onChange={(e) => setSf({ ...sf, description: e.target.value })} aria-label="Skill description" /></label>
          <div className="grid grid-cols-2 gap-3">
            <label>Category<input className={inp} value={sf.category} onChange={(e) => setSf({ ...sf, category: e.target.value })} aria-label="Skill category" /></label>
            <label>Version<input className={inp} value={sf.version} onChange={(e) => setSf({ ...sf, version: e.target.value })} aria-label="Skill version" /></label>
          </div>
          <label className="sm:col-span-2">Content (markdown the agent will follow)<textarea className={`${inp} font-mono text-xs`} rows={6} required value={sf.content} onChange={(e) => setSf({ ...sf, content: e.target.value })} aria-label="Skill content" placeholder={"# Skill title\n\nStep 1…"} /></label>
          <label className="sm:col-span-2">Tags (comma separated)<input className={inp} placeholder="code, quality" value={sf.tags} onChange={(e) => setSf({ ...sf, tags: e.target.value })} aria-label="Skill tags" /></label>
          <Button type="submit" disabled={createSkill.isPending} className="w-full sm:w-fit"><Icon name="plus" className="h-4 w-4" />Publish skill</Button>
        </form></section></div>}
      {skillsQ.isLoading ? <Loading rows={2} /> : skillsQ.error ? <QueryError error={skillsQ.error} /> : !(skillsQ.data ?? []).length ? <EmptyState title="No skills yet" hint="Publish your first skill above — agents will find it here automatically." /> :
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{(skillsQ.data ?? []).map((s: any) => <button key={s.id} onClick={() => { setSelSkill(s.slug); setSelVersion(""); }} className="rounded-2xl border border-white/[0.07] bg-zinc-900/70 p-4 text-left transition hover:border-emerald-400/40" aria-label={`Open skill ${s.name}`}>
        <div className="flex items-center gap-2"><span className="rounded-lg bg-emerald-500/15 p-2 text-emerald-300"><Icon name="layers" className="h-4 w-4" /></span><span className="min-w-0 flex-1 truncate font-semibold">{s.name}</span>{s.latestVersion && <Badge tone="green">v{s.latestVersion.version}</Badge>}</div>
        <p className="mt-2 line-clamp-2 text-sm text-zinc-400">{s.description ?? "No description."}</p>
        <div className="mt-2 flex flex-wrap gap-1"><Badge>{s.category}</Badge>{(s.tags ?? []).map((t: string) => <Badge key={t} tone="blue">{t}</Badge>)}<span className="ml-auto font-mono text-[11px] text-zinc-600">{s.slug}</span></div>
      </button>)}</div>}
      {selSkill && <Card title={skillQ.data ? `${skillQ.data.name} · v${skillQ.data.version}` : "Skill"} action={<Button size="sm" variant="ghost" onClick={() => setSelSkill("")}>Close</Button>}>
        {skillQ.isLoading ? <Skeleton className="h-32" /> : skillQ.error ? <QueryError error={skillQ.error} /> : skillQ.data && <>
          <p className="text-sm text-zinc-400">{skillQ.data.description}</p>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">{(skillQ.data.versions ?? []).map((v: any) => <button key={v.version} onClick={() => setSelVersion(v.version === skillQ.data.version ? "" : v.version)} className={`rounded-full px-2.5 py-1 text-xs ${v.version === skillQ.data.version ? "bg-emerald-500/20 font-semibold text-emerald-300" : "bg-white/[0.06] text-zinc-400 hover:text-zinc-200"}`}>v{v.version}</button>)}
          <Button size="sm" variant="outline" className="ml-auto" onClick={() => copy(skillQ.data.content)}>Copy content{copied ? " ✓" : ""}</Button></div>
          <pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap rounded-xl border border-white/[0.08] bg-black/40 p-4 font-mono text-xs leading-relaxed text-zinc-200">{skillQ.data.content}</pre>
          <form className="mt-4 grid gap-3 border-t border-white/[0.07] pt-4 sm:grid-cols-[10rem_1fr]" onSubmit={(e) => { e.preventDefault(); if (sv.version && sv.content) addVersion.mutate(); }}>
            <label>New version<input className={inp} required placeholder="1.1.0" value={sv.version} onChange={(e) => setSv({ ...sv, version: e.target.value })} aria-label="New version" /></label>
            <label>Changelog<input className={inp} value={sv.changelog} onChange={(e) => setSv({ ...sv, changelog: e.target.value })} aria-label="Changelog" /></label>
            <label className="sm:col-span-2">New content<textarea className={`${inp} font-mono text-xs`} rows={4} required value={sv.content} onChange={(e) => setSv({ ...sv, content: e.target.value })} aria-label="New skill content" /></label>
            <Button type="submit" size="sm" disabled={addVersion.isPending} className="sm:w-fit">Publish new version</Button>
          </form></>}
      </Card>}
    </div>}

    {tab === "mcp" && <div className="space-y-4">
      <div className="flex justify-end"><Button onClick={() => setShowMcp(true)}><Icon name="plus" className="h-4 w-4" />New MCP server</Button></div>
      {showMcp && <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Register an MCP server">
        <div className="fade-in absolute inset-0 bg-black/60" onClick={() => setShowMcp(false)} />
        <section className="drawer-in relative max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl border border-white/10 bg-zinc-950 p-5 shadow-2xl sm:max-w-2xl sm:rounded-3xl">
        <header className="mb-4 flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold">Register an MCP server</h2><p className="mt-0.5 text-sm text-zinc-500">Connection template your agents can copy.</p></div>
        <button onClick={() => setShowMcp(false)} className="rounded-lg p-2 text-zinc-400 hover:bg-white/[0.06] hover:text-white" aria-label="Close register MCP server dialog"><Icon name="x" className="h-5 w-5" /></button></header>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); createMcp.mutate(); }}>
          <label>Name<input className={inp} required placeholder="GitHub" value={mf.name} onChange={(e) => setMf({ ...mf, name: e.target.value, slug: slugify(e.target.value) })} aria-label="MCP server name" /></label>
          <label>Identifier (slug)<input className={inp} required placeholder="github" value={mf.slug} onChange={(e) => setMf({ ...mf, slug: e.target.value })} aria-label="MCP server slug" /></label>
          <label>How agents reach it<select className={inp} value={mf.transport} onChange={(e) => setMf({ ...mf, transport: e.target.value })} aria-label="MCP transport"><option value="stdio">On this machine (stdio command)</option><option value="http">Remote URL (http)</option></select></label>
          {mf.transport === "stdio"
            ? <label>Command<input className={`${inp} font-mono text-xs`} placeholder="npx -y @modelcontextprotocol/server-github" value={mf.command} onChange={(e) => setMf({ ...mf, command: e.target.value })} aria-label="MCP command" /></label>
            : <label>URL<input className={`${inp} font-mono text-xs`} placeholder="https://mcp.example.com/mcp" value={mf.url} onChange={(e) => setMf({ ...mf, url: e.target.value })} aria-label="MCP URL" /></label>}
          <label>What it does<textarea className={inp} rows={2} value={mf.description} onChange={(e) => setMf({ ...mf, description: e.target.value })} aria-label="MCP server description" /></label>
          <label>Tags (comma separated)<input className={inp} placeholder="code, repos" value={mf.tags} onChange={(e) => setMf({ ...mf, tags: e.target.value })} aria-label="MCP server tags" /></label>
          <Button type="submit" disabled={createMcp.isPending} className="w-full sm:w-fit"><Icon name="plus" className="h-4 w-4" />Add to catalog</Button>
        </form></section></div>}
      {mcpsQ.isLoading ? <Loading rows={2} /> : mcpsQ.error ? <QueryError error={mcpsQ.error} /> : !(mcpsQ.data ?? []).length ? <EmptyState title="No MCP servers yet" hint="Register one above and every agent will find it in the catalog." /> :
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{(mcpsQ.data ?? []).map((m: any) => <div key={m.id} className="rounded-2xl border border-white/[0.07] bg-zinc-900/70 p-4">
        <div className="flex items-center gap-2"><span className="rounded-lg bg-violet-500/15 p-2 text-violet-300"><Icon name="cpu" className="h-4 w-4" /></span><span className="min-w-0 flex-1 truncate font-semibold">{m.name}</span><Badge tone="violet">{m.transport}</Badge></div>
        <p className="mt-2 line-clamp-2 text-sm text-zinc-400">{m.description ?? "No description."}</p>
        <p className="mt-2 truncate font-mono text-[11px] text-zinc-500" title={m.transport === "http" ? m.url : `${m.command} ${(m.args ?? []).join(" ")}`}>{m.transport === "http" ? m.url : `${m.command} ${(m.args ?? []).join(" ")}`}</p>
        <div className="mt-2 flex flex-wrap gap-1">{(m.tags ?? []).map((t: string) => <Badge key={t} tone="blue">{t}</Badge>)}{(m.envVars ?? []).map((e: any) => <Badge key={e.name} tone={e.required ? "amber" : "zinc"}>{e.name}{e.required ? " *" : ""}</Badge>)}</div>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => setSelMcp(selMcp === m.slug ? "" : m.slug)}>{selMcp === m.slug ? "Hide config" : "Config for my client"}</Button>
        {selMcp === m.slug && <div className="mt-3">
          <pre className="overflow-x-auto rounded-xl border border-white/[0.08] bg-black/40 p-3 font-mono text-[11px] leading-relaxed text-zinc-200">{mcpSnippet(m)}</pre>
          <Button size="sm" variant="ghost" className="mt-1.5" onClick={() => copy(mcpSnippet(m))}>Copy config{copied ? " ✓" : ""}</Button>
        </div>}
      </div>)}</div>}
    </div>}
  </div>;
}


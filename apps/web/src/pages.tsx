import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Avatar, Badge, Button, Card, EmptyState, Progress, Skeleton, shortId, statusTone, timeAgo } from "@ao/ui";
import { api, post, patch, del, useAuth } from "./lib/store";
import { Icon } from "./components/icons";

function Loading({ rows = 3 }: { rows?: number }) { return <div className="space-y-3">{Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>; }
function QueryError({ error }: { error: unknown }) { return <p role="alert" className="rounded-xl border border-red-400/25 bg-red-500/10 px-4 py-3 text-sm text-red-300">{(error as Error).message}</p>; }
function Stat({ label, value, icon, accent }: { label: string; value: number | string; icon: string; accent?: string }) {
  return <Card className="!p-4"><div className="flex items-start justify-between"><div><div className="tnum text-[26px] font-bold leading-none">{value}</div><div className="mt-1.5 text-xs text-zinc-500">{label}</div></div>
    <span className={`rounded-lg p-2 ${accent ?? "bg-white/[0.06] text-zinc-300"}`}><Icon name={icon as never} className="h-4 w-4" /></span></div></Card>;
}
const eventDot = (t: string) => t.startsWith("agent.") ? "bg-sky-400" : t.startsWith("approval") ? "bg-violet-400" : t.includes("failed") ? "bg-red-400" : t.includes("completed") ? "bg-emerald-400" : "bg-zinc-500";

export function Overview() {
  const o = useQuery({ queryKey: ["overview"], queryFn: () => api("/overview"), refetchInterval: 5000 });
  const ev = useQuery({ queryKey: ["events"], queryFn: () => api("/events?limit=30"), refetchInterval: 5000 });
  const projs = useQuery({ queryKey: ["projects"], queryFn: () => api("/projects") });
  if (o.isLoading) return <Loading rows={4} />; if (o.error) return <QueryError error={o.error} />;
  const d = o.data; const totalTasks = Object.values(d.byTaskStatus ?? {}).reduce((a: number, b: any) => a + Number(b), 0);
  const steps = [
    { label: "Create your first project", hint: "A project is a workspace for a team of people and agents.", done: (projs.data?.length ?? 0) > 0, to: "/projects" },
    { label: "Register an agent", hint: "An agent is a program on any computer that connects outward — no ports to open on that machine.", done: d.totalAgents > 0, to: "/agents" },
    { label: "Create and assign a task", hint: "Write what needs doing, assign it, and watch it happen live.", done: totalTasks > 0, to: "/tasks" },
  ];
  return <div className="space-y-4">
    {steps.some((s) => !s.done) && <Card title="Get started — 3 steps, about 2 minutes">
      <ol className="space-y-3">{steps.map((s, i) => <li key={s.to} className="flex items-start gap-3">
        <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${s.done ? "bg-emerald-500 text-emerald-950" : "bg-white/[0.08] text-zinc-300"}`}>{s.done ? "✓" : i + 1}</span>
        <span className="min-w-0 flex-1"><Link to={s.to as never} className={`font-medium hover:text-emerald-300 ${s.done ? "text-zinc-500 line-through" : "text-zinc-100"}`}>{s.label}</Link>
        <span className="block text-sm text-zinc-500">{s.hint}</span></span></li>)}</ol>
    </Card>}
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
      <Stat label="Total agents" value={d.totalAgents} icon="cpu" />
      <Stat label="Online" value={d.onlineAgents} icon="check" accent="bg-emerald-500/15 text-emerald-300" />
      <Stat label="Working" value={d.workingAgents} icon="zap" accent="bg-amber-500/15 text-amber-300" />
      <Stat label="Idle" value={d.idleAgents} icon="clock" />
      <Stat label="Offline" value={d.offlineAgents} icon="x" accent="bg-red-500/15 text-red-300" />
      <Stat label="Active tasks" value={d.activeTasks} icon="kanban" accent="bg-sky-500/15 text-sky-300" />
      <Stat label="Failed runs" value={d.failedRuns} icon="alert" accent="bg-red-500/15 text-red-300" />
    </div>
    <div className="grid gap-4 xl:grid-cols-5">
      <Card title="Tasks by status" className="xl:col-span-2"><div className="space-y-2.5">
        {Object.entries(d.byTaskStatus ?? {}).map(([s, n]: any) => <div key={s} className="flex items-center gap-3 text-sm">
          <span className="w-24 shrink-0 capitalize text-zinc-400">{s.replace("_", " ")}</span>
          <Progress value={(Number(n) / Math.max(1, totalTasks)) * 100} tone={s === "completed" ? "bg-emerald-400" : s === "blocked" ? "bg-red-400" : s === "in_progress" ? "bg-amber-400" : "bg-zinc-500"} />
          <span className="tnum w-8 text-right text-zinc-300">{n}</span></div>)}
        {!(d.activeTasks || d.failedRuns) && <p className="text-sm text-zinc-500">No tasks yet — create one in Tasks.</p>}
      </div></Card>
      <Card title="Recent activity" className="xl:col-span-3">
        {ev.isLoading ? <Skeleton className="h-40" /> : !(ev.data ?? []).length ? <EmptyState title="No activity yet" hint="Events from agents and tasks will stream here in real time." /> :
        <ul className="space-y-1">{(ev.data ?? []).slice().reverse().slice(0, 12).map((e: any) => <li key={e.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-white/[0.03]">
          <span className={`h-2 w-2 shrink-0 rounded-full ${eventDot(e.type)}`} />
          <Badge>{e.type}</Badge>
          <span className="min-w-0 flex-1 truncate text-zinc-400">{e.payload?.message ?? e.payload?.title ?? e.payload?.resultSummary ?? ""}</span>
          <span className="shrink-0 text-xs text-zinc-600">{timeAgo(e.occurredAt)}</span></li>)}</ul>}
      </Card>
    </div>
  </div>;
}

export function Agents() {
  const qc = useQueryClient(); const q = useQuery({ queryKey: ["agents"], queryFn: () => api("/agents"), refetchInterval: 5000 });
  const [form, setForm] = useState({ name: "", runtimeType: "generic", capabilities: "code" }); const [token, setToken] = useState(""); const [showReg, setShowReg] = useState(false);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") setShowReg(false); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);
  const create = useMutation({ mutationFn: () => post("/agents", { name: form.name, runtimeType: form.runtimeType, capabilities: form.capabilities.split(",").map((s) => s.trim()).filter(Boolean) }), onSuccess: (r: any) => { setToken(r.token); setShowReg(false); setForm({ ...form, name: "" }); qc.invalidateQueries({ queryKey: ["agents"] }); } });
  const rotate = useMutation({ mutationFn: (id: string) => post(`/agents/${id}/credentials/rotate`), onSuccess: (r: any) => setToken(r.token) });
  const { user } = useAuth(); const isAdmin = user?.role === "admin";
  const doDisable = useMutation({ mutationFn: (id: string) => del(`/agents/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ["agents"] }) });
  const doEnable = useMutation({ mutationFn: (id: string) => post(`/agents/${id}/enable`, {}), onSuccess: () => qc.invalidateQueries({ queryKey: ["agents"] }) });
  return <div className="space-y-4">
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0 flex-1"><h2 className="text-base font-semibold">Your agents</h2><p className="text-sm text-zinc-500">{(q.data ?? []).length} registered · programs on other computers that do your tasks</p></div>
      <Button onClick={() => setShowReg(true)} className="shrink-0"><Icon name="plus" className="h-4 w-4" />Register agent</Button>
    </div>
    {token && <div className="flex flex-col gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3 sm:flex-row sm:items-center"><p className="min-w-0 flex-1 break-all font-mono text-xs text-emerald-200">Agent token (shown once): {token}</p>
      <Button size="sm" variant="outline" onClick={() => navigator.clipboard?.writeText(token)}>Copy</Button></div>}
    <details className="rounded-2xl border border-white/[0.07] bg-zinc-900/70 p-4 text-sm text-zinc-400">
      <summary className="cursor-pointer font-medium text-zinc-300">How does an agent connect? (No ports to open)</summary>
      <p className="mt-2 leading-relaxed">An <strong className="text-zinc-200">agent</strong> is a small program that runs on another computer (your PC, a VPS, a home server…). It connects <em>outward</em> to this platform over the internet, so you don't need to open any ports on that machine. Register it above, copy its token, and on that machine run:</p>
      <pre className="mt-2 overflow-x-auto rounded-xl border border-white/[0.08] bg-black/40 p-3 font-mono text-[11px] leading-relaxed text-zinc-200">{`AGENT_TOKEN=<paste-token-from-above> CONTROL_PLANE_URL=${typeof window !== "undefined" ? window.location.origin.replace(":5173", ":3000") : "http://localhost:3000"} pnpm --filter @ao/example-agent start`}</pre>
      <p className="mt-2">Then it appears here as <strong className="text-zinc-200">online</strong>, and you can assign tasks to it. Prefer MCP? See Settings → “Connect via MCP”.</p>
    </details>
    {showReg && <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Register agent">
      <div className="fade-in absolute inset-0 bg-black/60" onClick={() => setShowReg(false)} />
      <section className="drawer-in relative max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl border border-white/10 bg-zinc-950 p-5 shadow-2xl sm:max-w-lg sm:rounded-3xl">
        <header className="mb-4 flex items-start justify-between gap-3">
          <div><h2 className="text-lg font-bold">Register agent</h2><p className="mt-0.5 text-sm text-zinc-500">You'll get a token to paste on that machine. It's shown only once.</p></div>
          <button onClick={() => setShowReg(false)} className="rounded-lg p-2 text-zinc-400 hover:bg-white/[0.06] hover:text-white" aria-label="Close register agent dialog"><Icon name="x" className="h-5 w-5" /></button>
        </header>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <label>Name<input className="mt-1.5" required autoFocus placeholder="worker-1" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-label="Agent name" /></label>
          <div className="grid grid-cols-2 gap-3">
            <label>Runtime<select className="mt-1.5" value={form.runtimeType} onChange={(e) => setForm({ ...form, runtimeType: e.target.value })} aria-label="Runtime"><option>generic</option><option>hermes</option><option>claude-code</option><option>custom</option></select></label>
            <label>Capabilities<input className="mt-1.5" placeholder="code, tools" value={form.capabilities} onChange={(e) => setForm({ ...form, capabilities: e.target.value })} aria-label="Capabilities" /></label>
          </div>
          {create.error && <p role="alert" className="rounded-lg border border-red-400/25 bg-red-500/10 px-3 py-2 text-sm text-red-300">{(create.error as Error).message}</p>}
          <div className="flex gap-2 pt-1">
            <Button type="button" variant="ghost" className="flex-1 sm:flex-none" onClick={() => setShowReg(false)}>Cancel</Button>
            <Button type="submit" disabled={create.isPending} className="flex-1 sm:flex-none"><Icon name="plus" className="h-4 w-4" />Register</Button>
          </div>
        </form>
      </section>
    </div>}
    {q.isLoading ? <Loading /> : q.error ? <QueryError error={q.error} /> : !(q.data ?? []).length ? <EmptyState title="No agents registered" hint="Register an agent above, then run the SDK on its machine: CONTROL_PLANE_URL=… AGENT_TOKEN=… pnpm --filter @ao/example-agent start" /> :
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{(q.data ?? []).map((a: any) => <Card key={a.id} className="!p-0 overflow-hidden">
      <div className="flex items-center gap-3 p-4 pb-3"><span className="relative"><Avatar name={a.name} /><span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-zinc-900 ${a.status === "online" || a.status === "working" ? "bg-emerald-400" : a.status === "idle" ? "bg-amber-400" : "bg-red-400"}`} /></span>
        <div className="min-w-0 flex-1"><p className="truncate font-semibold">{a.name}</p><p className="truncate text-xs text-zinc-500">{a.host ?? a.environment ?? "—"}{a.version ? ` · v${a.version}` : ""}</p></div>
        <Badge tone={statusTone(a.status)} dot>{a.status}</Badge></div>
      <div className="space-y-2.5 px-4 pb-4 text-sm">
        <div className="flex items-center justify-between text-xs text-zinc-500"><span>Runtime</span><span className="font-mono text-zinc-300">{a.runtimeType}</span></div>
        <div className="flex items-center justify-between text-xs text-zinc-500"><span>Last heartbeat</span><span className="text-zinc-300">{timeAgo(a.lastHeartbeatAt)}</span></div>
        <div className="flex flex-wrap gap-1">{(a.capabilities ?? []).length ? a.capabilities.map((c: string) => <Badge key={c} tone="blue">{c}</Badge>) : <span className="text-xs text-zinc-600">No declared capabilities</span>}</div>
        {a.currentRun ? <div><div className="mb-1 flex justify-between text-xs"><span className="text-zinc-400">Current run · {a.currentRun.status}</span><span className="tnum text-zinc-300">{a.currentRun.progress}%</span></div><Progress value={a.currentRun.progress} /></div>
          : <p className="text-xs text-zinc-600">Idle — no active run</p>}
        <div className="flex flex-wrap gap-2 pt-1"><Button size="sm" variant="outline" onClick={() => rotate.mutate(a.id)}>Rotate credential</Button>
        {isAdmin && (a.status !== "disabled"
          ? <Button size="sm" variant="danger" disabled={doDisable.isPending} onClick={() => { if (window.confirm(`Disable agent "${a.name}"? Its token stops working immediately. Execution history is kept.`)) doDisable.mutate(a.id); }} aria-label={`Disable agent ${a.name}`}>Disable</Button>
          : <Button size="sm" variant="outline" disabled={doEnable.isPending} onClick={() => doEnable.mutate(a.id)} aria-label={`Enable agent ${a.name}`}>Enable</Button>)}
        </div>
        {(doDisable.error || doEnable.error) && <p className="text-xs text-red-300">{((doDisable.error ?? doEnable.error) as Error).message}</p>}
      </div></Card>)}</div>}
  </div>;
}

const STATUSES = ["inbox", "backlog", "todo", "in_progress", "blocked", "in_review", "completed", "cancelled"] as const;
const STATUS_DOT: Record<string, string> = { inbox: "bg-zinc-400", backlog: "bg-zinc-500", todo: "bg-sky-400", in_progress: "bg-amber-400", blocked: "bg-red-400", in_review: "bg-violet-400", completed: "bg-emerald-400", cancelled: "bg-zinc-600" };

export function Tasks() {
  const qc = useQueryClient(); const [view, setView] = useState<"kanban" | "list">("kanban"); const [selected, setSelected] = useState("");
  const [dragId, setDragId] = useState(""); const [overCol, setOverCol] = useState("");
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api("/projects") });
  const agents = useQuery({ queryKey: ["agents"], queryFn: () => api("/agents") });
  const [mineOnly, setMineOnly] = useState(false);
  const tasks = useQuery({ queryKey: ["tasks", mineOnly], queryFn: () => api(`/tasks${mineOnly ? "?mine=true" : ""}`), refetchInterval: 5000 });
  const [form, setForm] = useState({ title: "", description: "", priority: "medium", projectId: "", approvalRequired: false });
  const [showNew, setShowNew] = useState(false);
  useEffect(() => { if (!form.projectId && projects.data?.[0]) setForm((f) => ({ ...f, projectId: projects.data[0].id })); }, [projects.data]);
  const create = useMutation({ mutationFn: () => post("/tasks", { projectId: form.projectId, title: form.title, description: form.description.trim() || undefined, priority: form.priority, approvalRequired: form.approvalRequired }), onSuccess: () => { setForm({ title: "", description: "", priority: "medium", projectId: form.projectId, approvalRequired: false }); setShowNew(false); qc.invalidateQueries({ queryKey: ["tasks"] }); } });
  const move = useMutation({ mutationFn: ({ id, status }: any) => patch(`/tasks/${id}`, { status }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["tasks"] }); qc.invalidateQueries({ queryKey: ["task", selected] }); } });
  const detail = useQuery({ queryKey: ["task", selected], queryFn: () => api(`/tasks/${selected}`), enabled: !!selected });
  const [comment, setComment] = useState(""); const [agentId, setAgentId] = useState("");
  const assign = useMutation({ mutationFn: () => post(`/tasks/${selected}/assign`, { agentId }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["tasks"] }); qc.invalidateQueries({ queryKey: ["task", selected] }); } });
  const commentsQ = useQuery({ queryKey: ["task-comments", selected], queryFn: () => api(`/tasks/${selected}/comments`), enabled: !!selected });
  const addComment = useMutation({ mutationFn: () => post(`/tasks/${selected}/comments`, { body: comment }), onSuccess: () => { setComment(""); qc.invalidateQueries({ queryKey: ["task-comments", selected] }); } });
  const all = tasks.data ?? [];
  const close = () => { setSelected(""); setAgentId(""); };
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") { close(); setShowNew(false); } }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);
  const canMove = (from: string, to: string) => from !== to;
  const taskCard = (t: any) => <article key={t.id} draggable onDragStart={(e) => { setDragId(t.id); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => { setDragId(""); setOverCol(""); }}
    onClick={() => setSelected(t.id)} className={`w-full cursor-grab rounded-xl border border-white/[0.08] bg-zinc-900 p-3 text-left shadow-sm transition hover:border-emerald-400/40 active:cursor-grabbing ${dragId === t.id ? "opacity-40" : ""}`} role="button" tabIndex={0} aria-label={`Open task ${t.title}`} onKeyDown={(e) => { if (e.key === "Enter") setSelected(t.id); }}>
    <p className="text-sm font-medium leading-snug">{t.title}</p>
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      <Badge tone={t.priority === "urgent" || t.priority === "high" ? "red" : t.priority === "low" ? "zinc" : "amber"}>{t.priority}</Badge>
      {t.assigneeAgentId && <Badge tone="blue">agent</Badge>}{t.assigneeUserId && <Badge tone="violet">mine</Badge>}{t.approvalRequired && <Badge tone="amber">approval</Badge>}
      {t.dueAt && <span className="ml-auto text-[11px] text-zinc-500">due {new Date(t.dueAt).toLocaleDateString()}</span>}
    </div></article>;

  return <div className="space-y-4">
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 flex-1 text-sm text-zinc-500"><span className="tnum font-semibold text-zinc-200">{all.length}</span> tasks{mineOnly ? " assigned to you" : ""} · drag cards between columns</p>
        <Button onClick={() => setShowNew(true)} className="shrink-0"><Icon name="plus" className="h-4 w-4" />New task</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={mineOnly ? "primary" : "ghost"} onClick={() => setMineOnly(!mineOnly)} aria-pressed={mineOnly}>My tasks</Button>
        <div className="flex rounded-xl border border-white/10 bg-zinc-900/80 p-1" role="tablist" aria-label="Task view">
          {(["kanban", "list"] as const).map((v) => <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`rounded-lg px-3 py-1.5 text-sm capitalize ${view === v ? "bg-white/10 font-semibold text-white" : "text-zinc-400 hover:text-zinc-200"}`}>{v}</button>)}
        </div>
      </div>
    </div>

    {showNew && <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="New task">
      <div className="fade-in absolute inset-0 bg-black/60" onClick={() => setShowNew(false)} />
      <section className="drawer-in relative max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl border border-white/10 bg-zinc-950 p-5 shadow-2xl sm:max-w-lg sm:rounded-3xl">
        <header className="mb-4 flex items-start justify-between gap-3">
          <div><h2 className="text-lg font-bold">New task</h2><p className="mt-0.5 text-sm text-zinc-500">What needs doing — and who should do it?</p></div>
          <button onClick={() => setShowNew(false)} className="rounded-lg p-2 text-zinc-400 hover:bg-white/[0.06] hover:text-white" aria-label="Close new task dialog"><Icon name="x" className="h-5 w-5" /></button>
        </header>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <label>Title<input className="mt-1.5" required autoFocus placeholder="What needs doing?" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} aria-label="Task title" /></label>
          <label>Details (optional)<textarea className="mt-1.5" rows={3} placeholder="Anything the person or agent should know first…" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} aria-label="Task description" /></label>
          <div className="grid grid-cols-2 gap-3">
            <label>Project<select className="mt-1.5" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })} aria-label="Project">{(projects.data ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label>Priority<select className="mt-1.5" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} aria-label="Priority"><option>low</option><option>medium</option><option>high</option><option>urgent</option></select></label>
          </div>
          <label className="!flex items-center gap-2.5 text-sm text-zinc-300"><input type="checkbox" className="!min-h-0 !w-4 !h-4 accent-emerald-400" checked={form.approvalRequired} onChange={(e) => setForm({ ...form, approvalRequired: e.target.checked })} aria-label="Needs human approval" />Needs my approval before an agent starts</label>
          {create.error && <p role="alert" className="rounded-lg border border-red-400/25 bg-red-500/10 px-3 py-2 text-sm text-red-300">{(create.error as Error).message}</p>}
          <div className="flex gap-2 pt-1">
            <Button type="button" variant="ghost" className="flex-1 sm:flex-none" onClick={() => setShowNew(false)}>Cancel</Button>
            <Button type="submit" disabled={create.isPending || !form.projectId} className="flex-1 sm:flex-none"><Icon name="plus" className="h-4 w-4" />Create task</Button>
          </div>
        </form>
      </section>
    </div>}

    {move.error && <p role="alert" className="rounded-xl border border-red-400/25 bg-red-500/10 px-4 py-3 text-sm text-red-300">{(move.error as Error).message}</p>}
    {tasks.isLoading ? <Loading rows={2} /> : tasks.error ? <QueryError error={tasks.error} /> : !all.length ? <EmptyState title="No tasks yet" hint="Tap “New task” to create your first one, then assign it to a person or an agent." /> :
    view === "kanban" ? <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0">{STATUSES.map((s) => {
      const items = all.filter((t: any) => t.status === s);
      return <section key={s} className={`min-w-[17rem] flex-1 snap-start rounded-2xl border p-2.5 transition-colors ${overCol === s ? "border-emerald-400/50 bg-emerald-500/[0.06]" : "border-white/[0.07] bg-zinc-900/50"}`}
        onDragOver={(e) => { e.preventDefault(); setOverCol(s); }} onDragLeave={() => setOverCol("")}
        onDrop={(e) => { e.preventDefault(); setOverCol(""); const from = all.find((t: any) => t.id === dragId); if (from && canMove(from.status, s)) move.mutate({ id: dragId, status: s }); setDragId(""); }}>
        <h4 className="mb-2.5 flex items-center gap-2 px-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-zinc-400"><span className={`h-2 w-2 rounded-full ${STATUS_DOT[s]}`} />{s.replace("_", " ")}<span className="tnum ml-auto rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[11px] text-zinc-400">{items.length}</span></h4>
        <div className="space-y-2">{items.map(taskCard)}{!items.length && <p className="px-1 py-3 text-center text-xs text-zinc-600">Drop tasks here</p>}</div></section>; })}</div>
      : <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{all.map(taskCard)}</div>}

    {/* Task detail drawer */}
    {selected && <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Task details">
      <div className="fade-in absolute inset-0 bg-black/55" onClick={close} />
      <aside className="drawer-in absolute inset-y-0 right-0 flex w-full flex-col border-l border-white/10 bg-zinc-950 shadow-2xl sm:max-w-[26rem]">
        <header className="flex items-start gap-3 border-b border-white/[0.07] px-5 py-4">
          <div className="min-w-0 flex-1">{detail.isLoading ? <Skeleton className="h-5 w-3/4" /> : <><h2 className="text-base font-bold leading-snug">{detail.data?.title}</h2>
            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">{detail.data && <><Badge tone={statusTone(detail.data.status)} dot>{detail.data.status.replace("_", " ")}</Badge><Badge>{detail.data.priority}</Badge><span className="font-mono">{shortId(detail.data.id)}</span></>}</p></>}
          </div><button onClick={close} className="rounded-lg p-2 text-zinc-400 hover:bg-white/[0.06] hover:text-white" aria-label="Close details"><Icon name="x" className="h-5 w-5" /></button>
        </header>
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {detail.isLoading ? <Loading rows={3} /> : detail.error ? <QueryError error={detail.error} /> : detail.data && <>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-300">{detail.data.description ?? "No description."}</p>
            <section><h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-500">Move to</h3>
              <div className="flex flex-wrap gap-1.5">{STATUSES.filter((s) => s !== detail.data.status).map((s) => <Button key={s} size="sm" variant="ghost" className="capitalize" onClick={() => move.mutate({ id: selected, status: s })}>{s.replace("_", " ")}</Button>)}</div>
              {move.error && <p className="mt-2 text-xs text-red-300">{(move.error as Error).message}</p>}</section>
            <section><h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-500">Assign to agent</h3>
              <div className="flex gap-2"><select value={agentId} onChange={(e) => setAgentId(e.target.value)} aria-label="Agent" className="min-w-0 flex-1"><option value="">Select agent…</option>{(agents.data ?? []).map((a: any) => <option key={a.id} value={a.id}>{a.name} ({a.status})</option>)}</select>
              <Button disabled={!agentId || assign.isPending} onClick={() => assign.mutate()} className="shrink-0 whitespace-nowrap">Assign & dispatch</Button></div>
              {assign.error && <p className="mt-2 text-xs text-red-300">{(assign.error as Error).message}</p>}</section>
            <section><h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-500">Subtasks ({detail.data.subtasks?.length ?? 0})</h3>
              {(detail.data.subtasks ?? []).length ? <ul className="space-y-1.5">{detail.data.subtasks.map((s: any) => <li key={s.id}><button onClick={() => setSelected(s.id)} className="flex w-full items-center gap-2 rounded-lg border border-white/[0.07] bg-zinc-900/70 px-3 py-2 text-left text-sm hover:border-emerald-400/40"><span className="min-w-0 flex-1 truncate">{s.title}</span><Badge tone={statusTone(s.status)}>{s.status}</Badge></button></li>)}</ul> : <p className="text-sm text-zinc-600">None.</p>}</section>
            <section><h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-500">Runs ({detail.data.runs?.length ?? 0})</h3>
              {(detail.data.runs ?? []).length ? <ul className="space-y-2">{detail.data.runs.map((r: any) => <li key={r.id} className="rounded-lg border border-white/[0.07] bg-zinc-900/70 px-3 py-2.5 text-sm">
                <div className="flex items-center gap-2"><Badge tone={statusTone(r.status)} dot>{r.status}</Badge><span className="tnum text-xs text-zinc-500">{r.progress}%</span><span className="ml-auto text-[11px] text-zinc-600">{timeAgo(r.createdAt)}</span></div>
                <div className="mt-2"><Progress value={r.progress} /></div>
                {r.error && <p className="mt-1.5 truncate text-xs text-red-300" title={r.error}>{r.error}</p>}{r.resultSummary && <p className="mt-1.5 truncate text-xs text-zinc-400" title={r.resultSummary}>{r.resultSummary}</p>}</li>)}</ul> : <p className="text-sm text-zinc-600">No executions yet.</p>}</section>
            <section><h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-500">Comments ({commentsQ.data?.length ?? 0})</h3>
              <ul className="mb-3 space-y-2">{(commentsQ.data ?? []).map((c: any) => <li key={c.id} className="rounded-lg border border-white/[0.07] bg-zinc-900/70 px-3 py-2 text-sm"><p className="whitespace-pre-wrap">{c.body}</p><p className="mt-1 text-[11px] text-zinc-600">{timeAgo(c.createdAt)}{c.authorAgentId ? " · agent" : ""}</p></li>)}</ul>
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (comment.trim()) addComment.mutate(); }}><input className="min-w-0 flex-1" placeholder="Add a comment…" value={comment} onChange={(e) => setComment(e.target.value)} aria-label="Comment" /><Button type="submit" disabled={!comment.trim()}>Comment</Button></form></section>
          </>}
        </div>
      </aside></div>}
  </div>;
}

export function Activity() {
  const [type, setType] = useState(""); const ev = useQuery({ queryKey: ["events", type], queryFn: () => api(`/events?limit=200${type ? `&type=${type}` : ""}`), refetchInterval: 4000 });
  const rows = useMemo(() => ev.data ?? [], [ev.data]);
  return <Card title="Event timeline" action={<select value={type} onChange={(e) => setType(e.target.value)} aria-label="Event type filter" className="!w-auto"><option value="">All types</option>{["agent.connected", "agent.disconnected", "task.created", "task.assigned", "task.progress", "task.completed", "run.failed", "approval.requested"].map((t) => <option key={t}>{t}</option>)}</select>}>
    {ev.isLoading ? <Skeleton className="h-48" /> : ev.error ? <QueryError error={ev.error} /> : !rows.length ? <EmptyState title="No events match" hint="Try a different filter." /> :
    <ol className="relative ml-2 space-y-1 border-l border-white/[0.08] pl-5">{rows.slice().reverse().map((e: any) => <li key={e.id} className="relative flex flex-wrap items-baseline gap-x-2.5 gap-y-1 py-1.5 text-sm">
      <span className={`absolute -left-[25px] top-3 h-2.5 w-2.5 rounded-full ring-4 ring-zinc-900 ${eventDot(e.type)}`} />
      <span className="tnum text-[11px] text-zinc-600">#{e.seq}</span><Badge>{e.type}</Badge>
      <span className="text-[11px] text-zinc-500">{e.actor.kind}:{shortId(e.actor.id)}</span>
      <span className="min-w-0 flex-1 truncate text-zinc-400" title={JSON.stringify(e.payload)}>{e.payload?.message ?? e.payload?.title ?? e.payload?.resultSummary ?? ""}</span>
      <span className="text-[11px] text-zinc-600">{timeAgo(e.occurredAt)}</span></li>)}</ol>}
  </Card>;
}

export function Runs() {
  const q = useQuery({ queryKey: ["runs"], queryFn: () => api("/runs"), refetchInterval: 5000 });
  const cancel = useMutation({ mutationFn: (id: string) => post(`/runs/${id}/cancel`), onSuccess: () => q.refetch() });
  return <Card title="Agent runs" className="!p-0 overflow-hidden">
    {q.isLoading ? <div className="p-4"><Skeleton className="h-40" /></div> : q.error ? <div className="p-4"><QueryError error={q.error} /></div> : !(q.data ?? []).length ? <div className="p-4"><EmptyState title="No runs yet" hint="Assign a task to an agent and its executions will appear here." /></div> :
    <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm">
      <thead><tr className="border-b border-white/[0.07] text-left text-[11px] uppercase tracking-[0.1em] text-zinc-500">
        <th className="px-4 py-3 font-semibold">Status</th><th className="px-4 py-3 font-semibold">Progress</th><th className="hidden px-4 py-3 font-semibold md:table-cell">Task</th><th className="hidden px-4 py-3 font-semibold lg:table-cell">Agent</th><th className="hidden px-4 py-3 font-semibold md:table-cell">Tokens in/out</th><th className="hidden px-4 py-3 font-semibold lg:table-cell">Started</th><th className="px-4 py-3" /></tr></thead>
      <tbody>{(q.data ?? []).map((r: any) => { const term = ["completed", "failed", "cancelled", "timed_out"].includes(r.status); return <tr key={r.id} className="border-b border-white/[0.05] align-top hover:bg-white/[0.02]">
        <td className="px-4 py-3"><Badge tone={statusTone(r.status)} dot>{r.status}</Badge>{r.error && <p className="mt-1 max-w-[16rem] truncate text-xs text-red-300" title={r.error}>{r.error}</p>}</td>
        <td className="w-36 px-4 py-3"><div className="flex items-center gap-2"><Progress value={r.progress} /><span className="tnum text-xs text-zinc-400">{r.progress}%</span></div></td>
        <td className="hidden px-4 py-3 font-mono text-xs text-zinc-400 md:table-cell" title={r.taskId}>{shortId(r.taskId)}</td>
        <td className="hidden px-4 py-3 font-mono text-xs text-zinc-400 lg:table-cell" title={r.agentId}>{shortId(r.agentId)}</td>
        <td className="tnum hidden px-4 py-3 text-zinc-300 md:table-cell">{r.inputTokens ?? "—"}/{r.outputTokens ?? "—"}{r.costUsd ? <span className="text-zinc-500"> · ${r.costUsd}</span> : null}</td>
        <td className="hidden whitespace-nowrap px-4 py-3 text-xs text-zinc-500 lg:table-cell">{r.startedAt ? `${new Date(r.startedAt).toLocaleDateString()} ${new Date(r.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "—"}</td>
        <td className="px-4 py-3 text-right">{!term && <Button size="sm" variant="danger" onClick={() => cancel.mutate(r.id)}>Cancel</Button>}</td></tr>; })}</tbody></table></div>}
  </Card>;
}

function ProjectCard({ p }: { p: any }) {
  const qc = useQueryClient(); const { user } = useAuth();
  const [open, setOpen] = useState(false); const [email, setEmail] = useState(""); const [role, setRole] = useState("viewer"); const [msg, setMsg] = useState("");
  const members = useQuery({ queryKey: ["members", p.id], queryFn: () => api(`/projects/${p.id}/members`), enabled: open });
  const me = (members.data ?? []).find((m: any) => m.userId === user?.id);
  const canManage = user?.role === "admin" || me?.role === "admin";
  const invite = useMutation({ mutationFn: () => post(`/projects/${p.id}/invite`, { email, role }), onSuccess: (r: any) => { setMsg(r.existingUser ? `${email} joined the team` : `Invitation created for ${email} — share this code with them: ${r.inviteToken}`); setEmail(""); members.refetch(); }, onError: (e) => setMsg((e as Error).message) });
  const remove = useMutation({ mutationFn: (uid: string) => del(`/projects/${p.id}/members/${uid}`), onSuccess: () => members.refetch() });
  const setRoleM = useMutation({ mutationFn: ({ uid, role: r }: any) => patch(`/projects/${p.id}/members/${uid}`, { role: r }), onSuccess: () => members.refetch() });
  return <Card><div className="flex items-center gap-3"><span className="rounded-xl bg-sky-500/15 p-2.5 text-sky-300"><Icon name="folder" className="h-5 w-5" /></span>
    <div className="min-w-0 flex-1"><p className="truncate font-semibold">{p.name}</p><p className="font-mono text-[11px] text-zinc-600" title={p.id}>{shortId(p.id)}</p></div>
    <Button size="sm" variant="ghost" onClick={() => setOpen(!open)} aria-expanded={open}>Team</Button></div>
    <p className="mt-3 line-clamp-2 text-sm text-zinc-400">{p.description ?? "No description."}</p>
    {open && <div className="mt-4 border-t border-white/[0.07] pt-3">
      {members.isLoading ? <Skeleton className="h-16" /> : members.error ? <QueryError error={members.error} /> :
      <ul className="space-y-2">{(members.data ?? []).map((m: any) => <li key={m.id} className="flex flex-wrap items-center gap-2">
        <Avatar name={m.name ?? m.email ?? "?"} />
        <span className="min-w-0 flex-1"><span className="block truncate text-sm">{m.name ?? "—"}</span><span className="block truncate text-[11px] text-zinc-500">{m.email}</span></span>
        {canManage && m.userId !== user?.id ? <span className="flex items-center gap-1.5">
          <select className="!w-auto !py-1 text-xs" value={m.role} aria-label={`Role for ${m.email}`} onChange={(e) => setRoleM.mutate({ uid: m.userId, role: e.target.value })}><option value="admin">admin</option><option value="operator">operator</option><option value="viewer">viewer</option></select>
          <Button size="sm" variant="ghost" aria-label={`Remove ${m.email} from team`} onClick={() => { if (window.confirm(`Remove ${m.email} from "${p.name}"?`)) remove.mutate(m.userId); }}>✕</Button></span>
        : <Badge tone={m.role === "admin" ? "green" : m.role === "operator" ? "blue" : "zinc"}>{m.role}</Badge>}
      </li>)}</ul>}
      {canManage && <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); if (email.trim()) invite.mutate(); }}>
        <input className="flex-1" type="email" required placeholder="teammate@example.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Invite by email" />
        <select className="sm:!w-auto" value={role} onChange={(e) => setRole(e.target.value)} aria-label="Invite role"><option value="viewer">viewer (read)</option><option value="operator">operator (can work)</option><option value="admin">admin (full)</option></select>
        <Button type="submit" size="sm" disabled={invite.isPending}>Invite</Button></form>}
      {msg && <p className="mt-2 break-all rounded-lg border border-white/[0.08] bg-black/30 p-2.5 font-mono text-[11px] text-zinc-300">{msg}</p>}
      {!canManage && <p className="mt-2 text-xs text-zinc-600">Only project admins can invite or remove teammates.</p>}
    </div>}
  </Card>;
}
export function Projects() {
  const qc = useQueryClient(); const q = useQuery({ queryKey: ["projects"], queryFn: () => api("/projects") }); const [name, setName] = useState("");
  const create = useMutation({ mutationFn: () => post("/projects", { name }), onSuccess: () => { setName(""); qc.invalidateQueries({ queryKey: ["projects"] }); } });
  return <div className="space-y-4"><Card title="New project" action={<span className="text-[11px] normal-case tracking-normal text-zinc-500">people + agents work here</span>}><form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
    <label className="flex-1">Project name<input className="mt-1.5" required placeholder="Core platform" value={name} onChange={(e) => setName(e.target.value)} aria-label="Project name" /></label>
    <Button type="submit" disabled={create.isPending} className="sm:w-auto"><Icon name="plus" className="h-4 w-4" />Create</Button></form>
    {create.error && <p className="mt-2 text-sm text-red-300">{(create.error as Error).message}</p>}</Card>
    {q.isLoading ? <Loading rows={2} /> : q.error ? <QueryError error={q.error} /> : !(q.data ?? []).length ? <EmptyState title="No projects yet" hint="Create your first project above — tasks and agents are grouped inside it, and your team joins from the Team button on each card." /> :
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{(q.data ?? []).map((p: any) => <ProjectCard key={p.id} p={p} />)}</div>}</div>;
}



function NotificationsCard() {
  const q = useQuery({ queryKey: ["notifications"], queryFn: () => api("/notifications"), refetchInterval: 15000 });
  const read = useMutation({ mutationFn: (id: string) => patch(`/notifications/${id}/read`, {}), onSuccess: () => q.refetch() });
  const rows = q.data ?? [];
  return <Card title={`Notifications (${rows.filter((n: any) => !n.readAt).length} unread)`}>
    {q.isLoading ? <Skeleton className="h-12" /> : !rows.length ? <p className="text-sm text-zinc-500">Nothing yet. You'll be notified here when a task is assigned to you.</p> :
    <ul className="divide-y divide-white/[0.06]">{rows.slice(0, 20).map((n: any) => <li key={n.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
      <span className={`h-2 w-2 shrink-0 rounded-full ${n.readAt ? "bg-zinc-700" : "bg-emerald-400"}`} />
      <span className="min-w-0 flex-1"><span className="block truncate font-medium">{n.title}</span><span className="block truncate text-xs text-zinc-500">{n.body ?? ""} · {timeAgo(n.createdAt)}</span></span>
      {!n.readAt && <Button size="sm" variant="ghost" onClick={() => read.mutate(n.id)}>Mark read</Button>}</li>)}</ul>}
  </Card>;
}
function InvitationsCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["invitations"], queryFn: () => api("/invitations"), refetchInterval: 15000 });
  const accept = useMutation({ mutationFn: (id: string) => post(`/invitations/${id}/accept`, {}), onSuccess: () => { q.refetch(); qc.invalidateQueries({ queryKey: ["projects"] }); } });
  const rows = q.data ?? [];
  if (!rows.length && !q.isLoading) return null;
  return <Card title="Team invitations">
    {q.isLoading ? <Skeleton className="h-10" /> : <ul className="divide-y divide-white/[0.06]">{rows.map((i: any) => <li key={i.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
      <span className="min-w-0 flex-1"><span className="block truncate">You've been invited to <strong>{i.projectName ?? "a project"}</strong> as {i.role}</span><span className="block text-xs text-zinc-500">Expires {new Date(i.expiresAt).toLocaleDateString()}</span></span>
      <Button size="sm" onClick={() => accept.mutate(i.id)} disabled={accept.isPending}>Accept invite</Button></li>)}</ul>}
  </Card>;
}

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

function McpPanel() {
  const { user } = useAuth();
  const defaultUrl = typeof window !== "undefined" ? window.location.origin.replace(/:\d+$/, (m) => (m === ":5173" ? ":3000" : m)) : "http://localhost:3000";
  const [token, setToken] = useState(""); const [url, setUrl] = useState(defaultUrl); const [copied, setCopied] = useState("");
  const mode = token.split(".").length === 3 ? "user (operator tools)" : "agent (own-run reporting tools)";
  const mcpJson = JSON.stringify({ mcpServers: { "agent-operations": { command: "./node_modules/.bin/tsx", args: ["packages/mcp-server/src/index.ts"], env: { PLATFORM_URL: url.replace(/\/$/, ""), AGENT_OPERATIONS_TOKEN: token || "<paste-your-token>" } } } }, null, 2);
  const cli = `claude mcp add agent-operations --env PLATFORM_URL=${url.replace(/\/$/, "")} --env AGENT_OPERATIONS_TOKEN=${token || "<paste-your-token>"} -- npx tsx packages/mcp-server/src/index.ts`;
  const copy = async (what: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(""), 2000); } catch {} };
  const block = (label: string, text: string) => (
    <div className="mt-3">
      <div className="mb-1 flex items-center justify-between"><span className="text-xs font-medium text-zinc-400">{label}</span>
      <Button size="sm" variant="ghost" onClick={() => copy(label, text)}>{copied === label ? "Copied ✓" : "Copy"}</Button></div>
      <pre className="overflow-x-auto rounded-xl border border-white/[0.08] bg-black/40 p-3 font-mono text-[11px] leading-relaxed text-zinc-200">{text}</pre>
    </div>);
  return <Card title="Connect via MCP" action={<a className="text-xs font-medium text-emerald-300 hover:text-emerald-200" href="https://github.com/holk26/agent-operations/blob/master/docs/mcp.md" target="_blank" rel="noreferrer">Full MCP guide (EN/ES) ↗</a>}>
    <p className="text-sm text-zinc-400">Any MCP client (Claude Code, Cursor…) can operate this platform through tools. Paste a token below and copy the config it generates — nothing is stored.</p>
    <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-zinc-400">
      <li>Choose a token: your <strong className="text-zinc-200">login JWT</strong> for operator tools, or an <strong className="text-zinc-200">agent token</strong> (Agents page) for agent reporting tools.{user?.role !== "admin" && <span className="text-amber-300"> You are signed in as {user?.role} — operator actions may be rejected by the API.</span>}</li>
      <li>Copy the config for your client and restart it.</li>
      <li>For remote agents, run the MCP server with <span className="font-mono text-xs text-zinc-200">MCP_TRANSPORT=http</span> instead (see guide).</li>
    </ol>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <label>Access token<input className="mt-1.5 font-mono text-xs" type="password" autoComplete="off" placeholder={token ? "" : "Paste JWT or agent token…"} value={token} onChange={(e) => setToken(e.target.value)} aria-label="Access token" /></label>
      <label>Platform URL<input className="mt-1.5 font-mono text-xs" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Platform URL" /></label>
    </div>
    <p className="mt-2 text-xs text-zinc-500">Detected mode: <strong className="text-zinc-300">{mode}</strong></p>
    {block("Claude Code / .mcp.json", mcpJson)}
    {block("Claude Code CLI", cli)}
  </Card>;
}

export function Settings() {
  const metrics = useQuery({ queryKey: ["metrics"], queryFn: () => api("/metrics/tokens") });
  const users = useQuery({ queryKey: ["users"], queryFn: () => api("/users") });
  const integrations = useQuery({ queryKey: ["integrations"], queryFn: () => api("/integrations") });
  const approvals = useQuery({ queryKey: ["approvals"], queryFn: () => api("/approvals?status=pending"), refetchInterval: 5000 });
  const [probeOut, setProbeOut] = useState<Record<string, string>>({});
  const decide = useMutation({ mutationFn: ({ id, ok }: any) => post(`/approvals/${id}/${ok ? "approve" : "reject"}`, {}), onSuccess: () => approvals.refetch() });
  const probe = useMutation({ mutationFn: (id: string) => post(`/integrations/${id}/probe`), onSuccess: (r: any, id: string) => setProbeOut((m) => ({ ...m, [id]: r.reachable ? `Reachable${r.version ? ` · v${r.version}` : ""} — ${(r.capabilities ?? []).join(", ") || "no dispatch capability"}` : `Unreachable — ${r.notes ?? ""}` })) });
  const pending = approvals.data ?? [];
  return <div className="space-y-4">
    <McpPanel />
    <Card title={`Pending approvals (${pending.length})`} className={pending.length ? "!border-amber-400/30" : ""}>
      {approvals.isLoading ? <Skeleton className="h-10" /> : pending.length ? <ul className="divide-y divide-white/[0.06]">{pending.map((a: any) => <li key={a.id} className="flex flex-wrap items-center gap-2 py-3">
        <span className="rounded-lg bg-amber-500/15 p-2 text-amber-300"><Icon name="shield" className="h-4 w-4" /></span>
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{a.action}</span><span className="block truncate text-xs text-zinc-500">{a.detail ?? `task ${shortId(a.taskId)}`} · {timeAgo(a.createdAt)}</span></span>
        <Button size="sm" onClick={() => decide.mutate({ id: a.id, ok: true })}><Icon name="check" className="h-3.5 w-3.5" />Approve</Button>
        <Button size="sm" variant="danger" onClick={() => decide.mutate({ id: a.id, ok: false })}>Reject</Button></li>)}</ul>
        : <p className="py-2 text-sm text-zinc-500">Nothing waiting. Agents will ask here before sensitive actions.</p>}</Card>
    <NotificationsCard />
    <InvitationsCard />
    <div className="grid gap-4 xl:grid-cols-2">
      <Card title="Token usage & cost">{metrics.isLoading ? <Skeleton className="h-16" /> : <div className="grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
        <div><p className="tnum text-xl font-bold">{metrics.data?.inputTokens ?? 0}</p><p className="text-[11px] text-zinc-500">Input tokens</p></div>
        <div><p className="tnum text-xl font-bold">{metrics.data?.outputTokens ?? 0}</p><p className="text-[11px] text-zinc-500">Output tokens</p></div>
        <div><p className="tnum text-xl font-bold">${metrics.data?.costUsd ?? 0}</p><p className="text-[11px] text-zinc-500">Cost (USD)</p></div>
        <div><p className="tnum text-xl font-bold">{metrics.data?.completedRuns ?? 0}<span className="text-zinc-500">/{metrics.data?.runs ?? 0}</span></p><p className="text-[11px] text-zinc-500">Runs completed</p></div></div>}</Card>
      <Card title="Users"><p className="mb-2 text-xs text-zinc-600">Admins only — promote roles from the API (`PATCH /users/:id`).</p>
        {users.isLoading ? <Skeleton className="h-16" /> : users.error ? <p className="text-sm text-zinc-500">Only admins can list users.</p> :
        <ul className="space-y-2">{(users.data ?? []).map((u: any) => <li key={u.id} className="flex items-center gap-3"><Avatar name={u.name} /><span className="min-w-0 flex-1 truncate text-sm">{u.email}</span><Badge tone={u.role === "admin" ? "green" : u.role === "operator" ? "blue" : "zinc"}>{u.role}</Badge></li>)}</ul>}</Card>
    </div>
    <Card title="Integrations">
      {(integrations.data ?? []).length ? <ul className="divide-y divide-white/[0.06]">{integrations.data.map((i: any) => <li key={i.id} className="flex flex-wrap items-center gap-2 py-3">
        <span className="text-sm font-medium">{i.name}</span><Badge tone="violet">{i.type}</Badge>
        <span className="min-w-0 flex-1 truncate text-xs text-zinc-500">{probeOut[i.id] ?? i.config?.endpoint ?? ""}</span>
        <Button size="sm" variant="outline" onClick={() => probe.mutate(i.id)} disabled={probe.isPending}>Probe</Button></li>)}</ul>
        : <p className="text-sm text-zinc-500">No integrations configured. Create one via API: <span className="font-mono text-xs text-zinc-300">POST /integrations {"{type, name, config: {endpoint}}"}</span></p>}
    </Card>
  </div>;
}

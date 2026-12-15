import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Avatar, Badge, Button, Card, EmptyState, Progress, Skeleton, shortId, statusTone, timeAgo } from "@ao/ui";
import { api, post, patch, del, useAuth } from "../lib/store";
import { Icon } from "../components/icons";
import { Loading, QueryError, Stat, eventDot } from "./shared";

const STATUSES = ["inbox", "backlog", "todo", "in_progress", "blocked", "in_review", "completed", "cancelled"] as const;
const STATUS_DOT: Record<string, string> = { inbox: "bg-zinc-400", backlog: "bg-zinc-500", todo: "bg-sky-400", in_progress: "bg-amber-400", blocked: "bg-red-400", in_review: "bg-violet-400", completed: "bg-emerald-400", cancelled: "bg-zinc-600" };

export function Tasks() {
  const qc = useQueryClient(); const { user } = useAuth();
  const [view, setView] = useState<"kanban" | "list">("kanban"); const [selected, setSelected] = useState("");
  const [dragId, setDragId] = useState(""); const [overCol, setOverCol] = useState("");
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api("/projects") });
  const agents = useQuery({ queryKey: ["agents"], queryFn: () => api("/agents") });
  const [mineOnly, setMineOnly] = useState(false);
  const [projectFilter, setProjectFilter] = useState(() => typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("projectId") ?? "" : "");
  const tasks = useQuery({ queryKey: ["tasks", mineOnly], queryFn: () => api(`/tasks${mineOnly ? "?mine=true" : ""}`), refetchInterval: 5000 });
  const [form, setForm] = useState({ title: "", description: "", priority: "medium", projectId: "", dueAt: "", assignee: "", approvalRequired: false });
  const [showNew, setShowNew] = useState(false);
  useEffect(() => { if (!form.projectId && projects.data?.[0]) setForm((f) => ({ ...f, projectId: projects.data[0].id })); }, [projects.data]);
  const create = useMutation({ mutationFn: async () => {
    const body: any = { projectId: form.projectId, title: form.title, description: form.description.trim() || undefined, priority: form.priority, approvalRequired: form.approvalRequired, dueAt: form.dueAt ? new Date(`${form.dueAt}T23:59:59`).toISOString() : undefined };
    if (form.assignee.startsWith("agent:")) body.assigneeAgentId = form.assignee.slice(6);
    const t = await post("/tasks", body);
    if (form.assignee.startsWith("user:")) await post(`/tasks/${t.id}/assign`, { userId: form.assignee.slice(5) });
    return t;
  }, onSuccess: () => { setForm({ title: "", description: "", priority: "medium", projectId: form.projectId, dueAt: "", assignee: "", approvalRequired: false }); setShowNew(false); qc.invalidateQueries({ queryKey: ["tasks"] }); } });
  const move = useMutation({ mutationFn: ({ id, status }: any) => patch(`/tasks/${id}`, { status }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["tasks"] }); qc.invalidateQueries({ queryKey: ["task", selected] }); } });
  const detail = useQuery({ queryKey: ["task", selected], queryFn: () => api(`/tasks/${selected}`), enabled: !!selected });
  const [comment, setComment] = useState(""); const [assignee, setAssignee] = useState("");
  useEffect(() => { const d = detail.data; setAssignee(d?.assigneeAgentId ? `agent:${d.assigneeAgentId}` : d?.assigneeUserId ? `user:${d.assigneeUserId}` : ""); }, [detail.data?.id, detail.data?.assigneeAgentId, detail.data?.assigneeUserId]);
  const assign = useMutation({ mutationFn: () => post(`/tasks/${selected}/assign`, assignee.startsWith("agent:") ? { agentId: assignee.slice(6) } : { userId: assignee.slice(5) }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["tasks"] }); qc.invalidateQueries({ queryKey: ["task", selected] }); } });
  const commentsQ = useQuery({ queryKey: ["task-comments", selected], queryFn: () => api(`/tasks/${selected}/comments`), enabled: !!selected });
  const addComment = useMutation({ mutationFn: () => post(`/tasks/${selected}/comments`, { body: comment }), onSuccess: () => { setComment(""); qc.invalidateQueries({ queryKey: ["task-comments", selected] }); } });
  const all = (tasks.data ?? []).filter((t: any) => !projectFilter || t.projectId === projectFilter);
  const close = () => { setSelected(""); setAssignee(""); };
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") { close(); setShowNew(false); } }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);
  const canMove = (from: string, to: string) => from !== to;
  const taskCard = (t: any) => <article key={t.id} draggable onDragStart={(e) => { setDragId(t.id); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => { setDragId(""); setOverCol(""); }}
    onClick={() => setSelected(t.id)} className={`w-full cursor-grab rounded-xl border border-white/[0.08] bg-zinc-900 p-3 text-left shadow-sm transition hover:border-emerald-400/40 active:cursor-grabbing ${dragId === t.id ? "opacity-40" : ""}`} role="button" tabIndex={0} aria-label={`Open task ${t.title}`} onKeyDown={(e) => { if (e.key === "Enter") setSelected(t.id); }}>
    <p className="text-sm font-medium leading-snug">{t.title}</p>
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      <Badge tone={t.priority === "urgent" || t.priority === "high" ? "red" : t.priority === "low" ? "zinc" : "amber"}>{t.priority}</Badge>
      {t.assigneeAgentId && <Badge tone="blue">⚡ {t.assigneeName ?? "agent"}</Badge>}{t.assigneeUserId && <Badge tone="violet">{t.assigneeUserId === user?.id ? "You" : `@${t.assigneeName ?? "person"}`}</Badge>}{t.approvalRequired && <Badge tone="amber">approval</Badge>}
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
        <select className="!w-auto text-sm" value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} aria-label="Filter by project">
          <option value="">All projects</option>
          {(projects.data ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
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
            <label>Project<select className="mt-1.5" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value, assignee: "" })} aria-label="Project">{(projects.data ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label>Priority<select className="mt-1.5" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} aria-label="Priority"><option>low</option><option>medium</option><option>high</option><option>urgent</option></select></label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label>Assign to (person or agent)<AssigneeSelect projectId={form.projectId} agents={agents.data ?? []} value={form.assignee} onChange={(v) => setForm({ ...form, assignee: v })} ariaLabel="Assignee" /></label>
            <label>Due date (optional)<input type="date" className="mt-1.5" value={form.dueAt} onChange={(e) => setForm({ ...form, dueAt: e.target.value })} aria-label="Due date" /></label>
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
            <section><h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-500">Assignee</h3>
              {detail.data.assigneeName && <p className="mb-2 text-sm text-zinc-300">Assigned to <Badge tone={detail.data.assigneeKind === "agent" ? "blue" : "violet"}>{detail.data.assigneeKind === "agent" ? "⚡ " : "@"}{detail.data.assigneeName}</Badge></p>}
              <div className="flex gap-2"><AssigneeSelect projectId={detail.data.projectId} agents={agents.data ?? []} value={assignee} onChange={setAssignee} ariaLabel="Assign to person or agent" />
              <Button disabled={!assignee || assign.isPending || (assignee.startsWith("agent:") && detail.data.assigneeAgentId === assignee.slice(6)) || (assignee.startsWith("user:") && detail.data.assigneeUserId === assignee.slice(5))} onClick={() => assign.mutate()} className="shrink-0 whitespace-nowrap">{assignee.startsWith("agent:") ? "Assign & dispatch" : "Assign"}</Button></div>
              {assign.error && <p className="mt-2 text-xs text-red-300">{(assign.error as Error).message}</p>}</section>
            <section><h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-500">Subtasks ({detail.data.subtasks?.length ?? 0})</h3>
              {(detail.data.subtasks ?? []).length ? <ul className="space-y-1.5">{detail.data.subtasks.map((s: any) => <li key={s.id}><button onClick={() => setSelected(s.id)} className="flex w-full items-center gap-2 rounded-lg border border-white/[0.07] bg-zinc-900/70 px-3 py-2 text-left text-sm hover:border-emerald-400/40"><span className="min-w-0 flex-1 truncate">{s.title}</span><Badge tone={statusTone(s.status)}>{s.status}</Badge></button></li>)}</ul> : <p className="text-sm text-zinc-600">None.</p>}</section>
            <section><h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-500">Runs ({detail.data.runs?.length ?? 0})</h3>
              {(detail.data.runs ?? []).length ? <ul className="space-y-2">{detail.data.runs.map((r: any) => <li key={r.id} className="rounded-lg border border-white/[0.07] bg-zinc-900/70 px-3 py-2.5 text-sm">
                <div className="flex items-center gap-2"><Badge tone={statusTone(r.status)} dot>{r.status}</Badge><span className="tnum text-xs text-zinc-500">{r.progress}%</span><span className="ml-auto text-[11px] text-zinc-600">{timeAgo(r.createdAt)}</span></div>
                <div className="mt-2"><Progress value={r.progress} /></div>
                {r.error && <p className="mt-1.5 truncate text-xs text-red-300" title={r.error}>{r.error}</p>}{r.resultSummary && <p className="mt-1.5 truncate text-xs text-zinc-400" title={r.resultSummary}>{r.resultSummary}</p>}</li>)}</ul> : <p className="text-sm text-zinc-600">No executions yet.</p>}</section>
            <section><h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-500">Comments ({commentsQ.data?.length ?? 0})</h3>
              <ul className="mb-3 space-y-2">{(commentsQ.data ?? []).map((c: any) => <li key={c.id} className="rounded-lg border border-white/[0.07] bg-zinc-900/70 px-3 py-2 text-sm"><div className="mb-1 flex items-center gap-1.5 text-xs"><Badge tone={c.authorKind === "agent" ? "blue" : "violet"}>{c.authorKind === "agent" ? "⚡ " : "@"}{c.authorName ?? (c.authorKind === "agent" ? "Agent" : "User")}</Badge><span className="ml-auto text-[11px] text-zinc-600">{timeAgo(c.createdAt)}</span></div><p className="whitespace-pre-wrap">{c.body}</p></li>)}</ul>
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (comment.trim()) addComment.mutate(); }}><input className="min-w-0 flex-1" placeholder="Add a comment…" value={comment} onChange={(e) => setComment(e.target.value)} aria-label="Comment" /><Button type="submit" disabled={!comment.trim()}>Comment</Button></form></section>
          </>}
        </div>
      </aside></div>}
  </div>;
}

function AssigneeSelect({ projectId, agents, value, onChange, ariaLabel }: { projectId?: string; agents: any[]; value: string; onChange: (v: string) => void; ariaLabel: string }) {
  const members = useQuery({ queryKey: ["members", projectId], queryFn: () => api(`/projects/${projectId}/members`), enabled: !!projectId });
  return <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={ariaLabel} className="mt-1.5 min-w-0 flex-1">
    <option value="">Unassigned…</option>
    <optgroup label="People">
      {(members.data ?? []).map((m: any) => <option key={m.userId} value={`user:${m.userId}`}>{m.name ?? m.email}</option>)}
    </optgroup>
    <optgroup label="Agents">
      {agents.map((a: any) => <option key={a.id} value={`agent:${a.id}`}>{a.name} ({a.status})</option>)}
    </optgroup>
  </select>;
}


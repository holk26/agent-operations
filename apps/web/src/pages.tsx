import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Card, Badge, statusTone } from "@ao/ui";
import { api, post, patch } from "./lib/store";
const Stat = ({ label, value }: any) => <Card><div className="text-3xl font-bold">{value}</div><div className="text-xs text-zinc-400">{label}</div></Card>;
export function Overview() {
  const o = useQuery({ queryKey: ["overview"], queryFn: () => api("/overview"), refetchInterval: 5000 });
  const ev = useQuery({ queryKey: ["events"], queryFn: () => api("/events?limit=30"), refetchInterval: 5000 });
  if (o.isLoading) return <p>Loading…</p>; if (o.error) return <p className="text-red-400">{(o.error as Error).message}</p>;
  const d = o.data;
  return <div className="space-y-4"><div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
    <Stat label="Total agents" value={d.totalAgents} /><Stat label="Online" value={d.onlineAgents} /><Stat label="Working" value={d.workingAgents} /><Stat label="Idle" value={d.idleAgents} /><Stat label="Offline" value={d.offlineAgents} /><Stat label="Active tasks" value={d.activeTasks} /><Stat label="Failed runs" value={d.failedRuns} /></div>
    <Card title="Recent activity"><ul className="space-y-1 text-sm">{(ev.data ?? []).slice().reverse().map((e: any) => <li key={e.id} className="flex gap-2"><Badge tone="zinc">{e.type}</Badge><span className="text-zinc-400">{new Date(e.occurredAt).toLocaleTimeString()}</span><span>{e.payload?.message ?? e.payload?.title ?? JSON.stringify(e.payload).slice(0, 120)}</span></li>)}</ul></Card></div>;
}
export function Agents() {
  const qc = useQueryClient(); const q = useQuery({ queryKey: ["agents"], queryFn: () => api("/agents"), refetchInterval: 5000 });
  const [form, setForm] = useState({ name: "", runtimeType: "generic", capabilities: "code, shell-safe-tools" }); const [token, setToken] = useState("");
  const create = useMutation({ mutationFn: () => post("/agents", { name: form.name, runtimeType: form.runtimeType, capabilities: form.capabilities.split(",").map((s) => s.trim()).filter(Boolean) }), onSuccess: (r: any) => { setToken(r.token); qc.invalidateQueries({ queryKey: ["agents"] }); } });
  const rotate = useMutation({ mutationFn: (id: string) => post(`/agents/${id}/credentials/rotate`), onSuccess: (r: any) => setToken(r.token) });
  return <div className="space-y-4"><Card title="Register agent"><form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
    <input required placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-label="Agent name" />
    <select value={form.runtimeType} onChange={(e) => setForm({ ...form, runtimeType: e.target.value })} aria-label="Runtime"><option>generic</option><option>hermes</option><option>claude-code</option><option>custom</option></select>
    <input placeholder="capabilities, comma separated" value={form.capabilities} onChange={(e) => setForm({ ...form, capabilities: e.target.value })} aria-label="Capabilities" />
    <Button type="submit">Register</Button></form>{token && <p className="mt-2 break-all rounded bg-black/40 p-2 text-emerald-300">Agent token (shown once): {token}</p>}</Card>
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{(q.data ?? []).map((a: any) => <Card key={a.id} title={a.name}><div className="space-y-1 text-sm">
      <div className="flex gap-2"><Badge tone={statusTone(a.status)}>{a.status}</Badge><Badge>{a.runtimeType}</Badge></div>
      <p className="text-zinc-400">Heartbeat: {a.lastHeartbeatAt ? new Date(a.lastHeartbeatAt).toLocaleString() : "never"} · v{a.version ?? "?"}</p>
      <p>Capabilities: {(a.capabilities ?? []).join(", ") || "—"}</p>
      <p>Current: {a.currentRun ? `${a.currentRun.status} (${a.currentRun.progress}%)` : "—"}</p>
      <Button variant="ghost" onClick={() => rotate.mutate(a.id)}>Rotate credential</Button></div></Card>)}</div></div>;
}
const STATUSES = ["inbox", "backlog", "todo", "in_progress", "blocked", "in_review", "completed", "cancelled"];
export function Tasks() {
  const qc = useQueryClient(); const [view, setView] = useState<"kanban" | "list">("kanban"); const [selected, setSelected] = useState("");
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => api("/projects") });
  const agents = useQuery({ queryKey: ["agents"], queryFn: () => api("/agents") });
  const tasks = useQuery({ queryKey: ["tasks"], queryFn: () => api("/tasks"), refetchInterval: 5000 });
  const [form, setForm] = useState({ title: "", priority: "medium", projectId: "" });
  useEffect(() => { if (!form.projectId && projects.data?.[0]) setForm((f) => ({ ...f, projectId: projects.data[0].id })); }, [projects.data]);
  const create = useMutation({ mutationFn: () => post("/tasks", { ...form, projectId: form.projectId }), onSuccess: () => qc.invalidateQueries({ queryKey: ["tasks"] }) });
  const move = useMutation({ mutationFn: ({ id, status }: any) => patch(`/tasks/${id}`, { status }), onSuccess: () => qc.invalidateQueries({ queryKey: ["tasks"] }) });
  const detail = useQuery({ queryKey: ["task", selected], queryFn: () => api(`/tasks/${selected}`), enabled: !!selected });
  const [comment, setComment] = useState(""); const [agentId, setAgentId] = useState("");
  const assign = useMutation({ mutationFn: () => post(`/tasks/${selected}/assign`, { agentId }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["tasks"] }); qc.invalidateQueries({ queryKey: ["task", selected] }); } });
  const addComment = useMutation({ mutationFn: () => post(`/tasks/${selected}/comments`, { body: comment }), onSuccess: () => { setComment(""); qc.invalidateQueries({ queryKey: ["task", selected] }); } });
  const all = tasks.data ?? [];
  const card = (t: any) => <button key={t.id} onClick={() => setSelected(t.id)} className="w-full rounded-xl border border-white/10 bg-zinc-900 p-3 text-left hover:border-emerald-400/50"><div className="text-sm font-medium">{t.title}</div><div className="mt-1 flex gap-1"><Badge tone={t.priority === "urgent" || t.priority === "high" ? "red" : "zinc"}>{t.priority}</Badge>{t.assigneeAgentId && <Badge tone="blue">agent</Badge>}{t.approvalRequired && <Badge tone="amber">approval</Badge>}</div>{t.dueAt && <div className="text-xs text-zinc-500">due {new Date(t.dueAt).toLocaleDateString()}</div>}</button>;
  return <div className="space-y-4"><Card title="New task"><form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
    <input required placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} aria-label="Task title" />
    <select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })} aria-label="Project">{(projects.data ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
    <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} aria-label="Priority"><option>low</option><option>medium</option><option>high</option><option>urgent</option></select>
    <Button type="submit">Create</Button></form></Card>
    <div className="flex gap-2"><Button variant={view === "kanban" ? "primary" : "ghost"} onClick={() => setView("kanban")}>Kanban</Button><Button variant={view === "list" ? "primary" : "ghost"} onClick={() => setView("list")}>List</Button></div>
    {view === "kanban" ? <div className="flex gap-3 overflow-x-auto pb-2">{STATUSES.map((s) => <div key={s} className="min-w-56 flex-1 space-y-2"><h4 className="text-xs font-semibold uppercase text-zinc-400">{s.replace("_", " ")} ({all.filter((t: any) => t.status === s).length})</h4>{all.filter((t: any) => t.status === s).map(card)}</div>)}</div>
      : <div className="space-y-2">{all.map(card)}</div>}
    {selected && detail.data && <Card title={detail.data.title}><div className="space-y-3 text-sm">
      <p className="text-zinc-400">{detail.data.description ?? "No description"} · status <Badge tone={statusTone(detail.data.status)}>{detail.data.status}</Badge></p>
      <div className="flex flex-wrap gap-2">{STATUSES.filter((s) => s !== detail.data.status).map((s) => <Button key={s} variant="ghost" onClick={() => move.mutate({ id: selected, status: s })}>→ {s.replace("_", " ")}</Button>)}</div>
      <div className="flex gap-2"><select value={agentId} onChange={(e) => setAgentId(e.target.value)} aria-label="Agent"><option value="">Select agent…</option>{(agents.data ?? []).map((a: any) => <option key={a.id} value={a.id}>{a.name} ({a.status})</option>)}</select><Button disabled={!agentId || assign.isPending} onClick={() => assign.mutate()}>Assign & dispatch</Button></div>
      <div><h5 className="font-medium">Subtasks ({detail.data.subtasks?.length ?? 0})</h5>{(detail.data.subtasks ?? []).map((s: any) => <p key={s.id}>• {s.title} <Badge>{s.status}</Badge></p>)}</div>
      <div><h5 className="font-medium">Runs</h5>{(detail.data.runs ?? []).map((r: any) => <p key={r.id}>{r.status} · {r.progress}% {r.error ? `· ${r.error}` : ""}</p>)}</div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); addComment.mutate(); }}><input className="flex-1" placeholder="Comment…" value={comment} onChange={(e) => setComment(e.target.value)} aria-label="Comment" /><Button type="submit">Comment</Button></form>
      <Button variant="ghost" onClick={() => setSelected("")}>Close</Button></div></Card>}
  </div>;
}
export function Activity() {
  const [type, setType] = useState(""); const ev = useQuery({ queryKey: ["events", type], queryFn: () => api(`/events?limit=200${type ? `&type=${type}` : ""}`), refetchInterval: 4000 });
  return <Card title="Activity timeline"><div className="mb-3 flex gap-2"><select value={type} onChange={(e) => setType(e.target.value)} aria-label="Event type filter"><option value="">All types</option>{["agent.connected", "agent.disconnected", "task.created", "task.assigned", "task.progress", "task.completed", "run.failed", "approval.requested"].map((t) => <option key={t}>{t}</option>)}</select></div>
    <ul className="space-y-1 text-sm">{(ev.data ?? []).slice().reverse().map((e: any) => <li key={e.id} className="flex flex-wrap gap-2 border-b border-white/5 py-1"><span className="text-zinc-500">#{e.seq}</span><Badge>{e.type}</Badge><span className="text-zinc-400">{e.actor.kind}:{e.actor.id.slice(0, 8)}</span><span>{JSON.stringify(e.payload).slice(0, 160)}</span></li>)}</ul></Card>;
}
export function Runs() {
  const q = useQuery({ queryKey: ["runs"], queryFn: () => api("/runs"), refetchInterval: 5000 });
  const cancel = useMutation({ mutationFn: (id: string) => post(`/runs/${id}/cancel`), onSuccess: () => q.refetch() });
  return <Card title="Agent runs"><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-zinc-400"><th>Status</th><th>Progress</th><th>Task</th><th>Agent</th><th>Tokens in/out</th><th>Cost</th><th>Started</th><th /></tr></thead>
    <tbody>{(q.data ?? []).map((r: any) => <tr key={r.id} className="border-t border-white/5"><td><Badge tone={statusTone(r.status)}>{r.status}</Badge></td><td>{r.progress}%</td><td className="max-w-40 truncate">{r.taskId}</td><td className="max-w-32 truncate">{r.agentId}</td><td>{r.inputTokens ?? "—"}/{r.outputTokens ?? "—"}</td><td>${r.costUsd ?? "—"}</td><td>{r.startedAt ? new Date(r.startedAt).toLocaleString() : "—"}</td><td>{r.error && <span className="text-red-400">{r.error.slice(0, 80)}</span>} {!["completed", "failed", "cancelled", "timed_out"].includes(r.status) && <Button variant="danger" onClick={() => cancel.mutate(r.id)}>Cancel</Button>}</td></tr>)}</tbody></table></div></Card>;
}
export function Projects() {
  const qc = useQueryClient(); const q = useQuery({ queryKey: ["projects"], queryFn: () => api("/projects") }); const [name, setName] = useState("");
  const create = useMutation({ mutationFn: () => post("/projects", { name }), onSuccess: () => { setName(""); qc.invalidateQueries({ queryKey: ["projects"] }); } });
  return <div className="space-y-4"><Card title="New project"><form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}><input required placeholder="Project name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Project name" /><Button type="submit">Create</Button></form></Card>
    <div className="grid gap-3 md:grid-cols-3">{(q.data ?? []).map((p: any) => <Card key={p.id} title={p.name}><p className="text-sm text-zinc-400">{p.description ?? "No description"}</p><p className="text-xs text-zinc-500">{p.id}</p></Card>)}</div></div>;
}
export function Settings() {
  const metrics = useQuery({ queryKey: ["metrics"], queryFn: () => api("/metrics/tokens") });
  const users = useQuery({ queryKey: ["users"], queryFn: () => api("/users") });
  const integrations = useQuery({ queryKey: ["integrations"], queryFn: () => api("/integrations") });
  const approvals = useQuery({ queryKey: ["approvals"], queryFn: () => api("/approvals?status=pending"), refetchInterval: 5000 });
  const decide = useMutation({ mutationFn: ({ id, ok }: any) => post(`/approvals/${id}/${ok ? "approve" : "reject"}`, {}), onSuccess: () => approvals.refetch() });
  const probe = useMutation({ mutationFn: (id: string) => post(`/integrations/${id}/probe`), onSuccess: () => integrations.refetch() });
  return <div className="space-y-4">
    <Card title="Pending approvals">{approvals.data?.length ? approvals.data.map((a: any) => <div key={a.id} className="flex items-center gap-2 py-1 text-sm"><span>{a.action} — {a.detail ?? a.taskId}</span><Button onClick={() => decide.mutate({ id: a.id, ok: true })}>Approve</Button><Button variant="danger" onClick={() => decide.mutate({ id: a.id, ok: false })}>Reject</Button></div>) : <p className="text-sm text-zinc-400">None pending.</p>}</Card>
    <Card title="Token usage & cost"><p className="text-sm">Input {metrics.data?.inputTokens ?? 0} · Output {metrics.data?.outputTokens ?? 0} · Cost ${metrics.data?.costUsd ?? 0} · Runs {metrics.data?.runs ?? 0} (completed {metrics.data?.completedRuns ?? 0}, failed {metrics.data?.failedRuns ?? 0})</p></Card>
    <Card title="Users (admins only)">{users.error ? <p className="text-sm text-zinc-400">Only admins can list users.</p> : <ul className="text-sm">{(users.data ?? []).map((u: any) => <li key={u.id}>{u.email} — <Badge>{u.role}</Badge></li>)}</ul>}</Card>
    <Card title="Integrations"><ul className="space-y-1 text-sm">{(integrations.data ?? []).map((i: any) => <li key={i.id} className="flex gap-2">{i.name} <Badge>{i.type}</Badge><Button variant="ghost" onClick={() => probe.mutate(i.id)}>Probe</Button></li>)}</ul>{!(integrations.data ?? []).length && <p className="text-sm text-zinc-400">No integrations configured. Create via API: POST /integrations {"{type,name,config:{endpoint}}"}</p>}</Card>
  </div>;
}

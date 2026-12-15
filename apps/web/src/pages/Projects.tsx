import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Avatar, Badge, Button, Card, EmptyState, Progress, Skeleton, shortId, statusTone, timeAgo } from "@ao/ui";
import { api, post, patch, del, useAuth } from "../lib/store";
import { Icon } from "../components/icons";
import { Loading, QueryError, Stat, eventDot } from "./shared";

function ProjectCard({ p, tasks }: { p: any; tasks: any[] }) {
  const qc = useQueryClient(); const { user } = useAuth();
  const [open, setOpen] = useState(false); const [email, setEmail] = useState(""); const [role, setRole] = useState("viewer"); const [msg, setMsg] = useState("");
  const members = useQuery({ queryKey: ["members", p.id], queryFn: () => api(`/projects/${p.id}/members`), enabled: open });
  const me = (members.data ?? []).find((m: any) => m.userId === user?.id);
  const canManage = user?.role === "admin" || me?.role === "admin";
  const invite = useMutation({ mutationFn: () => post(`/projects/${p.id}/invite`, { email, role }), onSuccess: (r: any) => { setMsg(r.existingUser ? `${email} joined the team` : `Invitation created for ${email} — share this code with them: ${r.inviteToken}`); setEmail(""); members.refetch(); }, onError: (e) => setMsg((e as Error).message) });
  const remove = useMutation({ mutationFn: (uid: string) => del(`/projects/${p.id}/members/${uid}`), onSuccess: () => members.refetch() });
  const setRoleM = useMutation({ mutationFn: ({ uid, role: r }: any) => patch(`/projects/${p.id}/members/${uid}`, { role: r }), onSuccess: () => members.refetch() });
  const done = tasks.filter((t: any) => t.status === "completed").length;
  return <Card><div className="flex items-center gap-3"><span className="rounded-xl bg-sky-500/15 p-2.5 text-sky-300"><Icon name="folder" className="h-5 w-5" /></span>
    <div className="min-w-0 flex-1"><p className="truncate font-semibold">{p.name}</p><p className="text-[11px] text-zinc-500">{tasks.length} tasks · {done} completed</p></div>
    <Button size="sm" variant="ghost" onClick={() => setOpen(!open)} aria-expanded={open}>Team</Button></div>
    <p className="mt-3 line-clamp-2 text-sm text-zinc-400">{p.description ?? "No description."}</p>
    <div className="mt-3"><Link to="/" search={{ projectId: p.id } as never} className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-300 hover:text-emerald-200">Open task board →</Link></div>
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
  const qc = useQueryClient(); const q = useQuery({ queryKey: ["projects"], queryFn: () => api("/projects") });
  const tasksQ = useQuery({ queryKey: ["tasks", false], queryFn: () => api("/tasks") }); const [name, setName] = useState("");
  const create = useMutation({ mutationFn: () => post("/projects", { name }), onSuccess: () => { setName(""); qc.invalidateQueries({ queryKey: ["projects"] }); } });
  return <div className="space-y-4"><Card title="New project" action={<span className="text-[11px] normal-case tracking-normal text-zinc-500">people + agents work here</span>}><form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
    <label className="flex-1">Project name<input className="mt-1.5" required placeholder="Core platform" value={name} onChange={(e) => setName(e.target.value)} aria-label="Project name" /></label>
    <Button type="submit" disabled={create.isPending} className="sm:w-auto"><Icon name="plus" className="h-4 w-4" />Create</Button></form>
    {create.error && <p className="mt-2 text-sm text-red-300">{(create.error as Error).message}</p>}</Card>
    {q.isLoading ? <Loading rows={2} /> : q.error ? <QueryError error={q.error} /> : !(q.data ?? []).length ? <EmptyState title="No projects yet" hint="Create your first project above — tasks and agents are grouped inside it, and your team joins from the Team button on each card." /> :
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{(q.data ?? []).map((p: any) => <ProjectCard key={p.id} p={p} tasks={(tasksQ.data ?? []).filter((t: any) => t.projectId === p.id)} />)}</div>}</div>;
}




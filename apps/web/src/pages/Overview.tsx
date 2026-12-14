import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Avatar, Badge, Button, Card, EmptyState, Progress, Skeleton, shortId, statusTone, timeAgo } from "@ao/ui";
import { api, post, patch, del, useAuth } from "../lib/store";
import { Icon } from "../components/icons";
import { Loading, QueryError, Stat, eventDot } from "./shared";

export function Overview() {
  const o = useQuery({ queryKey: ["overview"], queryFn: () => api("/overview"), refetchInterval: 5000 });
  const ev = useQuery({ queryKey: ["events"], queryFn: () => api("/events?limit=30"), refetchInterval: 5000 });
  const projs = useQuery({ queryKey: ["projects"], queryFn: () => api("/projects") });
  const qc = useQueryClient();
  const seed = useMutation({ mutationFn: () => post("/demo/seed", {}), onSuccess: () => { qc.invalidateQueries({ queryKey: ["overview"] }); qc.invalidateQueries({ queryKey: ["projects"] }); qc.invalidateQueries({ queryKey: ["tasks"] }); } });
  if (o.isLoading || !o.data) return <Loading rows={4} />; if (o.error) return <QueryError error={o.error} />;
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
      <div className="mt-4 border-t border-white/[0.07] pt-3">
        <Button size="sm" variant="outline" disabled={seed.isPending} onClick={() => seed.mutate()}>{seed.isPending ? "Loading…" : "Load demo data instead"}</Button>
        <span className="ml-2 text-xs text-zinc-500">Creates a sample project with example tasks.</span>
        {seed.data && <span className="ml-2 text-xs text-emerald-300">{seed.data.alreadySeeded ? "Demo data is already there ✓" : "Demo project created ✓"}</span>}
        {seed.error && <span className="ml-2 text-xs text-red-300">{(seed.error as Error).message}</span>}
      </div>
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


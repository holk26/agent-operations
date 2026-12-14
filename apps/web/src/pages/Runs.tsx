import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Avatar, Badge, Button, Card, EmptyState, Progress, Skeleton, shortId, statusTone, timeAgo } from "@ao/ui";
import { api, post, patch, del, useAuth } from "../lib/store";
import { Icon } from "../components/icons";
import { Loading, QueryError, Stat, eventDot } from "./shared";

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


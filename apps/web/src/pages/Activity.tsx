import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Avatar, Badge, Button, Card, EmptyState, Progress, Skeleton, shortId, statusTone, timeAgo } from "@ao/ui";
import { api, post, patch, del, useAuth } from "../lib/store";
import { Icon } from "../components/icons";
import { Loading, QueryError, Stat, eventDot } from "./shared";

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


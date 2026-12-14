import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Avatar, Badge, Button, Card, EmptyState, Progress, Skeleton, shortId, statusTone, timeAgo } from "@ao/ui";
import { api, post, patch, del, useAuth } from "../lib/store";
import { Icon } from "../components/icons";
import { Loading, QueryError, Stat, eventDot } from "./shared";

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


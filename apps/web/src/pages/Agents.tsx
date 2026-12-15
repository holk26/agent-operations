import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Avatar, Badge, Button, Card, EmptyState, Progress, Skeleton, shortId, statusTone, timeAgo } from "@ao/ui";
import { api, post, patch, del, useAuth } from "../lib/store";
import { Icon } from "../components/icons";
import { Loading, QueryError, Stat, eventDot } from "./shared";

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
      <p className="mt-2 leading-relaxed">An <strong className="text-zinc-200">agent</strong> is a small runner (sidecar) that runs on another computer (your PC, a VPS, a home server…). It connects <em>outward</em> to this platform over the internet, so you don't need to open any ports on that machine. Register it above, copy its token, and on that machine run:</p>
      <pre className="mt-2 overflow-x-auto rounded-xl border border-white/[0.08] bg-black/40 p-3 font-mono text-[11px] leading-relaxed text-zinc-200">{`AGENT_TOKEN=<paste-token-from-above> CONTROL_PLANE_URL=${typeof window !== "undefined" ? window.location.origin : "http://localhost:3000"} AGENT_COMMAND='hermes chat -Q -q "$TASK_PROMPT" --oneshot' pnpm --filter @ao/agent-sidecar-example start`}</pre>
      <p className="mt-2">Tasks assigned while the runner is offline stay <strong className="text-zinc-200">queued</strong> and are delivered automatically when the sidecar connects. On Linux you can install it as a user service with <code className="text-zinc-300">examples/agent-sidecar/install-systemd.sh</code>. Prefer MCP? See Settings → “Connect via MCP”.</p>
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
            <label>Runtime<select className="mt-1.5" value={form.runtimeType} onChange={(e) => setForm({ ...form, runtimeType: e.target.value })} aria-label="Runtime"><option>generic</option><option>hermes</option><option>claude-code</option><option>muse</option><option>custom</option></select></label>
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
      <div className="flex items-center gap-3 p-4 pb-3"><span className="relative"><Avatar name={a.name} /><span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-zinc-900 ${a.status === "online" || a.status === "working" ? "bg-emerald-400" : a.status === "idle" || (a.status === "offline" && a.currentRun?.status === "queued") ? "bg-amber-400" : "bg-red-400"}`} /></span>
        <div className="min-w-0 flex-1"><p className="truncate font-semibold">{a.name}</p><p className="truncate text-xs text-zinc-500">{a.host ?? a.environment ?? "—"}{a.version ? ` · v${a.version}` : ""}</p></div>
        <Badge tone={a.status === "offline" && a.currentRun?.status === "queued" ? "amber" : statusTone(a.status)} dot>{a.status === "offline" && a.currentRun?.status === "queued" ? "waiting for runner" : a.status}</Badge></div>
      <div className="space-y-2.5 px-4 pb-4 text-sm">
        <div className="flex items-center justify-between text-xs text-zinc-500"><span>Runtime</span><span className="font-mono text-zinc-300">{a.runtimeType}</span></div>
        <div className="flex items-center justify-between text-xs text-zinc-500"><span>Last heartbeat</span><span className="text-zinc-300">{timeAgo(a.lastHeartbeatAt)}</span></div>
        <div className="flex flex-wrap gap-1">{(a.capabilities ?? []).length ? a.capabilities.map((c: string) => <Badge key={c} tone="blue">{c}</Badge>) : <span className="text-xs text-zinc-600">No declared capabilities</span>}</div>
        {a.status === "offline" && <p className="rounded-lg border border-amber-400/20 bg-amber-500/5 px-2.5 py-1.5 text-xs text-amber-200/90">No runner connected{a.currentRun?.status === "queued" ? " — the queued task will run as soon as the sidecar starts." : " — start the sidecar on the agent's machine to bring it online."}</p>}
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


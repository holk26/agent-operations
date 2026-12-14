import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, RouterProvider, Link, Outlet, useLocation } from "@tanstack/react-router";
import { Avatar, Button } from "@ao/ui";
import { useAuth, api } from "./lib/store";
import { Overview, Agents, Tasks, Activity, Runs, Projects, Library, Settings } from "./pages";
import { Icon, BrandMark } from "./components/icons";
import "./index.css";
const qc = new QueryClient();
function Login() {
  const { set } = useAuth(); const [mode, setMode] = useState<"login" | "register">("login"); const [f, setF] = useState({ email: "", password: "", name: "" }); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) { e.preventDefault(); setErr(""); setBusy(true); try { const r = await api(mode === "login" ? "/auth/login" : "/auth/register", { method: "POST", body: JSON.stringify(f) }); set(r.user, r.accessToken); } catch (x: any) { setErr(x.message); } finally { setBusy(false); } }
  return <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
    <div className="pointer-events-none absolute -top-32 left-1/2 h-96 w-[42rem] -translate-x-1/2 rounded-full bg-emerald-500/[0.12] blur-3xl" aria-hidden />
    <section className="relative w-full max-w-sm rounded-3xl border border-white/10 bg-zinc-900/80 p-6 shadow-2xl backdrop-blur sm:p-8">
      <div className="mb-6 flex items-center gap-3"><BrandMark /><div><h1 className="text-lg font-bold leading-tight">Agent Operations</h1><p className="text-xs text-zinc-500">Control plane for distributed AI agents</p></div></div>
      <p className="mb-4 text-sm text-zinc-400">{mode === "register" ? "Create your account — the first user becomes admin." : "Sign in to your control plane."}</p>
      <form className="space-y-4" onSubmit={submit}>
        {mode === "register" && <label>Name<input className="mt-1.5" required autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>}
        <label>Email<input className="mt-1.5" type="email" required autoComplete="email" inputMode="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label>Password<input className="mt-1.5" type="password" required minLength={8} autoComplete={mode === "login" ? "current-password" : "new-password"} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        {err && <p role="alert" className="rounded-lg border border-red-400/25 bg-red-500/10 px-3 py-2 text-sm text-red-300">{err}</p>}
        <Button className="w-full" type="submit" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}</Button>
      </form>
      <button className="mt-4 w-full text-center text-sm font-medium text-emerald-300 hover:text-emerald-200" onClick={() => setMode(mode === "login" ? "register" : "login")}>{mode === "login" ? "No account? Register" : "Already registered? Sign in"}</button>
    </section></main>;
}
const NAV = [
  ["/", "Overview", "grid"], ["/agents", "Agents", "cpu"], ["/tasks", "Tasks", "kanban"],
  ["/activity", "Activity", "pulse"], ["/runs", "Runs", "play"], ["/projects", "Projects", "folder"], ["/library", "Library", "layers"], ["/settings", "Settings", "gear"],
] as const;
const TITLES: Record<string, [string, string]> = {
  "/": ["Overview", "What's happening across your agents and tasks"],
  "/agents": ["Agents", "Programs on other computers that do work for you"],
  "/tasks": ["Tasks", "Work you want done — by people or by agents"],
  "/activity": ["Activity", "Everything that happened, in order"],
  "/runs": ["Runs", "Each attempt by an agent to do a task"],
  "/projects": ["Projects", "Groups of people and agents working together"],
  "/library": ["Library", "Reusable skills and MCP servers your agents can fetch"],
  "/settings": ["Settings", "Your team, approvals, integrations and usage"],
};
function Shell() {
  const { user, clear, token } = useAuth(); const [live, setLive] = useState(false);
  const { pathname } = useLocation();
  const [title, subtitle] = TITLES[pathname] ?? ["Agent Operations", ""];
  useEffect(() => {
    const token = localStorage.getItem("ao-token"); if (!token) return;
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?token=${token}`);
    ws.onopen = () => { setLive(true); qc.invalidateQueries(); };
    ws.onmessage = () => qc.invalidateQueries();
    ws.onclose = () => setLive(false);
    return () => ws.close();
  }, [token]);
  const navLink = (to: string, label: string, icon: string, compact = false) => (
    <Link key={to} to={to as never} activeProps={{ className: "nav-active" }}
      className={`flex ${compact ? "w-full flex-col items-center justify-center gap-1 px-1 py-2 text-center text-[10px]" : "items-center gap-2.5 rounded-xl px-3 py-2 text-sm"} font-medium text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-100 [&.nav-active]:bg-emerald-500/15 [&.nav-active]:text-emerald-300`}>
      <Icon name={icon as never} className={compact ? "h-5 w-5" : "h-[18px] w-[18px] shrink-0"} />{label}
    </Link>
  );
  return <div className="min-h-dvh">
    {/* Desktop sidebar */}
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-white/[0.07] bg-zinc-950/95 lg:flex">
      <div className="flex items-center gap-3 px-5 pb-2 pt-5"><BrandMark /><div className="min-w-0"><p className="truncate text-sm font-bold leading-tight">Agent Operations</p><p className="text-[11px] text-zinc-500">Control plane</p></div></div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Primary">{NAV.map(([to, label, icon]) => navLink(to, label, icon))}</nav>
      <div className="border-t border-white/[0.07] p-3">
        <div className="flex items-center gap-2.5 rounded-xl px-2 py-1.5"><Avatar name={user?.name ?? user?.email ?? "?"} />
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{user?.name}</p><p className="truncate text-[11px] capitalize text-zinc-500">{user?.role}</p></div>
          <button onClick={() => { clear(); location.href = "/"; }} className="rounded-lg p-2 text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100" aria-label="Sign out" title="Sign out"><Icon name="logout" className="h-[18px] w-[18px]" /></button></div>
      </div>
    </aside>

    {/* Mobile top bar */}
    <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-white/[0.07] bg-zinc-950/90 px-4 py-3 backdrop-blur lg:hidden">
      <BrandMark className="h-8 w-8" /><span className="text-sm font-bold">Agent Operations</span>
      <span className="ml-auto flex items-center gap-2">
        <span className={`h-2 w-2 rounded-full ${live ? "bg-emerald-400" : "bg-zinc-600"}`} aria-label={live ? "Live connection" : "Offline"} />
        <Link to={"/settings" as never} className="rounded-lg p-2 text-zinc-400 hover:bg-white/[0.06]" aria-label="Settings"><Icon name="gear" className="h-5 w-5" /></Link>
        <button onClick={() => { clear(); location.href = "/"; }} className="rounded-lg p-2 text-zinc-400 hover:bg-white/[0.06]" aria-label="Sign out"><Icon name="logout" className="h-5 w-5" /></button>
      </span>
    </header>

    {/* Content */}
    <div className="lg:pl-60">
      <div className="mx-auto w-full max-w-[1400px] px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-10 lg:pt-8">
        <div className="mb-6 hidden items-end justify-between gap-4 lg:flex">
          <div><h1 className="text-2xl font-bold tracking-tight">{title}</h1><p className="mt-0.5 text-sm text-zinc-500">{subtitle}</p></div>
          <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${live ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-300" : "border-white/10 bg-white/[0.04] text-zinc-400"}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${live ? "animate-pulse bg-emerald-400" : "bg-zinc-500"}`} />{live ? "Live" : "Reconnecting…"}</span>
        </div>
        <h1 className="mb-5 text-xl font-bold tracking-tight lg:hidden">{title}</h1>
        <Outlet />
      </div>
    </div>

    {/* Mobile bottom navigation */}
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-white/[0.08] bg-zinc-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Primary mobile">
      <div className="grid grid-cols-7">{NAV.filter(([to]) => to !== "/settings").map(([to, label, icon]) => navLink(to, label, icon, true))}</div>
    </nav>
  </div>;
}
const rootRoute = createRootRoute({ component: Shell });
const mk = (path: string, comp: any) => createRoute({ getParentRoute: () => rootRoute, path, component: comp });
const routeTree = rootRoute.addChildren([mk("/", Overview), mk("/agents", Agents), mk("/tasks", Tasks), mk("/activity", Activity), mk("/runs", Runs), mk("/projects", Projects), mk("/library", Library), mk("/settings", Settings)]);
const router = createRouter({ routeTree });
declare module "@tanstack/react-router" { interface Register { router: typeof router } }
function App() { const { user } = useAuth(); return user ? <RouterProvider router={router} /> : <Login />; }
createRoot(document.getElementById("root")!).render(<React.StrictMode><QueryClientProvider client={qc}><App /></QueryClientProvider></React.StrictMode>);

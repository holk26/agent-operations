import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, RouterProvider, Link, Outlet } from "@tanstack/react-router";
import { Button } from "@ao/ui";
import { useAuth, api } from "./lib/store";
import { Overview, Agents, Tasks, Activity, Runs, Projects, Settings } from "./pages";
import "./index.css";
const qc = new QueryClient();
function Login() {
  const { set } = useAuth(); const [mode, setMode] = useState<"login" | "register">("login"); const [f, setF] = useState({ email: "", password: "", name: "" }); const [err, setErr] = useState("");
  async function submit(e: React.FormEvent) { e.preventDefault(); setErr(""); try { const r = await api(mode === "login" ? "/auth/login" : "/auth/register", { method: "POST", body: JSON.stringify(f) }); set(r.user, r.accessToken); } catch (x: any) { setErr(x.message); } }
  return <main className="mx-auto mt-24 max-w-sm rounded-2xl border border-white/10 bg-zinc-900 p-6"><h1 className="mb-1 text-xl font-bold">Agent Operations</h1><p className="mb-4 text-sm text-zinc-400">Control plane for distributed AI agents. First registered user becomes admin.</p>
    <form className="space-y-3" onSubmit={submit}>{mode === "register" && <><label>Name<input className="mt-1 w-full" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label></>}
      <label>Email<input className="mt-1 w-full" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
      <label>Password<input className="mt-1 w-full" type="password" required minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}<Button className="w-full" type="submit">{mode === "login" ? "Sign in" : "Create account"}</Button></form>
    <button className="mt-3 text-sm text-emerald-300" onClick={() => setMode(mode === "login" ? "register" : "login")}>{mode === "login" ? "No account? Register" : "Already registered? Sign in"}</button></main>;
}
const NAV = [["/", "Overview"], ["/agents", "Agents"], ["/tasks", "Tasks"], ["/activity", "Activity"], ["/runs", "Runs"], ["/projects", "Projects"], ["/settings", "Settings"]] as const;
function Shell() {
  const { user, clear } = useAuth(); const [live, setLive] = useState(false);
  useEffect(() => {
    const token = localStorage.getItem("ao-token"); if (!token) return;
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?token=${token}`);
    ws.onopen = () => { setLive(true); qc.invalidateQueries(); };
    ws.onmessage = () => qc.invalidateQueries();
    ws.onclose = () => setLive(false);
    return () => ws.close();
  }, []);
  return <div className="min-h-screen"><header className="sticky top-0 z-10 border-b border-white/10 bg-zinc-950/90 backdrop-blur"><div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 p-3">
    <strong className="mr-2">⚙ Agent Operations</strong><span className={`h-2 w-2 rounded-full ${live ? "bg-emerald-400" : "bg-zinc-600"}`} aria-label={live ? "live" : "offline"} />
    <nav className="flex flex-wrap gap-1">{NAV.map(([to, label]) => <Link key={to} to={to as never} className="rounded-lg px-3 py-1.5 text-sm text-zinc-300 hover:bg-white/10 [&.active]:bg-emerald-500 [&.active]:text-black" activeProps={{ className: "active" }}>{label}</Link>)}</nav>
    <span className="ml-auto text-sm text-zinc-400">{user?.email} ({user?.role})</span><Button variant="ghost" onClick={() => { clear(); location.href = "/"; }}>Sign out</Button></div></header>
    <main className="mx-auto max-w-7xl p-4"><Outlet /></main></div>;
}
const rootRoute = createRootRoute({ component: Shell });
const mk = (path: string, comp: any) => createRoute({ getParentRoute: () => rootRoute, path, component: comp });
const routeTree = rootRoute.addChildren([mk("/", Overview), mk("/agents", Agents), mk("/tasks", Tasks), mk("/activity", Activity), mk("/runs", Runs), mk("/projects", Projects), mk("/settings", Settings)]);
const router = createRouter({ routeTree });
declare module "@tanstack/react-router" { interface Register { router: typeof router } }
function App() { const { user } = useAuth(); return user ? <RouterProvider router={router} /> : <Login />; }
createRoot(document.getElementById("root")!).render(<React.StrictMode><QueryClientProvider client={qc}><App /></QueryClientProvider></React.StrictMode>);

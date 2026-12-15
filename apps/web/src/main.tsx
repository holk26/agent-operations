import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, RouterProvider, Link, Outlet, useLocation } from "@tanstack/react-router";
import { Avatar, Button } from "@ao/ui";
import { useAuth, api } from "./lib/store";
import { Overview, Agents, Tasks, Activity, Runs, Projects, Library, Settings } from "./pages";
import { Icon, BrandMark } from "./components/icons";
import { t, useLang, setLang, type I18nKey } from "./lib/i18n";
import "./index.css";
const qc = new QueryClient();
function Login() {
  useLang();
  const { set } = useAuth();
  const initialMode = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("token") ? "reset" : "login";
  const [mode, setMode] = useState<"login" | "register" | "forgot" | "reset">(initialMode as any);
  const [f, setF] = useState({ email: "", password: "", name: "" }); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [notice, setNotice] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(""); setNotice(""); setBusy(true);
    try {
      if (mode === "forgot") {
        await api("/auth/forgot", { method: "POST", body: JSON.stringify({ email: f.email }) });
        setNotice("If an account exists for that email, a reset link is on its way. (Without a mail server configured, the link appears in the server logs.)");
        return;
      }
      if (mode === "reset") {
        const token = new URLSearchParams(window.location.search).get("token");
        await api("/auth/reset", { method: "POST", body: JSON.stringify({ token, password: f.password }) });
        setNotice("Password changed ✓ Sign in with your new password."); setMode("login"); history.replaceState({}, "", window.location.pathname);
        return;
      }
      const r = await api(mode === "login" ? "/auth/login" : "/auth/register", { method: "POST", body: JSON.stringify(f) }); set(r.user, r.accessToken);
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  }
  return <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
    <div className="pointer-events-none absolute -top-32 left-1/2 h-96 w-[42rem] -translate-x-1/2 rounded-full bg-emerald-500/[0.12] blur-3xl" aria-hidden />
    <section className="relative w-full max-w-sm rounded-3xl border border-white/10 bg-zinc-900/80 p-6 shadow-2xl backdrop-blur sm:p-8">
      <div className="mb-6 flex items-center gap-3"><BrandMark /><div><h1 className="text-lg font-bold leading-tight">Agent Operations</h1><p className="text-xs text-zinc-500">{t("auth.tagline")}</p></div></div>
      <p className="mb-4 text-sm text-zinc-400">{mode === "register" ? t("auth.promptRegister") : mode === "forgot" ? t("auth.promptForgot") : mode === "reset" ? t("auth.promptReset") : t("auth.promptLogin")}</p>
      <form className="space-y-4" onSubmit={submit}>
        {mode === "register" && <label>{t("auth.name")}<input className="mt-1.5" required autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>}
        {mode !== "reset" && <label>{t("auth.email")}<input className="mt-1.5" type="email" required autoComplete="email" inputMode="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>}
        {mode !== "forgot" && <label>{mode === "reset" ? t("auth.newPassword") : t("auth.password")}<input className="mt-1.5" type="password" required minLength={8} autoComplete={mode === "login" ? "current-password" : "new-password"} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>}
        {err && <p role="alert" className="rounded-lg border border-red-400/25 bg-red-500/10 px-3 py-2 text-sm text-red-300">{err}</p>}
        {notice && <p role="status" className="rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">{notice}</p>}
        <Button className="w-full" type="submit" disabled={busy}>{busy ? t("auth.wait") : mode === "login" ? t("auth.signin") : mode === "register" ? t("auth.create") : mode === "forgot" ? t("auth.sendReset") : t("auth.setNew")}</Button>
      </form>
      {mode === "login" && <div className="mt-3 flex items-center justify-between text-sm">
        <button className="font-medium text-emerald-300 hover:text-emerald-200" onClick={() => setMode("register")}>{t("auth.noAccount")}</button>
        <button className="text-zinc-400 hover:text-zinc-200" onClick={() => setMode("forgot")}>{t("auth.forgot")}</button></div>}
      {mode === "register" && <button className="mt-3 w-full text-center text-sm font-medium text-emerald-300 hover:text-emerald-200" onClick={() => setMode("login")}>{t("auth.haveAccount")}</button>}
      {(mode === "forgot" || mode === "reset") && <button className="mt-3 w-full text-center text-sm font-medium text-emerald-300 hover:text-emerald-200" onClick={() => setMode("login")}>{t("auth.back")}</button>}
    </section></main>;
}
const NAV = [
  ["/", "nav.tasks", "kanban"], ["/projects", "nav.projects", "folder"], ["/activity", "nav.activity", "pulse"],
  ["/overview", "nav.overview", "grid"], ["/agents", "nav.agents", "cpu"],
  ["/runs", "nav.runs", "play"], ["/library", "nav.library", "layers"], ["/settings", "nav.settings", "gear"],
] as const;
const TITLES: Record<string, [string, string]> = {
  "/": ["title.tasks", "sub.tasks"],
  "/projects": ["title.projects", "sub.projects"],
  "/activity": ["title.activity", "sub.activity"],
  "/overview": ["title.overview", "sub.overview"],
  "/agents": ["title.agents", "sub.agents"],
  "/runs": ["title.runs", "sub.runs"],
  "/library": ["title.library", "sub.library"],
  "/settings": ["title.settings", "sub.settings"],
};
function LangToggle({ className = "" }: { className?: string }) {
  const lang = useLang();
  return <button onClick={() => setLang(lang === "en" ? "es" : "en")} className={`rounded-lg px-2 py-1.5 text-xs font-bold text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100 ${className}`} aria-label="Language / Idioma" title="Language / Idioma">{lang === "en" ? "ES" : "EN"}</button>;
}
function Shell() {
  const { user, clear, token } = useAuth(); const [live, setLive] = useState(false);
  const { pathname } = useLocation();
  const lang = useLang();
  const [tk, sk] = TITLES[pathname] ?? ["title.overview", "sub.overview"];
  const title = t(tk as I18nKey), subtitle = t(sk as I18nKey);
  void lang;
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
      <Icon name={icon as never} className={compact ? "h-5 w-5" : "h-[18px] w-[18px] shrink-0"} />{t(label as I18nKey)}
    </Link>
  );
  return <div className="min-h-dvh">
    {/* Desktop sidebar */}
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-white/[0.07] bg-zinc-950/95 lg:flex">
      <div className="flex items-center gap-3 px-5 pb-2 pt-5"><BrandMark /><div className="min-w-0"><p className="truncate text-sm font-bold leading-tight">Agent Operations</p><p className="text-[11px] text-zinc-500">{t("auth.tagline")}</p></div></div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Primary">{NAV.map(([to, label, icon]) => navLink(to, label, icon))}</nav>
      <div className="border-t border-white/[0.07] p-3">
        <div className="flex items-center gap-2.5 rounded-xl px-2 py-1.5"><Avatar name={user?.name ?? user?.email ?? "?"} />
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{user?.name}</p><p className="truncate text-[11px] capitalize text-zinc-500">{user?.role}</p></div>
          <LangToggle />
          <button onClick={() => { clear(); location.href = "/"; }} className="rounded-lg p-2 text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100" aria-label={t("auth.signout")} title={t("auth.signout")}><Icon name="logout" className="h-[18px] w-[18px]" /></button></div>
      </div>
    </aside>

    {/* Mobile top bar */}
    <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-white/[0.07] bg-zinc-950/90 px-4 py-3 backdrop-blur lg:hidden">
      <BrandMark className="h-8 w-8" /><span className="text-sm font-bold">Agent Operations</span>
      <span className="ml-auto flex items-center gap-2">
        <span className={`h-2 w-2 rounded-full ${live ? "bg-emerald-400" : "bg-zinc-600"}`} aria-label={live ? "Live connection" : "Offline"} />
        <Link to={"/settings" as never} className="rounded-lg p-2 text-zinc-400 hover:bg-white/[0.06]" aria-label="Settings"><Icon name="gear" className="h-5 w-5" /></Link>
        <LangToggle />
        <button onClick={() => { clear(); location.href = "/"; }} className="rounded-lg p-2 text-zinc-400 hover:bg-white/[0.06]" aria-label={t("auth.signout")}><Icon name="logout" className="h-5 w-5" /></button>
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
const routeTree = rootRoute.addChildren([mk("/", Tasks), mk("/overview", Overview), mk("/agents", Agents), mk("/tasks", Tasks), mk("/activity", Activity), mk("/runs", Runs), mk("/projects", Projects), mk("/library", Library), mk("/settings", Settings)]);
const router = createRouter({ routeTree });
declare module "@tanstack/react-router" { interface Register { router: typeof router } }
function App() { const { user } = useAuth(); return user ? <RouterProvider router={router} /> : <Login />; }
createRoot(document.getElementById("root")!).render(<React.StrictMode><QueryClientProvider client={qc}><App /></QueryClientProvider></React.StrictMode>);

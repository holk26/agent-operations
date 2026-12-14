import { create } from "zustand";
type User = { id: string; email: string; name: string; role: string };
export const useAuth = create<{ user: User | null; token: string | null; set: (u: User, t: string) => void; clear: () => void }>((set) => ({
  user: JSON.parse(localStorage.getItem("ao-user") ?? "null"), token: localStorage.getItem("ao-token"),
  set: (u, t) => { localStorage.setItem("ao-user", JSON.stringify(u)); localStorage.setItem("ao-token", t); set({ user: u, token: t }); },
  clear: () => { localStorage.removeItem("ao-user"); localStorage.removeItem("ao-token"); set({ user: null, token: null }); },
}));
type RefreshResult = { status: "ok"; token: string } | { status: "dead" } | { status: "transient"; message: string };
let refreshInFlight: Promise<RefreshResult> | null = null;
async function tryRefresh(): Promise<RefreshResult> {
  if (!refreshInFlight) {
    const p = (async (): Promise<RefreshResult> => {
    let lastErr = "network error";
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await fetch("/api/auth/refresh", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
        if (r.ok) {
          const b = await r.json().catch(() => ({}));
          if (b.accessToken) { useAuth.getState().set(b.user, b.accessToken); return { status: "ok", token: b.accessToken as string }; }
          lastErr = "refresh response without token";
        } else if (r.status === 401 || r.status === 403 || r.status === 404) {
          return { status: "dead" };
        } else {
          lastErr = `HTTP ${r.status}`;
        }
      } catch (e) { lastErr = (e as Error).message; }
      await new Promise((res) => setTimeout(res, 300));
    }
    return { status: "transient", message: lastErr };
    })();
    refreshInFlight = p;
    void p.finally(() => { if (refreshInFlight === p) refreshInFlight = null; });
  }
  return refreshInFlight;
}
async function doFetch(path: string, init: RequestInit, token: string | null) {
  // Only declare a JSON body when there is one — Fastify rejects
  // content-type: application/json with an empty body (e.g. DELETE).
  const headers: Record<string, string> = { ...(init.body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...((init.headers ?? {}) as Record<string, string>) };
  return fetch(`/api${path}`, { ...init, headers });
}
export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  let token = localStorage.getItem("ao-token");
  let res = await doFetch(path, init, token);
  if (res.status === 401 && token && !path.startsWith("/auth/")) {
    const current = localStorage.getItem("ao-token");
    if (current && current !== token) { token = current; res = await doFetch(path, init, token); }
    else { const r = await tryRefresh();
    if (r.status === "ok") { token = r.token; res = await doFetch(path, init, token); }
    else if (r.status === "dead") { localStorage.removeItem("ao-token"); localStorage.removeItem("ao-user"); location.reload(); return {} as T; }
    else { throw new Error(`Session refresh failed (${r.message}) — please retry`); }
    }
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body as T;
}
export const post = (p: string, b?: unknown) => api(p, { method: "POST", body: JSON.stringify(b ?? {}) });
export const patch = (p: string, b?: unknown) => api(p, { method: "PATCH", body: JSON.stringify(b ?? {}) });
export const del = (p: string) => api(p, { method: "DELETE" });

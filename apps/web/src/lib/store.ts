import { create } from "zustand";
type User = { id: string; email: string; name: string; role: string };
export const useAuth = create<{ user: User | null; token: string | null; set: (u: User, t: string) => void; clear: () => void }>((set) => ({
  user: JSON.parse(localStorage.getItem("ao-user") ?? "null"), token: localStorage.getItem("ao-token"),
  set: (u, t) => { localStorage.setItem("ao-user", JSON.stringify(u)); localStorage.setItem("ao-token", t); set({ user: u, token: t }); },
  clear: () => { localStorage.removeItem("ao-user"); localStorage.removeItem("ao-token"); set({ user: null, token: null }); },
}));
export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem("ao-token");
  const res = await fetch(`/api${path}`, { ...init, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401 && token) { localStorage.removeItem("ao-token"); localStorage.removeItem("ao-user"); location.reload(); return body as T; }
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body as T;
}
export const post = (p: string, b?: unknown) => api(p, { method: "POST", body: JSON.stringify(b ?? {}) });
export const patch = (p: string, b?: unknown) => api(p, { method: "PATCH", body: JSON.stringify(b ?? {}) });

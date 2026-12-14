import type { ButtonHTMLAttributes, ReactNode } from "react";
export function Button({ variant = "primary", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" }) {
  const cls = variant === "primary" ? "bg-emerald-500 text-black hover:bg-emerald-400" : variant === "danger" ? "bg-red-600 text-white hover:bg-red-500" : "bg-white/10 text-zinc-100 hover:bg-white/20";
  return <button {...props} className={`${cls} rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${props.className ?? ""}`} />;
}
export function Card({ children, title }: { children: ReactNode; title?: string }) {
  return <section className="rounded-2xl border border-white/10 bg-zinc-900/80 p-4"><h3 className="mb-2 text-sm font-semibold text-zinc-300">{title}</h3>{children}</section>;
}
export function Badge({ children, tone = "zinc" }: { children: ReactNode; tone?: string }) {
  const map: Record<string, string> = { green: "bg-emerald-500/20 text-emerald-300", red: "bg-red-500/20 text-red-300", amber: "bg-amber-500/20 text-amber-300", blue: "bg-sky-500/20 text-sky-300", zinc: "bg-white/10 text-zinc-300" };
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs ${map[tone] ?? map.zinc}`}>{children}</span>;
}
export function statusTone(s: string) { if (["online", "completed", "running", "in_progress"].includes(s)) return "green"; if (["failed", "cancelled", "blocked", "offline", "disabled"].includes(s)) return "red"; if (["working", "dispatched", "acknowledged", "pending_approval", "in_review"].includes(s)) return "amber"; return "zinc"; }

import type { ButtonHTMLAttributes, ReactNode } from "react";
export function Button({ variant = "primary", size = "md", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" | "outline"; size?: "sm" | "md" }) {
  const base = "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-medium transition-colors disabled:pointer-events-none disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-emerald-400";
  const sz = size === "sm" ? "px-2.5 py-1.5 text-xs min-h-9" : "px-3.5 py-2 text-sm min-h-10";
  const cls = variant === "primary" ? "bg-emerald-500 text-emerald-950 hover:bg-emerald-400 shadow-[0_0_0_1px_rgba(16,185,129,.35),0_4px_14px_-6px_rgba(16,185,129,.6)]"
    : variant === "danger" ? "bg-red-600/90 text-white hover:bg-red-500"
    : variant === "outline" ? "border border-white/12 bg-white/[0.03] text-zinc-100 hover:bg-white/[0.08]"
    : "bg-white/[0.06] text-zinc-200 hover:bg-white/[0.11]";
  return <button {...props} className={`${base} ${sz} ${cls} ${props.className ?? ""}`} />;
}
export function Card({ children, title, action, className = "" }: { children: ReactNode; title?: string; action?: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-white/[0.07] bg-zinc-900/70 shadow-[0_1px_0_rgba(255,255,255,.03)_inset] p-4 sm:p-5 ${className}`}>
    {(title || action) && <header className="mb-3 flex items-center justify-between gap-2"><h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">{title}</h3>{action}</header>}
    {children}</section>;
}
const TONES: Record<string, string> = { green: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/25", red: "bg-red-500/15 text-red-300 ring-red-400/25", amber: "bg-amber-500/15 text-amber-300 ring-amber-400/25", blue: "bg-sky-500/15 text-sky-300 ring-sky-400/25", violet: "bg-violet-500/15 text-violet-300 ring-violet-400/25", zinc: "bg-white/[0.07] text-zinc-300 ring-white/10" };
export function Badge({ children, tone = "zinc", dot = false }: { children: ReactNode; tone?: string; dot?: boolean }) {
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${TONES[tone] ?? TONES.zinc}`}>{dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}{children}</span>;
}
export function Progress({ value = 0, tone = "bg-emerald-400" }: { value?: number; tone?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return <div className="h-1.5 w-full min-w-0 overflow-hidden rounded-full bg-white/[0.07]" role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}><div className={`h-full rounded-full transition-all ${tone}`} style={{ width: `${v}%` }} /></div>;
}
export function Skeleton({ className = "h-4 w-full" }: { className?: string }) { return <div className={`animate-pulse rounded-lg bg-white/[0.06] ${className}`} />; }
export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return <div className="flex flex-col items-center gap-1 rounded-xl border border-dashed border-white/10 px-4 py-8 text-center"><p className="text-sm font-medium text-zinc-300">{title}</p>{hint && <p className="text-xs text-zinc-500">{hint}</p>}</div>;
}
export function Avatar({ name, tone = "bg-emerald-500/20 text-emerald-300" }: { name: string; tone?: string }) {
  const initials = name.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "?";
  return <span className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold ring-1 ring-inset ring-white/10 ${tone}`} aria-hidden>{initials}</span>;
}
export function statusTone(s: string) { if (["online", "completed", "running", "in_progress"].includes(s)) return "green"; if (["failed", "cancelled", "blocked", "offline", "disabled"].includes(s)) return "red"; if (["working", "dispatched", "acknowledged", "pending_approval", "in_review"].includes(s)) return "amber"; return "zinc"; }
export function timeAgo(iso?: string | null): string {
  if (!iso) return "never";
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 10) return "just now"; if (s < 60) return `${s}s ago`; const m = Math.floor(s / 60); if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60); if (h < 24) return `${h}h ago`; return `${Math.floor(h / 24)}d ago`;
}
export function shortId(id: string) { return id.length > 12 ? `${id.slice(0, 8)}…` : id; }

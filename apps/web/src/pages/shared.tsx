import { Card, Skeleton } from "@ao/ui";
import { Icon } from "../components/icons";
export function Loading({ rows = 3 }: { rows?: number }) { return <div className="space-y-3">{Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>; }
export function QueryError({ error }: { error: unknown }) { return <p role="alert" className="rounded-xl border border-red-400/25 bg-red-500/10 px-4 py-3 text-sm text-red-300">{(error as Error).message}</p>; }
export function Stat({ label, value, icon, accent }: { label: string; value: number | string; icon: string; accent?: string }) {
  return <Card className="!p-4"><div className="flex items-start justify-between"><div><div className="tnum text-[26px] font-bold leading-none">{value}</div><div className="mt-1.5 text-xs text-zinc-500">{label}</div></div>
    <span className={`rounded-lg p-2 ${accent ?? "bg-white/[0.06] text-zinc-300"}`}><Icon name={icon as never} className="h-4 w-4" /></span></div></Card>;
}
export const eventDot = (t: string) => t.startsWith("agent.") ? "bg-sky-400" : t.startsWith("approval") ? "bg-violet-400" : t.includes("failed") ? "bg-red-400" : t.includes("completed") ? "bg-emerald-400" : "bg-zinc-500";


import type { SVGProps } from "react";
const P: Record<string, string> = {
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z",
  cpu: "M6 6h12v12H6zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4",
  kanban: "M5 3h4v18H5zM11 3h4v10h-4zM17 3h4v14h-4z",
  pulse: "M3 12h4l2.5-6 4 12L16 12h5",
  play: "M7 4l13 8-13 8z",
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1c.6.5 1.3 1 2 1.2L10 21h4l.5-2.6c.7-.2 1.4-.7 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z",
  logout: "M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3M16 17l5-5-5-5M21 12H9",
  plus: "M12 5v14M5 12h14",
  x: "M6 6l12 12M18 6L6 18",
  check: "M4 12.5l5 5L20 6.5",
  alert: "M12 3L2 21h20zM12 10v5M12 18.5v.5",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  layers: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
  zap: "M13 2L4 14h6l-1 8 9-12h-6z",
  shield: "M12 3l7 3v5c0 5-3.2 8.4-7 10-3.8-1.6-7-5-7-10V6zM9 12l2 2 4-4",
  home: "M3 11l9-8 9 8M5 9.5V21h14V9.5",
  copy: "M9 9h11v11H9zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1",
};
export function Icon({ name, className = "h-5 w-5", ...props }: { name: keyof typeof P } & SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden {...props}><path d={P[name]} /></svg>;
}
export function BrandMark({ className = "h-9 w-9" }: { className?: string }) {
  return <span className={`inline-flex items-center justify-center rounded-xl bg-emerald-500 text-emerald-950 shadow-[0_6px_18px_-6px_rgba(16,185,129,.8)] ${className}`} aria-hidden><Icon name="cpu" className="h-5 w-5" /></span>;
}

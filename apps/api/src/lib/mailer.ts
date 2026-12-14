import { eq } from "drizzle-orm";
import { projectMembers, users } from "@ao/database";
import type { Ctx } from "./context.js";

export interface SentEmail { to: string; subject: string; text: string; mode: string; at: string }
/** In-memory outbox for log-only mode (also inspected by tests). Capped. */
export const sentEmails: SentEmail[] = [];

export async function sendEmail(ctx: Ctx, mail: { to: string; subject: string; text: string }): Promise<{ delivered: boolean; mode: string }> {
  const apiKey = ctx.env.RESEND_API_KEY;
  if (apiKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({ from: ctx.env.MAIL_FROM ?? "Agent Operations <onboarding@resend.dev>", to: [mail.to], subject: mail.subject, text: mail.text }),
      });
      if (res.ok) return { delivered: true, mode: "resend" };
      console.error(`[mail] Resend HTTP ${res.status} for to=${mail.to}`);
      return { delivered: false, mode: "resend-error" };
    } catch (e) { console.error("[mail] Resend failed", e); return { delivered: false, mode: "resend-error" }; }
  }
  // No provider configured: log-only delivery (self-hosted dev). The platform
  // keeps working; reset links are visible in server logs to the operator.
  sentEmails.push({ ...mail, mode: "log-only", at: new Date().toISOString() });
  if (sentEmails.length > 100) sentEmails.splice(0, sentEmails.length - 100);
  console.info(`[mail:log-only] to=${mail.to} subject="${mail.subject}"\n${mail.text}`);
  return { delivered: false, mode: "log-only" };
}

/** Email all project admins/operators (best effort, never throws). */
export async function notifyProjectUsers(ctx: Ctx, projectId: string, subject: string, text: string): Promise<void> {
  try {
    const db: any = ctx.db;
    const ms = await db.select().from(projectMembers).where(eq(projectMembers.projectId, projectId));
    const ids = ms.filter((m: any) => m.role === "admin" || m.role === "operator").map((m: any) => m.userId);
    if (!ids.length) return;
    const us = await db.select().from(users);
    for (const u of us.filter((x: any) => ids.includes(x.id))) await sendEmail(ctx, { to: u.email, subject, text }).catch(() => {});
  } catch { /* best effort */ }
}

export async function emailMode(ctx: Ctx): Promise<string> { return ctx.env.RESEND_API_KEY ? "resend" : "log-only"; }

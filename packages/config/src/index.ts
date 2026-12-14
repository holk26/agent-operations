import { z } from "zod";
export const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default("0.0.0.0"),
  DATABASE_URL: z.string().min(1).default("pglite://memory"),
  REDIS_URL: z.string().optional().transform((v) => (v && v.trim() ? v : undefined)),
  JWT_SECRET: z.string().min(16).default("dev-secret-change-me-please-1234"),
  AGENT_TOKEN_PEPPER: z.string().min(8).default("dev-pepper-change-me"),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  LOG_LEVEL: z.string().default("info"),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().optional(),
  // Email: set RESEND_API_KEY to deliver via Resend; without it mail is log-only (dev)
  RESEND_API_KEY: z.string().optional(),
  METRICS_TOKEN: z.string().optional(),
  STORAGE_DIR: z.string().optional(),
  ATTACHMENT_MAX_MB: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  MAIL_FROM: z.string().optional(),
  EMBED_WORKER: z.enum(["0", "1"]).default("1"),
  // "open" anyone can register; "closed" registration needs a project invitation (first admin always allowed)
  ALLOW_REGISTRATION: z.enum(["open", "closed"]).default("open"),
  // Set to "true" only behind a trusted reverse proxy (correct client IPs for rate limiting)
  TRUST_PROXY: z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
  // heartbeats older than this (seconds) => offline
  AGENT_OFFLINE_AFTER_SEC: z.coerce.number().int().positive().default(45),
  RUN_TIMEOUT_SEC: z.coerce.number().int().positive().default(1800),
});
export type Env = z.infer<typeof EnvSchema>;
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // Load a local .env file (if present) so `pnpm dev` and friends honor it
  // without extra tooling. Real environment variables always win.
  if (source === process.env) { try { process.loadEnvFile(); } catch { /* no .env file: defaults apply */ } }
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) throw new Error(`Invalid environment: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  return parsed.data;
}

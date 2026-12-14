#!/usr/bin/env node
// One command for local development: API + dashboard together.
// Reads .env automatically (see packages/config). Ctrl-C stops both.
import { spawn } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const procs = [];
function start(name, cmd, args, cwd) {
  const p = spawn(cmd, args, { cwd: join(root, cwd), stdio: ["ignore", "pipe", "pipe"], env: process.env });
  procs.push(p);
  const tag = `[${name}] `;
  p.stdout.on("data", (d) => process.stdout.write(d.toString().split("\n").map((l) => (l ? tag + l : l)).join("\n") + (d.toString().endsWith("\n") ? "" : "\n")));
  p.stderr.on("data", (d) => process.stderr.write(d.toString().split("\n").map((l) => (l ? tag + l : l)).join("\n") + (d.toString().endsWith("\n") ? "" : "\n")));
  p.on("exit", (code) => { if (code !== null && code !== 0) { console.error(`${tag}exited with code ${code}`); shutdown(code); } });
  return p;
}
function shutdown(code = 0) { for (const p of procs) { try { p.kill("SIGINT"); } catch {} } setTimeout(() => process.exit(code), 300); }
process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

start("api", join(root, "apps/api/node_modules/.bin/tsx"), ["src/index.ts"], "apps/api");
start("web", join(root, "apps/web/node_modules/.bin/vite"), ["--host", "127.0.0.1", "--port", process.env.WEB_PORT || "5173"], "apps/web");
console.log("[dev] API on http://localhost:3000 · Dashboard on http://localhost:5173 — Ctrl-C to stop");
await new Promise(() => {});

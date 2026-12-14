import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { drizzle as pgliteDrizzle, type PgliteDatabase } from "drizzle-orm/pglite";
import { PGlite } from "@electric-sql/pglite";
import * as schema from "./schema.js";
export type Db = NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema>;
export interface DbHandle { db: Db; kind: "pg" | "pglite"; pool?: Pool; pglite?: PGlite; close(): Promise<void>; exec(sql: string): Promise<void>; query<T = any>(sql: string): Promise<T[]>; }
const MIGRATIONS_SQL = `CREATE EXTENSION IF NOT EXISTS pgcrypto;` + "\n" + "__MIGRATION_BODY__";
export async function createDb(url: string): Promise<DbHandle> {
  if (url.startsWith("pglite://")) {
    const dataDir = url.replace("pglite://", "");
    if (dataDir && dataDir !== "memory") { const { mkdirSync } = await import("node:fs"); mkdirSync(dataDir, { recursive: true }); }
    const client = dataDir && dataDir !== "memory" ? new PGlite(dataDir) : new PGlite();
    await client.waitReady;
    const db = pgliteDrizzle(client, { schema });
    return { db, kind: "pglite", pglite: client, async exec(sql: string) { await client.exec(sql); }, async query(sql: string) { const r = await client.query(sql); return (r as any).rows ?? r; }, async close() { await client.close(); } };
  }
  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool, { schema });
  return { db, kind: "pg", pool, async exec(sql: string) { await pool.query(sql); }, async query(sql: string) { const r = await pool.query(sql); return r.rows; }, async close() { await pool.end(); } };
}
export { MIGRATIONS_SQL };

import { createHash, randomBytes, scrypt, timingSafeEqual, createHmac } from "node:crypto";
import { promisify } from "node:util";
const scryptAsync = promisify(scrypt);
export async function hashPassword(pw: string): Promise<string> { const salt = randomBytes(16).toString("hex"); const dk = (await scryptAsync(pw, salt, 64)) as Buffer; return `${salt}:${dk.toString("hex")}`; }
export async function verifyPassword(pw: string, stored: string): Promise<boolean> { const [salt, hash] = stored.split(":"); if (!salt || !hash) return false; const dk = (await scryptAsync(pw, salt, 64)) as Buffer; const a = Buffer.from(hash, "hex"); return a.length === dk.length && timingSafeEqual(a, dk); }
export function hashToken(token: string, pepper: string): string { return createHash("sha256").update(`${pepper}:${token}`).digest("hex"); }
export function newToken(bytes = 32): string { return randomBytes(bytes).toString("base64url"); }
const b64u = (s: string | Buffer) => Buffer.from(s).toString("base64url");
export function signJwt(payload: Record<string, unknown>, secret: string, ttlSec = 900): string {
  const head = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" })); const now = Math.floor(Date.now() / 1000);
  const body = b64u(JSON.stringify({ ...payload, iat: now, exp: now + ttlSec }));
  const sig = createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}
export function verifyJwt<T = any>(token: string, secret: string): T {
  const [head, body, sig] = token.split("."); if (!head || !body || !sig) throw new Error("malformed token");
  const expect = createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url");
  if (sig.length !== expect.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) throw new Error("bad signature");
  const payload = JSON.parse(Buffer.from(body, "base64url").toString()) as any;
  if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) throw new Error("token expired");
  return payload as T;
}

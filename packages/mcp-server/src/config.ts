export type McpMode = "user" | "agent";
export interface McpConfig {
  platformUrl: string;
  token: string;
  mode: McpMode;
  transport: "stdio" | "http";
  port: number;
  httpToken?: string;
}
/** A JWT (user session) contains two dots; agent tokens are opaque base64url. */
export function detectMode(token: string, override?: string): McpMode {
  if (override === "user" || override === "agent") return override;
  return token.split(".").length === 3 ? "user" : "agent";
}
export function loadConfig(env: NodeJS.ProcessEnv = process.env): McpConfig {
  if (env === process.env) { try { process.loadEnvFile(); } catch { /* optional */ } }
  const token = env.AGENT_OPERATIONS_TOKEN ?? env.MCP_TOKEN ?? "";
  if (!token) throw new Error("AGENT_OPERATIONS_TOKEN is required (user JWT for operator tools, agent token for agent tools)");
  const transport = env.MCP_TRANSPORT === "http" || process.argv.includes("--http") ? "http" : "stdio";
  return {
    platformUrl: (env.PLATFORM_URL ?? env.AGENT_OPERATIONS_URL ?? "http://localhost:3000").replace(/\/$/, ""),
    token,
    mode: detectMode(token, env.MCP_MODE),
    transport,
    port: Number(env.MCP_PORT ?? 3100),
    httpToken: env.MCP_HTTP_TOKEN || undefined,
  };
}

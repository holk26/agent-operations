#!/usr/bin/env node
import { createServer } from "node:http";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { loadConfig } from "./config.js";
import { PlatformClient } from "./client.js";
import { buildMcpServer } from "./server.js";

const cfg = loadConfig();
const client = new PlatformClient({ baseUrl: cfg.platformUrl, token: cfg.token });

if (cfg.transport === "stdio") {
  const server = buildMcpServer(client, cfg.mode);
  await server.connect(new StdioServerTransport());
  console.error(`[agent-operations-mcp] stdio mode=${cfg.mode} platform=${cfg.platformUrl}`);
} else {
  const http = createServer(async (req, res) => {
    if (req.url === "/health") { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ status: "ok", mode: cfg.mode })); return; }
    if (req.url?.startsWith("/mcp")) {
      if (cfg.httpToken && req.headers.authorization !== `Bearer ${cfg.httpToken}`) { res.writeHead(401, { "content-type": "application/json" }); res.end(JSON.stringify({ error: "unauthorized" })); return; }
      const server = buildMcpServer(client, cfg.mode);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on("close", () => { transport.close().catch(() => {}); server.close().catch(() => {}); });
      await server.connect(transport);
      await transport.handleRequest(req, res);
      return;
    }
    res.writeHead(404, { "content-type": "application/json" }); res.end(JSON.stringify({ error: "not found" }));
  });
  http.listen(cfg.port, () => console.error(`[agent-operations-mcp] http mode=${cfg.mode} platform=${cfg.platformUrl} listening on :${cfg.port}/mcp`));
}

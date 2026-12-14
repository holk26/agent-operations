import { buildApp } from "./app.js";
import { loadEnv } from "@ao/config";
import { initTelemetry } from "./lib/telemetry.js";
const env = loadEnv();
await initTelemetry(env.OTEL_EXPORTER_OTLP_ENDPOINT);
const { app } = await buildApp({ env });
const port = Number(env.API_PORT ?? 3000);
await app.listen({ port, host: env.HOST });
console.log(`agent-operations api listening on ${env.HOST}:${port}`);

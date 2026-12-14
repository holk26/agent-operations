import { trace, type Tracer } from "@opentelemetry/api";
export function tracer(): Tracer { return trace.getTracer("agent-operations-api"); }
/** Enables OTLP tracing when OTEL_EXPORTER_OTLP_ENDPOINT is set; otherwise the
 *  API tracer is a no-op and the platform logs with structured Pino JSON. */
export async function initTelemetry(endpoint?: string): Promise<boolean> {
  if (!endpoint) return false;
  const [{ NodeSDK }, { getNodeAutoInstrumentations }, { OTLPTraceExporter }] = await Promise.all([
    import("@opentelemetry/sdk-node"), import("@opentelemetry/auto-instrumentations-node"), import("@opentelemetry/exporter-trace-otlp-http"),
  ]);
  const sdk = new NodeSDK({ traceExporter: new OTLPTraceExporter({ url: endpoint.replace(/\/$/, "") + "/v1/traces" }), instrumentations: [getNodeAutoInstrumentations()] });
  sdk.start();
  process.on("SIGTERM", () => { sdk.shutdown().catch(() => {}); });
  return true;
}

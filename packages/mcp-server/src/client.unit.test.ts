import { describe, it, expect, vi } from "vitest";
import { PlatformClient } from "./client.js";

function mockFetch(body: unknown, init: { status?: number; contentType?: string | null } = {}) {
  const headers = new Headers();
  if (init.contentType !== null) headers.set("content-type", init.contentType ?? "application/json");
  return vi.fn(async () => ({
    ok: (init.status ?? 200) < 300,
    status: init.status ?? 200,
    headers,
    json: async () => body,
  })) as unknown as typeof fetch;
}

describe("PlatformClient", () => {
  it("returns parsed JSON on success", async () => {
    const c = new PlatformClient({ baseUrl: "http://platform.test/api/", token: "t", fetchImpl: mockFetch([{ id: "r1" }]) });
    expect(await c.listMyRuns()).toEqual([{ id: "r1" }]);
  });

  it("fails loudly with an /api hint when the web SPA returns HTML instead of JSON", async () => {
    const c = new PlatformClient({ baseUrl: "https://ops.example.com", token: "t", fetchImpl: mockFetch("<html></html>", { contentType: "text/html; charset=utf-8" }) });
    await expect(c.listMyRuns()).rejects.toThrow(/Expected JSON.*text\/html.*set PLATFORM_URL to/);
  });

  it("throws instead of swallowing malformed JSON bodies", async () => {
    const f = vi.fn(async () => new Response("not-json", { status: 200, headers: { "content-type": "application/json" } }));
    const c = new PlatformClient({ baseUrl: "http://platform.test/api", token: "t", fetchImpl: f });
    await expect(c.listSkills()).rejects.toThrow(/Invalid JSON response.*HTTP 200/);
  });

  it("surfaces API error messages", async () => {
    const c = new PlatformClient({ baseUrl: "http://platform.test/api", token: "t", fetchImpl: mockFetch({ error: "Invalid token" }, { status: 401 }) });
    await expect(c.listMyRuns()).rejects.toThrow("Invalid token");
  });
});

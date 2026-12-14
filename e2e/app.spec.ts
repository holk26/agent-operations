import { test, expect } from "@playwright/test";
test("register, create project, register agent, create task", async ({ page }) => {
  await page.goto("/");
  await page.getByText("No account? Register").click();
  await page.getByLabel("Name", { exact: true }).fill("E2E Admin");
  await page.getByLabel("Email").fill(`e2e-${Date.now()}@test.local`);
  await page.getByLabel("Password").fill("password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Overview" }).first()).toBeVisible({ timeout: 15000 });
  // Projects
  await page.getByRole("link", { name: "Projects" }).click();
  await page.getByLabel("Project name").fill("E2E Project");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("E2E Project").first()).toBeVisible();
  // Agents
  await page.getByRole("link", { name: "Agents" }).click();
  await page.getByRole("button", { name: "Register agent" }).click();
  await page.getByLabel("Agent name").fill("e2e-agent");
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await expect(page.getByText(/Agent token \(shown once\)/)).toBeVisible();
  // Disable the agent from the UI (admins only), then re-enable it
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: /Disable agent/ }).click();
  await expect(page.getByText("disabled").first()).toBeVisible();
  await page.getByRole("button", { name: /Enable agent/ }).click();
  await expect(page.getByText("disabled")).toHaveCount(0);
  // Tasks
  await page.getByRole("link", { name: "Tasks" }).click();
  await page.getByRole("button", { name: "New task" }).click();
  await page.getByLabel("Task title").fill("Ship it");
  await page.getByRole("button", { name: "Create task" }).click();
  await expect(page.getByText("Ship it")).toBeVisible();
  // MCP configuration panel generates a ready-to-copy config
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByText("Connect via MCP")).toBeVisible();
  await page.getByLabel("Access token").fill("mcp-ui-test-token");
  await expect(page.getByText(/"agent-operations"/).first()).toBeVisible();
  await expect(page.getByText(/"command": ".\/node_modules\/.bin\/tsx"/).first()).toBeVisible();
  await expect(page.getByText(/Detected mode:/)).toBeVisible();
  // Central Library: seeded skills and MCP servers are discoverable
  await page.getByRole("link", { name: "Library" }).click();
  await expect(page.getByText("Code review").first()).toBeVisible();
  await page.getByRole("tab", { name: "MCP servers" }).click();
  await expect(page.getByText("Filesystem").first()).toBeVisible();
});

test("expired access token is silently refreshed via cookie", async ({ page }) => {
  const { createHmac } = await import("node:crypto");
  await page.goto("/");
  await page.getByText("No account? Register").click();
  await page.getByLabel("Name", { exact: true }).fill("Refresh User");
  await page.getByLabel("Email").fill(`refresh-${Date.now()}@test.local`);
  await page.getByLabel("Password").fill("password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Overview" }).first()).toBeVisible({ timeout: 15000 });
  const user = await page.evaluate(() => JSON.parse(localStorage.getItem("ao-user")!));
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = b64({ alg: "HS256", typ: "JWT" });
  const now = Math.floor(Date.now() / 1000);
  const body = b64({ sub: user.id, email: user.email, role: user.role, name: user.name, iat: now - 3600, exp: now - 1800 });
  const sig = createHmac("sha256", "e2e-secret-for-tests-only-123456").update(`${head}.${body}`).digest("base64url");
  const expired = `${head}.${body}.${sig}`;
  await page.evaluate((t) => localStorage.setItem("ao-token", t), expired);
  await page.reload();
  // silently refreshed: still inside the app, token rotated, no login form
  await expect(page.getByRole("heading", { name: "Overview" }).first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("Sign in", { exact: true })).toHaveCount(0);
  await expect.poll(async () => page.evaluate(() => localStorage.getItem("ao-token")), { timeout: 15000 }).not.toBe(expired);
  const after = await page.evaluate(() => localStorage.getItem("ao-token"));
  expect(after).toBeTruthy();
});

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
  await page.getByLabel("Agent name").fill("e2e-agent");
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await expect(page.getByText(/Agent token \(shown once\)/)).toBeVisible();
  // Tasks
  await page.getByRole("link", { name: "Tasks" }).click();
  await page.getByLabel("Task title").fill("Ship it");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Ship it")).toBeVisible();
});

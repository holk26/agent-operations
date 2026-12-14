import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e", timeout: 90000,
  use: { baseURL: "http://localhost:5173" },
  webServer: [
    { command: "pnpm --filter @ao/api start", url: "http://localhost:3000/health", reuseExistingServer: true, timeout: 120000, env: { DATABASE_URL: process.env.DATABASE_URL ?? "pglite://memory", REDIS_URL: process.env.REDIS_URL ?? "", JWT_SECRET: "e2e-secret-for-tests-only-123456", AGENT_TOKEN_PEPPER: "e2e-pepper-for-tests", NODE_ENV: "test" } },
    { command: "pnpm --filter @ao/web dev", url: "http://localhost:5173", reuseExistingServer: true, timeout: 120000 },
  ],
});

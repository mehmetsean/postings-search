import { defineConfig } from "@playwright/test";
import { e2eIndex, esUrl, port, redisUrl } from "./e2e/env";

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.spec.ts",
  reporter: "list",
  workers: 1,
  globalSetup: "./e2e/global-setup.ts",
  use: { baseURL: `http://127.0.0.1:${port}` },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    { name: "phone", use: { viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: "node server.mjs",
    env: { NODE_ENV: "production", HOST: "127.0.0.1", PORT: String(port), APP_ORIGIN: `http://127.0.0.1:${port}`, ES_URL: esUrl, ES_INDEX: e2eIndex, REDIS_URL: redisUrl, SEARCH_NOW: "2026-11-24T00:00:00Z" },
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    timeout: 60000,
  },
});

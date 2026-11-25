import { defineConfig } from "@playwright/test";

const port = Number(process.env.E2E_STATIC_PORT ?? 3201);
const base = "/postings-search";

export default defineConfig({
  testDir: "e2e-static",
  testMatch: "**/*.spec.ts",
  reporter: "list",
  workers: 1,
  use: { baseURL: `http://127.0.0.1:${port}${base}/` },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    { name: "phone", use: { viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: "node scripts/serve-static.mjs",
    env: { STATIC_PORT: String(port), STATIC_BASE_PATH: base },
    url: `http://127.0.0.1:${port}${base}/`,
    reuseExistingServer: false,
    timeout: 30000,
  },
});

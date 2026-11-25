import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "e2e/**/*.test.ts", "scripts/**/*.test.mjs"],
    alias: { "@": new URL("./src", import.meta.url).pathname },
    coverage: {
      provider: "v8",
      include: ["src/lib/**/*.ts", "src/components/**/*.tsx"],
      exclude: ["src/lib/**/*.test.ts", "src/components/**/*.test.tsx", "src/lib/search/services.ts", "src/lib/search/load.ts", "src/lib/accounts/firebase.ts", "src/lib/accounts/store.ts", "src/components/AccountProvider.tsx"],
      reporter: ["text", "text-summary"],
      thresholds: { statements: 90, branches: 90, functions: 90, lines: 90 },
    },
  },
});

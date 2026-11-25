import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { setAlertsEntitlement } from "./entitlement";

function fake() {
  const calls: { path: string; data: unknown }[] = [];
  const db = { doc: (path: string) => ({ set: async (data: unknown) => void calls.push({ path, data }) }) };
  return { db: db as Parameters<typeof setAlertsEntitlement>[0], calls };
}

describe("setAlertsEntitlement", () => {
  it("writes the flag and the time to the entitlement path", async () => {
    const { db, calls } = fake();
    const now = new Date("2026-11-24T00:00:00Z");
    await setAlertsEntitlement(db, "alice1", true, now);
    expect(calls).toEqual([{ path: "users/alice1/entitlements/alerts", data: { active: true, updatedAt: now } }]);
  });

  it("can switch the flag off", async () => {
    const { db, calls } = fake();
    await setAlertsEntitlement(db, "alice1", false, new Date(0));
    expect(calls[0]?.data).toMatchObject({ active: false });
  });

  it("rejects a uid that could change the path", async () => {
    for (const uid of ["", "a/b", "../x", "a b", "x".repeat(129)]) {
      const { db, calls } = fake();
      await expect(setAlertsEntitlement(db, uid, true, new Date(0))).rejects.toThrow("Invalid uid");
      expect(calls).toHaveLength(0);
    }
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

describe("the entitlement flag", () => {
  it("is named only by the data model, the writer, the store, the provider and the billing code", () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
    const files = sourceFiles(root);
    expect(files.length).toBeGreaterThan(20);
    const expected = ["components/AccountProvider.tsx", "lib/accounts/entitlement.ts", "lib/accounts/model.ts", "lib/accounts/store.ts", "lib/billing/events.ts", "lib/billing/record.ts"];
    const named = files.filter((file) => /entitlement/i.test(readFileSync(file, "utf8"))).map((file) => path.relative(root, file));
    expect(named.sort()).toEqual(expected);
  });
});

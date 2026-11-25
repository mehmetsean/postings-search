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

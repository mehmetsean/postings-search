import { describe, expect, it } from "vitest";
import type { Action } from "./events";
import { applyAction, eventPath, statePath, type Db, type Tx } from "./record";

type Set = Extract<Action, { kind: "set" }>;

function memory(failAt?: string) {
  const store = new Map<string, unknown>();
  const db: Db = {
    doc: (path) => path,
    runTransaction: async (job) => {
      const writes = new Map<string, unknown>();
      const tx: Tx = {
        get: async (ref) => ({ exists: store.has(ref as string), data: () => store.get(ref as string) }),
        set: (ref, data) => {
          if (ref === failAt) throw new Error("write failed");
          writes.set(ref as string, data);
        },
      };
      const result = await job(tx);
      for (const [path, data] of writes) store.set(path, data);
      return result;
    },
  };
  return { db, store };
}

const on: Set = { kind: "set", eventId: "evt_a", type: "checkout.session.completed", created: 5, uid: "alice1", active: true };
const off: Set = { kind: "set", eventId: "evt_b", type: "customer.subscription.deleted", created: 6, uid: "alice1", active: false };
const now = new Date("2026-11-24T00:00:00Z");

describe("applyAction", () => {
  it("writes the entitlement and the processed event", async () => {
    const { db, store } = memory();
    expect(await applyAction(db, on, now)).toBe("applied");
    expect(store.get("users/alice1/entitlements/alerts")).toEqual({ active: true, updatedAt: now });
    expect(store.get(eventPath("evt_a"))).toEqual({ uid: "alice1", type: "checkout.session.completed", created: 5, processedAt: now });
  });

  it("changes nothing when the same event id comes again", async () => {
    const { db, store } = memory();
    await applyAction(db, on, now);
    await applyAction(db, off, new Date("2026-11-25T00:00:00Z"));
    const before = JSON.stringify([...store]);
    expect(await applyAction(db, on, new Date("2026-11-26T00:00:00Z"))).toBe("duplicate");
    expect(JSON.stringify([...store])).toBe(before);
    expect((store.get("users/alice1/entitlements/alerts") as { active: boolean }).active).toBe(false);
  });

  it("turns the flag off with a second event id", async () => {
    const { db, store } = memory();
    await applyAction(db, on, now);
    expect(await applyAction(db, off, now)).toBe("applied");
    expect((store.get("users/alice1/entitlements/alerts") as { active: boolean }).active).toBe(false);
  });

  it("leaves no processed event when the entitlement write fails", async () => {
    const { db, store } = memory("users/alice1/entitlements/alerts");
    await expect(applyAction(db, on, now)).rejects.toThrow("write failed");
    expect(store.size).toBe(0);
  });

  it("refuses an unsafe uid before writing", async () => {
    const { db, store } = memory();
    await expect(applyAction(db, { ...on, uid: "a/b" }, now)).rejects.toThrow("Invalid uid");
    expect(store.size).toBe(0);
  });

  it("keeps the flag when an older event arrives after a newer one, and still records the event id", async () => {
    const { db, store } = memory();
    expect(await applyAction(db, off, now)).toBe("applied");
    expect(await applyAction(db, { ...on, created: 5 }, now)).toBe("stale");
    expect((store.get("users/alice1/entitlements/alerts") as { active: boolean }).active).toBe(false);
    expect(store.get(statePath("alice1"))).toEqual({ lastCreated: 6 });
    expect(store.get(eventPath("evt_a"))).toMatchObject({ created: 5 });
    expect(await applyAction(db, { ...on, created: 5 }, now)).toBe("duplicate");
  });

  it("applies an event with the same created time as the last one, in arrival order", async () => {
    const { db, store } = memory();
    await applyAction(db, off, now);
    expect(await applyAction(db, { ...on, created: 6 }, now)).toBe("applied");
    expect((store.get("users/alice1/entitlements/alerts") as { active: boolean }).active).toBe(true);
  });

  it("keeps the last time per user, not for everyone", async () => {
    const { db, store } = memory();
    await applyAction(db, off, now);
    expect(await applyAction(db, { ...on, uid: "bob2", created: 1 }, now)).toBe("applied");
    expect((store.get("users/bob2/entitlements/alerts") as { active: boolean }).active).toBe(true);
  });

  it("treats a state document of the wrong shape as no state", async () => {
    for (const bad of [{}, { lastCreated: "9" }, { lastCreated: null }, "x"]) {
      const { db, store } = memory();
      store.set(statePath("alice1"), bad);
      expect(await applyAction(db, on, now)).toBe("applied");
    }
  });
});

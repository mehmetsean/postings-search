import { beforeEach, describe, expect, it, vi } from "vitest";

const fs = vi.hoisted(() => {
  const existing = new Map<string, { name: string; query: string }>();
  const sets: { path: string; data: Record<string, unknown> }[] = [];
  const tx = {
    get: vi.fn(async (ref: { path: string }) => ({ exists: () => existing.has(ref.path), data: () => existing.get(ref.path) })),
    set: vi.fn((ref: { path: string }, data: Record<string, unknown>) => void sets.push({ path: ref.path, data })),
  };
  return {
    existing,
    sets,
    tx,
    snapshots: [] as { next: (snap: unknown) => void; error: () => void }[],
    setDoc: vi.fn(async () => {}),
    deleteDoc: vi.fn(async () => {}),
    orderBy: vi.fn((field: string, dir: string) => ({ field, dir })),
  };
});

vi.mock("firebase/firestore", () => ({
  collection: (_db: unknown, path: string) => ({ path }),
  doc: (_db: unknown, ...parts: string[]) => ({ path: parts.join("/") }),
  query: (ref: { path: string }, ...order: unknown[]) => ({ ref, order }),
  orderBy: fs.orderBy,
  serverTimestamp: () => "SERVER_TIME",
  setDoc: fs.setDoc,
  deleteDoc: fs.deleteDoc,
  onSnapshot: (_q: unknown, next: (snap: unknown) => void, error: () => void) => {
    fs.snapshots.push({ next, error });
    return () => {};
  },
  runTransaction: async (_db: unknown, job: (tx: unknown) => Promise<unknown>) => job(fs.tx),
}));

import { putPosting, putSearch, removePosting, removeSearch, watchEntitlement, watchPostings, watchSearches } from "./store";

const db = {} as never;

beforeEach(() => {
  fs.existing.clear();
  fs.sets.length = 0;
  fs.snapshots.length = 0;
  vi.clearAllMocks();
});

describe("saved postings", () => {
  it("writes the posting under its own id with the server time", async () => {
    await putPosting(db, "u1", { postingId: "fx-0009-bi-dev", title: "t", company: "c" });
    expect(fs.setDoc).toHaveBeenCalledWith({ path: "users/u1/savedPostings/fx-0009-bi-dev" }, { postingId: "fx-0009-bi-dev", title: "t", company: "c", savedAt: "SERVER_TIME" });
  });

  it("deletes by posting id", async () => {
    await removePosting(db, "u1", "fx-0009-bi-dev");
    expect(fs.deleteDoc).toHaveBeenCalledWith({ path: "users/u1/savedPostings/fx-0009-bi-dev" });
  });

  it("lists newest first and drops documents with a wrong shape", () => {
    const seen = vi.fn();
    watchPostings(db, "u1", seen, vi.fn());
    expect(fs.orderBy).toHaveBeenCalledWith("savedAt", "desc");
    const good = { postingId: "fx-0009-bi-dev", title: "t", company: "c", savedAt: 1 };
    fs.snapshots[0]?.next({ docs: [{ data: () => good }, { data: () => ({ postingId: 5 }) }] });
    expect(seen).toHaveBeenCalledWith([{ postingId: "fx-0009-bi-dev", title: "t", company: "c" }]);
  });

  it("passes on a listener error", () => {
    const failed = vi.fn();
    watchPostings(db, "u1", vi.fn(), failed);
    fs.snapshots[0]?.error();
    expect(failed).toHaveBeenCalledTimes(1);
  });
});

describe("entitlement", () => {
  it("passes on true only when the document says active true", () => {
    const seen = vi.fn();
    watchEntitlement(db, "u1", seen, vi.fn());
    for (const data of [{ active: true }, { active: false }, { active: "true" }, undefined, null, 5]) {
      fs.snapshots[0]?.next({ data: () => data });
    }
    expect(seen.mock.calls.map((call) => call[0])).toEqual([true, false, false, false, false, false]);
  });

  it("passes on a listener error", () => {
    const failed = vi.fn();
    watchEntitlement(db, "u1", vi.fn(), failed);
    fs.snapshots[0]?.error();
    expect(failed).toHaveBeenCalledTimes(1);
  });
});

describe("saved searches", () => {
  it("lists newest first and drops ids that are not slots", () => {
    const seen = vi.fn();
    watchSearches(db, "u1", seen, vi.fn());
    fs.snapshots[0]?.next({
      docs: [
        { id: "s1", data: () => ({ name: "n", query: "q=a" }) },
        { id: "s99", data: () => ({ name: "n", query: "q=a" }) },
        { id: "s2", data: () => ({ name: 1 }) },
      ],
    });
    expect(seen).toHaveBeenCalledWith([{ id: "s1", name: "n", query: "q=a" }]);
  });

  it("passes on a listener error", () => {
    const failed = vi.fn();
    watchSearches(db, "u1", vi.fn(), failed);
    fs.snapshots[0]?.error();
    expect(failed).toHaveBeenCalledTimes(1);
  });

  it("writes into the first empty slot", async () => {
    const id = await putSearch(db, "u1", { name: "n", query: "q=a" });
    expect(id).toBe("s1");
    expect(fs.sets).toEqual([{ path: "users/u1/savedSearches/s1", data: { name: "n", query: "q=a", savedAt: "SERVER_TIME" } }]);
  });

  it("skips a slot that another tab filled and never overwrites it", async () => {
    fs.existing.set("users/u1/savedSearches/s1", { name: "other", query: "" });
    fs.existing.set("users/u1/savedSearches/s3", { name: "more", query: "" });
    const id = await putSearch(db, "u1", { name: "n", query: "" });
    expect(id).toBe("s2");
    expect(fs.sets.map((item) => item.path)).toEqual(["users/u1/savedSearches/s2"]);
  });

  it("returns the slot of a search that is already saved and writes nothing, so a retry adds no copy", async () => {
    fs.existing.set("users/u1/savedSearches/s1", { name: "other", query: "" });
    fs.existing.set("users/u1/savedSearches/s2", { name: "n", query: "q=a" });
    expect(await putSearch(db, "u1", { name: "n", query: "q=a" })).toBe("s2");
    expect(fs.sets).toEqual([]);
  });

  it("finds an existing copy even after a free slot came first", async () => {
    fs.existing.set("users/u1/savedSearches/s5", { name: "n", query: "q=a" });
    expect(await putSearch(db, "u1", { name: "n", query: "q=a" })).toBe("s5");
    expect(fs.sets).toEqual([]);
  });

  it("returns null and writes nothing when all 20 slots are taken", async () => {
    for (let i = 1; i <= 20; i++) fs.existing.set(`users/u1/savedSearches/s${i}`, { name: `x${i}`, query: "" });
    expect(await putSearch(db, "u1", { name: "n", query: "" })).toBeNull();
    expect(fs.sets).toEqual([]);
  });

  it("deletes by slot", async () => {
    await removeSearch(db, "u1", "s4");
    expect(fs.deleteDoc).toHaveBeenCalledWith({ path: "users/u1/savedSearches/s4" });
  });
});

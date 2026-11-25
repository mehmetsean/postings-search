import { describe, expect, it } from "vitest";
import { checkRate, type Counter } from "./ratelimit";

function fakeCounter(): Counter & { counts: Map<string, number>; ttls: number[] } {
  const counts = new Map<string, number>();
  const ttls: number[] = [];
  return {
    counts,
    ttls,
    async incr(key, ttl) {
      ttls.push(ttl);
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return next;
    },
  };
}

const start = 1_800_000_000_000;

describe("checkRate", () => {
  it("allows the first 60 requests and limits the 61st", async () => {
    const counter = fakeCounter();
    for (let i = 1; i <= 60; i += 1) {
      expect((await checkRate(counter, "a", start)).allowed).toBe(true);
    }
    expect((await checkRate(counter, "a", start)).allowed).toBe(false);
    expect((await checkRate(counter, "a", start)).allowed).toBe(false);
  });

  it("counts each address on its own", async () => {
    const counter = fakeCounter();
    for (let i = 0; i < 61; i += 1) await checkRate(counter, "a", start);
    expect((await checkRate(counter, "b", start)).allowed).toBe(true);
  });

  it("starts a new window on the exact boundary", async () => {
    const counter = fakeCounter();
    const windowStart = Math.floor(start / 60000) * 60000;
    for (let i = 0; i < 61; i += 1) await checkRate(counter, "a", windowStart + 59999);
    expect((await checkRate(counter, "a", windowStart + 59999)).allowed).toBe(false);
    expect((await checkRate(counter, "a", windowStart + 60000)).allowed).toBe(true);
    expect(counter.counts.size).toBe(2);
  });

  it("allows 60 requests in each of two windows around the boundary", async () => {
    const counter = fakeCounter();
    const windowStart = Math.floor(start / 60000) * 60000;
    for (let i = 0; i < 60; i += 1) expect((await checkRate(counter, "a", windowStart + 59999)).allowed).toBe(true);
    for (let i = 0; i < 60; i += 1) expect((await checkRate(counter, "a", windowStart + 60000)).allowed).toBe(true);
    expect((await checkRate(counter, "a", windowStart + 59999)).allowed).toBe(false);
    expect((await checkRate(counter, "a", windowStart + 60000)).allowed).toBe(false);
  });

  it("keeps the same window on the first millisecond", async () => {
    const counter = fakeCounter();
    const windowStart = Math.floor(start / 60000) * 60000;
    await checkRate(counter, "a", windowStart);
    await checkRate(counter, "a", windowStart + 1);
    expect(counter.counts.size).toBe(1);
    expect([...counter.counts.values()]).toEqual([2]);
  });

  it("reports the seconds left in the window", async () => {
    const counter = fakeCounter();
    const windowStart = Math.floor(start / 60000) * 60000;
    expect((await checkRate(counter, "a", windowStart)).retryAfter).toBe(60);
    expect((await checkRate(counter, "a", windowStart + 30000)).retryAfter).toBe(30);
    expect((await checkRate(counter, "a", windowStart + 59999)).retryAfter).toBe(1);
  });

  it("sets the key expiry to the window length", async () => {
    const counter = fakeCounter();
    await checkRate(counter, "a", start);
    expect(counter.ttls).toEqual([60]);
  });

  it("fails open when the counter throws", async () => {
    const down: Counter = {
      async incr() {
        throw new Error("redis down");
      },
    };
    const result = await checkRate(down, "a", start);
    expect(result.allowed).toBe(true);
  });
});

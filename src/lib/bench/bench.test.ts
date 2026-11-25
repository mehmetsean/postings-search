import { describe, expect, it } from "vitest";
import { parseParams } from "../search/params";
import { benchQueries, compareAnswers, countAgree, isLocalUrl, percentile, runPool, summary } from "./bench";

describe("percentile", () => {
  it("uses the nearest rank on sorted values", () => {
    const values = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    expect(percentile(values, 50)).toBe(50);
    expect(percentile(values, 95)).toBe(100);
    expect(percentile(values, 10)).toBe(10);
    expect(percentile([5, 1, 3], 50)).toBe(3);
    expect(percentile([7], 95)).toBe(7);
  });

  it("rejects an empty list", () => {
    expect(() => percentile([], 50)).toThrow("No values");
  });
});

describe("summary", () => {
  it("gives the count, p50 and p95 with one decimal", () => {
    const values = Array.from({ length: 20 }, (_, i) => i + 1);
    expect(summary(values)).toEqual({ count: 20, p50: 10, p95: 19 });
    expect(summary([1.234, 2.345]).p50).toBe(1.2);
  });
});

describe("runPool", () => {
  it("runs every task once and never more than the limit at the same time", async () => {
    let active = 0;
    let most = 0;
    const done: number[] = [];
    const tasks = Array.from({ length: 25 }, (_, i) => async () => {
      active += 1;
      most = Math.max(most, active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      active -= 1;
      done.push(i);
      return i * 2;
    });
    const results = await runPool(tasks, 4);
    expect(results).toEqual(Array.from({ length: 25 }, (_, i) => i * 2));
    expect(done.slice().sort((a, b) => a - b)).toEqual(Array.from({ length: 25 }, (_, i) => i));
    expect(most).toBe(4);
  });

  it("passes on the first error", async () => {
    await expect(runPool([async () => 1, async () => Promise.reject(new Error("boom"))], 2)).rejects.toThrow("boom");
  });
});

describe("benchQueries", () => {
  it("has 20 different queries that the API accepts", () => {
    expect(benchQueries).toHaveLength(20);
    expect(new Set(benchQueries).size).toBe(20);
    for (const query of benchQueries) {
      const parsed = parseParams(new URLSearchParams(query));
      expect(parsed.ok, query).toBe(true);
    }
  });

  it("mixes words, filters and sorts", () => {
    expect(benchQueries.filter((q) => q.includes("q=")).length).toBeGreaterThanOrEqual(8);
    expect(benchQueries.filter((q) => !q.includes("q=")).length).toBeGreaterThanOrEqual(8);
    expect(benchQueries.some((q) => q.includes("sort=date"))).toBe(true);
  });
});

describe("compareAnswers", () => {
  const a = { total: 5, ids: ["x", "y"] };

  it("agrees when the totals match and, without text, the ids match in order", () => {
    expect(compareAnswers(a, { total: 5, ids: ["x", "y"] }, false)).toEqual({ sameTotal: true, sameIds: true, agree: true });
  });

  it("does not agree when the order, a missing id, an extra id or the total differ", () => {
    expect(compareAnswers(a, { total: 5, ids: ["y", "x"] }, false).agree).toBe(false);
    expect(compareAnswers(a, { total: 5, ids: ["x"] }, false).agree).toBe(false);
    expect(compareAnswers(a, { total: 5, ids: ["x", "y", "z"] }, false).agree).toBe(false);
    expect(compareAnswers(a, { total: 6, ids: ["x", "y"] }, false)).toEqual({ sameTotal: false, sameIds: true, agree: false });
  });

  it("compares only the totals when the query has text", () => {
    expect(compareAnswers(a, { total: 5, ids: ["q"] }, true)).toEqual({ sameTotal: true, sameIds: null, agree: true });
    expect(compareAnswers(a, { total: 4, ids: ["x", "y"] }, true).agree).toBe(false);
  });

  it("counts the agreeing comparisons", () => {
    const yes = compareAnswers(a, a, false);
    const no = compareAnswers(a, { total: 1, ids: [] }, false);
    expect(countAgree([yes, no, yes])).toBe(2);
    expect(countAgree([])).toBe(0);
  });
});

describe("isLocalUrl", () => {
  it("accepts 127.0.0.1 and localhost only", () => {
    expect(isLocalUrl("http://127.0.0.1:9200")).toBe(true);
    expect(isLocalUrl("redis://localhost:6379/3")).toBe(true);
    expect(isLocalUrl("http://example.com:9200")).toBe(false);
    expect(isLocalUrl("http://127.0.0.1.example.com")).toBe(false);
    expect(isLocalUrl("http://user@evil.com@127.0.0.1")).toBe(true);
    expect(isLocalUrl("not a url")).toBe(false);
    expect(isLocalUrl("")).toBe(false);
  });
});

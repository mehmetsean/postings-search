import { describe, expect, it } from "vitest";
import { parsePostings, postingSchema } from "../posting";
import { parseBulk } from "../bulk";
import { readFileSync } from "node:fs";
import { baseDate, generatePostings, parseArgs, toJson, toNdjson } from "./generate";

describe("generatePostings", () => {
  it("is the same for the same seed and different for another seed", () => {
    const a = generatePostings(50, 7);
    expect(generatePostings(50, 7)).toEqual(a);
    expect(generatePostings(50, 8)).not.toEqual(a);
  });

  it("keeps the first records the same when more are asked for", () => {
    expect(generatePostings(30, 5).slice(0, 10)).toEqual(generatePostings(10, 5));
  });

  it("makes records the posting validator accepts, with unique ids", () => {
    const list = generatePostings(3000, 1);
    expect(list).toHaveLength(3000);
    expect(() => parsePostings(list)).not.toThrow();
    for (const p of list) expect(postingSchema.safeParse(p).success).toBe(true);
  });

  it("covers every remote policy, seniority and currency, and has null salaries", () => {
    const list = generatePostings(3000, 2);
    expect(new Set(list.map((p) => p.remote_policy)).size).toBe(3);
    expect(new Set(list.map((p) => p.seniority)).size).toBe(6);
    expect(new Set(list.map((p) => p.currency))).toEqual(new Set(["USD", "EUR", "GBP"]));
    expect(list.some((p) => p.salary_min === null && p.salary_max === null)).toBe(true);
    expect(list.filter((p) => p.salary_min !== null).length).toBeGreaterThan(2000);
  });

  it("uses synthetic markers only and dates up to the base date", () => {
    const list = generatePostings(500, 3);
    expect(list.every((p) => p.source === "synthetic" && p.url.startsWith("https://example.com/jobs/"))).toBe(true);
    expect(list.every((p) => p.posted_date <= baseDate && p.posted_date >= "2026-05-01")).toBe(true);
    expect(list.every((p) => /^(Example|Sample|Demo|Placeholder) /.test(p.company))).toBe(true);
  });

  it("makes the first record by hand-checked rules", () => {
    const first = generatePostings(1, 1)[0];
    expect(first?.id).toBe("gen-000001");
    expect(first?.url).toBe("https://example.com/jobs/gen-000001");
  });

  it("rewrites the committed demo file byte for byte from its seed", () => {
    const file = readFileSync(new URL("../../../data/demo/postings.json", import.meta.url), "utf8");
    expect(toJson(generatePostings(2500, 2026))).toBe(file);
  });

  it("rejects a bad count or seed", () => {
    expect(() => generatePostings(0, 1)).toThrow("count must be a whole number from 1 to 1000000");
    expect(() => generatePostings(1.5, 1)).toThrow("count must be a whole number from 1 to 1000000");
    expect(() => generatePostings(1000001, 1)).toThrow("count must be a whole number from 1 to 1000000");
    expect(() => generatePostings(10, -1)).toThrow("seed must be a whole number from 0 to 4294967295");
    expect(() => generatePostings(10, 4294967296)).toThrow("seed must be a whole number from 0 to 4294967295");
  });
});

describe("output formats", () => {
  it("writes JSON that parses back to the same records, one record per line", () => {
    const list = generatePostings(20, 4);
    const text = toJson(list);
    expect(JSON.parse(text)).toEqual(list);
    expect(text.split("\n")).toHaveLength(20 + 3);
  });

  it("writes bulk NDJSON that the bulk loader reads back", () => {
    const list = generatePostings(20, 4);
    const entries = parseBulk(toNdjson(list), "postings");
    expect(entries.map((e) => e.posting)).toEqual(list);
  });
});

describe("parseArgs", () => {
  it("reads count, seed, out and format", () => {
    expect(parseArgs(["--count", "10", "--seed", "3", "--out", "/tmp/x", "--format", "json"])).toEqual({ count: 10, seed: 3, out: "/tmp/x", format: "json" });
  });

  it("defaults to seed 1 and both formats", () => {
    expect(parseArgs(["--count", "10", "--out", "/tmp/x"])).toEqual({ count: 10, seed: 1, out: "/tmp/x", format: "both" });
  });

  it("names the problem", () => {
    expect(() => parseArgs(["--count", "10"])).toThrow("--out is required");
    expect(() => parseArgs(["--out", "/tmp/x"])).toThrow("--count is required");
    expect(() => parseArgs(["--count", "x", "--out", "/tmp/x"])).toThrow("--count must be a whole number");
    expect(() => parseArgs(["--count", "1", "--out", "/tmp/x", "--format", "csv"])).toThrow("--format must be json, ndjson or both");
    expect(() => parseArgs(["--count", "1", "--out", "/tmp/x", "--what", "1"])).toThrow("Unknown option --what");
  });
});

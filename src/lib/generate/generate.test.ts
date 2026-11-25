import { describe, expect, it } from "vitest";
import { parsePostings, postingSchema } from "../posting";
import { loadBulk, parseBulk } from "../bulk";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { baseDate, checkOutside, generatePostings, maxInRepo, parseArgs, toJson, toNdjson } from "./generate";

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

describe("seed 42, first 1000 records", () => {
  const list = generatePostings(1000, 42);

  it("has counts that were also made with grep on the written JSON", () => {
    expect(list.filter((p) => p.remote_policy === "remote")).toHaveLength(333);
    expect(list.filter((p) => p.salary_min === null)).toHaveLength(65);
    expect(list.filter((p) => p.seniority === "lead")).toHaveLength(88);
    expect(list.filter((p) => p.currency === "GBP")).toHaveLength(127);
  });

  it("uses GBP exactly for the places that end in UK and keeps the three remote policies as a partition", () => {
    expect(list.filter((p) => p.location.endsWith(", UK"))).toHaveLength(127);
    expect(list.every((p) => (p.currency === "GBP") === p.location.endsWith(", UK"))).toBe(true);
    const total = ["onsite", "hybrid", "remote"].reduce((sum, name) => sum + list.filter((p) => p.remote_policy === name).length, 0);
    expect(total).toBe(1000);
  });
});

describe("bulk loader on a larger generated file", () => {
  it("loads 5000 generated records from a file and gives them back unchanged", () => {
    const list = generatePostings(5000, 9);
    const dir = mkdtempSync(path.join(os.tmpdir(), "generated-"));
    const file = path.join(dir, "postings.ndjson");
    writeFileSync(file, toNdjson(list, "other"));
    const entries = loadBulk("postings", file);
    expect(entries).toHaveLength(5000);
    expect(entries.every((e) => e.index === "postings")).toBe(true);
    expect(entries.map((e) => e.posting)).toEqual(list);
  });
});

describe("checkOutside", () => {
  const root = path.resolve("/work/repo");

  it("refuses a big output inside the repository, also through dot dot paths", () => {
    expect(() => checkOutside("/work/repo/data/big", maxInRepo + 1, root)).toThrow("Refusing to write 5001 records inside the repository (more than 5000): use a folder outside it");
    expect(() => checkOutside("/work/repo/x/../y", 100000, root)).toThrow("Refusing to write 100000 records");
    expect(() => checkOutside("/work/repo", 100000, root)).toThrow("Refusing");
  });

  it("allows a small output inside, and any output outside", () => {
    expect(() => checkOutside("/work/repo/data/demo", maxInRepo, root)).not.toThrow();
    expect(() => checkOutside("/work/other/big", 100000, root)).not.toThrow();
    expect(() => checkOutside("/work/repo-two", 100000, root)).not.toThrow();
    expect(() => checkOutside("/work/repo/../elsewhere", 100000, root)).not.toThrow();
  });
});

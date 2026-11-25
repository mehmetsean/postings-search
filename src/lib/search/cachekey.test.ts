import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { cacheKey } from "./cachekey";
import { parseParams } from "./params";

function key(pairs: [string, string][]): string {
  const result = parseParams(new URLSearchParams(pairs));
  if (!result.ok) throw new Error(result.message);
  return cacheKey(result.params, "postings");
}

describe("cacheKey", () => {
  it("has a hand-derived value for a full query", () => {
    const k = key([["q", " bi "], ["remote", "remote"], ["skills", "SQL,excel"], ["salaryMin", "5"]]);
    expect(k).toBe('search:v1:postings:["bi","remote",null,null,["excel","sql"],5,null,null,1,20,"relevance"]');
  });

  it("has a hand-derived value for an empty query", () => {
    expect(key([])).toBe('search:v1:postings:["",null,null,null,[],null,null,null,1,20,"relevance"]');
  });

  it("is the same for q and location in other case or spacing", () => {
    expect(key([["q", "  Data   ANALYST "], ["location", "Denver  CO"]])).toBe(
      key([["q", "data analyst"], ["location", "denver co"]]),
    );
  });

  it("gives other keys for other indexes", () => {
    const result = parseParams(new URLSearchParams("q=bi"));
    if (!result.ok) throw new Error(result.message);
    expect(cacheKey(result.params, "postings-a")).toBe('search:v1:postings-a:["bi",null,null,null,[],null,null,null,1,20,"relevance"]');
    expect(cacheKey(result.params, "postings-a")).not.toBe(cacheKey(result.params, "postings-b"));
  });

  it("keeps a zero value apart from a missing one", () => {
    expect(key([["salaryMin", "0"]])).not.toBe(key([]));
  });

  it("gives other keys for other values", () => {
    expect(key([["page", "2"]])).not.toBe(key([["page", "1"]]));
    expect(key([["sort", "date"]])).not.toBe(key([]));
  });

  it("is the same for an explicit default and a missing value", () => {
    expect(key([["page", "1"], ["sort", "relevance"]])).toBe(key([]));
  });
});

const fields: [string, string][] = [
  ["q", "data"],
  ["remote", "hybrid"],
  ["seniority", "mid"],
  ["location", "Denver"],
  ["salaryMin", "50000"],
  ["salaryMax", "90000"],
  ["postedWithin", "30"],
  ["page", "2"],
  ["pageSize", "10"],
  ["sort", "date"],
];

describe("cacheKey properties", () => {
  it("is the same whatever the parameter order or skill order", () => {
    fc.assert(
      fc.property(
        fc.shuffledSubarray(fields, { minLength: 1 }),
        fc.shuffledSubarray(["SQL", "python", "Excel", "dbt"], { minLength: 1 }),
        fc.integer(),
        (chosen, skills, seed) => {
          const rotate = (list: [string, string][]) => [...list.slice(seed % list.length), ...list.slice(0, seed % list.length)];
          const a = key([...chosen, ["skills", skills.join(",")]]);
          const reordered = rotate([...chosen].reverse());
          const b = key([["skills", [...skills].reverse().join(",")], ...reordered]);
          expect(a).toBe(b);
        },
      ),
    );
  });

  it("differs when the page or the trimmed q differs", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100 }), fc.integer({ min: 1, max: 100 }), (a, b) => {
        fc.pre(a !== b);
        expect(key([["page", String(a)], ["pageSize", "5"]])).not.toBe(key([["page", String(b)], ["pageSize", "5"]]));
      }),
    );
    fc.assert(
      fc.property(fc.string({ maxLength: 20 }), fc.string({ maxLength: 20 }), (a, b) => {
        const norm = (x: string) => x.trim().replace(/\s+/g, " ").toLowerCase();
        fc.pre(norm(a) !== norm(b));
        expect(key([["q", a]])).not.toBe(key([["q", b]]));
      }),
    );
  });
});

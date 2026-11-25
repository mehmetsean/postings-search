import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { generatePostings } from "../generate/generate";
import { remotePolicies, seniorities, type Posting } from "../posting";
import type { SearchParams } from "../search/params";
import { prepare, runFilter } from "./filter";

const postings = generatePostings(400, 11);
const docs = prepare(postings);
const now = new Date("2026-11-24T00:00:00Z");
const cityWords = ["columbus", "austin", "tx", "remote", "de", "uk", "me", "boston"];
const skillNames = ["sql", "python", "excel", "dbt", "power bi", "reporting"];

const paramsArb = fc.record({
  q: fc.constant(""),
  remote: fc.option(fc.constantFrom(...remotePolicies), { nil: undefined, freq: 2 }),
  seniority: fc.option(fc.constantFrom(...seniorities), { nil: undefined, freq: 2 }),
  location: fc.option(fc.constantFrom(...cityWords), { nil: undefined, freq: 2 }),
  skills: fc.uniqueArray(fc.constantFrom(...skillNames), { maxLength: 1 }).map((list) => list.sort()),
  salaryMin: fc.option(fc.integer({ min: 0, max: 250 }).map((k) => k * 1000), { nil: undefined, freq: 2 }),
  salaryMax: fc.option(fc.integer({ min: 0, max: 250 }).map((k) => k * 1000), { nil: undefined, freq: 2 }),
  postedWithin: fc.option(fc.integer({ min: 1, max: 200 }), { nil: undefined, freq: 2 }),
  page: fc.constant(1),
  pageSize: fc.constant(50),
  sort: fc.constantFrom("relevance", "date"),
}).filter((p) => p.salaryMin === undefined || p.salaryMax === undefined || p.salaryMax >= p.salaryMin) as fc.Arbitrary<SearchParams>;

function dayBefore(days: number): string {
  return new Date(now.getTime() - days * 86400000).toISOString().slice(0, 10);
}

function expected(p: Posting, params: SearchParams, skip: "remote" | "seniority" | "none" = "none"): boolean {
  if (skip !== "remote" && params.remote !== undefined && p.remote_policy !== params.remote) return false;
  if (skip !== "seniority" && params.seniority !== undefined && p.seniority !== params.seniority) return false;
  if (params.location !== undefined && !p.location.toLowerCase().split(/[^a-z0-9]+/).includes(params.location)) return false;
  if (!params.skills.every((skill) => p.skills.includes(skill))) return false;
  if (params.postedWithin !== undefined && p.posted_date < dayBefore(params.postedWithin)) return false;
  const lo = params.salaryMin ?? 0;
  const hi = params.salaryMax ?? Number.MAX_SAFE_INTEGER;
  if (params.salaryMin !== undefined || params.salaryMax !== undefined) {
    if (p.currency !== "USD" || p.salary_min === null || p.salary_max === null) return false;
    if (Math.max(p.salary_min, lo) > Math.min(p.salary_max, hi)) return false;
  }
  return true;
}

function allPages(params: SearchParams): string[] {
  const seen: string[] = [];
  for (let page = 1; page <= 20; page++) {
    const part = runFilter(docs, { ...params, page, pageSize: 50 }, now).page;
    if (part.length === 0) break;
    seen.push(...part.map((d) => d.posting.id));
  }
  return seen;
}

describe("filter properties on 400 generated postings", () => {
  it("counts the postings an independent predicate accepts", () => {
    let nonEmpty = 0;
    fc.assert(
      fc.property(paramsArb, (params) => {
        const want = postings.filter((p) => expected(p, params)).length;
        if (want > 0) nonEmpty += 1;
        expect(runFilter(docs, params, now).total).toBe(want);
      }),
      { numRuns: 300 },
    );
    expect(nonEmpty).toBeGreaterThan(50);
  });

  it("gives every hit once across the pages", () => {
    fc.assert(
      fc.property(paramsArb, (params) => {
        const seen = allPages(params);
        expect(new Set(seen).size).toBe(seen.length);
        expect(seen.length).toBe(Math.min(runFilter(docs, params, now).total, 1000));
      }),
      { numRuns: 100 },
    );
  });

  it("keeps the sort order, ties by id", () => {
    fc.assert(
      fc.property(paramsArb, (params) => {
        const list = allPages({ ...params, sort: "date" }).map((id) => postings.find((p) => p.id === id) as Posting);
        for (let i = 1; i < list.length; i++) {
          const a = list[i - 1] as Posting;
          const b = list[i] as Posting;
          const ok = a.posted_date > b.posted_date || (a.posted_date === b.posted_date && a.id < b.id);
          expect(ok).toBe(true);
        }
      }),
      { numRuns: 100 },
    );
  });

  it("never gives more hits when a filter is added", () => {
    fc.assert(
      fc.property(paramsArb, fc.constantFrom(...skillNames), (params, skill) => {
        const more = { ...params, skills: [...new Set([...params.skills, skill])].sort() };
        expect(runFilter(docs, more, now).total).toBeLessThanOrEqual(runFilter(docs, params, now).total);
      }),
      { numRuns: 150 },
    );
  });

  it("builds a facet that ignores its own filter and applies the others", () => {
    fc.assert(
      fc.property(paramsArb, (params) => {
        const result = runFilter(docs, params, now);
        const remoteSum = result.facets.remote.reduce((sum, c) => sum + c.count, 0);
        const senioritySum = result.facets.seniority.reduce((sum, c) => sum + c.count, 0);
        expect(remoteSum).toBe(postings.filter((p) => expected(p, params, "remote")).length);
        expect(senioritySum).toBe(postings.filter((p) => expected(p, params, "seniority")).length);
        const without = runFilter(docs, { ...params, remote: undefined }, now);
        expect(result.facets.remote).toEqual(without.facets.remote);
      }),
      { numRuns: 200 },
    );
  });
});

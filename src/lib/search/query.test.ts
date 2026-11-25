import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseParams, type SearchParams } from "./params";
import { buildQuery, cutoffDate } from "./query";

const now = new Date("2026-11-16T12:00:00Z");

function params(query: string): SearchParams {
  const result = parseParams(new URLSearchParams(query));
  if (!result.ok) throw new Error(result.message);
  return result.params;
}

function filterOf(query: string): unknown[] {
  const body = buildQuery(params(query), now) as { post_filter: { bool: { filter: unknown[] } } };
  return body.post_filter.bool.filter;
}

describe("buildQuery", () => {
  it("matches all for an empty query with no filters", () => {
    const body = buildQuery(params(""), now) as { query: unknown; from: number; size: number };
    expect(body.query).toEqual({ bool: { must: [{ match_all: {} }] } });
    expect([body.from, body.size]).toEqual([0, 20]);
  });

  it("builds a multi_match on q", () => {
    const body = buildQuery(params("q=power%20bi"), now) as { query: { bool: { must: unknown[] } } };
    expect(body.query.bool.must).toEqual([
      { multi_match: { query: "power bi", fields: ["title^3", "skills.text^2", "description"], operator: "and" } },
    ]);
  });

  it("builds term filters for remote, seniority and each skill", () => {
    expect(filterOf("remote=remote&seniority=lead&skills=sql,Python")).toEqual([
      { term: { remote_policy: "remote" } },
      { term: { seniority: "lead" } },
      { term: { skills: "python" } },
      { term: { skills: "sql" } },
    ]);
  });

  it("builds a location match that needs every word", () => {
    expect(filterOf("location=Portland%20ME")).toEqual([
      { match: { location: { query: "portland me", operator: "and" } } },
    ]);
  });

  it("builds the salary overlap rule for USD with both ends present", () => {
    expect(filterOf("salaryMin=60000&salaryMax=70000")).toEqual([
      { term: { currency: "USD" } },
      { exists: { field: "salary_min" } },
      { exists: { field: "salary_max" } },
      { range: { salary_max: { gte: 60000 } } },
      { range: { salary_min: { lte: 70000 } } },
    ]);
  });

  it("keeps a zero salary bound", () => {
    expect(filterOf("salaryMax=0")).toEqual([
      { term: { currency: "USD" } },
      { exists: { field: "salary_min" } },
      { exists: { field: "salary_max" } },
      { range: { salary_min: { lte: 0 } } },
    ]);
  });

  it("uses the injected clock for postedWithin", () => {
    expect(filterOf("postedWithin=7")).toEqual([{ range: { posted_date: { gte: "2026-11-09" } } }]);
    const later = buildQuery(params("postedWithin=7"), new Date("2026-12-01T00:00:00Z")) as {
      post_filter: { bool: { filter: unknown[] } };
    };
    expect(later.post_filter.bool.filter).toEqual([{ range: { posted_date: { gte: "2026-11-24" } } }]);
  });

  it("computes cutoff dates across a month and year end", () => {
    expect(cutoffDate(new Date("2026-03-01T00:00:00Z"), 1)).toBe("2026-02-28");
    expect(cutoffDate(new Date("2026-01-05T23:59:59Z"), 365)).toBe("2025-01-05");
  });

  it("sorts by score or date, always with the id tiebreak", () => {
    const rel = buildQuery(params(""), now) as { sort: unknown };
    const date = buildQuery(params("sort=date"), now) as { sort: unknown };
    expect(rel.sort).toEqual([{ _score: "desc" }, { id: "asc" }]);
    expect(date.sort).toEqual([{ posted_date: "desc" }, { id: "asc" }]);
  });

  it("pages with from and size", () => {
    const body = buildQuery(params("page=3&pageSize=10"), now) as { from: number; size: number };
    expect([body.from, body.size]).toEqual([20, 10]);
    const last = buildQuery(params("page=20&pageSize=50"), now) as { from: number; size: number };
    expect(last.from + last.size).toBe(1000);
  });

  it("keeps the facets free of their own filter", () => {
    const body = buildQuery(params("q=sql&remote=remote&seniority=senior&skills=dbt&postedWithin=7"), now) as {
      query: unknown;
      aggs: Record<string, unknown>;
    };
    const remote = { term: { remote_policy: "remote" } };
    const senior = { term: { seniority: "senior" } };
    const skill = { term: { skills: "dbt" } };
    const posted = { range: { posted_date: { gte: "2026-11-09" } } };
    expect(body.query).toEqual({
      bool: { must: [{ multi_match: { query: "sql", fields: ["title^3", "skills.text^2", "description"], operator: "and" } }] },
    });
    expect(body.aggs.remote).toEqual({
      filter: { bool: { filter: [senior, skill, posted] } },
      aggs: { values: { terms: { field: "remote_policy", size: 3 } } },
    });
    expect(body.aggs.seniority).toEqual({
      filter: { bool: { filter: [remote, skill, posted] } },
      aggs: { values: { terms: { field: "seniority", size: 6 } } },
    });
    expect(body.aggs.skills).toEqual({
      filter: { bool: { filter: [remote, senior, skill, posted] } },
      aggs: { values: { terms: { field: "skills", size: 20 } } },
    });
  });

  it("gives every facet an empty filter when nothing is set", () => {
    const body = buildQuery(params(""), now) as { aggs: Record<string, { filter: unknown }> };
    for (const name of ["remote", "seniority", "skills"]) {
      expect(body.aggs[name]?.filter).toEqual({ bool: { filter: [] } });
    }
  });

  it("asks for fixed highlight tags and three facets", () => {
    const body = buildQuery(params(""), now) as {
      highlight: { pre_tags: string[]; post_tags: string[]; encoder: string };
      aggs: Record<string, unknown>;
    };
    expect(body.highlight.pre_tags).toEqual(["<mark>"]);
    expect(body.highlight.post_tags).toEqual(["</mark>"]);
    expect(body.highlight.encoder).toBe("html");
    expect(Object.keys(body.aggs)).toEqual(["remote", "seniority", "skills"]);
  });
});

const allowed = new Set(["term", "exists", "range", "match"]);
const pair = fc.oneof(
  fc.tuple(fc.constant("q"), fc.string({ maxLength: 20 })),
  fc.tuple(fc.constant("remote"), fc.constantFrom("onsite", "hybrid", "remote")),
  fc.tuple(fc.constant("seniority"), fc.constantFrom("intern", "junior", "mid", "senior", "staff", "lead")),
  fc.tuple(fc.constant("location"), fc.string({ minLength: 1, maxLength: 20 })),
  fc.tuple(fc.constant("skills"), fc.array(fc.stringMatching(/^[a-zA-Z]{1,8}$/), { minLength: 1, maxLength: 4 }).map((l) => l.join(","))),
  fc.tuple(fc.constantFrom("salaryMin", "salaryMax"), fc.integer({ min: 0, max: 1000000 }).map(String)),
  fc.tuple(fc.constant("postedWithin"), fc.integer({ min: 1, max: 365 }).map(String)),
  fc.tuple(fc.constant("sort"), fc.constantFrom("relevance", "date")),
);

describe("buildQuery properties", () => {
  it("uses only allowed clauses for every valid object", () => {
    let seen = 0;
    fc.assert(
      fc.property(fc.array(pair, { maxLength: 6 }), (pairs) => {
        const unique = [...new Map(pairs).entries()];
        const result = parseParams(new URLSearchParams(unique));
        if (!result.ok) return;
        const body = buildQuery(result.params, now) as {
          query: { bool: { must: Record<string, unknown>[] } };
          post_filter: { bool: { filter: Record<string, unknown>[] } };
        };
        expect(Object.keys(body.query)).toEqual(["bool"]);
        expect(["match_all", "multi_match"]).toContain(Object.keys(body.query.bool.must[0] ?? {})[0]);
        for (const clause of body.post_filter.bool.filter) {
          expect(Object.keys(clause)).toHaveLength(1);
          expect(allowed.has(Object.keys(clause)[0] ?? "")).toBe(true);
          seen += 1;
        }
      }),
      { numRuns: 300 },
    );
    expect(seen).toBeGreaterThan(0);
  });
});
